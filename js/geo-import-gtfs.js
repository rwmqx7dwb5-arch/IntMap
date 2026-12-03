import { gtfsServiceStart } from './transit-clock.js';
import { gtfsStopTimes, gtfsAccessCode, gtfsPassengerStatus, gtfsArrangement, gtfsFrequencyWindow } from './transit-gtfs-schedule.js';
/* GTFS Schedule files are joined before they are offered to a feature reader.
   The trip rows carry timetable facts; the line features carry publisher geometry once per shape and span. */
import { agencyNameKey, modeAllowed } from './transit-constraints.js';
import { classifyLicence, spdxAllowsCommercial } from './transit-licence.js';
import { distanceM, gtfsShapePoint, normalizeGtfsShape, matchGtfsRange, sliceGtfsShape, gtfsRouteType } from './transit-gtfs-shapes.js';

const required = {
  'agency.txt': ['agency_name', 'agency_timezone'],
  'routes.txt': ['route_id', 'route_type'],
  'trips.txt': ['route_id', 'service_id', 'trip_id'],
  'stops.txt': ['stop_id'],
  'stop_times.txt': ['trip_id', 'stop_sequence'],
};
const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const optional = {
  'calendar.txt': ['service_id', 'start_date', 'end_date', ...days],
  'calendar_dates.txt': ['service_id', 'date', 'exception_type'],
  'shapes.txt': ['shape_id', 'shape_pt_lon', 'shape_pt_lat', 'shape_pt_sequence'],
  'translations.txt': [], // Old feeds may include a pre-standard translation table; read only Schedule stop_name records.
  'feed_info.txt': ['feed_publisher_name'],
  'licenses.txt': ['licensed_table_name'],
  'frequencies.txt': ['trip_id', 'start_time', 'end_time', 'headway_secs'],
};
const fail = (why, detail) => ({ ok: false, why, detail });
const unique = (values) => [...new Set(values.filter((x) => x != null && x !== ''))];
const only = (values) => values.length === 1 ? values[0] : null;
const byId = (rows, key) => new Map(rows.filter((r) => r[key]).map((r) => [r[key], r]));
const feature = (id, properties, geometry = null) => ({ type: 'Feature', id, properties, geometry });
const numeric = (v) => v != null && String(v).trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null;
const nonblank = (s) => typeof s === 'string' && !!s.trim();
const stopNameKey = (name) => String(name || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
// Keep a short first-read report. The exact feature IDs, geometry and full stop order remain in the dataset.
const STOP_PREVIEW = 8;

/* Permit a single wrapper folder, without joining documents from unrelated feeds in one archive. */
export function gtfsParts(names) {
  const folders = new Map();
  for (const path of names) {
    if (path.startsWith('__MACOSX/')) continue;
    const slash = path.lastIndexOf('/');
    const folder = path.slice(0, slash + 1), name = path.slice(slash + 1).toLowerCase();
    if (!Object.hasOwn(required, name) && !Object.hasOwn(optional, name)) continue;
    if (!folders.has(folder)) folders.set(folder, new Map());
    const parts = folders.get(folder);
    // Keep the standard spelling if an archive has an additional case variant.
    if (!parts.has(name) || path.endsWith('/' + name) || path === name) parts.set(name, path);
  }
  return [...folders.values()].filter((parts) => Object.keys(required).every((key) => parts.has(key))
    && (parts.has('calendar.txt') || parts.has('calendar_dates.txt')));
}

function dateOf(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return null;
  const d = new Date(value + 'T00:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value ? d : null;
}

function serviceCoverage(calendars, exceptions, feed, asked) {
  let start = null, end = null;
  const ymd = /^\d{8}$/;
  const count = (date) => {
    if (!ymd.test(date)) return;
    if (start == null || date < start) start = date;
    if (end == null || date > end) end = date;
  };
  for (const calendar of calendars) { count(calendar.start_date); count(calendar.end_date); }
  for (const exception of exceptions) count(exception.date);
  if (ymd.test(feed?.feed_start_date)) start = feed.feed_start_date;
  if (ymd.test(feed?.feed_end_date)) end = feed.feed_end_date;
  const iso = (date) => date ? date.slice(0, 4) + '-' + date.slice(4, 6) + '-' + date.slice(6) : null;
  const status = !asked ? 'not-asked' : !start || !end ? 'unknown' : asked < start || asked > end ? 'outside' : 'within';
  return { start: iso(start), end: iso(end), status };
}

function runsOn(calendar, exceptions, ymd, day) {
  const exception = exceptions?.[ymd];
  if (exception != null) return exception === '1';
  return !!calendar && ymd >= calendar.start_date && ymd <= calendar.end_date && calendar[day] === '1';
}

function gtfsSelector(input) {
  if (input == null) return { ok: true, query: {} };
  if (typeof input !== 'object' || Array.isArray(input)) return fail('invalid-feature-selection', { field: 'gtfs' });
  const query = {};
  if (Object.hasOwn(input, 'agencyName')) {
    if (typeof input.agencyName !== 'string' || !input.agencyName.trim()) {
      return fail('invalid-feature-selection', { field: 'gtfs.agencyName' });
    }
    query.agencyName = input.agencyName.trim();
  }
  if (Object.hasOwn(input, 'transitModes')) {
    const modes = input.transitModes;
    if (!Array.isArray(modes) || !modes.length || !modes.every(nonblank)) {
      return fail('invalid-feature-selection', { field: 'gtfs.transitModes' });
    }
    query.transitModes = modes.map((mode) => mode.trim().toUpperCase());
  }
  if (Object.hasOwn(input, 'stopIds') && Object.hasOwn(input, 'stops')) {
    return fail('invalid-feature-selection', { field: 'gtfs.stops', conflict: 'gtfs.stopIds' });
  }
  for (const field of ['date', 'tripId', 'routeId', 'directionId', 'shapeId', 'stopIds', 'stops']) {
    if (!Object.hasOwn(input, field)) continue;
    const value = input[field];
    if (field === 'date') {
      const d = dateOf(value);
      if (!d) return fail('invalid-feature-selection', { field: 'gtfs.date' });
      query.date = value;
      query.ymd = value.replaceAll('-', '');
      query.day = days[d.getUTCDay()];
    } else if (field === 'stopIds') {
      if (!Array.isArray(value) || !value.length || value.some((x) => typeof x !== 'string' || !x.trim())) {
        return fail('invalid-feature-selection', { field: 'gtfs.stopIds' });
      }
      query.stopIds = value;
    } else if (field === 'stops') {
      if (!Array.isArray(value) || !value.length) return fail('invalid-feature-selection', { field: 'gtfs.stops' });
      query.stops = value.map(namedStopSelector);
      const index = query.stops.indexOf(null);
      if (index >= 0) return fail('invalid-feature-selection', { field: 'gtfs.stops', index });
    } else {
      if ((typeof value !== 'string' && !(field === 'directionId' && Number.isInteger(value))) || !String(value).trim()) {
        return fail('invalid-feature-selection', { field: 'gtfs.' + field });
      }
      query[field] = String(value);
    }
  }
  const extra = Object.keys(input).find((key) => !Object.hasOwn(query, key));
  if (extra) return fail('invalid-feature-selection', { field: 'gtfs.' + extra });
  return { ok: true, query };
}

function stationBounds(value) {
  if (!Array.isArray(value) || value.length !== 4 || !value.every(Number.isFinite)) return false;
  const [w, s, e, n] = value;
  return Math.abs(w) <= 180 && Math.abs(e) <= 180 && s >= -90 && n <= 90 && s <= n;
}

const validPoint = ({ lng, lat } = {}) => Number.isFinite(lng) && Math.abs(lng) <= 180
  && Number.isFinite(lat) && Math.abs(lat) <= 90;

function namedStopSelector(spec) {
  if (nonblank(spec) && stopNameKey(spec)) return { name: spec };
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) return null;
  if (Object.keys(spec).length === 1 && nonblank(spec.id)) return { id: spec.id };
  if (!nonblank(spec.name) || !stopNameKey(spec.name) || Object.keys(spec).some((k) => !['name', 'near', 'stationBounds', 'stationPoint', 'aliases'].includes(k))) return null;
  const result = { name: spec.name };
  if (Object.hasOwn(spec, 'aliases')) {
    if (!Array.isArray(spec.aliases) || !spec.aliases.every((name) => nonblank(name) && stopNameKey(name))) return null;
    result.aliases = spec.aliases;
  }
  if (Object.hasOwn(spec, 'stationBounds')) {
    if (!stationBounds(spec.stationBounds)) return null;
    result.stationBounds = spec.stationBounds;
  }
  if (Object.hasOwn(spec, 'stationPoint')) {
    if (!validPoint(spec.stationPoint || undefined)) return null;
    const { lng, lat } = spec.stationPoint;
    result.stationPoint = { lng, lat };
  }
  if (!Object.hasOwn(spec, 'near')) return result;
  const { lng, lat, maxDistanceM } = spec.near || {};
  if (!validPoint({ lng, lat }) || !Number.isFinite(maxDistanceM) || maxDistanceM <= 0) return null;
  return { ...result, near: { lng, lat, maxDistanceM } };
}

function stopPosition(stop) {
  const lng = numeric(stop?.stop_lon), lat = numeric(stop?.stop_lat);
  return lng != null && lat != null && Math.abs(lng) <= 180 && Math.abs(lat) <= 90 ? [lng, lat] : null;
}

const stationId = (stop, stops) => {
  const parent = stops.get(stop?.parent_station);
  return parent && (parent.location_type === '1' || !parent.location_type) ? parent.stop_id : stop?.stop_id;
};

function stopRecord(id, stops) {
  const stop = stops.get(id);
  return {
    id, name: stop?.stop_name || null, coordinates: stopPosition(stop),
    ...(stop?.parent_station && { parentStation: stop.parent_station }),
  };
}

const isBoardingLocation = (row) => !!row && (!row.location_type || ['0', '1'].includes(row.location_type));
// A conservative station-complex search envelope, following the 300 m parent-station
// envelope used for GTFS shape alignment. Treat positions within the GTFS best-practice
// 100 m platform alignment scale of each other as insufficient to break a name tie.
const stationPointRadiusM = 300, stationPointLeadM = 100;

function readStopIndex(stops, translations) {
  const translatedById = new Map(), translatedByValue = new Map();
  function add(index, key, value) {
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(value);
  }
  for (const row of translations) {
    if (row.record_id) add(translatedById, row.record_id, row.translation);
    else if (row.field_value) add(translatedByValue, row.field_value, row.translation);
  }
  const byName = new Map(), members = new Map();
  for (const row of stops.values()) {
    if (!isBoardingLocation(row)) continue;
    add(members, stationId(row, stops), row);
    const names = [row.stop_name, ...(translatedById.get(row.stop_id) || []), ...(translatedByValue.get(row.stop_name) || [])];
    for (const name of unique(names.map(stopNameKey))) add(byName, name, row);
  }
  return { byName, members };
}

function publishedAliasRows(aliases, byName) {
  const matched = [];
  for (const alias of aliases) {
    // A leading label can qualify a full station name. Dropping a trailing word
    // could turn a different station, such as an east or metro station, into a match.
    const lastSpace = alias.lastIndexOf(' ');
    for (let split = alias.indexOf(' '); split >= 0 && split < lastSpace; split = alias.indexOf(' ', split + 1)) {
      for (const row of byName.get(alias.slice(split + 1)) || []) matched.push(row);
    }
  }
  return matched;
}

function resolveStops(selectors, stops, { byName, members }, servedStations = new Set()) {
  return selectors.map((query) => {
    if (query.id) {
      return isBoardingLocation(stops.get(query.id))
        ? { requested:query, status:'matched', basis:'stop-id', stop:stopRecord(query.id, stops) }
        : { requested:query, status:'unresolved', total:0, candidates:[] };
    }
    const stationPoint = query.stationPoint;
    const aliases = unique((query.aliases || []).map(stopNameKey));
    const named = unique([stopNameKey(query.name), ...aliases]).flatMap((name) => byName.get(name) || []);
    const withinAlias = !named.length && stationPoint ? publishedAliasRows(aliases, byName) : [];
    const byPublishedName = named.length ? named : withinAlias;
    let basis = 'station-footprint';
    if (named.length) basis = stationPoint ? 'published-name-and-station-point' : 'published-name';
    if (withinAlias.length) basis = 'published-name-in-alias-and-station-point';
    const pool = byPublishedName.length ? unique(byPublishedName.map((row) => stationId(row, stops)))
      : query.stationBounds ? [...members.keys()] : [];
    let matches = pool.filter((id) => {
      if (!query.near && !query.stationBounds) return true;
      return members.get(id).some((location) => {
        const coordinates = stopPosition(location);
        if (!coordinates) return false;
        const [x, y] = coordinates;
        if (query.near && distanceM(query.near.lng, query.near.lat, x, y) > query.near.maxDistanceM) return false;
        if (!query.stationBounds) return true;
        const [w, s, e, n] = query.stationBounds;
        return y >= s && y <= n && (w <= e ? x >= w && x <= e : x >= w || x <= e);
      });
    });
    const distance = new Map();
    if (stationPoint && byPublishedName.length) {
      for (const id of matches) {
        const parent = stopPosition(stops.get(id));
        const points = parent ? [parent] : members.get(id).map(stopPosition).filter(Boolean);
        const metres = points.reduce((best, [lng, lat]) =>
          Math.min(best, distanceM(stationPoint.lng, stationPoint.lat, lng, lat)), Infinity);
        distance.set(id, metres);
      }
      matches = matches.filter((id) => distance.get(id) <= stationPointRadiusM).sort((a, b) => distance.get(a) - distance.get(b));
    }
    const served = matches.filter((id) => servedStations.has(id));
    if (stationPoint && named.length && served.length) matches = served;
    if (matches.length > 1 && stationPoint && named.length
        && distance.get(matches[1]) - distance.get(matches[0]) > stationPointLeadM) matches = matches.slice(0, 1);
    const requested = { name: query.name, ...(query.near && { positionConstrained: true }),
      ...(stationPoint && { stationPoint }), ...(query.stationBounds && { stationBounds: query.stationBounds }),
      ...(query.aliases && { aliases: query.aliases }) };
    const measured = (id) => Number.isFinite(distance.get(id)) ? { distanceM:distance.get(id) } : {};
    if (matches.length === 1) return { requested, status:'matched', basis, stop:stopRecord(matches[0], stops), ...measured(matches[0]) };
    return { requested, status: matches.length ? 'ambiguous' : 'unresolved',
      total: matches.length, candidates: matches.slice(0, STOP_PREVIEW).map((id) => ({ ...stopRecord(id, stops), ...measured(id) })) };
  });
}

function orderedStopRange(times, wanted, stops) {
  if (!wanted?.length) return { from: 0, to: times.length - 1 };
  const matches = (row, id) => row.stop_id === id || stops.get(row.stop_id)?.parent_station === id;
  const spans = [];
  for (let i = 0; i < times.length; i++) {
    if (!matches(times[i], wanted[0])) continue;
    if (wanted.length === 1) return { from: 0, to: times.length - 1 };
    let j = i + 1;
    for (let k = 1; k < wanted.length - 1; k++) {
      while (j < times.length && !matches(times[j], wanted[k])) j++;
      j++;
    }
    for (; j < times.length; j++) {
      if (!matches(times[j], wanted.at(-1))) continue;
      if (spans.length) return { from: 0, to: times.length - 1, ambiguous: true };
      spans.push({ from: i, to: j });
    }
  }
  return spans[0] || null;
}

function clipShape(shape, rows, range, stops) {
  if (range.ambiguous || range.from >= range.to) return { issue:'ambiguous-stop-range', indices:[] };
  const timedStops = rows.map((row) => {
    const platform = stops.get(row.stop_id);
    const parent = stops.get(platform?.parent_station);
    return { coordinates: stopPosition(platform), stationCoordinates: stopPosition(parent), distance: numeric(row.shape_dist_traveled) };
  });
  const { positions, issue, indices } = matchGtfsRange(shape, timedStops, range.from, range.to);
  if (!positions) return { issue, indices };
  const from = positions[0], to = positions.at(-1);
  const coordinates = sliceGtfsShape(shape.coordinates, from, to);
  if (!coordinates?.some((point) => point[0] !== coordinates[0][0] || point[1] !== coordinates[0][1])) {
    return { issue:'degenerate-stop-range', indices:[range.from, range.to] };
  }
  return { coordinates, span: from === 0 && to === shape.coordinates.length - 1 ? null : [from, to] };
}

function licenseOf(rows, table, supplied) {
  const entry = rows.find((r) => r.licensed_table_name === table) || rows.find((r) => !r.licensed_table_name);
  const licence = entry?.license_spdx_id || entry?.custom_license_url || supplied || null;
  if (!licence) return { licence, licenceVerdict: 'unstated', commercialUse: null };
  const cc = /^CC-(BY(?:-NC)?(?:-ND|-SA)?)-(\d+\.\d+)$/i.exec(licence);
  if (spdxAllowsCommercial(licence)) return { licence, licenceVerdict: 'permitted', commercialUse: true };
  const classified = classifyLicence(cc ? 'https://creativecommons.org/licenses/' + cc[1].toLowerCase() + '/' + cc[2] : licence);
  return { licence, licenceVerdict: classified.commercial === false ? 'restricted' : classified.commercial === true ? 'permitted' : 'unverified',
    commercialUse: classified.commercial };
}

function sourceFacts(tables, source) {
  const publisher = tables['feed_info.txt'][0] || {};
  const agency = tables['agency.txt'];
  return {
    sourceUrl: source.sourceUrl || source.url || null,
    fileUrl: source.url || null,
    sourceSha256: source.sha256 || null,
    updated: source.updated || null,
    publisher: publisher.feed_publisher_name || (agency.length === 1 ? agency[0].agency_name : '') || null,
    publisherUrl: publisher.feed_publisher_url || null,
    feedVersion: publisher.feed_version || null,
  };
}

function geometryFeature(g, routes, routeAgency, routeServices, serviceDate, source, rights, stops) {
  const routeIds = unique(g.trips.map((t) => t.row.route_id)), tripIds = g.trips.map((t) => t.row.trip_id);
  const directionIds = unique(g.trips.map((t) => t.row.direction_id)), directionsComplete = g.trips.every((t) => !!t.row.direction_id);
  const routeId = only(routeIds), tripId = only(tripIds);
  const directionId = directionsComplete ? only(directionIds) : null;
  const operators = unique(routeIds.map((id) => routeAgency(routes.get(id))?.agency_name));
  const routeTypes = routeIds.map((routeId) => {
    const { routeType, mode:travelMode, modeFamily } = routeServices.get(routeId);
    return { routeId, routeType, travelMode, modeFamily };
  });
  const stopIds = g.trips[0].stopIds;
  const sameStops = g.trips.every((trip) => trip.stopIds.length === stopIds.length && trip.stopIds.every((id, index) => id === stopIds[index]));
  const stationOrder = (ids) => ids.map((id) => stationId(stops.get(id), stops));
  const stationIds = stationOrder(stopIds);
  const commonOrder = stationIds.length > 0 && stationIds.every(Boolean) && g.trips.every((trip) => {
    if (trip.stopIds.length !== stationIds.length) return false;
    return sameStops || stationOrder(trip.stopIds).every((id, index) => id === stationIds[index]);
  });
  const previewIds = stationIds.length > STOP_PREVIEW
    ? stationIds.slice(0, STOP_PREVIEW / 2).concat(stationIds.slice(-STOP_PREVIEW / 2)) : stationIds;
  return feature('shape:' + g.shapeId + (g.span ? ':' + g.span.join(':') : ''), {
    kind: 'shape', shapeBasis: 'published', shapeRangeVerified: true, shape_id: g.shapeId, shapeId: g.shapeId,
    route_id: routeId, routeId, trip_id: tripId, tripId, direction_id: directionId, directionId,
    routeIds, tripIds, directionIds, stopIds: sameStops ? stopIds : null,
    stationIds: commonOrder ? stationIds : null,
    stationPreview: commonOrder ? { total: stationIds.length, entries: previewIds.map((id) => stopRecord(id, stops)) } : null,
    serviceDate: serviceDate || null, routeTypes,
    routeType: only([...new Set(routeTypes.map((type) => type.routeType))]),
    travelMode: only(unique(routeTypes.map((type) => type.travelMode))),
    modeFamily: only(unique(routeTypes.map((type) => type.modeFamily))),
    passengerTrips: g.trips.filter((trip) => trip.passengerStatus === 'regular').length,
    routeName: routes.get(routeId)?.route_long_name || routes.get(routeId)?.route_short_name || null,
    agencyName: only(operators), ...source, ...rights,
  }, { type: 'LineString', coordinates: g.coordinates });
}

export async function readGtfsArchive(parts, readRows, { select, source = {} } = {}) {
  if (parts.length !== 1) return fail('gtfs-multiple-feeds', { feeds: parts.length });
  const checked = gtfsSelector(select?.gtfs);
  if (!checked.ok) return checked;
  const { query } = checked;
  const files = parts[0], tables = {};
  const headers = { ...required, ...optional };
  const scan = async (name, visit) => {
    const path = files.get(name);
    if (!path) return null;
    const columns = await readRows(path, visit);
    if (!columns) return fail('gtfs-unreadable-part', { part: name });
    const missing = headers[name].filter((header) => !columns.includes(header));
    return missing.length ? fail('gtfs-invalid-table', { part: name, missing }) : null;
  };
  const joinOnTrip = new Set(['stop_times.txt', 'frequencies.txt', 'shapes.txt']);
  for (const name of Object.keys(headers)) {
    if (joinOnTrip.has(name)) continue;
    const rows = tables[name] = [];
    const translations = name === 'translations.txt';
    if (translations && !query.stops) continue;
    const error = await scan(name, (row) => {
      if (!translations || (row.table_name === 'stops' && row.field_name === 'stop_name' && !row.record_sub_id && row.translation)) rows.push(row);
    });
    if (error) return error;
  }

  const stops = byId(tables['stops.txt'], 'stop_id'), routes = byId(tables['routes.txt'], 'route_id');
  const routeServices = new Map([...routes].map(([id, route]) => [id, gtfsRouteType(route.route_type)]));
  const agency = new Map(tables['agency.txt'].map((r) => [r.agency_id, r]));
  const serviceWindow = serviceCoverage(tables['calendar.txt'], tables['calendar_dates.txt'], tables['feed_info.txt'][0], query.ymd);
  const agencyTimeZones = unique(tables['agency.txt'].map((row) => row.agency_timezone));
  const observed = sourceFacts(tables, source);
  const rights = licenseOf(tables['licenses.txt'], 'shapes', source.licence);
  const gtfsSelection = { serviceDate: query.date || null, serviceWindow, agencyTimeZones, source: observed, shapeRights: rights };
  const serviceOrigins = new Map();
  if (query.date) for (const tz of agencyTimeZones) {
    try { serviceOrigins.set(tz, gtfsServiceStart(query.date, tz)); }
    catch (_) { /* An invalid agency zone cannot establish any UTC times. */ }
  }
  const serviceInstant = (value, tz) => {
    const instant = new Date(serviceOrigins.get(tz) + value * 1000);
    return Number.isFinite(instant.getTime()) ? instant.toISOString() : null;
  };
  const stopIndex = query.stops && readStopIndex(stops, tables['translations.txt']);
  const wantedAgency = agencyNameKey(query.agencyName);
  const stopFailure = () => {
    if (!gtfsSelection.stopMatches?.some((match) => match.status !== 'matched')) return null;
    const why = gtfsSelection.stopMatches.some((match) => match.status === 'ambiguous') ? 'gtfs-stop-ambiguous' : 'gtfs-stop-unresolved';
    return fail(why, { gtfs:gtfsSelection });
  };
  if (stopIndex) gtfsSelection.stopMatches = resolveStops(query.stops, stops, stopIndex);
  const initialError = stopFailure();
  const refine = (wantedAgency || query.transitModes || query.routeId) && gtfsSelection.stopMatches?.some((match) =>
    match.status === 'ambiguous' && match.requested.stationPoint);
  if (initialError && !refine) return initialError;
  const calendar = byId(tables['calendar.txt'], 'service_id');
  const exceptions = new Map();
  for (const row of tables['calendar_dates.txt']) {
    if (!exceptions.has(row.service_id)) exceptions.set(row.service_id, Object.create(null));
    exceptions.get(row.service_id)[row.date] = row.exception_type;
  }
  // GTFS allows routes to omit agency_id in a single-agency feed.
  const routeAgency = (route) => route.agency_id ? agency.get(route.agency_id)
    : tables['agency.txt'].length === 1 ? tables['agency.txt'][0] : undefined;
  const selected = new Map(tables['trips.txt'].filter((row) => row.trip_id && routes.has(row.route_id)
    && (!wantedAgency || agencyNameKey(routeAgency(routes.get(row.route_id))?.agency_name) === wantedAgency)
    && modeAllowed(routeServices.get(row.route_id), query.transitModes)
    && (query.tripId == null || query.tripId === row.trip_id)
    && (query.routeId == null || query.routeId === row.route_id)
    && (query.directionId == null || query.directionId === row.direction_id)
    && (query.shapeId == null || query.shapeId === row.shape_id)
    && (!query.ymd || runsOn(calendar.get(row.service_id), exceptions.get(row.service_id), query.ymd, query.day)))
    .map((row) => [row.trip_id, { row, times: [], frequencies: [] }]));
  const stopTimesError = await scan('stop_times.txt', (row) => {
    if (/^\d+$/.test(row.stop_sequence || '')) selected.get(row.trip_id)?.times.push(row);
  });
  if (stopTimesError) return stopTimesError;
  if (refine) {
    const servedStations = new Set();
    for (const { times } of selected.values()) for (const row of times) servedStations.add(stationId(stops.get(row.stop_id), stops));
    const refined = resolveStops(query.stops, stops, stopIndex, servedStations);
    gtfsSelection.stopMatches = gtfsSelection.stopMatches.map((match, index) =>
      match.status === 'ambiguous' ? refined[index] : match);
    const error = stopFailure();
    if (error) return error;
  }
  const orderedStopIds = gtfsSelection.stopMatches?.map((match) => match.stop.id) || query.stopIds;
  const frequencyError = await scan('frequencies.txt', (row) => selected.get(row.trip_id)?.frequencies.push(row));
  if (frequencyError) return frequencyError;
  for (const [id, trip] of selected) {
    trip.times.sort((a, b) => Number(a.stop_sequence) - Number(b.stop_sequence));
    trip.range = orderedStopRange(trip.times, orderedStopIds, stops);
    if (!trip.range) selected.delete(id);
    else {
      trip.requestedTimes = trip.times.slice(trip.range.from, trip.range.to + 1);
      trip.stopIds = trip.requestedTimes.map((row) => row.stop_id || row.location_group_id || row.location_id || null);
    }
  }

  const geometryIds = new Set([...selected.values()].map((t) => t.row.shape_id).filter(Boolean));
  const shapeRows = new Map();
  const shapeError = await scan('shapes.txt', (row) => {
    if (!geometryIds.has(row.shape_id)) return;
    if (!shapeRows.has(row.shape_id)) shapeRows.set(row.shape_id, []);
    shapeRows.get(row.shape_id).push(gtfsShapePoint(row));
  });
  if (shapeError) return shapeError;
  const shapes = new Map([...shapeRows].map(([id, points]) => [id, points.every(Boolean) ? normalizeGtfsShape(points) : null]));
  const tripRights = licenseOf(tables['licenses.txt'], 'trips', source.licence);
  const stopRights = licenseOf(tables['licenses.txt'], 'stops', source.licence);
  const groups = new Map(), tripFeatures = [], stopIds = new Set(), outcomes = {}, unresolvedRanges = [];
  let boardableTrips = 0, conditionalTrips = 0;
  for (const t of selected.values()) {
    const id = t.row.shape_id || null;
    const shape = shapes.get(id);
    const alignment = shape && clipShape(shape, t.times, t.range, stops);
    const line = alignment?.coordinates ? alignment : null;
    const status = line ? 'published' : t.range.ambiguous ? 'ambiguous-stop-range'
      : !id ? 'unassigned' : !files.has('shapes.txt') ? 'shape-table-unavailable'
      : !shapes.has(id) ? 'shape-id-unavailable' : !shape ? 'invalid-shape' : 'stop-range-unverified';
    outcomes[status] = 1 + (outcomes[status] || 0);
    const pickupType = gtfsAccessCode(t.requestedTimes[0]?.pickup_type), dropOffType = gtfsAccessCode(t.requestedTimes.at(-1)?.drop_off_type);
    const boarding = gtfsPassengerStatus(pickupType), alighting = gtfsPassengerStatus(dropOffType);
    const passengerStatus = t.range.ambiguous || t.range.from >= t.range.to ? 'unverified'
      : [boarding, alighting].includes('prohibited') ? 'prohibited'
      : [boarding, alighting].includes('arrangement-required') ? 'arrangement-required' : 'regular';
    t.passengerStatus = passengerStatus;
    if (passengerStatus === 'regular') boardableTrips++;
    if (passengerStatus === 'arrangement-required') conditionalTrips++;
    const unresolvedRange = line ? null : {
      tripId: t.row.trip_id, shapeId: id, publishedShapeRetrieved: !!shape,
      from: stopRecord(t.requestedTimes[0]?.stop_id, stops), to: stopRecord(t.requestedTimes.at(-1)?.stop_id, stops),
      reason: alignment?.issue || status,
      stops: (alignment?.indices || []).map((i) => ({
        ...stopRecord(t.times[i].stop_id, stops), sequence:Number(t.times[i].stop_sequence),
      })),
    };
    if (unresolvedRange && unresolvedRanges.length < STOP_PREVIEW) unresolvedRanges.push(unresolvedRange);
    if (line) {
      const key = JSON.stringify([id, line.span]);
      if (!groups.has(key)) groups.set(key, { ...line, shapeId: id, trips: [] });
      groups.get(key).trips.push(t);
    }
    for (const id of t.stopIds) if (stops.has(id)) stopIds.add(id);
    const agency = routeAgency(routes.get(t.row.route_id));
    const tz = agency?.agency_timezone || null;
    const times = t.requestedTimes.map((r) => {
      const [a,d] = gtfsStopTimes(r);
      return {
        id: r.stop_id || r.location_group_id || r.location_id || null,
        sequence: Number(r.stop_sequence), arrival: r.arrival_time || null, departure: r.departure_time || null,
        arrivalSeconds:Number.isFinite(a) ? a : null, departureSeconds:Number.isFinite(d) ? d : null,
        timeStatus:Number.isFinite(a) ? (r.timepoint === '0' ? 'estimated' : 'scheduled') : 'unknown',
        ...(query.date && tz && !t.frequencies.length && { arrivalInstant:serviceInstant(a, tz), departureInstant:serviceInstant(d, tz) }),
        pickupType:gtfsAccessCode(r.pickup_type), dropOffType:gtfsAccessCode(r.drop_off_type),
      };
    });
    const service = calendar.get(t.row.service_id);
    const { routeType, mode:travelMode, modeFamily } = routeServices.get(t.row.route_id);
    tripFeatures.push(feature('trip:' + t.row.trip_id, {
      kind: 'trip', trip_id: t.row.trip_id, tripId: t.row.trip_id, route_id: t.row.route_id, routeId: t.row.route_id,
      agencyName: agency?.agency_name || null, agencyTimeZone:tz,
      service_id: t.row.service_id, direction_id: t.row.direction_id || null, directionId: t.row.direction_id || null,
      shape_id: id, shapeId: id, shapeBasis: line ? 'published' : 'missing', shapeStatus: status, headsign: t.row.trip_headsign || null,
      routeType, travelMode, modeFamily, serviceDate: query.date || null,
      stopIds: t.stopIds, stopTimes: times,
      runsOnRequestedDate: query.date ? true : null, boarding, alighting, passengerStatus,
      pickupType, dropOffType, boardingArrangement:gtfsArrangement(pickupType), alightingArrangement:gtfsArrangement(dropOffType),
      publishedShapeRetrieved: !!shape, shapeRangeVerified: !!line, unresolvedRange,
      serviceCalendar: service ? { start: service.start_date, end: service.end_date, days: days.filter((day) => service[day] === '1') } : null,
      serviceExceptions: exceptions.get(t.row.service_id) || null,
      serviceTimeKind:t.frequencies.length ? 'frequency-template' : 'scheduled',
      frequencyWindows: t.frequencies.length ? t.frequencies.flatMap((r) => {
        const window = gtfsFrequencyWindow(r);
        return window ? [{ start:r.start_time, end:r.end_time, ...window }] : [];
      }) : null,
      ...observed, ...tripRights,
    }));
  }
  const lines = [...groups.values()].map((g) => geometryFeature(g, routes, routeAgency, routeServices, query.date, observed, rights, stops));
  const points = [...stopIds].map((id) => {
    const row = stops.get(id), coordinates = stopPosition(row);
    return feature('stop:' + id, { kind: 'stop', stop_id: id, name: row.stop_name || null, parent_station: row.parent_station || null,
      ...observed, ...stopRights }, coordinates ? { type: 'Point', coordinates } : null);
  });
  const gtfs = {
    matchedTrips: selected.size, shapedTrips: outcomes.published || 0,
    boardableTrips, conditionalTrips, unresolvedRanges,
    ...(wantedAgency && { requestedAgencyName: query.agencyName, feedAgencies: unique(tables['agency.txt'].map((row) => row.agency_name)) }),
    missingShapeTrips: selected.size - (outcomes.published || 0), shapeStatus: outcomes,
    shapes: groups.size, stops: points.length, ...gtfsSelection,
  };
  if (!selected.size) return fail(serviceWindow.status === 'outside' ? 'gtfs-service-date-outside' : 'gtfs-no-matching-trip', { gtfs });
  return { ok: true, format: 'gtfs', fc: { type: 'FeatureCollection', features: [...lines, ...points, ...tripFeatures] }, stats: { gtfs } };
}
