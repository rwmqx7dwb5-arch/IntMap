/* The map's exact missing surface, independent of the audit's cell ownership. */
import { KNOW, measure, polysOf, scan } from './hist-knowledge.js';
import area from '@turf/area';
import bboxClip from '@turf/bbox-clip';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { difference as preciseDifference, geojsonRbush, intersect as preciseIntersection } from '@turf/turf';
import preciseUnion from '@turf/union';
import polygonClipping from 'polygon-clipping';

export { polysOf };

function bboxOf(polys) {
  const b = [180, 90, -180, -90];
  for (const poly of polys) for (const p of (poly[0] || [])) {
    if (p[0] < b[0]) b[0] = p[0]; if (p[1] < b[1]) b[1] = p[1]; if (p[0] > b[2]) b[2] = p[0]; if (p[1] > b[3]) b[3] = p[1];
  }
  return b;
}
const overlaps = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const multi = coordinates => ({ type: 'MultiPolygon', coordinates });
const feature = geometry => ({ type: 'Feature', properties: {}, geometry });
const collection = features => ({ type: 'FeatureCollection', features });

/* Coverage targets are today's comparison ground. Political outlines can
   contain territorial waters; use the coast before measuring or shading them.
   Keep the dated source geometries themselves as the inputs for known ground. */
function restrictToLand(polities, land, evidence, marineReference) {
  const masks = land.map(polygon => ({
    polygon, box: bboxOf([polygon]), shape: feature({ type: 'Polygon', coordinates: polygon }),
  }));
  const observations = indexObservations(evidence);
  const ocean = indexObservations(marineReference ? [marineReference] : []);
  const sources = new Set();
  const referenceSources = new Set();
  const referencePolities = [];
  const clipped = polities.map(pol => {
    const baseline = [];
    const polys = pol.polys.flatMap(polygon => {
      const box = bboxOf([polygon]);
      const candidates = masks.filter(mask => overlaps(box, mask.box));
      let reference = [];
      try {
        // Trim distant edges before the intersection. The rectangular cut lies
        // outside the target, including where a target edge spans its own box.
        const frame = box.map((value, index) => value + (index < 2 ? -1e-6 : 1e-6));
        const nearby = candidates.map(({ shape }) =>
          bboxClip(shape, frame).geometry.coordinates).filter(poly => poly.length);
        if (nearby.length) reference = polygonClipping.intersection([polygon], nearby);
      } catch (_) {
        const boundaries = candidates.map(mask => mask.shape);
        const mask = boundaries.length === 1 ? boundaries[0] : preciseUnion(collection(boundaries));
        if (mask) reference = polysOf(preciseIntersection(collection([feature(multi([polygon])), mask]))?.geometry);
      }
      reference = applyObservations(polygon, box, reference, ocean, referenceSources);
      for (const part of reference) baseline.push(part);
      return applyObservations(polygon, box, reference, observations, sources);
    });
    referencePolities.push({ ...pol, polys: baseline });
    return { ...pol, polys };
  });
  return { polities: clipped, referencePolities, sources: [...sources], referenceSources:[...referenceSources] };
}

function indexObservations(evidence) {
  const levels = new Map();
  for (const { priority, features, ...receipt } of evidence || []) {
    if (!levels.has(priority)) levels.set(priority, []);
    for (const row of features) {
      const kind = row.properties?.surface;
      if (kind !== 'land' && kind !== 'water') continue;
      for (const poly of polysOf(row.geometry)) {
        levels.get(priority).push({
          type: 'Feature', geometry: { type: 'Polygon', coordinates: poly }, bbox: bboxOf([poly]),
          properties: { kind, receipt },
        });
      }
    }
  }
  return [...levels].sort(([a], [b]) => a - b).map(([, rows]) => geojsonRbush().load(rows));
}

const decimalClipper = {
  intersection: (...shapes) => polysOf(preciseIntersection(collection(shapes.map(shape => feature(multi(shape)))))?.geometry),
  difference: (...shapes) => polysOf(preciseDifference(collection(shapes.map(shape => feature(multi(shape)))))?.geometry),
  union: (...shapes) => {
    const populated = shapes.filter(shape => shape.length);
    if (populated.length <= 1) return populated[0] || [];
    return polysOf(preciseUnion(collection(populated.map(shape => feature(multi(shape)))))?.geometry);
  },
};

function applyObservationLevel(clipper, polygon, reference, rows) {
  const land = [], water = [], sources = new Set();
  for (const row of rows) {
    const inside = clipper.intersection([polygon], [row.geometry.coordinates]);
    if (!inside.length) continue;
    (row.properties.kind === 'land' ? land : water).push(inside);
    sources.add(row.properties.receipt);
  }
  if (!sources.size) return { reference, sources };
  // Equal-precision disagreements leave the lower-precision/reference surface in place.
  const dry = land.length ? clipper.union(...land) : [];
  const wet = water.length ? clipper.union(...water) : [];
  const confirmedDry = wet.length && dry.length ? clipper.difference(dry, wet) : dry;
  const confirmedWet = wet.length && dry.length ? clipper.difference(wet, dry) : wet;
  if (confirmedDry.length) reference = clipper.union(reference, confirmedDry);
  if (confirmedWet.length && reference.length) reference = clipper.difference(reference, confirmedWet);
  return { reference, sources: confirmedDry.length || confirmedWet.length ? sources : [] };
}

function applyObservations(polygon, box, reference, observations, sources) {
  for (const index of observations) {
    const nearby = index.search(box).features.filter(row => overlaps(box, row.bbox));
    if (!nearby.length) continue;
    let result;
    try { result = applyObservationLevel(polygonClipping, polygon, reference, nearby); }
    catch (_) { result = applyObservationLevel(decimalClipper, polygon, reference, nearby); }
    reference = result.reference;
    for (const receipt of result.sources) sources.add(receipt);
  }
  return reference;
}

function subtractKnown(polys, records) {
  const cuts = records.map(record => record.polygon);
  try {
    const land = polygonClipping.union(polys);
    let missing;
    try { missing = polygonClipping.difference(land, ...cuts); }
    catch (_) { missing = polygonClipping.difference(land, polygonClipping.union(...cuts)); }
    return { land, missing };
  } catch (_) {
    // Coincident and nearly collinear historic edges can defeat the floating
    // point sweep. Repeat the same operation with Turf's decimal clipper.
    const subject = feature(multi(polys));
    const land = preciseUnion(collection([subject, subject]));
    if (!land) return { land: [], missing: [] };
    const cut = preciseDifference(collection([land, ...records.map(record =>
      feature({ type: 'Polygon', coordinates: record.polygon }))]));
    return { land: polysOf(land.geometry), missing: polysOf(cut?.geometry) };
  }
}


/** Place a label strictly inside the actual missing surface. */
function gapLabel(polygons, resolution) {
  let longest = 0, bestOffset = Infinity, label = null;
  for (const polygon of polygons) {
    const [x0, y0, east, north] = bboxOf([polygon]);
    const width = east - x0, height = north - y0;
    if (width < longest || height <= 0) continue;
    const res = Math.max(height / 128, Math.min(width / 8, height / 8, resolution));
    const win = { x0, y0, res, NX: Math.ceil(width / res), NY: Math.ceil(height / res) };
    const geometry = { type: 'Polygon', coordinates: polygon };
    scan(win, polygon, (row, first, last) => {
      const span = (last - first + 1) * res;
      const y = y0 + (row + 0.5) * res;
      const offset = Math.abs(y - (y0 + north) / 2) / height;
      if (span < longest || (span === longest && offset >= bestOffset)) return;
      const point = [x0 + (first + last + 1) * res / 2, y];
      if (booleanPointInPolygon(point, geometry, { ignoreBoundary: true })) {
        longest = span;
        bestOffset = offset;
        label = point;
      }
    });
  }
  return label;
}

/**
 * Exact missing ground for each displayed target. The percentage is the
 * covered share of that target's area, even where multiple targets overlap.
 * The separately returned world measure retains exclusive cell ownership.
 */
export function unknownGround(polities, units, opts = {}) {
  const surface = opts.land ? restrictToLand(polities, opts.land, opts.evidence, opts.marineReference)
    : { polities, referencePolities: polities, sources: [], referenceSources:[] };
  polities = surface.polities;
  const res = opts.res || KNOW.res;
  const m = measure(surface.referencePolities, units, res);
  const datedMeasure = surface.sources.length ? measure(polities, units, res) : null;
  const resolution = opts.fineRes || KNOW.fineRes;
  const records = units.flatMap(unit => unit.polys.map(polygon => ({ polygon, box: bboxOf([polygon]) })));
  const areas = [], labels = [];
  for (const pol of polities) {
    if (!pol.polys.length) continue;
    const boxes = pol.polys.map(polygon => bboxOf([polygon]));
    const covered = records.filter(record => boxes.some(box => overlaps(box, record.box)));
    let missing = pol.polys, fraction = 0;
    if (covered.length) {
      const result = subtractKnown(pol.polys, covered);
      missing = result.missing;
      if (!missing.length) continue;
      const total = area(multi(result.land));
      if (total > 0) fraction = Math.min(1, Math.max(0, 1 - area(multi(missing)) / total));
    }
    const kind = fraction > Number.EPSILON ? 'partial' : 'none';
    const percent = fraction * 100;
    const edge = Math.min(percent, 100 - percent);
    const decimals = edge > 0 && edge < 0.05 ? 1 - Math.floor(Math.log10(edge)) : 1;
    const pct = Number(percent.toFixed(decimals));
    const properties = { kind, nm: pol.nm || '', pct };
    areas.push({ type: 'Feature', geometry: multi(missing), properties });
    const label = gapLabel(missing, resolution);
    if (label) labels.push({ type: 'Feature', geometry: { type: 'Point', coordinates: label }, properties });
  }
  return { measure: m, datedMeasure, surfaceSources: surface.sources, referenceSurfaceSources:surface.referenceSources,
    areas: { type: 'FeatureCollection', features: areas }, labels: { type: 'FeatureCollection', features: labels } };
}
