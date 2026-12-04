import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFileSync, linkSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const global = '__HISTADMFILL';
const fillIndexName = 'index-hist-admin-fill.json';
const fillFragment = /^hist-admin-fill-[a-f0-9]{16}\.json$/;
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex');
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const pair = (iso, key) => iso + '/' + key;

function collectRows(bundle, geometryOf, geometryKey, outlineShapeKey, collisions) {
  const grouped = new Map();
  const ordered = bundle.feats.map((row) => {
    const iso = row[10];
    const country = row[11];
    assert.match(iso, /^[A-Z]{2}-[A-Z0-9]+~?$/);
    assert.match(country, /^[A-Z]{3}$/);
    const polygons = geometryOf(bundle, row);
    const key = geometryKey(polygons);
    const serialized = JSON.stringify(polygons);
    assert.ok(Array.isArray(polygons) && polygons.length > 0);
    assert.equal(collisions.get(key) ?? serialized, serialized, 'Geometry-key collision: ' + key);
    collisions.set(key, serialized);
    const id = pair(iso, key);
    const use = [country, iso, outlineShapeKey(polygons)].join('/');
    if (!grouped.has(id)) grouped.set(id, { iso, key, serialized, countries: new Set(), uses: new Set() });
    const item = grouped.get(id);
    item.countries.add(country);
    item.uses.add(use);
    return item;
  });
  return { grouped, ordered };
}

function summarize(id, item) {
  return { code: item.iso, detailKey: item.key, keySHA: sha(id), uses: [...item.uses].sort() };
}

function addClaim(byFile, name, item, bounds) {
  if (!byFile.has(name)) byFile.set(name, new Map());
  const byGeometry = byFile.get(name);
  if (!byGeometry.has(item.key)) byGeometry.set(item.key, { isos: new Set(), bounds: [] });
  const claim = byGeometry.get(item.key);
  claim.isos.add(item.iso);
  if (!claim.bounds.some((prior) => prior.every((value, index) => value === bounds[index]))) claim.bounds.push(bounds);
}

export function planIndex({ before, after, donorEntries, proof, scope, geometryOf, geometryKey, outlineShapeKey }) {
  const originalKeys = new Map();
  const old = collectRows(before, geometryOf, geometryKey, outlineShapeKey, originalKeys);
  const next = collectRows(after, geometryOf, geometryKey, outlineShapeKey, originalKeys);
  assert.equal(Object.keys(donorEntries).length, old.ordered.length, 'Old Fill index is not a complete row index');
  const donors = new Map();
  const oldClaims = new Map();
  for (const [index, item] of old.ordered.entries()) {
    const entry = donorEntries[index];
    assert.ok(Array.isArray(entry) && Array.isArray(entry[1]), 'Old Fill row lacks a parts array: ' + index);
    assert.equal(entry[0], item.key, 'Wrong old Fill row or index at ' + index);
    const id = pair(item.iso, item.key);
    if (donors.has(id)) assert.deepEqual(donors.get(id), entry, 'Disagreeing donor parts at ' + id);
    else donors.set(id, entry);
    const seen = new Set();
    for (const [name, bounds] of entry[1]) {
      assert.match(name, fillFragment);
      assert.ok(!seen.has(name), 'Duplicate part ' + name + ' for ' + id);
      seen.add(name);
      assert.ok(bounds.length === 4 && bounds.every(Number.isFinite) && bounds[0] <= bounds[2] && bounds[1] <= bounds[3]);
      addClaim(oldClaims, name, item, bounds);
    }
  }

  const assigned = {};
  const needed = new Map();
  for (const [index, item] of next.ordered.entries()) {
    const id = pair(item.iso, item.key);
    const original = old.grouped.get(id);
    assert.ok(original, 'No same-ISO donor for ' + id);
    assert.equal(original.serialized, item.serialized, 'Changed expanded shape for ' + id);
    const entry = donors.get(id);
    assigned[index] = [entry[0], entry[1].map(([name, bounds]) => [name, [...bounds]])];
    for (const [name, bounds] of entry[1]) addClaim(needed, name, item, bounds);
  }
  const retired = [...old.grouped].filter(([id]) => !next.grouped.has(id)).map(([id, item]) => summarize(id, item));
  const reusable = [...next.grouped].filter(([, item]) => [...item.countries].some((country) => scope.has(country)))
    .map(([id, item]) => summarize(id, item));
  const sorted = (claims) => [...claims].sort((a, b) => a.keySHA.localeCompare(b.keySHA));
  assert.deepEqual(proof.newlyNeededDetail, []);
  assert.deepEqual(sorted(retired), sorted(proof.retiredDetail), 'Retired Fill geometries differ from the cloud proof');
  assert.deepEqual(sorted(reusable), sorted(proof.reusableScopeDetail), 'Reused Fill geometries differ from the cloud proof');
  return { assigned, oldClaims, needed, retired: retired.length, reusable: reusable.length };
}

export function filterFragment(name, body, oldClaims, needed, licence) {
  assert.match(name, fillFragment);
  assert.ok(body.at(-1) === 10 && body.length <= 512 * 1024, 'Invalid Fill fragment bytes: ' + name);
  assert.equal(name, 'hist-admin-fill-' + sha(body.subarray(0, -1)).slice(0, 16) + '.json');
  const fragment = JSON.parse(body);
  assert.equal(fragment.relations, undefined);
  assert.equal(fragment.licence ?? null, licence ?? null, 'Fill fragment licence differs: ' + name);
  const geometryKeys = Object.keys(fragment.lines);
  assert.deepEqual(new Set(geometryKeys), new Set(Object.keys(fragment.records)));
  assert.deepEqual(new Set(geometryKeys), new Set(oldClaims.keys()), 'Donor index does not cover exactly the keys in ' + name);
  const points = new Map();
  for (const key of geometryKeys) {
    const ref = fragment.records[key];
    const claim = oldClaims.get(key);
    const kept = needed?.get(key);
    assert.ok(Array.isArray(ref) && ref.length === 2 && ref[0] === 'naturalearth' && claim.isos.has(ref[1]),
      'Donor fragment is not sourced to an eligible Natural Earth ISO: ' + name + '/' + key);
    if (kept) assert.deepEqual(kept.isos, new Set([ref[1]]), 'Cross-ISO precise reuse: ' + name + '/' + key);
    const lines = fragment.lines[key];
    assert.ok(Array.isArray(lines) && lines.length > 0);
    let vertices = 0;
    for (const line of lines) {
      assert.ok(Array.isArray(line) && line.length >= 2);
      for (const point of line) {
        assert.ok(point.length === 2 && point.every(Number.isFinite));
        const [x, y] = point;
        assert.ok(Math.abs(x) <= 180 && Math.abs(y) <= 90);
        for (const bounds of claim.bounds) {
          assert.ok(x >= bounds[0] && y >= bounds[1] && x <= bounds[2] && y <= bounds[3], 'Donor bounds omit a precise point');
        }
        vertices++;
      }
    }
    points.set(key, vertices);
  }
  const oldVertices = [...points.values()].reduce((sum, n) => sum + n, 0);
  if (!needed) return { oldVertices, discarded: true };
  assert.ok(needed.size > 0);
  assert.ok([...needed.keys()].every((key) => oldClaims.has(key)));
  const kept = geometryKeys.filter((key) => needed.has(key));
  const vertices = kept.reduce((sum, key) => sum + points.get(key), 0);
  if (kept.length === geometryKeys.length) return { oldVertices, name, body, vertices, rewritten: false };
  const records = Object.fromEntries(kept.map((key) => [key, fragment.records[key]]));
  const lines = Object.fromEntries(kept.map((key) => [key, fragment.lines[key]]));
  const content = JSON.stringify({ ...fragment, records, lines });
  const bytes = Buffer.from(content + '\n');
  return { oldVertices, name: 'hist-admin-fill-' + sha(content).slice(0, 16) + '.json', body: bytes, vertices, rewritten: true };
}

function preserveFile(source, target) {
  try {
    linkSync(source, target);
  } catch (error) {
    if (!['EXDEV', 'EPERM', 'EACCES', 'ENOTSUP'].includes(error.code)) throw error;
    copyFileSync(source, target);
    assert.ok(readFileSync(source).equals(readFileSync(target)), 'Unchanged file differs after copy: ' + source);
  }
}

function readOverview(file, expected) {
  const bytes = readFileSync(file);
  assert.equal(sha(bytes), expected.sha256, 'Wrong overview ' + file);
  const text = bytes.toString('utf8');
  const overview = JSON.parse(text.slice(text.indexOf('=') + 1, text.lastIndexOf(';')));
  assert.equal(overview.feats.length, expected.rows);
  return overview;
}

function checkFiles(index, directory, detailAssets, filesUnder) {
  const assets = new Set([
    'index.json',
    ...Object.values(json(path.join(directory, 'index.json')).external),
    ...detailAssets(index),
  ]);
  assert.deepEqual(assets, new Set(filesUnder(directory)), 'Archive contains missing or unreferenced files');
  return assets;
}

async function main() {
  const [checkout, eastDirectory, donorDirectory, oldOverview, newOverview, precisionProof, output] = process.argv.slice(2);
  assert.ok(output && precisionProof && newOverview && oldOverview && donorDirectory && eastDirectory && checkout,
    'Usage: node reindex-fill-detail.mjs <checkout> <East archive directory> <old Fill precision directory> <old Fill overview> <new Fill overview> <precision-reuse-proof.json> <new output directory>');
  const contractBytes = readFileSync(new URL('./input-contract.json', import.meta.url));
  const contract = JSON.parse(contractBytes);
  const from = (relative) => import(pathToFileURL(path.resolve(checkout, relative)).href);
  const { detailAssets, loadIndex, writeIndex } = await from('scripts/build-border-detail.mjs');
  const { digestOf, filesUnder, packSet } = await from('scripts/data-assets.mjs');
  const { geometryOf } = await from('scripts/histborders/precision.mjs');
  const { outlineShapeKey } = await from('scripts/histadmin/outline-parts.mjs');
  const { requireModule } = await from('scripts/lib/import-module.mjs');
  const { geometryKey } = requireModule('js/border-coast.js').IntMapBorderCoast;

  const before = readOverview(oldOverview, contract.oldOverview);
  const after = readOverview(newOverview, contract.newOverview);
  for (const key of ['v', 'src', 'tolerance', 'levels', 'licence', 'decimals']) {
    assert.deepEqual(after[key], before[key], 'Overview geometry or source convention changed: ' + key);
  }
  const proofBytes = readFileSync(precisionProof);
  assert.equal(sha(proofBytes), contract.precisionProof.sha256);
  const proof = JSON.parse(proofBytes);
  const observed = digestOf(eastDirectory, 'dir');
  assert.deepEqual(observed, contract.eastDirectory);
  const east = loadIndex(eastDirectory);
  assert.equal(east.stats[global].records, contract.placeholderFillRows);
  const inheritedAssets = checkFiles(east, eastDirectory, detailAssets, filesUnder);

  const donorRaw = readFileSync(path.join(donorDirectory, fillIndexName));
  assert.equal(sha(donorRaw), contract.donor.indexSha256, 'Wrong authoritative Fill scope');
  const donor = loadIndex(donorDirectory);
  assert.deepEqual(donor.stats[global], contract.donor.stats);
  for (const key of ['v', 'source', 'targetTolerance', 'decimals', 'inlandKm']) assert.deepEqual(east[key], donor[key]);
  assert.deepEqual(donor.publishers[global], contract.donor.publisher);
  assert.equal(donor.stats[global].refined, before.feats.length);
  assert.equal(donor.stats[global].retained, 0);
  assert.equal(Object.values(donor.sets[global]).filter(([, parts]) => !parts.length).length, contract.donor.emptyPartsRows);
  const scope = new Set(contract.precisionProof.countries);
  assert.equal(scope.size, 47);
  const plan = planIndex({ before, after, donorEntries: donor.sets[global],
    proof, scope, geometryOf, geometryKey, outlineShapeKey });
  assert.equal(plan.retired, contract.precisionProof.retired);
  assert.equal(plan.reusable, contract.precisionProof.reusable);
  assert.equal(plan.oldClaims.size, donor.stats[global].chunks);

  const kept = new Map();
  const renamed = new Map();
  let discarded = 0;
  let mixed = 0;
  let verbatim = 0;
  let inheritedBytes = 0;
  let inheritedVertices = 0;
  for (const [name, claims] of plan.oldClaims) {
    const src = path.join(donorDirectory, name);
    const body = readFileSync(src);
    const edit = filterFragment(name, body, claims, plan.needed.get(name), donor.publishers[global].licence);
    inheritedBytes += body.length;
    inheritedVertices += edit.oldVertices;
    if (edit.discarded) { discarded++; continue; }
    if (edit.rewritten) { mixed++; renamed.set(name, edit.name); }
    else verbatim++;
    if (kept.has(edit.name)) assert.ok(kept.get(edit.name).body.equals(edit.body), 'Precise fragment hash collision: ' + edit.name);
    else kept.set(edit.name, { ...edit, src });
  }
  assert.equal(inheritedBytes, donor.stats[global].bytes);
  assert.equal(inheritedVertices, donor.stats[global].vertices);
  for (const entry of Object.values(plan.assigned)) {
    for (const part of entry[1]) {
      if (renamed.has(part[0])) part[0] = renamed.get(part[0]);
      assert.ok(kept.has(part[0]), 'New Fill row points to an absent fragment');
    }
  }
  const stats = {
    records: after.feats.length,
    refined: Object.keys(plan.assigned).length,
    retained: 0,
    vertices: [...kept.values()].reduce((sum, value) => sum + value.vertices, 0),
    bytes: [...kept.values()].reduce((sum, value) => sum + value.body.length, 0),
    chunks: kept.size,
  };
  const patched = {
    ...east,
    sets: { ...east.sets, [global]: plan.assigned },
    stats: { ...east.stats, [global]: stats },
    publishers: { ...east.publishers, [global]: donor.publishers[global] },
  };
  const otherGlobals = Object.keys(east.sets).filter((key) => key !== global);
  const untouched = detailAssets({ sets: Object.fromEntries(otherGlobals.map((key) => [key, east.sets[key]])) });
  assert.ok([...untouched].every((name) => inheritedAssets.has(name) && !fillFragment.test(name)));
  const expectedScopeFiles = new Set([
    'index.json', ...Object.values(json(path.join(eastDirectory, 'index.json')).external),
    ...untouched, ...kept.keys(),
  ]);

  mkdirSync(output);
  const staged = path.join(output, 'border-detail');
  mkdirSync(staged);
  for (const name of untouched) preserveFile(path.join(eastDirectory, name), path.join(staged, name));
  for (const [name, fragment] of kept) {
    const target = path.join(staged, name);
    if (fragment.rewritten) writeFileSync(target, fragment.body, { flag: 'wx' });
    else preserveFile(fragment.src, target);
  }
  writeIndex(staged, patched);

  const stagedIndex = loadIndex(staged);
  assert.deepEqual(stagedIndex, patched);
  assert.deepEqual(checkFiles(stagedIndex, staged, detailAssets, filesUnder), expectedScopeFiles);
  for (const name of expectedScopeFiles) {
    const isIndex = name === 'index.json' || name.startsWith('index-');
    if (!isIndex || name === fillIndexName) continue;
    assert.ok(readFileSync(path.join(eastDirectory, name)).equals(readFileSync(path.join(staged, name))),
      'Non-Fill index bytes changed: ' + name);
  }
  const result = digestOf(staged, 'dir');
  const asset = 'border-detail-' + result.sha256.slice(0, 12) + '.tar.gz';
  const archive = await packSet(staged, {kind: 'dir',path: 'data/border-detail'}, path.join(output, asset));
  const receipt = {
    version: 1,
    inputContractSha256: sha(contractBytes),
    east: contract.eastDirectory,
    donorIndexSha256: contract.donor.indexSha256,
    oldOverviewSha256: contract.oldOverview.sha256,
    newOverviewSha256: contract.newOverview.sha256,
    precisionProofSha256: contract.precisionProof.sha256,
    fill: {
      indexSha256: sha(readFileSync(path.join(staged, fillIndexName))),
      stats,
      emptyPartsRows: Object.values(plan.assigned).filter(([, parts]) => !parts.length).length,
      retiredIsoGeometryPairs: plan.retired,
      reusedScopedIsoGeometryPairs: plan.reusable,
      mixedSourceFragments: mixed,
      removedSourceFragments: discarded,
      sourceFragmentsRetainedVerbatim: verbatim,
    },
    unchanged: { scopes: otherGlobals, fragments: untouched.size },
    result,
    release: { tag: 'data-border-detail-' + result.sha256.slice(0, 12), asset, ...archive },
  };
  writeFileSync(path.join(output, 'receipt.json'), JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify(receipt));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
