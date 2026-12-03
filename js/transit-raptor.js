/* ============================================================================
 *  IntMap · js/transit-raptor.js — TIMETABLE-BASED TRIP PLANNING AND REACHABILITY (RAPTOR)
 * ----------------------------------------------------------------------------
 *  Plans over the bundles scripts/build-transit-timetables.mjs writes (data/transit-<id>.json): the
 *  PUBLISHER'S timetable, exact for every date in the bundle's window. Pure — no DOM, no network —
 *  so tests/transit-timetable-checks.test.mjs runs the same code the browser does.
 *
 *  Algorithm: round-based earliest-arrival search (Delling, Pajor, Werneck, «Round-Based Public
 *  Transit Routing», 2012). Round k = the best arrival using at most k vehicle rides, so the answer
 *  is naturally the set of Pareto-best journeys by (arrival, rides) — the transfers a rider feels.
 *
 *  ══ WHAT IS EXACT AND WHAT IS ESTIMATED — every result says which ══════════════════════════════
 *   published  scheduled rides and known station connections. Only legacy bundles store minutes.
 *   estimated  unscheduled departures, durations on mapped street links, and any walking
 *              or cycling for which there is only distance, a detour factor and a speed.
 *   scheduled  `basis: 'scheduled'` on every plan. No bundle carries real-time data today, so no plan
 *              claims delays, cancellations or live departures (see planBasis()).
 *
 *  ⚠ A DATE OUTSIDE THE BUNDLE'S WINDOW IS REFUSED (`coverage()`), never answered from the nearest
 *  weekday: a Christmas Day or a strike the timetable states differently would be a wrong answer
 *  presented as a plan.
 * ==========================================================================*/

import { distanceM as hav } from './transit-gtfs-shapes.js';
import { indexGtfsTransfers, gtfsTransferSeconds } from './transit-gtfs-transfers.js';
import { encodeGtfsAccess, gtfsPickup, gtfsDropOff, gtfsPassengerStatus, gtfsArrangement } from './transit-gtfs-schedule.js';

const DAY = 86400;
const WALK = Object.freeze({ speedMps: 1.25, detour: 1.3, maxAccessM: 1200, maxTransferM: 300, minTransferS: 60 });
const BIKE = Object.freeze({ speedMps: 4.2, detour: 1.25, maxAccessM: 4000, maxTransferM: 300, minTransferS: 120 });
export const MODELS = Object.freeze({ walk: WALK, bike: BIKE });
const INF = 1e12;

export const distanceM = hav;

/** the bundle → an indexed network. Decoding is eager (a few ms per 100 k stop times). */
export function loadNetwork(b, streetLinks) {
  if (!b || b.v !== 1 || !Array.isArray(b.stops) || !Array.isArray(b.patterns)) throw new Error('not a transit bundle');
  const n = b.stops.length;
  const lng = new Float64Array(n), lat = new Float64Array(n), group = new Int32Array(n);
  b.stops.forEach((s, i) => { lat[i] = s[1] / 1e5; lng[i] = s[2] / 1e5; group[i] = s[3]; });
  const tripScope = (value) => value < 0 && typeof value === 'number' ? b.transferTripIds?.[-1 - value] : value;
  const timeUnit = b.timeResolution === 'second' ? 1 : 60;
  let maxServiceSeconds = 0;
  const pats = b.patterns.map((p, pi) => {
    const len = p.s.length, nt = p.t.length;
    const frequency = p.q?.length ? new Map(p.q.map(([i, duration, headway]) => [i, [duration, headway]])) : null;
    const arr = new Int32Array(nt * len), dep = new Int32Array(nt * len), mask = new Int32Array(nt);
    for (let t = 0; t < nt; t++) {
      const row = p.t[t]; mask[t] = parseInt(row[0], 16);
      let v = 0;
      for (let k = 0; k < 2 * len; k++) {
        v = k === 0 ? row[1] : v + row[1 + k];
        const seconds = v * timeUnit;
        (k & 1 ? dep : arr)[t * len + (k >> 1)] = seconds;
        maxServiceSeconds = Math.max(maxServiceSeconds, seconds + (frequency?.get(t)?.[0] || 0));
      }
    }
    return { id: pi, r: p.r, s: Int32Array.from(p.s), f: p.f ? Int32Array.from(p.f) : null, h: p.h || '', shapeId:p.g, directionId:p.d, along:p.a, tripIdentities:p.i, scopedTrips:b.transferTripIds ? p.j?.map(tripScope) : p.j, shapeBreaks:p.x, untimedStops:p.u, estimatedStops:p.e, frequency, timeResolution:b.timeResolution || 'minute', len, nt, arr, dep, mask };
  });
  const transfers = b.transferTripIds ? b.transfers.map(([a,z,type,min,from,to]) => [a,z,type,min,tripScope(from),tripScope(to)]) : b.transfers;
  const net = { ...indexNetwork(b, lng, lat, group, pats, transfers), maxServiceSeconds };
  if (streetLinks) addStreetLinks(net, streetLinks);
  return net;
}

function indexNetwork(b, lng, lat, group, pats, transferRows = b.transfers) {
  const n = lng.length, stationMembers = new Map();
  const at = Array.from({ length: n }, () => []);   /* stop → [pattern, position] pairs */
  pats.forEach((p) => { for (let i = 0; i < p.len; i++) at[p.s[i]].push(p.id, i); });
  /* a coarse grid for «stops near a point» (cell ≈ 0.01° ≈ 1.1 km) */
  const CELL = 0.01, grid = new Map();
  for (let i = 0; i < n; i++) {
    if (group[i] >= 0) {
      if (!stationMembers.has(group[i])) stationMembers.set(group[i], []);
      stationMembers.get(group[i]).push(i);
    }
    if (lat[i] === 0 && lng[i] === 0) continue;
    const k = Math.floor(lng[i] / CELL) + ',' + Math.floor(lat[i] / CELL);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(i);
  }
  const net = { b, n, lng, lat, group, pats, at, grid, CELL, stationMembers, transferRows, active: new Map(), foot: new Map() };
  if (transferRows?.length) net.transfers = indexGtfsTransfers(transferRows, group);
  if (b.pathways) net.pathways = indexPathways(b.pathways);
  return net;
}

function indexPathways(pathways, reversed = false) {
  const links = new Map();
  for (const [a, b, sec, m, estimated] of pathways.links) {
    const from = reversed ? b : a, to = reversed ? a : b;
    if (!links.has(from)) links.set(from, new Map());
    const old = links.get(from).get(to);
    if (!old || old[1] > sec || (old[1] === sec && old[2] > m)) {
      links.get(from).set(to, [to, sec, m, { walkBasis:'gtfs-pathway', estimated:!!estimated }]);
    }
  }
  const access = reversed ? pathways.egress : pathways.access;
  const egress = reversed ? pathways.access : pathways.egress;
  const exits = new Map();
  for (const [stop, ...portal] of egress) {
    if (!exits.has(stop)) exits.set(stop, []);
    exits.get(stop).push(portal);
  }
  return { links, controlled:new Set(pathways.controlled), access, egress, exits };
}

export function addStreetLinks(net, dataset) {
  if (dataset?.v !== 1 || dataset.id !== net.b.id || !Array.isArray(dataset.links)) return;
  const street = indexStreetLinks(net.b.stops, dataset);
  if (!street.edges.length) return;
  net.street = street;
  net.foot.clear();
  if (net.reverse) {
    net.reverse.street = streetIndex(street.edges, true);
    net.reverse.foot.clear();
  }
}

function indexStreetLinks(stops, dataset) {
  const positions = new Map(), edges = [];
  for (const [i, [, lat, lng]] of stops.entries()) {
    const key = lat + ':' + lng;
    if (!positions.has(key)) positions.set(key, []);
    positions.get(key).push(i);
  }
  for (const row of dataset.links) {
    if (!Array.isArray(row)) continue;
    const [aLat, aLng, bLat, bLng, m, coords] = row;
    const from = positions.get(aLat + ':' + aLng), to = positions.get(bLat + ':' + bLng);
    if (!from || !to || !(m >= 0) || !Array.isArray(coords) || !coords.length) continue;
    for (const a of from) for (const b of to) edges.push([a, b, m, coords]);
  }
  return streetIndex(edges);
}

function streetIndex(edges, reversed = false) {
  const index = new Map();
  for (const [a, b, m, coords] of edges) {
    const from = reversed ? b : a, to = reversed ? a : b;
    if (!index.has(from)) index.set(from, new Map());
    index.get(from).set(to, { m, coords:reversed ? coords.slice().reverse() : coords });
  }
  return { edges, index };
}

/** Join the topology of decoded feeds. Identities and calendar masks stay private
 * to their publisher. A date opts into the common-calendar window used by the
 * local-clock API; without a date, each feed supplies its own service days.
 */
export function mergeNetworks(sources, date) {
  if (sources.length < 2 || new Set(sources.map(({ id }) => id)).size !== sources.length) return null;
  const windows = sources.map(({ network }) => coverage(network, date ?? network.b.window.start));
  if (date != null && windows.some((window) => !window.covered)) return null;
  const starts = windows.map((w) => w.start).sort(), ends = windows.map((w) => w.end).sort();
  const start = date == null ? starts[0] : starts.at(-1);
  const end = date == null ? ends.at(-1) : ends[0];
  const days = Math.round((Date.parse(end) - Date.parse(start)) / (DAY * 1000)) + 1;
  const b = { window:{ start, days }, stops:[], routes:[], agencies:[], transfers:[] };
  const pathways = { links:[], controlled:[], access:[], egress:[] }, streets = [];
  const n = sources.reduce((sum, source) => sum + source.network.n, 0);
  const lng = new Float64Array(n), lat = new Float64Array(n), group = new Int32Array(n);
  const pats = [], patternSources = [], stopOffsets = new Map(), routeOffsets = new Map();
  const serviceWindows = new Map(sources.map(({ id, network }) => [id, network.b.window]));
  let groupOffset = 0;
  for (const [sourceIndex, { id, network }] of sources.entries()) {
    const stopOffset = b.stops.length, routeOffset = b.routes.length, agencyOffset = b.agencies.length;
    const tripScope = (value) => typeof value === 'string' ? sourceIndex + ':' + value : value;
    const scope = (value) => typeof value === 'number' ? routeOffset + value : tripScope(value);
    const endpoint = (value) => value >= 0 ? stopOffset + value : value - groupOffset;
    stopOffsets.set(id, stopOffset);
    routeOffsets.set(id, routeOffset);
    lng.set(network.lng, stopOffset);
    lat.set(network.lat, stopOffset);
    let groups = 0;
    for (const [s, stop] of network.b.stops.entries()) {
      const station = network.group[s];
      b.stops.push(stop);
      group[s + stopOffset] = station < 0 ? -1 : station + groupOffset;
      groups = Math.max(groups, station + 1);
    }
    for (const agency of network.b.agencies) b.agencies.push(agency);
    for (const [name, longName, mode, agency, ...style] of network.b.routes) {
      b.routes.push([name, longName, mode, agency + agencyOffset, ...style]);
    }
    for (const [from, to, type, minimum, fromScope, toScope] of network.transferRows || []) {
      b.transfers.push([endpoint(from), endpoint(to), type, minimum, scope(fromScope), scope(toScope)]);
    }
    for (const [a, b, m, coords] of network.street?.edges || []) streets.push([stopOffset + a, stopOffset + b, m, coords]);
    if (network.b.pathways) {
      const native = network.b.pathways;
      for (const [from, to, ...rest] of native.links) pathways.links.push([stopOffset + from, stopOffset + to, ...rest]);
      for (const field of ['access','egress']) {
        for (const [stop, ...rest] of native[field]) pathways[field].push([stop + stopOffset, ...rest]);
      }
      for (const stop of native.controlled) pathways.controlled.push(stop + stopOffset);
    }
    for (const pattern of network.pats) {
      patternSources.push({ id, pattern:pattern.id });
      pats.push({ ...pattern, id:pats.length, r:pattern.r + routeOffset,
        s:pattern.s.map((stop) => stop + stopOffset),
        scopedTrips:pattern.scopedTrips?.map(tripScope) });
    }
    groupOffset += groups;
  }
  if (pathways.controlled.length) b.pathways = pathways;
  return { ...indexNetwork(b, lng, lat, group, pats), patternSources, stopOffsets, routeOffsets, serviceWindows,
    maxServiceSeconds:Math.max(...sources.map(({ network }) => network.maxServiceSeconds)),
    ...(streets.length && { street:streetIndex(streets) }) };
}

/** the stops within `maxM` straight-line metres of a point, nearest first */
function stopsNear(net, x, y, maxM) {
  const out = [], cl = Math.max(0.2, Math.cos(y * Math.PI / 180));
  const dx = Math.ceil(maxM / (111320 * cl) / net.CELL), dy = Math.ceil(maxM / 111320 / net.CELL);
  const cx = Math.floor(x / net.CELL), cy = Math.floor(y / net.CELL);
  for (let i = -dx; i <= dx; i++) for (let j = -dy; j <= dy; j++) {
    const a = net.grid.get((cx + i) + ',' + (cy + j)); if (!a) continue;
    for (const s of a) { const d = hav(x, y, net.lng[s], net.lat[s]); if (d <= maxM) out.push({ stop: s, m: d }); }
  }
  return out.sort((p, q) => p.m - q.m);
}

/** is `date` (YYYY-MM-DD) inside the bundle's window? → { covered, index, start, end } */
export const TIMETABLE_INDEX_PATH = 'data/transit-timetable-index.json';

export function coverage(net, date) {
  return coverageWindow(net.b.window, date);
}

export function coverageWindow(w, date) {
  const s = Date.parse(w.start + 'T00:00:00Z'), d = Date.parse(date + 'T00:00:00Z');
  const end = new Date(s + (w.days - 1) * 864e5).toISOString().slice(0, 10);
  const index = Math.round((d - s) / 864e5);
  return { covered: Number.isFinite(index) && index >= 0 && index < w.days, index, start: w.start, end };
}

/** what a plan over this bundle may claim about live data — the single place that says «scheduled» */
export function planBasis(net) {
  const rt = net.b.realtime || null;
  return rt ? { basis: 'scheduled+realtime', realtime: true, realtimeSource: rt }
    : { basis: 'scheduled', realtime: false, realtimeSource: null };
}

export function fifoGroups(trips, canFollow) {
  const groups = [];
  for (const trip of trips) {
    let group = groups.find((g) => canFollow(g[g.length - 1], trip));
    if (!group) { group = []; groups.push(group); }
    group.push(trip);
  }
  return groups;
}

// The local-clock API accepts wall-date seconds without a time zone. Adjacent
// operating days let it see overnight rides on either side of that date.
function localServiceDays(net, date) {
  const midnight = Date.parse(date + 'T00:00:00Z');
  const windows = net.serviceWindows || new Map([[null, net.b.window]]);
  const previous = Math.max(1, Math.floor(net.maxServiceSeconds / DAY));
  const surroundingDates = Array.from({ length:previous + 2 }, (_, i) => (i - previous) * DAY).flatMap((offset) => {
    const date = new Date(midnight + offset * 1000).toISOString().slice(0, 10);
    return coverage(net, date).covered ? [{ offset, date }] : [];
  });
  return new Map([...windows].map(([id, window]) => [id, surroundingDates.flatMap(({ offset, date }) => {
    const day = coverageWindow(window, date);
    return day.covered ? [{ index:day.index, offset, date }] : [];
  })]));
}

// Each run retains the published date of its calendar bit. Offsets place the
// runs on the shared timeline before sorting; reversing the search only negates
// those offsets and reverses the stop times and directions.
function activeTrips(net, serviceDays) {
  const key = JSON.stringify([...serviceDays]);
  let c = net.active.get(key); if (c) return c;
  const onlyDays = net.patternSources ? null : serviceDays.values().next().value;
  c = net.pats.map((p) => {
    const days = onlyDays || serviceDays.get(net.patternSources?.[p.id]?.id) || [];
    const l = [], frequency = [];
    for (const { index, offset, date } of days) {
      const seconds = net.reversed ? -offset : offset, bit = 1 << index;
      for (let t = 0; t < p.nt; t++) if (p.mask[t] & bit) {
        if (p.frequency?.has(t)) frequency.push([[t, seconds, date]]);
        else l.push([t, seconds, date]);
      }
    }
    l.sort((a, b) => (p.dep[a[0] * p.len] + a[1]) - (p.dep[b[0] * p.len] + b[1]));
    const scheduled = fifoGroups(l, ([a, aOff], [b, bOff]) => {
      if (p.scopedTrips?.[a] !== p.scopedTrips?.[b]) return false;
      for (let i = 0; i < p.len; i++) {
        if (p.arr[a*p.len+i] + aOff > p.arr[b*p.len+i] + bOff ||
            p.dep[a*p.len+i] + aOff > p.dep[b*p.len+i] + bOff) return false;
      }
      return true;
    });
    return scheduled.concat(frequency);
  });
  net.active.set(key, c); return c;
}

function streetPlatform(net, stop) {
  return !net.pathways?.controlled.has(stop);
}

function closedStationLink(net, a, b) {
  return a !== b && net.group[a] >= 0 && net.group[a] === net.group[b] &&
    (!streetPlatform(net, a) || !streetPlatform(net, b)) && !net.pathways.links.get(a)?.has(b);
}

function footLinks(net, s, model) {
  const key = s + (model === BIKE ? 'b' : 'w'); let c = net.foot.get(key); if (c) return c;
  const published = net.pathways?.links.get(s);
  c = [...(published?.values() || [])];
  if (streetPlatform(net, s)) {
    for (const o of stopsNear(net, net.lng[s], net.lat[s], model.maxTransferM)) {
      if (o.stop === s || !streetPlatform(net, o.stop) || published?.has(o.stop)) continue;
      c.push([o.stop, Math.max(model.minTransferS, Math.round(o.m * model.detour / model.speedMps)), o.m]);
    }
    /* Sibling platforms can connect beyond the grid when the station has no published pathways. */
    for (const o of net.stationMembers.get(net.group[s]) || []) {
      if (o !== s && streetPlatform(net, o) && !c.some((x) => x[0] === o)) c.push([o, model.minTransferS, hav(net.lng[s], net.lat[s], net.lng[o], net.lat[o])]);
    }
  }
  if (net.pathways) {
    const controlled = !streetPlatform(net, s);
    const exits = controlled ? net.pathways.exits.get(s) || [] : [[net.lng[s], net.lat[s], 0, 0]];
    const portalLinks = new Map();
    const offer = (to, outsideM, insideS, insideM) => {
      if (to === s || published?.has(to) || closedStationLink(net, s, to) || outsideM > model.maxTransferM) return;
      const sec = insideS + Math.max(model.minTransferS, Math.ceil(outsideM * model.detour / model.speedMps));
      if (!portalLinks.has(to) || portalLinks.get(to)[1] > sec) {
        portalLinks.set(to, [to, sec, outsideM + insideM, { walkBasis:'gtfs-pathway', estimated:true }]);
      }
    };
    for (const [lng, lat, exitSec, exitM] of exits) {
      for (const [to, x, y, entrySec, entryM] of net.pathways.access) {
        offer(to, hav(lng, lat, x, y), exitSec + entrySec, exitM + entryM);
      }
      if (controlled) for (const { stop:to, m } of stopsNear(net, lng, lat, model.maxTransferM)) {
        if (streetPlatform(net, to)) offer(to, m, exitSec, exitM);
      }
    }
    for (const row of portalLinks.values()) c.push(row);
  }
  if (model === WALK) {
    const mapped = net.street?.index.get(s);
    if (mapped) c = c.map((row) => {
      const [to,,, pathway] = row, route = mapped.get(to);
      if (pathway || !route) return row;
      const coords = [[net.lng[s], net.lat[s]], ...route.coords, [net.lng[to], net.lat[to]]];
      return [to, Math.max(model.minTransferS, Math.ceil(route.m / model.speedMps)), route.m,
        { walkBasis:'osm-foot-network', estimated:true, coords }];
    });
  }
  net.foot.set(key, c); return c;
}

function transferLinks(net, stop, model) {
  const inferred = footLinks(net, stop, model);
  if (!net.transfers.links.has(stop)) return [[stop, 0, 0], ...inferred];
  const known = new Set([stop, ...inferred.map(([to]) => to)]);
  const links = [[stop, 0, 0], ...inferred];
  for (const to of net.transfers.links.get(stop).keys()) {
    if (!known.has(to) && !closedStationLink(net, stop, to)) links.push([to, Infinity, hav(net.lng[stop], net.lat[stop], net.lng[to], net.lat[to])]);
  }
  return links;
}

function transferScope(net, stop, route, trip) {
  const scopes = net.transfers.scopes.get(stop);
  return scopes?.has(trip) ? trip : scopes?.has(route) ? route : null;
}

function boardingOption(net, labels, to, route, trip) {
  let ready = INF, before = null;
  for (const label of labels?.values() || []) {
    const { seconds, origin, from, ride, estimated, metres, detail } = label;
    if (origin == null) {
      if (seconds < ready) { ready = seconds; before = label.how; }
      continue;
    }
    const incoming = net.pats[ride.pat];
    const rule = gtfsTransferSeconds(net.transfers, origin, to, incoming.r, incoming.scopedTrips?.[ride.trip], route, trip, estimated);
    const sec = detail ? Math.max(estimated, rule) : rule;
    if (seconds + sec >= ready) continue;
    ready = seconds + sec;
    before = origin === to ? ride : { kind:'foot', fromNode:from, sec, m:metres, ride, estimated:sec === estimated, ...detail };
    if (origin === to && sec && sec !== estimated) before = { kind:'foot', fromNode:from, sec, m:0, ride, estimated:false };
  }
  return { ready, before };
}

// An unscheduled service is modeled with half a published headway of wait.
// Each window is independent so overtaking between patterns still works.
function frequencyBoard(p, run, position, ready, reversed) {
  const [trip, off, serviceDate] = run;
  const [duration, headway] = p.frequency.get(trip);
  const wait = Math.ceil(headway / 2);
  const earliest = off - (reversed ? duration - 1 : 0);
  const delta = Math.max(0, ready + wait - (p.dep[trip * p.len + position] + earliest));
  if (delta >= duration) return null;
  return { trip, off:earliest + delta, serviceDate, frequency:{ duration, headway, wait, serviceOffset:reversed ? -off : off } };
}

function rideConditions(p, from, to) {
  const pickupType = gtfsPickup(p.f?.[from] || 0), dropOffType = gtfsDropOff(p.f?.[to] || 0);
  return { pickupType, dropOffType, boarding:gtfsPassengerStatus(pickupType), alighting:gtfsPassengerStatus(dropOffType),
    boardingArrangement:gtfsArrangement(pickupType), alightingArrangement:gtfsArrangement(dropOffType) };
}

function frequencyDetails(p, from, trip, data) {
  const start = p.dep[trip * p.len + from] + data.serviceOffset;
  return { start, end:start + data.duration, headwaySeconds:data.headway, waitSeconds:data.wait, waitModel:'half-headway' };
}

/* ── the search ──────────────────────────────────────────────────────────────────────────────── */
function search(net, serviceDays, access, departS, opt) {
  const K = opt.maxRides || 6, model = opt.model || WALK, cutoff = opt.cutoff == null ? INF : opt.cutoff;
  const act = activeTrips(net, serviceDays), n = net.n;
  const waypoints = opt.waypoints || [], stages = waypoints.length + 1;
  // An arrival only dominates others that have already visited the same ordered waypoint prefix.
  const stateCount = stages * n;
  const node = (stage, stop) => stage * n + stop;
  const advance = (stage, stop) => waypoints[stage]?.has(stop) ? stage + 1 : stage;
  const best = new Float64Array(stateCount).fill(INF);
  const rounds = [];
  const transfers = net.transfers;
  const bestScopedRide = new Map();
  let labels = transfers ? new Map() : null;
  const arr0 = new Float64Array(stateCount).fill(INF), how0 = new Array(stateCount).fill(null);
  let marked = new Set();
  for (const a of access) {
    const at = node(advance(0, a.stop), a.stop), t = departS + a.sec;
    if (t < arr0[at] && t <= cutoff) {
      arr0[at] = t; best[at] = t;
      how0[at] = { ...a, kind:'access' };
      labels?.set(at, new Map([[null, { seconds:t, how:how0[at] }]]));
      marked.add(at);
    }
  }
  rounds.push({ arr: arr0, how: how0 });

  // An earlier arrival on foot can board a vehicle, but cannot stand in for
  // alighting one when choosing an endpoint or starting a transfer walk.
  const bestRide = new Float64Array(stateCount).fill(INF);
  let bestDestination = INF;
  for (let k = 1; k <= K && marked.size; k++) {
    const prev = rounds[k - 1].arr, arr = new Float64Array(stateCount).fill(INF), how = new Array(stateCount).fill(null);
    const Q = new Map();
    for (const at of marked) {
      const pr = net.at[at % n];
      for (let q = 0; q < pr.length; q += 2) {
        const p = pr[q], pos = pr[q + 1], e = Q.get(p);
        if (e === undefined || pos < e) Q.set(p, pos);
      }
    }
    const rides = new Map(), newMarked = new Set();
    const nextLabels = transfers ? new Map() : null;
    let destination = null;
    for (const [pid, pos] of Q) {
      const p = net.pats[pid];
      if ((opt.allowedRoutes && !opt.allowedRoutes.has(p.r)) || (opt.publishedOnly && !p.along)) continue;
      for (const list of act[pid]) {
        const onboard = new Array(stages).fill(null);
        const tripScope = p.scopedTrips?.[list[0][0]];
        const frequency = p.frequency?.has(list[0][0]);
        for (let i = pos; i < p.len; i++) {
          const stop = p.s[i];
          if (opt.publishedOnly && p.shapeBreaks?.[i]) { onboard.fill(null); continue; }
          // A through ride visits a timed stop even if the rider need not alight or board there.
          // Descending order ensures that one stop occurrence can advance at most one waypoint.
          for (let stage = stages - 2; stage >= 0; stage--) {
            const ride = onboard[stage];
            if (!ride || advance(stage, stop) === stage) continue;
            const ahead = onboard[stage + 1];
            if (!ahead || ride.index < ahead.index || (frequency && ride.off < ahead.off)) onboard[stage + 1] = ride;
            onboard[stage] = null;
          }
          const flags = p.f?.[i] || 0;
          for (let stage = 0; stage < stages; stage++) {
            const at = node(stage, stop), current = onboard[stage];
            if (current && !(flags & 2)) {
              const t = p.arr[current.trip * p.len + i] + current.off;
              const scope = transfers && transferScope(net, stop, p.r, tripScope);
              const key = transfers ? JSON.stringify([at, scope]) : at;
              const prior = transfers ? bestScopedRide.get(key) ?? INF : bestRide[at];
              if (t < prior && t < bestDestination && t <= cutoff) {
                const ride = { kind:'ride', pat:pid, trip:current.trip, off:current.off, serviceDate:current.serviceDate,
                  from:current.boardAt, to:i, fromNode:current.fromNode, before:current.before, frequency:current.frequency };
                if (transfers) bestScopedRide.set(key, t);
                bestRide[at] = Math.min(bestRide[at], t);
                rides.set(key, { at, t, ride, scope });
                if (t < best[at]) { arr[at] = t; best[at] = t; how[at] = ride; newMarked.add(at); }
                const exit = stage === stages - 1 && opt.egress?.get(stop);
                if (exit && t + exit.sec < bestDestination) {
                  bestDestination = t + exit.sec;
                  destination = { at, arrive:bestDestination, ride };
                }
              }
            }
            if (flags & 1) continue;
            const option = transfers && boardingOption(net, labels.get(at), stop, p.r, tripScope);
            const ready = transfers ? option.ready : prev[at];
            if (ready < INF) {
              const before = transfers ? option.before : rounds[k - 1].how[at];
              if (frequency) {
                const run = frequencyBoard(p, list[0], i, ready, net.reversed);
                if (run && (!current || run.off < current.off)) {
                  onboard[stage] = { ...run, index:0, boardAt:i, fromNode:at, before };
                }
                continue;
              }
              // A FIFO group is sorted at every platform. A ride already on board bounds the search.
              let lo = 0, hi = current?.index ?? list.length;
              if (lo === hi || (current && ready > p.dep[current.trip * p.len + i] + current.off)) continue;
              while (lo < hi) {
                const mid = (lo + hi) >> 1;
                if (p.dep[list[mid][0] * p.len + i] + list[mid][1] < ready) lo = mid + 1;
                else hi = mid;
              }
              if (lo < (current?.index ?? list.length)) {
                const [trip, off, serviceDate] = list[lo];
                onboard[stage] = { index:lo, trip, off, serviceDate, boardAt:i, fromNode:at, before };
              }
            }
          }
        }
      }
    }
    for (const { at, t:arrival, ride, scope } of rides.values()) {
      const stage = Math.floor(at / n), stop = at % n;
      const links = transfers ? transferLinks(net, stop, model) : footLinks(net, stop, model);
      for (const [o, sec, m, detail] of links) {
        const t = arrival + sec, target = o === stop ? at : node(advance(stage, o), o);
        if (transfers) {
          if (!nextLabels.has(target)) nextLabels.set(target, new Map());
          nextLabels.get(target).set(JSON.stringify([stop, scope]), { origin:stop, from:at, seconds:arrival, estimated:sec, metres:m, ride, detail });
          newMarked.add(target);
        }
        // Arrive within walking range even when continuing from that platform is prohibited.
        if (t < best[target] && t <= cutoff && t < bestDestination) {
          arr[target] = t; best[target] = t;
          how[target] = { kind:'foot', fromNode:at, sec, m, ride, ...detail };
          newMarked.add(target);
        }
      }
    }
    rounds.push({ arr, how, destination });
    marked = newMarked;
    labels = nextLabels;
  }
  return rounds;
}


function accessList(net, p, model, maxM, leaving = false) {
  const limit = Math.min(maxM ?? model.maxAccessM, model.maxAccessM);
  const seconds = (m) => Math.round(m * model.detour / model.speedMps);
  const direct = stopsNear(net, p.lng, p.lat, limit).filter((o) => streetPlatform(net, o.stop))
    .map((o) => ({ ...o, sec:seconds(o.m) }));
  if (!net.pathways) return direct;
  const best = new Map(direct.map((o) => [o.stop, o]));
  for (const [stop, lng, lat, sec, m] of net.pathways[leaving ? 'egress' : 'access']) {
    const approach = hav(p.lng, p.lat, lng, lat);
    if (approach + m > limit) continue;
    const total = seconds(approach) + sec;
    if (best.has(stop) && best.get(stop).sec <= total) continue;
    best.set(stop, { stop, m:approach + m, sec:total, walkBasis:'gtfs-pathway' });
  }
  return [...best.values()];
}

function waypointStops(net, point, model, maxM) {
  const nearby = stopsNear(net, point.lng, point.lat, Math.min(maxM ?? model.maxAccessM, model.maxAccessM));
  if (!nearby.length) return new Set();
  const nearest = nearby[0].stop, group = net.group[nearest], name = net.b.stops[nearest][0];
  // The nearest station defines the waypoint. A different station within walking distance
  // cannot count as a through visit. Match sibling platforms when the feed identifies them.
  return new Set(nearby.flatMap(({ stop }) => (stop === nearest ||
    (group >= 0 ? net.group[stop] === group : net.group[stop] < 0 && net.b.stops[stop][0] === name)) ? [stop] : []));
}

function legsOf(net, rounds, k, at, ride) {
  const legs = [];
  let state = at, kk = k;
  for (let guard = 0; guard < 200; guard++) {
    const h = ride || rounds[kk].how[state];
    ride = null;
    if (!h || h.kind === 'access') break;
    const stop = state % net.n, fromStop = h.fromNode % net.n;
    state = h.fromNode;
    if (h.kind === 'foot') {
      legs.unshift({ type:'transfer', fromStop, toStop:stop, sec:h.sec, m:Math.round(h.m), estimated:h.estimated ?? true, walkBasis:h.walkBasis, coords:h.coords });
      ride = h.ride;
      continue;
    }
    const p = net.pats[h.pat];
    legs.unshift({ type:'ride', pattern:h.pat, trip:h.trip, offset:h.off, serviceDate:h.serviceDate, fromIndex:h.from, toIndex:h.to,
      route:p.r, headsign:p.h, fromStop, toStop:stop, depart:p.dep[h.trip * p.len + h.from] + h.off, arrive:p.arr[h.trip * p.len + h.to] + h.off,
      stops:Array.from(p.s.subarray(h.from, h.to + 1)),
      times:Array.from({ length:h.to - h.from + 1 }, (_, q) => p.arr[h.trip * p.len + h.from + q] + h.off),
      departures:Array.from({ length:h.to - h.from + 1 }, (_, q) => p.dep[h.trip * p.len + h.from + q] + h.off),
      ...rideConditions(p, h.from, h.to), timeResolution:p.timeResolution,
      ...(h.frequency && { frequency:net.reversed ? h.frequency : frequencyDetails(p, h.from, h.trip, h.frequency) }) });
    ride = h.before;
    if (--kk < 0) break;
  }
  return { legs, first:state };
}


// Reflect search time t as DAY - t and swap arrival and departure at each stop.
function reverseNetwork(net) {
  if (net.reverse) return net.reverse;
  const pats = net.pats.map((p) => {
    const arr = new Int32Array(p.arr.length), dep = new Int32Array(arr.length);
    for (let t = 0; t < p.nt; t++) for (let i = 0; i < p.len; i++) {
      const k = t * p.len + i, other = t * p.len + p.len - 1 - i;
      arr[k] = DAY - p.dep[other]; dep[k] = DAY - p.arr[other];
    }
    return { ...p, s: p.s.slice().reverse(), shapeBreaks:p.shapeBreaks?.slice().reverse(), f: p.f && p.f.slice().reverse().map((v) => encodeGtfsAccess(gtfsDropOff(v), gtfsPickup(v))), arr, dep };
  });
  const at = net.at.map((pairs) => pairs.map((v, i) => i % 2 ? pats[pairs[i - 1]].len - 1 - v : v));
  net.reverse = { ...net, pats, at, reversed:true, active:new Map(), foot:new Map(),
    ...(net.pathways && { pathways:indexPathways(net.b.pathways, true) }),
    ...(net.street && { street:streetIndex(net.street.edges, true) }),
    ...(net.transfers && { transfers:indexGtfsTransfers(net.transferRows, net.group, true) }) };
  return net.reverse;
}

function forwardJourney(net, journey) {
  const legs = journey.legs.slice().reverse().map((l) => {
    if (l.type === 'access') return { type: 'egress', fromStop: l.toStop, m: l.m, sec: l.sec, estimated:true, mode:l.mode, walkBasis:l.walkBasis };
    if (l.type === 'egress') return { type: 'access', toStop: l.fromStop, m: l.m, sec: l.sec, estimated:true, mode:l.mode, walkBasis:l.walkBasis };
    if (l.type === 'transfer') return { ...l, fromStop:l.toStop, toStop:l.fromStop, coords:l.coords?.slice().reverse() };
    const p = net.pats[l.pattern], fromIndex = p.len - 1 - l.toIndex, toIndex = p.len - 1 - l.fromIndex;
    return { ...l, fromIndex, toIndex, offset: -l.offset, fromStop: l.toStop, toStop: l.fromStop,
      depart: DAY - l.arrive, arrive: DAY - l.depart, stops: l.stops.slice().reverse(),
      ...rideConditions(p, fromIndex, toIndex),
      ...(l.frequency && { frequency:frequencyDetails(p, fromIndex, l.trip, l.frequency) }),
      times:Array.from({ length:toIndex - fromIndex + 1 }, (_, i) => p.arr[l.trip*p.len+fromIndex+i] - l.offset),
      departures:Array.from({ length:toIndex - fromIndex + 1 }, (_, i) => p.dep[l.trip*p.len+fromIndex+i] - l.offset) };
  });
  const lastRide = legs.findLastIndex((l) => l.type === 'ride');
  const arrive = legs.slice(lastRide + 1).reduce((time, leg) => time + leg.sec, legs[lastRide].arrive);
  return { ...journey, legs, depart: DAY - journey.arrive, arrive, durationS: arrive - (DAY - journey.arrive) };
}

function outsideWindow(net, q) {
  if (q.serviceDays) return null;
  const { covered, start, end } = coverage(net, q.date);
  return covered ? null : { ok:false, reason:'date-outside-window', window:{ start, end }, ...planBasis(net) };
}

/** The Pareto-best journeys between two points. With serviceDays, depart and the
 * returned times are on the shared clock instead of relative to the wall date.
 */
export function plan(net, q) {
  const model = MODELS[q.mode || 'walk'] || WALK;
  const outside = outsideWindow(net, q);
  if (outside) return outside;
  const serviceDays = q.serviceDays || localServiceDays(net, q.date);
  if (q.arriveBy) {
    const r = plan(reverseNetwork(net), { ...q, serviceDays, from:q.to, to:q.from, via:q.via?.slice().reverse(), depart:DAY-q.depart, arriveBy:false });
    return { ...r, journeys:r.journeys?.map((j) => forwardJourney(net, j)),
      ...(r.waypointIndex == null ? {} : { waypointIndex:q.via.length - 1 - r.waypointIndex }),
      reason: r.reason === 'no-stop-near-origin' ? 'no-stop-near-destination' : r.reason === 'no-stop-near-destination' ? 'no-stop-near-origin' : r.reason };
  }
  const departS = q.depart | 0;
  const acc = accessList(net, q.from, model, q.maxWalkM), egr = accessList(net, q.to, model, q.maxWalkM, true);
  if (!acc.length || !egr.length) return { ok: false, reason: acc.length ? 'no-stop-near-destination' : 'no-stop-near-origin', ...planBasis(net) };
  const waypoints = (q.via || []).map((p) => waypointStops(net, p, model, q.maxWalkM));
  const missing = waypoints.findIndex((points) => !points.size);
  if (missing >= 0) return { ok:false, reason:'no-stop-near-waypoint', waypointIndex:missing, ...planBasis(net) };
  const egrSec = new Map(egr.map((e) => [e.stop, e]));
  const rounds = search(net, serviceDays, acc, departS, { model, allowedRoutes: q.allowedRoutes, maxRides: q.maxRides || 6,
    cutoff: departS + (q.maxDurationS || 8 * 3600), egress:egrSec, waypoints, publishedOnly:q.publishedOnly });
  const journeys = [];
  for (let k = 1; k < rounds.length; k++) {
    if (!rounds[k].destination) continue;
    const { at, arrive:bt, ride } = rounds[k].destination;
    const { legs, first } = legsOf(net, rounds, k, at, ride);
    const firstStop = first % net.n, bs = at % net.n;
    const a = rounds[0].how[first]; const e = egrSec.get(bs);
    if (!a) continue;
    const rideLegs = legs.filter((l) => l.type === 'ride');
    journeys.push({ rides: rideLegs.length, transfers: Math.max(0, rideLegs.length - 1), depart: departS, arrive: bt,
      durationS: bt - departS,
      legs: [{ type: 'access', toStop: firstStop, m: Math.round(a.m), sec: a.sec, estimated:true, walkBasis:a.walkBasis, mode:q.mode || 'walk' }, ...legs, { type: 'egress', fromStop: bs, m: Math.round(e.m), sec: e.sec, estimated:true, walkBasis:e.walkBasis, mode: q.mode || 'walk' }] });
  }
  /* the on-foot-only option, when the two points are close */
  const direct = hav(q.from.lng, q.from.lat, q.to.lng, q.to.lat);
  const directS = Math.round(direct * model.detour / model.speedMps);
  const out = { ok: journeys.length > 0, ...planBasis(net), walkModel: { speedMps: model.speedMps, detour: model.detour, kind: 'straight-line estimate' }, date:q.date, journeys, ...(waypoints.length ? {} : { direct:{ m:Math.round(direct), sec:directS, mode:q.mode || 'walk', estimated:true } }) };
  if (!journeys.length) out.reason = 'no-journey';
  return out;
}

function reachEvidence(net, label) {
  const passengerConditions = new Set();
  let frequencyDependent = false, mappedTransfer = false;
  for (let h = label; h && h.kind !== 'access'; h = h.kind === 'foot' ? h.ride : h.before) {
    if (h.kind === 'foot') {
      if (h.walkBasis === 'osm-foot-network') mappedTransfer = true;
      continue;
    }
    const p = net.pats[h.pat];
    const { boardingArrangement, alightingArrangement } = rideConditions(p, h.from, h.to);
    if (alightingArrangement) passengerConditions.add(alightingArrangement);
    if (boardingArrangement) passengerConditions.add(boardingArrangement);
    if (h.frequency) frequencyDependent = true;
  }
  return { ...(passengerConditions.size && { passengerConditions:[...passengerConditions].reverse() }),
    ...(frequencyDependent && { frequencyDependent }), ...(mappedTransfer && { mappedTransfer }) };
}

/** every stop reachable within a budget, with the minutes it took and the radius still walkable from it */
export function reach(net, q) {
  const model = MODELS[q.mode || 'walk'] || WALK;
  const outside = outsideWindow(net, q);
  if (outside) return outside;
  const departS = q.depart | 0, budget = Math.max(60, (q.budgetMin || 30) * 60);
  const acc = accessList(net, q.origin, model, q.maxWalkM);
  const serviceDays = q.serviceDays || localServiceDays(net, q.date);
  const rounds = search(net, serviceDays, acc, departS, { model, maxRides:q.maxRides || 6, cutoff:departS + budget,
    allowedRoutes:q.allowedRoutes, publishedOnly:q.publishedOnly });
  const bestT = new Float64Array(net.n).fill(INF), rideK = new Int32Array(net.n).fill(-1);
  rounds.forEach((r, k) => { for (let s = 0; s < net.n; s++) if (r.arr[s] < bestT[s]) { bestT[s] = r.arr[s]; rideK[s] = k; } });
  const maxWalk = Math.min(q.maxWalkM ?? model.maxAccessM, model.maxAccessM);
  const stops = [], exits = new Map();
  for (const [stop, lng, lat, sec, m] of net.pathways?.egress || []) {
    if (m <= maxWalk) {
      if (!exits.has(stop)) exits.set(stop, []);
      exits.get(stop).push({ lng, lat, sec, m });
    }
  }
  for (let s = 0; s < net.n; s++) {
    if (bestT[s] >= INF) continue;
    const t = bestT[s] - departS, left = budget - t;
    const radius = Math.min(maxWalk, Math.max(0, left) * model.speedMps / model.detour);
    stops.push({ stop: s, name: net.b.stops[s][0], lng: net.lng[s], lat: net.lat[s], min: t / 60, rides: Math.max(0, rideK[s]),
      radiusM:streetPlatform(net, s) ? Math.round(radius) : 0,
      ...(streetPlatform(net, s) ? {} : { walkExits:exits.get(s) || [] }), ...reachEvidence(net, rounds[rideK[s]].how[s]) });
  }
  const own = Math.min(maxWalk, budget * model.speedMps / model.detour);
  return { ok: stops.length > 0, ...planBasis(net), walkModel: { speedMps: model.speedMps, detour: model.detour, kind: 'straight-line estimate' }, date: q.date, budgetMin: budget / 60, origin: { lng: q.origin.lng, lat: q.origin.lat, walkRadiusM: Math.round(own) }, stops, reason: stops.length ? undefined : 'no-stop-near-origin' };
}

/** a regular polygon ring around a point (metres), closed */
export function circleRing(lng, lat, r, n) {
  const N = n || 20, cl = Math.cos(lat * Math.PI / 180) || 1e-6, ring = [];
  for (let i = 0; i < N; i++) { const a = (i / N) * 2 * Math.PI; ring.push([+(lng + Math.cos(a) * r / (111320 * cl)).toFixed(6), +(lat + Math.sin(a) * r / 110574).toFixed(6)]); }
  ring.push(ring[0]); return ring;
}

/** nested reach bands: for each minute budget B ≤ the search budget, the circles that union into «reachable within B» */
export function bandCircles(res, bandMin, thin) {
  const model = MODELS[res.mode] || WALK;
  const cut = thin || 120, cells = new Map(); const out = [];
  const add = (lng, lat, r) => { if (r < 30) return; const k = Math.round(lng / (cut / 111320 / Math.max(0.2, Math.cos(lat * Math.PI / 180)))) + ',' + Math.round(lat / (cut / 110574)); const e = cells.get(k); if (!e || e.r < r) cells.set(k, { lng, lat, r }); };
  add(res.origin.lng, res.origin.lat, Math.min(res.origin.walkRadiusM, bandMin * 60 * model.speedMps / model.detour));
  for (const s of res.stops) {
    const left = bandMin - s.min;
    if (left <= 0) continue;
    if (!s.walkExits) add(s.lng, s.lat, Math.min(res.origin.walkRadiusM, left * 60 * model.speedMps / model.detour));
    else for (const exit of s.walkExits) {
      const afterExit = (left * 60 - exit.sec) * model.speedMps / model.detour;
      add(exit.lng, exit.lat, Math.min(res.origin.walkRadiusM - exit.m, afterExit));
    }
  }
  cells.forEach((v) => out.push(v)); return out;
}
