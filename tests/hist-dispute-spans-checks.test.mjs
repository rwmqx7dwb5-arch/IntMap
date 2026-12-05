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

test('Hispania Citerior and its three successor provinces use one approximate transition', () => {
  const ids = [2697836, 2697837, 2697840, 2697841];
  const measured = tier('data/hist-admin1.js');
  const rows = measured.feats.filter(row => ids.includes(row[10]));
  const reviewed = { spans: ledger.spans.filter(s => ids.includes(s.id)) };
  assert.equal(rows.length, 4);
  assert.equal(reviewed.spans.length, 3);
  const data = { feats: rows, dates: measured.dates };
  applySpans([{ file: 'data/hist-admin1.js', data }], reviewed);
  assert.deepEqual(spanProblems([{ file: 'data/hist-admin1.js', b: data }], reviewed, historyNames), []);
  const day = (year, month, date) => year * 10000 + month * 100 + date;
  const at = through => rows.filter(f => day(...f.slice(2, 5)) <= through && through < day(...f.slice(5, 8)))
    .map(f => f[10]).sort((a, b) => a - b);
  assert.deepEqual(at(2971231), [2697836]);
  assert.deepEqual(at(2980101), [2697837, 2697840, 2697841]);
  for (const span of reviewed.spans) {
    assert.equal(data.dates[span.id][span.edge].corrected.precision, 'circa-year');
  }
  const compiled = spanLines([4], reviewed);
  const old = compiled.find(line => line.id === 2697836);
  const newer = compiled.find(line => line.id === 2697841);
  const native = (way, from, until) => ({
    type: 'administrative', admin_level: 4, group_id: 0, osm_id: way,
    start_date: from, end_date: until, start_decdate: HS.decYear(+from.slice(0, 4), 1, 1),
    end_decdate: HS.decYear(+until.slice(0, 4), 12, 31),
  });
  const oldWay = native(old.ways[0], old.opposite, old.raw);
  const newWay = native(newer.ways[0], newer.raw, newer.opposite);
  const sameWayOtherDate = native(newer.ways[0], '0291-01-01', newer.opposite);
  const draws = (f, y, m, d) => HS.inForce(f, 3, 4, HS.decYear(y, m, d), compiled);
  assert.equal(draws(oldWay, 297, 12, 31), true);
  assert.equal(draws(oldWay, 298, 1, 1), false);
  assert.equal(draws(newWay, 297, 12, 31), false);
  assert.equal(draws(newWay, 298, 1, 1), true);
  assert.equal(draws(sameWayOtherDate, 297, 12, 31), true);
});
