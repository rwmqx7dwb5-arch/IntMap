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

/** Assign stop times to shape positions in travel order, including loops and repeated stations. */
export function locateGtfsStops(shape, stops, maxOffsetM = defaultStopOffsetM, keepTermini = false) {
  if (!shape || shape.coordinates.length < 2 || stops.length < 2 || !(maxOffsetM >= 0)) return null;
  let previous = null;
  for (const stop of stops) {
    const current = [];
    let seen = 0, best = null;
    for (const candidate of stop.candidates || shapeStopCandidates(shape, stop, maxOffsetM)) {
      while (previous && seen < previous.length && previous[seen].position < candidate.position) {
        const path = previous[seen++];
        if (!best || path.score < best.score) best = path;
      }
      if (!previous || best) current.push({ position: candidate.position, score: candidate.error + (best?.score ?? 0), before: best });
    }
    if (!current.length) return null;
    previous = current;
  }
  let best = previous.reduce((a, b) => (b.score < a.score ? b : a));
  const result = new Array(stops.length);
  for (let i = result.length - 1; i >= 0; i--) {
    result[i] = best.position;
    best = best.before;
  }
  if (keepTermini) {
    // Keep the publisher's terminal point when the trip reaches that end of the alignment.
    // Measure along the line too, so the other side of a loop cannot count as a nearby end.
    const terminal = shape.coordinates.length - 1, last = result.length - 1;
    if (!(shape.distances && stops[0].distance != null) && endpointOffset(shape.coordinates, result[0], 0, stops[0].coordinates) <= maxOffsetM) result[0] = 0;
    if (!(shape.distances && stops[last].distance != null) && endpointOffset(shape.coordinates, result[last], terminal, stops[last].coordinates) <= maxOffsetM) result[last] = terminal;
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
  const matched = requested.map((stop, i) => ({ ...stop, coordinates:stop.coordinates || stop.stationCoordinates, candidates:viable[i] }));
  const positions = locateGtfsStops(shape, matched);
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


/** GTFS route_type (basic and the extended 100–1700 range) → the MOTIS mode names routing.js colours by */
export function motisMode(t) {
  if (t == null || t === '') return 'OTHER';
  t = Number(t);
  if (t >= 100 && t < 200) return t === 101 || t === 102 ? 'HIGHSPEED_RAIL' : 'RAIL';
  if (t >= 200 && t < 300) return 'COACH';
  if (t >= 400 && t < 500) return 'SUBWAY';
  if (t >= 700 && t < 900) return 'BUS';
  if (t >= 900 && t < 1000) return 'TRAM';
  if (t >= 1000 && t < 1100 || t >= 1200 && t < 1300) return 'FERRY';
  return ({ 0: 'TRAM', 1: 'SUBWAY', 2: 'RAIL', 3: 'BUS', 4: 'FERRY', 5: 'CABLE_CAR', 6: 'GONDOLA', 7: 'FUNICULAR', 11: 'BUS', 12: 'RAIL' })[t] || 'OTHER';
}
