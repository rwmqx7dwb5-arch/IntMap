import ledger from '../data/hist-admin-member-ways.json' with { type: 'json' };
import { samePlace } from './border-same-place.js';
import { boxOf } from './routing-ops.js';

export const memberSpansFor = (source, claim) => ledger.sources[source]?.claims[claim];

const key = point => point.join(',');
const edgeKey = (a, b) => {
  const left = key(a), right = key(b);
  return left < right ? `${left}/${right}` : `${right}/${left}`;
};
const lineParts = ({ geometry }) => geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates;
const lineWith = (feature, coordinates, way = null) => ({
  ...feature,
  geometry: { type: 'LineString', coordinates },
  properties: way == null ? feature.properties : { ...feature.properties, sharedMemberWay: way },
});

export function memberWayCoordinates(geometry, [, polygonIndex, ringIndex, start, signedLength]) {
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  const ring = polygons[polygonIndex]?.[ringIndex];
  const count = Math.abs(signedLength);
  if (!ring || count < 2 || count > ring.length || start < 0 || start >= ring.length - 1) return [];
  const modulus = ring.length - 1, direction = Math.sign(signedLength);
  return Array.from({ length: count }, (_, i) => ring[(start + i * direction + modulus) % modulus]);
}

export function visibleMemberWays(tiles, date, level, eligible = null) {
  const active = new Map();
  for (const feature of tiles) {
    const p = feature.properties;
    if (+p?.admin_level !== level || (eligible && !eligible.has(p.osm_id)) || !Number.isFinite(p.osm_id) || !Number.isFinite(p.start_decdate) || p.start_decdate > date) continue;
    if (p.end_decdate == null ? p.end_date : p.end_decdate <= date || !Number.isFinite(p.end_decdate)) continue;
    if (!active.has(p.osm_id)) active.set(p.osm_id, []);
    active.get(p.osm_id).push(feature);
  }
  return active;
}

function supportedEdges(geometry, spans, visible, epsKm) {
  const result = new Map();
  for (const span of spans) {
    const [id] = span;
    if (!visible.has(id)) continue;
    const boxes = visible.get(id).map(tile => boxOf(tile.geometry)).filter(Boolean);
    const coordinates = memberWayCoordinates(geometry, span);
    for (let i = 1; i < coordinates.length; i++) {
      const a = coordinates[i - 1], b = coordinates[i];
      const dy = epsKm / 110;
      const dx = dy / Math.max(0.05, Math.cos(Math.max(Math.abs(a[1]), Math.abs(b[1])) * Math.PI / 180));
      if (!boxes.some(([w, s, e, n]) => Math.max(a[0], b[0]) + dx >= w && Math.min(a[0], b[0]) - dx <= e &&
        Math.max(a[1], b[1]) + dy >= s && Math.min(a[1], b[1]) - dy <= n)) continue;
      const edge = edgeKey(a, b);
      if (!result.has(edge)) result.set(edge, id);
      else if (result.get(edge) !== id) result.set(edge, null);
    }
  }
  return result;
}

function separateMemberRuns(features, edges) {
  const remainder = [], members = new Map();
  for (const feature of features) {
    for (const part of lineParts(feature)) {
      let last = null, start = 0;
      const flush = end => {
        if (end <= start) return;
        const line = lineWith(feature, part.slice(start, end + 1));
        if (last == null) remainder.push(line);
        else {
          if (!members.has(last)) members.set(last, []);
          members.get(last).push(line);
        }
      };
      for (let i = 1; i < part.length; i++) {
        const member = edges.get(edgeKey(part[i - 1], part[i])) ?? null;
        if (member === last) continue;
        flush(i - 1);
        start = i - 1;
        last = member;
      }
      flush(part.length - 1);
    }
  }
  return { remainder, members };
}

/* Identity comes from the publisher's relation membership and the original
   ring vertices, never from nearby geometry. Geometry only verifies the
   portion of that exact way which the live tile is still drawing. */
export function alignMemberWayInk(strokes, recordGeometry, memberSpans, tilesById, epsKm) {
  if (!strokes.length || !memberSpans?.length || !tilesById.size) return strokes;
  const edges = supportedEdges(recordGeometry, memberSpans, tilesById, epsKm);
  if (!edges.size) return strokes;
  const { remainder, members } = separateMemberRuns(strokes, edges);
  let changed = false;
  for (const [way, runs] of members) {
    for (const run of runs) {
      const match = samePlace([run], tilesById.get(way), {
        epsKm, stepKm: epsKm / 2, align: true, preserveUnmatched: true,
        alignProperties: source => ({ ...source.properties, sharedMemberWay: way }),
      });
      if (!match.matchedKm) { remainder.push(run); continue; }
      changed = true;
      remainder.push(...match.era);
      if (match.aligned) remainder.push(...match.aligned);
      else for (const tile of match.modern) {
        for (const part of lineParts(tile)) remainder.push(lineWith(run, part, way));
      }
    }
  }
  return changed ? remainder : strokes;
}
