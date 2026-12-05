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
