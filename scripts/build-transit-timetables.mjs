#!/usr/bin/env node
/* ============================================================================
 *  IntMap · scripts/build-transit-timetables.mjs — GTFS TIMETABLES → data/transit-<id>.json
 * ----------------------------------------------------------------------------
 *  Compiles a publisher's GTFS archive into the compact bundle js/transit-raptor.js plans over, for
 *  the feeds in js/transit-feeds.js (each of whose licence permits commercial use — the registry
 *  refuses to build any other).
 *
 *    node scripts/build-transit-timetables.mjs --feed lu            fetch the publisher's archive, compile, write
 *    node scripts/build-transit-timetables.mjs --feed lu --zip f.zip  the same from a local archive
 *    node scripts/build-transit-timetables.mjs --list               the registry and what is built
 *
 *  ══ WHAT A BUNDLE KEEPS, AND WHAT IT DOES NOT ═════════════════════════════════════════════════
 *   · a WINDOW of up to 14 days from the day it is built (`window.start`, `window.days`): every trip
 *     carries a day mask over that window, so a plan for any date in it is exact, and a plan for a
 *     date outside it is refused (transit-raptor.js `coverage`) — never answered from a «typical day».
 *   · second-resolution arrivals and departures as deltas, and each stop's boarding conditions.
 *   · exact headways expand into dated schedules. Non-exact headways retain their operating windows.
 *   · one published shape per shape_id, with stop positions checked in the order the trip runs.
 *   · no fares, no real-time. `realtime` is null and the bundle says «scheduled» in every plan.
 *
 *  ⚠ NOT IN `npm test` (it fetches). tests/transit-timetable-checks.test.mjs validates the committed
 *  bundle and runs the planner over it.
 * ==========================================================================*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { fifoGroups, TIMETABLE_INDEX_PATH } from '../js/transit-raptor.js';
import { compilePathways } from './lib/transit-gtfs-pathways.mjs';
import { gtfsStopTimes, gtfsAccessCode, encodeGtfsAccess, gtfsFrequencyWindow } from '../js/transit-gtfs-schedule.js';
import { gtfsRouteType, gtfsShapePoint, normalizeGtfsShape, alignGtfsStops, transitPackPath } from '../js/transit-gtfs-shapes.js';
import { records } from './lib/zip-lines.mjs';
import { fetchChecked, USER_AGENT } from './lib/upstream.mjs';
import { FEEDS, FEED_ROWS, feedById, licenceAllowsCommercial } from '../js/transit-feeds.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const WINDOW_DAYS = 14;
const dir = (id) => 'data/transit-' + id + '.json';

/* ⚠ 出自は値である（check:datagov が実行せずに読む）。上流が述べることだけを書く。
   One record per feed, DERIVED from the registry row (js/transit-feeds.js FEED_ROWS — pure data, so the
   gate can bind it without running this file): the publisher, licence, credit and the measured rhythm are
   stated once, there. `paidBy` is the js/reference-data.js row that carries the credit — its `n` is this
   same sentence. */
export const GOVERNANCE = (() => {
  const out = {
    'data/transit-timetable-index.json': {
      publisher: 'IntMap',
      licence: 'IntMap Personal & Research Use License',
      licenceUrl: 'https://github.com/rwmqx7dwb5-arch/IntMap/blob/main/LICENSE',
      cadence: 'P3D',
      cadenceBasis: {
        kind: 'derived',
        observed: 'The index records the distribution window assigned by IntMap to each shipped timetable, and is written whenever those bundles refresh (every three days).',
        expires: 'if the timetable refresh schedule changes',
        canon: 'scripts/build-transit-timetables.mjs writeCoverageIndex',
      },
      schema: 'v1 per-feed windows {start, days} copied from the shipped timetable bundle headers, with no timetable rows',
      builtBy: 'scripts/build-transit-timetables.mjs',
    },
  };
  for (const f of FEED_ROWS) {
    const paidBy = 'Timetables — ' + f.credit.publisher + ', ' + f.credit.licence + ', ' + f.credit.via;
    const credited = f.licence.spdx !== 'CC0-1.0';
    const r = f.resolve;
    const host = (u) => u.replace(/^https?:\/\//, '').split('/')[0];
    const how = r.kind === 'udata' ? 'one dataset-API request (' + host(r.api) + ') and one archive download, no key; the dataset licence is re-read and the build refuses any change from ' + r.licence
      : r.kind === 'gtfs-data.jp' ? 'one feed-API request (' + host(r.api) + ') and one archive download, no key; the feed licence is re-read and the build refuses any change from ' + r.licence
        : 'one read of ' + r.page + ' and one archive download (' + host(r.url) + '), no key; the build refuses to run when the page no longer states «' + r.states + '»';
    out['data/transit-' + f.id + '.json'] = {   /* spelled here, not via dir(): the gate binds only literal constants */
      upstreams: [
        { publisher: f.publisher, url: f.source, licence: f.licence.spdx, licenceUrl: f.licence.url, attribution: credited, creditRequired: credited,
          fields: 'GTFS agency, routes, trips, stop_times, stops, shapes, calendar, calendar_dates, transfers, frequencies, pathways — compiled to second-resolution patterns over a 14-day window',
          paidBy },
      ],
      publisher: f.publisher, url: f.source,
      licence: f.credit.licence, licenceUrl: f.licence.url, attribution: credited,
      paidBy,
      cadence: 'P3D',
      cadenceBasis: {
        kind: 'measured',
        observed: f.published + '. The bundle holds a 14-day window (WINDOW_DAYS), so it is rebuilt every three days: the window never has fewer than 11 days left, and a date beyond it is refused (js/transit-raptor.js coverage)',
        expires: 'if the publisher moves to a different schedule, or WINDOW_DAYS changes',
        canon: 'scripts/build-transit-timetables.mjs WINDOW_DAYS',
      },
      autoRefresh: how + '; the archive must contain a calendar covering a day from today on, and nothing is written when any of that fails',
      /* dates and counts are written IN the bundle by the build that measured them (generatedAt, asOf, quality): an unattended rebuild cannot restate a literal */
      schema: 'scripts/build-transit-timetables.mjs (stops [name, lat*1e5, lon*1e5, group]; patterns {r, s, f, t}) — read by js/transit-raptor.js; tests/transit-timetable-checks.test.mjs',
      builtBy: 'scripts/build-transit-timetables.mjs',
    };
  }
  return out;
})();

const pad2 = (n) => String(n).padStart(2, '0');
const ymd = (d) => d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
const fromYmd = (s) => new Date(Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8)));
/** compile a GTFS archive → { bundle parts, stats }. `today` is YYYY-MM-DD (injected so a test is deterministic). */
export async function compileGtfs(zip, today) {
  const todayD = new Date(today + 'T00:00:00Z');
  /* 1 · services → which of the dates in the window each runs on */
  const cal = new Map(); let feedStart = '99999999', feedEnd = '00000000';
  for await (const r of records(zip, 'calendar.txt')) {
    cal.set(r.service_id, { dow: [r.sunday, r.monday, r.tuesday, r.wednesday, r.thursday, r.friday, r.saturday].map((x) => x === '1'), s: r.start_date, e: r.end_date, add: new Set(), del: new Set() });
    if (r.start_date < feedStart) feedStart = r.start_date; if (r.end_date > feedEnd) feedEnd = r.end_date;
  }
  for await (const r of records(zip, 'calendar_dates.txt')) {
    let c = cal.get(r.service_id); if (!c) { c = { dow: [false, false, false, false, false, false, false], s: '99999999', e: '00000000', add: new Set(), del: new Set() }; cal.set(r.service_id, c); }
    (r.exception_type === '1' ? c.add : c.del).add(r.date);
    if (r.date < feedStart) feedStart = r.date; if (r.date > feedEnd) feedEnd = r.date;
  }
  if (feedEnd === '00000000') throw new Error('the archive has no calendar');
  let start = fromYmd(feedStart); if (start < todayD) start = todayD;
  const endAll = fromYmd(feedEnd);
  if (start > endAll) throw new Error('the archive expired on ' + feedEnd + ' — it covers no day from ' + today + ' on');
  let days = Math.min(WINDOW_DAYS, Math.round((endAll - start) / 864e5) + 1);
  const win = []; for (let i = 0; i < days; i++) win.push(new Date(start.getTime() + i * 864e5));
  const maskOf = new Map();
  for (const [sid, c] of cal) {
    let m = 0n;
    win.forEach((d, i) => {
      const key = d.getUTCFullYear() + pad2(d.getUTCMonth() + 1) + pad2(d.getUTCDate());
      const base = key >= c.s && key <= c.e && c.dow[d.getUTCDay()];
      if ((base && !c.del.has(key)) || c.add.has(key)) m |= 1n << BigInt(i);
    });
    maskOf.set(sid, m);
  }
  /* 2 · agencies, routes, trips */
  const agencies = []; const agIdx = new Map();
  let tz = ''; for await (const r of records(zip, 'agency.txt')) { agIdx.set(r.agency_id || '', agencies.length); agencies.push(r.agency_name); if (!tz) tz = r.agency_timezone || ''; }
  const routes = []; const routeIds = []; const routeIdx = new Map();
  for await (const r of records(zip, 'routes.txt')) {
    routeIdx.set(r.route_id, routes.length);
    routeIds.push(r.route_id);
    const ai = agIdx.has(r.agency_id || '') ? agIdx.get(r.agency_id || '') : 0;
    routes.push([r.route_short_name || '', r.route_long_name || '', gtfsRouteType(r.route_type).routeType, ai, /^[0-9A-Fa-f]{6}$/.test(r.route_color || '') ? r.route_color.toLowerCase() : '']);
  }
  const trips = new Map(); let noService = 0, unknownRoute = 0;
  for await (const r of records(zip, 'trips.txt')) {
    const m = maskOf.get(r.service_id); if (!m) { noService++; continue; }
    if (m === 0n) continue;
    const route = routeIdx.get(r.route_id);
    if (route == null) { unknownRoute++; continue; }
    trips.set(r.trip_id, { r:route, m, hs: r.trip_headsign || '', shape: (r.shape_id || '').trim(), dir: r.direction_id === '0' || r.direction_id === '1' ? +r.direction_id : null, st: [] });
  }
  const transferRows = [], scopedTrips = new Set();
  for await (const row of records(zip, 'transfers.txt')) {
    const type = Number(row.transfer_type || 0);
    const minimum = row.min_transfer_time?.trim() ? Number(row.min_transfer_time) : NaN;
    if (![0, 1, 2, 3].includes(type) || !row.from_stop_id || !row.to_stop_id ||
        (type === 2 && (!Number.isSafeInteger(minimum) || minimum < 0))) continue;
    const side = (trip, route) => {
      if (trip) return trips.has(trip) && (!route || trips.get(trip).r === routeIdx.get(route)) ? trip : undefined;
      return route ? routeIdx.get(route) : null;
    };
    const from = side(row.from_trip_id, row.from_route_id), to = side(row.to_trip_id, row.to_route_id);
    if (from === undefined || to === undefined) continue;
    if (typeof from === 'string') scopedTrips.add(from);
    if (typeof to === 'string') scopedTrips.add(to);
    transferRows.push([row.from_stop_id, row.to_stop_id, type, type === 2 ? minimum : null, from, to]);
  }
  const timeResolution = 'second';
  const frequencies = new Map();
  const frequencyStats = { exactTrips:0, nonExactTrips:0, exactRows:0, nonExactWindows:0, invalidWindows:0 };
  for await (const row of records(zip, 'frequencies.txt')) {
    if (!trips.has(row.trip_id)) continue;
    if (!frequencies.has(row.trip_id)) frequencies.set(row.trip_id, []);
    const window = gtfsFrequencyWindow(row);
    if (window) frequencies.get(row.trip_id).push(window);
    else frequencyStats.invalidWindows++;
  }
  for (const windows of frequencies.values()) {
    windows.sort((a,b) => a.startSeconds - b.startSeconds);
    // There is no published precedence for overlapping definitions of the same trip.
    if (windows.some((w, i) => i > 0 && w.startSeconds < windows[i - 1].endSeconds)) {
      frequencyStats.invalidWindows += windows.length;
      windows.length = 0;
    }
  }
  const referencedShapes = new Set(Array.from(trips.values(), (t) => t.shape).filter(Boolean));
  const points = new Map(), badShapes = new Set();
  if (referencedShapes.size) for await (const r of records(zip, 'shapes.txt')) {
    const id = (r.shape_id || '').trim();
    if (!referencedShapes.has(id)) continue;
    const point = gtfsShapePoint(r);
    if (!point) { badShapes.add(id); continue; }
    if (!points.has(id)) points.set(id, []);
    points.get(id).push(point);
  }
  const shapes = new Map();
  for (const [id, rows] of points) {
    const shape = !badShapes.has(id) && normalizeGtfsShape(rows);
    if (shape) shapes.set(id, shape);
  }
  /* 3 · stop_times (streamed — the file can be hundreds of MB) */
  const stopRow = new Map();
  const stationCentres = new Map();
  for await (const r of records(zip, 'stops.txt')) {
    const lng = Number(r.stop_lon || NaN), lat = Number(r.stop_lat || NaN);
    const coordinates = Number.isFinite(lng) && Number.isFinite(lat) && Math.abs(lng) <= 180 && Math.abs(lat) <= 90 ? [lng, lat] : null;
    stopRow.set(r.stop_id, { ...r, coordinates });
    if (coordinates && r.location_type === '1') stationCentres.set(r.stop_id, coordinates);
  }
  let stopTimeRows = 0;
  for await (const r of records(zip, 'stop_times.txt')) {
    const t = trips.get(r.trip_id); if (!t) continue;
    const [a, d] = gtfsStopTimes(r);
    const dist = r.shape_dist_traveled?.trim() ? Number(r.shape_dist_traveled) : NaN;
    const optionalTime = r.timepoint !== '1' && !r.arrival_time?.trim() && !r.departure_time?.trim() &&
      !r.start_pickup_drop_off_window && !r.end_pickup_drop_off_window;
    t.st.push([+r.stop_sequence, r.stop_id, a, d, encodeGtfsAccess(gtfsAccessCode(r.pickup_type), gtfsAccessCode(r.drop_off_type)),
      Number.isFinite(dist) && dist >= 0 ? dist : null, r.timepoint === '0', optionalTime]);
    stopTimeRows++;
  }
  /* 4 · patterns: one per route, direction, stop sequence, board/alight flags and shape alignment */
  const stops = [], stopIds = []; const stopOf = new Map(); const groupOf = new Map();
  const useStop = (sid) => {
    let i = stopOf.get(sid); if (i !== undefined) return i;
    const s = stopRow.get(sid); i = stops.length; stopOf.set(sid, i);
    const parent = s.parent_station;
    let g = -1; if (parent) { if (!groupOf.has(parent)) groupOf.set(parent, groupOf.size); g = groupOf.get(parent); }
    stops.push([s.stop_name || sid, Math.round(s.coordinates[1] * 1e5), Math.round(s.coordinates[0] * 1e5), g]);
    stopIds.push(sid);
    return i;
  };
  const patterns = new Map(), usedShapes = new Set();
  const keptScopedTrips = new Set(); let skippedFreq = 0, skippedShort = 0, skippedTime = 0, skippedStops = 0, tripsKept = 0;
  const hex = (m) => m.toString(16);
  for (const [tid, t] of trips) {
    const windows = frequencies.get(tid);
    if (windows && !windows.length) { skippedFreq++; continue; }
    if (t.st.length < 2) { skippedShort++; continue; }
    t.st.sort((x, y) => x[0] - y[0]);
    const timed = [], untimed = [], estimated = [];
    for (const [index, row] of t.st.entries()) {
      if (row[7] && index > 0 && index < t.st.length - 1) {
        const stop = stopRow.get(row[1]);
        untimed.push([timed.length - 1, row[1], stop?.stop_name || row[1], stop?.coordinates || null]);
      } else {
        if (row[6]) estimated.push(timed.length);
        timed.push(row);
      }
    }
    if (timed.some(x => !Number.isFinite(x[2]) || !Number.isFinite(x[3]))) { skippedTime++; continue; }
    if (timed.some(x => !stopRow.get(x[1])?.coordinates)) { skippedStops++; continue; }
    const seq = timed.map(x => useStop(x[1]));
    const fl = timed.map(x => x[4]);
    const shape = shapes.get(t.shape);
    const key = JSON.stringify([t.r, t.dir, seq, fl, t.shape, shape?.distances ? timed.map(x => x[5]) : null, untimed, estimated]);
    let p = patterns.get(key);
    if (!p) {
      const along = shape && alignGtfsStops(shape, timed.map((x) => {
        const stop = stopRow.get(x[1]);
        return { coordinates:stop.coordinates, stationCoordinates:stationCentres.get(stop.parent_station), distance:x[5] };
      }));
      p = { r:t.r, s:seq, f:fl.some(Boolean) ? fl : null, hs:new Map(), t:[], g:t.shape, d:t.dir, along, untimed, estimated };
      patterns.set(key, p);
    }
    /* Arrival then departure per stop, as deltas from the previous value; first value absolute. */
    const seqT = [];
    let previousTime = 0;
    for (const x of timed) for (const v of [x[2], x[3]]) {
      seqT.push(v - previousTime);
      previousTime = v;
    }
    /* a time that runs backwards would break the engine's FIFO assumption */
    if (seqT.some((delta) => delta < 0)) { skippedTime++; continue; }
    p.hs.set(t.hs, (p.hs.get(t.hs) || 0) + 1);
    // A daily publisher can use a new trip_id for an identical service. Keep which ID ran on each day.
    const scopedTrip = scopedTrips.has(tid) ? tid : null;
    if (scopedTrip) keptScopedTrips.add(scopedTrip);
    const addRun = (times, frequency) => p.t.push({ times, frequency, mask:t.m, identities:[Number(t.m), tid], scopedTrip });
    if (!windows) addRun(seqT);
    else {
      if (windows.some((w) => w.exact)) frequencyStats.exactTrips++;
      if (windows.some((w) => !w.exact)) frequencyStats.nonExactTrips++;
      for (const { startSeconds, endSeconds, headwaySeconds, exact } of windows) {
        // Frequency windows anchor the first departure, not the arrival or the template clock.
        if (exact) {
          for (let start = startSeconds; start < endSeconds; start += headwaySeconds) {
            const dwell = Math.min(start, seqT[1]);
            addRun([start - dwell, dwell, ...seqT.slice(2)]);
            frequencyStats.exactRows++;
          }
        } else {
          addRun([startSeconds, 0, ...seqT.slice(2)], [endSeconds - startSeconds, headwaySeconds]);
          frequencyStats.nonExactWindows++;
        }
      }
    }
    if (shape) usedShapes.add(t.shape);
    tripsKept++;
  }
  /* rows of one pattern with the SAME times are one row whose day mask is the union of theirs. Many
     publishers issue one trip_id per date (measured 2026-11-21: Rennes STAR 64,179 trips in a 14-day
     window, Nantes Naolib 62,119), so the same 07:12 departure is written fourteen times. The engine
     reads a row as «this sequence of times runs on the days in its mask» (js/transit-raptor.js
     activeTrips), so the union states exactly the same timetable: no time, stop or day is dropped. */
  let rows = 0;
  for (const p of patterns.values()) {
    const byTimes = new Map();
    for (const row of p.t) {
      const k = JSON.stringify([row.scopedTrip, row.times, row.frequency]);
      const had = byTimes.get(k);
      if (had) { had.mask |= row.mask; had.identities.push(...row.identities); }
      else byTimes.set(k, row);
    }
    p.t = [...byTimes.values()];
    rows += p.t.length;
  }
  const pats = [];
  for (const p of patterns.values()) {
    if (!p.t.length) continue;
    p.t.sort((a, b) => a.times[0] - b.times[0]);
    const hs = [...p.hs.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    const o = { r: p.r, s: p.s };
    if (p.f) o.f = p.f;
    if (hs) o.h = hs;
    if (p.g) o.g = p.g;
    if (p.d != null) o.d = p.d;
    if (p.untimed.length) o.u = p.untimed;
    if (p.estimated.length) o.e = p.estimated;
    if (p.along) {
      o.a = p.along;
      const breaks = p.along.map((position) => position == null ? 1 : 0);
      if (breaks.some(Boolean)) o.x = breaks;
    }
    const groups = fifoGroups(p.t, ({times:a}, {times:b}) => {
      let aTime = 0, bTime = 0;
      for (let i = 0; i < a.length; i++) {
        aTime += a[i]; bTime += b[i];
        if (aTime > bTime) return false;
      }
      return true;
    });
    const identities = ({ identities:ids }) => ids.length === 2 ? ids[1] : ids;
    for (const group of groups) {
      const j = group.map((row) => row.scopedTrip);
      const q = group.flatMap(({ frequency }, index) => frequency ? [[index, ...frequency]] : []);
      pats.push({ ...o, t:group.map((r) => [hex(r.mask), ...r.times]), i:group.map(identities),
        ...(j.some(Boolean) && { j }), ...(q.length && { q }) });
    }
  }
  pats.sort((a, b) => (a.r - b.r) || (a.s[0] - b.s[0]) || (a.t[0][1] - b.t[0][1]));
  let w = 180, s = 90, e = -180, n = -90;
  for (const x of stops) { const lat = x[1] / 1e5, lon = x[2] / 1e5; if (lat === 0 && lon === 0) continue; w = Math.min(w, lon); e = Math.max(e, lon); s = Math.min(s, lat); n = Math.max(n, lat); }
  // Nonnegative transfer endpoint codes are platforms. Negative codes name parent stations.
  const endpoint = (id) => stopOf.get(id) ?? (groupOf.has(id) ? -1 - groupOf.get(id) : undefined);
  const transfers = transferRows.flatMap(([fromId, toId, type, minimum, from, to]) => {
    const a = endpoint(fromId), b = endpoint(toId);
    if (a === undefined || b === undefined ||
        (typeof from === 'string' && !keptScopedTrips.has(from)) ||
        (typeof to === 'string' && !keptScopedTrips.has(to))) return [];
    return [[a, b, type, minimum, from, to]];
  });
  const pathwayRows = [];
  for await (const row of records(zip, 'pathways.txt')) pathwayRows.push(row);
  const { data:pathways, stats:pathwayStats } = compilePathways(stopRow, stopOf, pathwayRows);
  return {
    ...(pathways && { pathways }),
    windowStart: ymd(start), days, feedValid: [feedStart, feedEnd], timeResolution,
    ...(transfers.length && { transfers }),
    tz, agencies, routes, routeIds, stops, stopIds, patterns: pats,
    shapes: Object.fromEntries([...usedShapes].map((id) => [id, shapes.get(id).coordinates])), bbox: [w, s, e, n].map((v) => Math.round(v * 1e4) / 1e4),
    stats: { stopTimeRows, tripsKept, timetableRows: rows, patterns: pats.length, frequency:frequencyStats, pathways:pathwayStats, skipped: { frequencyTrips: skippedFreq, shortTrips: skippedShort, nonMonotonicOrMissingTime: skippedTime, missingStops:skippedStops, unknownRoute, tripsWithoutService: noService } },
  };
}

/**
 * The archive to download, from what the publisher's catalogue says NOW — and a refusal when the licence it
 * states is no longer the one the registry row was verified against (js/transit-feeds.js `resolve`).
 * Pure: `reply` is the parsed API answer (udata, gtfs-data.jp) or the page's text (page), so the rule is
 * testable without the network. A licence that is missing is a change too: silence is not the old terms.
 */
export function pickArchive(feed, reply) {
  const r = feed.resolve || {};
  const changed = (stated) => new Error(feed.id + ': the publisher now states licence «' + stated + '», not «' + r.licence + '» — re-read it before building');
  if (r.kind === 'udata') {
    if (!reply || reply.license !== r.licence) throw changed(reply && reply.license);
    const res = reply.resources || [];
    if (r.resource) {
      const hit = res.find((x) => x.id === r.resource);
      if (!hit || !hit.url) throw new Error(feed.id + ': the dataset no longer lists resource ' + r.resource);
      return hit.url;
    }
    const zips = res.filter((x) => /zip/i.test(x.format || '') || /\.zip($|\?)/i.test(x.url || '')).sort((a, b) => String(b.last_modified || b.created_at).localeCompare(String(a.last_modified || a.created_at)));
    if (!zips.length) throw new Error(feed.id + ': the dataset lists no zip resource');
    return zips[0].url;
  }
  if (r.kind === 'gtfs-data.jp') {
    const b = reply && reply.body;
    if (!b || b.feed_license !== r.licence) throw changed(b && b.feed_license);
    if (b.is_discontinued) throw new Error(feed.id + ': the operator has discontinued the feed');
    const cur = (b.gtfs_files || []).find((x) => x.rid === 'current');
    if (!cur || !cur.gtfs_url) throw new Error(feed.id + ': the feed lists no current file');
    return cur.gtfs_url;
  }
  if (r.kind === 'page') {
    const text = String(reply || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    if (text.indexOf(r.states) < 0) throw new Error(feed.id + ': ' + r.page + ' no longer states «' + r.states + '» — re-read it before building');
    return r.url;
  }
  throw new Error(feed.id + ': resolve.kind «' + r.kind + '» is not one the builder knows');
}

async function resolveUrl(feed) {
  const r = feed.resolve || {};
  const json = r.kind === 'udata' || r.kind === 'gtfs-data.jp';
  const reply = await fetchChecked(json ? r.api : r.page, { headers: { 'user-agent': USER_AGENT, accept: json ? 'application/json' : 'text/html' } }, { as: json ? 'json' : 'text', attempts: 3, timeoutMs: 60000 });
  return pickArchive(feed, reply);
}

async function main() {
  const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
  if (process.argv.includes('--list')) {
    for (const f of FEEDS) console.log(f.id.padEnd(6), f.licence.spdx.padEnd(10), fs.existsSync(path.join(ROOT, dir(f.id))) ? 'built' : 'NOT BUILT', f.name);
    return;
  }
  if (process.argv.includes('--write-coverage-index')) {
    writeCoverageIndex();
    return;
  }
  const id = arg('--feed');
  if (!id) {   /* the unattended refresh (scripts/data-refresh.mjs) runs a builder with no arguments: every feed, each independent */
    let failed = 0;
    for (const f of FEEDS) { try { await buildOne(f, arg('--zip')); } catch (e) { failed++; console.error(f.id + ': ' + e.message); } }
    writeCoverageIndex();
    if (failed) process.exit(1);
    return;
  }
  const feed = feedById(id);
  if (!feed) throw new Error('--feed <id>: one of ' + FEEDS.map((f) => f.id).join(', '));
  await buildOne(feed, arg('--zip'));
  writeCoverageIndex();
}

/* A raw ~4 MiB pack stays below the existing 6 MiB per-distributed-file asset gate compressed.
   Keeping this bound before gzip also bounds inflation and the time spent decoding each pack.
   Canon for the distribution ceiling: scripts/asset-report.mjs, ALLOW.sizeCeiling. */
const gtfsPackBytes = 4 * 1024 * 1024;

function packGtfsRecords(id, kind, records, maxBytes = gtfsPackBytes) {
  const groups = [], shapeIndex = Object.create(null);
  const hash = createHash('sha256').update('gtfs-' + kind + '-v1:' + maxBytes + ';');
  let group = [], bytes = 0;
  function add(shapeId, coordinates, keyBytes) {
    const text = JSON.stringify(coordinates), size = Buffer.byteLength(text) + keyBytes;
    // Exceptionally long shapes can span packs. Their original vertex order travels in the index.
    if (size > maxBytes && coordinates.length > 1) {
      const middle = Math.floor(coordinates.length / 2);
      add(shapeId, coordinates.slice(0, middle), keyBytes);
      add(shapeId, coordinates.slice(middle), keyBytes);
      return;
    }
    if (group.length && (bytes + size > maxBytes || group.at(-1)[0] === shapeId)) {
      groups.push(Object.fromEntries(group));
      group = []; bytes = 0;
    }
    shapeIndex[shapeId].push(groups.length);
    group.push([shapeId, coordinates]);
    bytes += size;
    hash.update(JSON.stringify(shapeId)).update(text);
  }
  for (const [shapeId, coordinates] of Object.entries(records)) {
    shapeIndex[shapeId] = [];
    add(shapeId, coordinates, Buffer.byteLength(JSON.stringify(shapeId)) + 2);
  }
  if (group.length) groups.push(Object.fromEntries(group));
  const version = hash.digest('hex');
  return { reference:groups.length ? { version, parts:groups.length, index:shapeIndex } : null,
    packs:groups.map((contents, part) => gzipSync(JSON.stringify({ v:1, id, version, part, [kind]:contents }))) };
}

export const packGtfsShapes = (id, shapes, maxBytes) => packGtfsRecords(id, 'shapes', shapes, maxBytes);

export function packGtfsDetails(id, compiled, maxBytes) {
  const details = Object.fromEntries(compiled.patterns.map((p, index) => [
    index,
    [p.a || null, ...p.i],
  ]));
  return packGtfsRecords(id, 'details', details, maxBytes);
}

function writeAtomic(file, body) {
  const temp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(temp, body);
  try { fs.renameSync(temp, file); }
  catch (error) { fs.unlinkSync(temp); throw error; }
}

function writeCoverageIndex() {
  const windows = {};
  for (const { id } of FEEDS) {
    const file = path.join(ROOT, dir(id));
    if (!fs.existsSync(file)) continue;
    const { window } = JSON.parse(fs.readFileSync(file, 'utf8'));
    windows[id] = window;
  }
  const record = { ...GOVERNANCE[TIMETABLE_INDEX_PATH], v:1, windows };
  writeAtomic(path.join(ROOT, TIMETABLE_INDEX_PATH), JSON.stringify(record, null, 2) + '\n');
}

// Trip-scoped transfer rules and pattern rows often repeat long publisher IDs.
export function packGtfsTransferScopes(bundle) {
  if (!bundle.transfers?.some((row) => typeof row[4] === 'string' || typeof row[5] === 'string')) return bundle;
  const ids = new Map();
  const code = (value) => {
    if (typeof value !== 'string') return value;
    if (!ids.has(value)) ids.set(value, -1 - ids.size);
    return ids.get(value);
  };
  const transfers = bundle.transfers.map(([a,b,type,min,from,to]) => [a,b,type,min,code(from),code(to)]);
  const patterns = bundle.patterns.map((p) => p.j ? { ...p, j:p.j.map(code) } : p);
  return { ...bundle, transfers, patterns, transferTripIds:[...ids.keys()] };
}

async function buildOne(feed, zipArg) {
  const id = feed.id;
  if (!licenceAllowsCommercial(feed.licence.spdx)) throw new Error(id + ': ' + feed.licence.spdx + ' does not permit commercial use — IntMap does not ship it');
  const out = dir(id); const decl = GOVERNANCE[out]; if (!decl) throw new Error('no GOVERNANCE entry for ' + out);
  let zip = zipArg, sourceUpdated;
  if (!zip) {
    const url = await resolveUrl(feed);
    const buf = await fetchChecked(url, { headers: { 'user-agent': USER_AGENT } }, {
      as: 'buffer', attempts: 3, timeoutMs: 900000,
      async fetchImpl(resource, init) {
        const response = await fetch(resource, init);
        if (response.ok) {
          const modified = Date.parse(response.headers.get('last-modified') || '');
          sourceUpdated = Number.isFinite(modified) ? new Date(modified).toISOString() : undefined;
        }
        return response;
      },
    });
    zip = path.join(process.env.TEMP || '/tmp', 'intmap-gtfs-' + id + '.zip'); fs.writeFileSync(zip, buf);
    console.log('fetched', url, buf.length, 'bytes');
  }
  const today = new Date().toISOString().slice(0, 10);
  const c = await compileGtfs(zip, today);
  const shapes = packGtfsShapes(id, c.shapes), details = packGtfsDetails(id, c);
  const rowsForGate = c.stops.map((x) => ({ name: x[0], lat: x[1] / 1e5, lon: x[2] / 1e5, k: x[0] + '|' + x[1] + '|' + x[2] }));
  const q = { fields: { name: {}, lat: { min: -90, max: 90 }, lon: { min: -180, max: 180 } }, key: ['k'] };
  const { measureQuality } = await import('../js/data-governance.js');
  /* a rebuild states what it measured — the declaration carries no date or count to disagree with */
  const g = { ...decl, retrievedAt: today, generatedAt: today, asOf: today, quality: measureQuality(rowsForGate, q) };
  const bundle = {
    v: 1, ...g, id, country: feed.country, licenceSpdx: feed.licence.spdx, offeredUnder: feed.licence.spdx === 'ODbL-1.0' || /SA/.test(feed.licence.spdx) ? feed.licence.spdx : undefined,
    realtime: feed.realtime, timeResolution: c.timeResolution, window: { start: c.windowStart, days: c.days }, feedValid: c.feedValid, bbox: c.bbox, tz: c.tz,
    sourceUpdated, stats: c.stats, agencies: c.agencies, routes: c.routes, routeIds: c.routeIds,
    stops:c.stops, stopIds:c.stopIds, patterns:c.patterns.map(({ a, i, ...p }) => a ? { ...p, a:true } : p),
    shapesRef:shapes.reference, detailsRef:details.reference,
    ...(c.transfers && { transfers:c.transfers }),
    ...(c.pathways && { pathways:c.pathways }),
  };
  const json = JSON.stringify(packGtfsTransferScopes(bundle));
  const files = fs.readdirSync(path.join(ROOT, 'data'));
  const filePrefix = path.basename(out, '.json') + '.';
  const oldPacks = files.filter((file) => file.startsWith(filePrefix) && /^(shapes|details)\.[a-f0-9]{64}\.\d+\.json\.gz$/.test(file.slice(filePrefix.length)));
  const nextPacks = [];
  for (const [kind, packed] of [['shapes', shapes], ['details', details]]) {
    packed.packs.forEach((body, part) => {
      const file = transitPackPath(id, packed.reference.version, part, kind);
      writeAtomic(path.join(ROOT, file), body);
      nextPacks.push(path.basename(file));
    });
  }
  // A reader holding the old timetable cannot mistake a next-version shape for its own.
  // Publish the timetable pointer once all of the files it names have finished writing.
  writeAtomic(path.join(ROOT, out), json);
  for (const old of oldPacks) if (!nextPacks.includes(old)) fs.unlinkSync(path.join(ROOT, 'data', old));
  console.log('wrote', out, json.length, 'bytes (gzip', gzipSync(json).length + ')', JSON.stringify(c.stats), 'bbox', c.bbox, 'window', c.windowStart, c.days + 'd',
    'shape packs', shapes.packs.map((p) => p.length).join('+') || 'none', 'detail packs', details.packs.map((p) => p.length).join('+') || 'none');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e); process.exit(1); });
