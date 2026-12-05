import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { unitIds } from './build-hist-admin-fill.mjs';

const [scopedFile, countries, output = "data/hist-admin-fill.js"] = process.argv.slice(2);
const target = new Set(countries?.split(','));
assert.ok(scopedFile && target.size && [...target].every(country => /^[A-Z]{3}$/.test(country)),
  'Pass the fill trial and a comma-separated list of countries');
const load = file => {
  const source = readFileSync(file, 'utf8');
  assert.match(source, /^window\.__HISTADMFILL=/, file);
  return JSON.parse(source.slice(source.indexOf('=') + 1, source.lastIndexOf(';')));
};
const base = load('data/hist-admin-fill.js');
const scoped = load(scopedFile);
for (const field of ['v', 'src', 'tolerance', 'levels']) assert.deepEqual(scoped[field], base[field], field);
assert.ok(scoped.feats.every(row => target.has(row[11])), 'Trial contains a country outside its requested scope');

const naturalEarth = JSON.parse(gunzipSync(readFileSync('data/admin1-world.json.gz')));
const countryOrder = [...new Set(naturalEarth.f.map(feature => feature.i))];
assert.ok([...target].every(country => countryOrder.includes(country)), 'Requested country has no Natural Earth outlines');
const targetCodes = new Set(naturalEarth.f.filter(feature => target.has(feature.i)).map(feature => unitIds(feature.n).code).filter(Boolean));
assert.ok(naturalEarth.f.every(feature => target.has(feature.i) || !targetCodes.has(unitIds(feature.n).code)),
  'A subdivision code is shared with a country outside the trial');

const rings = [], ringIds = new Map(), feats = [];
const baseGroups = Object.groupBy(base.feats, row => row[11]);
const scopedGroups = Object.groupBy(scoped.feats, row => row[11]);
function ringIndex(ring) {
  assert.ok(Array.isArray(ring) && ring.length >= 4);
  const key = JSON.stringify(ring);
  if (!ringIds.has(key)) ringIds.set(key, rings.push(ring) - 1);
  return ringIds.get(key);
}
for (const country of countryOrder) {
  const [groups, pool] = target.has(country) ? [scopedGroups, scoped.rings] : [baseGroups, base.rings];
  for (const row of groups[country] || []) {
    const copy = row.slice();
    copy[8] = row[8].map(polygon => polygon.map(index => ringIndex(pool[index])));
    feats.push(copy);
  }
}
const sortedEntries = entries => Object.fromEntries(entries.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0));
const merged = { ...base, built: scoped.built, rings, feats };
for (const field of ['deferred', 'unplaced']) {
  assert.ok(scoped[field].every(code => targetCodes.has(code)), field + ' includes a code outside the trial');
  merged[field] = [...base[field].filter(code => !targetCodes.has(code)), ...scoped[field]].sort();
}
for (const [field, keys] of [['inception', targetCodes], ['lives', targetCodes], ['inceptionVia', targetCodes], ['refused', target]]) {
  // The trial reads global date authority metadata. Only its requested countries
  // may replace the values carried forward from the verified delivery.
  merged[field] = sortedEntries([
    ...Object.entries(base[field]).filter(([key]) => !keys.has(key)),
    ...Object.entries(scoped[field]).filter(([key]) => keys.has(key)),
  ]);
}
const untouched = record => record.feats.filter(row => !target.has(row[11])).map(row => {
  const copy = row.slice();
  copy[8] = row[8].map(polygon => polygon.map(index => record.rings[index]));
  return copy;
});
assert.deepEqual(untouched(merged), untouched(base), 'An existing out-of-scope fill row changed');
writeFileSync(output, 'window.__HISTADMFILL=' + JSON.stringify(merged) + ';\n');
console.log(JSON.stringify({target:[...target], previous:base.feats.length, combined:feats.length, retained:untouched(base).length}));
