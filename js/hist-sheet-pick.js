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

/* The dated records may describe the right land under an earlier title. An editorial title applies
   only to a source row whose identity and entire published interval match the reviewed evidence.
   The original source row stays available for geometry, dates, and the provenance index. */
const TITLE_REVIEWS = [
  {
    record: 'clio',
    original: 'County of Brabant',
    originalWiki: 'Landgraviate of Brabant',
    from: 12600101,
    to: 14310101,
    nameEn: 'Duchy of Brabant',
    nameJp: 'ブラバント公国',
    qid: 'Q159856',
    wiki: 'Duchy of Brabant',
    evidence: [
      { url: 'https://agatha.arch.be/data/ead/BE-A0510_000439_003451/annexes/BE-A0510_000439_003451_fre.ead.pdf#page=169', labelEn: 'Belgian State Archives, 1374 charters', labelJp: 'ベルギー国立公文書館 1374年の文書' },
      { url: 'https://pure.uva.nl/ws/files/70237586/9789048551804.pdf#page=147', labelEn: 'Oostindiër and Stapel, Figure 5.1', labelJp: 'オースティンディア・スタペル 図5.1' },
    ],
  },
];
export function reviewedTitle(record, name, wiki, start, end) {
  return TITLE_REVIEWS.find((review) => review.record === record && review.original === name &&
    review.originalWiki === wiki && start >= review.from && start < end && end <= review.to) || null;
}

const rowDate = (row, offset) => row[offset] * 10000 + row[offset + 1] * 100 + row[offset + 2];
export function reviewedClioTitle(row) {
  return reviewedTitle('clio', row[0].en, row[9]?.w, rowDate(row, 2), rowDate(row, 5));
}

export function nearestSheet(y, years, csMin) {
  let prev = null, next = null;
  for (const yy of years) { if (yy <= y) { if (prev === null || yy > prev) prev = yy; } else if (next === null || yy < next) next = yy; }
  if (prev === null) return next != null ? next : years[0];
  if (next === null) return prev;
  if ((next - y) >= (y - prev)) return prev;
  return (y < csMin || (next - prev) <= MAXGAP) ? next : prev;
}

/* ══ (hist-polity-gaps) A SHEET'S PIECES CARRY THE INSTANTS THEY ARE DRAWN IN ══════════════════════════════════════
   data/hist-eras-rest.js holds each sheet less the ground the records above it state — cut at EVERY instant of the
   years the sheet is drawn (`sheetReach` below), not once at its own year (scripts/build-hist-clio.mjs `restSheets`
   says what that cost). A polygon whose ground changed inside the reach is several pieces; each carries `on`
   ([start, end) as YYYYMMDD, end exclusive) — a named one in its facts, an unnamed one in the sheet's `blankWhen` —
   and the sheet lists those dates in `cuts`. A piece without `on` is drawn over the whole reach. Every reader of the
   sheets reads `on` through `pieceIn` and keys an instant by `sheetEpoch`. */
/** is a piece with dates `w` (its `on`) drawn at `t` (YYYYMMDD)? */
export function pieceIn(w, t) { return !w || (t >= w[0] && t < w[1]); }
/** which of a sheet's instants `t` falls in — the count of its cuts at or before `t` (0 for a sheet drawn whole) */
export function sheetEpoch(sheet, t) { let n = 0; for (const c of (sheet && sheet.cuts) || []) if (c <= t) n++; return n; }
/** the sheet drawn in year `y` — `sheets` are objects with `y` — or null */
export function pickSheet(y, sheets, csMin) { if (!sheets || !sheets.length) return null; const ny = nearestSheet(y, sheets.map((s) => s.y), csMin); return sheets.find((s) => s.y === ny) || null; }
/** the years [lo, hi] in which the sheet of year `sy` is drawn, inside [floor, ceil] — found by asking `nearestSheet`,
 *  which is monotone between a sheet's neighbours. [x, x-1] when it is never drawn there. */
export function sheetReach(sy, sheets, csMin, floor, ceil) {
  const ys = sheets.map((s) => s.y).sort((a, b) => a - b), i = ys.indexOf(sy); if (i < 0) return [sy, sy - 1];
  const shows = (Y) => nearestSheet(Y, ys, csMin) === sy;
  const lo0 = i > 0 ? Math.max(floor, ys[i - 1]) : floor, hi0 = i < ys.length - 1 ? Math.min(ceil, ys[i + 1]) : ceil;
  const at = Math.min(Math.max(sy, lo0), hi0);
  if (lo0 > hi0 || !shows(at)) return [at, at - 1];
  let a = lo0, b = at; while (a < b) { const m = Math.floor((a + b) / 2); if (shows(m)) b = m; else a = m + 1; }
  let c = at, d = hi0; while (c < d) { const m = Math.ceil((c + d) / 2); if (shows(m)) c = m; else d = m - 1; }
  return [a, c];
}

/* Dated reviews used by both the residual sheet builder and the whole-sheet fallback. */
export const sheetReviews = [
  {
    "id": "ezo-culture-1500",
    "reference": "1530",
    "name": "Ainu",
    "from": "Japan",
    "anchor": [141.35, 43.06],
    "start": 15000101,
    "end": 15160101,
    "history": "The 1500 and 1530 sheets reuse the same Hokkaido outline. The Ainu cultural area extended across Ezo, with local Wajin fortified settlements on the southern coast. The territory agreed around 1550 cannot be projected back to 1500. From 1516 the renderer uses the 1530 sheet, which already names the figure Ainu.",
    "sources": [
      {
        "publisher": "Richard L. Edmonds, Japanese Journal of Human Geography 33(3), 1981",
        "url": "https://doi.org/10.4200/jjhg1948.33.193",
        "section": "Figures 6 and 7, pre-treaty fortified settlements and the later extent of Wajinchi"
      },
      {
        "publisher": "Hokkaido Digital Museum",
        "url": "https://hokkaido-digital-museum.jp/hokkaido/kaitaku/k-01/",
        "section": "Medieval Ainu and the Wajin fortified settlements of southern Hokkaido"
      }
    ]
  }
]
