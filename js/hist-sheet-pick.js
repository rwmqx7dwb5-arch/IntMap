/* ============================================================================
 *  hist-sheet-pick.js — WHICH SHEET THE PAGE DRAWS FOR A YEAR  (one owner)
 * ----------------------------------------------------------------------------
 *  The era record is a series of dated sheets. The sheet the reader sees for a year is the CLOSEST
 *  one (not the latest at or before it), and a forward jump is taken across a modest gap only.
 *  This is the page's rule (js/time-borders.js `nearest` calls it) AND the gate's
 *  (scripts/hist-fidelity.mjs `politiesAt` calls it): the gate used to pick «latest at or before»,
 *  so it measured sheet -599 where the page drew -499 (and -199 where the page drew -99) — a
 *  measure of a map nobody saw. Same decision in two places drifts; it now lives here.
 *
 *  Pure: no DOM, no clock, no data. `years` is the list of sheet years; `csMin` is where CShapes
 *  begins (below it the forward jump is always taken — see time-borders.js on MAXGAP).
 * ========================================================================== */
const MAXGAP = 20;
export function nearestSheet(y, years, csMin) {
  let prev = null, next = null;
  for (const yy of years) { if (yy <= y) { if (prev === null || yy > prev) prev = yy; } else if (next === null || yy < next) next = yy; }
  if (prev === null) return next != null ? next : years[0];
  if (next === null) return prev;
  if ((next - y) >= (y - prev)) return prev;
  return (y < csMin || (next - prev) <= MAXGAP) ? next : prev;
}

/* ══ (hist-polity-gaps) A SHEET IS DRAWN ONLY WITH THE RECORDS IT WAS CUT AGAINST ═════════════════════════════
   data/hist-eras-rest.js holds each sheet LESS the ground the records above it state at the sheet's year
   (scripts/build-hist-clio.mjs `restSheets`). Which records those are depends on the year: Cliopatria alone below
   OpenHistoricalMap's band, OpenHistoricalMap and Cliopatria inside it, CShapes (with OpenHistoricalMap-late to its
   top and Cliopatria) from 1886. A sheet shown on a year where a DIFFERENT set of records is drawn leaves holes where
   the records it was cut against are not drawn, and draws twice where records it was not cut against are.
   MEASURED 2026-12-02 (scripts/hist-fidelity.mjs politiesAt, 0.25° grid, cos-latitude): 1676–1688 took the 1700 sheet,
   cut against OpenHistoricalMap's 1700 relations, which the page draws only from 1689 — 51.7% of the world's land was
   inside a polity in 1688 and 73.3% in 1689 (New France, Portuguese America, the Spanish Americas left blank).
   So each sheet carries `in`: [first, last] year (null = open) in which the records it was cut against are the ones
   drawn, written by the builder from the records' own windows, and a year picks only among the sheets it may draw.
   A sheet without `in` (data/hist-eras.js, the fallback sheets, which are drawn whole) may be drawn in any year. */
const usable = (y, s) => !s.in || ((s.in[0] == null || y >= s.in[0]) && (s.in[1] == null || y <= s.in[1]));
/** the years of the sheets that may be drawn in year `y` — `sheets` are objects with `y` and (optionally) `in` */
export function usableYears(y, sheets) { const out = []; for (const s of sheets) if (usable(y, s)) out.push(s.y); return out; }
/** the sheet drawn in year `y`, or null — `nearestSheet` among the sheets `y` may draw */
export function pickSheet(y, sheets, csMin) { const ys = usableYears(y, sheets); return ys.length ? sheets.find((s) => s.y === nearestSheet(y, ys, csMin) && usable(y, s)) : null; }
/** the years [lo, hi] in which the sheet of year `sy` is drawn, inside [floor, ceil] — found by asking `pickSheet`,
 *  which is monotone inside one band (the candidates do not change there). [x, x-1] when it is never drawn. */
export function sheetReach(sy, sheets, csMin, floor, ceil) {
  const me = sheets.find((s) => s.y === sy); if (!me) return [sy, sy - 1];
  const lo0 = Math.max(floor, me.in && me.in[0] != null ? me.in[0] : floor), hi0 = Math.min(ceil, me.in && me.in[1] != null ? me.in[1] : ceil);
  const shows = (Y) => { const p = pickSheet(Y, sheets, csMin); return !!p && p.y === sy; };
  const at = Math.min(Math.max(sy, lo0), hi0);
  if (lo0 > hi0 || !shows(at)) return [at, at - 1];
  let a = lo0, b = at; while (a < b) { const m = Math.floor((a + b) / 2); if (shows(m)) b = m; else a = m + 1; }
  let c = at, d = hi0; while (c < d) { const m = Math.ceil((c + d) / 2); if (shows(m)) c = m; else d = m - 1; }
  return [a, c];
}
