import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import clipping from 'polygon-clipping';

const load = file => JSON.parse(readFileSync(new URL('./reviewed-caspian/' + file + '.json', import.meta.url), 'utf8'));
export const navalChart38 = load('naval-chart-38');
export const kazakhAdmin1944 = load('gugk-kazakh-1944');
export const guryevAdmin1938 = load('gugk-guryev-1938');
export const caspianAdmin1979 = load('gugk-caspian-1979');

const mercatorY = degrees => Math.asinh(Math.tan(degrees * Math.PI / 180));
const latitude = y => 180 * Math.atan(Math.sinh(y)) / Math.PI;
const polygon = coordinates => ({ type: 'MultiPolygon', coordinates });
const fitMercator = ({ bounds: [west, south, east, north], pixels: [width, height] }) => {
  const top = mercatorY(north);
  const bottom = mercatorY(south);
  return ([x, y]) => [west + x / width * (east - west), latitude(top + y / height * (bottom - top))];
};

export function georeferenceGraticule({ sourcePixels, fitPixels, workingCrop, workingPixels, longitudeFit, mercatorYFit }) {
  const [left, top, right, bottom] = workingCrop;
  const [width, height] = workingPixels;
  const [sx, ox] = longitudeFit;
  const [sy, oy] = mercatorYFit;
  return ([x, y]) => {
    const px = (left + x / width * (right - left)) * fitPixels[0] / sourcePixels[0];
    const py = (top + y / height * (bottom - top)) * fitPixels[1] / sourcePixels[1];
    return [(px - ox) / sx, latitude((py - oy) / sy)];
  };
}

export function locateBuzachi(plate = navalChart38) {
  const project = georeferenceGraticule(plate.calibration);
  const coast = plate.landCoast.map(project);
  const closure = plate.insideExistingLandClosure.map(project);
  const joined = (a, b) => a[0] === b[0] && a[1] === b[1];
  if (!joined(coast.at(-1), closure[0]) || !joined(coast[0], closure.at(-1)))
    throw new Error('The hydrographic land trace must close at its two documented joins');
  return { geometry: polygon([[coast.concat(closure.slice(1))]]), coast, closure };
}

export function locateGuryev(plate = kazakhAdmin1944) {
  const project = fitMercator(plate.calibration);
  return polygon([[plate.ring.map(project)]]);
}

export function sourceAdministrativeArea(relation, f = new URL('../../data/hist-admin1.js', import.meta.url)) {
  const context = {window:{}};
  runInNewContext(readFileSync(f, 'utf8'), context);
  const records = context.window.__HISTADM1;
  const row = records.feats.find(row => row[10] === relation);
  if (!row) throw new Error('Administrative footprint needed for review r' + relation + ' is missing');
  return polygon(row[8].map(shape => shape.map(i => records.rings[i])));
}

export function reviewedAreaWithAdditionalLand(existing, land) {
  const added = clipping.difference(land.coordinates, existing.coordinates);
  return { geometry: polygon(clipping.union(existing.coordinates, added)), added: polygon(added) };
}

const pointKey = point => point.join(',');
const signedRingArea = ring => ring.reduce((sum, point, i) => {
  const next = ring[(i + 1) % ring.length];
  return sum + point[0] * next[1] - next[0] * point[1];
}, 0);

/** Identify the local shore edit while retaining the original coordinates outside its anchors. */
export function reviewedShoreSplice(existing, reviewed) {
  if (existing.coordinates.length !== 1 || reviewed.coordinates.length !== 1 ||
      existing.coordinates[0].length !== 1 || reviewed.coordinates[0].length !== 1) {
    throw new Error('A shore splice requires a verified connected outline without interior rings');
  }
  const original = existing.coordinates[0][0];
  const newRing = reviewed.coordinates[0][0].slice(0, -1);
  if (signedRingArea(original) * signedRingArea(newRing) < 0) newRing.reverse();
  const newKeys = new Map(newRing.map((point, i) => [pointKey(point), i]));
  const changes = original.flatMap((point, i) => newKeys.has(pointKey(point)) ? [] : [i]);
  const first = changes[0] - 1, last = changes.at(-1) + 1;
  if (!(first >= 0 && last < original.length - 1)) {
    throw new Error('The shore edit must leave anchors on either side of the affected original coast');
  }
  const anchors = [original[first], original[last]];
  const start = newKeys.get(pointKey(anchors[0])), end = newKeys.get(pointKey(anchors[1]));
  const before = original.slice(last, -1).concat(original.slice(0, first + 1));
  const unchanged = newRing.slice(end).concat(newRing.slice(0, start + 1));
  if (end <= start || unchanged.length !== before.length ||
      before.some((point, i) => pointKey(point) !== pointKey(unchanged[i]))) {
    throw new Error('The traced shore also changes unrelated geometry');
  }
  return {
    anchors,
    coordinates: newRing.slice(start, end + 1),
    originalSha256: createHash('sha256').update(JSON.stringify(original.slice(first, last + 1))).digest('hex'),
  };
}
