/* ============================================================================
 *  IntMap · THIS PLACE THROUGH TIME — who held one point, and when   (place-through-time)
 * ----------------------------------------------------------------------------
 *  Press anywhere on the map and the place card lists, oldest first, every polity the historical records say held
 *  that ground — from the deepest era sheet to the last day CShapes covers — each with its span, the record that says
 *  so (and that record's own ID for the row), and a button that moves the clock to it. Below, the first-level units
 *  (令制国・府県・州…) of the same point, from the same subdivision record the era layer draws. Atlas reaches the same
 *  record through `research.placeHistory` (js/atlas-cap-research.js).
 *
 *  ══ NOTHING IS DECIDED HERE THAT THE MAP DECIDES ELSEWHERE ═══════════════════════════════════════════════════════
 *    · which rows hold the point — js/hist-bundles.js `contains`, on the thread that holds every row: a box prefilter
 *      that cannot drop a row (the build proves it) and the exact even-odd test on the rings;
 *    · which record is drawn in which years, the name each row is drawn with, the names withheld and why, the label in
 *      the reader's language — js/time-borders.js `placeRecords` (and js/time-admin1.js for the subdivisions), the
 *      module that draws them, so this timeline is the map's own statement over the point, read across time;
 *    · what an edge IS — the pieces arrive classified (`stated`, `reach`, `rename`, `sheet`, `review`, and for the
 *      subdivisions `derived`, `unstated`, `undocumented`, `open`). This file adds exactly ONE judgement, and it is about
 *      the records, not about history: an end that falls on the day a MORE PRECISE record begins at this point is that
 *      record taking over (`handover`) — the records were cut against each other on those days
 *      (scripts/build-hist-clio.mjs) — unless the polity's own span in its record (Cliopatria's `ids`) ends there too.
 *  ⚠ A DATE NO RECORD STATES IS NEVER WRITTEN AS IF ONE DID (.agents/rules/historical-verification.md §2-3): an edge
 *    that is the edge of a record, a sheet's display years, or a derived bound is said as such, and a span no record
 *    covers is listed as a gap, not closed over.
 *  ⚠ A RECORD THAT COULD NOT BE READ IS NAMED, never answered as «nothing was here» (one-pass-or-a-reason §5).
 *  Strings IntMap writes here are en + jp (CONSTITUTION.md §7). No emoji; marks are js/icons.js line icons.
 * ==========================================================================*/
import { IntMapTime } from './chronos.js';
import { IntMapLang } from './lang-registry.js';
import { IntMapGeoEngine } from './geo-engine.js';   /* (exploration-flows) the camera, through the contract — `historyGo` */
import './safe-html.js';
import { boundaryWords } from './border-provenance.js';

const HS = () => window.IntMapHistScale;

/* ── YYYYMMDD arithmetic (proleptic, never Date.UTC — js/hist-scale.js `utcAt`) ── */
const ymd = (y, m, d) => y * 10000 + m * 100 + d;
const kParts = (k) => { const y = Math.floor(k / 10000), r = k - y * 10000, m = Math.floor(r / 100); return [y, m, r - m * 100]; };
const kShift = (k, days) => { const p = kParts(k), t = new Date(0); t.setUTCFullYear(p[0], p[1] - 1, p[2]); t.setUTCDate(t.getUTCDate() + days); return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); };

/* the identity a piece is grouped by: its Wikidata item when the record binds one, else the name it is drawn with in
   its record's own English — so the same polity carried by two records (Cliopatria to 1689, OpenHistoricalMap after)
   is one entry, and two polities that share nothing are two */
function keyOf(p) {
  if (p.unnamed) return 'unnamed';
  if (p.withheld) return 'w:' + p.withheld.name;
  if (p.id && p.id.qid) return 'q:' + p.id.qid;
  return 'n:' + (p.name || '');
}

/**
 * compose(raw) — the national pieces of js/time-borders.js `placeRecords` → the timeline.
 *   → { entries:[{ key, name, i18n, labels:[{k,label}], from:{k,edge,tier,sheet?}, to:{k,edge,tier,by?,sheet?}, tiers, ids, realm,
 *                  of, life, withheld, unnamed, notes, sheets, jump }], gaps:[{from,to}], records, missing }
 * Pure: no map, no clock, no DOM — js/place-history checks and scripts/place-history.mjs evaluate it directly.
 */
export function compose(raw) {
  const order = (raw && raw.order) || [];
  const rank = (t) => { const i = order.indexOf(t); return i < 0 ? order.length : i; };
  const pieces = ((raw && raw.pieces) || []).slice().sort((a, b) => a.s - b.s || a.e - b.e);
  const entries = [];
  const open = new Map();   /* key → the entry whose last end may still touch the next piece */
  for (const p of pieces) {
    const k = keyOf(p);
    let E = open.get(k);
    /* the same name carried on across a record boundary by a record that binds no Wikidata item (CShapes binds none:
       its «Ottoman Empire» of 1886 continues OpenHistoricalMap's of 1885 on the same day) is the same entry */
    if ((!E || E.to.k < p.s) && p.name && !p.unnamed && !p.withheld) {
      const X = entries.find((x) => x.to.k === p.s && x.name === p.name && !x.unnamed && !x.withheld && (!(p.id && p.id.qid) || !x.ids.some((i) => i.id && i.id.qid)));
      if (X) { E = X; open.set(k, E); }
    }
    if (!E || E.to.k < p.s) {
      E = { key: k, name: p.name || '', i18n: p.i18n || null, labels: [], from: { k: p.s, edge: p.sEdge, tier: p.tier }, to: { k: p.e, edge: p.eEdge, tier: p.tier },
        tiers: [], ids: [], realm: !!p.realm, of: p.of || null, life: p.life || null, withheld: p.withheld || null, unnamed: !!p.unnamed, notes: [], sheets: [] };
      entries.push(E); open.set(k, E);
    }
    if (p.sheet != null) { if (E.sheets.indexOf(p.sheet) < 0) E.sheets.push(p.sheet); }
    if (p.e > E.to.k) E.to = { k: p.e, edge: p.eEdge, tier: p.tier };
    if (p.ownership) {
      E.ownership ||= [];
      if (!E.ownership.includes(p.ownership)) E.ownership.push(p.ownership);
    }
    if (E.tiers.indexOf(p.tier) < 0) E.tiers.push(p.tier);
    const idk = JSON.stringify([p.tier, p.id || {}]);
    if (!E.ids.some((x) => JSON.stringify([x.tier, x.id]) === idk)) E.ids.push({ tier: p.tier, file: p.file, id: p.id || {} });
    const last = E.labels[E.labels.length - 1], lb = p.label || p.name || '';
    if (lb && (!last || last.label !== lb)) E.labels.push({ k: p.s, label: lb });
    if (!E.life && p.life) E.life = p.life;
    for (const n of p.notes || []) if (E.notes.indexOf(n) < 0) E.notes.push(n);
  }
  /* ⚠ THE ONE JUDGEMENT (see the header): an edge on the day a more precise record begins (or ends) here is a handover */
  const starts = new Map(), ends = new Map();
  for (const p of pieces) {
    if (!starts.has(p.s)) starts.set(p.s, []); starts.get(p.s).push(p);
    if (!ends.has(p.e)) ends.set(p.e, []); ends.get(p.e).push(p);
  }
  for (const E of entries) {
    if (E.to.edge === 'stated') {
      const by = (starts.get(E.to.k) || []).filter((q) => rank(q.tier) < rank(E.to.tier)).sort((a, b) => rank(a.tier) - rank(b.tier))[0];
      /* Cliopatria states the polity's own last year; when that is the year before this day, the end is the polity's */
      const ownEnd = E.life && E.to.tier === 'clio' && (E.life[1] + 1) === kParts(E.to.k)[0];
      if (by && !ownEnd) E.to = Object.assign({}, E.to, { edge: 'handover', by: by.tier });
    }
    if (E.from.edge === 'stated') {
      const by = (ends.get(E.from.k) || []).filter((q) => rank(q.tier) < rank(E.from.tier)).sort((a, b) => rank(a.tier) - rank(b.tier))[0];
      const ownStart = E.life && E.from.tier === 'clio' && E.life[0] === kParts(E.from.k)[0];
      if (by && !ownStart) E.from = Object.assign({}, E.from, { edge: 'handover', by: by.tier });
    }
    if (E.from.edge === 'sheet' && E.sheets.length) E.from.sheet = E.sheets[0];
    if (E.to.edge === 'sheet' && E.sheets.length) E.to.sheet = E.sheets[E.sheets.length - 1];
    E.jump = jumpOf(E);
  }
  entries.sort((a, b) => a.from.k - b.from.k || a.to.k - b.to.k);
  /* the spans no piece covers, between the first statement and the last — listed, never closed over */
  const gaps = [];
  let reach = null;
  for (const p of pieces) {
    if (reach != null && p.s > reach) gaps.push({ from: reach, to: p.s });
    reach = reach == null ? p.e : Math.max(reach, p.e);
  }
  /* (coast-snap-gaps) …and after the last: when the records go on past the last piece here (`top`, the first instant none of
     them reaches) the years from that piece to today are a span no record covers too, and are listed as one — reported:
     Sirkeci's timeline stopped at «Ottoman Empire – 1885» and said nothing of 1886 to today. `now` is today, given by
     the caller (this function has no clock).
     (coast-snap-detail) …and a point the records cover to their own end lists the years from that end to today as well,
     marked `beyond` (no record of the composition speaks for ANY ground then) — reported: Sirkeci's «Turkey» row stopped at
     CShapes' last day (2019) and the timeline said nothing of 2020 to today, which read as if the record were complete.
     The row is not continued into those years under today's map: the present-day outlines state no date a polity held
     the ground from, and a span no record covers is listed, never closed over (see the header). */
  const top = raw && raw.top, now = raw && raw.now;
  if (reach != null && top != null && reach < top) gaps.push({ from: reach, to: now != null && now > reach ? now : top, toNow: now != null && now > reach });
  else if (reach != null && top != null && now != null && now > reach && reach >= top) gaps.push({ from: reach, to: now, toNow: true, beyond: true });
  return { entries, gaps, records: (raw && raw.records) || [], missing: (raw && raw.missing) || [], order };
}

/* the instant a row's button moves the clock to: a sheet's own year (the map then draws that sheet), else the first
   day the entry holds the point (the record's own day). Clamped to nothing — the clock refuses what it cannot reach. */
function jumpOf(E) {
  if (E.sheets.length && E.from.edge === 'sheet') return { k: ymd(E.sheets[0], 6, 15), sheet: E.sheets[0] };
  return { k: E.from.k };
}

/** The subdivision rows of js/time-admin1.js `placeRecords` → entries, oldest first. */
function composeAdmin(rows) {
  const list = (rows || []).slice().sort((a, b) => a.s - b.s || a.e - b.e);
  const out = [];
  for (const r of list) {
    const tier = r.tier || 'a1';
    const k = (r.id && r.id.relation != null) ? 'r:' + r.id.relation : (r.id && r.id.qid) ? 'q:' + r.id.qid : 'n:' + r.file + ':' + r.name;
    const prev = out.find((x) => x.key === k && x.tier === tier && x.to.k >= r.s);
    const ln = (r.dates && r.dates.line && r.dates.line.certainty === 'approximate') ? [{ from: r.s, to: r.e, note: r.dates.line.note }] : [];
    if (prev) { if (r.e > prev.to.k) prev.to = { k: r.e, edge: r.eEdge, dates: r.dates && r.dates.end }; prev.approx.push(...ln); continue; }
    out.push({ approx: ln, key: k, tier, name: r.name, label: r.label || r.name, names: r.names, level: r.level, file: r.file, record: r.record, id: r.id,
      from: { k: r.s, edge: r.sEdge, dates: r.dates && r.dates.start }, to: { k: r.e, edge: r.eEdge, dates: r.dates && r.dates.end }, jump: { k: r.s } });
  }
  /* the spans no row covers between the first and the last — listed, never closed over */
  const reaches = new Map(), gapsByTier = {};
  for (const r of list) {
    const tier = r.tier || 'a1', reach = reaches.get(tier);
    if (reach != null && r.s > reach) (gapsByTier[tier] ||= []).push({from: reach, to: r.s});
    reaches.set(tier, reach == null ? r.e : Math.max(reach, r.e));
  }
  out.gaps = gapsByTier.a1 || [];
  out.gapsByTier = gapsByTier;
  return out;
}

/**
 * placeHistory({lng,lat}) → { at, nation:{status, …compose()}, admin:{status, entries, reason?} } — the ONE gatherer, for the
 * card, for Atlas and for the screen reader. A section that could not be read is `unavailable` with its reason.
 */
export async function placeHistory(pt, when) {
  const lng = +pt.lng, lat = +pt.lat;
  if (!isFinite(lng) || !isFinite(lat)) throw new Error('placeHistory: no point');
  const TB = window.IntMapTimeBorders, TA = window.IntMapTimeAdmin1;
  const [nat, adm] = await Promise.all([
    (TB && typeof TB.placeRecords === 'function') ? TB.placeRecords(lng, lat, when).then((v) => ({ v }), (e) => ({ e })) : Promise.resolve({ e: { reason: 'history-borders-not-loaded' } }),
    (TA && typeof TA.placeRecords === 'function') ? TA.placeRecords(lng, lat).then((v) => ({ v }), (e) => ({ e })) : Promise.resolve({ e: { reason: 'history-subdivisions-not-loaded' } }),
  ]);
  const out = { at: { lng, lat } };   /* no clock of its own: the card's record carries `asOf` */
  const authorities = [...(nat.v?.governingAuthorities || [])];
  for (const row of adm.v || []) {
    for (const authority of row.dates?.authorities || []) {
      authorities.push({ ...authority, since: row.s, until: row.e });
    }
  }
  if (authorities.length) out.governingAuthorities = authorities;
  if (nat.e) out.nation = { status: 'unavailable', reason: String(nat.e.reason || 'failed'), entries: [], gaps: [], records: [], missing: [] };
  else { const c = compose(Object.assign({}, nat.v, { now: today() })); out.nation = Object.assign({ status: (c.entries.length ? 'ok' : (c.records.length ? 'none' : 'unavailable')), reason: c.records.length ? null : 'no-record-readable' }, c); }
  if (adm.e) out.admin = { status: 'unavailable', reason: String(adm.e.reason || 'failed'), entries: [] };
  else {
    const a = composeAdmin(adm.v);
    out.admin = {status: a.length ? 'ok' : 'none', entries: a, gaps: a.gaps,
      gapsByTier: a.gapsByTier, missingTiers: adm.v.missingTiers || []};
  }
  if (TB && typeof TB.boundaryEvidenceAt === 'function') {
    // A missing geometry source must not hide the dated records that did load.
    const evidenceAt = async (instant, options) => {
      try { return await TB.boundaryEvidenceAt(instant, out.at, options); }
      catch (_) { return null; }
    };
    const start = nat.v && nat.v.top;
    if (start != null && start <= today() && TB.modernAt(kParts(start)[0])) {
      const modern = await evidenceAt(kParts(start)[0], { baseOnly: true });
      if (modern) {
        out.presentMap = { from: isoOf(start), ...modern };
        const gaps = out.nation.gaps;
        const tail = gaps[gaps.length - 1];
        if (tail && tail.toNow && tail.from < start && tail.to > start)
          gaps.splice(gaps.length - 1, 1, { from: tail.from, to: start }, { from: start, to: tail.to, toNow: true, beyond: true });
      }
    }
    if (when != null) out.boundaryEvidence = nat.v && 'boundaryEvidence' in nat.v ? nat.v.boundaryEvidence : await evidenceAt(when);
  }
  return out;
}

/* today, as YYYYMMDD — where the last «no record» span of a timeline runs to (the card's own instant, not the map clock's) */
function today() { const d = new Date(); return ymd(d.getFullYear(), d.getMonth() + 1, d.getDate()); }

/** the entry (national) in force at year Y (astronomical), or null — what Atlas answers «who held this in 1600» with */
export function entriesAt(rec, y) {
  const t0 = ymd(+y, 1, 1), t1 = ymd(+y + 1, 1, 1);
  const pick = (list) => (list || []).filter((E) => E.from.k < t1 && E.to.k > t0);
  return { nation: pick(rec && rec.nation && rec.nation.entries), admin: pick(rec && rec.admin && rec.admin.entries) };
}

/* ══ (mobile-product) WHERE THE MAP CHANGES OVER THE POINT ══════════════════════════════════════════════════════════
   The thumb on the phone's clock (js/time-thumb.js) stops at these instants while it moves the clock, and Atlas's
   `time.stepHere` steps between them. They are read off the timeline above and nothing is added to it: an instant is
   one where an entry begins, ends (the first day it no longer holds — what follows may be a gap), is drawn under a
   later name, or where a first-level unit begins or ends. Each change carries the entries and their edges as composed,
   so a `reach` or a `handover` is still said as the edge of a record, never as the end of a polity
   (.agents/rules/historical-verification.md §2-3). An end the records place after today (a unit «still in force»
   is written 9999-01-01) is not a change anyone can step to, and is left out. */
/** the instant a Date stands for, as YYYYMMDD (its UTC day — the day the clock's readers draw) */
export function kOf(d) { const t = d instanceof Date ? d : new Date(d); return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()); }
/** the label an entry is drawn with at instant k (its renames are dated) */
function labelAt(E, k) { let lb = E.labels.length ? E.labels[0].label : E.name; for (const x of E.labels) if (x.k <= k) lb = x.label; return lb; }
/**
 * changesOf(rec[, until]) → [{ k, begins:[E], ends:[E], renames:[{E,label}], admin:[{E, side}] }], oldest first — the
 * instants at which what the map states over the point changes. `until` (YYYYMMDD, default today) bounds the ends.
 */
export function changesOf(rec, until) {
  const top = until != null ? until : today();
  const by = new Map();
  const at = (k) => { let c = by.get(k); if (!c) { c = { k, begins: [], ends: [], renames: [], admin: [] }; by.set(k, c); } return c; };
  const N = rec && rec.nation, A = rec && rec.admin;
  for (const E of (N && N.status === 'ok' && N.entries) || []) {
    if (E.from.k <= top) at(E.from.k).begins.push(E);
    if (E.to.k <= top) at(E.to.k).ends.push(E);
    for (const x of E.labels.slice(1)) if (x.k > E.from.k && x.k <= top) at(x.k).renames.push({ E, label: x.label });
  }
  for (const E of (A && A.status === 'ok' && A.entries) || []) {
    if (E.from.k <= top) at(E.from.k).admin.push({ E, side: 'from' });
    if (E.to.k <= top) at(E.to.k).admin.push({ E, side: 'to' });
  }
  return [...by.values()].sort((a, b) => a.k - b.k);
}
/** the change after (dir > 0) or before (dir < 0) instant k — strictly, so a clock standing on a change steps past it; or null */
export function stepFrom(changes, k, dir) {
  const list = changes || [];
  if (dir < 0) { for (let i = list.length - 1; i >= 0; i--) if (list[i].k < k) return list[i]; return null; }
  for (const c of list) if (c.k > k) return c;
  return null;
}
/**
 * nowAt(rec, k, lang) → what the map states over the point at instant k, in words:
 *   { status, polities:[{ text, quiet, sheet, realm }], units:[text], gap } — `status` is the nation record's own
 *   (`unavailable` / `none` / `ok`); `gap` is true when the records speak for this ground at other times but not at k.
 */
export function nowAt(rec, k, lang) {
  const N = rec && rec.nation, A = rec && rec.admin, W = words(lang, N && N.records), L = W.L;
  const out = { status: (N && N.status) || 'unavailable', polities: [], units: [], gap: false };
  if (!N || N.status !== 'ok') return out;
  const held = N.entries.filter((E) => E.from.k <= k && k < E.to.k);
  /* the finer record first: a period sheet drawn under a polity is the coarser statement about the same ground */
  held.sort((a, b) => (a.from.edge === 'sheet') - (b.from.edge === 'sheet') || (a.realm - b.realm));
  for (const E of held) {
    const text = E.unnamed ? L('A shape the record draws without a name', '記録が名前を与えずに描いている形')
      : E.withheld ? L('Name withheld: «' + E.withheld.name + '»', '名前を描いていない: 「' + E.withheld.name + '」') : labelAt(E, k);
    out.polities.push({ text, quiet: !!(E.unnamed || E.withheld), sheet: E.from.edge === 'sheet', realm: !!E.realm, E });
  }
  out.gap = !held.length;
  /* (wave4-history) the entries themselves ride along, so a reader that names the record of each (js/family-history.js)
     reads the same «held at k» as this — never a second rule */
  out.unitEntries = [];
  if (A && A.status === 'ok') for (const E of A.entries) if (E.from.k <= k && k < E.to.k) { out.units.push(E.label || E.name); out.unitEntries.push(E); }
  return out;
}
/** an instant in the words the timeline uses for it: the day where the record states a day, the year where it states a year */
export function instantText(k, tier, lang) { return stated(k, tier, words(lang, null)); }
/** a change's own line: what began there, with the edge said as the timeline says it (a record's reach is a record's) */
export function changeText(c, lang, records) {
  const W = words(lang, records), L = W.L, parts = [];
  const nm = (E) => (E.unnamed ? L('an unnamed shape', '名前の無い形') : E.withheld ? '«' + E.withheld.name + '»' : labelAt(E, c.k));
  /* who says so: an edge the record states is followed by the record's name (a reach, a handover and a sheet already name theirs) */
  const by = (x) => (x.edge === 'stated' || x.edge === 'review' ? L(' (' + W.recordName(x.tier) + ')', '（' + W.recordName(x.tier) + '）') : '');
  for (const E of c.begins) { const at = edgeText('from', E.from, W); parts.push(L('from ' + at + ': ' + nm(E) + by(E.from), at + ' から: ' + nm(E) + by(E.from))); }
  for (const r of c.renames) parts.push(L('drawn as «' + r.label + '»', '「' + r.label + '」と描く'));
  if (!c.begins.length) for (const E of c.ends) { const at = edgeText('to', E.to, W); parts.push(L('until ' + at + ': ' + nm(E) + by(E.to), at + ' まで: ' + nm(E) + by(E.to))); }
  /* a unit that ends on the day a unit of the same name begins is one unit carried on in another row of the record — said
     once, as that (Kyoto-fu 1876-08-21: two rows of the reconstruction meet; the prefecture did not end) */
  const lbl = (E) => E.label || E.name;
  const goesOn = (x) => x.side === 'to' && c.admin.some((y) => y.side === 'from' && lbl(y.E) === lbl(x.E));
  for (const a of c.admin) {
    if (goesOn(a)) continue;
    const at = adminEdgeText(a.side, a.side === 'from' ? a.E.from : a.E.to, W), u = lbl(a.E);
    if (a.side === 'from' && c.admin.some((x) => goesOn(x) && lbl(x.E) === u)) { parts.push(L(at + ': «' + u + '» goes on in another row of the record', at + ': 「' + u + '」は記録の別の行へ続く')); continue; }
    parts.push(a.side === 'from' ? L('from ' + at + ': ' + u, at + ' から: ' + u) : L('until ' + at + ': ' + u, at + ' まで: ' + u));
  }
  return parts.join(' · ');
}
/** move the clock to instant k (noon UTC of that day, as a row's button does) → true when the clock accepted it */
export function goToInstant(k, source) {
  const p = kParts(k);
  try { IntMapTime.set(HS().utcAt(p[0], p[1] - 1, p[2], 12), { source: source || 'place-history' }); return true; } catch (_) { return false; }
}

/* ══ WHAT ATLAS RECEIVES — the same record, JSON-safe and dated as text (astronomical years; `to` is the first day no
   longer in force) so the model quotes the record's days, never a day it computed ══════════════════════════════════ */
const pad2 = (n) => String(n).padStart(2, '0');
const isoOf = (k) => { const p = kParts(k); return (p[0] < 0 ? '-' + String(-p[0]).padStart(6, '0') : String(p[0]).padStart(4, '0')) + '-' + pad2(p[1]) + '-' + pad2(p[2]); };
/** (mobile-product) an instant as the astronomical ISO day Atlas receives (the same text as every `date` below) */
export const isoOfK = (k) => isoOf(k);
const edgeOf = (x) => Object.assign({ date: isoOf(x.k), edge: x.edge }, x.by ? { handedTo: x.by } : {}, x.sheet != null ? { sheet: x.sheet } : {});
export function entryBrief(E) {
  return Object.assign({ name: (E.unnamed || E.withheld) ? null : (E.name || null), names: E.labels.map((x) => ({ from: isoOf(x.k), label: x.label })),
    from: edgeOf(E.from), to: edgeOf(E.to), records: E.ids },
  E.ownership?.length ? { ownership: E.ownership } : {},
  E.realm ? { realm: true } : {}, E.of ? { partOf: E.of } : {}, E.life ? { cliopatriaLifespan: E.life } : {},
  E.withheld ? { withheld: { name: E.withheld.name, why: E.withheld.lines } } : {}, E.unnamed ? { unnamed: true } : {}, E.notes && E.notes.length ? { notes: E.notes } : {});
}
export function adminBrief(E) {
  const side = (x) => Object.assign({ date: isoOf(x.k), edge: x.edge }, x.dates && x.dates.raw ? { recordWrites: x.dates.raw } : {}, x.dates && x.dates.source ? { source: x.dates.source } : {}, x.dates && x.dates.derived ? { derived: x.dates.derived === true ? (x.dates.basis || true) : x.dates.derived } : {});
  /* (hist-coverage-approx-line) the record says the unit is stated but its outline is approximate — Atlas must not state the line as surveyed */
  const lineOf = (E.approx && E.approx.length) ? { approximateOutline: E.approx.map((x) => ({ from: isoOf(x.from), to: isoOf(x.to), note: x.note })) } : {};
  return { ...lineOf, ...(E.record && E.record.survey ? { geometrySource: E.record.survey, transferSource: E.record.transfer } : {}), name: E.name, label: E.label, level: E.level, record: E.file, id: E.id, kind: E.record && E.record.survey ? 'official administrative boundaries' : E.record && E.record.reconstructed ? 'reconstructed by IntMap' : E.record && E.record.derived ? 'derived by IntMap' : E.record && E.record.gap ? 'surveyed atlas' : 'OpenHistoricalMap', from: side(E.from), to: side(E.to) };
}
export function forAtlas(rec) {
  const N = rec.nation || {}, A = rec.admin || {};
  return { at: rec.at, ...(rec.presentMap ? { presentMap: rec.presentMap } : {}), ...(rec.boundaryEvidence ? { boundaryEvidence: rec.boundaryEvidence } : {}), datesAre: 'astronomical YYYY-MM-DD; "to" is the first day no longer in force',
    ...(rec.governingAuthorities?.length&&{governingAuthorities:rec.governingAuthorities}),
    nation: { status: N.status, reason: N.reason || null, entries: (N.entries || []).map(entryBrief), gaps: (N.gaps || []).map((g) => Object.assign({ from: isoOf(g.from), to: isoOf(g.to) }, g.toNow ? { toToday: true } : {}, g.beyond ? { afterTheRecords: true, scope: 'dated historical records', ...(rec.presentMap ? { mapSource: rec.presentMap.source } : {}) } : {})), records: N.records || [], missing: N.missing || [] },
    admin: { status: A.status, reason: A.reason || null, entries: (A.entries || []).map(adminBrief), gaps: (A.gaps || []).map((g) => ({ from: isoOf(g.from), to: isoOf(g.to) })) } };
}

/* ══ WORDS ═════════════════════════════════════════════════════════════════════════════════════════════════════ */
/* a record is named in its own words: the head of the `src` it states («CShapes 2.0 (Schvitz et al. …) · CC BY-NC-SA 4.0»
   → «CShapes 2.0», «aourednik/historical-basemaps (github.com/…) · GPL-3.0 · …» → «historical-basemaps») */
const shortSrc = (src) => String(src || '').split(' · ')[0].replace(/\s*\(.*$/, '').replace(/^.*\//, '').trim();
function words(lang, records) {
  const L = IntMapLang.pick(() => lang);
  const tag = (() => { try { return IntMapLang.htmlTag(lang) || 'en'; } catch (_) { return 'en'; } })();
  const yearT = (y) => { try { return HS().yearText(y, tag, lang === 'jp' ? '年' : null); } catch (_) { return String(y); } };
  const dayT = (k) => { const p = kParts(k); try { return HS().dateText(p[0], p[1], p[2], tag); } catch (_) { return p.join('-'); } };
  const recordName = (tier, rec) => {
    const r = tier ? (records || []).find((x) => x.tier === tier) : null;
    if (rec && rec.survey) return L('Administrative boundary survey', '行政区域資料');
    if (r && r.src) return shortSrc(r.src);
    if (tier) return tier;
    if (rec && rec.reconstructed) return L('IntMap reconstruction', 'IntMap 自作復元');
    if (rec && rec.derived) return L('IntMap (derived)', 'IntMap（導出）');
    return L('surveyed atlas', '調査地図');
  };
  return { L, yearT, dayT, recordName };
}
/* a day the record states, at the precision it is stated: Cliopatria and the sheets state years; a day-exact record's
   1 January is shown as its year (the records write a bare year as its first day) */
function stated(k, tier, W) {
  const p = kParts(k);
  if (tier === 'clio' || tier === 'sheet' || (p[1] === 1 && p[2] === 1)) return W.yearT(p[0]);
  return W.dayT(k);
}
/* the LAST day (or year) an exclusive end still covers */
function lastOf(k, tier, W) {
  const p = kParts(k);
  if (tier === 'clio' || tier === 'sheet' || (p[1] === 1 && p[2] === 1)) return W.yearT(p[0] - 1);
  return W.dayT(kShift(k, -1));
}
function edgeText(side, x, W) {
  const L = W.L, recName = (t) => W.recordName(t);
  const at = side === 'from' ? stated(x.k, x.tier, W) : lastOf(x.k, x.tier, W);
  switch (x.edge) {
    case 'stated': return at;
    case 'rename': return at;
    case 'review': return at + L(' (reviewed span)', '（査読済みの年代）');
    case 'reach': {
      const rn = recName(x.tier);
      return side === 'from' ? L(at + ' (where ' + rn + ' begins)', at + '（' + rn + ' の記録の始まり）') : L(at + ' (where ' + rn + ' ends)', at + '（' + rn + ' の記録の終わり）');
    }
    case 'handover': {
      const rn = recName(x.by);
      return side === 'from' ? L(at + ' (before this, ' + rn + ')', at + '（それ以前は ' + rn + ' の記録）') : L(at + ' (after this, ' + rn + ')', at + '（以降は ' + rn + ' の記録）');
    }
    /* (coast-snap-gaps) the strip between the record's coast and the real coastline is judged again where the rows around it change */
    case 'snap': return side === 'from' ? L(at + ' (from here the land up to the real coastline is drawn with it)', at + '（ここから本物の海岸線までの陸地もこの政体として描く）') : L(at + ' (until here the land up to the real coastline is drawn with it)', at + '（ここまで本物の海岸線までの陸地もこの政体として描く）');
    case 'sheet': return x.sheet != null ? L(recName('sheet') + ' map of ' + W.yearT(x.sheet), recName('sheet') + ' の ' + W.yearT(x.sheet) + ' の図') : at;
    default: return at;
  }
}
function adminEdgeText(side, x, W) {
  const L = W.L, p = kParts(x.k);
  const at = side === 'from' ? (p[1] === 1 && p[2] === 1 ? W.yearT(p[0]) : W.dayT(x.k)) : (p[1] === 1 && p[2] === 1 ? W.yearT(p[0] - 1) : W.dayT(kShift(x.k, -1)));
  const raw = x.dates && x.dates.raw;
  switch (x.edge) {
    case 'handover': return L(at + ' (the survey record takes over here)', at + '（ここから行政区域資料を使用）');
    case 'open': return L('still in force in the record', '記録上は現在も');
    case 'stated': return (x.dates && x.dates.corrected && x.dates.corrected.at) ? L(at + ' (reviewed date; the source writes ' + raw + ')', at + '（査読済みの日付。出典の記載は ' + raw + '）') : at;
    case 'derived': return L(at + ' (derived, not stated)', at + '（導出。記録は述べていない）');
    case 'unstated': return L('no date stated (drawn from ' + at + ')', '日付の記載なし（' + at + ' から描画）');
    default: return L(at + ' (this row carries no source date)', at + '（この行に出典の日付はない）');
  }
}
/* ══ THE MARKUP — every piece built in IntMapSafe.markup templates (js/safe-html.js), so each value is escaped for where
   it lands and a link's start is a checked URL; nothing here vouches for a string ═══════════════════════════════ */
const html = (s, ...v) => globalThis.IntMapSafe.markup(s, ...v);
const sourceLink = (url, label) => html` · <a href="${globalThis.IntMapSafe.url(url)}" target="_blank" rel="noopener">${label}</a>`;   /* js/safe-html.js, imported above, publishes it on globalThis */
/* items with « · » between them, as one piece of markup */
const joined = (items, sep) => items.map((x, i) => (i ? html`${sep}${x}` : html`${x}`));
/* the record IDs of an entry, as text and (where the record has a public page for the ID) a link */
function idsMarkup(ids, W) {
  const L = W.L, out = [];
  for (const x of ids || []) {
    const id = x.id || {}, rn = W.recordName(x.tier);
    if (id.gw != null) out.push(html`${rn} gwcode ${id.gw}`);
    else if (id.sheet != null) {
      /* the sheets of one entry are one record: «historical-basemaps: 10000 BC, 8000 BC, …» */
      const prev = out.length && out[out.length - 1].sheet ? out[out.length - 1] : null;
      if (prev) prev.years.push(W.yearT(id.sheet)); else out.push({ sheet: true, rn, years: [W.yearT(id.sheet)] });
    }
    else if (id.qid) out.push(html`${rn} · <a href="${'https://www.wikidata.org/wiki/' + encodeURIComponent(id.qid)}" target="_blank" rel="noopener">${id.qid}</a>`);
    else if (id.wiki) out.push(html`${rn} · ${L('article ', '記事 ') + id.wiki}`);
    else out.push(html`${rn}`);
  }
  return joined(out.map((x) => (x.sheet ? html`${x.rn}: ${x.years.join(', ')}` : x)), ' · ');
}

/** the record as markup — the card's section and Atlas's bubble (`opts.inert`: no buttons, nothing listens there).
    A row is the name and the span (a button on the card — it sets the clock) and, beside it, the record and its IDs
    (links where the record has a public page for the ID — never inside the button). */
export function historyMarkup(rec, lang, opts) {
  opts = opts || {};
  const W = words(lang, rec && rec.nation && rec.nation.records), L = W.L;
  const row = (hn, head, tail, cls, dim) => html`<div class="${'ph-row ' + (cls || '')}"><span class="${dim ? 'ph-dot ph-dim' : 'ph-dot'}"></span><span class="ph-main">${opts.inert || !hn ? html`<span class="ph-head">${head}</span>` : html`<button type="button" class="ph-go" data-hn="${hn}">${head}</button>`}${tail}</span></div>`;
  const gapRow = (g, what) => row(null, html`<span class="ph-n">${what}</span><span class="ph-when">${stated(g.from, 'ohm', W) + ' – ' + (g.toNow ? L('today', '今日') : lastOf(g.to, 'ohm', W))}</span>`, '', 'ph-gap', true);
  const N = rec && rec.nation;
  if (!N) return html`<div class="hn-why" data-pending>${L('Reading the historical records…', '歴史の記録を読み込み中…')}</div>`;
  const parts = [];
  if (N.status === 'unavailable') parts.push(html`<div class="hn-why">${L('The historical border records could not be read (' + N.reason + ').', '歴史国境の記録を読み込めませんでした（' + N.reason + '）。')}</div>`);
  else if (N.status === 'none') parts.push(html`<div class="hn-why">${L('No historical record draws a polity over this point.', 'この地点に政体を描く歴史の記録はありません。')}</div>`);
  else {
    const noPolity = L('No record draws a polity here', 'この期間、ここに政体を描く記録はない');
    /* (coast-snap-detail) the years after the records' own end: no record speaks for any ground, which is not «no polity here» */
    const noRecord = L('No historical record covers these years (the records end here)', 'この期間を述べる歴史の記録はない（記録はここまで）');
    const rows = N.entries.map((E, i) => ({ k: E.from.k, m: entryMarkup(E, i, W, row, opts.inert) })).concat((N.gaps || []).map((g) => ({ k: g.from, m: gapRow(g, g.beyond ? (rec.presentMap ? boundaryWords(rec.presentMap, lang) : noRecord) : noPolity) })));
    rows.sort((x, y) => x.k - y.k);
    parts.push(html`<div class="ph-list">${rows.map((r) => r.m)}</div>`);
  }
  if (rec.presentMap && !(N.gaps || []).some(g => g.beyond)) parts.push(html`<div class="ph-src">${L('Map source applies from ', '適用開始 ')+rec.presentMap.from} · ${boundaryWords(rec.presentMap, lang)}</div>`);
  const ownership = rec.boundaryEvidence && rec.boundaryEvidence.kind !== 'modern' ? rec.boundaryEvidence :
    (rec.boundaryEvidence ? null : N.entries.at(-1)?.ownership?.at(-1));
  if (ownership) parts.push(html`<div class="ph-src">${boundaryWords(ownership, lang)}${ownership.survey ? sourceLink(ownership.survey, L('Survey', '調査資料')) : ''}${ownership.modernSource ? sourceLink(ownership.modernSource.url, ownership.modernSource.source) : ''}</div>`);
  const governing = rec.governingAuthorities || (rec.boundaryEvidence?.governingAuthority ? [rec.boundaryEvidence.governingAuthority] : []);
  for(const a of governing){
    const state=a.state[lang]||a.state.en, area=a.areaName[lang]||a.areaName.en;
    const role=a.role==='sovereignty'?L('Sovereignty', '主権') : L('Administration', '統治');
    parts.push(html`<div class="ph-src">${role} · ${state} · ${area} · ${isoOf(a.since)}${a.until == null ? '' : ' – ' + isoOf(a.until)}${sourceLink(a.url,a.source)}</div>`);
  }
  if (N.missing && N.missing.length) parts.push(html`<div class="hn-why">${L('Not read: ', '読めなかった記録: ') + N.missing.map((m) => m.file + ' (' + m.reason + ')').join(', ')}</div>`);
  const A = rec.admin;
  if (A && A.status === 'ok') {
    const noUnit = L('No record draws a division at this level here', 'この期間、ここにこの階層の区分を描く記録はない');
    const titles = {
      a1: L('First-level divisions here', 'この地点の第1級区分'),
      a2: L('Second-level divisions here', 'この地点の第2級区分'),
      a3: L('Third-level divisions here', 'この地点の第3級区分'),
    };
    const rows = A.entries.map((E, i) => ({ tier: E.tier || 'a1', k: E.from.k, m: row('pha:' + i, html`<span class="ph-n">${E.label || E.name}</span><span class="ph-when">${adminEdgeText('from', E.from, W) + ' – ' + adminEdgeText('to', E.to, W)}</span>`,
      html`<span class="ph-src">${W.recordName(E.record && E.record.gap ? null : 'ohm', E.record)}${E.record && E.record.survey ? sourceLink(E.record.survey, L('Boundary data', '境界データ')) : ''}${E.record && E.record.transfer ? sourceLink(E.record.transfer, L('Transfer record', '編入の記録')) : ''}${E.id && E.id.relation != null ? html` · <a href="${'https://www.openhistoricalmap.org/relation/' + encodeURIComponent(E.id.relation)}" target="_blank" rel="noopener">${L('relation ', 'リレーション ') + E.id.relation}</a>` : ''}${E.id && E.id.row != null ? ' · ' + E.file + ' #' + E.id.row : ''}${E.id && E.id.qid ? html` · <a href="${'https://www.wikidata.org/wiki/' + encodeURIComponent(E.id.qid)}" target="_blank" rel="noopener">${E.id.qid}</a>` : ''}</span>`, '', false) }))
      .concat(Object.entries(A.gapsByTier || {a1: A.gaps || []}).flatMap(([tier, gaps]) =>
        gaps.map(g => ({tier, k: g.from, m: gapRow(g, noUnit)}))));
    rows.sort((x, y) => x.k - y.k);
    for (const [tier, title] of Object.entries(titles)) {
      const entries = rows.filter(r => r.tier === tier);
      if (entries.length) parts.push(html`<div class="ph-sub">${title}</div><div class="ph-list">${entries.map(r => r.m)}</div>`);
    }
  } else if (A && A.status === 'unavailable') parts.push(html`<div class="hn-why">${L('The subdivision record could not be read (' + A.reason + ').', '地方区分の記録を読み込めませんでした（' + A.reason + '）。')}</div>`);
  if (A?.missingTiers?.length) {
    const missing = A.missingTiers.map(tier => tier.slice(1)).join(', ');
    parts.push(html`<div class="hn-why">${L('Subdivision levels that could not be read: ' + missing, '読み込めなかった行政区分の階層は ' + missing + ' です。')}</div>`);
  }
  /* who said it — each record in its own words */
  const srcs = (N.records || []).map((r) => r.src).filter(Boolean);
  if (srcs.length) parts.push(html`<div class="acp-src">${L('Records: ', '記録: ') + srcs.join(' · ')}</div>`);
  return html`${parts}`;
}
/** the same as an HTML string (Atlas's bubble is a string; a sink calls String() itself) */
export function historyHtml(rec, lang, opts) { return String(historyMarkup(rec, lang, opts)); }
/* how many of an entry's later names the card lists before counting the rest (Atlas receives all of them) */
const RENAMES_SHOWN = 3;
function entryMarkup(E, i, W, row, inert) {
  const L = W.L;
  const name = E.unnamed ? L('A shape the record draws without a name', '記録が名前を与えずに描いている形')
    : E.withheld ? L('Name withheld: «' + E.withheld.name + '»', '名前を描いていない: 「' + E.withheld.name + '」')
    : (E.labels.length ? E.labels[0].label : E.name);
  const later = E.labels.slice(1), renames = later.slice(0, RENAMES_SHOWN).map((x) => L('from ' + stated(x.k, E.from.tier, W) + ': ' + x.label, stated(x.k, E.from.tier, W) + ' から「' + x.label + '」'));
  if (later.length > RENAMES_SHOWN) renames.push(L('and ' + (later.length - RENAMES_SHOWN) + ' more names in the record', 'ほか記録上の名前 ' + (later.length - RENAMES_SHOWN) + ' 件'));
  /* an entry the sheets alone answer is dated by its sheets, and by the years the clock shows them — not as two «edges» */
  const shown = W.yearT(kParts(E.from.k)[0]) + '–' + W.yearT(kParts(E.to.k)[0] - 1);
  /* (an entry only the sheets answer already names them in its span; its ID line would repeat it) */
  const sheetOnly = E.from.edge === 'sheet' && E.to.edge === 'sheet' && E.sheets.length > 0 && E.ids.every((x) => x.id && x.id.sheet != null);
  const when = (E.from.edge === 'sheet' && E.to.edge === 'sheet' && E.sheets.length)
    ? (E.sheets.length === 1 ? L(W.recordName('sheet') + ' map of ' + W.yearT(E.sheets[0]) + ' (the clock shows it ' + shown + ')', W.recordName('sheet') + ' の ' + W.yearT(E.sheets[0]) + ' の図（時計 ' + shown + ' で表示）')
      : L(W.recordName('sheet') + ' maps of ' + W.yearT(E.sheets[0]) + '–' + W.yearT(E.sheets[E.sheets.length - 1]) + ' (the clock shows them ' + shown + ')', W.recordName('sheet') + ' の ' + W.yearT(E.sheets[0]) + '〜' + W.yearT(E.sheets[E.sheets.length - 1]) + ' の図（時計 ' + shown + ' で表示）'))
    : edgeText('from', E.from, W) + ' – ' + edgeText('to', E.to, W);
  const extra = [];
  if (E.realm) extra.push(L('the realm, drawn over its members', '構成国の上に描く上位の政体'));
  if (E.of) extra.push(L('part of ' + E.of, E.of + ' の一部'));
  if (E.life && E.tiers.indexOf('clio') >= 0) extra.push(L('Cliopatria dates the polity ' + W.yearT(E.life[0]) + '–' + W.yearT(E.life[1]), 'Cliopatria による政体の年代 ' + W.yearT(E.life[0]) + '–' + W.yearT(E.life[1])));
  const notes = (E.withheld ? E.withheld.lines : []).concat(E.notes || []);
  const quiet = E.unnamed || !!E.withheld;
  /* (hist-product) a named polity opens its rise and fall (js/polity-arc.js) — not inside the row's button, which sets the clock */
  const arc = quiet || inert ? '' : html`<span class="ph-src"><button type="button" class="ph-arc" data-hn="${'pharc:' + i}">${L('Rise and fall of ' + name, name + ' の盛衰')}</button></span>`;
  return row('ph:' + i, html`<span class="ph-n">${name}</span><span class="ph-when">${when}</span>`,
    html`${arc}${renames.length ? html`<span class="ph-src">${renames.join(' · ')}</span>` : ''}${extra.length ? html`<span class="ph-src">${extra.join(' · ')}</span>` : ''}${notes.length ? html`<span class="ph-src">${notes.join(' ')}</span>` : ''}${sheetOnly ? '' : html`<span class="ph-src">${idsMarkup(E.ids, W)}</span>`}`,
    quiet ? 'ph-quiet' : '', quiet);
}

/** (wave4-history) an entry of the timeline in the timeline's own words — its name (at instant k when given: renames are
    dated), its two edges as the card says them (a record's reach or a handover is said as such), and the records that
    draw it. js/family-history.js says a life's polities with these, so the two pages cannot word an edge differently. */
export function entryWords(E, lang, records, k) {
  const W = words(lang, records), L = W.L;
  const name = E.unnamed ? L('A shape the record draws without a name', '記録が名前を与えずに描いている形')
    : E.withheld ? L('Name withheld: «' + E.withheld.name + '»', '名前を描いていない: 「' + E.withheld.name + '」')
    : (k != null ? labelAt(E, k) : (E.labels.length ? E.labels[0].label : E.name));
  return { name, from: edgeText('from', E.from, W), to: edgeText('to', E.to, W), quiet: !!(E.unnamed || E.withheld), records: E.tiers.map((t) => W.recordName(t)) };
}
/** (wave4-history) a first-level unit in the same words the card's lower list uses */
export function unitWords(E, lang, records) {
  const W = words(lang, records);
  return { name: E.label || E.name, from: adminEdgeText('from', E.from, W), to: adminEdgeText('to', E.to, W), record: W.recordName(E.record && E.record.gap ? null : 'ohm', E.record) };
}

/** the same record as plain sentences — js/map-reader.js speaks the place card; Atlas reads the JSON */
export function historySpeech(rec, lang) {
  const N = rec && rec.nation, W = words(lang, N && N.records), L = W.L;
  if (!N || N.status !== 'ok') return '';
  return N.entries.filter((E) => !E.unnamed && !E.withheld).map((E) => (E.labels.length ? E.labels[0].label : E.name) + ', ' + edgeText('from', E.from, W) + L(' to ', ' から ') + edgeText('to', E.to, W) + L('.', '。')).join(' ');
}

/* ══ THE CLOCK — a row's button ═════════════════════════════════════════════════════════════════════════════════ */
/** move the clock to an entry (`{jump}`); → true when the clock accepted it */
function jumpTo(E) {
  if (!E || !E.jump) return false;
  const p = kParts(E.jump.k);
  try {
    if (E.jump.sheet != null) { IntMapTime.setYear(E.jump.sheet, { source: 'place-history' }); return true; }
    const t = HS().utcAt(p[0], p[1] - 1, p[2], 12);
    IntMapTime.set(t, { source: 'place-history' });
    return true;
  } catch (_) { return false; }
}

/** the entry a `ph:i` / `pha:i` key names (the nation's row, or the subdivision's) */
function entryOfKey(rec, k) {
  const j = +k.slice(k.indexOf(':') + 1);
  return k.indexOf('pha:') === 0 ? (rec.admin && rec.admin.entries[j]) : (rec.nation && rec.nation.entries[j]);
}

/** a press inside `historyMarkup` (its `data-hn`): `ph:i` / `pha:i` set the clock to that row, `pharc:i` opens that polity's
    rise and fall (js/polity-arc.js). ONE handler for every surface that shows the timeline — the place card and a news
    event's «This place's past» (js/event-past.js). → 'clock' | 'arc' | null (not a key of this timeline, or nothing done) */
function historyAction(rec, key, lang) {
  const k = String(key || '');
  if (!rec || rec.status === 'unavailable') return null;
  if (k.indexOf('pharc:') === 0) {
    const E = rec.nation ? rec.nation.entries[+k.slice(6)] : null;
    if (!E) return null;
    const qid = (E.ids || []).map((x) => x.id && x.id.qid).filter(Boolean);
    const y = Math.floor(E.from.k / 10000);
    import('./polity-arc.js').then((m) => m.openArc({ name: E.name, qid, year: y, lang: () => (typeof lang === 'function' ? lang() : (lang || 'en')) })).catch(() => { /* the sheet could not be loaded */ });
    return 'arc';
  }
  if (k.indexOf('ph:') === 0 || k.indexOf('pha:') === 0) {
    const E = entryOfKey(rec, k);
    return E && jumpTo(E) ? 'clock' : null;
  }
  return null;
}

/** (exploration-flows) the instant a row puts the clock at (`jumpTo`), in the spelling js/compare.js `thenNow` takes for
    `then`: the sheet's year (a number), or the row's own day at noon UTC as an ISO instant. → null for a row with no jump */
export function thenOfEntry(E) {
  if (!E || !E.jump) return null;
  if (E.jump.sheet != null) return +E.jump.sheet;
  return isoOf(E.jump.k) + 'T12:00:00Z';
}

/* the zoom the map is brought to for a timeline row: the place card's own (it flew to 7 for a row since place-through-time),
   kept when the reader is already closer, by at most two levels */
const ROW_ZOOM = 7;
/** (exploration-flows) the camera a place is looked at through time with — { center:[lng,lat], zoom } — the one rule for a
    timeline row's press (`historyGo`) and the place card's «Compare two times here» (js/compare.js `thenNow` framing).
    `zoom` is null when no renderer can say how close the reader already is. */
export function rowCamera(at, tier) {
  let z = null;
  const floor = Math.max(ROW_ZOOM, window.IntMapTimeAdmin1?.minZoomForTier?.(tier) ?? 0);
  try { const E = IntMapGeoEngine; if (E && E.hasRenderer()) z = Math.max(floor, Math.min(E.camera.getZoom(), floor + 2)); } catch (_) { z = null; }
  return { center: [+at.lng, +at.lat], zoom: (typeof z === 'number' && isFinite(z)) ? z : null };
}
function bringTo(at, tier) {
  try {
    const E = IntMapGeoEngine; if (!E || !E.hasRenderer()) return;
    const c = rowCamera(at, tier);
    E.camera.flyTo(Object.assign({ center: c.center, duration: 1000 }, c.zoom != null ? { zoom: c.zoom } : {}));
  } catch (_) { /* no renderer: the clock still moved */ }
}

/** (exploration-flows) A ROW'S PRESS, WITH THE MAP BROUGHT TO THE PLACE. `historyAction` moves the clock; when it did, the
    camera goes to `at` ({lng,lat} — the point the timeline was read at), so on every surface that shows the timeline (the
    place card, a news event's «This place's past») the map moves to the place when the clock moves. ONE helper; both call it.
    → { action: 'clock' | 'arc' | null, then } — `then` is `thenOfEntry` of the row the clock went to (null otherwise). */
export function historyGo(rec, key, lang, at) {
  const action = historyAction(rec, key, lang);
  let then = null;
  if (action === 'clock') {
    const entry = entryOfKey(rec, String(key));
    then = thenOfEntry(entry);
    if (at && isFinite(+at.lng) && isFinite(+at.lat)) bringTo(at, entry?.tier);
  }
  return { action, then };
}

/* the timeline's rules — injected with the place card's (js/place-dossier.js `placeCardStyle`) */
const PLACE_HISTORY_CSS = [
  '.ph-list{position:relative;margin:2px 0 4px;}',
  '.ph-list::before{content:"";position:absolute;left:5px;top:10px;bottom:10px;width:2px;border-radius:1px;background:rgba(128,128,128,0.22);}',
  '.ph-row{position:relative;display:flex;gap:10px;align-items:flex-start;padding:5px 0;color:var(--text-main);font-size:12.5px;}',
  '.ph-go,.ph-head{display:flex;flex-direction:column;gap:1px;width:100%;text-align:left;background:none;border:none;border-radius:8px;padding:2px 6px;margin:-2px -6px;color:inherit;font:inherit;}',
  '.ph-go{cursor:pointer;} .ph-go:hover{background:var(--input-bg);} .ph-go:active{transform:scale(0.99);}',
  '.ph-row.ph-gap,.ph-row.ph-quiet{color:var(--text-muted);}',
  '.ph-dot{flex:0 0 auto;width:12px;height:12px;margin-top:3px;border-radius:50%;background:var(--primary-fill);box-shadow:0 0 0 3px var(--panel-bg,rgba(255,255,255,0.9));position:relative;}',
  '.ph-dot.ph-dim,.ph-gap .ph-dot{background:rgba(128,128,128,0.45);}',
  '.ph-main{display:flex;flex-direction:column;min-width:0;gap:1px;}',
  '.ph-n{font-weight:650;overflow-wrap:anywhere;}',
  '.ph-when{font-size:11.5px;color:var(--text-main);font-variant-numeric:tabular-nums;}',
  '.ph-src{font-size:10.5px;color:var(--text-muted);overflow-wrap:anywhere;}',
  '.ph-src a{color:var(--primary-color);text-decoration:none;}',
  '.ph-arc{background:none;border:none;padding:2px 0;margin:0;color:var(--primary-color);font:inherit;font-size:11px;font-weight:600;cursor:pointer;text-align:left;}',
  '@media (pointer:coarse){.ph-arc{min-height:44px;}}',
  '.ph-sub{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--text-muted);margin:10px 0 3px;}',
].join('\n');
/** the timeline's rules in the document, once — every surface that draws `historyMarkup` calls this */
export function ensureHistoryCss() {
  try { if (!document.getElementById('im-place-history-css')) { const st = document.createElement('style'); st.id = 'im-place-history-css'; st.textContent = PLACE_HISTORY_CSS; document.head.appendChild(st); } } catch (_) { /* no document (a harness) */ }
}
