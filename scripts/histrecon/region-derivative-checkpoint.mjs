import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, lstatSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pull, readManifest, storeFromArchive } from '../data-assets.mjs';

const MAIN_BASE = '5702b8d6b41cd44835e3b5594965d8c46d6e44a6';
const INPUT_REVISION = 'ca296e24fc3cbabf1ab13e5fdb27531dc4c0de19';
const INPUT_REQUEST = 'ca296e24fc3cbabf1ab13e5fd';
const DERIVATION_REVISION = '5894a206f7a4b6d93e4de79bd80ee58b904542a2';
const MANIFEST = 'data-assets.json';
const replayFiles = new Set([
  '.github/workflows/developer-build.yml',
  'scripts/histrecon/region-derivative-checkpoint.mjs',
  'scripts/histrecon/region-frontier-delta.mjs',
  'scripts/hist-line-precision.mjs',
  'tests/hist-line-precision-checks.test.mjs',
]);
const outputFiles = new Set([
  MANIFEST,
  'data/hist-admin-recon.js',
  'scripts/histrecon/atoms/catalogue-lock.json',
  'data/hist-admin-fill.js',
  'data/hist-admin-continuity.json',
  'data/border-coast.js',
  'data/hist-courses.js',
  'data/border-provenance-gaps.json',
  'data/hist-fidelity.json',
  'data/hist-continuity.json',
  'data/hist-coverage-holes.json',
  'data/hist-claims.json',
  'data/data-facts.json',
  'data/governance-ledger.json',
  'scripts/hist-region-cover-ledger.json',
  'scripts/hist-not-drawn-loans.json',
]);
const git = (...args) => execFileSync('git', args, { maxBuffer: 128 * 1024 * 1024 });
const gitText = (...args) => git(...args).toString('utf8').trim();
const hash = value => createHash('sha256').update(value).digest('hex');
const hashPattern = /^[a-f0-9]{64}$/u;
const nulList = bytes => bytes.toString('utf8').split('\0').filter(Boolean);

const [checkpointPath, revision] = process.argv.slice(2);
assert.ok(checkpointPath, 'Provide the downloaded checkpoint directory');
assert.match(revision, /^[a-f0-9]{40}$/u);
assert.equal(gitText('rev-parse', 'HEAD'), revision, 'Wrong replay checkout');
assert.equal(gitText('status', '--porcelain=v1', '--untracked-files=no'), '', 'Replay checkout has tracked modifications');
assert.equal(gitText('ls-remote', '--exit-code', 'origin', 'refs/heads/main').split(/\s+/u)[0],
  MAIN_BASE, 'The owner base advanced since the checkpoint was made');
assert.equal(gitText('rev-parse', DERIVATION_REVISION + '^'), INPUT_REVISION, 'Wrong derivation parent');
git('merge-base', '--is-ancestor', MAIN_BASE, INPUT_REVISION);
git('merge-base', '--is-ancestor', DERIVATION_REVISION, revision);
const replayChanges = nulList(git('diff', '--name-only', '--no-renames', '-z', DERIVATION_REVISION, revision));
assert.ok(replayChanges.every(path => replayFiles.has(path)),
  'The replay modifies derivation inputs: ' + replayChanges.filter(path => !replayFiles.has(path)).join(', '));

const root = resolve('.');
const checkpoint = resolve(checkpointPath);
const receipt = JSON.parse(readFileSync(join(checkpoint, 'receipt.json'), 'utf8'));
assert.equal(receipt.derivationRevision, DERIVATION_REVISION, 'Wrong derivation revision');
const input = receipt.input;
assert.equal(input.version, 1);
assert.equal(input.name, 'hist-recon-scoped');
assert.equal(input.revision, INPUT_REVISION);
assert.equal(input.request, INPUT_REQUEST);
for (const [field, path] of [['dataManifest', MANIFEST], ['packageLock', 'package-lock.json']]) {
  assert.equal(input[field], hash(git('show', INPUT_REVISION + ':' + path)), 'Wrong source input ' + path);
  assert.equal(input[field], hash(readFileSync(path)), 'Wrong replay input ' + path);
}
for (const digest of [input.patchSha256, input.withheldSha256]) assert.match(digest, hashPattern);

const patch = join(checkpoint, 'result.patch');
assert.equal(hash(readFileSync(patch)), receipt.patchSha256, 'Checkpoint patch digest differs');
const paths = nulList(git('apply', '--numstat', '-z', patch)).map(record => record.split('\t')[2]);
assert.ok(paths.includes(MANIFEST) && new Set(paths).size === paths.length && paths.every(path => outputFiles.has(path)),
  'Unexpected paths in checkpoint patch');
assert.deepEqual([...paths].sort(), [...receipt.paths].sort(), 'Patch paths differ from receipt');
git('apply', '--check', '--index', patch);

const { content, release } = receipt.asset;
assert.match(content.sha256, hashPattern);
assert.match(release.sha256, hashPattern);
for (const value of [content.files, content.bytes, release.bytes]) assert.ok(Number.isSafeInteger(value) && value > 0);
assert.equal(content.files, receipt.assetFiles);
const suffix = content.sha256.slice(0, 12);
assert.equal(release.tag, 'data-border-detail-' + suffix);
assert.equal(release.asset, 'border-detail-' + suffix + '.tar.gz');
const assetDir = join(checkpoint, 'asset');
assert.deepEqual(readdirSync(assetDir), [release.asset]);
const archive = join(assetDir, release.asset);
const archived = lstatSync(archive);
assert.ok(archived.isFile() && archived.size === release.bytes, 'Checkpoint archive size differs');
const archiveHash = createHash('sha256');
for await (const bytes of createReadStream(archive)) archiveHash.update(bytes);
assert.equal(archiveHash.digest('hex'), release.sha256, 'Checkpoint archive digest differs');

const expectedManifest = readManifest(root);
const detail = {
  ...expectedManifest.sets['border-detail'],
  sha256: content.sha256,
  files: content.files,
  bytes: content.bytes,
  release: { tag: release.tag, asset: release.asset, sha256: release.sha256, bytes: release.bytes },
};
expectedManifest.sets['border-detail'] = detail;
git('apply', '--index', patch);
const outputStatus = nulList(git('diff', '--cached', '--name-status', '--no-renames', '-z', 'HEAD'));
assert.deepEqual(outputStatus.filter((_, index) => index % 2 === 0), paths.map(() => 'M'),
  'Checkpoint adds or removes tracked files');
assert.deepEqual(outputStatus.filter((_, index) => index % 2 === 1).sort(), [...paths].sort());
assert.deepEqual(readManifest(root), expectedManifest, 'Patched asset manifest differs from receipt');
await storeFromArchive('border-detail', detail, archive);
assert.deepEqual(await pull(root), [], 'Failed to place the restored data');
console.log('Verified and restored checkpoint from ' + DERIVATION_REVISION);
