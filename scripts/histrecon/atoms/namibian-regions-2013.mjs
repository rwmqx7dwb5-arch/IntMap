/* The Namibian Delimitation Commission's 2013 regional outlines from the
   Ministry of Land Reform via the Benguela Current Convention catalogue. */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { cacheDir } from './ne-admin1.mjs';

export const SHA256 = '9a8372a83fb7b786ec2d04adb1de27e6ebf2a67957c15de5804628a944b8b8d1';
export const SET = 'namibian-regions-2013@9a8372a';
const RESOURCE = '5c5aac70-6182-11ec-a394-0242ac1c0006';
const HOST = 'https://geodata.benguelacc.org';
const METADATA = HOST + '/catalogue/csw_to_extra_format/' + RESOURCE + '/NAM%20CSR%20%28Regional%29%20Administrative%20Boundaries.html';
const query = new URLSearchParams({
  service: 'WFS',
  version: '1.0.0',
  request: 'GetFeature',
  typeName: 'geonode:NAM_CSR_BASE_ADMIN_region_boundaries_20140',
  srsName: 'EPSG:4326',
  outputFormat: 'application/json',
});
export const URL = HOST + '/geoserver/ows?' + query;
const FILE = 'namibian-regions-2013-' + SHA256.slice(0, 7) + '.geojson';

export const SOURCE = {
  publisher: 'Namibia Ministry of Land Reform via the Namibia National Spatial Data Infrastructure and Benguela Current Convention',
  title: 'NAM CSR (Regional) Administrative Boundaries',
  url: METADATA,
  licence: 'Public domain',
  licenceUrl: METADATA,
  citation: 'Ministry of Land Reform. NAM CSR (Regional) Administrative Boundaries, resource ' + RESOURCE +
    '. Constituency outlines captured by the 2013 Delimitation Commission and dissolved into regions. The portal lists public-domain status and no restrictions.',
  attribution: false,
  creditRequired: false,
  creditRow: 'Namibia Ministry of Land Reform / NSDI — NAM CSR regional administrative boundaries (public domain)',
  retrievedAt: '2026-12-05',
};

const ids = new Map([
  ['Erongo', 'NAM-2013-ERONGO'],
  ['Hardap', 'NAM-2013-HARDAP'],
  ['!Karas', 'NAM-2013-KARAS'],
  ['Kavango East', 'NAM-2013-KAVANGO-EAST'],
  ['Kavango West', 'NAM-2013-KAVANGO-WEST'],
  ['Khomas', 'NAM-2013-KHOMAS'],
  ['Kunene', 'NAM-2013-KUNENE'],
  ['Ohangwena', 'NAM-2013-OHANGWENA'],
  ['Omaheke', 'NAM-2013-OMAHEKE'],
  ['Omusati', 'NAM-2013-OMUSATI'],
  ['Oshana', 'NAM-2013-OSHANA'],
  ['Oshikoto', 'NAM-2013-OSHIKOTO'],
  ['Otjozondjupa', 'NAM-2013-OTJOZONDJUPA'],
  ['Zambezi', 'NAM-2013-ZAMBEZI'],
]);

export function parseRegions(text) {
  const { type, crs, features } = JSON.parse(text);
  // The service emits a different response timestamp for the same edition.
  // Pin the collection and all fourteen features, including coordinates and metadata.
  if (createHash('sha256').update(JSON.stringify({ type, crs, features })).digest('hex') !== SHA256) {
    throw new Error('Namibian regional boundaries do not match the pinned edition');
  }
  if (type !== 'FeatureCollection' || crs?.properties?.name !== 'urn:ogc:def:crs:EPSG::4326' ||
      features?.length !== ids.size) {
    throw new Error('Namibian regional boundaries must contain fourteen features in EPSG:4326');
  }
  const rows = new Map();
  for (const { properties, geometry } of features) {
    const name = properties?.region_nam;
    const id = ids.get(name);
    if (!id || rows.has(id) || geometry?.type !== 'MultiPolygon') {
      throw new Error('Invalid Namibian regional outline for ' + name);
    }
    rows.set(id, { name, coords: geometry.coordinates });
  }
  return rows;
}

let _rows;
async function rows() {
  if (_rows) return _rows;
  const file = path.join(cacheDir(), FILE);
  if (fs.existsSync(file)) {
    _rows = parseRegions(fs.readFileSync(file, 'utf8'));
    return _rows;
  }
  const response = await fetch(URL);
  if (!response.ok) throw new Error('Namibian regional boundaries: HTTP ' + response.status + ' at ' + URL);
  const text = await response.text();
  const result = parseRegions(text);
  fs.writeFileSync(file, text);
  _rows = result;
  return _rows;
}

const includesNam = countries => !countries?.length || countries.includes('NAM');

export async function catalogue(countries) {
  if (!includesNam(countries)) return {};
  return { NAM: [...await rows()].map(([id, { name }]) => ({ id, name, name_en: name, type: 'Region' })) };
}

export async function geometries(countries) {
  if (!includesNam(countries)) return new Map();
  return new Map([...await rows()].map(([id, { coords }]) => [id, coords]));
}
