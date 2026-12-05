import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinnedFile } from './geopackage-source.mjs';

const PAGE = 'https://data.sazp.sk/atlas-krajiny-slovenskej-republiky/ogc-open-web-services-w3s';
const SERVICE = 'https://arc.sazp.sk/arcgis/rest/services/atlassr/atlassr_02/MapServer';
const CACHE = join(tmpdir(), 'intmap-histsurveys-cache', 'sazp-slovak-atlas');
const LAYERS = {
  83: 'cc7d3d61fa3662725b6cbdb52a3a6b3ee6855ac2e8f7d932308845c05ad771cc',
  87: 'b4d7bb80b38393be81fe022640ba18037aac9b340d44425dfb538b157754ab64',
  88: '1004506e88a0de6e6a0b43c8604ffc73d126418f3401aedd5b14a42a95309ad0',
  89: '560c54febf751b332ec9daad5e3f7bdf1b6fa7d0e1689608093bb2aa93496ffa',
  100: '6fe3a249718c7332e45e286d0fb79a30b740a9d3c0c8d7d465d05d95185717d7',
};
const CONVERTER = fileURLToPath(new URL('./sazp_slovak_atlas.py', import.meta.url));

export const SOURCE = {
  key: 'sazp-slovak-atlas',
  publisher: 'Slovak Environment Agency (SAŽP), for the Ministry of Environment of the Slovak Republic (MŽP SR)',
  title: 'Landscape Atlas of the Slovak Republic: historic regional divisions',
  url: PAGE,
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
  licenceStatedAt: PAGE,
  citation: '(cc) pre MŽP SR vytvorila SAŽP v Atlase krajiny Slovenskej republiky. IntMap combines the Atlas district polygons into regional and independent Bratislava outlines and reconciles their dates with the gazetted laws.',
};

export async function fetchRaw() {
  await Promise.all(Object.entries(LAYERS).map(([id, sha256]) => {
    const where = id === '100' ? "OKRES_MC like 'Bratislava%'" : '1=1';
    const predicate = encodeURIComponent(where).replace(/'/g, '%27');
    const url = SERVICE + '/' + id + '/query?where=' + predicate +
      '&outFields=*&orderByFields=OBJECTID&returnGeometry=true&outSR=4326&f=geojson';
    return pinnedFile(join(CACHE, id + '.geojson'), { url, sha256 });
  }));
}

const FEDERATION = '1969-01-01';
const FEDERATION_BASIS = 'Constitutional Act 143/1968 took effect on 1 January 1969. The Slovak Socialist Republic became a constituent republic and its regional boundaries became the next tier within the federation.';

const DATES = {
  six: {
    start: '1949-02-01', startRaw: '1949-02-01', startBasis: 'Act 280/1948 and Slovak National Council Act 14/1949 aligned historical districts with the regional boundaries on 1 February 1949.',
    end: '1951-01-01', endBasis: 'The Atlas is independently compared with the 1949 survey and the 1950 census-period administration. Later interregional transfers are outside the checked edition.',
  },
  westernBeforeCapital: {
    start: '1960-07-01', startRaw: '1960-07-01', startBasis: 'Act 36/1960 and Atlas district edition 1 July 1960.',
    end: '1968-03-09', endBasis: 'Act 29/1968 made Bratislava a separate territorial unit on publication.',
  },
  other1960: {
    start: '1960-07-01', startRaw: '1960-07-01', startBasis: 'Act 36/1960 and Atlas district edition 1 July 1960.',
    end: '1969-07-01', endBasis: 'Act 71/1969 removed the regional division on 1 July 1969.',
  },
  westernBeforeAbolition: {
    start: '1968-03-09', startRaw: '1968-03-09', startBasis: 'Act 29/1968 made Bratislava a separate territorial unit on 9 March 1968.',
    end: '1969-07-01', endBasis: 'Act 71/1969 removed the regional division on 1 July 1969.',
  },
  capitalBeforeExpansion: {
    start: '1968-03-09', startRaw: '1968-03-09', startBasis: 'Act 29/1968 made Bratislava a separate territorial unit on 9 March 1968.',
    end: '1971-11-26', endBasis: 'Acts 63/1971 and 90/1971 enlarged the city when the national-committee election began on 26 November 1971.',
  },
  westernBeforeExpansion: {
    start: '1971-01-01', startRaw: '1971-01-01', startBasis: 'Act 130/1970 re-established the regional division on 1 January 1971 with Bratislava separate.',
    end: '1971-11-26', endBasis: 'Acts 63/1971 and 90/1971 transferred seven municipalities from the surrounding region when the national-committee election began.',
  },
  westernAfterExpansion: {
    start: '1971-11-26', startRaw: '1971-11-26', startBasis: 'Acts 63/1971 and 90/1971 and the date of the national-committee election, 26 November 1971.',
    end: '1972-10-31', endBasis: 'Regulation 80/1972 transferred 58.4824 hectares from Hokovce and Slatina to Dudince. The exact transferred parcels have not been located in the Atlas.',
  },
  centralAfterRestoration: {
    start: '1971-01-01', startRaw: '1971-01-01', startBasis: 'Act 130/1970 re-established the regional division on 1 January 1971.',
    end: '1972-10-31', endBasis: 'Regulation 80/1972 transferred 58.4824 hectares from Hokovce and Slatina to Dudince. The exact transferred parcels have not been located in the Atlas.',
  },
  eastAfterRestoration: {
    start: '1971-01-01', startRaw: '1971-01-01', startBasis: 'Act 130/1970 re-established the regional division on 1 January 1971.',
    end: '1990-01-01', endBasis: 'The Atlas names the covered Eastern Slovak region period through 1989.',
  },
  capitalAfterExpansion: {
    start: '1971-11-26', startRaw: '1971-11-26', startBasis: 'Acts 63/1971 and 90/1971 and the date of the national-committee election, 26 November 1971.',
    end: '1990-11-24', endBasis: 'Act 377/1990 ended the predecessor capital-city regime on 24 November 1990.',
  },
};

export async function harvest() {
  const records = JSON.parse(execFileSync(process.env.PYTHON || 'python',
    ['-B', CONVERTER, CACHE], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }));
  const units = records.flatMap(({ id, name, period, coords }) => {
    const dates = DATES[period];
    if (dates.start >= FEDERATION) return [];
    const end = dates.end > FEDERATION ? { end: FEDERATION, endBasis: FEDERATION_BASIS } : {};
    return [{
      id: period + '/' + id, name, names: { sk: name }, sovereign: 'CSK', coords,
      ...dates, ...end, startPrecision: 'day', startDerived: true, endDerived: true,
      endRaw: null, endPrecision: null,
    }];
  });
  return { units, dropped: [] };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv.includes('--fetch')) {
  await fetchRaw();
}
