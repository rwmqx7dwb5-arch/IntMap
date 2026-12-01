import { distanceM } from '../../js/transit-gtfs-shapes.js';

const finite = (value) => String(value ?? '').trim() ? Number(value) : NaN;

/** Compile the published, directed station graph on to served platforms and street entrances. */
export function compilePathways(stops, stopOf, rows) {
  const edges = new Map(), reverse = new Map(), stations = new Set(), boardingAreas = new Map();
  const streetEntry = new Set(), streetExit = new Set();
  const station = (stop) => stop.location_type === '4' ? stops.get(stop.parent_station)?.parent_station : stop.parent_station;
  function add(index, from, to, m, sec, estimated) {
    if (!index.has(from)) index.set(from, []);
    index.get(from).push({ to, m, sec, estimated });
  }
  let valid = 0;
  for (const r of rows) {
    const { from_stop_id:from, to_stop_id:to } = r;
    const a = stops.get(from), b = stops.get(to), mode = Number(r.pathway_mode);
    if (!a || !b || from === to || a.location_type === '1' || b.location_type === '1' ||
        a.stop_access === '1' || b.stop_access === '1' || !Number.isInteger(mode) || mode < 1 || mode > 7 ||
        !['0','1'].includes(r.is_bidirectional) || (mode === 7 && r.is_bidirectional === '1')) continue;
    const seconds = finite(r.traversal_time), length = finite(r.length), hasTime = seconds > 0, hasLength = length >= 0;
    const m = hasLength ? length : a.coordinates && b.coordinates ? distanceM(...a.coordinates, ...b.coordinates) : 0;
    const cost = hasTime ? seconds : Math.max(1, Math.ceil(m / 1.25));
    const estimated = !hasTime || !hasLength;
    const connect = (origin, target) => {
      add(edges, origin, target, m, cost, estimated);
      add(reverse, target, origin, m, cost, estimated);
      if (stops.get(origin).location_type === '2') streetEntry.add(origin);
      if (stops.get(target).location_type === '2') streetExit.add(target);
    };
    connect(from, to);
    if (r.is_bidirectional === '1') connect(to, from);
    if (station(a)) stations.add(station(a));
    if (station(b)) stations.add(station(b));
    valid++;
  }
  if (!valid) return { stats:{ rows:rows.length, valid, links:0, entrances:0 } };
  for (const [id, stop] of stops) {
    if (stop.location_type !== '4' || !stopOf.has(stop.parent_station)) continue;
    if (!boardingAreas.has(stop.parent_station)) boardingAreas.set(stop.parent_station, []);
    boardingAreas.get(stop.parent_station).push(id);
  }

  function paths(index, origins) {
    const distances = new Map(), pending = new Set();
    for (const origin of origins) {
      pending.add(origin);
      distances.set(origin, { sec:0, m:0, estimated:false });
    }
    for (let current; pending.size;) {
      current = null;
      for (const id of pending) if (current === null || distances.get(id).sec < distances.get(current).sec) current = id;
      pending.delete(current);
      const before = distances.get(current);
      for (const edge of index.get(current) || []) {
        const sec = before.sec + edge.sec, m = before.m + edge.m;
        const known = distances.get(edge.to);
        if (known && (known.sec < sec || (known.sec === sec && known.m <= m))) continue;
        distances.set(edge.to, { sec, m, estimated:before.estimated || edge.estimated });
        pending.add(edge.to);
      }
    }
    return distances;
  }

  const links = [], access = [], egress = [], controlled = [];
  const pathRow = (route) => [route.sec, Math.round(route.m), Number(route.estimated)];
  for (const [id, i] of stopOf) {
    const stop = stops.get(id);
    const origins = boardingAreas.get(id) || [id];
    if (stop.stop_access === '1' || !(stations.has(station(stop)) || origins.some((origin) => edges.has(origin) || reverse.has(origin)))) continue;
    controlled.push(i);
    const reachable = paths(edges, origins);
    for (const [to, route] of reachable) {
      const served = stopOf.get(to) ?? (stops.get(to).location_type === '4' ? stopOf.get(stops.get(to).parent_station) : undefined);
      if (served != null && served !== i) links.push([i, served, ...pathRow(route)]);
      if (streetExit.has(to) && stops.get(to).coordinates) egress.push([i, ...stops.get(to).coordinates, ...pathRow(route)]);
    }
    for (const [from, route] of paths(reverse, origins)) {
      if (streetEntry.has(from) && stops.get(from).coordinates) access.push([i, ...stops.get(from).coordinates, ...pathRow(route)]);
    }
  }
  return { data:{ links, access, egress, controlled },
    stats:{ rows:rows.length, valid, links:links.length, entrances:new Set([...streetEntry, ...streetExit]).size } };
}
