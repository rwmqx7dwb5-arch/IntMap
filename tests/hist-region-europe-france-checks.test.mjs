// (hist-region-europe-france) The départements of metropolitan France 1870–1940, harvested from TRF-GIS into
// data/hist-admin-surveys.js. The facts checked here are historical, not the bundle's own form:
//   · Treaty of Frankfurt (10 May 1871): Bas-Rhin, Haut-Rhin, Moselle and Meurthe are French in 1870 only;
//     Meurthe-et-Moselle and the Territoire de Belfort are formed from what France kept.
//   · Treaty of Versailles: Bas-Rhin, Haut-Rhin and Moselle are French départements again from 1919.
//   · The series' own edges (1870, 1940) are where the publisher starts and stops — never a founding or an end.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(new URL('../data/hist-admin-surveys.js', import.meta.url), 'utf8'), ctx);
const D = ctx.window.__HISTADMSURVEY;
/* the PUBLISHER's years (dates[i].start/end.raw): a row may be drawn for less where another record answers the ground
   (Corsica from 1900, Alsace-Moselle from the 1940 annexation — OpenHistoricalMap), which is the yield, not a gap */
const rows = D.feats.map((f, i) => ({ f, i, name: f[0], src: f[10], d: D.dates?.[i] })).filter((r) => r.src === 'trfgis')
  .map((r) => ({ ...r, s: +r.d.start.raw, e: +r.d.end.raw }));
const named = (n) => rows.filter((r) => r.name === n);
const inForce = (n, y) => named(n).some((r) => r.s <= y && y < r.e);

test('TRF-GIS is credited with its licence and retrieval date', () => {
  const S = D.sources.trfgis;
  assert.ok(S, 'trfgis rows are drawn, so the publisher is credited');
  assert.equal(S.licence, 'CC BY 4.0');
  assert.match(S.url, /10\.7910\/DVN\/ULQYM5/);
  assert.match(S.retrievedAt || '', /^\d{4}-\d\d-\d\d$/);
});

test('every year 1870–1940 draws a whole layout of départements', () => {
  const want = { 1870: 89, 1900: 87, 1918: 87, 1919: 90, 1940: 90 };   /* the publisher's layouts, by its own years */
  for (const [y, n] of Object.entries(want)) {
    const got = new Set(rows.filter((r) => r.s <= +y && +y < r.e).map((r) => r.name)).size;
    assert.equal(got, n, `${y}: ${got} départements drawn, expected ${n}`);
  }
});

test('Frankfurt 1871 and Versailles 1919 are where the layouts change', () => {
  for (const n of ['Bas-Rhin', 'Haut-Rhin', 'Moselle']) {
    assert.ok(inForce(n, 1870), `${n} French in 1870`);
    assert.ok(!inForce(n, 1900), `${n} not a French département in 1900`);
    assert.ok(inForce(n, 1919) && inForce(n, 1940), `${n} restored 1919–1940`);
  }
  assert.ok(inForce('Meurthe', 1870) && !inForce('Meurthe', 1871), 'Meurthe ends with the annexation');
  assert.equal(new Set(named('Vosges').map((r) => r.s)).size, 2, 'Vosges is redrawn in 1871 (the Schirmeck and Saales cantons were annexed)');
  for (const n of ['Meurthe-et-Moselle', 'Territoire-de-Belfort']) assert.ok(!inForce(n, 1870) && inForce(n, 1871) && inForce(n, 1940), n);
});

test('the series edges are marked as the publisher\'s range, not as events', () => {
  for (const r of rows) {
    assert.equal(r.d?.start?.precision, 'year', `${r.name}: year precision`);
    if (r.s === 1870) assert.ok(r.d.start.derived && /series begins/.test(r.d.start.basis), `${r.name}: 1870 start is the series edge`);
    if (r.e === 1941) assert.ok(r.d.end.derived, `${r.name}: the 1941 end is derived (series edge, or another record answers from earlier)`);
  }
});
