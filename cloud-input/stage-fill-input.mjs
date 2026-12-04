import assert from 'node:assert/strict';
import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createGzip } from 'node:zlib';
import {
  authenticatedData, BLOCK, format, git, hash, inputKey, padded, readJson, safeFile, verifyRoster,
} from './receive-fill-input.mjs';

const repo = fileURLToPath(new URL('../', import.meta.url));
const oid = /^[a-f0-9]{40}$/;

function gitTree(root, revision, files = []) {
  const raw = git(root, ['ls-tree', '-r', '-z', revision, '--', ...files]).toString('utf8');
  const blobs = new Map();
  for (const row of raw.split('\0')) {
    const found = /^100(?:644|755) blob ([a-f0-9]{40})\t(.+)$/.exec(row);
    if (found) blobs.set(found[2], found[1]);
  }
  return blobs;
}

function exactGitFile(root, desc, entry) {
  const blob = desc.tree.get(desc.file);
  if (!blob) return undefined;
  let contents;
  try {
    contents = git(root, ['cat-file', 'blob', blob], Math.max(entry.bytes + 1024, 4096));
  } catch {
    return undefined;
  }
  return contents.length === entry.bytes && hash(contents) === entry.digest
    ? { commit: desc.commit, file: desc.file, blob } : undefined;
}

function allowedPath(root, file) {
  const source = path.join(root, safeFile(file));
  const info = fs.lstatSync(source);
  assert.ok(info.isFile() && path.relative(root, fs.realpathSync(source)) === path.normalize(file),
    'Frozen input must be a regular file inside its root: ' + file);
  assert.ok(info.size <= format.maximumBytes, 'Frozen input exceeds size limit: ' + file);
  return { source, size: info.size };
}

function tarHeader(file, bytes) {
  const header = Buffer.alloc(BLOCK);
  const digits = (n, width) => n.toString(8).padStart(width, '0');
  header.write(file, 0, 100, 'ascii');
  header.write('0000600\0', 100, 'ascii');
  header.write('0000000\0', 108, 'ascii');
  header.write('0000000\0', 116, 'ascii');
  header.write(digits(bytes, 11) + '\0', 124, 'ascii');
  header.write('00000000000\0', 136, 'ascii');
  header.fill(32, 148, 156);
  header[156] = 48;
  header.write('ustar\0', 257, 'ascii');
  header.write('00', 263, 'ascii');
  const checksum = header.reduce((sum, byte) => sum + byte, 0);
  header.write(digits(checksum, 6) + '\0 ', 148, 'ascii');
  return header;
}

async function* archiveFiles(root, entries) {
  for (const entry of entries) {
    yield tarHeader(entry.file, entry.bytes);
    const { source, size } = allowedPath(root, entry.file);
    assert.equal(size, entry.bytes, 'Frozen input length changed: ' + entry.file);
    const digest = createHash('sha256');
    let bytes = 0;
    for await (const chunk of fs.createReadStream(source)) {
      bytes += chunk.length;
      assert.ok(bytes <= entry.bytes, 'Frozen input grew: ' + entry.file);
      digest.update(chunk);
      yield chunk;
    }
    assert.equal(bytes, entry.bytes, 'Frozen input length changed: ' + entry.file);
    assert.equal(digest.digest('hex'), entry.digest, 'Frozen input changed: ' + entry.file);
    if (padded(bytes) > bytes) yield Buffer.alloc(padded(bytes) - bytes);
  }
  yield Buffer.alloc(2 * BLOCK);
}

export async function stage(frozenDir, outputDir) {
  assert.ok(frozenDir && outputDir, 'Usage: stage-fill-input.mjs <frozen-dir> <output-dir>');
  assert.equal(process.versions.node.split('.')[0], '24', 'Node.js 24 is required');
  const key = inputKey();
  const frozen = fs.realpathSync(frozenDir);
  const rosterFile = 'cloud-input-roster.json';
  const rosterPath = allowedPath(frozen, rosterFile).source;
  const roster = readJson(rosterPath);
  const provenance = readJson(allowedPath(frozen, 'scope-provenance.json').source);
  const allowlistSource = allowedPath(frozen, 'cloud-files-to-package.txt');
  assert.ok(allowlistSource.size <= 2 * 1024 * 1024, 'Allowlist exceeds size limit');
  const allowlist = fs.readFileSync(allowlistSource.source, 'utf8').trimEnd().split(/\r?\n/);
  verifyRoster(roster, provenance, allowlist);

  const baseCommit = git(repo, ['rev-parse', 'HEAD'], 4096).toString('ascii').trim();
  assert.ok(oid.test(baseCommit), 'No Git HEAD commit');
  const baseTree = gitTree(repo, baseCommit);
  const oldFiles = format.legacyPaths.filter((file) => allowlist.includes(file));
  let oldTree;
  try {
    oldTree = oldFiles.length ? gitTree(repo, format.legacyCommit, oldFiles) : new Map();
  } catch {
    throw new Error('Fetch the pinned public Git commit ' + format.legacyCommit + ' before staging');
  }
  const aliases = new Map([
    ['baseline-fill.js', 'data/hist-admin-fill.js'],
    ['canonical-builder-source.mjs', 'scripts/build-hist-admin-fill.mjs'],
  ]);
  const files = [];
  for (const file of [...allowlist].sort()) {
    const { source, size } = allowedPath(frozen, file);
    const digest = file === rosterFile ? hash(fs.readFileSync(rosterPath)) : roster.files[file];
    const entry = { file, bytes: size, digest };
    const legacy = format.legacyPaths.includes(file);
    const gitSource = exactGitFile(repo, {
      tree: legacy ? oldTree : baseTree, commit: legacy ? format.legacyCommit : baseCommit,
      file: legacy ? file : aliases.get(file) || file,
    }, entry);
    if (legacy) assert.ok(gitSource, 'Pinned regional Git blob differs from frozen input: ' + file);
    if (gitSource) {
      assert.equal(hash(fs.readFileSync(source)), digest, 'Frozen Git-backed input differs from its roster: ' + file);
      entry.git = gitSource;
    }
    files.push(entry);
  }

  assert.equal(files.filter((entry) => entry.file !== rosterFile).reduce((total, entry) => total + entry.bytes, 0),
    roster.bytes, 'Frozen file lengths differ from the roster');
  assert.ok(files.reduce((total, entry) => total + entry.bytes, 0) <= format.maximumBytes, 'Frozen files exceed size limit');
  const iv = randomBytes(12);
  const manifest = { version: format.version, algorithm: format.algorithm, baseCommit,
    legacyCommit: format.legacyCommit, iv: iv.toString('hex'), files };
  const cipher = createCipheriv(format.algorithm, key, iv);
  cipher.setAAD(authenticatedData(manifest));

  fs.mkdirSync(outputDir, { recursive: true });
  const output = fs.realpathSync(outputDir);
  const archive = path.join(output, format.archive);
  const contract = path.join(output, format.contract);
  assert.ok(!fs.existsSync(archive) && !fs.existsSync(contract), 'Output archive and contract must be absent');
  const work = fs.mkdtempSync(path.join(output, '.fill-stage-'));
  const tmpArchive = path.join(work, format.archive);
  const tmpContract = path.join(work, format.contract);
  let linkedArchive = false;
  let linkedContract = false;
  try {
    const archiveInputs = files.filter((entry) => !entry.git);
    const digest = createHash('sha256');
    let length = 0;
    const measure = new Transform({
      transform(chunk, _encoding, done) {
        length += chunk.length;
        digest.update(chunk);
        done(null, chunk);
      },
    });
    await pipeline(Readable.from(archiveFiles(frozen, archiveInputs)), createGzip(), cipher, measure,
      fs.createWriteStream(tmpArchive, { flags: 'wx', mode: 0o600 }));
    const encrypted = { bytes: length, digest: digest.digest('hex'), tag: cipher.getAuthTag().toString('hex') };
    fs.writeFileSync(tmpContract, JSON.stringify({ manifest, encrypted }, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    fs.linkSync(tmpArchive, archive);
    linkedArchive = true;
    fs.linkSync(tmpContract, contract);
    linkedContract = true;
    console.log('Staged ' + archiveInputs.length + ' encrypted files and ' + (files.length - archiveInputs.length)
      + ' exact Git references (' + encrypted.bytes + ' encrypted bytes)');
  } finally {
    if (linkedArchive && !linkedContract) fs.unlinkSync(archive);
    if (fs.existsSync(tmpContract)) fs.unlinkSync(tmpContract);
    if (fs.existsSync(tmpArchive)) fs.unlinkSync(tmpArchive);
    fs.rmdirSync(work);
  }
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  stage(...process.argv.slice(2)).catch((error) => {
    console.error('Fill input staging failed: ' + error.message);
    process.exitCode = 1;
  });
}
