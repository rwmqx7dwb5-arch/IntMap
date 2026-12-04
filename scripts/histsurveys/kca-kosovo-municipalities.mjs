import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PORTAL = 'https://geoportal.rks-gov.net/portal/main';
const ANNOUNCEMENT = 'https://akk.rks-gov.net/en/lajme/511/default';
const SERVICE = 'https://geoportal.rks-gov.net/kgp/api/GeoServerProxy/wms';
const MUNICIPALITIES = 'KG_DEV_WS:MunicipalityKGP';
const PROJECTED = 'urn:ogc:def:crs:EPSG::7392';
const SHA256 = '76d8e2c3e57eb7cbd87a2ac2bdb831fb1642d5a267aa927e87f7dd7663c272c4';
const CACHE = join(tmpdir(), 'intmap-histsurveys-cache', 'kca-kosovo-municipalities');
const EDITION = join(CACHE, 'municipalities-2026-12-05.json');
const CONVERTER = fileURLToPath(new URL('./kca_kosovo_municipalities.py', import.meta.url));
const POINTS = new URL('./kca-kosovo-control-points.json', import.meta.url);

export const SOURCE = {
  key: 'kca-kosovo-municipalities',
  publisher: 'Kosovo Cadastral Agency (Agjencia Kadastrale e Kosovës)',
  title: 'Municipal boundaries, official state Geoportal',
  url: PORTAL,
  licence: 'unknown',
  licenceUrl: ANNOUNCEMENT,
  licenceStatedAt: ANNOUNCEMENT,
  citation: 'Kosovo Cadastral Agency, State Geoportal, Borders and Names of Municipalities, 5 December 2026 extraction. Municipal boundaries are defined by Law 03/L-041 and the names follow the cadastral source. The Central Election Commission’s 2019 municipal elections and Kosovo Agency of Statistics’ 2024 census document the administrative system.',
};

function verifyEdition(bytes) {
  if (createHash('sha256').update(bytes).digest('hex') !== SHA256) {
    throw new Error('The official Kosovo municipalities no longer match the reviewed edition');
  }
}

async function officialFeature([id, x, y]) {
  const params = new URLSearchParams({
    REQUEST: 'GetFeatureInfo', SERVICE: 'WMS', VERSION: '1.1.1',
    FORMAT: 'image/png', STYLES: '', TRANSPARENT: 'TRUE', LAYERS: MUNICIPALITIES,
    ENV: 'MunicipalityWithLabelsAttribute:MunicipalityNameAl', WIDTH: '101', HEIGHT: '101',
    SRS: 'EPSG:7392', BBOX: [x - 505, y - 505, x + 505, y + 505].join(','),
    QUERY_LAYERS: MUNICIPALITIES, INFO_FORMAT: 'application/json', X: '50', Y: '50', FEATURE_COUNT: '2',
  });
  const response = await fetch(SERVICE + '?' + params, {signal: AbortSignal.timeout(60000)});
  if (!response.ok) throw new Error('Kosovo cadastral municipality ' + id + ': HTTP ' + response.status);
  const doc = await response.json();
  const polygon = doc.features?.[0];
  if (doc.crs?.properties?.name !== PROJECTED || doc.features.length !== 1 || polygon?.properties?.MunID !== id) {
    throw new Error('Unexpected response for cadastral municipality ' + id);
  }
  return polygon;
}

export async function fetchRaw() {
  try {
    verifyEdition(readFileSync(EDITION));
    return;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const controls = JSON.parse(readFileSync(POINTS, 'utf8'));
  const features = [];
  // The public Geoportal publishes a feature lookup for each location. Preserve its full polygon.
  for (let offset = 0; offset < controls.length; offset += 4) {
    features.push(...await Promise.all(controls.slice(offset, offset + 4).map(officialFeature)));
  }
  const bytes = JSON.stringify({ crs: { type: 'name', properties: { name: PROJECTED } }, features });
  verifyEdition(bytes);
  mkdirSync(CACHE, {recursive: true});
  const temporary = EDITION + '.' + process.pid + '.tmp';
  writeFileSync(temporary, bytes);
  renameSync(temporary, EDITION);
}

export async function harvest() {
  verifyEdition(readFileSync(EDITION));
  const output = execFileSync(process.env.PYTHON || 'python', ['-B', CONVERTER, EDITION], {
    encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
  });
  const { units, sovereign_bounds: sovereignBounds } = JSON.parse(output);
  return {
    units: units.map(({id, name, names, coordinates}) => ({
      id, name, names, sovereign: 'XKX', sovereignBounds, coords: coordinates,
      start: '2019-01-01', startRaw: '2019', startPrecision: 'year', startDerived: true,
      startBasis: 'Law 03/L-041, the 2019 Central Election Commission results covering the four northern municipalities, and the official cadastral outlines for the system following the 2018 Montenegro boundary agreement.',
      end: null, endRaw: null, endPrecision: null,
    })),
    dropped: ['The 2000 UNMIK system and the phased 2008–2018 transitions require separate period geometry.'],
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv.includes('--fetch')) {
  await fetchRaw();
}
