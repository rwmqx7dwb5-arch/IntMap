import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [baseline, output, candidateMarks] = process.argv.slice(2);
const root = resolve('.');
const fromGit = (ref, path) => execFileSync('git', ['show', ref + ':' + path], {
  cwd: root, encoding: 'utf8', maxBuffer: 100 * 1024 * 1024,
});
const url = path => pathToFileURL(resolve(root, path)).href;
const loadText = source => import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const sourceImports = (source, dir) => source
  .replace(/(['"])(\.\.?\/[^'"]+)\1/g, (all, quote, path) =>
    quote + url(resolve(root, dir, path)) + quote);
const substitute = (source, before, after) => {
  assert.ok(source.includes(before), 'Unable to instrument ' + before);
  return source.replace(before, after);
};

const changedInputs = new Set([
  'data/border-coast.js', 'data/hist-admin-recon.js', 'data/hist-admin-fill.js',
]);
const bundle = (text, global) => {
  const data = {};
  new Function('window', text)(data);
  return data[global];
};

const file = 'js/hist-admin-frontiers.js';
const source = readFileSync(file, 'utf8');
const [previousPolicy, currentPolicy, priorAustralianPolicy] = await Promise.all([
  loadText(sourceImports(fromGit(baseline, file), 'js')),
  import(url(file)),
  loadText(sourceImports(substitute(source, "review.record === 'ohm' ?", "review.set !== 'histadmrecon' ?"), 'js')),
]);
await Promise.all([previousPolicy, currentPolicy, priorAustralianPolicy]
  .map(policy => policy.loadSharedFrontierGeometry()));

let metric = readFileSync('scripts/hist-line-precision.mjs', 'utf8');
metric = substitute(metric, "const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');",
  'const ROOT = ' + JSON.stringify(root) + ';');
metric = substitute(metric, "readFileSync(join(ROOT, rel), 'utf8')", 'readBundle(rel, g)');
metric = substitute(metric, 'w: L / n });', 'w: L / n, a, b });');
metric = substitute(metric, 'if (!segs.length && !reviewSegs.length) continue;',
  "if (R.key !== 'cs' || (!segs.length && !reviewSegs.length)) continue;");
metric = substitute(metric, '      km += s.w;\n      if (present.national',
  '      if (!withinTarget(s.p)) continue;\n      km += s.w;\n      if (present.national');
metric = substitute(metric, 'const x = subdivisions.nearest(s.p, MATCH_KM);',
  'const x = subdivisions.nearest(s.p, MATCH_KM);\n      recordSample(s, x, subdivisions === exterior);');
const cli = "if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]))";
assert.ok(metric.includes(cli));
metric = metric.slice(0, metric.indexOf(cli)) + `
let readBundle, recordSample, withinTarget;
export function configureAudit(read, record, target) {
  readBundle = read;
  recordSample = record;
  withinTarget = target;
}
export { records, presentLines, MATCH_KM, ON_LINE_KM, nationalFrontierEvidence, adminFrontierInk, featureSegments, segKm };
`;
const meter = await loadText(sourceImports(metric, 'scripts'));
const cached = new Map();
const read = path => readFileSync(path, 'utf8');
const path = 'data/border-coast.js';
const coastGlobal = '__IMBCOAST';
let localCoast;
if (candidateMarks) {
  const existing = bundle(read(path), coastGlobal);
  const preserved = bundle(fromGit(candidateMarks, path), coastGlobal);
  const top = existing.sets.histadmrecon;
  assert.equal(fromGit(candidateMarks, top.file), read(top.file), 'Top ring input changed');
  existing.sets.histadmrecon = preserved.sets.histadmrecon;
  localCoast = 'window.' + coastGlobal + '=' + JSON.stringify(existing) + ';';
}
const targets = [
  ['Gold Coast', -5, 4, 3, 13], ['East Africa', 24, -17, 53, 14],
  ['Central Africa', 10, -22, 35, 7], ['Australia', 135, -43, 155, -24],
  ['Turkey', 24, 33, 47, 44], ['Shymkent', 64, 40, 73, 46],
  ['Northeast Africa', 23, 7, 39, 34], ['West Africa', -18, 5, 17, 24],
];
const areaOf = ([x, y]) => targets.find(([, w, s, e, n]) => x >= w && x <= e && y >= s && y <= n)?.[0];
const localArea = process.env.INTMAP_AUDIT_SCOPE;
const focus = localArea ? point => areaOf(point) === localArea
  : candidateMarks ? point => Boolean(areaOf(point)) : () => true;
const isDouble = distance => distance > meter.ON_LINE_KM && distance <= meter.MATCH_KM;
if (process.env.INTMAP_AUDIT_OWNER_POINT) {
  meter.configureAudit(rel => rel === path && localCoast ? localCoast : read(rel), () => {}, () => true);
  const point = process.env.INTMAP_AUDIT_OWNER_POINT.split(',').map(Number);
  const records = meter.records(), day = 19000701;
  const evidence = meter.nationalFrontierEvidence(records, day);
  const nearest = (features, reach) => features.flatMap(feature => {
    const segs = Array.from(meter.featureSegments([feature]));
    let distance = Infinity, geometry;
    for (const [a, b] of segs) {
      if (Math.min(a[0], b[0]) > point[0] + 0.4 || Math.max(a[0], b[0]) < point[0] - 0.4
        || Math.min(a[1], b[1]) > point[1] + 0.4 || Math.max(a[1], b[1]) < point[1] - 0.4) continue;
      const near = meter.segKm(point, a, b);
      if (near < distance) { distance = near; geometry = [a, b]; }
    }
    return distance <= reach ? [{ ...feature.properties, distance, geometry }] : [];
  }).sort((a,b) => a.distance-b.distance);
  const recordsOfInk = records.filter(R => R.b.levels?.some(level => level <= 4));
  const { ordinary, verifiedExterior } = currentPolicy.partitionSharedFrontierComparisonInk(recordsOfInk
    .flatMap(R => meter.adminFrontierInk(R, day, currentPolicy, evidence)), day, evidence);
  console.log(JSON.stringify({ point, national: nearest(evidence.strokes, 30),
    ordinary: nearest(ordinary, 30).slice(0, 12), verifiedExterior: nearest(verifiedExterior, 30).slice(0, 12) }, null, 2));
  process.exit(0);
}
const run = (before, policy, years, present) => {
  let samples;
  meter.configureAudit(rel => {
    if (!before && rel === path && localCoast) return localCoast;
    if (!before || !changedInputs.has(rel)) return read(rel);
    if (!cached.has(rel)) cached.set(rel, fromGit(baseline, rel));
    return cached.get(rel);
  }, (s, distance, exterior) => {
    const endpoints = [s.a, s.b].map(point => point.join(',')).sort();
    const key = JSON.stringify([endpoints, s.p.map(coordinate => Math.round(coordinate * 1e11))]);
    if (!samples.has(key)) samples.set(key, []);
    samples.get(key).push({ p: s.p, w: s.w, distance: Number.isFinite(distance) ? distance : null, exterior });
  }, focus);
  const records = meter.records();
  const current = present || meter.presentLines(records);
  return {
    present: current,
    years: years.map(year => {
      samples = new Map();
      const stats = meter.borderAdminSeam(records, current, year, { sharedFrontiers: policy })[0];
      return { year, doubledKm: stats.doubledKm, samples };
    }),
  };
};
const years = localArea === 'Australia' || process.env.INTMAP_AUDIT_1900 ? [1900] : [1900, 1925, 1936];
// The only altered runtime reviews and areas are the assigned additions and the inherited Australian reviews.
const previous = run(true, previousPolicy, years);
const current = run(false, currentPolicy, years, previous.present);
const australian = run(false, priorAustralianPolicy, [1900], previous.present);
const compare = (before, after) => before.map((old, i) => {
  const next = after[i], regions = new Map(), sampleChanges = [];
  const sampleKeys = new Set([...old.samples.keys(), ...next.samples.keys()]);
  for (const key of sampleKeys) {
    const oldSamples = old.samples.get(key) || [];
    const nextSamples = next.samples.get(key) || [];
    const weight = samples => samples.reduce((km, sample) => km + (isDouble(sample.distance) ? sample.w : 0), 0);
    const change = weight(nextSamples) - weight(oldSamples);
    if (Math.abs(change) < 1e-6) continue;
    const point = (oldSamples[0] || nextSamples[0]).p;
    const area = areaOf(point) || 'Other';
    const group = regions.get(area) || { added: 0, removed: 0 };
    group[change > 0 ? 'added' : 'removed'] += Math.abs(change);
    regions.set(area, group);
    sampleChanges.push({ area, coordinate: point, segment: JSON.parse(key)[0], change, oldSamples, nextSamples });
  }
  return {
    year: old.year, before: old.doubledKm, after: next.doubledKm,
    difference: next.doubledKm - old.doubledKm, regions: Object.fromEntries(regions),
    sampleChanges,
  };
});
const result = {
  baseline, candidateMarks,
  changeFromMain: compare(previous.years, current.years),
  effectOfRestoringAustralianPolicy: compare(current.years.slice(0, 1), australian.years),
};
writeFileSync(output, JSON.stringify(result) + '\n');
for (const [name, rows] of Object.entries(result)) {
  if (!Array.isArray(rows)) continue;
  console.log(name, JSON.stringify(rows.map(({ sampleChanges, ...row }) => ({ ...row, samples: sampleChanges.length }))));
}
