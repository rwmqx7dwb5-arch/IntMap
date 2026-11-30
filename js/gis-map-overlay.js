/* Rectify the observed source pixels onto the GIS geographic lattice. The
 * renderer receives that lattice through the same raster door as other grids. */
export const KERNEL_VERSION = 'map-overlay-1';
const fail = (why, detail) => ({ ok: false, why, ...(detail && { detail }) });
const point = value => Array.isArray(value) && value.length === 2 && value.every(Number.isFinite);

// Clip the convex calibration hull against the crop's four half-planes.
function clippedHull(hull, [left, top, right, bottom]) {
  let polygon = hull;
  for (const [axis, edge, sign] of [[0,left,1],[0,right,-1],[1,top,1],[1,bottom,-1]]) {
    const output = [];
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i], b = polygon[(i+1)%polygon.length];
      const inA = sign*(a[axis]-edge) >= 0, inB = sign*(b[axis]-edge) >= 0;
      if (inA) output.push(a);
      if (inA !== inB) {
        const other = 1-axis;
        const t = (edge-a[axis])/(b[axis]-a[axis]);
        const pair = [];
        pair[axis] = edge;
        pair[other] = a[other]+t*(b[other]-a[other]);
        output.push(pair);
      }
    }
    polygon = output;
  }
  return polygon;
}

function insideHull(hull, [x,y]) {
  let side = 0;
  for (let i = 0; i < hull.length; i++) {
    const [ax,ay] = hull[i], [bx,by] = hull[(i+1)%hull.length];
    const cross = (bx-ax)*(y-ay) - (by-ay)*(x-ax);
    if (!cross) continue;
    const next = Math.sign(cross);
    if (side && side !== next) return false;
    side = next;
  }
  return side !== 0;
}

function overlayBounds(hull, locate, mercator) {
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
  // Sample each source-hull edge at the source pixel spacing. A curved
  // registration or a projected CRS can bow those edges in geographic space.
  for (let i = 0; i < hull.length; i++) {
    const [ax,ay] = hull[i], [bx,by] = hull[(i+1)%hull.length];
    const steps = Math.max(1, Math.ceil(Math.hypot(bx-ax, by-ay)));
    for (let j = 0; j < steps; j++) {
      const p = locate([ax+(bx-ax)*j/steps, ay+(by-ay)*j/steps]);
      if (!point(p)) return fail('map-overlay-transform-unavailable');
      const [lng,lat] = p;
      west = Math.min(west, lng); east = Math.max(east, lng);
      south = Math.min(south, lat); north = Math.max(north, lat);
    }
  }
  const bounds = [west,south,east,north];
  if (east-west > 180 || west < mercator[0] || east > mercator[2] || south < mercator[1] || north > mercator[3]) {
    return fail('map-overlay-extent-unsupported', { bounds });
  }
  if (!(east > west && north > south)) return fail('map-overlay-empty');
  return { ok: true, bounds };
}

export async function buildMapOverlay(gis, image, extent, fit, { signal } = {}) {
  if (signal?.aborted) return fail('cancelled');
  const { width: sourceWidth, height: sourceHeight, data } = image || {};
  const hull = fit?.calibrationHull;
  const mercator = gis?.crs?.projection('EPSG:3857')?.extent;
  const [left,top,right,bottom] = extent?.crop || [];
  if (!Array.isArray(hull) || hull.length < 3 || !hull.every(point) || !mercator ||
      !Number.isInteger(sourceWidth) || !Number.isInteger(sourceHeight) ||
      data?.length !== 4*sourceWidth*sourceHeight || ![left,top,right,bottom].every(Number.isInteger) ||
      !(0 <= left && left < right && right <= sourceWidth && 0 <= top && top < bottom && bottom <= sourceHeight) ||
      typeof extent.visible !== 'function' || typeof fit.locate !== 'function' || typeof fit.unlocate !== 'function') {
    return fail('map-overlay-transform-unavailable');
  }
  const polygon = clippedHull(hull, extent.crop);
  if (polygon.length < 3) return fail('map-overlay-empty');
  const region = overlayBounds(polygon, fit.locate, mercator);
  if (!region.ok) return region;
  const xs = polygon.map(([x]) => x), ys = polygon.map(([,y]) => y);
  const width = Math.max(1, Math.ceil(Math.max(...xs)-Math.min(...xs)));
  const height = Math.max(1, Math.ceil(Math.max(...ys)-Math.min(...ys)));
  let masked = 0, outsideCalibration = 0, sourceTransparent = 0, inverseFailure = 0;
  const output = await gis.raster.fromSamplerAsync({
    bounds: region.bounds, width, height, band: { name: 'source-rgba', quantity: { kind: 'category' } }, signal,
    sample(lng,lat) {
      const p = fit.unlocate([lng,lat]);
      if (!point(p)) { inverseFailure++; return null; }
      const [x,y] = p;
      const sx = Math.floor(x), sy = Math.floor(y);
      const sourceCentre = [sx+0.5,sy+0.5];
      if (!insideHull(hull,p) || !insideHull(hull,sourceCentre)) { outsideCalibration++; return null; }
      if (!extent.visible(x,y) || !extent.visible(...sourceCentre)) { masked++; return null; }
      const i = 4*(sy*sourceWidth+sx);
      if (!data[i+3]) { sourceTransparent++; return null; }
      // The GIS uses Float64, which represents every unsigned RGBA32 value
      // exactly. NaN is the GIS's missing value and remains transparent.
      return data[i]*0x1000000 + data[i+1]*0x10000 + data[i+2]*0x100 + data[i+3];
    },
  });
  if (!output.ok) return output;
  const metrics = { bounds: region.bounds, width, height, painted: output.filled, masked, outsideCalibration, sourceTransparent,
    inverseFailure, failed: output.failed, resampling: 'nearest', pixelEncoding: 'rgba32' };
  if (output.failed) return fail('map-overlay-transform-unavailable', metrics);
  if (!output.filled) return fail('map-overlay-empty', metrics);
  return { ok: true, raster: output.raster, metrics };
}
