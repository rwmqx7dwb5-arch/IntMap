import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = dirname(HERE);
const OLD = '40dd66e9b7cfcf417f8de0deaea6d206e08d36a9';
const FILL = 'dcc8c4be2ea5bbb985425273be963dd126f93345';
const OSM = '76ef0da9333e5e5c0366708ebdfc9d3a5a9e4caaec3493a0139f759fcf26fdd2';
const PREFIX = 'window.__HISTCOASTSNAP=';
const PINNED_INPUTS = {
  'data/cshapes.js': '25a8330391184213c2176f4bf88be7f8824aa83cf435d8af84b2fbcc371b1d19',
  'data/hist-borders-late.js': '3dad71f022704c7260587a01fe78511be4cc99d1f0a3d9a37584adeba4dd5dc3',
  'data/hist-clio.js': '5a2ed05c4a9d70cdb97376abdfa33609454c40edf9c218f84a2ded57c7ddb201',
  'data/hist-eras-rest.js': '8aaf9de8f1affbb39d28b7da1b3b48553b8f1a455ae9564a2bb6bf4552a7cd00',
  'data/border-provenance-clio.json': '63e227aa57d58b8b343773cae7b1330f5a0f0a94ddba87c14f514ca23e70c178',
};
const RULE_INPUTS = [
  'scripts/histclio/coast-snap.mjs', 'scripts/build-border-coast.mjs',
  'js/hist-sheet-pick.js', 'js/hist-scale.js', 'js/ne-countries.js',
  'data/coastline.json.gz', 'data/ne-countries/ne_10m_admin_0_countries.json.gz', 'package-lock.json',
];
const CLIO_REFS = [[17866, 12835], [17867, 12837]];
const SHEET_REFS = [
  [17853, 0], [17854, 1], [17855, 5], [17856, 6], [17857, 7],
  [17858, 8], [17859, 11], [17860, 12], [17861, 14], [17862, 15], [17863, 16],
];
const MONTENEGRO = 17864;
const hash = (value) => createHash('sha256').update(value).digest('hex');
const git = (args) => execFileSync('git', args, { cwd: ROOT, maxBuffer: 80 * 1024 * 1024 });
const fromGit = (path) => git(['show', OLD + ':' + path]);

export function verifyInputs(readInput = (path) => readFileSync(join(ROOT, path))) {
  for (const [path, expected] of Object.entries(PINNED_INPUTS)) {
    assert.equal(hash(readInput(path)), expected, path + ' differs from verified Fill ' + FILL);
  }
  for (const path of RULE_INPUTS) {
    assert.equal(hash(readInput(path)), hash(fromGit(path)), path + ' differs from the measured baseline');
  }
}

function readReceipt(name) {
  return JSON.parse(readFileSync(join(HERE, name), 'utf8'));
}

function verifyOsm(receipt) {
  assert.equal(receipt.basis, OLD);
  assert.equal(receipt.osmSourceSha256, OSM);
  assert.equal(receipt.parent.geometrySha256.slice(0, 16), 'a2aa0cd16def8969');
  assert.deepEqual(
    [receipt.parent.t, receipt.parent.i, receipt.parent.name, receipt.parent.from, receipt.parent.to, receipt.old.outputCount],
    ['clio', 12836, 'Montenegro', 20060603, 20060612, 0],
  );
  assert.deepEqual(receipt.otherRows.map(({ i, out, candidateCells, why }) => [i, out, candidateCells, why]), [
    [12834, 0, 0, {}], [12835, 0, 0, {}],
  ]);
  assert.ok(receipt.neighbors.some(({ key, name }) => key === 'sheet:2010:1' && name === 'Montenegro'));
  const oldSourceFiles = [
    'data/cshapes.js', 'data/hist-borders-late.js', 'data/hist-borders.js', 'data/hist-clio.js', 'data/hist-eras-rest.js',
  ];
  assert.deepEqual(Object.keys(receipt.sourceSha256).sort(), oldSourceFiles.slice().sort());
  for (const path of oldSourceFiles) assert.equal(receipt.sourceSha256[path], hash(fromGit(path)), path);
  const verdicts = Object.entries(receipt.old.why);
  for (const [, n] of verdicts) assert.ok(Number.isInteger(n) && n > 0);
  const delta = Object.fromEntries(verdicts.map(([key, n]) => [key, -n]));
  assert.deepEqual(receipt.deltaFromRemoved, delta);
  return delta;
}

const pack = (snap) => PREFIX + JSON.stringify(snap) + ';\n';
function unpack(raw) {
  assert.ok(raw.startsWith(PREFIX) && raw.endsWith(';\n'));
  return JSON.parse(raw.slice(PREFIX.length, -2));
}
const day = (y, m, d) => y * 10000 + m * 100 + d;

function compareRowOrder(a, b) {
  return day(...a.slice(2, 5)) - day(...b.slice(2, 5))
    || day(...a.slice(5, 8)) - day(...b.slice(5, 8))
    || (a[9].t < b[9].t ? -1 : a[9].t > b[9].t ? 1 : a[9].i - b[9].i)
    || (a[9].y || 0) - (b[9].y || 0);
}

function applyCoast(raw, ne, neMontenegro, osmDelta) {
  const snap = unpack(raw);
  assert.equal(pack(snap), raw);
  assert.deepEqual(neMontenegro.rows, [{
    parent: ['cshapes', 145, null, 'Montenegro'],
    diff: {},
    before: [[20060612, 20200101, 6, '835143f2e268384f']],
    after: [[20060603, 20200101, 6, '835143f2e268384f']],
  }]);
  assert.deepEqual(neMontenegro.diff, {});
  assert.deepEqual(ne.diff, { 'no-sea': -9, 'within-the-coasts-agreement': -2 });
  const parent = snap.feats[MONTENEGRO];
  assert.equal(parent[0], 'Montenegro');
  assert.deepEqual(parent.slice(2, 8), [2006, 6, 12, 2020, 1, 1]);
  assert.deepEqual(parent[9], { t: 'cshapes', i: 145, k: 6, d: [2006, 6, 12, 2019, 12, 31] });
  const geometryHash = hash(JSON.stringify(parent[8].map((p) => p.map((i) => snap.rings[i]))));
  assert.equal(geometryHash.slice(0, 16), '835143f2e268384f');
  parent[4] = 3;
  parent[9].d[2] = 3;

  const movedClio = [], movedSheet = [];
  for (const [i, f] of snap.feats.entries()) {
    const m = f[9];
    if (m.t === 'clio' && m.i >= 12834) {
      assert.ok(m.i >= 12837, 'a coast row has a removed Clio parent');
      m.i -= 3;
      movedClio.push([i, m.i]);
    }
    if (m.t === 'sheet' && m.y === 2010 && m.i >= 0) {
      assert.ok(m.i >= 2, 'a coast row has a removed sheet parent');
      m.i -= 2;
      movedSheet.push([i, m.i]);
    }
  }
  assert.deepEqual(movedClio, CLIO_REFS);
  assert.deepEqual(movedSheet, SHEET_REFS);
  const sorted = snap.feats.slice().sort(compareRowOrder);
  assert.ok(snap.feats.every((f, i) => f === sorted[i]), 'coast row order changed');

  for (const path of Object.keys(PINNED_INPUTS).filter((x) => x.endsWith('.js'))) {
    assert.equal(snap.basis[path], hash(fromGit(path)), path + ' old basis');
    snap.basis[path] = PINNED_INPUTS[path];
  }
  const delta = {};
  for (const [key, n] of [...Object.entries(ne.diff), ...Object.entries(osmDelta)]) {
    assert.ok(Object.hasOwn(snap.judged, key), 'unexpected verdict ' + key);
    delta[key] = (delta[key] || 0) + n;
    snap.judged[key] += n;
    assert.ok(Number.isInteger(snap.judged[key]) && snap.judged[key] >= 0);
  }
  return { candidate: pack(snap), delta, geometryHash, movedClio, movedSheet };
}

function verifyCoast(raw, result) {
  const before = unpack(raw);
  const after = unpack(result.candidate);
  assert.equal(after.feats.length, 17870);
  assert.equal(after.feats.length, before.feats.length);
  assert.equal(after.rings.length, 36024);
  assert.equal(JSON.stringify(after.rings), JSON.stringify(before.rings));
  const changed = before.feats.flatMap((f, i) => JSON.stringify(f) === JSON.stringify(after.feats[i]) ? [] : [i]);
  const expected = [...SHEET_REFS, ...CLIO_REFS].map(([i]) => i).concat(MONTENEGRO).sort((a, b) => a - b);
  assert.deepEqual(changed, expected);
  const withoutParents = (f) => f.slice(0, 9);
  for (const [i] of [...SHEET_REFS, ...CLIO_REFS]) {
    assert.deepEqual(withoutParents(after.feats[i]), withoutParents(before.feats[i]));
  }
  assert.deepEqual(after.feats[MONTENEGRO].slice(2, 8), [2006, 6, 3, 2020, 1, 1]);
  assert.deepEqual(after.feats[MONTENEGRO][9].d, [2006, 6, 3, 2019, 12, 31]);
  assert.deepEqual(after.feats[MONTENEGRO][8], before.feats[MONTENEGRO][8]);
  for (const [k, n] of Object.entries(before.judged)) {
    assert.equal(after.judged[k] - n, result.delta[k] || 0);
  }
  const expectedBasis = Object.fromEntries(Object.entries(before.basis).map(([path, h]) => [path, PINNED_INPUTS[path] || h]));
  assert.deepEqual(after.basis, expectedBasis);
  return {
    rows: after.feats.length,
    rings: after.rings.length,
    changedRows: changed,
    previousVerdicts: before.judged,
    candidateVerdicts: after.judged,
    oldSha256: hash(raw),
    candidateSha256: hash(result.candidate),
  };
}

function main(outDir) {
  assert.ok(outDir, 'usage: node cloud-input/run-montenegro.mjs <output-directory>');
  const out = resolve(outDir);
  assert.notEqual(out, resolve(ROOT, 'data'), 'choose a separate output directory');
  verifyInputs();
  const probe = JSON.parse(execFileSync(process.execPath, [
    '--max-old-space-size=2048', '--expose-gc', join(HERE, 'check-old-osm-from-git.mjs'),
  ], { cwd: ROOT, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024, stdio: ['ignore', 'pipe', 'inherit'] }));
  const osmDelta = verifyOsm(probe);
  const ne = readReceipt('coast-ne-impact.json');
  const neMontenegro = readReceipt('coast-ne-montenegro-impact.json');
  const oldCoast = fromGit('data/hist-coast-snap.js').toString('utf8');
  const result = applyCoast(oldCoast, ne, neMontenegro, osmDelta);
  const comparison = verifyCoast(oldCoast, result);
  const writeJson = (name, value) => writeFileSync(join(out, name), JSON.stringify(value, null, 2) + '\n');

  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'hist-coast-snap.js'), result.candidate);
  writeJson('coast-osm-impact.json', probe);
  writeJson('coast-comparison.json', {
    baseline: OLD,
    fill: FILL,
    inputSha256: PINNED_INPUTS,
    ...comparison,
    naturalEarth: ne,
    naturalEarthMontenegro: neMontenegro,
    osmDelta,
    verdictDelta: result.delta,
    montenegroGeometrySha256: result.geometryHash,
    movedClio: result.movedClio,
    movedSheet: result.movedSheet,
  });
  console.log('Verified coast candidate sha256 ' + comparison.candidateSha256);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  assert.equal(process.argv.length, 3, 'usage: node cloud-input/run-montenegro.mjs <output-directory>');
  main(process.argv[2]);
}
