import { readFileSync } from 'node:fs';
import pc from 'polygon-clipping';

const plates = new Map();
const plateKey = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const radians = Math.PI / 180;

function projection(registration) {
  const { conic: [n, c, meridian], offset: [x0, y0],
    longitudeAxis: [xx, xy], latitudeAxis: [yx, yy] } = registration;
  const det = xx * yy - xy * yx;
  const isAlbers = registration.model === 'albers-affine';
  const isLambert = registration.model === 'lambert-conformal-conic-affine';
  if ((!isAlbers && !isLambert) || !Number.isFinite(det) || det === 0 || !Number.isFinite(n) || n === 0) {
    throw new Error('Invalid historical plate registration');
  }
  return {
    toPixels(lon, lat) {
      const angle = n * (lon - meridian) * radians;
      const phi = lat * radians;
      const radius = isAlbers ? Math.sqrt(c - 2 * n * Math.sin(phi)) : Math.tan(Math.PI / 4 + phi / 2) ** -n;
      const x = radius * Math.sin(angle), y = radius * Math.cos(angle);
      return [x0 + xx * x + yx * y, y0 + xy * x + yy * y];
    },
    toGeographic(px, py) {
      const dx = px - x0, dy = py - y0;
      const x = (yy * dx - yx * dy) / det, y = (xx * dy - xy * dx) / det;
      const lon = meridian + Math.atan2(x, y) / (n * radians);
      const phi = isAlbers ? Math.asin((c - x * x - y * y) / (2 * n)) : 2 * Math.atan(Math.hypot(x, y) ** (-1 / n)) - Math.PI / 2;
      const lat = phi / radians;
      if (!Number.isFinite(lon) || !Number.isFinite(lat)) throw new Error('Invalid geographic coordinate on historical plate');
      return [lon, lat];
    },
  };
}

export function measurePlateRegistration({ registration }, group = 'check') {
  const map = projection(registration);
  const errors = registration.controls.filter((row) => row[4] === group).map(([lon, lat, px, py]) => {
    const [x, y] = map.toPixels(lon, lat);
    return Math.hypot(x - px, y - py);
  });
  if (!errors.length) throw new Error('Historical plate needs independent registration controls');
  return {
    count: errors.length,
    rms: Math.sqrt(errors.reduce((sum, error) => sum + error * error, 0) / errors.length),
    max: Math.max(...errors),
  };
}

export function registerPlateLine({ plate, registration }, pixels) {
  const [width, height] = plate.size;
  const map = projection(registration);
  if (pixels.length < 2) throw new Error('Historical plate trace needs at least two pixels');
  return pixels.map(([x, y]) => {
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 0 || x >= width || y < 0 || y >= height) {
      throw new Error('Historical plate trace is outside the scan');
    }
    return map.toGeographic(x, y);
  });
}

function samePoint(a, b) {
  return a && b && a[0] === b[0] && a[1] === b[1];
}

export function registerPlateRing(plate, arcs) {
  const ring = [];
  for (const { pixels, arc: id, reverse } of arcs) {
    const traced = pixels ?? plate.arcs?.find((trace) => trace.id === id)?.pixels;
    if (!traced) throw new Error('Unknown historical plate arc: ' + id);
    const arc = registerPlateLine(plate, reverse ? traced.slice().reverse() : traced);
    if (ring.length && !samePoint(ring.at(-1), arc[0])) throw new Error('Historical plate arcs are disconnected');
    ring.push(...(ring.length ? arc.slice(1) : arc));
  }
  if (ring.length < 4 || !samePoint(ring[0], ring.at(-1))) throw new Error('Historical plate ring is open');
  return ring;
}

export function archiveCoverage({ plate: key, fill: id }, unit) {
  if (typeof key !== 'string' || typeof id !== 'string' || !plateKey.test(key) || !plateKey.test(id)) {
    throw new Error('Historical plate coverage needs a plate and fill identifier');
  }
  let archived = plates.get(key);
  if (!archived) {
    archived = JSON.parse(readFileSync(new URL('./plates/' + key + '.json', import.meta.url), 'utf8'));
    plates.set(key, archived);
  }
  const fill = archived.fills?.find((item) => item.id === id && item.unit === unit);
  const trace = archived.traces?.find((item) => item.unit === unit);
  if (!fill || !trace) throw new Error('Historical plate has no reviewed coverage for ' + unit + ': ' + id);
  const bounds = [[registerPlateRing(archived, trace.arcs)]];
  if (!fill.polys.length || fill.polys.some((polygon) => !polygon.length || polygon.some((ring) =>
    ring.length < 4 || !samePoint(ring[0], ring.at(-1)) ||
    ring.some((point) => point.length !== 2 || !point.every(Number.isFinite)))) ||
    pc.difference(fill.polys, bounds).length) {
    throw new Error('Historical plate coverage is outside its archived boundary: ' + id);
  }
  return fill;
}
