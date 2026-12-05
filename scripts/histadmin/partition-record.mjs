import clipping from 'polygon-clipping';

const interpolate = (p, a, b) => (p - a) / (b - a);
const between = (a, b, fraction) => a + (b - a) * fraction;

/**
 * Recover WGS84 from intersections of two printed meridians with parallel lines.
 * Local interpolation also accounts for the unequal spacing and skew of a scan.
 */
export function locateOnGraticule(intersections, primeMeridian) {
  const parallels = Map.groupBy(intersections, point => point[3]);
  const grid = [...parallels].sort(([a], [b]) => b - a).map(([, points]) => {
    if (points.length !== 2) throw new Error('Each graticule parallel must have two intersections');
    return points.toSorted((a, b) => a[2] - b[2]);
  });
  if (grid.length < 2) throw new Error('The graticule must have at least two parallels');
  return ([x, y]) => {
    const atX = ([a, b]) => between(a[1], b[1], interpolate(x, a[0], b[0]));
    const below = grid.findIndex((pair, index) => index > 0 && y <= atX(pair));
    const lower = below < 0 ? grid.length - 1 : below;
    const upper = lower - 1;
    const f = interpolate(y, atX(grid[upper]), atX(grid[lower]));
    const [a, b] = grid[upper], [c, d] = grid[lower];
    const lon = between(a[2], b[2], interpolate(x, between(a[0], c[0], f), between(b[0], d[0], f)));
    return [lon + primeMeridian, between(a[3], c[3], f)];
  };
}

/** A north-to-south source line divides land between two administrative units.
 *  The closing paths leave the dated parent on either side. Nothing outside
 *  the parent is included in either district. */
export function partitionDatedLand(parent, trace) {
  if (!parent.length || trace.length < 2 || trace.some((p, i) => i && p[1] >= trace[i - 1][1]))
    throw new Error('A partition needs land and a continuous north-to-south trace');
  let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
  for (const polygon of parent) for (const [lon, lat] of polygon[0]) {
    west = Math.min(west, lon);
    east = Math.max(east, lon);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  const start = trace[0], end = trace.at(-1);
  if (start[1] <= north || end[1] >= south)
    throw new Error('The partition trace must reach through the full dated parent');
  const partition = longitude => clipping.intersection(parent, [[[
    ...trace, [longitude, end[1]], [longitude, start[1]], start,
  ]]]);
  return { west: partition(west - 1), east: partition(east + 1) };
}

/** Both sides of the same partition share the source line. The coast and the
 *  enclosing administration's perimeter belong to their own drawing supplies. */
export function internalPartitionBoundary({ west, east }) {
  const key = (a, b) => [a.join(','), b.join(',')].sort().join('/');
  const segments = new Set();
  for (const polygon of east) for (const ring of polygon)
    for (let i = 1; i < ring.length; i++) segments.add(key(ring[i - 1], ring[i]));
  const lines = [];
  for (const polygon of west) for (const ring of polygon) {
    let line = [];
    for (let i = 1; i < ring.length; i++) {
      if (segments.has(key(ring[i - 1], ring[i]))) {
        if (!line.length) line.push(ring[i - 1]);
        line.push(ring[i]);
      } else if (line.length) {
        lines.push(line);
        line = [];
      }
    }
    if (line.length) lines.push(line);
  }
  return lines;
}
