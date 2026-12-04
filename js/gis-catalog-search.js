/* ============================================================================
 *  IntMap · SEARCH DATASETS BY WHAT THEY ARE — js/gis-catalog-search.js
 * ----------------------------------------------------------------------------
 *  discover() (js/gis-remote.js) answers «which collections STATE they cover this place and period and contain
 *  these words». A planner also needs the other questions a data portal answers: «at 10 m or finer», «with a
 *  licence stated», «under 20% cloud», «from the catalogue that answered», across every catalogue at once — and
 *  with the dataset this app already HOLDS in the same list, so one query finds both.
 *
 *  This file is the pure part: normalised records in, ranked records and facets out. It asks nobody anything.
 *  The reader of a catalogue is js/gis-remote.js (STAC API 1.x `/collections`, OGC API `/collections`); the
 *  item-level search that goes with it (`POST /search`, `GET …/items`) is also there.
 *
 *  ⚠⚠⚠ EVERY FACET HAS A THIRD ANSWER, AND IT IS NOT «NO». A collection that does not state its resolution is
 *  `unstated` for a resolution filter — it is neither kept as a match nor thrown away as a miss. `strict:true`
 *  asks for only the ones that STATE a match; the default keeps the unstated ones and says they are unstated
 *  (the same stance as discover(): 「不明」 is not a match, and it is not a refusal).
 *
 *  ⚠ A RANK IS NOT A QUALITY. `stated` counts how many of the facts a reader needs the record actually states
 *  (extent, period, licence, resolution, providers); it measures the record's candour, not the data's worth.
 *  Nothing here can say a dataset is good — it can say what it does and does not state.
 *
 *  Nothing here names a host or a vendor: every facet is a STAC / OGC standard member.
 * ==========================================================================*/

const isNum = (v) => typeof v === 'number' && isFinite(v);
export const words = (s) => String(s || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1);

/* ── resolution (ground sample distance, metres) ──────────────────────────────────────────────────
   Stated in three places by the STAC standard, tried in order of how directly they say it:
     summaries.gsd                       [10, 20, 60] | {minimum, maximum}      (common core)
     summaries['raster:bands'][].spatial_resolution   (raster extension; metres)
     item_assets[*].gsd / ['raster:bands'][].spatial_resolution
   → {min, max, source} in metres, or null (NOT STATED — never a guess from the collection's name). */
function gsdValues(x) {
  if (isNum(x)) return [x];
  if (Array.isArray(x)) return x.filter(isNum);
  if (x && typeof x === 'object') return [x.minimum, x.maximum].filter(isNum);
  return [];
}
export function resolutionOf(col) {
  const sum = (col && col.summaries) || null;
  let vals = [], source = null;
  if (sum) {
    vals = gsdValues(sum.gsd); if (vals.length) source = 'summaries.gsd';
    if (!vals.length && Array.isArray(sum['raster:bands'])) {
      vals = [].concat(...sum['raster:bands'].map((b) => gsdValues(b && b.spatial_resolution)));
      if (vals.length) source = 'summaries.raster:bands';
    }
  }
  const ia = col && col.itemAssets;
  if (!vals.length && ia && typeof ia === 'object') {
    for (const k of Object.keys(ia)) {
      const a = ia[k] || {};
      vals = vals.concat(gsdValues(a.gsd), Array.isArray(a['raster:bands']) ? [].concat(...a['raster:bands'].map((b) => gsdValues(b && b.spatial_resolution))) : []);
    }
    if (vals.length) source = 'item_assets';
  }
  if (!vals.length) return null;
  return { min: Math.min(...vals), max: Math.max(...vals), source: source, unit: 'm' };
}

/* the range of `eo:cloud_cover` the collection states (percent), or null */
function cloudCoverOf(col) {
  const c = col && col.summaries && col.summaries['eo:cloud_cover'];
  const v = gsdValues(c);
  return v.length ? { min: Math.min(...v), max: Math.max(...v) } : null;
}

/* → the facts a reader needs, each `stated` or null — the record's CANDOUR, counted */
function statedFacts(rec) {
  const f = {
    extent: !!(rec.extent && Array.isArray(rec.extent.bbox) && rec.extent.bbox.length),
    period: !!(rec.extent && Array.isArray(rec.extent.time) && rec.extent.time.length),
    license: !!(rec.rights && rec.rights.license),
    resolution: !!rec.resolution,
    providers: !!(rec.rights && rec.rights.providers && rec.rights.providers.length),
  };
  return { facts: f, stated: Object.keys(f).filter((k) => f[k]).length, of: Object.keys(f).length };
}

/* a catalogue record (js/gis-remote.js normaliseCollection) → the searchable record */
export function toRecord(col, cat) {
  const rec = Object.assign({}, col, { origin: 'catalogue' });
  rec.resolution = resolutionOf({ summaries: col.summaries, itemAssets: col.itemAssets });
  rec.cloudCover = cloudCoverOf(col);
  rec.catalogLabel = (cat && cat.label) || col.catalog;
  return rec;
}

/* a dataset this app already holds (js/gis-datasets.js) → the same shape. ⚠ What it states about itself is what
   MEASURING it gave (grid, time, count); a hand-made vector layer states no resolution and says so (null). */
const measuredVectors = new WeakMap();
function vectorBounds(ds, geometry) {
  if (!geometry || ds.chunkedCount != null || !ds.withGeometry || typeof ds.features !== 'function') return null;
  if (!measuredVectors.has(ds)) {
    const geometries = ds.features().map((f) => f?.geometry).filter(Boolean);
    measuredVectors.set(ds, geometry.bbox({ type: 'GeometryCollection', geometries }));
  }
  return measuredVectors.get(ds);
}

export function datasetPlanningDetails(ds, raster, geometry) {
  const p = ds.provenance || {};
  const horizontal = (b) => Array.isArray(b) && (b.length === 4 || b.length === 6) && b.every(isNum)
    ? [b[0], b[1], b[b.length / 2], b[b.length / 2 + 1]] : null;
  const served = horizontal(p.coverage?.served);
  const measured = ds.kind === 'raster' ? served || raster?.bboxOf(ds) : vectorBounds(ds, geometry);
  const recorded = horizontal(p.bounds);
  const g = ds && ds.grid;
  const m = g && isNum(g.pixelLat) ? Math.abs(g.pixelLat) * 111320 : null;   /* 観測: 1 deg of meridian ≈ 111.32 km (js/gis-atlas.js pixelKmLat). 失効条件: an ellipsoid change */
  const native = p.observation?.gsd;
  const gridResolution = m ? { min: m, max: m, source: 'grid.pixelLat', unit: 'm' } : null;
  return {
    bounds: measured || recorded,
    boundsBasis: served && ds.kind === 'raster' ? 'served' : measured ? 'measured' : recorded ? 'recorded' : null,
    resolution: p.observation ? (isNum(native) && native > 0 ? { min: native, max: native, source: p.observation.gsdSource ?? 'asset GSD', unit: 'm' } : null) : p.resampled ? null : gridResolution,
    gridResolution,
    work: ds.kind === 'raster' ? { cells: ds.width * ds.height, bands: ds.bands?.length ?? null }
      : { rows: ds.count, positions: ds.positions ?? null, windowReadable: typeof ds.readWindow === 'function' },
    format: p.format || null,
    source: p.url || null,
    quality: ds.kind === 'raster'
      ? { inspected: p.inspection?.ok === true, bands: ds.bands || [], inspection: p.inspection || null }
      : { rowsWithoutGeometry: ds.withGeometry == null ? null : ds.count - ds.withGeometry },
  };
}

export function localRecord(ds, raster, geometry) {
  const facts = datasetPlanningDetails(ds, raster, geometry);
  const t = ds && ds.time;
  const isoTime = (v) => isNum(v) && Math.abs(v) <= 8.64e15 ? new Date(v).toISOString() : null;
  const iv = t?.kind === 'constant' && (t.start != null || t.end != null) ? [[isoTime(t.start), isoTime(t.end)]] : null;
  const bandNames = Array.isArray(ds && ds.bands) ? ds.bands.map((b) => b && b.name).filter(Boolean) : [];
  const fieldNames = Array.isArray(ds && ds.fields) ? ds.fields.map((f) => f && f.name).filter(Boolean) : [];
  return {
    ref: 'dataset:' + ds.id, catalog: 'this-session', kind: ds.kind || 'vector', id: String(ds.id),
    title: ds.title ? String(ds.title) : String(ds.id), description: '', keywords: bandNames.concat(fieldNames),
    extent: { bbox: facts.bounds ? [facts.bounds] : null, time: iv }, rights: {
      license: ds.provenance?.licence || ds.provenance?.license || ds.provenance?.rights?.license || null,
      licenseUrl: ds.provenance?.rights?.licenseUrl || ds.provenance?.licenseUrl || ds.provenance?.licenceUrl || null,
      providers: Array.isArray(ds.provenance?.rights?.providers) ? ds.provenance.rights.providers : [],
    },
    ...facts, cloudCover: null,
    origin: 'held', catalogLabel: 'Datasets held in this session', count: ds.count == null ? null : ds.count,
  };
}

/* RFC 7946 §5: all southwest axes precede all northeast axes. The relationship here is horizontal. */
function horizontalBounds(b) {
  const axes = Array.isArray(b) && (b.length === 4 || b.length === 6) && b.every(isNum) ? b.length / 2 : 0;
  const raw = axes ? [b[0], b[1], b[axes], b[axes + 1]] : [b?.w, b?.s, b?.e, b?.n];
  return raw.every(isNum) && raw[1] >= -90 && raw[3] <= 90 && raw[1] <= raw[3] ? raw : null;
}
const standardLongitude = lon => Math.abs(lon) <= 180;
const continuousEast = (w, e) => e < w && standardLongitude(w) && standardLongitude(e) ? e + 360 : e;

/* West > east in a GeoJSON box denotes a crossing. A lattice keeps the stated west
   and measures to its continuous east. Catalogue queries can split the same box. */
export function continuousBounds(b) {
  const bounds = horizontalBounds(b);
  if (!bounds) return null;
  const [w, s, e, n] = bounds, east = continuousEast(w, e);
  return east >= w && east - w <= 360 ? [w, s, east, n] : null;
}
export const wrapLongitude = (lon) => standardLongitude(lon) ? lon : ((lon + 180) % 360 + 360) % 360 - 180;

export function asBox(b) {
  const bounds = horizontalBounds(b);
  if (!bounds) return null;
  const [w, s, e, n] = bounds;
  if (standardLongitude(w) && standardLongitude(e)) return { w, s, e, n };
  if (e < w || e - w > 360) return null;
  if (e - w === 360) return { w: -180, s, e: 180, n };
  return { w: wrapLongitude(w), s, e: wrapLongitude(e), n };
}
export const boundsOf = (b) => [b.w, b.s, b.e, b.n];
/* lon ranges as 1–2 plain intervals so a box that crosses ±180 (w > e) is handled, not mangled */
const lonSpans = (b) => (b.w <= b.e ? [[b.w, b.e]] : [[b.w, 180], [-180, b.e]]);
export const splitBox = (b) => lonSpans(b).map(([w, e]) => ({ w, s: b.s, e, n: b.n }));
export const hasArea = (b) => b.w < b.e && b.s < b.n;
export function intersectBox(a, b) {
  const w = Math.max(a.w, b.w), s = Math.max(a.s, b.s), e = Math.min(a.e, b.e), n = Math.min(a.n, b.n);
  return w <= e && s <= n ? { w, s, e, n } : null;
}
/* Subtract from disjoint uncovered rectangles. Overlapping tile footprints count only once. */
export function subtractBox(a, b) {
  const hit = intersectBox(a, b);
  if (!hit || (hasArea(a) && !hasArea(hit))) return [a];
  const out = [];
  if (a.w < hit.w) out.push({ ...a, e: hit.w });
  if (hit.e < a.e) out.push({ ...a, w: hit.e });
  if (a.s < hit.s) out.push({ ...hit, s: a.s, n: hit.s });
  if (hit.n < a.n) out.push({ ...hit, s: hit.n, n: a.n });
  return out;
}
/* the relation of what a collection STATES to what was asked — 'unstated' when it states nothing */
export function spatialRelation(stated, asked) {
  if (!asked) return 'not-asked';
  const boxes = (Array.isArray(stated) ? stated : []).map(asBox).filter(Boolean).flatMap(splitBox);
  if (!boxes.length) return 'unstated';
  const windows = splitBox(asked);
  if (!boxes.some((b) => windows.some((w) => intersectBox(b, w)))) return 'outside';
  return boxes.reduce((gaps, b) => gaps.flatMap((w) => subtractBox(w, b)), windows).length ? 'overlaps' : 'covers';
}
export function extentIntersections(stated, asked) {
  const out = [];
  for (const b of stated.map(asBox).filter(Boolean)) {
    const south = Math.max(b.s, asked.s), north = Math.min(b.n, asked.n);
    if (south > north) continue;
    for (const a of lonSpans(b)) for (const q of lonSpans(asked)) {
      const west = Math.max(a[0], q[0]), east = Math.min(a[1], q[1]);
      if (west <= east) out.push([west, south, east, north]);
    }
  }
  return out;
}
export const ms = (s) => { const t = Date.parse(s); return isNum(t) ? t : null; };
/* Validate the stated calendar day before reading the time zone. Date.UTC
   remaps 0–99 to 1900–1999 and Date.parse alone can balance an impossible day. */
function dateWindow(value) {
  if (typeof value !== 'string') return null;
  const m = /^(\d{4}|[+-]\d{6}|-\d{4})(?:-(\d{2})(?:-(\d{2})(?:[T ](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(Z|[+-]\d{2}:?\d{2})?)?)?)?$/i.exec(value.trim());
  if (!m) return null;
  const [, year, month, day, clock, zone] = m;
  const y = Number(year), mo = Number(month ?? 1), d = Number(day ?? 1);
  if (Object.is(y, -0)) return null;
  const date = new Date(0);
  date.setUTCFullYear(y, mo - 1, d);
  if (!isNum(+date) || date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  if (clock) {
    const time = ms(date.toISOString().split('T')[0] + 'T' + clock + (zone ?? 'Z').toUpperCase());
    return time == null ? null : { from: time, to: time };
  }
  const from = +date;
  if (day) date.setUTCDate(d + 1);
  else if (month) date.setUTCMonth(mo);
  else date.setUTCFullYear(y + 1);
  return isNum(+date) ? { from, to: +date - 1 } : null;
}

const openEnd = value => value == null || value === '' || value === '..';
function boundedWindow(start, end) {
  const a = !openEnd(start) ? dateWindow(start) : null;
  const b = !openEnd(end) ? dateWindow(end) : null;
  if ((!a && !openEnd(start)) || (!b && !openEnd(end)) || (!a && !b)
    || (a && b && a.from > b.to)) return null;
  return { from: a?.from ?? null, to: b?.to ?? null, startWindow: a, endWindow: b };
}

function requestedWindow(value) {
  const parts = String(value).trim().split('/').map(s => s.trim());
  if (parts.length === 1) return dateWindow(parts[0]);
  return parts.length === 2 ? boundedWindow(...parts) : null;
}

/* A bare year/month/date means all of it. Callers sending an inclusive
   remote range subtract one millisecond from the exclusive upper bound. */
export function timeSpan(t) {
  if (t == null || t === '') return null;
  const span = requestedWindow(t);
  if (!span) return { bad: true };
  return { from: span.from, to: span.to == null || span.from === span.to ? span.to : span.to + 1 };
}

const lower = s => s.from ?? -Infinity;
const upper = s => s.to ?? Infinity;
const overlapsTime = (a, b) => lower(a) <= upper(b) && lower(b) <= upper(a);
const containsTime = (a, b) => lower(a) <= lower(b) && upper(a) >= upper(b);
function declaredTime(intervals) {
  return (Array.isArray(intervals) ? intervals : [])
    .filter(i => Array.isArray(i) && i.length === 2)
    .map(i => boundedWindow(...i)).filter(Boolean);
}

export function temporalRelation(intervals, asked) {
  if (asked == null || asked === '') return 'not-asked';
  const want = requestedWindow(asked);
  if (!want) return 'unreadable';
  const spans = declaredTime(intervals);
  if (!spans.length) return 'unstated';
  return spans.some(span => overlapsTime(span, want)) ? 'overlaps' : 'outside';
}

function statedPeriod(spans, want) {
  if (!spans.length) return 'unstated';
  const hits = spans.filter(span => overlapsTime(span, want)).sort((a, b) => lower(a) - lower(b));
  if (!hits.length) return 'outside';
  let coveredTo = lower(want) - 1;
  for (const span of hits) {
    if (lower(span) > coveredTo + 1) break;
    coveredTo = Math.max(coveredTo, upper(span));
    if (coveredTo >= upper(want)) return 'covers';
  }
  return 'overlaps';
}

function observationPeriod(observed, want) {
  if (!observed) return null;
  const { basis, observations, complete } = observed;
  const windows = observations.map(value => typeof value === 'string' ? requestedWindow(value) : value)
    .filter(s => s && isNum(s.from) && isNum(s.to) && s.from <= s.to);
  const whole = windows.filter(s => containsTime(want, s));
  const fullRead = complete && windows.length === observations.length;
  const check = target => !target ? null : whole.some(s => containsTime(target, s)) ? true
    : fullRead && !windows.some(s => overlapsTime(target, s)) ? false : null;
  const calendarYear = time => new Date(time).getUTCFullYear();
  const years = [...new Set(whole.map(s => calendarYear(s.from) === calendarYear(s.to) ? calendarYear(s.from) : null)
    .filter(year => year != null))].sort((a, b) => a - b);
  const from = want.from == null ? null : calendarYear(want.from), to = want.to == null ? null : calendarYear(want.to);
  const requestedYears = from == null || to == null ? null : { from, to, count: to - from + 1 };
  const everyYear = !requestedYears ? null : years.length === requestedYears.count ? true
    : fullRead && windows.every(s => calendarYear(s.from) === calendarYear(s.to)) ? false : null;
  return { basis, observedCount: whole.length, complete: !!fullRead, inside: check(want),
    atStart: check(want.startWindow), atEnd: check(want.endWindow), years, requestedYears, everyYear };
}

/* A collection's declared extent is separate from dates read from its items
   or from a held time axis. A page of scenes proves that some exist; gaps in
   a partial response remain unknown. */
export function periodEvidence(intervals, asked, observed) {
  if (asked == null || asked === '') return { extent: 'not-asked', observations: null };
  const want = requestedWindow(asked);
  if (!want) return { extent: 'unreadable', observations: null };
  return { extent: statedPeriod(declaredTime(intervals), want), observations: observationPeriod(observed, want) };
}

/* ── the match ────────────────────────────────────────────────────────────────────────────────────── */

/* field weights: where a word is found says how much it means — a title hit is not a description hit */
const FIELD_WEIGHT = { title: 3, keywords: 2.5, id: 2, description: 1, providers: 1 };

/* → score ≥ 0 when ALL words appear (prefix allowed), else -1. Per word: the best field it hits. */
export function textScore(want, rec) {
  if (!want.length) return 0;
  const fields = {
    title: words(rec.title), keywords: words((rec.keywords || []).join(' ')), id: words(rec.id),
    description: words(rec.description), providers: words(((rec.rights && rec.rights.providers) || []).join(' ')),
  };
  let score = 0;
  for (const w of want) {
    let best = 0;
    for (const f of Object.keys(fields)) {
      const hits = fields[f];
      if (hits.indexOf(w) >= 0) best = Math.max(best, FIELD_WEIGHT[f] * 1.0);
      else if (hits.some((h) => h.startsWith(w))) best = Math.max(best, FIELD_WEIGHT[f] * 0.6);
    }
    if (!best) return -1;
    score += best;
  }
  return score;
}

/* resolution filter: {maxGsd?, minGsd?} metres. «at 10 m or finer» is maxGsd:10 (a SMALLER number is finer).
   → 'meets' | 'misses' | 'unstated' */
export function resolutionRelation(res, ask) {
  if (!ask || (ask.maxGsd == null && ask.minGsd == null)) return 'not-asked';
  if (!res) return 'unstated';
  /* a collection stating a RANGE (10…60 m) meets «10 m or finer» in part; it is 'meets' only when some stated value does */
  const okMax = ask.maxGsd == null || res.min <= ask.maxGsd;
  const okMin = ask.minGsd == null || res.max >= ask.minGsd;
  return okMax && okMin ? 'meets' : 'misses';
}

/* cloud: {maxCloud} percent → 'meets' | 'misses' | 'unstated' | 'not-asked' */
function cloudRelation(cc, ask) {
  if (ask == null) return 'not-asked';
  if (!cc) return 'unstated';
  return cc.min <= ask ? 'meets' : 'misses';
}

/* req = {q, bbox, time, maxGsd, minGsd, maxCloud, licensed, kinds, origins, strict}
   deps = {spatial(stated, askedBox), temporal(stated, askedTime)} — js/gis-remote.js's relations, passed in so
   the same verdict is used everywhere (never a second copy of the antimeridian rule).
   → {entries (ranked), total, facets, dropped:{<facet>:count}} */
export function searchRecords(records, req, dep) {
  const o = req || {};
  const want = words(o.q);
  const box = o.bbox || null;
  const out = [], dropped = { text: 0, place: 0, period: 0, resolution: 0, cloud: 0, licence: 0, kind: 0, origin: 0 };
  for (const rec of records) {
    if (Array.isArray(o.kinds) && o.kinds.length && o.kinds.indexOf(rec.kind) < 0) { dropped.kind++; continue; }
    if (Array.isArray(o.origins) && o.origins.length && o.origins.indexOf(rec.origin) < 0) { dropped.origin++; continue; }
    const exact = o.ref ? rec.ref === o.ref : String(o.q ?? '').trim() === rec.id;
    const ts = exact ? Infinity : o.ref ? -1 : textScore(want, rec);
    if (ts < 0) { dropped.text++; continue; }
    const spatial = dep.spatial(rec.extent && rec.extent.bbox, box);
    const temporal = dep.temporal(rec.extent && rec.extent.time, o.time);
    if (spatial === 'outside') { dropped.place++; continue; }
    if (temporal === 'outside') { dropped.period++; continue; }
    const resolution = resolutionRelation(rec.resolution, { maxGsd: o.maxGsd, minGsd: o.minGsd });
    if (resolution === 'misses') { dropped.resolution++; continue; }
    const cloud = cloudRelation(rec.cloudCover, o.maxCloud);
    if (cloud === 'misses') { dropped.cloud++; continue; }
    const licence = rec.rights && rec.rights.license ? 'stated' : 'unstated';
    if (o.licensed && licence === 'unstated') { dropped.licence++; continue; }
    const match = { text: exact ? 'exact-id' : want.length ? 'all-words' : 'not-asked', spatial: spatial, temporal: temporal, resolution: resolution, cloud: cloud, licence: licence };
    if (o.strict) {
      const unproven = ['spatial', 'temporal', 'resolution', 'cloud'].filter((k) => match[k] === 'unstated');
      if (unproven.length) { dropped[unproven[0] === 'spatial' ? 'place' : unproven[0] === 'temporal' ? 'period' : unproven[0]]++; continue; }
    }
    const st = statedFacts(rec);
    const overlapBounds = rec.origin === 'held' && box && rec.extent?.bbox ? dep.intersections?.(rec.extent.bbox, box) : null;
    out.push(Object.assign({}, rec, { match: match, stated: st.stated, statedOf: st.of, score: exact ? 0 : ts },
      rec.origin === 'held' ? { overlapBounds: overlapBounds || null } : null));
  }
  /* order: what was ASKED and is STATED first; then text; then candour; ties by title so the order is repeatable */
  const stateRank = (e) => (e.match.spatial === 'covers' ? 0 : e.match.spatial === 'overlaps' ? 1 : 2) * 3 + (e.match.temporal === 'overlaps' ? 0 : e.match.temporal === 'unstated' ? 1 : 2);
  out.sort((a, b) => Number(b.match.text === 'exact-id') - Number(a.match.text === 'exact-id') || (stateRank(a) - stateRank(b)) || (b.score - a.score) || (b.stated - a.stated) || String(a.title).localeCompare(String(b.title)) || String(a.ref).localeCompare(String(b.ref)));
  const facets = { catalog: {}, kind: {}, licence: {}, resolution: {} };
  const bump = (m, k) => { m[k] = (m[k] || 0) + 1; };
  for (const e of out) {
    bump(facets.catalog, e.catalog); bump(facets.kind, e.kind);
    bump(facets.licence, e.rights && e.rights.license ? e.rights.license : 'unstated');
    /* decades of metres, so «how many are at 10 m or finer» is one look */
    const g = e.resolution ? e.resolution.min : null;
    bump(facets.resolution, g == null ? 'unstated' : g <= 1 ? '<=1m' : g <= 10 ? '<=10m' : g <= 100 ? '<=100m' : g <= 1000 ? '<=1km' : '>1km');
  }
  return { entries: out, total: out.length, facets: facets, dropped: dropped };
}

/* ── what KIND of observation a collection holds, and whether its licence lets IntMap offer it ───────────────
   Asked by gis-remote.js scenes(): 「この場所・時期の、衛星画像／SAR／LiDAR／標高は」. A collection states this in
   STAC's own members, so the verdict is read from them and never from a host:
     sar      `sar:*` summaries (the STAC SAR extension) or the word SAR in what the collection calls itself
     optical  `eo:bands` (STAC EO extension — summaries or item_assets) or imagery/reflectance/aerial words
     dem      elevation words (DEM, DSM, DTM, elevation, topography, terrain) in title / keywords / id
     lidar    LiDAR / point-cloud / COPC words in title / keywords / id
   A collection can be several (a lidar-derived DSM is both). One that matches none is `[]` — scenes() does not offer
   it and says how many it could not classify; discover()/search() still find it. ⚠ The vocabulary is the one the STAC
   community writes keywords in; a collection that describes itself in other words is a miss on OUR side.
   観測: 2026-11-24 over Earth Search (9), Planetary Computer (140), NASA LP DAAC (20): the sentinel-1/2, landsat, HLS,
   cop-dem, nasadem, alos-dem, naip and 3dep-lidar-* collections are classified. 失効条件: a catalogue that stops
   stating the extension and the words. */
export const MODALITIES = ['optical', 'sar', 'dem', 'lidar'];
export function modalitiesOf(rec) {
  const sum = (rec && rec.summaries) || {};
  const ia = (rec && rec.itemAssets) || {};
  const self = new Set(words([rec && rec.title, ((rec && rec.keywords) || []).join(' '), rec && rec.id].join(' ')));
  const has = (...ws) => ws.some((w) => self.has(w));
  const out = [];
  const sar = Object.keys(sum).some((k) => /^sar:/.test(k)) || has('sar');
  if (sar) out.push('sar');
  const eo = !!sum['eo:bands'] || Object.keys(ia).some((k) => ia[k] && ia[k]['eo:bands']);
  if (!sar && (eo || has('imagery', 'reflectance', 'aerial', 'multispectral'))) out.push('optical');
  if (has('dem', 'dsm', 'dtm', 'elevation', 'topography', 'terrain')) out.push('dem');
  if (has('lidar', 'copc') || (self.has('point') && self.has('cloud'))) out.push('lidar');
  return out;
}

/* the licence says the data may not be used commercially (SPDX `-NC`, or the words). IntMap offers its data to every
   visitor, so such a collection is LISTED AS EXCLUDED with this reason — never silently dropped, never offered.
   ⚠ `proprietary` is NOT this: STAC writes `proprietary` when the terms are at the `license` link (Sentinel's are open
   to all users). It is shown verbatim with that link, and the reader is told to read the terms. */
export function isNonCommercial(license) {
  const s = String(license == null ? '' : license);
  return /(^|[-_.\s])nc([-_.\s]|$)/i.test(s) || /non[-\s]?commercial/i.test(s);
}
