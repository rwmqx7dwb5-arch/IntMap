/* Dated geometry is only needed for dates that have surface observations. */
import { geojsonRbush } from '@turf/turf';
import { hatchGeometry, unknownGround } from './hist-knowledge-hatch.js';

const { bboxOf, overlaps, polysOf, multi, feature, collection, polygonClipping,
  preciseIntersection, preciseDifference, preciseUnion } = hatchGeometry;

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

export function unknownGroundWithEvidence(polities, units, options = {}) {
  if (!options.evidence?.length) return unknownGround(polities, units, options);
  const observations = indexObservations(options.evidence), sources = new Set();
  return unknownGround(polities, units, {
    ...options,
    surface: { sources, clip: (polygon, box, reference) => applyObservations(polygon, box, reference, observations, sources) },
  });
}
