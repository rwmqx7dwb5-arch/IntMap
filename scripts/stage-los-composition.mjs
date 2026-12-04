import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import pc from 'polygon-clipping';
import { bboxOf, mpArea, readArchivalShape } from '../scripts/cshapes/cuts.mjs';
import { applyReview } from '../scripts/build-cshapes.mjs';

const ancestor = process.argv[2];
assert.match(ancestor, /^[a-f0-9]{40}$/u);
const dry = process.argv.includes('--dry-run');
const path = name => 'data/' + name + '.js';
const previous = file => execFileSync('git', ['show', ancestor + ':' + file], { maxBuffer: 128 * 1024 * 1024 });
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
function decode(bytes, name) {
  const prefix = 'window.' + name + '=';
  const text = bytes.toString();
  assert.ok(text.startsWith(prefix) && text.trimEnd().endsWith(';'));
  return JSON.parse(text.slice(prefix.length, text.lastIndexOf(';')));
}
const old = (file, name) => decode(previous(file), name);
const save = (file, name, data) => {
  const bytes = 'window.' + name + '=' + JSON.stringify(data) + ';\n';
  if (!dry) writeFileSync(file, bytes);
  return hash(bytes);
};
const review = JSON.parse(readFileSync('scripts/cshapes/review.json', 'utf8'));
const { mp: islands } = readArchivalShape(review.regions['los-islands'].of.archivalShape);
const [west, south, east, north] = bboxOf(islands);
const local = polygon => {
  const [w, s, e, n] = bboxOf([polygon]);
  return e > west && w < east && n > south && s < north;
};
const intersects = polygon => local(polygon) && mpArea(pc.intersection([polygon], islands)) > 1e-10;
const polygons = (bundle, row) => row[8].map(p => p.map(i => bundle.rings[i]));
const day = (row, i) => row[i] * 10000 + row[i + 1] * 100 + row[i + 2];
const cshapes = path('cshapes'), late = path('hist-borders-late'), clio = path('hist-clio'), rest = path('hist-eras-rest');
const original = old(cshapes, '__CSHAPES');
const photo = JSON.parse(readFileSync('scripts/cshapes/regions.json'));
const advanced = dry ? applyReview(original, review, photo).data : decode(readFileSync(cshapes), '__CSHAPES');
{
  // This is an additive land correction in 1886–2019. Refuse any change to
  // the rest of the upper record before carrying forward its derived results.
  const unaffected = bundle => bundle.feats.filter(row => row[1] !== 438 && row[1] !== 451)
    .map(row => [...row.slice(0, 8), polygons(bundle, row)]);
  assert.deepEqual(unaffected(advanced), unaffected(original), 'Another country changed CShapes geometry or dates');
  const ringKey = ring => JSON.stringify(ring);
  const islandShape = photo.regions['los-islands'].geometry;
  const IslandRings = new Set(islandShape.flat().map(ringKey));
  const mainland = (bundle, row) => polygons(bundle, row).filter(p => !IslandRings.has(ringKey(p[0])));
  const checkpoints = new Set([...original.feats, ...advanced.feats].filter(r=>[438,451].includes(r[1]))
    .flatMap(r=>[day(r,2),day(r,5)]));
  for (const date of checkpoints) {
    const rows = bundle => bundle.feats.filter(r => [438,451].includes(r[1]) && day(r,2) <= date && date <= day(r,5));
    const comparable = bundle => rows(bundle).map(r => [r[1], mainland(bundle,r)]).sort((a,b)=>a[0]-b[0]);
    assert.deepEqual(comparable(advanced), comparable(original), 'An affected country changed outside the archival islands on ' + date);
    const count = rows(advanced).flatMap(r=>polygons(advanced,r)).filter(p=>IslandRings.has(ringKey(p[0]))).length;
    assert.equal(count, date >= 18860101 ? islandShape.length : 0, 'The archive is not exclusively assigned once on ' + date);
  }
}
const lateBundle = old(late, '__HISTBLATE');
const clioBundle = old(clio, '__HISTCLIO');
const restBundle = old(rest, '__HISTERASREST');
const oldBasis = hash(previous(cshapes));
assert.equal(lateBundle.basis[cshapes], oldBasis);
assert.equal(clioBundle.basis[cshapes], oldBasis);
assert.equal(clioBundle.basis[late], hash(previous(late)));
assert.equal(restBundle.basis[clio], hash(previous(clio)));
const oldRings = lateBundle.rings;
const hits = [];
const changed = lateBundle.feats.map((row, index) => {
  const polys = polygons(lateBundle,row);
  if (!polys.some(intersects)) return polys;
  assert.ok(day(row,2) >= 18860101 && row[0].en === 'French Guinea', 'Unexpected area or temporal extent in the lower record');
  hits.push({ index, unit: row[0].en, from: day(row,2), to: day(row,5) });
  const result = polys.flatMap(polygon => intersects(polygon) ? pc.difference([polygon], islands) : [polygon]);
  assert.ok(result.length && !result.some(intersects));
  return result;
});
assert.deepEqual(hits.map(({ unit, from, to })=>[unit,from,to]), [['French Guinea',18910101,18940101]]);
for (const row of clioBundle.feats) if (day(row,5) > 18860101)
  assert.ok(!polygons(clioBundle,row).some(intersects), 'A Cliopatria row intersects the new islands');
for (const sheet of restBundle.snaps) if (sheet.y >= 1750) {
  const shapes = sheet.feats.map(row => row[2]).concat(sheet.blank ?? []);
  assert.ok(!shapes.some(ps => ps.some(p => intersects(p.map(i => restBundle.rings[i])))), 'A broad-era sheet intersects the new islands');
}
const rings = new Map();
const ids = new Map(oldRings.map((ring, i) => [JSON.stringify(ring),i]));
const existing = new Map(), added = new Map();
for (const polys of changed) for (const poly of polys) for (const ring of poly) {
  const key = JSON.stringify(ring);
  if (ids.has(key)) existing.set(ids.get(key), ring); else added.set(key,ring);
}
for (const [,ring] of [...existing].sort(([a],[b])=>a-b)) rings.set(JSON.stringify(ring),ring);
for (const [key,ring] of added) rings.set(key,ring);
const nextIds = new Map([...rings.keys()].map((key,index)=>[key,index]));
lateBundle.rings = [...rings.values()];
lateBundle.feats.forEach((row,index) => { row[8] = changed[index].map(poly=>poly.map(ring=>nextIds.get(JSON.stringify(ring)))); });
const encodedCShapes = 'window.__CSHAPES=' + JSON.stringify(advanced) + ';\n';
const newBasis = hash(encodedCShapes);
const regionalCourses = review.localCourses.filter(course => course.interiorFile);
const baselineReview = JSON.parse(previous('scripts/cshapes/review.json'));
assert.deepEqual(regionalCourses, baselineReview.localCourses.filter(course => course.interiorFile));
assert.equal(original.src, advanced.src);
const neFile = 'data/ne-countries/ne_10m_admin_0_countries.json.gz';
const neIndex = 'data/ne-countries/index.json';
const neBytes = previous(neFile);
const neGov = JSON.parse(previous(neIndex)).gov;
assert.deepEqual(readFileSync(neFile), neBytes);
assert.deepEqual(JSON.parse(readFileSync(neIndex)).gov, neGov);
const lastDay = bundle => Math.max(...bundle.feats.map(row => day(row, 5)));
const through = lastDay(original);
assert.equal(lastDay(advanced), through);
const rebound = [];
for (const course of regionalCourses) {
  const snapshot = bundle => bundle.feats.filter(row => row[1] === course.owner && day(row, 5) === through)
    .map(row => [...row.slice(0, 8), polygons(bundle, row)]);
  const prior = snapshot(original);
  assert.equal(prior.length, 1, course.id);
  assert.deepEqual(snapshot(advanced), prior, 'The regional national outline changed: ' + course.id);
  const bytes = previous(course.interiorFile);
  assert.deepEqual(readFileSync(course.interiorFile), bytes);
  const expanded = gunzipSync(bytes).toString('utf8');
  const doc = JSON.parse(expanded);
  assert.equal(doc.id, course.id);
  assert.deepEqual(doc.inputs.cshapes, {sha256: oldBasis, through});
  assert.deepEqual(doc.inputs.modern, {sha256: hash(neBytes), id: course.modernId});
  assert.deepEqual(doc.modernSource, {source: neGov.publisher, url: neGov.url, asOf: neGov.asOf});
  // The two actual reference outlines, the reviewed editions and the source
  // metadata are identical. Update the edition digest without touching coordinates.
  const key = '"cshapes":{"sha256":"' + oldBasis + '"';
  assert.equal(expanded.split(key).length, 2, course.id);
  const result = expanded.replace(key, '"cshapes":{"sha256":"' + newBasis + '"');
  assert.deepEqual(JSON.parse(result), {...doc, inputs: {...doc.inputs, cshapes: {sha256: newBasis, through}}});
  if (!dry) writeFileSync(course.interiorFile, gzipSync(result, {level: 9}));
  rebound.push(course.id);
}
lateBundle.basis[cshapes] = newBasis;
clioBundle.basis[cshapes] = newBasis;
clioBundle.basis[late] = save(late,'__HISTBLATE',lateBundle);
restBundle.basis[clio] = save(clio,'__HISTCLIO',clioBundle);
save(rest,'__HISTERASREST',restBundle);
console.log(JSON.stringify({ bytes: Buffer.byteLength(encodedCShapes), records: advanced.feats.length,
  cshapesRings: advanced.rings.length, lateRings: lateBundle.rings.length, changedLateRows: hits,
  unchangedClioRows: clioBundle.feats.length, unchangedSheets: restBundle.snaps.length, rebound, dry }));
