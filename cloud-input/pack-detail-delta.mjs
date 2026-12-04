import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [checkout, transferDir, outputDir, transferSha256, mountedBase, topOverview, eastOverview] = process.argv.slice(2);
assert.ok(checkout && transferDir && outputDir && /^[a-f0-9]{64}$/.test(transferSha256 ?? ''),
  'Usage: node pack-detail-delta.mjs <checkout> <delta-directory> <new scratch-directory> <delta-manifest SHA-256> [mounted base] [top overview] [East overview]');
const root = path.resolve(checkout);
const delta = path.resolve(transferDir);
const output = path.resolve(outputDir);
const importFromCheckout = name => import(pathToFileURL(path.join(root, name)).href);
const { digestOf, filesUnder, packSet, readManifest } = await importFromCheckout('scripts/data-assets.mjs');
const { detailAssets, loadIndex } = await importFromCheckout('scripts/build-border-detail.mjs');
const { geometryOf } = await importFromCheckout('scripts/histborders/precision.mjs');
const { requireModule } = await importFromCheckout('scripts/lib/import-module.mjs');
const { geometryKey } = requireModule('js/border-coast.js').IntMapBorderCoast;
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const hex = /^[a-f0-9]{64}$/;
const replacement = /^index-hist-admin-recon(?:-east-asia)?\.json$/;
const addition = /^hist-admin-recon-east-asia-[a-f0-9]{16}\.json$/;
const removable = /^hist-admin-recon(?:-east-asia)?-[a-f0-9]{16}\.json$/;

const definitionBytes = readFileSync(path.join(delta, 'scope-delta.json'));
assert.equal(sha256(definitionBytes), transferSha256, 'Received another scope delta');
const definition = JSON.parse(definitionBytes);
const declaredBase = readManifest(root).sets['border-detail'];
assert.equal(declaredBase.kind, 'dir');
if (!mountedBase) assert.equal(declaredBase.sha256, definition.base.sha256, 'Checkout declares a different immutable input archive');
const source = path.resolve(mountedBase || path.join(root, declaredBase.path));
assert.deepEqual(digestOf(source, 'dir'), definition.base, 'The mounted base differs from the exact Loans + Victoria archive');

const changes = new Map();
for (const { name, from, to, bytes } of definition.operations) {
  assert.match(name, from === null ? addition : replacement);
  assert.ok(!changes.has(name), 'Duplicate operation ' + name);
  assert.match(to, hex);
  const prior = path.join(source, name);
  assert.equal(existsSync(prior), from !== null, 'Invalid action for ' + name);
  if (from !== null) {
    assert.match(from, hex);
    assert.equal(sha256(readFileSync(prior)), from, 'Wrong predecessor bytes for ' + name);
  }
  const candidate = path.join(delta, name);
  const stored = readFileSync(candidate);
  assert.equal(stored.length, bytes, 'Wrong transfer size for ' + name);
  assert.equal(sha256(stored), to, 'Wrong transfer bytes for ' + name);
  if (from === null) {
    assert.equal(stored.at(-1), 10);
    assert.equal(sha256(stored.subarray(0, -1)).slice(0, 16), name.match(/([a-f0-9]{16})\.json$/)[1]);
    for (const ref of Object.values(JSON.parse(stored).records)) {
      assert.notEqual(ref[0], 'recon:QNG-provinces', name + ' contains withheld Qing geometry');
    }
  }
  changes.set(name, candidate);
}
assert.equal(changes.size, definition.transfer.added + definition.transfer.replaced);
assert.deepEqual(new Set(filesUnder(delta)), new Set(['scope-delta.json', ...changes.keys()]), 'The transfer has unexpected files');

const removed = new Set();
for (const { name, from, bytes } of definition.removed) {
  assert.match(name, removable);
  assert.match(from, hex);
  assert.ok(!changes.has(name) && !removed.has(name), 'Conflicting delete for ' + name);
  const previous = readFileSync(path.join(source, name));
  assert.equal(previous.length, bytes, 'Wrong predecessor size for ' + name);
  assert.equal(sha256(previous), from, 'Wrong predecessor bytes for ' + name);
  removed.add(name);
}
assert.equal(removed.size, definition.transfer.removed);

function readOverview(entry, override) {
  const bytes = readFileSync(override || path.join(root, entry.file));
  assert.equal(sha256(bytes), entry.sha256, 'Overview does not match the exact candidate ' + entry.file);
  const window = {};
  new Function('window', bytes.toString('utf8'))(window);
  const bundle = window[entry.global];
  assert.equal(bundle.feats.length, entry.rows);
  return bundle;
}

const overviews = [
  [definition.overviews.top, readOverview(definition.overviews.top, topOverview)],
  [definition.overviews.east, readOverview(definition.overviews.east, eastOverview)],
];
mkdirSync(output);
const staged = path.join(output, 'border-detail');
mkdirSync(staged);
const names = new Set([...filesUnder(source).filter(name => !removed.has(name)), ...changes.keys()]);
assert.equal(names.size, definition.result.files);
for (const name of names) copyFileSync(changes.get(name) ?? path.join(source, name), path.join(staged, name));

const rootIndexBytes = readFileSync(path.join(staged, 'index.json'));
assert.equal(sha256(rootIndexBytes), definition.rootIndexSha256);
const index = loadIndex(staged);
const indexedFiles = new Set([
  'index.json', ...Object.values(JSON.parse(rootIndexBytes).external), ...detailAssets(index),
]);
assert.deepEqual(indexedFiles, names, 'Linked precise fragments or scope indexes differ from the result manifest');

for (const [entry, overview] of overviews) {
  const scope = definition.scopes[entry.global];
  assert.equal(sha256(readFileSync(path.join(staged, scope.index))), scope.sha256, 'Wrong scope index');
  const rows = index.sets[entry.global];
  assert.equal(Object.keys(rows).length, scope.records);
  assert.equal(index.stats[entry.global].records, scope.records);
  assert.equal(index.stats[entry.global].refined, scope.records);
  assert.equal(index.stats[entry.global].retained, 0);
  assert.equal(Object.values(rows).filter(([, parts]) => parts.length === 0).length, scope.emptyPartsRows);
  assert.equal(detailAssets({ sets: { [entry.global]: rows } }).size, scope.fragments);
  for (const [line, row] of overview.feats.entries()) {
    assert.ok(Array.isArray(rows[line]?.[1]));
    assert.equal(rows[line][0], geometryKey(geometryOf(overview, row)), entry.global + ' changed geometry at row ' + line);
  }
  if (entry.global === '__HISTADMRECON_EAST_ASIA') {
    assert.ok(!Object.hasOwn(overview.sources, 'recon:QNG-provinces'));
    assert.ok(!Object.hasOwn(index.publishers[entry.global].sources, 'recon:QNG-provinces'));
  }
}

const result = digestOf(staged, 'dir');
assert.equal(result.files, definition.result.files);
assert.equal(result.bytes, definition.result.bytes);
if (definition.result.sha256 !== null) assert.equal(result.sha256, definition.result.sha256);
const asset = 'border-detail-' + result.sha256.slice(0, 12) + '.tar.gz';
const archive = await packSet(staged, declaredBase, path.join(output, asset));
const receipt = {
  version: 1, base: definition.base.sha256, transfer: transferSha256, scopes: definition.scopes, result,
  release: { tag: 'data-border-detail-' + result.sha256.slice(0, 12), asset, ...archive },
};
writeFileSync(path.join(output, 'receipt.json'), JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify(receipt));
