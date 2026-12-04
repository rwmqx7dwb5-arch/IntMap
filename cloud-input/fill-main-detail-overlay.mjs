import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  appendFileSync, createReadStream, createWriteStream, linkSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { assetUrl, filesUnder, packSet, storeEntry, storeFromArchive } from '../scripts/data-assets.mjs';
import { filterFragment } from './reindex-fill-detail.mjs';

const repo = 'rwmqx7dwb5-arch/IntMap';
const branch = 'feat/hist-fill-detail-cloud';
const workflow = '.github/workflows/developer-build.yml';
const overlayStep = 'Overlay only the verified Fill scope on the pinned main archive';
const global = '__HISTADMFILL';
const scopeIndex = 'index-hist-admin-fill.json';
const fragment = /^hist-admin-fill-[a-f0-9]{16}\.json$/u;
const basename = /^[a-z0-9][a-z0-9._-]*$/u;
const hashPattern = /^[a-f0-9]{64}$/u;
const revisionPattern = /^[a-f0-9]{40}$/u;
const requestPattern = /^(?:[a-f0-9]{22}|[a-f0-9]{24})$/u;
const numberPattern = /^[1-9][0-9]*$/u;
const main = {
  commit: '188e26147dcad467900cd5be2038aaddec1a85af',
  manifestSha256: 'fa710dc3b01e60e2a9b8d6afe49f3aeaea8f2b5591478bf6f0345bba72c82ee8',
  directory: { sha256: 'b384f43c825adb14d60f5ff3f97513a48f64522ab9b1d8d9e954fe220077d7df', files: 9802, bytes: 877182790 },
  release: { tag: 'data-border-detail-b384f43c825a', asset: 'border-detail-b384f43c825a.tar.gz',
    sha256: '6edadab08b79cf9be6494c026294909eafe1455fd0a685436f1b034d526cf3d4', bytes: 230820588 },
  indexSha256: 'b7790d836c5bfc170185c9dfd1e73eeb422b5bb550610df3d4bafba78a9acabf',
};
const donor = {
  publishedRun: '47436618621',
  directory: { sha256: '0b27deaf10c3df5db1b4dde3a123a7f3e9fdbb055a0ce1a99ae1183ba94ca3d9', files: 10233, bytes: 882407776 },
  release: { tag: 'data-border-detail-0b27deaf10c3', asset: 'border-detail-0b27deaf10c3.tar.gz',
    sha256: 'f0cc4dfe1cc48393bb3b89993f339e8d8941518a2e57beb2ccb4a3169d27c111', bytes: 232295278 },
  indexSha256: 'c5b5aeadf8373c3fc62029d3dedd50a1a29def5f2e5348f936e41d9f46e5eef0',
  stats: { records: 3230, refined: 3230, retained: 0, vertices: 505622, bytes: 11463192, chunks: 714 },
  emptyPartsRows: 296,
};
const fill = {
  commit: 'ba205a4ef2c2a0fef2433c22274af9f6dda3756f',
  gitBlob: '68a29e870a72ac1e979465b67e41288811a4ddda',
  sha256: '3a0f4d35cabe6e65e6d0f83ab66dbfa1096559180d7048e02fc53d81e3d653f4',
  dateSha256: 'aa0f797bf68c695f9313b4ecaac312fac7fafc54ba5c9b2c9496d8207c019804',
  ringSha256: 'aaf2890c19dd26c6291736734991bdfcc5af101b18ed294b18ab241ac37ad9ce',
  rings: 4474,
  rows: 3230,
};
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const fileSpec = bytes => ({ sha256: sha(bytes), bytes: bytes.length });
const own = name => name === scopeIndex || fragment.test(name);
const byName = ([a], [b]) => a < b ? -1 : a > b ? 1 : 0;

export function describe(files) {
  const hash = createHash('sha256');
  let bytes = 0;
  for (const [name, spec] of [...files].sort(byName)) {
    bytes += spec.bytes;
    hash.update(name + '\0' + spec.sha256 + '\n');
  }
  return { sha256: hash.digest('hex'), files: files.size, bytes };
}

export function transplantPlan(base, incoming) {
  assert.ok(base.has(scopeIndex) && incoming.has(scopeIndex), 'Missing Fill scope index');
  const outside = new Map([...base].filter(([name]) => !own(name)));
  const prior = new Map([...base].filter(([name]) => own(name)));
  for (const [name, spec] of incoming) {
    assert.ok(own(name), 'Donor attempted a non-Fill path: ' + name);
    if (name !== scopeIndex && prior.has(name)) {
      assert.deepEqual(spec, prior.get(name), 'Same content address has different bytes: ' + name);
    }
  }
  const result = new Map([...outside, ...incoming]);
  return { outside, prior, result };
}

function inventory(dir) {
  return new Map(filesUnder(dir).map(name => {
    assert.match(name, basename, 'Border-detail archive must contain flat, safe filenames');
    return [name, fileSpec(readFileSync(path.join(dir, name)))];
  }));
}

function auditedTree(dir, files, { detailAssets, loadIndex }) {
  const root = JSON.parse(readFileSync(path.join(dir, 'index.json')));
  assert.equal(root.external?.[global], scopeIndex);
  const index = loadIndex(dir);
  const scope = index.sets[global];
  assert.ok(scope && Object.keys(scope).length);
  const other = Object.fromEntries(Object.entries(index.sets).filter(([name]) => name !== global));
  assert.ok([...detailAssets({ sets: other })].every(name => !own(name)), 'A non-Fill set references a Fill asset');
  const parts = detailAssets({ sets: { [global]: scope } });
  assert.ok([...parts].every(name => fragment.test(name)), 'Fill references assets outside its own namespace');
  assert.deepEqual(new Set(['index.json', ...Object.values(root.external), ...detailAssets(index)]), new Set(files.keys()),
    'Missing or orphaned asset');
  const owned = new Map([...files].filter(([name]) => own(name)));
  assert.deepEqual(new Set(owned.keys()), new Set([scopeIndex, ...parts]), 'Unexpected Fill assets exist');
  return { index, owned };
}

function auditDonor(dir, approved, overview, expectedPublisher, { geometryOf, geometryKey }) {
  const { index, owned } = approved;
  assert.equal(owned.get(scopeIndex).sha256, donor.indexSha256, 'Unreviewed Fill scope index');
  assert.deepEqual(index.stats[global], donor.stats);
  assert.deepEqual(index.publishers[global], expectedPublisher);
  const entries = index.sets[global];
  assert.equal(Object.keys(entries).length, fill.rows);
  const claimsByPart = new Map();
  let emptyPartsRows = 0;
  for (const [i, row] of overview.feats.entries()) {
    const [key, parts] = entries[i];
    assert.match(row[10], /^[A-Z]{2}-[A-Z0-9]+~?$/u);
    assert.equal(key, geometryKey(geometryOf(overview, row)), 'Wrong donor geometry at Fill row ' + i);
    assert.ok(Array.isArray(parts));
    if (!parts.length) emptyPartsRows++;
    const seen = new Set();
    for (const [name, bounds] of parts) {
      assert.match(name, fragment);
      assert.ok(!seen.has(name), 'Duplicate reference to one Fill fragment');
      seen.add(name);
      assert.ok(bounds.length === 4 && bounds.every(Number.isFinite) && bounds[0] <= bounds[2] && bounds[1] <= bounds[3]);
      if (!claimsByPart.has(name)) claimsByPart.set(name, new Map());
      const byGeometry = claimsByPart.get(name);
      if (!byGeometry.has(key)) byGeometry.set(key, { isos: new Set(), bounds: [] });
      const claim = byGeometry.get(key);
      claim.isos.add(row[10]);
      if (!claim.bounds.some(prior => prior.every((value, n) => value === bounds[n]))) claim.bounds.push(bounds);
    }
  }
  assert.equal(emptyPartsRows, donor.emptyPartsRows);
  assert.equal(claimsByPart.size, donor.stats.chunks);
  let vertices = 0, bytes = 0;
  for (const [name, claims] of claimsByPart) {
    const original = readFileSync(path.join(dir, name));
    assert.deepEqual(fileSpec(original), owned.get(name));
    const checked = filterFragment(name, original, claims, claims, expectedPublisher.licence);
    assert.ok(!checked.rewritten && checked.name === name && checked.body === original);
    vertices += checked.vertices;
    bytes += original.length;
  }
  assert.equal(vertices, donor.stats.vertices);
  assert.equal(bytes, donor.stats.bytes);
  return { stats: donor.stats, emptyPartsRows, indexSha256: donor.indexSha256 };
}

async function fetchArchive(set, scratch) {
  const file = path.join(scratch, set.release.asset);
  const response = await fetch(assetUrl({ repo }, set), { signal: AbortSignal.timeout(300_000) });
  assert.ok(response.ok && response.body, 'Pinned release asset returned HTTP ' + response.status);
  const hash = createHash('sha256');
  let bytes = 0;
  const audit = new Transform({ transform(chunk, _, callback) {
    bytes += chunk.byteLength;
    if (bytes > set.release.bytes) return callback(new Error('Pinned archive exceeds the approved byte count'));
    hash.update(chunk);
    callback(null, chunk);
  } });
  await pipeline(Readable.fromWeb(response.body), audit, createWriteStream(file, { flags: 'wx' }));
  assert.deepEqual({ sha256: hash.digest('hex'), bytes }, { sha256: set.release.sha256, bytes: set.release.bytes });
  await storeFromArchive('border-detail', set, file);
  return storeEntry('border-detail', set.sha256);
}

async function run(out) {
  assert.ok(out && process.env.RUNNER_TEMP, 'Specify a fresh runner artifact directory');
  const { GITHUB_RUN_ID: runId, GITHUB_RUN_ATTEMPT: runAttempt, GITHUB_SHA: revision, REQUEST: request } = process.env;
  assert.match(runId, numberPattern);
  assert.match(runAttempt, numberPattern);
  assert.match(revision, revisionPattern);
  assert.match(request, requestPattern);
  assert.equal(execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), revision);
  const [indexTools, geometryTools, { requireModule }] = await Promise.all([
    import('../scripts/build-border-detail.mjs'),
    import('../scripts/histborders/precision.mjs'),
    import('../scripts/lib/import-module.mjs'),
  ]);
  const { geometryKey } = requireModule('js/border-coast.js').IntMapBorderCoast;
  const scratch = mkdtempSync(path.join(process.env.RUNNER_TEMP, 'fill-main-detail.'));
  process.env.INTMAP_DATA_STORE = path.join(scratch, 'assets');
  mkdirSync(out);

  const raw = await fetch(`https://raw.githubusercontent.com/${repo}/${main.commit}/data-assets.json`,
    { signal: AbortSignal.timeout(30_000) });
  assert.ok(raw.ok, 'Pinned main manifest returned HTTP ' + raw.status);
  const bytes = Buffer.from(await raw.arrayBuffer());
  assert.equal(sha(bytes), main.manifestSha256, 'Pinned main manifest changed');
  const manifest = JSON.parse(bytes);
  assert.equal(manifest.repo, repo);
  const baseSet = manifest.sets['border-detail'];
  assert.equal(baseSet.path, 'data/border-detail');
  assert.equal(baseSet.kind, 'dir');
  assert.equal(baseSet.builder, 'scripts/build-border-detail.mjs');
  const { sha256, files, bytes: directoryBytes } = baseSet;
  assert.deepEqual({ sha256, files, bytes: directoryBytes }, main.directory);
  assert.deepEqual(baseSet.release, main.release);
  const donorSet = { ...donor.directory, path: baseSet.path, kind: baseSet.kind, release: donor.release };

  const overviewBytes = readFileSync(new URL('./fill-reviewed.js', import.meta.url));
  assert.equal(sha(overviewBytes), fill.sha256, 'Wrong product Fill overview');
  assert.equal(createHash('sha1').update(`blob ${overviewBytes.length}\0`).update(overviewBytes).digest('hex'), fill.gitBlob);
  const text = overviewBytes.toString('utf8').trim();
  const wrapper = `window.${global}=`;
  assert.ok(text.startsWith(wrapper) && text.endsWith(';'));
  const overview = JSON.parse(text.slice(wrapper.length, -1));
  assert.equal(overview.feats.length, fill.rows);
  assert.equal(overview.rings.length, fill.rings);
  assert.equal(sha(JSON.stringify(overview.feats.map(row => row.slice(2, 8)))), fill.dateSha256);
  assert.equal(sha(JSON.stringify(overview.rings)), fill.ringSha256);
  const inputContract = new URL('./input-contract.json', import.meta.url);
  const contractBytes = readFileSync(inputContract);
  assert.equal(sha(contractBytes), 'a43d803d9bddbe69d10bc3f55997f2120c500b9576d0612a9301d7eba34ff869');
  const contract = JSON.parse(contractBytes);
  assert.equal(contract.newOverview.sha256, fill.sha256);

  const [baseDir, donorDir] = await Promise.all([fetchArchive(baseSet, scratch), fetchArchive(donorSet, scratch)]);
  const baseFiles = inventory(baseDir), donorFiles = inventory(donorDir);
  assert.deepEqual(describe(baseFiles), main.directory);
  assert.deepEqual(describe(donorFiles), donor.directory);
  const base = auditedTree(baseDir, baseFiles, indexTools), incoming = auditedTree(donorDir, donorFiles, indexTools);
  const previousIndex = base.owned.get(scopeIndex);
  assert.equal(previousIndex.sha256, main.indexSha256, 'Fill index differs from the pinned base release');
  const previousStats = base.index.stats[global];
  assert.ok(['records', 'refined', 'retained', 'vertices', 'bytes', 'chunks']
    .every(key => Number.isSafeInteger(previousStats?.[key]) && previousStats[key] >= 0), 'Missing main Fill index statistics');
  for (const key of ['v', 'source', 'targetTolerance', 'decimals', 'inlandKm']) {
    assert.deepEqual(incoming.index[key], base.index[key], 'Archive format differs: ' + key);
  }
  const scope = auditDonor(donorDir, incoming, overview, contract.donor.publisher, { ...geometryTools, geometryKey });
  const { outside, prior, result: expectedFiles } = transplantPlan(baseFiles, incoming.owned);
  const previousScope = { ...describe(prior), indexSha256: previousIndex.sha256, stats: previousStats };
  assert.equal(previousScope.sha256, 'f6c3795f0e87e5410c47a135788d84b3bd9f5162adf038c7c00ff5a52b526b63');
  assert.equal(outside.get('index.json').sha256, 'dfdec9078c52896d84fa5d39d2d742c37ed94c6980c61857b791afcf04388fe0');
  assert.equal(previousScope.files, previousStats.chunks + 1, 'Main Fill fragment count disagrees with its index');
  assert.equal(previousScope.bytes, previousStats.bytes + previousIndex.bytes, 'Main Fill fragment bytes disagree with its index');
  const expected = describe(expectedFiles);
  assert.equal(expected.files, 10240);
  assert.equal(expected.bytes, 883741052);
  assert.notEqual(expected.sha256, main.directory.sha256, 'Main already carries this exact Fill payload');
  assert.notEqual(expected.sha256, donor.directory.sha256, 'Composite donor cannot be republished unchanged');

  const staged = path.join(scratch, 'border-detail');
  mkdirSync(staged);
  for (const name of expectedFiles.keys()) {
    linkSync(path.join(own(name) ? donorDir : baseDir, name), path.join(staged, name));
  }
  const observed = inventory(staged);
  assert.deepEqual(observed, expectedFiles);
  assert.deepEqual(new Map([...observed].filter(([name]) => !own(name))), outside);
  const final = auditedTree(staged, observed, indexTools).index;
  const joined = { ...base.index };
  for (const key of ['sets', 'stats', 'publishers']) {
    joined[key] = { ...base.index[key], [global]: incoming.index[key][global] };
  }
  assert.deepEqual(final, joined, 'Another set was modified');
  const id = expected.sha256.slice(0, 12);
  const asset = `border-detail-${id}.tar.gz`;
  const packed = await packSet(staged, baseSet, path.join(out, asset));
  const receipt = { version: 1, scope: global, runId, runAttempt, revision, request,
    base: main, donor, fill, previousScope, includedScope: { ...scope, directory: describe(incoming.owned) },
    unchangedOutsideScope: describe(outside), rootIndexSha256: outside.get('index.json').sha256,
    result: expected, release: { tag: `data-border-detail-${id}`, asset, ...packed } };
  const encoded = JSON.stringify(receipt, null, 2) + '\n';
  writeFileSync(path.join(out, 'receipt.json'), encoded, { flag: 'wx' });
  console.log(JSON.stringify({ scope: global, unchangedOutsideScope: receipt.unchangedOutsideScope,
    result: expected, release: receipt.release, receiptSha256: sha(encoded), runId, revision, request }));
}

function reviewedInputs() {
  assert.equal(process.env.GITHUB_REF, `refs/heads/${branch}`);
  assert.ok(process.env.GH_TOKEN, 'Publication requires the selected workflow token');
  const { REVIEWED_RUN: runId, REVIEWED_REVISION: revision, REVIEWED_REQUEST: request,
    REVIEWED_RECEIPT_SHA256: receiptSha256 = '', REVIEWED_ARCHIVE_SHA256: archiveSha256 = '' } = process.env;
  assert.match(runId, numberPattern);
  assert.match(revision, revisionPattern);
  assert.match(request, requestPattern);
  assert.ok(receiptSha256 || archiveSha256, 'Supply the reviewed receipt or archive SHA-256');
  if (receiptSha256) assert.match(receiptSha256, hashPattern);
  if (archiveSha256) assert.match(archiveSha256, hashPattern);
  return { runId, revision, request, receiptSha256, archiveSha256 };
}

const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' }).trim();
const api = endpoint => JSON.parse(gh('api', `repos/${repo}/${endpoint}`));

export function checkedRun(review, source, jobs, artifacts) {
  assert.equal(String(source.id), review.runId);
  assert.equal(source.repository?.full_name, repo);
  assert.equal(source.head_repository?.full_name, repo);
  assert.equal(source.head_branch, branch);
  assert.equal(source.head_sha, review.revision);
  assert.equal(source.path, workflow);
  assert.equal(source.event, 'workflow_dispatch');
  assert.equal(source.display_title, `Developer build ${review.request}`);
  assert.equal(source.status, 'completed');
  assert.equal(source.conclusion, 'success');
  assert.ok(Number.isSafeInteger(source.run_attempt) && source.run_attempt > 0);
  const executed = jobs.filter(job => job.conclusion !== 'skipped');
  assert.equal(executed.length, 1);
  const [job] = executed;
  assert.equal(String(job.run_id), review.runId);
  assert.equal(job.run_attempt, source.run_attempt);
  assert.equal(job.name, 'build');
  assert.equal(job.status, 'completed');
  assert.equal(job.conclusion, 'success');
  assert.equal(job.steps.find(({ name }) => name === overlayStep)?.conclusion, 'success',
    'The selected run did not execute the Fill-only verification');
  const candidates = artifacts.filter(entry => entry.name === 'developer-build');
  assert.equal(candidates.length, 1);
  assert.equal(candidates[0].expired, false);
  const artifactId = String(candidates[0].id);
  assert.match(artifactId, numberPattern);
  return { ...review, runAttempt: String(source.run_attempt), artifactId };
}

function checkReview(output) {
  const review = reviewedInputs();
  const source = api(`actions/runs/${review.runId}`);
  assert.ok(Number.isSafeInteger(source.run_attempt) && source.run_attempt > 0);
  const jobs = api(`actions/runs/${review.runId}/attempts/${source.run_attempt}/jobs`).jobs;
  const artifacts = api(`actions/runs/${review.runId}/artifacts`).artifacts;
  const checked = checkedRun(review, source, jobs, artifacts);
  writeFileSync(output, JSON.stringify(checked) + '\n', { flag: 'wx' });
  appendFileSync(process.env.GITHUB_OUTPUT, `artifact_id=${checked.artifactId}\n`);
}

function readReview(input, checked) {
  const receiptFile = path.join(input, 'receipt.json');
  assert.ok(lstatSync(receiptFile).isFile());
  const bytes = readFileSync(receiptFile);
  const receiptSha256 = sha(bytes);
  if (checked.receiptSha256) assert.equal(receiptSha256, checked.receiptSha256, 'Downloaded receipt differs from the reviewed bytes');
  const receipt = JSON.parse(bytes);
  assert.equal(receipt.version, 1);
  assert.equal(receipt.scope, global);
  for (const key of ['runId', 'runAttempt', 'revision', 'request']) assert.equal(receipt[key], checked[key]);
  assert.deepEqual(receipt.base, main);
  assert.deepEqual(receipt.donor, donor);
  assert.deepEqual(receipt.fill, fill);
  assert.equal(receipt.previousScope.indexSha256, main.indexSha256);
  assert.equal(receipt.previousScope.files, receipt.previousScope.stats.chunks + 1);
  assert.deepEqual(receipt.includedScope.stats, donor.stats);
  assert.equal(receipt.includedScope.indexSha256, donor.indexSha256);
  assert.equal(receipt.includedScope.emptyPartsRows, donor.emptyPartsRows);
  assert.equal(receipt.includedScope.directory.files, donor.stats.chunks + 1);
  assert.equal(receipt.previousScope.files + receipt.unchangedOutsideScope.files, main.directory.files);
  assert.equal(receipt.previousScope.bytes + receipt.unchangedOutsideScope.bytes, main.directory.bytes);
  assert.equal(receipt.result.files, receipt.unchangedOutsideScope.files + receipt.includedScope.directory.files);
  assert.equal(receipt.result.bytes, receipt.unchangedOutsideScope.bytes + receipt.includedScope.directory.bytes);
  for (const hash of [receipt.result.sha256, receipt.rootIndexSha256, receipt.unchangedOutsideScope.sha256,
    receipt.includedScope.directory.sha256, receipt.previousScope.sha256, receipt.release.sha256]) assert.match(hash, hashPattern);
  assert.notEqual(receipt.result.sha256, main.directory.sha256);
  assert.notEqual(receipt.result.sha256, donor.directory.sha256);
  const id = receipt.result.sha256.slice(0, 12);
  assert.equal(receipt.release.tag, `data-border-detail-${id}`);
  assert.equal(receipt.release.asset, `border-detail-${id}.tar.gz`);
  assert.ok(Number.isSafeInteger(receipt.release.bytes) && receipt.release.bytes > 0);
  if (checked.archiveSha256) assert.equal(receipt.release.sha256, checked.archiveSha256, 'Receipt describes a different archive than the reviewed run');
  assert.deepEqual(readdirSync(input).sort(), ['receipt.json', receipt.release.asset].sort());
  return { receipt, receiptSha256 };
}

async function checkedBytes(stream, expected) {
  const digest = createHash('sha256');
  let bytes = 0;
  for await (const chunk of stream) {
    bytes += chunk.byteLength;
    assert.ok(bytes <= expected.bytes, 'Archive exceeds the approved size');
    digest.update(chunk);
  }
  assert.deepEqual({ sha256: digest.digest('hex'), bytes }, { sha256: expected.sha256, bytes: expected.bytes });
}

function releaseRecord(tag) {
  const result = spawnSync('gh', ['api', `repos/${repo}/releases/tags/${tag}`], { encoding: 'utf8' });
  if (result.error) throw result.error;
  if (result.status === 0) return JSON.parse(result.stdout);
  assert.match(result.stderr, /\bHTTP 404\b/, 'Could not determine whether the release already exists');
  return null;
}

function currentMain() {
  const ref = api('git/ref/heads/main');
  assert.equal(ref.ref, 'refs/heads/main');
  assert.equal(ref.object.type, 'commit');
  const commit = ref.object.sha;
  assert.match(commit, revisionPattern);
  const manifest = api(`contents/data-assets.json?ref=${commit}`);
  assert.equal(manifest.encoding, 'base64');
  assert.equal(manifest.path, 'data-assets.json');
  const bytes = Buffer.from(manifest.content, 'base64');
  assert.equal(bytes.length, manifest.size);
  return { commit, manifestSha256: sha(bytes) };
}

async function publishReview(input, verification, out) {
  const review = reviewedInputs();
  const checked = JSON.parse(readFileSync(verification));
  for (const [key, value] of Object.entries(review)) assert.equal(checked[key], value);
  assert.match(checked.runAttempt, numberPattern);
  assert.match(checked.artifactId, numberPattern);
  const { receipt, receiptSha256 } = readReview(input, checked);
  const { GITHUB_RUN_ID: runId, GITHUB_RUN_ATTEMPT: runAttempt, GITHUB_SHA: revision, REQUEST: request } = process.env;
  assert.match(runId, numberPattern);
  assert.match(runAttempt, numberPattern);
  assert.match(revision, revisionPattern);
  assert.match(request, requestPattern);
  assert.equal(execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), revision);
  const { tag, asset, sha256, bytes } = receipt.release;
  const archive = path.join(input, asset);
  const stat = lstatSync(archive);
  assert.ok(stat.isFile());
  assert.equal(stat.size, bytes);
  await checkedBytes(createReadStream(archive), { sha256, bytes });
  mkdirSync(out);

  let release = releaseRecord(tag);
  const mode = release ? 'reused' : 'published';
  const observed = currentMain();
  if (!release) {
    assert.equal(observed.manifestSha256, main.manifestSha256, 'Main manifest diverged from the reviewed baseline');
    gh('release', 'create', tag, archive, '--repo', repo, '--target', observed.commit, '--prerelease', '--latest=false',
      '--title', `data: border-detail ${receipt.result.sha256.slice(0, 12)}`,
      '--notes', [
        'Dataset data/border-detail for IntMap, outside git.',
        `Content SHA-256: ${receipt.result.sha256}`,
        `${receipt.result.files} files, ${receipt.result.bytes} bytes.`,
        `Asset SHA-256: ${sha256}`,
        `Source: Developer build ${receipt.runId} with only the verified Fill scope transplanted.`,
      ].join('\n'));
    release = releaseRecord(tag);
  }
  assert.equal(release?.tag_name, tag);
  assert.equal(release.draft, false, 'This release is not public');
  const assets = release.assets.filter(entry => entry.name === asset);
  assert.equal(assets.length, 1, 'Public release does not provide the reviewed asset');
  const [record] = assets;
  assert.equal(record.state, 'uploaded');
  assert.equal(record.size, bytes);
  const url = assetUrl({ repo }, { release: receipt.release });
  assert.equal(record.browser_download_url, url);
  const response = await fetch(url, { signal: AbortSignal.timeout(300_000) });
  assert.ok(response.status === 200 && response.body, 'Public asset readback returned HTTP ' + response.status);
  await checkedBytes(Readable.fromWeb(response.body), { sha256, bytes });
  const publication = { runId, runAttempt, revision, request, mode, observedMain: observed,
    baselineCurrent: observed.manifestSha256 === main.manifestSha256, verifiedSource: checked, receiptSha256,
    readback: { sha256, bytes } };
  writeFileSync(path.join(out, 'receipt.json'), JSON.stringify({ ...receipt, url, publication }, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ mode, url, result: receipt.result, readback: publication.readback, runId }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [arg, ...rest] = process.argv.slice(2);
  if (arg === '--check-review') checkReview(...rest);
  else if (arg === '--publish-review') await publishReview(...rest);
  else await run(arg);
}
