import { area, booleanPointInPolygon, featureCollection, lineString, point, polygonize } from '@turf/turf';
import clipping from 'polygon-clipping';
import { archivalEdgeKey } from '../../../js/hist-archival-territory.js';

const packPoint = ([x, y]) => [x, y].map(value => Math.round(value * 1e5) / 1e5);
const basis = ([x, y]) => [1, x / 1000, y / 1000, x * y / 1e6];

// Least-squares bilinear fit to every labelled graticule intersection on the scan.
export function georeference(controls) {
  const terms = controls.map(([pixels]) => basis(pixels));
  const matrix = Array.from({ length: 4 }, (_, i) => Array.from({ length: 6 }, (_, j) =>
    terms.reduce((sum, row, n) => sum + row[i] * (j < 4 ? row[j] : controls[n][1][j - 4]), 0)));
  for (let i = 0; i < 4; i++) {
    const divisor = matrix[i][i];
    if (Math.abs(divisor) < 1e-9) throw new Error('The graticule controls cannot determine a bilinear transform');
    matrix[i] = matrix[i].map(value => value / divisor);
    for (let j = 0; j < matrix.length; j++) {
      if (j === i) continue;
      const multiple = matrix[j][i];
      matrix[j] = matrix[j].map((value, k) => value - multiple * matrix[i][k]);
    }
  }
  return pixels => {
    const terms = basis(pixels);
    return packPoint([4, 5].map(j => terms.reduce((sum, term, i) => sum + term * matrix[i][j], 0)));
  };
}

function coordinates({ image, exterior, lines, seeds }) {
  if (!image) return { exterior, lines, seeds };
  const project = georeference(image.controls);
  return {
    exterior: exterior.map(project),
    lines: lines.map(line => line.map(project)),
    seeds: Object.fromEntries(Object.entries(seeds).map(([id, pixels]) => [id, project(pixels)])),
  };
}

export function partition(trace) {
  const { exterior, lines, seeds } = coordinates(trace);
  const faces = polygonize(featureCollection([exterior, ...lines].map(line => lineString(line)))).features;
  const parent = [[exterior]];
  const units = new Map();
  for (const face of faces) {
    const matches = Object.keys(seeds).filter(id => booleanPointInPolygon(point(seeds[id]), face));
    if (matches.length !== 1 || units.has(matches[0])) {
      throw new Error(`${trace.date}: expected one unused district seed in each polygon, found ${matches.join(', ')}`);
    }
    units.set(matches[0], [face.geometry.coordinates]);
  }
  if (units.size !== Object.keys(seeds).length) {
    throw new Error(`${trace.date}: expected ${Object.keys(seeds).length} polygons, traced ${units.size}`);
  }
  const union = clipping.union(...units.values());
  const sqm = coordinates => area({ type: 'MultiPolygon', coordinates });
  const missing = sqm(clipping.xor(parent, union));
  const overlap = [...units.values()].reduce((sum, unit) => sum + sqm(unit), 0) - sqm(union);
  if (missing > 1 || overlap > 1) throw new Error(`${trace.date}: ${missing} m² missing, ${overlap} m² overlapping`);
  return { parent, units, areaKm2: sqm(union) / 1e6 };
}

// A dated territorial cut can meet the middle of a traced exterior segment.
// Insert that exact intersection into the parent ring without moving a source vertex.
export function nodeExterior(parent, pieces) {
  const candidates = pieces.flat(3);
  return parent.map(poly => poly.map(ring => ring.slice(1).flatMap((end, i) => {
    const start = ring[i];
    const dx = end[0] - start[0], dy = end[1] - start[1];
    const length = dx * dx + dy * dy;
    const cuts = new Map();
    for (const point of candidates) {
      const px = point[0] - start[0], py = point[1] - start[1];
      const fraction = (px * dx + py * dy) / length;
      if (fraction <= 1e-9 || fraction >= 1 - 1e-9 || Math.abs(dx * py - dy * px) > 1e-11) continue;
      cuts.set(fraction, point);
    }
    return [start, ...[...cuts].sort(([a], [b]) => a - b).map(([, point]) => point)];
  }).concat([ring.at(-1)])));
}


const ringEdges = ring => ring.slice(1).map((end, i) => [ring[i], end]);
const polygonEdges = coordinates => coordinates.flatMap(polygon => polygon.flatMap(ringEdges));

function coversPoint([a, b], p) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const px = p[0] - a[0];
  const py = p[1] - a[1];
  const lengthSquared = dx * dx + dy * dy;
  const along = dx * px + dy * py;
  return lengthSquared > 0 && Math.abs(px * dy - py * dx) <= 1e-11 && along >= -1e-11 && along <= lengthSquared + 1e-11;
}

// The opposite party's documented limit constrains the fill only where the source observes it.
export function clipUnsettledExterior(part, withheld, line) {
  if (line.length < 2) throw new Error('The dated exterior limit needs at least two points');
  const first = line[0];
  const last = line.at(-1);
  const south = Math.min(first[1], last[1]);
  const north = Math.max(first[1], last[1]);
  if (south === north || line.some(([, lat]) => lat < south || lat > north))
    throw new Error('The dated exterior limit must end at the extremes of its observed latitude band');
  const east = Math.max(...part.parent.flat(2).map(([lon]) => lon), ...line.map(([lon]) => lon)) + 1;
  const mask = [...line, [east, last[1]], [east, first[1]], first];
  const cut = [[mask]];
  const units = new Map();
  let changed = false;
  for (const [id, coords] of part.units) {
    if (!clipping.intersection(coords, cut).length) {
      units.set(id, coords);
      continue;
    }
    const inside = clipping.difference(coords, cut);
    if (!inside.length) throw new Error(`The dated exterior limit removed the entire district ${id}`);
    units.set(id, inside);
    changed = true;
  }
  if (!changed) throw new Error('The dated exterior limit did not trim the archival exterior');

  const pieces = [...units.values()];
  const parent = nodeExterior(clipping.union(...pieces), [part.parent, ...pieces, cut]);
  for (const [id, coords] of units) units.set(id, nodeExterior(coords, [parent, ...pieces]));

  const oldOmissions = new Set(withheld.map(edge => archivalEdgeKey(...edge)));
  const oldStrokes = polygonEdges(part.parent).filter(edge => !oldOmissions.has(archivalEdgeKey(...edge)));
  const strokes = new Set(oldStrokes.map(edge => archivalEdgeKey(...edge)));
  const border = polygonEdges(parent);
  const keys = new Set(border.map(edge => archivalEdgeKey(...edge)));
  if (oldStrokes.some(edge => !keys.has(archivalEdgeKey(...edge))))
    throw new Error('The dated exterior limit cut an ordinary archival frontier edge');
  const districtEdges = new Set([...units.values()].flatMap(polygonEdges).map(edge => archivalEdgeKey(...edge)));
  if (border.some(edge => !districtEdges.has(archivalEdgeKey(...edge))))
    throw new Error('The trimmed country and districts have different exterior vertices');
  const omissions = border.filter(edge => !strokes.has(archivalEdgeKey(...edge)));
  const unconfirmed = [...withheld, ...ringEdges(mask)];
  if (omissions.some(edge => !unconfirmed.some(segment => edge.every(p => coversPoint(segment, p)))))
    throw new Error('The trimmed exterior introduced an unsupported segment');

  return { parent, units, withheld: omissions, areaKm2: area({ type: 'MultiPolygon', coordinates: parent }) / 1e6 };
}
