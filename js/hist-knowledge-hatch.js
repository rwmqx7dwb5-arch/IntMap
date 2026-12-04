/* The map's exact missing surface, independent of the audit's cell ownership. */
import { KNOW, measure, polysOf, scan } from './hist-knowledge.js';
import area from '@turf/area';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { difference as preciseDifference } from '@turf/turf';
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
    const feature = geometry => ({ type: 'Feature', properties: {}, geometry });
    const collection = features => ({ type: 'FeatureCollection', features });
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
  const m = measure(polities, units, opts.res || KNOW.res);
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
  return { measure: m, areas: { type: 'FeatureCollection', features: areas }, labels: { type: 'FeatureCollection', features: labels } };
}
