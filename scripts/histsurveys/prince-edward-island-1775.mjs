import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pointInPolygon from '@turf/boolean-point-in-polygon';
import polygonClipping from 'polygon-clipping';
import proj4 from 'proj4';

export const SOURCE = Object.freeze({
  key: 'pei-counties-1775',
  publisher: 'Samuel Holland (Boston Public Library); Government of Prince Edward Island',
  title: 'A plan of the island of St. John (1775) and provincial township lot geometries',
  url: 'https://www.argomaps.org/maps/commonwealth:6t053n77m/',
  download: 'https://gis.princeedwardisland.ca/server/rest/services/lot_township_zones/FeatureServer/0/query?where=1%3D1&outFields=OBJECTID%2CKEYWORD%2CUSERNUM&returnGeometry=true&outSR=2954&maxAllowableOffset=2&f=json',
  catalogue: 'https://data-princeedwardisland-peigov.hub.arcgis.com/datasets/02e7785701f6450680c22a6c0dcd152b',
  imageSha256: 'bd4f3304cc1a0bafe99a2e4ecf6d6536847252b36355ea634e0fa793bfa276c8',
  geometrySha256: 'e39daa9f7f6433817282d7d0174cdefb0cfb47cf8bb5d29a435d30a8d38577db',
  licence: 'Open Government Licence – Prince Edward Island (lot geometry); no known restrictions (1775 map)',
  licenceUrl: 'https://www.princeedwardisland.ca/en/information/finance/open-government-licence-prince-edward-island',
  licenceStatedAt: 'https://www.princeedwardisland.ca/en/information/finance/open-data-principles',
});

const COUNTIES = {
  Prince: [...Array.from({ length: 19 }, (_, i) => i + 1), 25, 26, 27, 28],
  Queens: [29, 30, 31, 65, 20, 21, 22, 23, 67, 24, 32, 33, 34, 35, 36, 37, 48, 49, 50, 57, 58, 60, 62],
  Kings: [59, 61, 63, 64, 51, 52, 53, 54, 55, 56, 66, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47],
};
// The 1775 table marks Georgetown separately as a Crown royalty of Kings.
// The provincial planning record identifies that settlement as township lot 73.
const GEORGETOWN = 'https://www.princeedwardisland.ca/sites/default/files/publications/20201124truwww.pdf#page=1';
const toWgs = proj4('+proj=sterea +lat_0=47.25 +lon_0=-63 +k=0.999912 +x_0=400000 +y_0=800000 +ellps=GRS80 +units=m +no_defs', 'EPSG:4326');

function area(ring) {
  const [ox, oy] = ring[0];
  let twice = 0;
  for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1], [bx, by] = ring[i];
    twice += (ax - ox) * (by - oy) - (ay - oy) * (bx - ox);
  }
  return twice / 2;
}

function polygons(rings) {
  const entries = rings.map(ring => ({ ring, area: area(ring) }));
  const shells = entries.filter(entry => entry.area < 0).sort((a, b) => b.area - a.area);
  const parts = shells.map(({ ring }) => [ring]);
  for (const { ring } of entries.filter(entry => entry.area > 0)) {
    const shell = shells.findIndex(e => pointInPolygon(ring[0], { type: 'Polygon', coordinates: [e.ring] }));
    if (shell === -1) throw new Error('PEI township data has an orphaned interior ring');
    parts[shell].push(ring);
  }
  return parts;
}

export function reconstructCounties(bytes) {
  if (createHash('sha256').update(bytes).digest('hex') !== SOURCE.geometrySha256) {
    throw new Error('PEI township bytes do not match the reviewed edition');
  }
  const data = JSON.parse(bytes);
  if (data.spatialReference?.latestWkid !== 2954 || data.geometryType !== 'esriGeometryPolygon' || data.exceededTransferLimit) {
    throw new Error('Incomplete or unrecognized PEI township data');
  }
  const namedLots = Object.values(COUNTIES).flat().sort((a, b) => a - b);
  if (namedLots.length !== 67 || namedLots.some((lot, i) => lot !== i + 1)) {
    throw new Error('The original survey contains one assignment for each numbered township from 1 through 67');
  }
  const byLot = Object.groupBy(data.features, f => f.attributes.KEYWORD.trim());
  return Object.entries(COUNTIES).map(([county, lots]) => {
    const members = county === 'Kings' ? lots.concat(73) : lots;
    const shapes = members.flatMap(lot => {
      const features = byLot['LOT ' + lot];
      if (!features) throw new Error('Missing lot ' + lot + ' in the provincial geometry');
      return features.flatMap(f => polygons(f.geometry.rings));
    });
    const native = polygonClipping.union(...shapes);
    const areaKm2 = native.reduce((sum, poly) => sum + poly.reduce((a, ring) => a + area(ring), 0), 0) / 1e6;
    if (areaKm2 < 1_600 || areaKm2 > 2_100) throw new Error('Unexpected reconstructed footprint of ' + county + ': ' + areaKm2);
    return {
      id: county.toLowerCase(), name: county + ' County', parent: 'Island of Saint John',
      kind: 'County', start: '1775-01-01', end: '1776-01-01', datePrecision: 'year',
      jurisdictionBasis: 'The government grant table and mapped boundaries on Holland’s 1775 published plan.',
      geometryBasis: 'Union of townships assigned in the 1775 table, using the present surveyed lot polygons. Present shoreline and minor local realignments remain possible.',
      membership: lots, ...(county === 'Kings' ? { georgetownRoyalties: GEORGETOWN } : {}),
      areaKm2,
      geometry: { type: 'MultiPolygon', coordinates: native.map(poly => poly.map(ring => ring.map(point => toWgs.forward(point)))) },
    };
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const path = process.argv[2];
  if (!path) throw new Error('Usage: node scripts/histsurveys/prince-edward-island-1775.mjs <reviewed provincial JSON>');
  const rows = reconstructCounties(await readFile(path));
  if (process.argv.includes('--geojson')) {
    console.log(JSON.stringify({ type: 'FeatureCollection', features: rows.map(({ geometry, ...properties }) => ({ type: 'Feature', properties, geometry })) }));
  } else {
    console.log(rows.map(({ name, areaKm2, membership }) => ({ name, areaKm2, lots: membership.length })));
  }
}
