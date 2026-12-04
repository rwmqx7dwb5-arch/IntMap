/* ============================================================================
 *  IntMap · reviewed administrative spans   (hist-dispute-spans)
 * ----------------------------------------------------------------------------
 *  OpenHistoricalMap holds some disputed ground as a first-level unit of its own: «Bolshoy Ussuriysky
 *  Island dispute» (r2889972, admin_level 4), «Tacna-Arica», «Chaco», «Maine Disputed Territory»… The
 *  row is a statement that the ground WAS DISPUTED from its start to its end, and the map draws it as
 *  such: a label naming a dispute, a click, a counted unit, and the dashed first-level line of its
 *  member ways in the vector tiles. When upstream dates the dispute from an instrument that did not
 *  dispute anything, every year in between is drawn as a dispute that history does not record.
 *  Reported 2026-12-03: at 1924 the Amur–Ussuri confluence carried «Bolshoy Ussuriysky Island
 *  dispute» and its dashed line; upstream starts it at the Treaty of Aigun (1858-05-28), while the
 *  island was Chinese-held until the Soviet occupation of 1929.
 *
 *  ══ WHAT IS JUDGED, AND WHERE IT LIVES ═════════════════════════════════════════════════════════════
 *  The machine cannot tell when a dispute began (.agents/rules/historical-verification.md §2-2), so
 *  each correction is a reviewed entry of data/hist-admin-edges.json `spans`:
 *    { id, name, level, edge: 'start'|'end', raw, at, history, sources, ways, tiles }
 *  — the relation, the edge moved, upstream's own string (`raw`, kept beside the correction in the row's
 *  `dates`), the reviewed day, the `history` sentence that names its year, the cited `sources`, and the
 *  member `ways` the tiles draw the relation with at `level`, with upstream's `raw` on them (`tiles` says
 *  what was measured there). Both readers are corrected (§2b): the shipped row by `applySpans`, the
 *  tile line by the tier's `lines` (scripts/histadmin/calendar.mjs `tierLines` → js/hist-scale.js
 *  `revisedClause`, which revises a feature only where its way AND its string match).
 *  ⚠ A way listed here must carry the relation's own dates in the tiles and no other relation's at the
 *  same level with the same string — the revision is keyed by way and string, not by relation.
 *  An unchanged boundary handed from one unit to the next can instead have lineContinuity:
 *    { with: <other relation id>, ways: [<observed outer way ids>] }
 *  Both corrections must record the same ways, level, shape and handover day. The tiles evidence
 *  describes the lines observed in force across that day and the absence of either relation's raw
 *  edge tag there. The tile reader receives no replacement for those lines.
 * ==========================================================================*/
export const LEDGER = 'data/hist-admin-edges.json';

const DAY = /^-?\d{1,6}-\d{2}-\d{2}$/;
const dayOf = (at) => { const m = /^(-?\d+)-(\d+)-(\d+)$/.exec(at); return [+m[1], +m[2], +m[3]]; };
const mark = (r) => ({ at: r.at, by: LEDGER + ' spans', source: (r.sources[0] || {}).cite });

/** the tile lines a tier must carry for the reviewed spans of the levels it draws */
export function spanLines(levels, ledger) {
  return (ledger.spans || []).filter((r) => levels.includes(r.level) && r.lineContinuity === undefined)
    .map((r) => ({ id: r.id, edge: r.edge, raw: r.raw, at: r.at, ways: r.ways }));
}

/**
 * Move each reviewed edge of the shipped rows, keeping upstream's words beside it.
 * @param bundles [{file, data}] — mutated in place
 * @returns {string[]} the files whose rows changed
 */
export function applySpans(bundles, ledger) {
  const touched = new Set();
  for (const r of ledger.spans || []) {
    const [y, m, d] = dayOf(r.at), k = r.edge === 'start' ? 2 : 5;
    for (const b of bundles) {
      const D = b.data, dates = D.dates || (D.dates = {});
      for (const f of D.feats) {
        if (f[10] !== r.id) continue;
        if (f[k] !== y || f[k + 1] !== m || f[k + 2] !== d) { f[k] = y; f[k + 1] = m; f[k + 2] = d; touched.add(b.file); }
        const e = dates[f[10]] || (dates[f[10]] = {}), c = mark(r);
        if (!(e[r.edge] && e[r.edge].raw)) { e[r.edge] = { ...(e[r.edge] || {}), raw: r.raw }; touched.add(b.file); }
        if (JSON.stringify(e[r.edge].corrected) !== JSON.stringify(c)) { e[r.edge] = { ...e[r.edge], corrected: c }; touched.add(b.file); }
      }
    }
  }
  return [...touched];
}

const observedWayIds = (ways) => Array.isArray(ways) && ways.length > 0
  && ways.every((id) => Number.isInteger(id) && id > 0) && new Set(ways).size === ways.length;

function continuousPair(r, spans) {
  const evidence = r.lineContinuity;
  if (r.ways !== undefined || evidence?.with === r.id || !Number.isInteger(evidence?.with)
    || !observedWayIds(evidence.ways)) return undefined;
  const opposite = r.edge === 'start' ? 'end' : 'start';
  const partner = spans.find((p) => p.id === evidence.with && p.edge === opposite
    && p.level === r.level && p.at === r.at && p.lineContinuity?.with === r.id && p.ways === undefined);
  const partnerWays = partner?.lineContinuity.ways;
  if (observedWayIds(partnerWays) && partnerWays.length === evidence.ways.length
    && evidence.ways.every((id) => partnerWays.includes(id))) return partner;
}

/**
 * The gate, offline: every entry reviewed and sourced, applied to the shipped row.
 * @param bundles [{file, b}] — the shipped tiers as data
 * @param historyNames (text, year) → whether a sentence names that year (scripts/hist-fidelity.mjs)
 */
export function spanProblems(bundles, ledger, historyNames) {
  const out = [];
  const spans = ledger.spans || [];
  for (const r of spans) {
    const tag = 'r' + r.id + ' «' + r.name + '» ' + r.edge + ' at ' + r.at;
    if (!(Number.isInteger(r.id) && r.name && (r.edge === 'start' || r.edge === 'end') && DAY.test(String(r.at)) && r.raw)) { out.push(['span-malformed', tag + ': needs id, name, edge (start|end), at (a day) and upstream\'s raw string']); continue; }
    if (!(r.history && historyNames(r.history, dayOf(r.at)[0]))) out.push(['span-unreviewed', tag + ': the `history` sentence does not name the year']);
    if (!(Array.isArray(r.sources) && r.sources.length && r.sources.every((s) => s && s.cite))) out.push(['span-unsourced', tag + ': cite the sources that date it']);
    const observed = typeof r.tiles === 'string' && r.tiles.length > 30;
    const pair = r.lineContinuity === undefined ? undefined : continuousPair(r, spans);
    if (r.lineContinuity !== undefined) {
      if (!observed || !pair) out.push(['span-continuity', tag + ': record the observed tile lines and pair with the opposite edge at the same day and level on the same ways']);
    } else if (!(observed && Array.isArray(r.ways) && r.ways.length && r.ways.every(Number.isInteger))) {
      out.push(['span-tiles', tag + ': name the member ways the tiles draw it with and say what was measured there (historical-verification.md §2b)']);
    }
    const [y, m, d] = dayOf(r.at), k = r.edge === 'start' ? 2 : 5;
    let seen = false;
    for (const { file, b } of bundles) for (const f of b.feats) {
      if (f[10] !== r.id) continue;
      seen = true;
      if (pair && !(Array.isArray(f[8]) && f[8].length && b.feats.some((other) => other[10] === pair.id
        && JSON.stringify(other[8]) === JSON.stringify(f[8])))) {
        out.push(['span-continuity-shape', tag + ': the paired row r' + pair.id + ' must ship the same geometry in ' + file]);
      }
      if (f[1] !== r.level) out.push(['span-level', tag + ': the row in ' + file + ' is level ' + f[1] + ', the entry says ' + r.level]);
      if (f[k] !== y || f[k + 1] !== m || f[k + 2] !== d) out.push(['span-not-applied', tag + ': «' + f[0] + '» in ' + file + ' still has its ' + r.edge + ' at ' + [f[k], f[k + 1], f[k + 2]].join('-') + ' — node scripts/build-hist-admin1.mjs --withdrawn']);
      const e = ((b.dates || {})[r.id] || {})[r.edge] || {};
      if (!(e.corrected && e.corrected.at === r.at && e.raw)) out.push(['span-unmarked', tag + ': the row in ' + file + ' does not carry the correction beside upstream\'s own date']);
    }
    if (!seen) out.push(['span-row-missing', tag + ': no tier ships the row it corrects — the record changed; re-judge or remove it']);
  }
  return out;
}
