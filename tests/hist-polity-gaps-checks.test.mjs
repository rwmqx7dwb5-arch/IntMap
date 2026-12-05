/* hist-polity-gaps — the world's land inside a polity, across the edges of the records the map composes.
   The defects, as they were measured (2026-12-02, scripts/hist-fidelity.mjs politiesAt, 0.25°, cos-latitude):
     · a sheet of data/hist-eras-rest.js was cut ONCE, at its own year, and drawn over every year of its reach — so
       1676–1688 drew the 1700 sheet less OpenHistoricalMap's 1700 relations, which the page draws only from 1689:
       51.7% of the world's land inside a polity in 1688, 73.3% in 1689. And where a record above arrived inside the
       reach the sheet went on drawing under it (two claims on one ground).
     · no sheet was drawn from 1886, so the ground only the 1880 sheet stated (Dendi, Borgu, Damagaram, the Nejd) left
       the map on 1 January 1886.
     · three sheets drew Antarctica as a named feature, counted as land a polity held (8.2% of the world's land).
   The invariants are written as those defects, not as the numbers the repair reached. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { pieceIn, sheetEpoch, pickSheet, sheetReach, nearestSheet } from '../js/hist-sheet-pick.js';
import { politiesAt, polityLandAt, repoFetch } from '../scripts/hist-fidelity.mjs';
import { grid, scan } from '../js/hist-knowledge.js';
import { timeBorders } from '../scripts/histeras/time-borders.mjs';
import { clioCoverageOnly } from '../js/border-coast.js';
import { pointInRing } from '../scripts/histborders/geom.mjs';
import { identityOf } from '../scripts/build-hist-clio.mjs';

const bundle = (rel, g) => { const w = {}; new Function('window', fs.readFileSync(new URL('../' + rel, import.meta.url), 'utf8'))(w); return w[g]; };
const ymd = (y, m, d) => y * 10000 + m * 100 + d;

test('the identity span covers a cited continuation from an earlier outline', () => {
  const review = JSON.parse(fs.readFileSync(new URL('../scripts/histclio/review.json', import.meta.url), 'utf8'));
  const continuation = review.ground.rows.find(r => r.name === 'Ryukyu Kingdom' && r.s === 1521);
  const properties = { Name: continuation.name, Type: 'POLITY', FromYear: 1429, ToYear: 1520, Wikidata: continuation.wd };
  const facts = { [continuation.wd]: { s: [1429], e: [1879] } };
  const ids = rows => identityOf([{ properties }], 1680, facts, {}, { rows }).ids;
  assert.deepEqual(ids([continuation])[continuation.name], [1429, 1680]);
  assert.deepEqual(ids([{ ...continuation, sources: [] }])[continuation.name], [1429, 1520]);
});

test('a carried outline still links to its earlier source dates', () => {
  const file = 'data/hist-clio.js';
  const clio = bundle(file, '__HISTCLIO');
  const provenance = JSON.parse(fs.readFileSync(new URL('../data/border-provenance-clio.json', import.meta.url), 'utf8')).sets[file];
  const carried = clio.feats.flatMap((f, i) => f[9]?.hy < f[9]?.hs ? [provenance[i]] : []);
  assert.ok(carried.length > 0);
  assert.ok(carried.every(row => row[1] > 0 && row[5] === 'held' && row[7] === 'held'));
});

test('① a piece is drawn on [start, end) of its own dates; a sheet\'s epoch counts its cuts', () => {
  assert.equal(pieceIn(null, 17000101), true);
  assert.equal(pieceIn([16760101, 16890101], 16880701), true);
  assert.equal(pieceIn([16760101, 16890101], 16890101), false, 'the end is exclusive');
  assert.equal(pieceIn([16760101, 16890101], 16751231), false);
  const sh = { cuts: [16890101, 17010101] };
  assert.deepEqual([16880701, 16890101, 17000101, 17010101].map((t) => sheetEpoch(sh, t)), [0, 1, 1, 2]);
  assert.equal(sheetEpoch({}, 17000101), 0);
});

test('② the reach of a sheet is exactly the years the pick rule gives it', () => {
  const S = [1650, 1700, 1715, 1880, 1900, 1920, 1930, 1960, 2010].map((y) => ({ y }));
  const ys = S.map((s) => s.y);
  for (const s of S) {
    const [a, b] = sheetReach(s.y, S, 1886, -3000, 2019);
    assert.equal(nearestSheet(a, ys, 1886), s.y); assert.equal(nearestSheet(b, ys, 1886), s.y);
    if (a > -3000) assert.notEqual(nearestSheet(a - 1, ys, 1886), s.y);
    if (b < 2019) assert.notEqual(nearestSheet(b + 1, ys, 1886), s.y);
    assert.equal(pickSheet(a, S, 1886).y, s.y);
  }
});

const REST = bundle('data/hist-eras-rest.js', '__HISTERASREST');

test('③ every dated piece lies inside its sheet\'s reach, and the sheet lists its dates as cuts', () => {
  const ys = REST.snaps.map((s) => ({ y: s.y }));
  let datedNamedPieces = 0;
  for (const sn of REST.snaps) {
    const [a, b] = sheetReach(sn.y, ys, 1886, -200000, 2019), S = ymd(a, 1, 1), E = ymd(b + 1, 1, 1), cuts = new Set(sn.cuts || []);
    const check = (w, what) => { if (!w) return;
      assert.ok(w[0] < w[1] && w[0] >= S && w[1] <= E, `sheet ${sn.y}: ${what} is dated ${w} outside its reach [${S}, ${E})`);
      assert.ok((w[0] === S || cuts.has(w[0])) && (w[1] === E || cuts.has(w[1])), `sheet ${sn.y}: ${what} is dated ${w}, not among its cuts`); };
    for (const [name, facts] of sn.feats) {
      assert.ok(!Array.isArray(facts?.w), `sheet ${sn.y}: ${name?.en} puts piece dates in the Wikipedia field`);
      if (facts?.on) datedNamedPieces++;
      check(facts?.on, name?.en || '?');
    }
    (sn.blankWhen || []).forEach((w, j) => check(w, 'unnamed piece ' + j));
  }
  assert.ok(datedNamedPieces > 0, 'the generated bundle must carry dated named pieces');
});

test('④ no sheet draws a named holder south of 60° S (the Antarctic Treaty area)', () => {
  for (const sn of REST.snaps) for (const f of sn.feats) for (const p of f[2]) for (const ri of p)
    assert.ok(!REST.rings[ri].some((q) => q[1] < -60 - 1e-6), `sheet ${sn.y} draws ${f[0] && f[0].en} south of 60° S`);
});

/* ⑤ The three known mechanical losses were 1675→1676 (the 1700 sheet was missing land cut out for OHM),
   1885→1886 (the sheet tier stopped), and 1923→1924 (the late OHM tier stopped, leaving Greenland blank).
   The 0.3-point allowance is below every recorded loss and allows unrelated differences between July samples.
   Survey other sheet changes independently: 1625→1626 still loses Greenland and parts of present-day Canada
   because the 1600 and 1650 source sheets assign different ground, even when the dates of the cuts are read. */
const LATE = bundle('data/hist-borders-late.js', '__HISTBLATE');
test('⑤ the measured coverage cliffs at the 1700 sheet, CShapes and late OHM handovers are repaired', () => {
  const [first1700] = sheetReach(1700, REST.snaps, LATE.window[0], -200000, 2019);
  for (const e of [first1700, LATE.window[0], LATE.window[1] + 1]) {
    const before = polityLandAt(e - 1), after = polityLandAt(e);
    assert.ok(after >= before - 0.3, `${e - 1} → ${e}: the land inside a polity falls from ${before.toFixed(2)}% to ${after.toFixed(2)}%`);
  }
});

/* ⑥ a sheet piece never draws ground a record above it states on the same day. Measured as the share of the world's
   land drawn both by a sheet piece and by CShapes / OpenHistoricalMap / Cliopatria (a realm counts through its members;
   the coast pieces are left out — each is drawn under one parent). Before the repair the 1930 sheet's Greenland lay
   under Cliopatria's from 1936 and its Nejd under CShapes' Saudi Arabia from 1932. The corrected bundle leaves thin
   intersections (e.g. 0.026% of land in 1650). The 0.05% ceiling detects broad duplication of date pieces. */
const RES = 0.25, G = grid(RES), win = { x0: -180, y0: -90, res: RES, NX: G.NX, NY: G.NY };
const raster = (list) => { const c = new Uint8Array(G.NX * G.NY); for (const p of list) for (const poly of p.polys) scan(win, poly, (j, i0, i1) => { for (let i = i0; i <= i1; i++) c[j * G.NX + i] = 1; }); return c; };
test('⑥ dated sheets have no broad overlap with records above them on sampled days', () => {
  const areas = JSON.parse(gunzipSync(fs.readFileSync(new URL('../data/admin1-world.json.gz', import.meta.url))));
  const land = raster(areas.f.map(({ g }) => ({ polys: g.type === 'Polygon' ? [g.coordinates] : g.coordinates })));
  const weights = Array.from({ length: G.NY }, (_, j) => Math.cos(G.latC(j) * Math.PI / 180));
  const total = land.reduce((sum, yes, k) => sum + (yes ? weights[Math.floor(k / G.NX)] : 0), 0);
  assert.ok(total > 0, 'the land grid must contain land');
  for (const y of [-500, 1000, 1550, 1650, 1675, 1676, 1688, 1689, 1700, 1800, 1885, 1886, 1890, 1923, 1924, 1935, 1936, 1950]) {
    const ps = politiesAt(y), sheet = raster(ps.filter((p) => /^sheet /.test(p.rec || ''))), above = raster(ps.filter((p) => p.rec && !/^sheet |coast-snap/.test(p.rec)));
    assert.ok(sheet.some(Boolean), `${y}: the map's sheet must be present`);
    let both = 0;
    for (let k = 0; k < land.length; k++) {
      if (land[k] && sheet[k] && above[k]) both += weights[Math.floor(k / G.NX)];
    }
    const percent = 100 * both / total;
    assert.ok(percent <= 0.05, `${y}: ${percent.toFixed(3)}% of land is held by a sheet piece and by a record above it`);
  }
});

test('⑦ the place timeline ends the Tierra del Fuego sheet piece on the day the map hands it over', async () => {
  const { api } = await timeBorders({ lang: 'en', fetch: repoFetch });
  const { pieces } = await api.placeRecords(-68.625, -54.875);
  const handover = ymd(1881, 7, 23);
  const on = (p, t) => p.s <= t && t < p.e;
  const isSheet = (p) => p.tier === 'sheet' && !p.coastSnap;
  assert.ok(pieces.some((p) => isSheet(p) && p.name === 'Argentina' && on(p, ymd(1881, 7, 22)) && p.e === handover && p.eEdge === 'cut'));
  assert.ok(!pieces.some((p) => isSheet(p) && on(p, handover)));
  assert.ok(pieces.some((p) => p.tier === 'ohm' && p.name === 'Chile' && p.s === handover));
});

test('the Han succeeds Gojoseon at Pyongyang in 108 BCE and reaches the Xuantu footprint in 107 BCE', async () => {
  const { api } = await timeBorders({ lang: 'en', fetch: repoFetch });
  const [capital, xuantu, seoul] = await Promise.all([
    api.placeRecords(125.753, 39.019), api.placeRecords(126.6, 40.969), api.placeRecords(126.978, 37.566),
  ]);
  const at = (record, date) => record.pieces.filter(p => p.s <= date && date < p.e).map(p => p.name);
  const previousYearEnd = ymd(-108, 12, 31), fallYearStart = ymd(-107, 1, 1), xuantuYearStart = ymd(-106, 1, 1);
  assert.ok(at(capital, previousYearEnd).includes('Gojoseon'));
  assert.ok(at(capital, fallYearStart).includes('Han Dynasty'));
  assert.ok(!at(capital, fallYearStart).includes('Gojoseon'));
  assert.ok(!at(xuantu, fallYearStart).includes('Han Dynasty'));
  assert.ok(at(xuantu, xuantuYearStart).includes('Han Dynasty'));
  assert.ok(!at(seoul, xuantuYearStart).includes('Han Dynasty'));
});

test('the Han coverage inferred from commanderies adds no stroked national frontier', () => {
  const target = {};
  new Function('window', fs.readFileSync(new URL('../data/hist-clio.js', import.meta.url), 'utf8'))(target);
  const rows = target.__HISTCLIO.feats;
  const coverage = clioCoverageOnly(rows);
  const survivors = rows.filter(row => row[1] === 'Q28405');
  const han = rows.filter(row => row[1] === 'Q7209' && row[9]?.ha);
  const residual = rows.filter(row => row[9]?.wn === 'Gojoseon');
  assert.equal(han.length, 2);
  assert.equal(residual.length, 2);
  assert.ok([...han, ...residual].every(row => coverage.has(row)));
  assert.ok(survivors.length && survivors.every(row => !coverage.has(row)));
  assert.ok(rows.some(row => row[1] === 'Q7209' && !coverage.has(row)));
});

test('⑧ Okinawa Island retains the Ryukyu polity across the false Maynila and Tokugawa assignments', () => {
  const shuri = [127.719, 26.217], manila = [120.977, 14.592], amami = [129.42, 28.36];
  const at = (y, point) => politiesAt(y).filter(p => p.polys.some(poly =>
    pointInRing(point, poly[0]) && !poly.slice(1).some(ring => pointInRing(point, ring))));
  for (const y of [1500, 1520, 1521, 1547, 1599, 1600, 1608, 1610, 1650, 1688]) {
    const claims = at(y, shuri);
    assert.ok(claims.some(p => p.nm === 'Ryukyu Kingdom'), `Shuri ${y}: ${claims.map(p => p.nm).join(', ')}`);
    assert.ok(claims.every(p => p.nm !== 'Maynila' && p.nm !== 'Tokugawa Shogunate'), `Shuri ${y}: unrelated claim`);
  }
  assert.ok(at(1689, shuri).some(p => p.nm === 'Ryukyu Kingdom' && p.rec === 'ohm'), 'the next record still draws the Shuri kingdom');
  const miyako = [125.314, 24.779];
  for (const y of [1522, 1547, 1588, 1630, 1688]) {
    const claims = at(y, miyako);
    assert.ok(claims.some(p => p.nm === 'Ryukyu Kingdom'), `Miyako ${y}: ${claims.map(p => p.nm).join(', ')}`);
    assert.ok(claims.every(p => p.nm !== 'Maynila' && p.nm !== 'Tokugawa Shogunate'), `Miyako ${y}: unrelated claim`);
  }
  assert.ok(at(1547, manila).some(p => p.nm === 'Maynila'), 'the real Maynila remains in the Philippines');
  assert.ok(at(1650, amami).every(p => p.nm !== 'Ryukyu Kingdom'), 'the correction does not extend the kingdom to Amami');
});

test('⑨ contemporary sheets distinguish Ainu country from the Wajin forts in southern Ezo', () => {
  const at = (y, point) => politiesAt(y).filter(p => p.polys.some(poly =>
    pointInRing(point, poly[0]) && !poly.slice(1).some(ring => pointInRing(point, ring))));
  const sapporo = [141.35, 43.06], oshima = [140.1, 41.6], tokyo = [139.69, 35.68];
  for (const y of [1500, 1515, 1516, 1525, 1547]) {
    assert.ok(at(y, sapporo).some(p => p.nm === 'Ainu'), `central Ezo ${y}`);
    assert.ok(at(y, oshima).every(p => p.nm !== 'Warring States Japan'), `Oshima ${y}`);
  }
  assert.ok(at(1500, tokyo).some(p => /Japan/.test(p.nm)), 'the Hokkaido correction does not reassign Honshu');
});

test('Chronos switches Svalbard and draws Matsu from their dated territorial records', async () => {
  const { api } = await timeBorders({ lang: 'en', fetch: repoFetch });
  const svalbard = [16, 78.265], matsu = [119.939, 26.155];
  const owners = async (date, point) => {
    const { fc } = await api.collectionAt(date);
    return fc.features.filter(({ geometry }) => {
      const polys = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
      return polys.some(([outer, ...holes]) => pointInRing(point, outer) && holes.every(r => !pointInRing(point, r)));
    }).map(({ properties }) => properties);
  };
  assert.deepEqual(await owners(new Date(1920, 6, 1), svalbard), []);
  assert.deepEqual(await owners(new Date(1925, 7, 13), svalbard), []);
  assert.ok((await owners(new Date(1925, 7, 14), svalbard)).some(p => p.NAME === 'Norway'));
  assert.deepEqual((await owners(new Date(1912, 6, 1), matsu)).map(p => p._gw), [710]);
});
