/* ============================================================================
 *  IntMap · a dispute drawn only while it was one   (hist-dispute-spans)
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
 *    { id, name, level, edge: 'start'|'end', raw, tileRaw?, at, history, sources, ways, tiles }
 *  — the relation, the edge moved, upstream's own string (`raw`, kept beside the correction in the row's
 *  `dates`), the reviewed day, the `history` sentence that names its year, the cited `sources`, and the
 *  member `ways` and the date in the tile (`tileRaw` when the tiles expand the relation's `raw`; `tiles` says
 *  what was measured there). Both readers are corrected (§2b): the shipped row by `applySpans`, the
 *  tile line by the tier's `lines` (scripts/histadmin/calendar.mjs `tierLines` → js/hist-scale.js
 *  `revisedClause`, which revises a feature only where its way AND its string match).
 *  ⚠ A way listed here must carry the relation's own dates in the tiles and no other relation's at the
 *  same level with the same string — the revision is keyed by way and string, not by relation.
 * ==========================================================================*/
export const LEDGER = 'data/hist-admin-edges.json';

const DAY = /^-?\d{1,6}-\d{2}-\d{2}$/;
const dayOf = (at) => { const m = /^(-?\d+)-(\d+)-(\d+)$/.exec(at); return [+m[1], +m[2], +m[3]]; };
const mark = (r) => ({ at: r.at, by: LEDGER + ' spans', source: (r.sources[0] || {}).cite });

/** the tile lines a tier must carry for the reviewed spans of the levels it draws */
export function spanLines(levels, ledger) {
  return (ledger.spans || []).flatMap((r) => (
    r.tileBindings ?? [{ raw: r.tileRaw ?? r.raw, level: r.tileLevel, opposite: r.tileOpposite, ways: r.ways }]
  ).filter((binding) => levels.includes(binding.level ?? r.level))
    .map(({ raw, level, opposite, from, ways }) => ({
      id: r.id, edge: r.edge, raw, at: r.at, ways,
      ...(level == null ? {} : { level, opposite }), ...(from == null ? {} : { from }),
    })));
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

/**
 * The gate, offline: every entry reviewed and sourced, applied to the shipped row.
 * @param bundles [{file, b}] — the shipped tiers as data
 * @param historyNames (text, year) → whether a sentence names that year (scripts/hist-fidelity.mjs)
 */
export function spanProblems(bundles, ledger, historyNames) {
  const out = [];
  for (const r of ledger.spans || []) {
    const tag = 'r' + r.id + ' «' + r.name + '» ' + r.edge + ' at ' + r.at;
    if (!(Number.isInteger(r.id) && r.name && (r.edge === 'start' || r.edge === 'end') && DAY.test(String(r.at)) && r.raw)) { out.push(['span-malformed', tag + ': needs id, name, edge (start|end), at (a day) and upstream\'s raw string']); continue; }
    if (r.tileRaw !== undefined) {
      const year = /^-?\d{1,6}$/.test(r.raw);
      const bound = r.tileRaw === r.raw + '-01-01' || (r.edge === 'end' && r.tileRaw === r.raw + '-12-31');
      if (!year || !bound) out.push(['span-tile-calendar', tag + ': tileRaw must match a year boundary on the observed edge']);
    }
    if (!(r.history && historyNames(r.history, dayOf(r.at)[0]))) out.push(['span-unreviewed', tag + ': the `history` sentence does not name the year']);
    if (!(Array.isArray(r.sources) && r.sources.length && r.sources.every((s) => s && s.cite))) out.push(['span-unsourced', tag + ': cite the sources that date it']);
    if (!(Array.isArray(r.ways) && r.ways.length && r.ways.every(Number.isInteger) && typeof r.tiles === 'string' && r.tiles.length > 30)) out.push(['span-tiles', tag + ': name the member ways the tiles draw it with and say what was measured there (historical-verification.md §2b)']);
    if ((r.tileLevel != null || r.tileRaw != null) &&
        (!Number.isInteger(r.tileLevel) || !(r.tileOpposite === null || DAY.test(r.tileOpposite))))
      out.push(['span-tile-identity', tag + ': a separate tile identity needs its observed level and opposite date']);
    if (r.tileBindings !== undefined && (!Array.isArray(r.tileBindings) || !r.tileBindings.length ||
        r.tileLevel !== undefined || r.tileRaw !== undefined || r.tileOpposite !== undefined ||
        r.tileBindings.some((b) => !b || !DAY.test(b.raw) ||
          !Number.isInteger(b.level) || !(b.opposite === null || DAY.test(b.opposite)) ||
          (b.from != null && (!DAY.test(b.from) || b.from >= r.at)) ||
          !Array.isArray(b.ways) || !b.ways.length || b.ways.some(way => !r.ways?.includes(way))))) {
      out.push(['span-tile-bindings', tag + ': each tile binding needs a level, observed dates and member ways']);
    }
    const [y, m, d] = dayOf(r.at), k = r.edge === 'start' ? 2 : 5;
    let seen = false;
    for (const { file, b } of bundles) for (const f of b.feats) {
      if (f[10] !== r.id) continue;
      seen = true;
      if (f[1] !== r.level && f[1] !== r.tileLevel) out.push(['span-level', tag + ': the row in ' + file + ' is level ' + f[1] + ', the entry says ' + r.level]);
      if (f[k] !== y || f[k + 1] !== m || f[k + 2] !== d) out.push(['span-not-applied', tag + ': «' + f[0] + '» in ' + file + ' still has its ' + r.edge + ' at ' + [f[k], f[k + 1], f[k + 2]].join('-') + ' — node scripts/build-hist-admin1.mjs --withdrawn']);
      const e = ((b.dates || {})[r.id] || {})[r.edge] || {};
      if (!(e.corrected && e.corrected.at === r.at && e.raw)) out.push(['span-unmarked', tag + ': the row in ' + file + ' does not carry the correction beside upstream\'s own date']);
    }
    if (!seen) out.push(['span-row-missing', tag + ': no tier ships the row it corrects — the record changed; re-judge or remove it']);
  }
  return out;
}
