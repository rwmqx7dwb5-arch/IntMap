/* (hist-fill-never-whole) data/hist-admin-fill.js once refused whole countries as `never-whole` (that rule is gone:
   hist-fill-unit-dates decides per unit) — Latvia's 119
   municipalities on every date, 2011 included, when all 119 were in force together. Two structural causes:
   ① a code held by TWO Wikidata items (a reform reused it) was folded into ONE unit, so the predecessor's
     outline took the successor's founding and the set floor fell after three quarters of the set had ended;
   ② a sample point stands for its lattice cell, and one sitting 0.2 km outside the era outline's coast read
     as «unplaced» — Carnikava's two points became 50% and withheld the country.
   These checks hold each rule to its fact, with a synthetic upstream and on the shipped bundle. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { fillInceptionProblems } from '../scripts/hist-fidelity.mjs';
import { checkFillRole } from '../scripts/build-hist-admin-fill.mjs';
import { build } from '../scripts/build-hist-admin-continuity.mjs';
import { trackedGround } from '../js/admin-continuity.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rd = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const load = (rel) => { const s = rd(rel); return JSON.parse(s.slice(s.indexOf('=') + 1).replace(/;\s*$/, '')); };
const v = (d) => ({ type: 'literal', value: d });
const R = (r) => ({ type: 'uri', value: 'http://wikiba.se/ontology#' + r });
const row = (code, q, inc, dis, rank = 'NormalRank') => ({ code: v(code), item: v('http://www.wikidata.org/entity/' + q), rank: R(rank), ...(inc ? { inc: v(inc) } : {}), ...(dis ? { dis: v(dis) } : {}) });

async function spansFrom(rows) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'histfill-nw-'));
  fs.writeFileSync(path.join(dir, 'p300-spans-ranked.json'), JSON.stringify(rows));
  fs.writeFileSync(path.join(dir, 'p8119-spans-ranked.json'), '[]');
  process.env.INTMAP_HISTFILL_CACHE = dir;
  try {
    const F = await import('../scripts/build-hist-admin-fill.mjs');
    return { F, m: await F.wikidataSpans() };
  } finally { delete process.env.INTMAP_HISTFILL_CACHE; fs.rmSync(dir, { recursive: true, force: true }); }
}

test('① two items holding one code are two lives, not one unit with both items\' dates', async () => {
  const { m } = await spansFrom([
    /* Ludza as Wikidata states it: the 2009 municipality, ended 2021-06-30, and the merged one from 2021-07-01 */
    row('LV-058', 'Q932445', '2009-07-01T00:00:00Z', '2021-06-30T00:00:00Z'),
    row('LV-058', 'Q97231943', '2021-07-01T00:00:00Z'),
    /* Kagawa: several foundings on ONE item — the rule inside an item is unchanged */
    row('JP-37', 'Q161454', '1871-12-26T00:00:00Z', '1876-08-21T00:00:00Z'),
    row('JP-37', 'Q161454', '1888-12-03T00:00:00Z', '1876-08-21T00:00:00Z'),
  ]);
  const lv = m.get('LV-058');
  assert.deepEqual(lv.lives.map((l) => [l.qid, l.s, l.e]), [['Q932445', 20090701, 20210630], ['Q97231943', 20210701, null]]);
  assert.equal(lv.s, 20210701, 'the top-level span is still the latest-founded item\'s');
  assert.equal(lv.e, null, 'the predecessor\'s end leaked into the successor');
  const jp = m.get('JP-37');
  assert.deepEqual(jp.lives.map((l) => [l.s, l.e]), [[18881203, null]], 'one item is one life, drawn from its last founding');
});

test('① each unit is drawn inside its OWN lives — a sibling\'s founding or dissolution moves nothing (hist-fill-unit-dates)', async () => {
  const { F, m } = await spansFrom([
    row('LV-058', 'Q932445', '2009-07-01T00:00:00Z', '2021-06-30T00:00:00Z'),
    row('LV-058', 'Q97231943', '2021-07-01T00:00:00Z'),
    row('LV-063', 'Q2', '2011-01-01T00:00:00Z', '2021-06-30T00:00:00Z'),
    row('LV-RIX', 'Q1773', '1201-01-01T00:00:00Z'),
  ]);
  const lo = 10000101;
  const dates = (lives) => lives.map((l) => [l.qid, l.start, l.end]);
  /* Both entity lives remain distinct; exact earlier and later shapes need their own evidence. */
  const published = [[20090701, 20210630]], trackedFrom = 20210701;
  assert.deepEqual(dates(F.unitLives(m.get('LV-058'), null, lo, { published, trackedFrom })),
    [['Q932445', 20090701, 20210630], ['Q97231943', 20210701, F.OPEN_END]]);
  assert.deepEqual(dates(F.unitLives(m.get('LV-058'), null, lo, { published, trackedFrom, outlineUntil: 20210701 })),
    [['Q932445', 20090701, 20210630]], 'a successor can retain its code without retaining the old footprint');
  assert.deepEqual(F.unitLives(m.get('LV-RIX'), null, lo), [], 'Riga’s founding does not date its municipality');
  assert.equal(F.unitLives(m.get('LV-RIX'), null, 20100101, { trackedFrom: 20090701 })[0].start, 20100101);
  assert.deepEqual(F.unitLives(null, [18930401, 'system'], lo), [], 'an undated unit needs evidence beyond territorial continuity');
  assert.deepEqual(dates(F.unitLives(null, [18930401, 'system'], lo, { trackedFrom: 19981215 })),
    [[null, 19981215, F.OPEN_END]]);
  assert.deepEqual(F.unitLives(null, null, lo), []);
});

test('② a point stands for its cell: an edge within half a cell places it, one farther does not', async () => {
  const { edgeDistance, GRID } = await import('../scripts/build-hist-admin-fill.mjs');
  const square = [[[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]]];
  const tol = GRID / 2;
  assert.ok(Math.abs(edgeDistance(square, 1.002, 0.5, tol) - 0.002) < 1e-9, 'a point 0.002° outside the coast is placed');
  assert.equal(edgeDistance(square, 1 + tol * 1.5, 0.5, tol), Infinity, 'a point beyond half a cell is still unplaced');
  /* a hole's edge counts too: an enclave's shore is the polity's edge */
  const holed = [[[[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]], [[1, 1], [3, 1], [3, 3], [1, 3], [1, 1]]]];
  assert.ok(edgeDistance(holed, 1.01, 2, tol) <= tol);
});

test('③ the gate re-derives lives: a row of a reused code must lie inside ONE life', () => {
  const base = { inception: { 'LV-058': 20090701 }, lives: { 'LV-058': [[20090701, 20210630], [20210701, null]] } };
  const feat = (s, e) => ['Ludzas', 4, ...s, ...e, [[0]], { en: 'Ludzas' }, 'LV-058', 'LVA'];
  const ok = fillInceptionProblems([{ file: 'data/hist-admin-fill.js', b: { ...base, feats: [feat([2011, 1, 1], [2021, 6, 30])] } }]);
  assert.deepEqual(ok, []);
  const across = fillInceptionProblems([{ file: 'data/hist-admin-fill.js', b: { ...base, feats: [feat([2011, 1, 1], [2022, 1, 1])] } }]);
  assert.equal(across.length, 1); assert.equal(across[0][0], 'fill-before-inception');
  assert.match(across[0][1], /outside every stated life/);
});

test('④ the shipped bundle preserves Latvia before reform and admits only the documented polygons afterwards', () => {
  const fill = load('data/hist-admin-fill.js');
  const ne = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'data', 'admin1-world.json.gz'))));
  const codes = new Set(ne.f.filter((f) => f.i === 'LVA').map((f) => f.n.split('|').find((p) => /^[A-Z]{2}-[A-Z0-9]{1,3}~?$/.test(p))));
  assert.ok(!Object.keys(fill.refused || {}).some((k) => k.startsWith('LVA/')), 'a Latvian unit is refused: ' + JSON.stringify(fill.refused));
  const lv = fill.feats.filter((f) => f[11] === 'LVA');
  const at = (t) => lv.filter((f) => f[2] * 10000 + f[3] * 100 + f[4] <= t && f[5] * 10000 + f[6] * 100 + f[7] > t);
  /* (hist-recon-expand) the defect #1015 fixed is «Latvia refused whole». Since the reconstruction draws Latvia's
     rajoni, novadi and cities 1991–2019 the fill yields there unit by unit, so «drawn whole» is asked of the GROUND
     the READER sees on the day: a point inside every one of Natural Earth's Latvian units must lie inside a fill row
     or a reconstruction row in force. (Measured 2026-10-06: in 2015 the fill draws 1 unit, the reconstruction 118.) */
  const recon = load('data/hist-admin-recon.js');
  const day = 20150615;
  const live = (f) => f[2] * 10000 + f[3] * 100 + f[4] <= day && f[5] * 10000 + f[6] * 100 + f[7] > day;
  const inRing = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
  const holds = (b, f, x, y) => f[8].some((poly) => inRing(b.rings[poly[0]], x, y) && !poly.slice(1).some((ri) => inRing(b.rings[ri], x, y)));
  const seen = [...fill.feats.filter((f) => f[11] === 'LVA' && live(f)).map((f) => [fill, f]), ...recon.feats.filter((f) => f[12] === 'LVA' && live(f)).map((f) => [recon, f])];
  const missing = [];
  for (const u of ne.f.filter((x) => x.i === 'LVA')) {
    const outer = (u.g.type === 'Polygon' ? [u.g.coordinates] : u.g.coordinates).map((p) => p[0]).sort((p, q) => q.length - p.length)[0];
    /* a point surely inside: the first of a few candidate points that the unit's own outer ring holds */
    let pt = null;
    const [x0, y0] = outer.reduce(([a, b], [x, y]) => [a + x / outer.length, b + y / outer.length], [0, 0]);
    for (const c of [[x0, y0], ...outer.map(([x, y]) => [(x + x0) / 2, (y + y0) / 2])]) if (inRing(outer, c[0], c[1])) { pt = c; break; }
    if (pt && !seen.some(([b, f]) => holds(b, f, pt[0], pt[1]))) missing.push(u.n.split('|')[0]);
  }
  assert.deepEqual(missing, [], 'Latvia in 2015 is not drawn whole — no fill or reconstruction row holds: ' + missing.join(', '));
  const admits = checkFillRole(fill, { ne });
  assert.ok(at(20220615).every((f) => admits(f[10], 'LVA', 20220615, 20220616, f)), 'only the original polygons whose roles continued can draw after reform');
  assert.ok(at(20220615).some((f) => f[10] === 'LV-102'), 'Varakļāni retained its own municipality until the later reform');
  assert.ok(!at(20250701).some((f) => f[10] === 'LV-102'), 'its municipality ended at the first sitting of the merged council');
  assert.ok(!at(20220615).some((f) => f[10] === 'LV-058'), 'the successor Ludza cannot inherit the earlier shape');
  assert.ok(fill.wikidata.lives['LV-058'], 'the evidence for drawing a reused code in its predecessor\'s life is not carried');
  assert.deepEqual(fillInceptionProblems([{ file: 'data/hist-admin-fill.js', b: fill }]), []);
});

test('⑤ ISO continuity retires the old rural extent but retains the state city with the same identifiers', () => {
  const ne = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'data', 'admin1-world.json.gz'))));
  const { problems, data } = build(JSON.parse(rd('scripts/histadmin/iso3166-changes.json')).countries);
  assert.deepEqual(problems, []);
  const at = (t) => trackedGround(data, { f: ne.f.filter((f) => f.i === 'LVA') }, t);
  const codes = (g, code) => g.tracked.filter((f) => f.properties.code === code);
  for (const code of ['LV-DGV', 'LV-JEL', 'LV-REZ']) assert.equal(codes(at(20220615), code).length, 1, code);
  assert.equal(codes(at(20220615), 'LV-VEN').length, 2, 'city and county both kept their different extents');
  assert.equal(codes(at(20220615), 'LV-058').length, 0);
  assert.equal(codes(at(20250630), 'LV-102').length, 1);
  assert.equal(codes(at(20250701), 'LV-102').length, 0);
});
