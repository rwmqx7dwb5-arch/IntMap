/* South Africa's nine provincial outlines under the 1993 interim Constitution.
   The geometry is read at the pinned source's precision. The dossier supplies
   the dates and names that apply to each of these outlines. */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { cacheDir } from './ne-admin1.mjs';

export const COMMIT = 'fbdf94d8a561814510f5d62ec552d6d67f3488e6';
export const SHA256 = '89843d529f77ee09bcf1970c9615de71d8b1137664225824fe9b3eab3bcbd02c';
export const SET = 'zaf-provinces-1994@fbdf94d';
const FILE = 'provinces-1994.geojson';
const URL = 'https://raw.githubusercontent.com/afrith/historical-boundary-data/' + COMMIT + '/' + FILE;
export const SOURCE = {
  publisher: 'Adrian Frith',
  title: 'Historical boundary data — South African provinces under the 1993 interim Constitution',
  url: 'https://github.com/afrith/historical-boundary-data/blob/' + COMMIT + '/' + FILE,
  licence: 'CC0 1.0',
  licenceUrl: 'https://github.com/afrith/historical-boundary-data/blob/' + COMMIT + '/LICENSE',
  citation: 'Adrian Frith, provinces-1994.geojson. The publisher reports an official shapefile of unidentified origin and a correction to the Drumleary and Stanford farm polygons using the interim Constitution.',
  attribution: false,
  creditRequired: false,
  creditRow: 'Adrian Frith — South African provinces under the 1993 interim Constitution (CC0 1.0)',
  retrievedAt: '2026-12-05',
};

// This key is independent of the later province names and subdivision codes.
const ids = new Map([
  ['Eastern Cape', 'ZAF-1994-EC'],
  ['Eastern Transvaal', 'ZAF-1994-ET'],
  ['KwaZulu/Natal', 'ZAF-1994-KZN'],
  ['North-West', 'ZAF-1994-NW'],
  ['Northern Cape', 'ZAF-1994-NC'],
  ['Northern Transvaal', 'ZAF-1994-NT'],
  ['Orange Free State', 'ZAF-1994-OFS'],
  ['Pretoria-Witwatersrand-Vereeniging', 'ZAF-1994-PWV'],
  ['Western Cape', 'ZAF-1994-WC'],
]);

let _rows;
async function rows() {
  if (_rows) return _rows;
  const file = path.join(cacheDir(), FILE);
  const cached = fs.existsSync(file);
  let bytes;
  if (cached) {
    bytes = fs.readFileSync(file);
  } else {
    const response = await fetch(URL);
    if (!response.ok) throw new Error('South African provincial outlines: HTTP ' + response.status + ' at ' + URL);
    bytes = Buffer.from(await response.arrayBuffer());
  }
  if (createHash('sha256').update(bytes).digest('hex') !== SHA256) {
    throw new Error('South African provincial outlines do not match the pinned edition: ' + file);
  }
  const collection = JSON.parse(bytes);
  if (collection.crs?.properties?.name !== 'urn:ogc:def:crs:OGC:1.3:CRS84' ||
      collection.type !== 'FeatureCollection' || collection.features?.length !== ids.size) {
    throw new Error('South African provincial outlines must contain nine features in CRS84');
  }
  const result = new Map();
  for (const { properties, geometry } of collection.features) {
    const name = properties?.name, id = ids.get(name);
    if (!id || result.has(id) || geometry?.type !== 'MultiPolygon') {
      throw new Error('Invalid South African provincial outline for ' + name);
    }
    result.set(id, { name, coords: geometry.coordinates });
  }
  if (!cached) fs.writeFileSync(file, bytes);
  _rows = result;
  return _rows;
}

const includesZaf = countries => !countries?.length || countries.includes('ZAF');

export async function catalogue(countries) {
  if (!includesZaf(countries)) return {};
  return { ZAF: [...await rows()].map(([id, { name }]) => ({ id, name, name_en: name, type: 'Province' })) };
}

export async function geometries(countries) {
  if (!includesZaf(countries)) return new Map();
  return new Map([...await rows()].map(([id, { coords }]) => [id, coords]));
}
