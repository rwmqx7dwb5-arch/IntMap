/* A reviewed historical join uses only the two OHM faces named by the evidence. */
import clipping from 'polygon-clipping';
import { geometryOf, repoolGeometry } from '../histborders/precision.mjs';

const samePoint = ([x, y], [a, b]) => x === a && y === b;
const atPrecision = (value, decimals) => +value.toFixed(decimals);

/* Translate the cross products to the first point so small slivers at real
   longitudes do not disappear in subtraction of two large products. */
function ringArea(ring) {
  const [x, y] = ring[0];
  let area = 0;
  for (let i = 1; i + 1 < ring.length; i++) {
    const [a, b] = ring[i], [c, d] = ring[i + 1];
    area += (a - x) * (d - y) - (c - x) * (b - y);
  }
  return Math.abs(area) / 2;
}

const areaOf = polys => polys.reduce((area, [shell, ...holes]) => (
  area + ringArea(shell) - holes.reduce((total, ring) => total + ringArea(ring), 0)
), 0);

function validRing(ring, decimals) {
  return Array.isArray(ring) && ring.length >= 4
    && ring.every(p => Array.isArray(p) && p.length === 2 && p.every(value => (
      Number.isFinite(value) && atPrecision(value, decimals) === value
    )))
    && samePoint(ring[0], ring.at(-1)) && ringArea(ring) > 0;
}

function checkFace(face, decimals) {
  if (!Array.isArray(face) || !face.length || !face.every(poly => (
    Array.isArray(poly) && poly.length && poly.every(ring => validRing(ring, decimals))
  )) || areaOf(face) <= 0) {
    throw new Error('A reviewed join needs a nonempty MultiPolygon on the published coordinate grid');
  }
}

function extent(ring) {
  const bounds = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of ring) {
    bounds[0] = Math.min(bounds[0], x);
    bounds[1] = Math.min(bounds[1], y);
    bounds[2] = Math.max(bounds[2], x);
    bounds[3] = Math.max(bounds[3], y);
  }
  return bounds;
}

function segments(face) {
  return face.flatMap(poly => poly.flatMap(ring => ring.slice(1).flatMap((b, i) => {
    const a = ring[i];
    return samePoint(a, b) ? [] : [{ a, b, bounds: extent([a, b]) }];
  })));
}

const reaches = (a, b, margin) => a[0] - margin <= b[2] && a[1] - margin <= b[3]
  && a[2] + margin >= b[0] && a[3] + margin >= b[1];

function strip([ax, ay], [bx, by], margin) {
  const dx = bx - ax, dy = by - ay;
  const factor = margin / Math.hypot(dx, dy);
  const x = dx * factor, y = dy * factor;
  const first = [ax - x + y, ay - y - x];
  return [[first, [bx + x + y, by + y - x], [bx + x - y, by + y + x], [ax - x - y, ay - y + x], first]];
}

/* Intersections may fall between grid points. Rounding can change land only
   within the distance a vertex can move. Check the entire difference against
   the union of those local strips, including near holes, rather than comparing
   a fixed percentage of a potentially very large department. */
function onlyRounding(difference, boundary, margin) {
  if (!difference.length) return true;
  const edges = segments(boundary);
  const length = edges.reduce((sum, { a, b }) => sum + Math.hypot(a[0] - b[0], a[1] - b[1]), 0);
  if (areaOf(difference) > 2 * margin * (length + 2 * margin * edges.length)) return false;
  return difference.every(poly => {
    const bounds = extent(poly[0]);
    const paths = edges.filter(edge => reaches(edge.bounds, bounds, margin * Math.SQRT2))
      .map(({ a, b }) => strip(a, b, margin));
    // The scale-derived term below only admits roundoff in polygon clipping.
    return paths.length && areaOf(clipping.difference(poly, ...paths)) <= Number.EPSILON * margin;
  });
}

function onGrid(polys, decimals) {
  const snap = ring => ring.map(p => p.map(value => atPrecision(value, decimals)))
    .filter((point, i, all) => !i || !samePoint(point, all[i - 1]));
  const rounded = polys.flatMap(([shell, ...holes]) => {
    const outer = snap(shell);
    if (outer.length < 4 || !ringArea(outer)) return [];
    return [[outer, ...holes.map(snap).filter(ring => ring.length >= 4 && ringArea(ring) > 0)]];
  });
  return rounded.length ? clipping.union(rounded) : [];
}

/** Join MultiPolygon coordinate arrays at the caller's coarse or detail precision. */
export function joinReviewedGeometry(before, donor, decimals) {
  if (!Number.isInteger(decimals) || decimals < 0 || 10 ** (-decimals) <= Number.EPSILON * 360) {
    throw new Error('A reviewed join needs an explicit published coordinate precision');
  }
  checkFace(before, decimals);
  checkFace(donor, decimals);
  const exact = clipping.union(before, donor);
  const attached = poly => areaOf(clipping.intersection(poly, before)) > 0;
  if (!exact.every(attached)) throw new Error('A reviewed donor contains detached ground');

  const margin = 10 ** (-decimals) / Math.SQRT2 + Number.EPSILON * 360;
  if (onlyRounding(clipping.difference(donor, before), before, margin)) return before;

  const merged = onGrid(exact, decimals);
  checkFace(merged, decimals);
  if (!merged.every(attached)
      || !onlyRounding(clipping.difference(exact, merged), merged, margin)
      || !onlyRounding(clipping.difference(merged, exact), exact, margin)) {
    throw new Error('A reviewed join changes covered ground beyond the published rounding grid');
  }
  return merged;
}

/** Apply the ledger's joins to relation rows and re-pool their validated geometry. */
export function applyReviewedGeometry(data, ledger) {
  const joins = ledger?.shapeJoins ?? [];
  if (!Array.isArray(joins)) throw new Error('Reviewed shape joins must be a list');
  if (!joins.length) return { data, joined: 0 };

  const locations = new Map();
  for (const [i, row] of data.feats.entries()) {
    const id = row[10];
    if (!id) continue;
    const indices = locations.get(id) || [];
    indices.push(i);
    locations.set(id, indices);
  }
  const used = new Set();
  const donors = new Set(joins.map(review => review?.donor));
  const replacements = new Map();
  for (const review of joins) {
    const { donor, recipients, history, sources } = review ?? {};
    const validSources = Array.isArray(sources) && sources.length && sources.every(source => {
      const citation = typeof source === 'string' ? source : source?.url;
      return typeof citation === 'string' && citation.trim();
    });
    if (!Number.isSafeInteger(donor) || donor <= 0 || !Array.isArray(recipients) || !recipients.length
        || typeof history !== 'string' || !history.trim() || !validSources) {
      throw new Error('A reviewed shape join needs relation IDs, history and sources');
    }
    for (const id of recipients) {
      if (!Number.isSafeInteger(id) || id <= 0 || used.has(id) || donors.has(id)) {
        throw new Error('A reviewed recipient must occur once and cannot also be a donor: ' + id);
      }
      used.add(id);
    }
    const present = recipients.filter(id => locations.has(id));
    if (!present.length) continue;
    const getRow = id => {
      const hits = locations.get(id);
      if (hits?.length !== 1) throw new Error('A reviewed join needs exactly one OHM row for relation ' + id);
      return hits[0];
    };
    const source = geometryOf(data, data.feats[getRow(donor)]);
    for (const id of present) {
      const index = getRow(id);
      const before = geometryOf(data, data.feats[index]);
      try {
        const next = joinReviewedGeometry(before, source, data.decimals ?? data.precision?.decimals);
        if (next !== before) replacements.set(index, next);
      } catch (error) {
        throw new Error('Reviewed OHM join ' + donor + ' → ' + id + ': ' + error.message, { cause: error });
      }
    }
  }

  if (!replacements.size) return { data, joined: 0 };
  /* Precision refresh conservatively rejects fewer rings or faces. The review
     has already certified this change, so stage it before reusing the pool. */
  const rings = data.rings.slice();
  const feats = data.feats.map((row, i) => {
    const shape = replacements.get(i);
    if (!shape) return row;
    const next = row.slice();
    next[8] = shape.map(poly => poly.map(ring => rings.push(ring) - 1));
    return next;
  });
  const pooled = repoolGeometry({ ...data, rings, feats }, () => null);
  return { data: pooled.data, joined: replacements.size };
}
