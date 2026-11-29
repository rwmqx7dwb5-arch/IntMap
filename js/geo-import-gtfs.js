/* GTFS Schedule files are joined before they are offered to a feature reader.
   The trip rows carry timetable facts; the line features carry publisher geometry once per shape and span. */
import { classifyLicence, spdxAllowsCommercial } from './transit-licence.js';
import { gtfsShapePoint, normalizeGtfsShape, locateGtfsStops, sliceGtfsShape, motisMode } from './transit-gtfs-shapes.js';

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
  for (const field of ['date', 'tripId', 'routeId', 'directionId', 'stopIds']) {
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

function stopPosition(stop) {
  const lng = numeric(stop?.stop_lon), lat = numeric(stop?.stop_lat);
  return lng != null && lat != null && Math.abs(lng) <= 180 && Math.abs(lat) <= 90 ? [lng, lat] : null;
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
  if (range.ambiguous) return null;
  if (range.from === 0 && range.to === rows.length - 1) return { coordinates: shape.coordinates, span: null };
  const timedStops = rows.map((row) => ({ coordinates: stopPosition(stops.get(row.stop_id)), distance: numeric(row.shape_dist_traveled) }));
  if (timedStops.some((stop) => !stop.coordinates)) return null;
  const positions = locateGtfsStops(shape, timedStops);
  if (!positions) return null;
  const span = [positions[range.from], positions[range.to]];
  const coordinates = sliceGtfsShape(shape.coordinates, ...span);
  return coordinates?.length > 1 ? { coordinates, span } : null;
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

function geometryFeature(g, routes, agency, serviceDate, source, rights) {
  const routeIds = unique(g.trips.map((t) => t.row.route_id)), tripIds = g.trips.map((t) => t.row.trip_id);
  const directionIds = unique(g.trips.map((t) => t.row.direction_id)), directionsComplete = g.trips.every((t) => !!t.row.direction_id);
  const routeId = only(routeIds), tripId = only(tripIds);
  const directionId = directionsComplete ? only(directionIds) : null;
  const operators = unique(routeIds.map((id) => {
    const agencyId = routes.get(id)?.agency_id;
    return agency.get(agencyId)?.agency_name || (agency.size === 1 ? agency.values().next().value.agency_name : null);
  }));
  const modes = unique(routeIds.map((id) => motisMode(routes.get(id)?.route_type)));
  const stopIds = g.trips[0].stopIds;
  const sameStops = g.trips.every((trip) => trip.stopIds.length === stopIds.length && trip.stopIds.every((id, index) => id === stopIds[index]));
  return feature('shape:' + g.shapeId + (g.span ? ':' + g.span.join(':') : ''), {
    kind: 'shape', shapeBasis: 'published', shape_id: g.shapeId, shapeId: g.shapeId,
    route_id: routeId, routeId, trip_id: tripId, tripId, direction_id: directionId, directionId,
    routeIds, tripIds, directionIds, stopIds: sameStops ? stopIds : null,
    serviceDate: serviceDate || null, travelMode: only(modes),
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
    const error = await scan(name, (row) => rows.push(row));
    if (error) return error;
  }

  const stops = byId(tables['stops.txt'], 'stop_id'), routes = byId(tables['routes.txt'], 'route_id');
  const agency = new Map(tables['agency.txt'].map((r) => [r.agency_id, r]));
  const calendar = byId(tables['calendar.txt'], 'service_id');
  const exceptions = new Map();
  for (const row of tables['calendar_dates.txt']) {
    if (!exceptions.has(row.service_id)) exceptions.set(row.service_id, Object.create(null));
    exceptions.get(row.service_id)[row.date] = row.exception_type;
  }
  const selected = new Map(tables['trips.txt'].filter((row) => row.trip_id && routes.has(row.route_id)
    && (query.tripId == null || query.tripId === row.trip_id)
    && (query.routeId == null || query.routeId === row.route_id)
    && (query.directionId == null || query.directionId === row.direction_id)
    && (!query.ymd || runsOn(calendar.get(row.service_id), exceptions.get(row.service_id), query.ymd, query.day)))
    .map((row) => [row.trip_id, { row, times: [], frequencies: [] }]));
  const stopTimesError = await scan('stop_times.txt', (row) => {
    if (/^\d+$/.test(row.stop_sequence || '')) selected.get(row.trip_id)?.times.push(row);
  });
  if (stopTimesError) return stopTimesError;
  const frequencyError = await scan('frequencies.txt', (row) => selected.get(row.trip_id)?.frequencies.push(row));
  if (frequencyError) return frequencyError;
  for (const [id, trip] of selected) {
    trip.times.sort((a, b) => Number(a.stop_sequence) - Number(b.stop_sequence));
    trip.range = orderedStopRange(trip.times, query.stopIds, stops);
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
  const observed = sourceFacts(tables, source);
  const rights = licenseOf(tables['licenses.txt'], 'shapes', source.licence);
  const tripRights = licenseOf(tables['licenses.txt'], 'trips', source.licence);
  const stopRights = licenseOf(tables['licenses.txt'], 'stops', source.licence);
  const groups = new Map(), tripFeatures = [], stopIds = new Set(), outcomes = {};
  for (const t of selected.values()) {
    const id = t.row.shape_id || null;
    const shape = shapes.get(id);
    const line = shape && clipShape(shape, t.times, t.range, stops);
    const status = line ? 'published' : t.range.ambiguous ? 'ambiguous-stop-range'
      : !id ? 'unassigned' : !files.has('shapes.txt') ? 'shape-table-unavailable'
      : !shapes.has(id) ? 'shape-id-unavailable' : !shape ? 'invalid-shape' : 'stop-range-unverified';
    outcomes[status] = 1 + (outcomes[status] || 0);
    if (line) {
      const key = JSON.stringify([id, line.span]);
      if (!groups.has(key)) groups.set(key, { ...line, shapeId: id, trips: [] });
      groups.get(key).trips.push(t);
    }
    for (const id of t.stopIds) if (stops.has(id)) stopIds.add(id);
    const times = t.requestedTimes.map((r) => ({
      id: r.stop_id || r.location_group_id || r.location_id || null,
      sequence: Number(r.stop_sequence), arrival: r.arrival_time || null, departure: r.departure_time || null,
      pickupType: numeric(r.pickup_type), dropOffType: numeric(r.drop_off_type),
    }));
    const service = calendar.get(t.row.service_id);
    tripFeatures.push(feature('trip:' + t.row.trip_id, {
      kind: 'trip', trip_id: t.row.trip_id, tripId: t.row.trip_id, route_id: t.row.route_id, routeId: t.row.route_id,
      service_id: t.row.service_id, direction_id: t.row.direction_id || null, directionId: t.row.direction_id || null,
      shape_id: id, shapeId: id, shapeBasis: line ? 'published' : 'missing', shapeStatus: status, headsign: t.row.trip_headsign || null,
      travelMode: motisMode(routes.get(t.row.route_id)?.route_type), serviceDate: query.date || null,
      stopIds: t.stopIds, stopTimes: times,
      serviceCalendar: service ? { start: service.start_date, end: service.end_date, days: days.filter((day) => service[day] === '1') } : null,
      serviceExceptions: exceptions.get(t.row.service_id) || null,
      frequencyWindows: t.frequencies.length ? t.frequencies.map((r) => ({
        start: r.start_time, end: r.end_time, headwaySeconds: numeric(r.headway_secs), exact: r.exact_times === '1',
      })) : null,
      ...observed, ...tripRights,
    }));
  }
  const lines = [...groups.values()].map((g) => geometryFeature(g, routes, agency, query.date, observed, rights));
  const points = [...stopIds].map((id) => {
    const row = stops.get(id), coordinates = stopPosition(row);
    return feature('stop:' + id, { kind: 'stop', stop_id: id, name: row.stop_name || null, parent_station: row.parent_station || null,
      ...observed, ...stopRights }, coordinates ? { type: 'Point', coordinates } : null);
  });
  const serviceWindow = serviceCoverage(tables['calendar.txt'], tables['calendar_dates.txt'], tables['feed_info.txt'][0], query.ymd);
  const gtfs = {
    matchedTrips: selected.size, shapedTrips: outcomes.published || 0,
    missingShapeTrips: selected.size - (outcomes.published || 0), shapeStatus: outcomes,
    shapes: groups.size, stops: points.length, serviceDate: query.date || null, serviceWindow, source: observed, shapeRights: rights,
  };
  if (!selected.size) return fail(serviceWindow.status === 'outside' ? 'gtfs-service-date-outside' : 'gtfs-no-matching-trip', { gtfs });
  return { ok: true, format: 'gtfs', fc: { type: 'FeatureCollection', features: [...lines, ...points, ...tripFeatures] }, stats: { gtfs } };
}
