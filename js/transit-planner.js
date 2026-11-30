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
import { loadNetwork, mergeNetworks, plan as raptorPlan, reach as raptorReach, bandCircles, circleRing, coverage, coverageWindow, TIMETABLE_INDEX_PATH, planBasis, distanceM, MODELS } from './transit-raptor.js';
import { FEEDS, feedById, feedsNear, attributionFor, TRANSITOUS_FALLBACK } from './transit-feeds.js';
import { countryOutlines, featureAt } from './routing-ops.js';
import { jsonWithin, readWithin } from './fetch-deadline.js';
import { loadData } from './data-door.js';
import * as CAT from './transit-catalogue.js';
import { motisMode, transitPackPath, sliceGtfsShape } from './transit-gtfs-shapes.js';
export { motisMode } from './transit-gtfs-shapes.js';

/* a bundle is about 3 MB and the border-post file about 2 MB: a generous deadline, not a short one */
const BUNDLE_MS = 45000;

// The 13 shipped networks retained ~101 MiB in Chromium before a single journey.
// Keep a working set of the recent timetables (including a large current network),
// and allow in-flight routes to temporarily exceed the idle residency target.
// Re-measure if the representation or the largest shipped timetable changes.
const NETWORK_CACHE_BYTES = 32 * 1024 * 1024;
const NETS = new Map();
const BBOXES = Object.fromEntries(FEEDS.map((f) => [f.id, f.bbox]));


/* the discovered catalogue (scripts/transit-discover.mjs): fetched only when a point has NO shipped timetable, to say why */
let CATALOGUE = null;
function catalogueRows() {
  if (!CATALOGUE) CATALOGUE = jsonWithin('data/transit-feed-catalogue.json', 30000).then((b) => (b && Array.isArray(b.feeds) ? b.feeds : [])).catch(() => { CATALOGUE = null; return null; });
  return CATALOGUE;
}
/** what the catalogue knows about a point, structured plus its [en, jp] sentence; null when the catalogue cannot be read (never «nothing exists») */
async function knownAt(p) { const rows = await catalogueRows(); if (!rows) return null; const k = CAT.knownAt(rows, p); return { ...k, words: CAT.sentence(k) }; }

let timetableIndex = null;

async function bundledWindow(id) {
  if (!timetableIndex) {
    timetableIndex = jsonWithin(TIMETABLE_INDEX_PATH, BUNDLE_MS).then((value) => {
      if (value?.v !== 1 || !value.windows || typeof value.windows !== 'object' || Array.isArray(value.windows)) throw new Error('invalid timetable index');
      return value.windows;
    }).catch(() => { timetableIndex = null; return null; });
  }
  const windows = await timetableIndex;
  const row = windows && Object.hasOwn(windows, id) && windows[id];
  return row && /^\d{4}-\d{2}-\d{2}$/.test(row.start) && Number.isFinite(Date.parse(row.start)) &&
    Number.isSafeInteger(row.days) && row.days > 0 && row.days <= 31 ? row : null;
}

const arrayWeight = (length) => 32 + 8 * length;
function patternStorageBytes(pattern) {
  return pattern.arr.byteLength + pattern.dep.byteLength + pattern.mask.byteLength + pattern.s.byteLength + (pattern.f?.byteLength || 0);
}

function serviceDayBytes(network) {
  let bytes = 0;
  for (const day of network.active.values()) {
    bytes += arrayWeight(day.length);
    for (const pattern of day) {
      bytes += arrayWeight(pattern.length);
      for (const runs of pattern) bytes += arrayWeight(runs.length) + runs.length * arrayWeight(2);
    }
  }
  return bytes;
}

function searchCacheBytes(network) {
  let bytes = serviceDayBytes(network);
  for (const links of network.foot.values()) bytes += arrayWeight(links.length) + links.length * arrayWeight(3);
  const reverse = network.reverse;
  if (reverse) {
    bytes += serviceDayBytes(reverse);
    bytes += reverse.pats.reduce((total, p) => total + patternStorageBytes(p), 0);
    bytes += reverse.at.reduce((total, pairs) => total + arrayWeight(pairs.length), 0);
    bytes += transferIndexBytes(reverse);
  }
  return bytes;
}

function transferIndexBytes(network) {
  let bytes = 0;
  for (const destinations of network.transfers?.links.values() || []) {
    bytes += 64;
    for (const rules of destinations.values()) bytes += arrayWeight(rules.length) + rules.length * 64;
  }
  return bytes;
}

async function loadTimetable(id) {
  const reply = await readWithin('data/transit-' + id + '.json', BUNDLE_MS);
  if (!reply.ok) throw Object.assign(new Error('timetable HTTP ' + reply.status), { reason:'http', status:reply.status });
  let bundle;
  try { bundle = JSON.parse(reply.text); }
  catch (error) { throw Object.assign(error, { reason:'parse', status:reply.status }); }
  const network = loadNetwork(bundle);
  // Retained parsed values and stop indexes used ~2.8 JS heap bytes per source character
  // in the Chromium sample. Round to 3 and account for typed arrays separately.
  const bytes = 3 * reply.text.length + network.lng.byteLength + network.lat.byteLength + network.group.byteLength +
    network.pats.reduce((total, p) => total + patternStorageBytes(p), 0) + transferIndexBytes(network);
  return { network, bytes };
}

function trimNetworks() {
  let bytes = 0;
  for (const entry of NETS.values()) bytes += entry.bytes;
  for (const [id, entry] of NETS) {
    if (entry.users || (!entry.discard && bytes <= NETWORK_CACHE_BYTES)) continue;
    NETS.delete(id);
    bytes -= entry.bytes;
  }
}

function discardIdleNetworks() {
  for (const entry of NETS.values()) entry.discard = true;
  trimNetworks();
}

async function acquireNet(id) {
  let entry = NETS.get(id);
  if (!entry) {
    entry = { users:0, bytes:0, discard:false };
    const created = entry;
    created.pending = loadTimetable(id).then(({ network, bytes }) => {
      created.baseBytes = created.bytes = bytes;
      trimNetworks();
      return { network };
    }).catch((error) => {
      if (NETS.get(id) === created) NETS.delete(id);
      return { reason:'bundle-unavailable', failure:error.reason || 'invalid-bundle', ...(error.status == null ? {} : { status:error.status }) };
    });
  }
  NETS.delete(id);
  NETS.set(id, entry);
  entry.users += 1;
  const result = await entry.pending;
  if (!result.network) return result;
  return { ...result, release:() => {
    entry.users -= 1;
    if (!entry.users) entry.bytes = entry.baseBytes + searchCacheBytes(result.network);
    trimNetworks();
  } };
}

async function coverageOf(id, date) {
  if (!feedById(id)) return null;
  const window = await bundledWindow(id);
  if (window) return coverageWindow(window, date);
  // An older or incomplete deployment may not serve the index.
  const { network, release } = await acquireNet(id);
  if (!network) return null;
  try { return coverage(network, date); }
  finally { release(); }
}

/** Candidate coverage from the stop bounds, widened by the search's possible access range. */
function candidates(p, nearKm = 2) { return feedsNear(p.lng, p.lat, BBOXES, nearKm); }

async function lookupLeads(points, nearKm, request) {
  const rows = await catalogueRows();
  const date = typeof request.time === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(request.time) ? request.time : undefined;
  return rows && CAT.leadsFor(rows, points, nearKm, request.agencyName, { transitModes:request.transitModes, date, geometry:request.geometry });
}

/* ── local time in the feed's zone ─────────────────────────────────────────────────────────────── */
const zoneFormatters = new Map();
function zoneParts(ms, tz) {
  let f = zoneFormatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
    zoneFormatters.set(tz, f);
  }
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
  const geo = typeof window !== 'undefined' && countryOutlines();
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
function boundaryAlongSegment(start, end, from, to) {
  let left = start, right = end;
  if (Math.abs(right[0] - left[0]) > 180) return null;
  // Bisect the observed change along the published segment to metre resolution.
  // The position still has the accuracy of the supplied country outlines.
  while (distanceM(...left, ...right) > 1) {
    const mid = [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2];
    const country = countryName(...mid);
    if (country === from) left = mid;
    else if (country === to) right = mid;
    else return null;
  }
  return [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2];
}

async function bordersAlong(legs) {
  if (typeof window === 'undefined' || !countryOutlines()?.features?.length) return { countries:[], crossings:[] };
  const countries = [], crossings = [];
  let prior = null;
  for (const [legIndex, leg] of legs.entries()) {
    const published = leg.shapeBasis === 'published' && leg.coords?.length > 1;
    const path = published ? leg.coords : leg.stopTimes?.map(({ lng, lat }) => [lng, lat])
      || [[leg.from.lon, leg.from.lat], [leg.to.lon, leg.to.lat]];
    for (const [vertex, point] of path.entries()) {
      const name = countryName(...point);
      if (!name) continue;
      if (prior?.name !== name) {
        countries.push(name);
        if (prior) {
          const sameSegment = published && prior.legIndex === legIndex && prior.vertex === vertex - 1;
          const near = sameSegment ? boundaryAlongSegment(prior.point, point, prior.name, name) : null;
          crossings.push({ from:prior.name, to:name, legIndex, between:[prior.point, point],
            basis:near ? 'published-line-and-country-outline' : 'between-observed-points', near,
            post:near ? await nearestPost(...near, 15000) : null });
        }
      }
      prior = { name, legIndex, vertex, point };
    }
  }
  return { countries, crossings };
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

async function loadJourneyGeometry(net, id, patterns, requested) {
  if (!requested) return { requested:false, shapes:{}, details:{} };
  const shapeIds = new Set(Array.from(patterns, (index) => net.pats[index]).filter((p) => p.along && p.shapeId).map((p) => p.shapeId));
  const [shapes, details] = await Promise.all([
    net.b.shapes || loadJourneyRecords(id, net.b.shapesRef, shapeIds, 'shapes'),
    loadJourneyRecords(id, net.b.detailsRef, patterns, 'details'),
  ]);
  return { requested:true, shapes, details };
}


function toItinerary(net, sources, j, from, to, date, tz, geometryByFeed) {
  const legs = []; const P = (s) => ({ name: net.b.stops[s][0], lat: net.lat[s], lon: net.lng[s] });
  const T = (secs) => isoOf(zonedMs(date, secs, tz));
  j.legs.forEach((l) => {
    if (l.type === 'access') { const s0 = j.depart; legs.push({ mode: 'WALK', from: { name: 'START', lat: from.lat, lon: from.lng }, to: P(l.toStop), startTime: T(s0), endTime: T(s0 + l.sec), duration: l.sec, realTime: false, estimated: true, distance: l.m }); }
    else if (l.type === 'egress') { const t0 = j.arrive - l.sec; legs.push({ mode: 'WALK', from: P(l.fromStop), to: { name: 'END', lat: to.lat, lon: to.lng }, startTime: T(t0), endTime: T(j.arrive), duration: l.sec, realTime: false, estimated: true, distance: l.m }); }
    else if (l.type === 'transfer') { const prevEnd = legs.length ? Date.parse(legs[legs.length - 1].endTime) : 0; legs.push({ mode: 'WALK', from: P(l.fromStop), to: P(l.toStop), startTime: isoOf(prevEnd), endTime: isoOf(prevEnd + l.sec * 1000), duration: l.sec, distance: l.m, realTime: false, estimated: l.estimated ?? true }); }
    else {
      const { id, pattern } = patternSource(net, sources, l.pattern);
      const native = sources.get(id), { b } = native, feed = feedById(id);
      const p = native.pats[pattern], r = b.routes[p.r], geometry = geometryByFeed.get(id);
      const stopOffset = net.stopOffsets?.get(id) || 0;
      const geometrySource = {
        url:feed.source, licence:feed.licence.spdx, licenceUrl:feed.licence.url,
        publisher:feed.publisher, ...(b.sourceUpdated ? { updated:b.sourceUpdated } : {}),
        ...(b.retrievedAt ? { retrievedAt:b.retrievedAt } : {}),
      };
      const full = p.shapeId && Object.hasOwn(geometry.shapes, p.shapeId) && geometry.shapes[p.shapeId];
      const detail = geometry.details[pattern];
      const along = detail ? detail[0] : p.along;
      const verifiedSpan = p.along && !p.shapeBreaks?.slice(l.fromIndex, l.toIndex + 1).some(Boolean);
      const coords = full && verifiedSpan && Array.isArray(along) && sliceGtfsShape(full, along[l.fromIndex], along[l.toIndex]);
      const ids = detail?.[l.trip + 1] ?? p.tripIdentities?.[l.trip] ?? p.scopedTrips?.[l.trip];
      const tripIds = [];
      const serviceDate = isoOf(Date.parse(date + 'T00:00:00Z') + l.offset * 1000).slice(0, 10);
      const serviceDay = coverage(native, serviceDate).index;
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
        ...(p.shapeId ? { shapeId:p.shapeId } : {}), ...(b.routeIds ? { routeId:b.routeIds[p.r] } : {}),
        ...(p.directionId != null ? { directionId:p.directionId } : {}),
        ...(tripIds.length === 1 && tripIds[0] ? { tripId:tripIds[0] } : tripIds.some(Boolean) ? { tripIds:tripIds.filter(Boolean) } : {}),
        geometrySource, serviceDate,
        stopTimes:l.stops.map((s, q) => ({ stopId:b.stopIds?.[s - stopOffset], name:net.b.stops[s][0], lng:net.lng[s], lat:net.lat[s], at:T(l.times[q]) })) });
    }
  });
  return { duration: j.durationS, transfers: j.transfers, startTime: legs[0].startTime, endTime: legs[legs.length - 1].endTime, legs };
}

function patternSource(net, sources, pattern) {
  return net.patternSources?.[pattern] || { id:sources.keys().next().value, pattern };
}

// A box can reject an impossible transfer. Nearby stops and actual timing
// are checked by RAPTOR. The edges connect publishers, never stop identities.
function nearbyFeedGroups(transferM, relevant) {
  const pending = new Set(FEEDS.map((feed) => feed.id)), groups = [];
  const overlaps = ([aw, as, ae, an], [bw, bs, be, bn]) => {
    const maxLat = Math.max(Math.abs(as), Math.abs(an), Math.abs(bs), Math.abs(bn));
    const dx = Math.max(0, bw - ae, aw - be) * Math.cos(maxLat * Math.PI / 180);
    const dy = Math.max(0, bs - an, as - bn);
    return Math.hypot(dx, dy) * 111000 <= transferM;
  };
  const neighbours = new Map([...pending].map((id) => [id, new Set([...pending].filter((other) =>
    other !== id && overlaps(BBOXES[id], BBOXES[other])))]));
  // A region that covers none of the requested points and is a dead end
  // cannot help connect the requested feeds.
  for (let changed = true; changed;) {
    changed = false;
    for (const id of pending) if (!relevant.has(id) && neighbours.get(id).size <= 1) {
      pending.delete(id);
      for (const other of neighbours.get(id)) neighbours.get(other).delete(id);
      changed = true;
    }
  }
  while (pending.size) {
    const group = [pending.values().next().value];
    pending.delete(group[0]);
    for (const id of group) for (const candidate of neighbours.get(id)) {
      if (pending.has(candidate)) {
        pending.delete(candidate);
        group.push(candidate);
      }
    }
    if (group.length > 1) groups.push(group);
  }
  return groups;
}

function sameServiceClock(left, right, date) {
  if (left === right) return true;
  // RAPTOR includes runs from the service days immediately before and after the query.
  // Compare both clocks across that window so a DST change can disqualify a combination.
  const start = Date.parse(date + 'T00:00:00Z');
  for (let hour = -36; hour <= 60; hour++) {
    const point = start + hour * 3600000;
    const a = zoneParts(point, left), b = zoneParts(point, right);
    if (a.date !== b.date || a.secs !== b.secs) return false;
  }
  return true;
}

const rideFeeds = (itinerary) => [...new Set(itinerary.legs.map((leg) => leg.feed).filter(Boolean))];

async function searchTimetable(net, sources, q, date, secs, tz, mode, when) {
  const agency = agencyNameKey(q.agencyName);
  const allowedRoutes = q.transitModes || agency ? new Set(net.b.routes.flatMap((route, index) =>
    modeAllowed(motisMode(route[2]), q.transitModes) && (!agency || agencyNameKey(net.b.agencies[route[3]]) === agency)
      ? [index] : [])) : null;
  const request = { ...q, allowedRoutes, date, depart:secs, mode };
  const published = q.geometry === 'published' && net.pats.some((p) => p.along) && raptorPlan(net, { ...request, publishedOnly:true });
  const r = !published || published.reason === 'no-journey' ? raptorPlan(net, request) : published;
  const ids = [...sources.keys()], failure = { feed:ids[0], ...(ids.length > 1 && { feeds:ids }) };
  if (!r.ok) return { ...failure, reason:r.reason, ...(r.window ? { window:r.window } : {}),
    ...(r.waypointIndex == null ? {} : { waypointIndex:r.waypointIndex }) };
  const patterns = new Map(ids.map((id) => [id, new Set()]));
  for (const { legs } of r.journeys) for (const l of legs) if (l.type === 'ride') {
    const { id, pattern } = patternSource(net, sources, l.pattern);
    patterns.get(id).add(pattern);
  }
  const geometry = new Map(await Promise.all(ids.map(async (id) =>
    [id, await loadJourneyGeometry(sources.get(id), id, patterns.get(id), q.includeGeometry !== false || q.geometry === 'published')])));
  const itineraries = r.journeys.map((j) => toItinerary(net, sources, j, q.from, q.to, date, tz, geometry))
    .filter((it) => (ids.length === 1 || rideFeeds(it).length > 1) && satisfiesTransit(it, { ...q, time:when }));
  return itineraries.length ? { tz, date, basis:r.basis, realtime:r.realtime, walkModel:r.walkModel, itineraries }
    : { ...failure, reason:'no-journey' };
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
  const coversPoints = (group) => pointCoverage.every((point) => group.some((id) => point.shipped.includes(id)));
  const groups = nearbyFeedGroups(MODELS[mode].maxTransferM, new Set(pointCoverage.flatMap((p) => p.shipped))).filter(coversPoints);
  const needed = [...new Set([...ids, ...groups.flat()])];
  const footprint = { basis:'stop-bounding-box', points:pointCoverage, shipped:ids, ...(groups.length && { connected:groups }) };
  const when = q.time != null ? new Date(q.time).getTime() : Date.now();
  if ((q.arriveBy && q.time == null) || !Number.isFinite(when)) return { ok:false, reason:'invalid-time' };
  if (!needed.length) {
    return { ok:false, reason:'no-open-timetable', coverage:footprint, known:await lookupLeads(points, nearKm, q) };
  }

  const loaded = new Map(await Promise.all(needed.map(async (id) => [id, await acquireNet(id)])));
  const dateOnly = typeof q.time === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(q.time);
  const serviceClock = (id, net) => {
    const tz = net.b.tz || feedById(id).tz || 'UTC';
    return { tz, ...(dateOnly ? { date:q.time, secs:0, when:zonedMs(q.time, 0, tz) } : { ...zoneParts(when, tz), when }) };
  };
  let examined;
  try {
    const plans = [], service = new Map();
    for (const [id, { network, release, ...failure }] of loaded) {
      if (!network) { plans.push({ feed:id, ...failure }); continue; }
      const clock = serviceClock(id, network);
      const window = coverage(network, clock.date);
      if (window.covered) service.set(id, clock);
      else { plans.push({ feed:id, reason:'date-outside-window', window:{ start:window.start, end:window.end } }); continue; }
      if (ids.includes(id)) plans.push(searchTimetable(network, new Map([[id, network]]), { ...q, via },
        clock.date, clock.secs, clock.tz, mode, clock.when));
    }
    for (const group of groups) {
      const clocks = [];
      for (const id of group) {
        const clock = service.get(id);
        if (!clock) continue;
        let compatible = clocks.find((c) => c.date === clock.date && c.secs === clock.secs && sameServiceClock(c.tz, clock.tz, c.date));
        if (!compatible) { compatible = { ...clock, sources:new Map() }; clocks.push(compatible); }
        compatible.sources.set(id, loaded.get(id).network);
      }
      for (const { sources, date, secs, tz, when:localWhen } of clocks) {
        if (sources.size < 2 || !coversPoints([...sources.keys()])) continue;
        const combined = mergeNetworks([...sources].map(([id, network]) => ({ id, network })), date);
        if (combined) plans.push(searchTimetable(combined, sources, { ...q, via }, date, secs, tz, mode, localWhen));
      }
    }
    examined = await Promise.all(plans);
  } finally { for (const lease of loaded.values()) lease.release?.(); }
  const attempts = examined.filter((r) => r.reason);
  const successful = examined.filter((r) => r.itineraries);
  if (!successful.length) {
    const outcome = attempts.find((r) => r.reason !== 'bundle-unavailable' && r.reason !== 'date-outside-window') || attempts.find((r) => r.window)
      || attempts[0] || { reason:'no-open-timetable' };
    return { ok:false, ...outcome, coverage:footprint, attempts, known:await lookupLeads(points, nearKm, q) };
  }

  // Keep the fewest-transfer option first, including when the alternatives come from overlapping feeds.
  const allPublished = (it) => !it.legs.some((l) => l.shapeBasis === 'stop_sequence');
  const compare = q.arriveBy ? (a, b) => Date.parse(b.it.startTime) - Date.parse(a.it.startTime)
    : (a, b) => Date.parse(a.it.endTime) - Date.parse(b.it.endTime);
  const options = successful.flatMap((record) => record.itineraries.map((it) => ({ record, it })));
  options.sort((a, b) => (q.geometry === 'published' ? Number(allPublished(b.it)) - Number(allPublished(a.it)) : 0) || a.it.transfers - b.it.transfers || compare(a, b));
  const { itineraries:_, ...primary } = options[0].record;
  const itineraries = options.map((option) => option.it);
  const feeds = rideFeeds(itineraries[0]), feed = feeds[0];
  let borders = null;
  try { borders = await bordersAlong(itineraries[0].legs); }
  catch (_) { /* country polygons may not be available */ }
  const wantShapeLeads = q.geometry === 'published' && !itineraries.some(allPublished);
  return { ok:true, ...primary, feed, feeds, itineraries, coverage:footprint, attempts,
    attribution:attributionFor(itineraries.flatMap(rideFeeds)), borders, crossBorderFeed:[...new Set(feeds.flatMap((id) => feedById(id).crossBorder || []))],
    ...(wantShapeLeads ? { known:await lookupLeads(points, nearKm, q) } : {}) };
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
  const mins = (Array.isArray(q.minutes) ? q.minutes : [q.minutes || 30]).map((m) => Math.max(5, Math.min(120, +m || 30))).sort((a, b) => a - b).slice(0, 4);
  const when = q.time != null ? new Date(q.time).getTime() : Date.now();
  if (!Number.isFinite(when)) return { ok: false, reason: 'invalid-time' };
  const mode = q.mode === 'bike' || q.mode === 'cycling' ? 'bike' : 'walk';
  const attempts = [];
  for (const id of ids) {
    const feed = feedById(id), { network:net, release, ...failure } = await acquireNet(id);
    if (!net) { attempts.push({ ok:false, feed:id, ...failure }); continue; }
    const tz = net.b.tz || feed.tz || 'UTC';
    let z, res;
    try {
      z = zoneParts(when, tz);
      res = raptorReach(net, { origin: q.origin, date: z.date, depart: z.secs, budgetMin: mins[mins.length - 1], mode, maxWalkM: q.maxWalkM });
    }
    finally { release(); }
    if (!res.ok) { attempts.push({ ...res, feed:id, tz }); continue; }
    res.mode = mode;
    const bands = [];
    for (const m of mins) {
      const circles = bandCircles(res, m);
      bands.push({ minutes: m, circles: circles.length, feature: await unionCircles(circles) });
    }
    const byCountry = {}; res.stops.forEach((s) => { const c = countryName(s.lng, s.lat) || '—'; byCountry[c] = (byCountry[c] || 0) + 1; });
    const countries = Object.keys(byCountry).filter((c) => c !== '—');
    return { ok: true, basis: res.basis, realtime: res.realtime, feed:id, tz, date: z.date, depart: z.secs, minutes: mins, bands, stops: res.stops, origin: res.origin, walkModel: res.walkModel,
      countries, byCountry, crossesBorder: countries.length > 1, attribution:[attr(id)] };
  }
  return attempts.find((attempt) => attempt.reason !== 'bundle-unavailable') || attempts[0];
}

const api = {
  plan, reach, coverageOf,
  feeds: () => FEEDS.map((f) => ({ id: f.id, country: f.country, name: f.name, licence: f.licence.spdx, bbox: f.bbox, realtime: !!f.realtime })),
  covers: (p) => candidates(p).length > 0,
  knownAt,
  attribution: (ids) => attributionFor(ids),
  basis: planBasis, models: MODELS, motisMode,
  /* read from the registry, so the one declaration decides (js/transit-feeds.js) */
  transitousFallback: TRANSITOUS_FALLBACK,
};
if (typeof window !== 'undefined') {
  window.IntMapTransitTimetable = api;
  window.addEventListener?.('pagehide', discardIdleNetworks);
}
export default api;
