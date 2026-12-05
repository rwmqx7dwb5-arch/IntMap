/* County and county borough boundaries of the Irish Free State. */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PAGE = 'https://www.arcgis.com/home/item.html?id=1cee7c92caf44a12a6883ef3c0dd87b1';
const DIRECTORY = join(tmpdir(), 'intmap-histsurveys-cache', 'cso-ireland', 'fbff7cc4-28d29042');
const CACHE = join(DIRECTORY, 'counties-wgs84-v1.json');

export const SOURCE = {
  key: 'cso-ireland',
  publisher: 'Central Statistics Office, Tailte Éireann and OpenStreetMap contributors',
  title: 'Census 1926 counties and urban districts',
  url: PAGE,
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
  licenceStatedAt: PAGE,
  citation: 'CSO, Tailte Éireann and OpenStreetMap, Census 1926 county and urban district boundaries. County boroughs of Cork, Limerick and Waterford separated from the statistical county polygons. Reprojected from Irish Transverse Mercator (EPSG:2157).',
};

const CHANGES = [
  {
    ids: ['DA', 'DB'],
    firstUnverified: '1930-10-08',
    basis: 'Local Government (Dublin) Act 1930. The Dublin City Archive confirms Pembroke Urban District Council last met on 7 October; the 1926 boundary is confirmed through that meeting.',
  },
  {
    ids: ['WD01', 'WD'],
    end: '1944-10-03',
    basis: 'City of Waterford (Extension of Boundary) Provisional Order 1944, Article 2, effective on enactment of the confirmation Act.',
  },
  {
    ids: ['KK'],
    end: '1955-04-01',
    basis: 'County Borough of Waterford (Extension of Boundary) Provisional Order 1955, Second Schedule, which transfers part of Kilkenny to Waterford.',
  },
  {
    ids: ['LK01', 'LK'],
    end: '1950-04-01',
    basis: 'City of Limerick (Extension of Boundary) Provisional Order 1950.',
  },
  {
    ids: ['CK01', 'CK'],
    end: '1965-07-01',
    basis: 'County Borough of Cork (Extension of Boundary) Provisional Order 1965 and its Commencement Order (S.I. 141/1965).',
  },
  {
    ids: ['MH', 'LH'],
    end: '1977-01-01',
    basis: 'The 1979 census records St. Mary’s territory passing from Meath to Louth under the Local Government Provisional Order Confirmation Act 1976.',
  },
  {
    ids: ['WW'],
    end: '1957-11-01',
    basis: 'Wicklow County (Extension of Boundary) Provisional Order 1957, commenced on 1 November under S.I. 214/1957. The county received the Rathmichael (Bray) area from County Dublin.',
  },
];
const LAST_AUDIT = {
  firstUnverified: '1979-04-02',
  basis: 'County boundaries confirmed through the 1 April 1979 census; volumes for 1926, 1936, 1946, 1951, 1956, 1961, 1966, 1971 and 1979 trace intervening changes.',
};
const BY_ID = new Map(CHANGES.flatMap(change => change.ids.map(id => [id, change])));

export async function fetchRaw() {
  if (existsSync(CACHE)) return CACHE;
  mkdirSync(DIRECTORY, { recursive: true });
  const converter = fileURLToPath(new URL('./cso_ireland.py', import.meta.url));
  execFileSync(process.env.PYTHON || 'python', ['-B', converter, CACHE], { stdio: 'inherit' });
  return CACHE;
}

export async function harvest() {
  if (!existsSync(CACHE)) throw new Error('CSO Ireland cache missing; run node scripts/histsurveys/cso-ireland.mjs --fetch');
  const rows = JSON.parse(readFileSync(CACHE, 'utf8'));
  return {
    units: rows.map(row => {
      const change = BY_ID.get(row.id) || LAST_AUDIT;
      return {
        id: row.id, name: row.name, names: { en: row.name }, sovereign: 'IRL', coords: row.coords,
        start: '1922-12-07', startRaw: '1926', startPrecision: 'year', startDerived: true,
        startBasis: 'The 1926 Census confirms county outlines were unchanged since 1911. The Irish Free State entry starts after Northern Ireland exercised its right to opt out.',
        end: change.end || change.firstUnverified, endRaw: change.end || null, endPrecision: change.end ? 'day' : null,
        endDerived: true, endBasis: change.basis,
      };
    }),
    dropped: [],
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv.includes('--fetch')) {
  console.log(await fetchRaw());
}
