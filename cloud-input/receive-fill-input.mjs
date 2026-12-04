import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createDecipheriv, createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import format from './fill-input-format.json' with { type: 'json' };

export { format };
export const BLOCK = 512;
const sha256 = /^[a-f0-9]{64}$/;
const oid = /^[a-f0-9]{40}$/;
export const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
export const padded = (size) => Math.ceil(size / BLOCK) * BLOCK;

export function inputKey() {
  const key = process.env[format.keyEnvironment];
  assert.ok(typeof key === 'string' && /^[a-fA-F0-9]{64}$/.test(key),
    format.keyEnvironment + ' must be a 64-digit hexadecimal AES key');
  return Buffer.from(key, 'hex');
}

function childEnvironment() {
  const env = { ...process.env, GIT_NO_REPLACE_OBJECTS: '1' };
  delete env[format.keyEnvironment];
  return env;
}

export function git(root, args, maxBuffer = 32 * 1024 * 1024) {
  return execFileSync('git', ['-C', root, ...args], {
    maxBuffer, env: childEnvironment(), stdio: ['ignore', 'pipe', 'pipe'],
  });
}

export function safeFile(file) {
  assert.ok(typeof file === 'string' && file.length <= 100 && file.split('/').every((part) =>
    /^[a-z0-9_.@+~-]+$/i.test(part) && !part.startsWith('-') && !part.endsWith('.') &&
    !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)), 'Unsafe archive path');
  return file;
}

function uniqueFiles(paths) {
  const seen = new Set();
  for (const file of paths) {
    const id = safeFile(file).toLowerCase();
    assert.ok(!seen.has(id), 'Duplicate archive path');
    seen.add(id);
  }
  for (const id of seen) {
    const parts = id.split('/');
    for (let i = 1; i < parts.length; i++) assert.ok(!seen.has(parts.slice(0, i).join('/')), 'File used as a directory');
  }
}

export function readJson(file, max = 2 * 1024 * 1024) {
  const st = fs.lstatSync(file);
  assert.ok(st.isFile() && st.size <= max, 'Invalid manifest file');
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function verifyRoster(roster, provenance, files) {
  assert.ok(Array.isArray(roster.scope) && roster.scope.length === format.countryCount
    && roster.scope.every((code) => /^[A-Z]{3}$/.test(code)) && new Set(roster.scope).size === format.countryCount,
  'Invalid country scope');
  assert.deepEqual(provenance.scope, roster.scope, 'Frozen country scope mismatch');
  assert.equal(roster.requiredNodeMajor, 24, 'Node.js major version mismatch');
  assert.equal(Object.keys(provenance.inputs).length, format.canonicalInputCount, 'Unexpected canonical input count');
  assert.ok(Object.keys(roster.files).every((file) => sha256.test(roster.files[file])), 'Invalid roster digest');
  const listed = [...Object.keys(roster.files), 'cloud-input-roster.json'].sort();
  uniqueFiles(listed);
  assert.equal(roster.fileCount, listed.length - 1, 'Invalid roster file count');
  assert.deepEqual([...roster.filesToUpload].sort(), listed, 'Invalid roster allowlist');
  assert.deepEqual([...files].sort(), listed, 'Contract/roster path mismatch');
  for (const [file, record] of Object.entries(provenance.inputs)) {
    assert.ok(sha256.test(record.sha), 'Invalid canonical digest');
    const digest = file === 'scripts/build-hist-admin-fill.mjs' ? provenance.adapterSHA : record.sha;
    assert.equal(roster.files[file], digest, 'Frozen canonical input mismatch: ' + file);
  }
  assert.equal(roster.files['canonical-builder-source.mjs'], provenance.inputs['scripts/build-hist-admin-fill.mjs'].sha);
  assert.equal(roster.files['canonical-builder-source.mjs'], provenance.canonicalSHA);
  assert.equal(roster.files['baseline-fill.js'], provenance.baselineSHA);
  assert.equal(roster.files['cache-histrecon/recon-withheld.json'], provenance.withheld);
}

export function authenticatedData(manifest) {
  return Buffer.from(JSON.stringify(manifest));
}

function validateManifest(manifest) {
  assert.equal(manifest.version, format.version);
  assert.equal(manifest.algorithm, format.algorithm);
  assert.ok(oid.test(manifest.baseCommit) && manifest.legacyCommit === format.legacyCommit, 'Invalid source commit');
  assert.ok(/^[a-f0-9]{24}$/.test(manifest.iv), 'Invalid AES-GCM nonce');
  assert.ok(Array.isArray(manifest.files) && manifest.files.length > format.canonicalInputCount
    && manifest.files.length <= 10000, 'Invalid contract file count');
  uniqueFiles(manifest.files.map(({ file }) => file));
  let total = 0;
  for (const entry of manifest.files) {
    const { file, bytes, digest, git: source } = entry;
    assert.ok(Number.isSafeInteger(bytes) && bytes >= 0 && bytes <= format.maximumBytes && sha256.test(digest),
      'Invalid file length or digest');
    total += bytes;
    if (format.legacyPaths.includes(file)) assert.equal(source?.commit, format.legacyCommit, 'Legacy input must use its public Git blob');
    if (!source) continue;
    assert.ok(oid.test(source.blob) && [manifest.baseCommit, format.legacyCommit].includes(source.commit),
      'Invalid Git blob reference');
    safeFile(source.file);
    if (source.commit === format.legacyCommit) assert.ok(format.legacyPaths.includes(file) && source.file === file);
  }
  assert.ok(total <= format.maximumBytes, 'Frozen files exceed size limit');
  for (const file of ['cloud-input-roster.json', 'scope-provenance.json', 'verify-cloud-fill-inputs.mjs']) {
    assert.ok(manifest.files.some((entry) => entry.file === file), 'Missing required input: ' + file);
  }
}

function extractTar(archive, entries, write) {
  let cursor = 0;
  const byFile = new Map(entries.map((entry) => [entry.file, entry]));
  const zero = (bytes) => bytes.every((byte) => byte === 0);
  while (cursor + 2 * BLOCK <= archive.length) {
    const header = archive.subarray(cursor, cursor + BLOCK);
    if (zero(header)) {
      assert.equal(cursor + 2 * BLOCK, archive.length, 'Unexpected tar trailing bytes');
      assert.ok(zero(archive.subarray(cursor)), 'Malformed tar trailer');
      assert.equal(byFile.size, 0, 'Archive omitted listed files');
      return;
    }
    assert.equal(header.toString('ascii', 257, 263), 'ustar\0', 'Invalid tar format');
    assert.equal(header[156], 48, 'Tar only allows regular files');
    assert.ok(zero(header.subarray(157, 257)) && zero(header.subarray(345, 500)), 'Tar links and prefixes are prohibited');
    const checksum = header.toString('ascii', 148, 154);
    assert.match(checksum, /^[0-7]{6}$/);
    const sum = header.reduce((total, byte, i) => total + (i >= 148 && i < 156 ? 32 : byte), 0);
    assert.equal(sum, parseInt(checksum, 8), 'Invalid tar header checksum');
    const filename = header.subarray(0, 100);
    const end = filename.indexOf(0);
    const file = safeFile(filename.subarray(0, end < 0 ? 100 : end).toString('latin1'));
    assert.ok(end < 0 || zero(filename.subarray(end)), 'Invalid tar filename padding');
    const entry = byFile.get(file);
    assert.ok(entry, 'Unexpected archive member: ' + file);
    const size = header.toString('ascii', 124, 135);
    assert.match(size, /^[0-7]{11}$/);
    assert.equal(parseInt(size, 8), entry.bytes, 'Tar member size mismatch: ' + file);
    cursor += BLOCK;
    assert.ok(cursor + padded(entry.bytes) <= archive.length, 'Truncated tar member');
    write(entry, archive.subarray(cursor, cursor + entry.bytes));
    assert.ok(zero(archive.subarray(cursor + entry.bytes, cursor + padded(entry.bytes))), 'Invalid tar data padding');
    cursor += padded(entry.bytes);
    byFile.delete(file);
  }
  throw new Error('Missing tar trailer');
}

export function receive(checkout, inputDir, scratch) {
  assert.ok(checkout && inputDir && scratch, 'Usage: receive-fill-input.mjs <cloud-checkout> <input-dir> <new-scratch-dir>');
  assert.equal(process.versions.node.split('.')[0], '24', 'Node.js 24 is required');
  const key = inputKey();
  const { manifest, encrypted } = readJson(path.join(inputDir, format.contract));
  validateManifest(manifest);
  assert.ok(Number.isSafeInteger(encrypted?.bytes) && encrypted.bytes > 0 && encrypted.bytes <= format.maximumBytes
    && sha256.test(encrypted.digest) && /^[a-f0-9]{32}$/.test(encrypted.tag), 'Invalid encrypted archive metadata');
  const archiveFile = path.join(inputDir, format.archive);
  const stat = fs.lstatSync(archiveFile);
  assert.ok(stat.isFile() && stat.size === encrypted.bytes, 'Encrypted archive length mismatch');
  const ciphertext = fs.readFileSync(archiveFile);
  assert.equal(ciphertext.length, encrypted.bytes, 'Encrypted archive changed while reading');
  assert.equal(hash(ciphertext), encrypted.digest, 'Encrypted archive digest mismatch');
  const decipher = createDecipheriv(format.algorithm, key, Buffer.from(manifest.iv, 'hex'));
  decipher.setAAD(authenticatedData(manifest));
  decipher.setAuthTag(Buffer.from(encrypted.tag, 'hex'));
  const compressed = decipher.update(ciphertext);
  decipher.final();
  const fromArchive = manifest.files.filter((entry) => !entry.git);
  const expected = fromArchive.reduce((sum, entry) => sum + BLOCK + padded(entry.bytes), 2 * BLOCK);
  const archive = gunzipSync(compressed, { maxOutputLength: expected });
  assert.equal(archive.length, expected, 'Tar archive length mismatch');

  const destination = path.resolve(scratch);
  const parent = fs.realpathSync(path.dirname(destination));
  const target = path.join(parent, path.basename(destination));
  assert.ok(!fs.existsSync(target), 'Scratch directory must not exist');
  const temp = fs.mkdtempSync(path.join(parent, '.fill-receive-'));
  try {
    const write = ({ file, bytes, digest }, contents) => {
      assert.equal(contents.length, bytes, 'Frozen length mismatch: ' + file);
      assert.equal(hash(contents), digest, 'Frozen SHA-256 mismatch: ' + file);
      const output = path.join(temp, file);
      fs.mkdirSync(path.dirname(output), { recursive: true });
      fs.writeFileSync(output, contents, { flag: 'wx', mode: 0o600 });
    };
    extractTar(archive, fromArchive, write);
    for (const entry of manifest.files.filter((item) => item.git)) {
      const source = entry.git;
      let bytes;
      try {
        bytes = git(checkout, ['cat-file', 'blob', source.blob], Math.max(entry.bytes + 1024, 4096));
      } catch {
        throw new Error('Required Git blob unavailable for ' + source.file + ' at ' + source.commit);
      }
      write(entry, bytes);
    }
    const roster = readJson(path.join(temp, 'cloud-input-roster.json'));
    const provenance = readJson(path.join(temp, 'scope-provenance.json'));
    verifyRoster(roster, provenance, manifest.files.map((entry) => entry.file));
    for (const { file, digest } of manifest.files) {
      if (file !== 'cloud-input-roster.json') assert.equal(roster.files[file], digest, 'Roster SHA-256 mismatch: ' + file);
    }
    execFileSync(process.execPath, ['verify-cloud-fill-inputs.mjs'], {
      cwd: temp, env: childEnvironment(), stdio: ['ignore', 'inherit', 'inherit'],
    });
    fs.renameSync(temp, target);
  } finally {
    if (fs.existsSync(temp) && path.dirname(fs.realpathSync(temp)) === parent) fs.rmSync(temp, { recursive: true, force: true });
  }
  console.log('Restored and verified ' + manifest.files.length + ' files, including ' + format.canonicalInputCount + ' canonical inputs');
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  try {
    receive(...process.argv.slice(2));
  } catch (error) {
    console.error('Fill input receipt failed: ' + error.message);
    process.exitCode = 1;
  }
}
