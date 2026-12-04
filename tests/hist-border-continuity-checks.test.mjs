/* (hist-border-continuity) a past date's national border is drawn with today's line wherever it lies where today's
   line does — js/border-same-place.js, run by js/time-borders.js on the tiles on screen and by
   scripts/hist-border-continuity.mjs (npm run check:bordersame) over the whole world. The years and places
   named below are the historical check (.agents/rules/historical-verification.md §2-1), not what the rule is tuned on. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { samePlace, statedOtherwise, statedDisplacementWithin, SAME_PLACE_RECORDS } from '../js/border-same-place.js';
import { countryCourses } from '../js/hist-country-courses.js';
import { measureCase } from '../scripts/hist-border-continuity.mjs';

const KM = 1 / 111.2;                       /* about a kilometre of latitude, in degrees */
const line = (coords, properties = { _rec: 'cshapes' }) => ({ type: 'Feature', properties, geometry: { type: 'LineString', coordinates: coords } });
/* a line along the equator from x0 to x1 (degrees), `dy` km north, cut into 1 km steps so it has vertices */
const along = (x0, x1, dyKm = 0, props) => {
  const pts = []; for (let x = x0; x <= x1 + 1e-9; x += KM) pts.push([+x.toFixed(6), dyKm * KM]);
  return line(pts, props);
};
const length = (features) => features.reduce((s, f) => s + f.geometry.coordinates.slice(1)
  .reduce((t, p, i) => t + Math.hypot(p[0] - f.geometry.coordinates[i][0], p[1] - f.geometry.coordinates[i][1]) / KM, 0), 0);
const opts = { epsKm: 7 };

test('a record line that runs alongside today\'s line within the tolerance is handed to today\'s line — and only there', () => {
  const r = samePlace([along(0, 1, 2)], [along(0, 1, 0, {})], opts);
  assert.ok(length(r.modern) > 105, 'today\'s line is drawn along the whole stretch (' + length(r.modern).toFixed(0) + ' km)');
  assert.ok(length(r.era) < 5, 'and the record line is gone from it (' + length(r.era).toFixed(1) + ' km left)');
  const far = samePlace([along(0, 1, 20)], [along(0, 1, 0, {})], opts);
  assert.equal(far.modern.length, 0, 'a line 20 km away is a different line');
  assert.ok(length(far.era) > 105);
});

test('a line that only crosses today\'s, or leaves it at a tripoint, is not handed over', () => {
  const cross = line([[0.5, -0.5], [0.5, 0], [0.5, 0.5]]);
  const r = samePlace([cross], [along(0, 1, 0, {})], opts);
  assert.equal(r.modern.length, 0, 'today\'s line is not drawn where the record only crosses it');
  assert.ok(r.candidateKm > 0, 'the crossing reaches the proximity tolerance');
  assert.equal(r.comparableKm, 0, 'a crossing alone does not count as undrawn detail');
  assert.ok(Math.abs(length(r.era) - length([cross])) < 0.5, 'and the crossing line stays whole');
  /* a matched border with a third, changed border leaving it at a right angle */
  const third = line([[0.5, 0], [0.5, 0.6]]);
  const t = samePlace([along(0, 1, 1), third], [along(0, 1, 0, {})], opts);
  const thirdLeft = t.era.filter((f) => f.geometry.coordinates.every((p) => Math.abs(p[0] - 0.5) < 1e-9));
  assert.ok(length(thirdLeft) > length([third]) - 2, 'the third border keeps its first kilometres (' + length(thirdLeft).toFixed(1) + ' km)');
  assert.ok(length(t.modern) > 100, 'and the matched border is still today\'s');
});

test('two copies of one border (two records digitised it) are both handed over', () => {
  const r = samePlace([along(0, 1, 1), along(0, 1, 2.5)], [along(0, 1, 0, {})], opts);
  assert.ok(length(r.era) < 10, 'no doubled coarse copy is left beside today\'s line (' + length(r.era).toFixed(1) + ' km)');
});

test('a stated change, a record that cannot state position, and a sub-pixel screen keep the record line', () => {
  const excluded = (x) => x > 0.4 && x < 0.6;
  const r = samePlace([along(0, 1, 2)], [along(0, 1, 0, {})], { ...opts, excluded });
  assert.ok(r.era.some((f) => f.geometry.coordinates.some((p) => p[0] > 0.45 && p[0] < 0.55)), 'the stated stretch stays the record\'s');
  assert.ok(!r.modern.some((f) => f.geometry.coordinates.some((p) => p[0] > 0.45 && p[0] < 0.55)), 'and today\'s line is not drawn there');
  assert.ok(r.comparableKm < r.candidateKm, 'the stated change does not count as undrawn detail');
  const sheet = samePlace([along(0, 1, 2, { _rec: 'sheet' })], [along(0, 1, 0, {})], { ...opts, eligible: (f) => SAME_PLACE_RECORDS.has(f.properties._rec) });
  assert.equal(sheet.modern.length, 0, 'historical-basemaps does not state its position (measured: no peak near today\'s lines)');
  /* the same stretch drawn on that date by a record that states position and one that does not (OpenHistoricalMap
     and Cliopatria): the first hands it over, the second is not left beside today's line as a doubled stroke */
  const both = samePlace([along(0, 1, 1), along(0, 1, 3, { _rec: 'clio' })], [along(0, 1, 0, {})], { ...opts, eligible: (f) => SAME_PLACE_RECORDS.has(f.properties._rec) });
  assert.ok(length(both.modern) > 100 && length(both.era) < 10, 'no copy left beside today\'s line (' + length(both.era).toFixed(1) + ' km)');
  const coarse = samePlace([along(0, 1, 2)], [along(0, 1, 0, {})], { ...opts, stepKm: 8 });
  assert.equal(coarse.unresolved, true, 'a pixel longer than the tolerance cannot tell the two lines apart');
});

test('the 1925 Canada–US treaty states its displacement on the 49th parallel, not in Lake of the Woods', () => {
  const ledger = JSON.parse(fs.readFileSync(new URL('../data/cshapes-continuity.json', import.meta.url), 'utf8'));
  const review = ledger.reviews.find((r) => r.effective === 19250717);
  assert.ok(review?.displacement, 'the published ledger carries the treaty\'s displacement');
  assert.ok(statedDisplacementWithin(review, -100, 49.0, 7), 'on the parallel: 0.55 m, within the tolerance');
  assert.ok(!statedDisplacementWithin(review, -95.153, 49.3, 7), 'on the Article I meridian in Lake of the Woods: not stated');
  const before = () => ({ precision: 'approximate', review });
  const stated = statedOtherwise(before, countryCourses(ledger.localCourses), 19000615, 7);
  assert.equal(stated(-100, 49.0), false, 'the parallel in 1900 is today\'s line');
  assert.equal(stated(-95.153, 49.3), true, 'the meridian before 1925 is not handed over');
  /* a dated local course (the Meuse, 2018) is never handed over by position before it ends */
  const meuse = ledger.localCourses.find((c) => c.id === 'meuse-treaty-013320');
  assert.equal(statedOtherwise(null, countryCourses(ledger.localCourses), 19000615, 7)((meuse.bbox[0] + meuse.bbox[2]) / 2, (meuse.bbox[1] + meuse.bbox[3]) / 2), true);
});

/* ── named years and places: what is drawn there, that year ── */
const kmIn = (features, b) => {
  let s = 0;
  for (const f of features) {
    const L = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const l of L) for (let i = 1; i < l.length; i++) {
      const a = l[i - 1], c = l[i], x = (a[0] + c[0]) / 2, y = (a[1] + c[1]) / 2;
      if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue;
      s += Math.hypot((c[0] - a[0]) * 111.32 * Math.cos(y * Math.PI / 180), (c[1] - a[1]) * 110.574);
    }
  }
  return s;
};
const at = new Map();
const drawn = (date) => { if (!at.has(date)) at.set(date, measureCase({ id: 't', date, box: [-130, 24, 30, 60] }).result); return at.get(date); };

test('1900: the 1871 Franco-German line on the Vosges stays the record\'s, and the Rhine in Alsace has no border', () => {
  const r = drawn(19000615);
  assert.equal(Math.round(kmIn(r.modern, [6.6, 47.9, 7.5, 49.0])), 0, 'no stretch of today\'s France–Germany line is drawn in 1900 (Alsace-Lorraine was German)');
  assert.ok(kmIn(r.era, [6.6, 47.9, 7.5, 49.0]) > 100, 'the 1871 line is drawn by the record');
  assert.ok(kmIn(r.modern, [7.5, 47.65, 8.3, 48.98]) < 1, 'nothing on the Alsace Rhine');
});

test('1900: Switzerland\'s borders and the 49th parallel are today\'s line', () => {
  const r = drawn(19000615);
  const swiss = [5.9, 45.8, 10.5, 47.85];
  const today = kmIn(r.modern, swiss), record = kmIn(r.era, swiss);
  assert.ok(today > 1500, 'today\'s line around Switzerland (' + today.toFixed(0) + ' km)');
  /* what the record still draws there is the Belfort stretch of the 1871 line and the 1866 Italian line on the
     edge of the box — not Switzerland's */
  assert.ok(record < 0.1 * today, 'record line left in the box: ' + record.toFixed(0) + ' km');
  assert.ok(kmIn(r.modern, [-123, 48.95, -95.2, 49.05]) > 1900, 'the 49th parallel is today\'s line before the 1925 treaty');
});

test('1950: the France–Germany border (the 1871 line undone) is today\'s line', () => {
  const r = drawn(19500615);
  assert.ok(kmIn(r.modern, [7.5, 47.6, 8.3, 48.98]) > 150, 'the Rhine');
  assert.ok(kmIn(r.modern, [6.3, 48.95, 8.25, 49.3]) > 120, 'the Saar–Palatinate stretch');
  assert.ok(kmIn(r.era, [6.3, 47.6, 8.3, 49.3]) < 15, 'no record line left beside it');
});

test('1850 (OpenHistoricalMap) the Pyrenees are today\'s line; 1600 (historical-basemaps) states nothing', () => {
  const r = drawn(18500615);
  assert.ok(kmIn(r.modern, [-1.8, 42.3, 3.2, 43.4]) > 550, 'Spain–France and Andorra');
  assert.equal(drawn(16000615).matchedKm, 0, 'no line of a record whose position was not shown to follow today\'s is handed over');
});
