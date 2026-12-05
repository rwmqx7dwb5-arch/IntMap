/* ============================================================================
 *  (hist-dispute-spans) a dispute is drawn only during the years it was one
 *  (scripts/histadmin/spans.mjs · data/hist-admin-edges.json `spans` · js/hist-scale.js)
 *  Reported 2026-12-03: at 1924 the Amur–Ussuri confluence carried «Bolshoy Ussuriysky Island
 *  dispute» and its dashed first-level line — upstream dates the dispute from the Treaty of Aigun
 *  (1858), while the island was Chinese-held until the Soviet occupation of 1929.
 * ==========================================================================*/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { featureFilter } from '@maplibre/maplibre-gl-style-spec';
import { applySpans, spanProblems, spanLines } from '../scripts/histadmin/spans.mjs';
import { tierLines, linesFor } from '../scripts/histadmin/calendar.mjs';
import { historyNames } from '../scripts/hist-fidelity.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const ledger = JSON.parse(read('data/hist-admin-edges.json'));
function evalGlobal(file) {
  const ctx = { window: {}, console };
  ctx.window.window = ctx.window;
  vm.createContext(ctx);
  vm.runInContext(read(file), ctx, { filename: file });
  return ctx.window;
}
const HS = evalGlobal('js/hist-scale.js').IntMapHistScale;
function tier(file) { const w = {}; new Function('window', read(file))(w); return Object.values(w)[0]; }

test('the verified Ponta Porã ways start at the creation of the federal territory', () => {
  const revisions = spanLines([4], ledger).filter(r => r.id === 2905414);
  const day = (iso) => HS.decYear(...iso.split('-').map(Number));
  const properties = (osm_id, start_date, end_date, admin_level = 4) => ({
    type:'administrative', admin_level, osm_id, start_date, end_date,
    start_decdate:day(start_date), ...(end_date && { end_decdate:day(end_date) }),
  });
  const both = (p, iso, shown) => {
    const t = day(iso);
    const program = featureFilter(HS.ohmFilter(3, 4, t, revisions), 'layers[imta-vt-line].filter');
    assert.equal(program.filter({ zoom:9 }, { type:2, properties:p }), shown);
    assert.equal(HS.inForce(p, 3, 4, t, revisions), shown);
  };
  const earlier = properties(201144984, '1815-12-16', '1946-09-18');
  both(earlier, '1871-07-01', true);
  both(earlier, '1872-01-09', false);
  both(earlier, '1900-07-01', false);
  both(earlier, '1943-10-01', true);
  both(earlier, '1946-09-18', false);
  const independent = properties(201144984, '1815-12-16', '1890-01-01');
  both(independent, '1872-07-01', true);
  const late = properties(199845426, '1943-09-13', null);
  both(late, '1943-09-13', false);
  both(late, '1943-10-01', true);
});
const B = 2889972;
const span = (ledger.spans || []).find((r) => r.id === B);

test('① the ledger holds the reviewed span of the Bolshoy Ussuriysky dispute, sourced and naming its year', () => {
  assert.ok(span, 'r2889972 has no reviewed span');
  assert.equal(span.edge, 'start');
  assert.equal(span.raw, '1858-05-28', 'upstream\'s own string is kept');
  assert.equal(span.at, '1929-12-22');
  assert.ok(historyNames(span.history, 1929));
  assert.deepEqual(spanProblems([], { spans: [span] }, historyNames).map(([t]) => t), ['span-row-missing'],
    'an entry whose row is not shipped is reported, and nothing else is wrong with it');
});

test('② the shipped row starts at the reviewed day and carries upstream\'s date beside it; the tier\'s tile lines carry the span', () => {
  const d = tier('data/hist-admin1.js');
  const f = d.feats.find((x) => x[10] === B);
  assert.ok(f, 'the dispute row is still shipped (only its span moved)');
  assert.deepEqual(f.slice(2, 5), [1929, 12, 22]);
  assert.deepEqual(f.slice(5, 8), [2004, 10, 14], 'the end is upstream\'s: the 2004 agreement');
  const e = d.dates[B].start;
  assert.equal(e.raw, '1858-05-28');
  assert.equal(e.corrected.at, '1929-12-22');
  assert.deepEqual(d.lines, tierLines(d.levels, ledger));
  assert.ok(d.lines.some((l) => l.id === B && l.edge === 'start' && l.ways.length === 3));
  assert.deepEqual(spanProblems([{ file: 'data/hist-admin1.js', b: d }], ledger, historyNames), []);
});

test('③ the gate fails a row that was not moved, and applySpans moves it', () => {
  const ledger = { spans: [span] };
  const row = ['Bolshoy Ussuriysky Island dispute', 4, 1858, 5, 28, 2004, 10, 14, [], {}, B];
  const data = { feats: [row], dates: { [B]: { start: { raw: '1858-05-28' } } } };
  const bad = spanProblems([{ file: 'x', b: data }], ledger, historyNames).map(([t]) => t);
  assert.ok(bad.includes('span-not-applied') && bad.includes('span-unmarked'));
  assert.deepEqual(applySpans([{ file: 'x', data }], ledger), ['x']);
  assert.deepEqual(row.slice(2, 5), [1929, 12, 22]);
  assert.deepEqual(spanProblems([{ file: 'x', b: data }], ledger, historyNames), []);
  assert.deepEqual(applySpans([{ file: 'x', data }], ledger), [], 'a second application changes nothing');
});

test('④ the tile line of the dispute is not drawn in 1924 and is drawn in 1935; a way it does not name keeps upstream\'s date', () => {
  const d = tier('data/hist-admin1.js');
  const draws = (p, t) => featureFilter(HS.ohmFilter(3, 4, t, d.lines), 'layers[imta-vt-line].filter').filter({ zoom: 9 }, { type: 2, properties: p });
  /* the feature as the tile 9/447/177 carries it (measured 2026-12-04) */
  const line = { type: 'administrative', admin_level: 4, osm_id: 199970475, group_id: 0, start_decdate: 1858.40411, end_decdate: 2004.78552, start_date: '1858-05-28', end_date: '2004-10-14' };
  const other = { type: 'administrative', admin_level: 4, osm_id: 198641946, group_id: 0, start_decdate: 1858.40411, start_date: '1858-05-28' };
  const at = (y, m, dd) => HS.decYear(y, m, dd);
  assert.equal(draws(line, at(1924, 6, 1)), false, 'the dispute line is drawn in 1924');
  assert.equal(HS.inForce(line, 3, 4, at(1924, 6, 1), d.lines), false);
  assert.equal(draws(line, at(1935, 6, 1)), true, 'the dispute line is gone in 1935');
  assert.equal(draws(line, at(2005, 6, 1)), false, 'the end is upstream\'s');
  assert.equal(draws(other, at(1924, 6, 1)), true, 'another relation\'s line on a member way was revised');
  /* the calendar's own lines are still there */
  assert.ok(linesFor(d.levels, ledger.calendar).every((l) => d.lines.some((x) => x.id === l.id && x.edge === l.edge)));
  assert.ok(!spanLines([5], ledger).some((line) => line.id === B), 'a tier that does not draw level 4 does not carry the dispute');
});

test('⑤ every dispute row the first tier ships is either judged or left as upstream dates it — the sweep is recorded', () => {
  const d = tier('data/hist-admin1.js');
  const disputes = d.feats.filter((f) => /disput|claim/i.test(f[0]));
  /* 2026-12-04 sweep: 26 rows; each was read against the instrument that opened and closed the dispute
     (dev-notes/2026-12-04-hist-dispute-spans.md) and only r2889972 dated its dispute from an instrument
     that disputed nothing. A new dispute row appearing upstream is a new thing to read. */
  assert.ok(disputes.length >= 20, 'the sweep sees the dispute rows');
  const judged = new Set((ledger.spans || []).map((r) => r.id));
  assert.ok(judged.has(B));
});

test('Decree 340 moves the restored Colombian divisions and their matching open-ended tile lines to 1 May 1910', () => {
  const d = tier('data/hist-admin1.js');
  const ids = [2898353, 2898414, 2898587, 2898593, 2901207, 2901226, 2901444, 2901480];
  for (const id of ids) {
    assert.deepEqual(d.feats.find(row => row[10] === id).slice(2, 5), [1910, 5, 1]);
    assert.equal(d.dates[id].start.raw, '1910');
  }

  const before = HS.decYear(1910, 4, 30);
  const after = HS.decYear(1910, 5, 1);
  const draws = (properties, at) => featureFilter(HS.ohmFilter(3, 4, at, d.lines), 'layers[imta-vt-line].filter')
    .filter({ zoom: 8 }, { type: 2, properties });
  // Way 201985377 is shared by Valle del Cauca and Cauca in the measured tiles.
  const shared = { type: 'administrative', admin_level: 4, osm_id: 201985377, group_id: 0,
    start_date: '1910-01-01', start_decdate: 1910 };
  for (const [at, visible] of [[before, false], [after, true]]) {
    assert.equal(draws(shared, at), visible);
    assert.equal(HS.inForce(shared, 3, 4, at, d.lines), visible);
  }
  const separateSpan = { ...shared, end_date: '1966-12-31', end_decdate: 1966.99 };
  assert.equal(draws(separateSpan, before), true);
  assert.equal(HS.inForce(separateSpan, 3, 4, before, d.lines), true);
  assert.equal(draws({ ...shared, osm_id: 201939601 }, before), true,
    'the line with Norte de Santander has independent chronology');
});
