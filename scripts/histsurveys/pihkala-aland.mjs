/* The sixteen Åland municipalities on Pihkala's documented 1922 survey. */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import polygonClipping from 'polygon-clipping';
import proj4 from 'proj4';

const PAGE = 'https://kunnat.pihkala.info/lahteet';
const RECORD = '731736ced96772baed89b60dca706d0a21a3b9b3dd9dfd99844b3d7c7bb1befa';
const CACHE = join(tmpdir(), 'intmap-histsurveys-cache', 'pihkala-aland', RECORD, 'municipalities.json');
const MUNICIPALITIES = ['035','043','060','062','065','076','170','295','318','417','438','478','736','766','771','941'];
const WFS = 'https://gis.verbix.com/geoserver/Kunnat/ows';
const args = new URLSearchParams({
  service: 'WFS', version: '1.1.0', request: 'GetFeature', outputFormat: 'application/json',
  srsName: 'EPSG:3067', typeName: 'Kunnat:suomi1924',
  CQL_FILTER: "KOODI IN ('" + MUNICIPALITIES.join("','") + "')",
});

export const SOURCE = {
  key: 'pihkala-aland',
  publisher: 'Pihkala, processed from Statistics Finland and the National Land Survey of Finland',
  title: 'Åland, 1922 municipality map',
  url: PAGE,
  licence: 'CC BY-SA 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
  licenceStatedAt: PAGE,
  citation: 'Pihkala, Suomen kunnat, 1922 municipality boundaries in ETRS-TM35FIN, digitised from the statistical map and combined with the 2012 National Land Survey map. IntMap joins the sixteen municipalities of Åland and reprojects to WGS84. The adapted outline is released under CC BY-SA 4.0.',
};

function requirePin(rows) {
  const serialized = JSON.stringify(rows);
  if (rows.length !== MUNICIPALITIES.length || rows.some((row, i) => row[0] !== MUNICIPALITIES[i]) ||
      createHash('sha256').update(serialized).digest('hex') !== RECORD) {
    throw new Error('Åland municipality geometries or labels do not match the reviewed source');
  }
  return serialized;
}

export async function fetchRaw() {
  if (existsSync(CACHE)) return;
  const response = await fetch(WFS + '?' + args, { signal: AbortSignal.timeout(120000) });
  if (!response.ok) throw new Error('Åland municipality source returned HTTP ' + response.status);
  const data = await response.json();
  if (!String(data.crs?.properties?.name).endsWith(':3067')) throw new Error('Expected ETRS-TM35FIN from the Åland source');
  const rows = data.features.map(({properties: p, geometry}) => [p.KOODI,p.NIMI,p.NAMN,geometry]).sort((a,b) => a[0].localeCompare(b[0]));
  const bytes = requirePin(rows);
  mkdirSync(dirname(CACHE), {recursive:true});
  const temporary = CACHE + '.' + process.pid + '.tmp';
  writeFileSync(temporary, bytes);
  renameSync(temporary, CACHE);
}

export async function harvest() {
  if (!existsSync(CACHE)) throw new Error('Åland cache missing; run node scripts/histsurveys/pihkala-aland.mjs --fetch');
  const rows = JSON.parse(readFileSync(CACHE, 'utf8'));
  requirePin(rows);
  const map = proj4('+proj=utm +zone=35 +ellps=GRS80 +units=m +no_defs', 'EPSG:4326');
  const polys = rows.map(([, , , g]) => g.type === 'Polygon' ? [g.coordinates] : g.coordinates);
  const coords = polygonClipping.union(...polys).map(p => p.map(ring => ring.map(point => map.forward(point))));
  const surveys = [
    [1938, 'The 1937–1939 statistics show the same sixteen municipalities serving Åland.'],
    [1950, 'The 1950 population census roster confirms the same sixteen municipalities serving Åland.'],
  ];
  return { units: surveys.map(([year, basis]) => ({
    id: 'aland-' + year, name: 'Ahvenanmaan maakunta', names: { fi: 'Ahvenanmaan maakunta', sv: 'Landskapet Åland', en: 'Åland' },
    sovereign: 'FIN', coords, start: year + '-01-01', startRaw: '1922', startPrecision: 'year',
    startDerived: true, startBasis: 'Åland was already administered as one province in 1922. ' + basis,
    end: (year + 1) + '-01-01', endRaw: null, endPrecision: null, endDerived: true,
    endBasis: 'End of the reviewed set for ' + year + '.',
  })), dropped: [] };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv.includes('--fetch')) {
  await fetchRaw();
}
