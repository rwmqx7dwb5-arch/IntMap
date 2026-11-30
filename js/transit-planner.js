/* ============================================================================
 *  IntMap · js/transit-planner.js — window.IntMapTransitTimetable   (lazy: IntMapLazy.need('transitTimetable'))
 * ----------------------------------------------------------------------------
 *  The browser side of the timetable planner: picks the shipped feed(s) that cover a point, loads the
 *  bundle (data/transit-<id>.json, same origin — nothing is sent to a third party), runs
 *  js/transit-raptor.js, and answers in the two shapes the app already speaks:
 *
 *    · plan()  → itineraries in the MOTIS shape routing.js's `_buildItin` consumes, so the route
 *                cards, the leg list and the map drawing are the ones every other transit answer uses;
 *    · reach() → nested reachable-area polygons + the reached stops, with the countries they lie in.
 *
 *  ══ SCHEDULED VS LIVE ═════════════════════════════════════════════════════════════════════════
 *  Every leg carries `realTime: false` and every result `basis: 'scheduled'` unless a bundle declares
 *  a real-time source (none does today — js/transit-feeds.js). The reply text says «timetable»; it
 *  never says «live» about data it does not have.
 *
 *  ══ BORDERS ═══════════════════════════════════════════════════════════════════════════════════
 *  A journey is walked stop by stop through the app's own country outlines; each change of country
 *  is a crossing, named, with the nearest official border-control post (data/border-crossings.json:
 *  OpenStreetMap barrier=border_control) and its stated opening hours / who may cross, when it states
 *  them. A reach says which countries its stops lie in — a timetable that runs over a border extends
 *  the reachable area over it, and the answer says so rather than clipping at the line.
 * ==========================================================================*/
import { agencyNameKey, modeAllowed, satisfiesTransit } from './transit-constraints.js';
import { loadNetwork, plan as raptorPlan, reach as raptorReach, bandCircles, circleRing, coverage, planBasis, distanceM, MODELS } from './transit-raptor.js';
import { FEEDS, feedById, feedsNear, attributionFor, TRANSITOUS_FALLBACK } from './transit-feeds.js';
import { featureAt } from './routing-ops.js';
import { jsonWithin } from './fetch-deadline.js';
import { loadData } from './data-door.js';
import * as CAT from './transit-catalogue.js';
import { motisMode, transitPackPath, sliceGtfsShape } from './transit-gtfs-shapes.js';
export { motisMode } from './transit-gtfs-shapes.js';

/* a bundle is about 3 MB and the border-post file about 2 MB: a generous deadline, not a short one */
const BUNDLE_MS = 45000;

const NETS = new Map();   /* id → pending load or successfully decoded network */
const BBOXES = Object.fromEntries(FEEDS.map((f) => [f.id, f.bbox]));


/* the discovered catalogue (scripts/transit-discover.mjs): fetched only when a point has NO shipped timetable, to say why */
let CATALOGUE = null;
function catalogueRows() {
  if (!CATALOGUE) CATALOGUE = jsonWithin('data/transit-feed-catalogue.json', 30000).then((b) => (b && Array.isArray(b.feeds) ? b.feeds : [])).catch(() => { CATALOGUE = null; return null; });
  return CATALOGUE;
}
/** what the catalogue knows about a point, structured plus its [en, jp] sentence; null when the catalogue cannot be read (never «nothing exists») */
async function knownAt(p) { const rows = await catalogueRows(); if (!rows) return null; const k = CAT.knownAt(rows, p); return { ...k, words: CAT.sentence(k) }; }

function netFor(id) {
  let p = NETS.get(id); if (p) return p;
  p = jsonWithin('data/transit-' + id + '.json', BUNDLE_MS).then((bundle) => ({ network:loadNetwork(bundle) })).catch((error) => {
    NETS.delete(id);
    return { reason:'bundle-unavailable', failure:error.reason || 'invalid-bundle', ...(error.status == null ? {} : { status:error.status }) };
  });
  NETS.set(id, p); return p;
}

/** Candidate coverage from the stop bounds, widened by the search's possible access range. */
function candidates(p, nearKm = 2) { return feedsNear(p.lng, p.lat, BBOXES, nearKm); }

async function lookupLeads(points, nearKm, agencyName) {
  const rows = await catalogueRows();
  return rows && CAT.leadsFor(rows, points, nearKm, agencyName);
}

/* ── local time in the feed's zone ─────────────────────────────────────────────────────────────── */
function zoneParts(ms, tz) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const o = {}; f.formatToParts(new Date(ms)).forEach((x) => { o[x.type] = x.value; });
  return { date: o.year + '-' + o.month + '-' + o.day, secs: (+o.hour) * 3600 + (+o.minute) * 60 + (+o.second) };
}
/** wall-clock (date + seconds since local midnight) in `tz` → epoch ms. Seconds may exceed 86400 (service day overrun). */
export function zonedMs(date, secs, tz) {
  const base = Date.parse(date + 'T00:00:00Z') + secs * 1000; let ms = base;
  for (let i = 0; i < 3; i++) { const z = zoneParts(ms, tz); const asUtc = Date.parse(z.date + 'T00:00:00Z') + z.secs * 1000; ms -= (asUtc - base); }
  return ms;
}

/* ── countries ──────────────────────────────────────────────────────────────────────────────────── */
function countryName(lng, lat) {
  const geo = typeof window !== 'undefined' && window.countryGeo;
  if (!geo || !geo.features) return '';
  const f = featureAt(lng, lat, geo.features); const p = (f && f.properties) || {};
  return String(p.NAME || p.name || p.ADMIN || p.NAME_EN || '').trim();
}
let CROSSINGS = null;
async function crossingPosts() {
  if (CROSSINGS) return CROSSINGS;
  CROSSINGS = jsonWithin('data/border-crossings.json', BUNDLE_MS).then((j) => (j && j.crossings) || []).catch(() => []);
  return CROSSINGS;
}
async function nearestPost(lng, lat, withinM) {
  const all = await crossingPosts(); let best = null, bd = withinM;
  for (const c of all) { const d = distanceM(lng, lat, c.x, c.y); if (d < bd) { bd = d; best = c; } }
  return best ? { name: best.en || best.n || '', m: Math.round(bd), lng: best.x, lat: best.y, hours: best.oh || null, citizenship: best.cz || null, modes: best.m || null, tz: best.tz || null, osm: best.i } : null;
}
/** the country changes along a sequence of [lng, lat] points */
async function bordersAlong(pts) {
  const seq = []; let prev = null;
  pts.forEach((p, i) => { const n = countryName(p[0], p[1]); if (n && n !== prev) { seq.push({ name: n, at: i, lng: p[0], lat: p[1] }); prev = n; } });
  const crossings = [];
  for (let i = 1; i < seq.length; i++) {
    const a = pts[seq[i - 1].at], b = pts[seq[i].at];
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    crossings.push({ from: seq[i - 1].name, to: seq[i].name, near: [mid[0], mid[1]], post: await nearestPost(mid[0], mid[1], 15000) });
  }
  return { countries: seq.map((s) => s.name), crossings };
}

/* ── plan ─────────────────────────────────────────────────────────────────────────────────────── */
/** one row of the attribution a reply prints: the reader picks the language (en | jp) */
const attr = (id) => ({ id, ...feedById(id).credit });
const isoOf = (ms) => new Date(ms).toISOString();

async function loadJourneyRecords(id, ref, keys, kind) {
  const records = Object.create(null);
  if (!ref || !/^[a-f0-9]{64}$/.test(ref.version) || !Number.isSafeInteger(ref.parts) || !ref.index) return records;
  const wanted = new Map();
  for (const key of keys) {
    if (!Object.hasOwn(ref.index, key)) continue;
    const parts = ref.index[key];
    if (Array.isArray(parts) && parts.length && parts.every((part) => Number.isInteger(part) && part >= 0 && part < ref.parts)) wanted.set(key, parts);
  }
  const requestedParts = [...new Set([...wanted.values()].flat())];
  const rows = await Promise.all(requestedParts.map(async (part) => {
    try {
      const value = await loadData(transitPackPath(id, ref.version, part, kind));
      if (value?.v === 1 && value.id === id && value.version === ref.version && value.part === part && value[kind]) return [part, value[kind]];
      return [part, null];
    } catch (_) { return [part, null]; }
  }));
  const served = new Map(rows);
  for (const [key, parts] of wanted) {
    const fragments = parts.map((part) => {
      const pack = served.get(part);
      return pack && Object.hasOwn(pack, key) ? pack[key] : null;
    });
    if (fragments.every((f) => Array.isArray(f) && f.length)) records[key] = fragments.length === 1 ? fragments[0] : fragments.flat();
  }
  return records;
}

async function loadJourneyGeometry(net, id, journeys, requested) {
  if (!requested) return { requested:false, shapes:{}, details:{} };
  const patterns = new Set();
  for (const { legs } of journeys) for (const l of legs) if (l.type === 'ride') patterns.add(l.pattern);
  const shapeIds = new Set(Array.from(patterns, (index) => net.pats[index]).filter((p) => p.along && p.shapeId).map((p) => p.shapeId));
  const [shapes, details] = await Promise.all([
    net.b.shapes || loadJourneyRecords(id, net.b.shapesRef, shapeIds, 'shapes'),
    loadJourneyRecords(id, net.b.detailsRef, patterns, 'details'),
  ]);
  return { requested:true, shapes, details };
}


function toItinerary(net, feed, j, from, to, date, tz, geometry) {
  const b = net.b, legs = []; const P = (s) => ({ name: b.stops[s][0], lat: net.lat[s], lon: net.lng[s] });
  const T = (secs) => isoOf(zonedMs(date, secs, tz));
  const day = coverage(net, date).index;
  const geometrySource = {
    url:feed.source, licence:feed.licence.spdx, licenceUrl:feed.licence.url,
    publisher:feed.publisher, ...(b.sourceUpdated ? { updated:b.sourceUpdated } : {}),
    ...(b.retrievedAt ? { retrievedAt:b.retrievedAt } : {}),
  };
  j.legs.forEach((l) => {
    if (l.type === 'access') { const s0 = j.depart; legs.push({ mode: 'WALK', from: { name: 'START', lat: from.lat, lon: from.lng }, to: P(l.toStop), startTime: T(s0), endTime: T(s0 + l.sec), duration: l.sec, realTime: false, estimated: true, distance: l.m }); }
    else if (l.type === 'egress') { const t0 = j.arrive - l.sec; legs.push({ mode: 'WALK', from: P(l.fromStop), to: { name: 'END', lat: to.lat, lon: to.lng }, startTime: T(t0), endTime: T(j.arrive), duration: l.sec, realTime: false, estimated: true, distance: l.m }); }
    else if (l.type === 'transfer') { const prevEnd = legs.length ? Date.parse(legs[legs.length - 1].endTime) : 0; legs.push({ mode: 'WALK', from: P(l.fromStop), to: P(l.toStop), startTime: isoOf(prevEnd), endTime: isoOf(prevEnd + l.sec * 1000), duration: l.sec, distance: l.m, realTime: false, estimated: true }); }
    else {
      const r = b.routes[l.route], p = net.pats[l.pattern];
      const full = p.shapeId && Object.hasOwn(geometry.shapes, p.shapeId) && geometry.shapes[p.shapeId];
      const detail = geometry.details[l.pattern];
      const along = detail ? detail[0] : p.along;
      const verifiedSpan = p.along && !p.shapeBreaks?.slice(l.fromIndex, l.toIndex + 1).some(Boolean);
      const coords = full && verifiedSpan && Array.isArray(along) && sliceGtfsShape(full, along[l.fromIndex], along[l.toIndex]);
      const ids = detail?.[l.trip + 1] ?? p.tripIdentities?.[l.trip] ?? p.scopedTrips?.[l.trip];
      const tripIds = [];
      const serviceDay = day + l.offset / 86400;
      if (typeof ids === 'string') tripIds.push(ids);
      else if (Array.isArray(ids)) for (let i = 0; i < ids.length; i += 2) {
        if ((ids[i] >>> serviceDay) & 1) tripIds.push(ids[i + 1]);
      }
      legs.push({ mode: motisMode(r[2]), from: P(l.fromStop), to: P(l.toStop), startTime: T(l.depart), endTime: T(l.arrive), scheduledStartTime: T(l.depart), duration: l.arrive - l.depart,
        routeShortName: r[0], routeLongName: r[1], headsign: l.headsign, agencyName: b.agencies[r[3]] || '', realTime: false, feed: feed.id,
        coords:coords || l.stops.map((s) => [net.lng[s], net.lat[s]]),
        shapeBasis:coords ? 'published' : 'stop_sequence',
        shapeStatus:coords ? 'available' : p.shapeId ? (!geometry.requested && verifiedSpan ? 'not-requested'
          : !verifiedSpan && (full || (b.shapesRef?.index && Object.hasOwn(b.shapesRef.index,p.shapeId))) ? 'unmatched' : 'unavailable')
          : b.routeIds ? 'not-provided' : 'not-recorded',
        ...(p.shapeId ? { shapeId:p.shapeId } : {}), ...(b.routeIds ? { routeId:b.routeIds[l.route] } : {}),
        ...(p.directionId != null ? { directionId:p.directionId } : {}),
        ...(tripIds.length === 1 && tripIds[0] ? { tripId:tripIds[0] } : tripIds.some(Boolean) ? { tripIds:tripIds.filter(Boolean) } : {}),
        geometrySource,
        stopTimes:l.stops.map((s, q) => ({ stopId:b.stopIds?.[s], name:b.stops[s][0], lng:net.lng[s], lat:net.lat[s], at:T(l.times[q]) })) });
    }
  });
  return { duration: j.durationS, transfers: j.transfers, startTime: legs[0].startTime, endTime: legs[legs.length - 1].endTime, legs };
}

/**
 * Plan over the shipped timetables.
 * q: { from:{lng,lat}, to:{lng,lat}, via?:{lng,lat}[], includeGeometry?:boolean, time?:Date|ms|ISO, arriveBy?:boolean, transitModes?:string[], mode?:'walk'|'bike', maxWalkM? }
 * → { ok:true, basis, realtime:false, itineraries[], feed, attribution[], borders } or { ok:false, reason }
 */
async function plan(q) {
  const via = q.via || [], points = [q.from, ...via, q.to];
  const mode = q.mode === 'bike' || q.mode === 'cycling' ? 'bike' : 'walk';
  const maxAccessM = Math.min(q.maxWalkM ?? MODELS[mode].maxAccessM, MODELS[mode].maxAccessM);
  const nearKm = maxAccessM / 1000;
  const pointCoverage = points.map((p) => ({ lng:p.lng, lat:p.lat, ...(p.name ? { name:p.name } : {}), shipped:candidates(p, nearKm) }));
  const ids = pointCoverage[0].shipped.filter((id) => pointCoverage.every((p) => p.shipped.includes(id)));
  const footprint = { basis:'stop-bounding-box', points:pointCoverage, shipped:ids };
  const when = q.time != null ? new Date(q.time).getTime() : Date.now();
  if ((q.arriveBy && q.time == null) || !Number.isFinite(when)) return { ok:false, reason:'invalid-time' };
  if (!ids.length) {
    return { ok:false, reason:'no-open-timetable', coverage:footprint, known:await lookupLeads(points, nearKm, q.agencyName) };
  }

  const examined = await Promise.all(ids.map(async (id) => {
    const feed = feedById(id), { network:net, ...failure } = await netFor(id);
    if (!net) return { feed:id, ...failure };
    const tz = net.b.tz || feed.tz || 'UTC', z = zoneParts(when, tz);
    const agency = agencyNameKey(q.agencyName);
    const allowedRoutes = q.transitModes || agency ? new Set(net.b.routes.flatMap((route, index) =>
      modeAllowed(motisMode(route[2]), q.transitModes) && (!agency || agencyNameKey(net.b.agencies[route[3]]) === agency)
        ? [index] : [])) : null;
    const request = { allowedRoutes, arriveBy:q.arriveBy, from:q.from, to:q.to, via,
      date:z.date, depart:z.secs, mode, maxWalkM:q.maxWalkM };
    const published = q.geometry === 'published' && net.pats.some((p) => p.along) && raptorPlan(net, { ...request, publishedOnly:true });
    const r = !published || published.reason === 'no-journey' ? raptorPlan(net, request) : published;
    if (!r.ok) return { feed:id, reason:r.reason, ...(r.window ? { window:r.window } : {}),
      ...(r.waypointIndex == null ? {} : { waypointIndex:r.waypointIndex }) };
    const geometry = await loadJourneyGeometry(net, id, r.journeys, q.includeGeometry !== false || q.geometry === 'published');
    const itineraries = r.journeys.map((j) => toItinerary(net, feed, j, q.from, q.to, z.date, tz, geometry)).filter((it) => satisfiesTransit(it, { ...q, time:when }));
    return itineraries.length ? { feed:id, tz, date:z.date, basis:r.basis, realtime:r.realtime, walkModel:r.walkModel, itineraries }
      : { feed:id, reason:'no-journey' };
  }));
  const attempts = examined.filter((r) => r.reason);
  const successful = examined.filter((r) => r.itineraries);
  if (!successful.length) {
    const outcome = attempts.find((r) => r.reason !== 'bundle-unavailable' && r.reason !== 'date-outside-window') || attempts.find((r) => r.window) || attempts[0];
    return { ok:false, ...outcome, coverage:footprint, attempts, known:await lookupLeads(points, nearKm, q.agencyName) };
  }

  // Keep the fewest-transfer option first, including when the alternatives come from overlapping feeds.
  const allPublished = (it) => !it.legs.some((l) => l.shapeBasis === 'stop_sequence');
  const compare = q.arriveBy ? (a, b) => Date.parse(b.it.startTime) - Date.parse(a.it.startTime)
    : (a, b) => Date.parse(a.it.endTime) - Date.parse(b.it.endTime);
  const options = successful.flatMap((record) => record.itineraries.map((it) => ({ record, it })));
  options.sort((a, b) => (q.geometry === 'published' ? Number(allPublished(b.it)) - Number(allPublished(a.it)) : 0) || a.it.transfers - b.it.transfers || compare(a, b));
  const { itineraries:_, ...primary } = options[0].record;
  const { feed } = primary;
  const itineraries = options.map((option) => option.it);
  const observedStops = itineraries[0].legs.flatMap((l) => (l.stopTimes || []).map((p) => [p.lng, p.lat]));
  let borders = null;
  try { borders = await bordersAlong([[q.from.lng,q.from.lat], ...observedStops, [q.to.lng,q.to.lat]]); }
  catch (_) { /* country polygons may not be available */ }
  const wantShapeLeads = q.geometry === 'published' && !itineraries.some(allPublished);
  return { ok:true, ...primary, itineraries, coverage:footprint, attempts,
    attribution:attributionFor(successful.map((r) => r.feed)), borders, crossBorderFeed:feedById(feed).crossBorder || [],
    ...(wantShapeLeads ? { known:await lookupLeads(points, nearKm, q.agencyName) } : {}) };
}


/* ── reach ────────────────────────────────────────────────────────────────────────────────────── */
async function unionCircles(circles) {
  const feats = circles.map((c) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [circleRing(c.lng, c.lat, c.r, 18)] } }));
  const turf = typeof window !== 'undefined' && window.turf;
  if (turf && turf.ensureUnion && feats.length > 1) {
    try { await turf.ensureUnion(); const u = turf.union({ type: 'FeatureCollection', features: feats }); if (u && u.geometry) return { type: 'Feature', properties: {}, geometry: u.geometry }; } catch (_) { /* fall through: one polygon each, still the same area */ }
  }
  return { type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: feats.map((f) => f.geometry.coordinates) } };
}

/**
 * Reachable area by public transport + walking (or cycling) from a point.
 * q: { origin:{lng,lat}, minutes?:number|number[] (≤ 120, up to 4 nested), time?:Date|ms|ISO, mode?:'walk'|'bike' }
 */
async function reach(q) {
  const ids = candidates(q.origin); if (!ids.length) return { ok: false, reason: 'no-open-timetable', known: await knownAt(q.origin) };
  const feed = feedById(ids[0]); const { network:net, ...failure } = await netFor(feed.id);
  if (!net) return { ok:false, ...failure };
  const mins = (Array.isArray(q.minutes) ? q.minutes : [q.minutes || 30]).map((m) => Math.max(5, Math.min(120, +m || 30))).sort((a, b) => a - b).slice(0, 4);
  const when = q.time != null ? new Date(q.time).getTime() : Date.now();
  if (!Number.isFinite(when)) return { ok: false, reason: 'invalid-time' };
  const tz = net.b.tz || feed.tz || 'UTC'; const z = zoneParts(when, tz);
  const mode = q.mode === 'bike' || q.mode === 'cycling' ? 'bike' : 'walk';
  const res = raptorReach(net, { origin: q.origin, date: z.date, depart: z.secs, budgetMin: mins[mins.length - 1], mode, maxWalkM: q.maxWalkM });
  if (!res.ok) return { ...res, feed: feed.id, tz };
  res.mode = mode;
  const bands = [];
  for (const m of mins) {
    const circles = bandCircles(res, m);
    bands.push({ minutes: m, circles: circles.length, feature: await unionCircles(circles) });
  }
  const byCountry = {}; res.stops.forEach((s) => { const c = countryName(s.lng, s.lat) || '—'; byCountry[c] = (byCountry[c] || 0) + 1; });
  const countries = Object.keys(byCountry).filter((c) => c !== '—');
  return { ok: true, basis: res.basis, realtime: res.realtime, feed: feed.id, tz, date: z.date, depart: z.secs, minutes: mins, bands, stops: res.stops, origin: res.origin, walkModel: res.walkModel,
    countries, byCountry, crossesBorder: countries.length > 1, attribution: ids.map(attr) };
}

const api = {
  plan, reach, coverageOf: async (id, date) => { const { network } = await netFor(id); return network ? coverage(network, date) : null; },
  feeds: () => FEEDS.map((f) => ({ id: f.id, country: f.country, name: f.name, licence: f.licence.spdx, bbox: f.bbox, realtime: !!f.realtime })),
  covers: (p) => candidates(p).length > 0,
  knownAt,
  attribution: (ids) => attributionFor(ids),
  basis: planBasis, models: MODELS, motisMode,
  /* read from the registry, so the one declaration decides (js/transit-feeds.js) */
  transitousFallback: TRANSITOUS_FALLBACK,
};
if (typeof window !== 'undefined') window.IntMapTransitTimetable = api;
export default api;
