import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinnedFile } from './geopackage-source.mjs';

const ITEM = 'https://www.arcgis.com/home/item.html?id=5ba58173a6e94832a204fd9559fdc013';
const EARLY = 'https://services1.arcgis.com/LPm07959azIAvFRD/arcgis/rest/services/Kraje_Ceska_1961/FeatureServer/3/query?where=1%3D1&outFields=OBJECTID%2CNAZEV%2CKRAJ&outSR=4326&f=geojson';
const LATE = 'https://services1.arcgis.com/LPm07959azIAvFRD/arcgis/rest/services/Kraje_Ceska_1970/FeatureServer/4/query?where=1%3D1&outFields=OBJECTID%2CNAZEV%2CKRAJ&outSR=4326&f=geojson';
const IPR = 'https://gs-pub.praha.eu/arcgis/rest/services/urk/vyvoj_prahy/MapServer/13';
const EDITIONS = [
  ['regions.geojson', EARLY, '50a370181be22ec3885b80fd728a421519d7574226184b361adad1ff9219e33e'],
  ['regions-1970.geojson', LATE, '505916ff0b38a7791e0b0ced4043b16ae6690ba3f8b4fd24560f3d124c85b50d'],
  ['ipr-1960.geojson', IPR + '/query?where=1%3D1&outFields=*&outSR=4326&f=geojson', 'd84001ddb0a5a075b278e6ead8db7139edf5c3b4ea12f268feca49cfe499ce0b'],
];
const cache = file => join(tmpdir(), 'intmap-histsurveys-cache', 'urrlab-czechoslovakia-1961', file);
const CONVERTER = fileURLToPath(new URL('./urrlab_prague_1968.py', import.meta.url));

export const SOURCE = {
  key: 'urrlab-czechoslovakia-1961',
  publisher: 'Charles University, Urban and Regional Laboratory (UrRlab)',
  title: 'Historical geography of the Czech lands, regions from the 1961 census',
  url: ITEM,
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
  licenceStatedAt: 'https://datahub.natur.cuni.cz/pages/licence',
  citation: 'Datový podklad © MDC Datahub PřF UK. JÍCHOVÁ, J., SOUKUP, M., NEMEŠKAL, J., OUŘEDNÍČEK, M., POSPÍŠILOVÁ, L., SVOBODA, P., ŠPAČKOVÁ, P. a kol. (2014): Geodatabáze historických statistických a prostorových dat Česka ze Sčítání lidu, domů a bytů 1921–2011. Urbánní a regionální laboratoř, Přírodovědecká fakulta Univerzity Karlovy v Praze, Praha. Project DF12P01OVV033 (NAKI), Ministry of Culture of the Czech Republic. IntMap dates the 1960 reform geography with the territorial laws and uses the 1970 census and Prague Institute of Planning and Development’s retrospective perimeter to isolate the airport land annexed after 1968.',
};

export async function fetchRaw() {
  await Promise.all(EDITIONS.map(([file, url, sha256]) => pinnedFile(cache(file), { url, sha256 })));
}

const DATES = {
  31: {
    end: '1968-01-01', endRaw: '1968-01-01', endPrecision: 'day',
    endBasis: 'Prague received 21 municipalities from the surrounding region on 1 January 1968, confirmed by the Czech Statistical Office.',
  },
  32: {
    end: '1962-01-01', endRaw: '1962', endPrecision: 'year',
    endBasis: 'The Czech Statistical Office records the first transfer from the Central Bohemian region to East Bohemia in late 1962; stop at the opening of the transfer year pending its exact geography and date.',
  },
  33: {
    end: '1962-01-01', endRaw: '1961', endPrecision: 'year',
    endBasis: 'This census geography agrees with the 1960 administrative map. Later editions show transfers at the borders of South Bohemia with Central and East Bohemia.',
  },
  34: {
    end: '1962-01-01', endRaw: '1961', endPrecision: 'year',
    endBasis: 'This census geography agrees with the 1960 administrative map. The 1970 series shows two opposing transfers between West and North Bohemia.',
  },
  35: {
    end: '1962-01-01', endRaw: '1961', endPrecision: 'year',
    endBasis: 'This census geography agrees with the 1960 administrative map. The 1970 series shows transfers from Central and West Bohemia.',
  },
  36: {
    end: '1962-01-01', endRaw: '1962', endPrecision: 'year',
    endBasis: 'The Czech Statistical Office records a late-1962 transfer from Central Bohemia. The date and outline at that transfer have not been isolated.',
  },
  37: {
    end: '1969-01-01', endRaw: '1969-01-01', endPrecision: 'day',
    endBasis: 'The 1961 and 1970 regional outlines agree; the Czech Socialist Republic became the first tier on 1 January 1969 under Constitutional Act 143/1968.',
  },
  38: {
    end: '1969-01-01', endRaw: '1969-01-01', endPrecision: 'day',
    endBasis: 'The 1961 and 1970 regional outlines agree; the Czech Socialist Republic became the first tier on 1 January 1969 under Constitutional Act 143/1968.',
  },
};

export async function harvest() {
  const { features } = JSON.parse(readFileSync(cache(EDITIONS[0][0]), 'utf8'));
  const codes = new Set(features?.map(feature => String(feature.properties.KRAJ)));
  if (features?.length !== Object.keys(DATES).length || Object.keys(DATES).some(code => !codes.has(code))) {
    throw new Error('The census layer must contain Prague and all seven Czech regions');
  }
  const units = features.map(({ properties: { NAZEV: name, KRAJ: code }, geometry }) => {
    if (!['Polygon', 'MultiPolygon'].includes(geometry.type)) {
      throw new Error('Unexpected geometry for the Czech region ' + code);
    }
    return {
      id: String(code), name, names: { cs: name }, sovereign: 'CSK',
      coords: geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates,
      start: '1960-07-01', startRaw: '1961', startPrecision: 'year', startDerived: true,
      startBasis: 'Act 36/1960 placed the new regional administration in force on 1 July. The publisher used the 1960 administrative map of the Central Administration of Geodesy and Cartography for this census.',
      ...DATES[code], endDerived: true,
    };
  });
  const capital = units.find(unit => unit.id === '31');
  const coords = JSON.parse(execFileSync(process.env.PYTHON || 'python',
    ['-B', CONVERTER, ...EDITIONS.map(([file]) => cache(file))], { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 }));
  units.push({
    ...capital, id: '31:1968', coords,
    start: '1968-01-01', startRaw: '1968-01-01', startPrecision: 'day',
    startBasis: 'Act 111/1967 added 21 municipalities on 1 January 1968. The 1970 census outline is adjusted for the airport transfer dated 1 July 1970 by the Prague City Archives.',
    ...DATES[37],
    endBasis: 'The Czech Socialist Republic became the first tier on 1 January 1969 under Constitutional Act 143/1968.',
  });
  return { units, dropped: [] };
}
