/* Irish county outlines assembled from dated electoral divisions and borough wards. */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinnedFile } from './geopackage-source.mjs';

const PAGE = 'https://civgraph.net/api/v1/catalogue?slug=eds-roi-1936';
const BASE = 'https://data.civgraph.net/data/maps/electoral-divisions/';
const SNAPSHOTS = [
  {
    year: 1936,
    sha256: '1264ba3ed59309691cd7e1a97ad5026d35f5c301991edc7010b55c20614763b0',
    published: '1936-11-02',
    counties: ['DUBLIN'],
    start: '1931-04-01',
    startBasis: 'The Local Government (Dublin) Act 1930, section 17, added the rural areas on 1 April 1931. The 1936 census confirms the resulting city perimeter.',
    end: '1941-07-17',
    endBasis: 'Crumlin was transferred when the Local Government and Public Health Provisional Order Confirmation Act 1941 became law.',
  },
  {
    year: 1942,
    sha256: 'd0fee0f3f637d2f6697ab6a251676d2f91e2cbf6a1c1e1a66737f2cec1ef4274',
    published: '1942-04-23',
    counties: ['DUBLIN'],
    start: '1941-07-17',
    startBasis: 'The Local Government and Public Health Provisional Order Confirmation Act 1941 added part of Crumlin to the city. The April 1942 layer shows Crumlin transferred and Howth still separate.',
    end: '1942-08-24',
    endBasis: 'S.I. 372/1942 appointed 24 August as the day Howth transferred to the city under the Local Government (Dublin) (Amendment) Act 1940.',
  },
  {
    year: 1949,
    sha256: 'c03a2a7432a7a618638f223bd4481960970db337298bddcf482e4fdad9e9b523',
    published: '1950-01-05',
    counties: ['DUBLIN'],
    start: '1942-08-24',
    startBasis: 'Howth joined the city on the day appointed by S.I. 372/1942. The 1946 census shows the same city perimeter as this later map.',
    end: '1953-04-01',
    endBasis: 'Article 2 of the City of Dublin (Extension of Boundary) Provisional Order 1953 set the extension for 1 April.',
  },
  {
    year: 1954,
    sha256: 'fe4ec011eafec26900435aa527aa84dd21e3ee9b3dc5cf94090dde3d029c755c',
    published: '1954',
    counties: ['DUBLIN'],
    start: '1953-04-01',
    startBasis: 'The City of Dublin (Extension of Boundary) Provisional Order 1953 took effect on 1 April. The 1954 ward map assigns the affected areas to the city.',
    end: '1957-11-01',
    endBasis: 'S.I. 214/1957 moved Rathmichael from County Dublin to County Wicklow on 1 November.',
  },
  {
    year: 1963,
    sha256: 'e6b331ea4ae3ab73157853ae4262a6425671de096e1ed74b3f4870b970666c59',
    published: '1963',
    counties: ['DUBLIN', 'WICKLOW'],
    start: '1957-11-01',
    startBasis: 'County Dublin and County Wicklow after the transfer of Rathmichael under S.I. 214/1957. The later county census roster records the new allocation.',
    end: '1979-04-02',
    endBasis: 'The county outlines are confirmed through the census of 1 April 1979. The next date is the first day beyond this source review.',
  },
];

export const SOURCE = {
  key: 'civgraph-ireland',
  publisher: 'Phelim Birch and Paddy Matthews, via Civgraph',
  title: 'Irish district electoral divisions and wards, Leinster',
  url: PAGE,
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
  licenceStatedAt: PAGE,
  citation: 'Phelim Birch and Paddy Matthews, District Electoral Divisions/Wards, Leinster editions dated 1936, 1942, 1949, 1954 and 1963; Irish Digitised Boundaries archive, via Civgraph. IntMap dissolves electoral divisions by administrative county and wards by county borough, then reprojects to WGS84. County and borough validity follows the Irish statutory boundary orders.',
};

const filename = ({ year }) => 'Wards_DEDs_Leinster_' + year + '_2026-11-23.fgb';
const cache = (edition) => join(tmpdir(), 'intmap-histsurveys-cache', SOURCE.key, edition.sha256, filename(edition));
const converter = fileURLToPath(new URL('./civgraph_ireland.py', import.meta.url));

export async function fetchRaw() {
  await Promise.all(SNAPSHOTS.map(edition => pinnedFile(cache(edition), {
    url: BASE + filename(edition), sha256: edition.sha256,
  })));
}

export async function harvest() {
  const units = [];
  for (const edition of SNAPSHOTS) {
    const file = cache(edition);
    if (!existsSync(file)) throw new Error('Civgraph cache missing; run node scripts/histsurveys/civgraph-ireland.mjs --fetch');
    const rows = JSON.parse(execFileSync(process.env.PYTHON || 'python',
      ['-B', converter, file, ...edition.counties], { encoding: 'utf8', maxBuffer: 24 * 1024 * 1024 }));
    const expectedRows = edition.counties.length + 1;
    if (rows.length !== expectedRows || rows.filter(r => r.tier === 'borough' && r.county === 'DUBLIN').length !== 1) {
      throw new Error('Civgraph returned an incomplete county and borough roster for ' + edition.year);
    }
    const date = {
      start: edition.start, startRaw: edition.published, startPrecision: edition.published.length === 4 ? 'year' : 'day',
      startDerived: true, startBasis: edition.startBasis,
      end: edition.end, endRaw: edition.year === 1963 ? null : edition.end, endPrecision: edition.year === 1963 ? null : 'day',
      endDerived: true, endBasis: edition.endBasis,
    };
    for (const row of rows) {
      const english = row.county[0] + row.county.slice(1).toLowerCase();
      const name = row.tier === 'borough' ? english + ' County Borough' : 'County ' + english;
      const names = row.tier === 'county' ? { en: name, ga: row.irish } : { en: name };
      units.push({
        id: edition.year + ':' + row.county + ':' + row.tier, name, names, sovereign: 'IRL', coords: row.coords, ...date,
      });
    }
  }
  return { units, dropped: [] };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv.includes('--fetch')) {
  await fetchRaw();
}
