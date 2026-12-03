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
import { pieceIn, sheetEpoch, pickSheet, sheetReach, nearestSheet } from '../js/hist-sheet-pick.js';
import { politiesAt } from '../scripts/hist-fidelity.mjs';
import { measure, grid, scan } from '../js/hist-knowledge.js';

const bundle = (rel, g) => { const w = {}; new Function('window', fs.readFileSync(new URL('../' + rel, import.meta.url), 'utf8'))(w); return w[g]; };
const ymd = (y, m, d) => y * 10000 + m * 100 + d;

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
  for (const sn of REST.snaps) {
    const [a, b] = sheetReach(sn.y, ys, 1886, -200000, 2019), S = ymd(a, 1, 1), E = ymd(b + 1, 1, 1), cuts = new Set(sn.cuts || []);
    const check = (w, what) => { if (!w) return;
      assert.ok(w[0] < w[1] && w[0] >= S && w[1] <= E, `sheet ${sn.y}: ${what} is dated ${w} outside its reach [${S}, ${E})`);
      assert.ok((w[0] === S || cuts.has(w[0])) && (w[1] === E || cuts.has(w[1])), `sheet ${sn.y}: ${what} is dated ${w}, not among its cuts`); };
    for (const f of sn.feats) check(f[1] && f[1].on, (f[0] && f[0].en) || '?');
    (sn.blankWhen || []).forEach((w, j) => check(w, 'unnamed piece ' + j));
  }
});

test('④ no sheet draws a named holder south of 60° S (the Antarctic Treaty area)', () => {
  for (const sn of REST.snaps) for (const f of sn.feats) for (const p of f[2]) for (const ri of p)
    assert.ok(!REST.rings[ri].some((q) => q[1] < -60 - 1e-6), `sheet ${sn.y} draws ${f[0] && f[0].en} south of 60° S`);
});

/* ⑤ the land inside a polity, a year either side of each edge where a record starts or stops being drawn, and of each
   sheet's reach — the seams where the composition changes hands. A real change of a whole year is possible; a change
   by a record's EDGE is not history. `politiesAt` is the composition the page draws (tests/hist-fidelity-sheet-rule). */
const RES = 0.5, G = grid(RES);
let _land = null;
function landCells() {
  if (_land) return _land;
  const ne = JSON.parse(require('node:zlib').gunzipSync(fs.readFileSync(new URL('../data/admin1-world.json.gz', import.meta.url))));
  const win = { x0: -180, y0: -90, res: RES, NX: G.NX, NY: G.NY }, cell = new Uint8Array(G.NX * G.NY);
  for (const f of ne.f) { const g = f.g, polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    for (const p of polys) scan(win, p, (j, i0, i1) => { for (let i = i0; i <= i1; i++) cell[j * G.NX + i] = 1; }); }
  return (_land = cell);
}
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
function polityLand(y) {
  const land = landCells(), cid = measure(politiesAt(y), [], RES).cells.cid;
  let L = 0, P = 0;
  for (let j = 0; j < G.NY; j++) { const w = Math.cos(G.latC(j) * Math.PI / 180); for (let i = 0; i < G.NX; i++) { const k = j * G.NX + i; if (!land[k]) continue; L += w; if (cid[k] >= 0) P += w; } }
  return 100 * P / L;
}
