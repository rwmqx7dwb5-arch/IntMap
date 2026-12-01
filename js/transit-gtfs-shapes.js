/* GTFS shape coordinates and stop alignment, shared by the feed compiler and file importer. */

export const transitPackPath = (id, version, part, kind = 'shapes') => 'data/transit-' + id + '.' + kind + '.' + version + '.' + part + '.json.gz';

function finite(value) {
  return value == null || String(value).trim() === '' ? NaN : Number(value);
}

export function gtfsShapePoint(row) {
  const id = String(row.shape_id ?? '').trim();
  const sequence = finite(row.shape_pt_sequence);
  const lng = finite(row.shape_pt_lon);
  const lat = finite(row.shape_pt_lat);
  const distance = finite(row.shape_dist_traveled);
  if (!id || !Number.isInteger(sequence) || sequence < 0 || !Number.isFinite(lng) ||
      !Number.isFinite(lat) || Math.abs(lng) > 180 || Math.abs(lat) > 90) return null;
  return { id, sequence, coordinates: [lng, lat], distance: Number.isFinite(distance) && distance >= 0 ? distance : null };
}

export function normalizeGtfsShape(points) {
  if (points.length < 2) return null;
  const sorted = points.slice().sort((a, b) => a.sequence - b.sequence);
  if (sorted.some((p, i) => i > 0 && p.sequence === sorted[i - 1].sequence)) return null;
  const coordinates = sorted.map((p) => p.coordinates);
  if (!coordinates.some(([lng, lat]) => lng !== coordinates[0][0] || lat !== coordinates[0][1])) return null;
  const distances = sorted.map((p) => p.distance);
  const measured = distances.every((d, i) => d != null && (i === 0 || d > distances[i - 1]));
  return { coordinates, distances: measured ? distances : null };
}

const wrap = (lng) => ((lng % 360 + 540) % 360) - 180;
const radians = Math.PI / 180;
const earthRadiusM = 6371008.8;
const metresPerDegree = earthRadiusM * radians;

export function distanceM(lng1, lat1, lng2, lat2) {
  const dLat = (lat2 - lat1) * radians, dLng = (lng2 - lng1) * radians;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * radians) * Math.cos(lat2 * radians) * Math.sin(dLng / 2) ** 2;
  return 2 * earthRadiusM * Math.asin(Math.min(1, Math.sqrt(a)));
}
// GTFS Schedule Best Practices, shapes.txt, gives 100 m as the stop-to-alignment distance.
// https://gtfs.org/documentation/schedule/schedule-best-practices/#shapestxt
const defaultStopOffsetM = 100;

function coordinateAt(coords, position) {
  if (Number.isInteger(position)) return coords[position];
  const index = Math.floor(position), t = position - index;
  const a = coords[index], b = coords[index + 1];
  const lng = a[0] + wrap(b[0] - a[0]) * t;
  return [lng > 180 || lng < -180 ? wrap(lng) : lng, a[1] + (b[1] - a[1]) * t];
}

function positionAtDistance(distances, distance) {
  if (distance < distances[0] || distance > distances.at(-1)) return null;
  let a = 0, b = distances.length - 1;
  while (b - a > 1) {
    const middle = (a + b) >> 1;
    if (distances[middle] <= distance) a = middle;
    else b = middle;
  }
  return a + (distance - distances[a]) / (distances[b] - distances[a]);
}

export function shapeStopCandidates(shape, stop, maxOffsetM = defaultStopOffsetM) {
  if (shape.coordinates.length < 2 || !(maxOffsetM >= 0)) return [];
  const stopOffsetSquared = maxOffsetM ** 2;
  const [lng, lat] = stop.coordinates || [];
  if (!Number.isFinite(lng) || !Number.isFinite(lat) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return [];
  const { coordinates, distances } = shape;
  const xScale = Math.cos(lat * radians) * metresPerDegree;
  const xy = ([x, y]) => [wrap(x - lng) * xScale, (y - lat) * metresPerDegree];
  if (distances && stop.distance != null) {
    const position = positionAtDistance(distances, stop.distance);
    if (position == null) return [];
    const [x, y] = xy(coordinateAt(coordinates, position));
    const error = x * x + y * y;
    return error <= stopOffsetSquared ? [{ position, error }] : [];
  }
  const candidates = [];
  let a = xy(coordinates[0]);
  for (let i = 1; i < coordinates.length; i++) {
    const b = xy(coordinates[i]);
    // Longitude is relative to the stop. A segment crossing the opposite meridian can never be close there.
    if (Math.abs(wrap(coordinates[i][0] - lng) - wrap(coordinates[i - 1][0] - lng)) <= 180) {
      const dx = b[0] - a[0], dy = b[1] - a[1], lengthSq = dx * dx + dy * dy;
      const t = lengthSq ? Math.min(1, Math.max(0, -(a[0] * dx + a[1] * dy) / lengthSq)) : 0;
      const error = (a[0] + dx * t) ** 2 + (a[1] + dy * t) ** 2;
      const position = i - 1 + t;
      if (error <= stopOffsetSquared && candidates.at(-1)?.position !== position) candidates.push({ position, error });
    }
    a = b;
  }
  return candidates;
}

function endpointOffset(coords, position, end, target) {
  const start = Math.min(position, end), finish = Math.max(position, end);
  const corridor = start === finish ? [coords[end]] : sliceGtfsShape(coords, start, finish);
  let travelled = 0;
  let previous = corridor[0];
  for (const point of corridor.slice(1)) {
    const scale = Math.cos((previous[1] + point[1]) * radians / 2);
    travelled += Math.hypot(wrap(point[0] - previous[0]) * scale, point[1] - previous[1]) * metresPerDegree;
    previous = point;
  }
  const [lng, lat] = coords[end];
  const offset = Math.hypot(wrap(lng - target[0]) * Math.cos(lat * radians), lat - target[1]) * metresPerDegree;
  return travelled + offset;
}

// Choose the lowest total stop-to-shape error among the ordered assignments.
function locateGtfsStops(lists) {
  let previous = null;
  for (const list of lists) {
    const current = [];
    let seen = 0, best = null;
    for (const candidate of list) {
      while (previous && seen < previous.length && previous[seen].position < candidate.position) {
        const path = previous[seen++];
        if (!best || path.score < best.score) best = path;
      }
      if (!previous || best) current.push({ position:candidate.position, score:candidate.error + (best?.score ?? 0), before:best });
    }
    previous = current;
  }
  let best = previous.reduce((a, b) => (b.score < a.score ? b : a));
  const result = new Array(lists.length);
  for (let i = result.length - 1; i >= 0; i--) {
    result[i] = best.position;
    best = best.before;
  }
  return result;
}

// A parent-station reference point can represent a whole rail complex. Use the same
// 300 m envelope as the timetable's station transfer model, after trying the platform.
const stationOffsetM = 300;
function scheduledStopCandidates(shape, stop) {
  const exact = shapeStopCandidates(shape, stop);
  if (exact.length || !stop.stationCoordinates) return exact;
  return shapeStopCandidates(shape, { ...stop, coordinates: stop.stationCoordinates }, stationOffsetM);
}

const shapeLengths = new WeakMap();
function distinctPasses(shape, candidates) {
  if (candidates.length < 2) return candidates.length;
  let lengths = shapeLengths.get(shape);
  if (!lengths) {
    lengths = [0];
    for (let i = 1; i < shape.coordinates.length; i++) {
      lengths.push(lengths[i - 1] + distanceM(...shape.coordinates[i - 1], ...shape.coordinates[i]));
    }
    shapeLengths.set(shape, lengths);
  }
  let previous = -Infinity, passes = 0;
  for (const { position } of candidates) {
    const i = Math.floor(position);
    const travelled = lengths[i] + (position - i) * ((lengths[i + 1] ?? lengths[i]) - lengths[i]);
    if (travelled - previous > 2 * stationOffsetM) passes++;
    previous = travelled;
  }
  return passes;
}

function viableCandidates(lists) {
  let lower = -Infinity;
  const forward = lists.map((list) => {
    const reachable = list.filter((candidate) => candidate.position > lower);
    lower = reachable[0]?.position ?? Infinity;
    return reachable;
  });
  let upper = Infinity;
  return forward.reverse().map((list) => {
    const reachable = list.filter((candidate) => candidate.position < upper);
    upper = reachable.at(-1)?.position ?? -Infinity;
    return reachable;
  }).reverse();
}

/** Verify the requested stop occurrences, with context used only to resolve multiple passes. */
export function matchGtfsRange(shape, stops, from, to) {
  const requested = stops.slice(from, to + 1);
  const lists = requested.map((stop) => scheduledStopCandidates(shape, stop));
  const missing = lists.flatMap((list, i) => list.length ? [] : [i]);
  if (missing.length) return { issue:'unmatched-stop', indices:missing.map((i) => from + i) };
  let viable = viableCandidates(lists);
  if (viable.some((list) => !list.length)) {
    const i = lists.findIndex((list, i) => i && list.at(-1).position <= lists[i - 1][0].position);
    return { issue:'stop-order-unverified', indices:i < 0 ? [from, to] : [from + i - 1, from + i] };
  }
  let ambiguous = viable.flatMap((list, i) => distinctPasses(shape, list) > 1 ? [i] : []);
  if (ambiguous.length) {
    for (const [start, step] of [[from - 1, -1], [to + 1, 1]]) {
      for (let i = start; i >= 0 && i < stops.length; i += step) {
        const context = scheduledStopCandidates(shape, stops[i]);
        if (!context.length || distinctPasses(shape, context) > 1) continue;
        const constrained = step < 0 ? [context, ...viable] : [...viable, context];
        const bounded = viableCandidates(constrained);
        if (bounded.some((list) => !list.length)) continue;
        viable = step < 0 ? bounded.slice(1) : bounded.slice(0, -1);
        break;
      }
    }
    ambiguous = viable.flatMap((list, i) => distinctPasses(shape, list) > 1 ? [i] : []);
    if (ambiguous.length) return { issue:'multiple-shape-passes', indices:ambiguous.map((i) => from + i) };
  }
  const matched = requested.map((stop) => ({ ...stop, coordinates:stop.coordinates || stop.stationCoordinates }));
  const positions = locateGtfsStops(viable);
  if (from === 0 && matched[0].distance == null && endpointOffset(shape.coordinates, positions[0], 0, matched[0].coordinates) <= defaultStopOffsetM) positions[0] = 0;
  const last = matched.length - 1, end = shape.coordinates.length - 1;
  if (to === stops.length - 1 && matched[last].distance == null && endpointOffset(shape.coordinates, positions[last], end, matched[last].coordinates) <= defaultStopOffsetM) positions[last] = end;
  return { positions };
}

/** Keep verified runs on either side of an unmatched stop for timetable routing. */
export function alignGtfsStops(shape, stops) {
  const positions = new Array(stops.length).fill(null);
  let matched = false;
  const pending = [[0, stops.length - 1]];
  while (pending.length) {
    const [from, to] = pending.pop();
    if (to <= from) continue;
    const result = matchGtfsRange(shape, stops, from, to);
    if (result.positions) {
      positions.splice(from, to - from + 1, ...result.positions);
      matched = true;
      continue;
    }
    let first = from;
    for (const index of [...new Set(result.indices)].sort((a, b) => a - b)) {
      pending.push([first, index - 1]);
      first = index + 1;
    }
    pending.push([first, to]);
  }
  return matched ? positions : null;
}

export function sliceGtfsShape(coords, from, to) {
  if (!(Number.isFinite(from) && from >= 0 && to > from && to <= coords.length - 1)) return null;
  return [coordinateAt(coords, from), ...coords.slice(Math.floor(from) + 1, Math.ceil(to)), coordinateAt(coords, to)];
}


// GTFS Schedule route_type, the published HVT extension, and Entur's published Nordic mapping:
// https://gtfs.org/documentation/schedule/reference/#routestxt
// https://developers.google.com/transit/gtfs/reference/extended-route-types
// https://github.com/entur/netex-gtfs-converter-java#route-type-mapping
// The keys in this table are IntMap's broad filters. Numeric codes remain the publisher's.
const routeTypesByFamily = {
  RAIL: {
    2:'RAIL', 12:'MONORAIL', 100:'RAIL', 101:'HIGHSPEED_RAIL', 102:'LONG_DISTANCE_TRAIN',
    103:'INTERREGIONAL_RAIL', 104:'CAR_TRANSPORT_RAIL', 105:'NIGHT_RAIL', 106:'REGIONAL_RAIL',
    107:'TOURIST_RAIL', 108:'RAIL_SHUTTLE', 109:'SUBURBAN', 110:'REPLACEMENT_RAIL', 111:'SPECIAL_RAIL',
    112:'LORRY_TRANSPORT_RAIL', 113:'ALL_RAIL', 114:'CROSS_COUNTRY_RAIL', 115:'VEHICLE_TRANSPORT_RAIL',
    116:'RACK_RAIL', 117:'ADDITIONAL_RAIL', 403:'URBAN_RAIL', 405:'MONORAIL',
  },
  SUBWAY: { 1:'SUBWAY', 400:'URBAN_RAILWAY_SERVICE', 401:'METRO', 402:'UNDERGROUND', 404:'ALL_URBAN_RAILWAY' },
  TRAM: {
    0:'TRAM', 900:'TRAM', 901:'CITY_TRAM', 902:'LOCAL_TRAM', 903:'REGIONAL_TRAM',
    904:'SIGHTSEEING_TRAM', 905:'SHUTTLE_TRAM', 906:'ALL_TRAM',
  },
  BUS: {
    3:'BUS', 11:'TROLLEYBUS', 200:'COACH', 201:'INTERNATIONAL_COACH', 202:'NATIONAL_COACH',
    203:'SHUTTLE_COACH', 204:'REGIONAL_COACH', 205:'SPECIAL_COACH', 206:'SIGHTSEEING_COACH',
    207:'TOURIST_COACH', 208:'COMMUTER_COACH', 209:'ALL_COACH', 700:'BUS', 701:'REGIONAL_BUS',
    702:'EXPRESS_BUS', 703:'STOPPING_BUS', 704:'LOCAL_BUS', 705:'NIGHT_BUS', 706:'POST_BUS',
    707:'SPECIAL_NEEDS_BUS', 708:'MOBILITY_BUS', 709:'ACCESSIBLE_MOBILITY_BUS', 710:'SIGHTSEEING_BUS',
    711:'SHUTTLE_BUS', 712:'SCHOOL_BUS', 713:'SCHOOL_AND_PUBLIC_BUS', 714:'RAIL_REPLACEMENT_BUS',
    715:'DEMAND_RESPONSIVE_BUS', 716:'ALL_BUS', 800:'TROLLEYBUS',
  },
  FERRY: {
    4:'FERRY', 1000:'WATER_TRANSPORT', 1001:'INTERNATIONAL_CAR_FERRY', 1002:'NATIONAL_CAR_FERRY',
    1004:'LOCAL_CAR_FERRY', 1005:'INTERNATIONAL_PASSENGER_FERRY', 1008:'LOCAL_PASSENGER_FERRY',
    1013:'HIGH_SPEED_CAR_FERRY', 1014:'HIGH_SPEED_PASSENGER_FERRY', 1015:'SIGHTSEEING_BOAT', 1200:'FERRY',
  },
  AIR: { 1100:'AIR', 1101:'INTERNATIONAL_FLIGHT', 1102:'DOMESTIC_FLIGHT', 1110:'HELICOPTER' },
  AERIAL_LIFT: {
    6:'GONDOLA', 1300:'AERIAL_LIFT', 1301:'TELECABIN', 1302:'AERIAL_CABLE_CAR', 1303:'ELEVATOR',
    1304:'CHAIRLIFT', 1305:'DRAG_LIFT', 1306:'SMALL_TELECABIN', 1307:'ALL_TELECABIN',
  },
  CABLE_CAR: { 5:'CABLE_CAR' },
  FUNICULAR: { 7:'FUNICULAR', 1400:'FUNICULAR' },
  TAXI: {
    1500:'TAXI', 1501:'COMMUNAL_TAXI', 1502:'WATER_TAXI', 1503:'RAIL_TAXI', 1504:'BIKE_TAXI',
    1505:'LICENSED_TAXI', 1506:'PRIVATE_HIRE', 1507:'ALL_TAXI',
  },
  OTHER: { 1700:'MISCELLANEOUS', 1702:'HORSE_DRAWN_CARRIAGE' },
};
const routeTypeIndex = new Map();
const modeFamilies = new Map([['REGIONAL_FAST_RAIL', 'RAIL'], ['LIGHT_RAIL', 'TRAM']]);
for (const [modeFamily, types] of Object.entries(routeTypesByFamily)) {
  for (const [code, mode] of Object.entries(types)) {
    const routeType = Number(code);
    routeTypeIndex.set(routeType, Object.freeze({ routeType, mode, modeFamily }));
    modeFamilies.set(mode, modeFamily);
  }
}

/** Keep the published code, the specific service and the broad filter independently. */
export function gtfsRouteType(value) {
  const routeType = typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value.trim()))
    ? Number(value) : NaN;
  if (!Number.isSafeInteger(routeType) || routeType < 0) return { routeType:null, mode:'OTHER', modeFamily:'OTHER' };
  const known = routeTypeIndex.get(routeType);
  if (known) return known;
  const family = routeType >= 100 && routeTypeIndex.get(Math.floor(routeType / 100) * 100);
  return { routeType, mode:family?.mode || 'OTHER', modeFamily:family?.modeFamily || 'OTHER' };
}

export function transitModeFamily(mode) {
  return modeFamilies.get(mode) || mode;
}

export const motisMode = (value) => gtfsRouteType(value).mode;
