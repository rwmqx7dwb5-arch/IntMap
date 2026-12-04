/* Charles University UrRlab's historical Czechoslovak regions, Czech lands. */
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import polygonClipping from 'polygon-clipping';
import { pinnedFile } from './geopackage-source.mjs';

const ITEM = 'https://www.arcgis.com/home/item.html?id=df32702b981b4521ac3b1f481190525f';
const SERVICE = 'https://services1.arcgis.com/LPm07959azIAvFRD/arcgis/rest/services/';
const QUERY = '/query?where=1%3D1&outFields=OBJECTID%2CNAZEV%2CKRAJ&outSR=4326&f=geojson';
const SNAPSHOTS = [
  { year: 1950, layer: 'Kraje_Ceska_1950/FeatureServer/8', sha256: 'c5baff876128964b1d3291bcdcb323bfd23d8c37404dc1fef50c513956443b91', expected: 13 },
];
const cacheFor = ({ sha256 }) => join(tmpdir(), 'intmap-histsurveys-cache', 'urrlab-czechoslovakia', sha256, 'regions.geojson');
const CAPITAL = {
  layer: 'urrlab_historicky_gis_praha/FeatureServer/8',
  query: '/query?where=1%3D1&outFields=OBJECTID&outSR=4326&f=geojson',
  sha256: '0ff231748fee1d48b28258085fd03c377bcd64a8adf8974e0d2a6c65450c9e02',
};

export const SOURCE = {
  key: 'urrlab-czechoslovakia',
  publisher: 'Charles University, Urban and Regional Laboratory (UrRlab)',
  title: 'Historical geography of the Czech lands, regions from the 1950 census',
  url: ITEM,
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
  licenceStatedAt: 'https://datahub.natur.cuni.cz/pages/licence',
  citation: 'Datový podklad © MDC Datahub PřF UK. JÍCHOVÁ, J., SOUKUP, M., NEMEŠKAL, J., OUŘEDNÍČEK, M., POSPÍŠILOVÁ, L., SVOBODA, P., ŠPAČKOVÁ, P. a kol. (2014): Geodatabáze historických statistických a prostorových dat Česka ze Sčítání lidu, domů a bytů 1921–2011. Urbánní a regionální laboratoř, Přírodovědecká fakulta Univerzity Karlovy v Praze, Praha. Project DF12P01OVV033 (NAKI), Ministry of Culture of the Czech Republic. 1950 Census and administrative map dated 1 February 1949; original authors used the 2001 settlement-unit geometry. The separately administered capital is dissolved from the same lab’s 16 wards in the 1950 Prague Census layer. IntMap carries the data in WGS84.',
};

export async function fetchRaw() {
  for (const snapshot of SNAPSHOTS) {
    await pinnedFile(cacheFor(snapshot), { url: SERVICE + snapshot.layer + QUERY, sha256: snapshot.sha256 });
  }
  await pinnedFile(cacheFor(CAPITAL), { url: SERVICE + CAPITAL.layer + CAPITAL.query, sha256: CAPITAL.sha256 });
}

const rings = ({ type, coordinates }) => {
  if (type === 'Polygon') return [coordinates];
  if (type === 'MultiPolygon') return coordinates;
  throw new Error('Unexpected UrRlab geometry type ' + type);
};
const START = {
  start: '1949-02-01', startRaw: '1950', startPrecision: 'year', startDerived: true,
  startBasis: 'The publisher cites the administrative map of 1 February 1949, when the 13 regions and the separately administered capital replaced the former administration under Acts 280/1948 and 76/1949.',
};

export async function harvest() {
  const units = [];
  const capitalFile = cacheFor(CAPITAL);
  if (!existsSync(capitalFile)) throw new Error('UrRlab Prague cache missing; run node scripts/histsurveys/urrlab-czechoslovakia.mjs --fetch');
  const wards = JSON.parse(readFileSync(capitalFile, 'utf8')).features;
  if (wards?.length !== 16 || new Set(wards.map(f => f.properties.OBJECTID)).size !== 16) {
    throw new Error('UrRlab Prague census layer does not contain all 16 statutory wards');
  }
  const capital = polygonClipping.union(...wards.map(f => rings(f.geometry)));
  for (const snapshot of SNAPSHOTS) {
    const { year, expected } = snapshot;
    const cache = cacheFor(snapshot);
    if (!existsSync(cache)) throw new Error('UrRlab cache missing; run node scripts/histsurveys/urrlab-czechoslovakia.mjs --fetch');
    const doc = JSON.parse(readFileSync(cache, 'utf8'));
    if (doc.features?.length !== expected || new Set(doc.features.map(f => f.properties.KRAJ)).size !== expected) {
      throw new Error('UrRlab region layer has an incomplete census roster for ' + year);
    }
    for (const f of doc.features) {
      const { NAZEV: name, KRAJ: code } = f.properties;
      const coords = name === 'Pražský kraj' ? polygonClipping.difference(rings(f.geometry), capital) : rings(f.geometry);
      units.push({
        id: year + ':' + code, name, names: { cs: name }, sovereign: 'CSK', coords, ...START,
        end: '1951-01-01', endRaw: '1951-01-01', endPrecision: 'day', endDerived: true,
        endBasis: 'Regional transfers under Government Regulation 199/1950 began on 1 January 1951. The shape served by the publisher is the March 1950 census reconstruction.',
      });
    }
  }
  const name = 'Hlavní město Praha';
  units.push({
    id: '1950:prague', name, names: { cs: name }, sovereign: 'CSK', coords: capital, ...START,
    end: '1960-07-01', endRaw: '1960-07-01', endPrecision: 'day', endDerived: true,
    endBasis: 'The Czech Statistical Office confirms the capital’s municipal limits were unchanged from 1922 through 1950. The Prague planning institute identifies the same outline from 1922 until the 1960 territorial reform, enacted on 1 July by Act 36/1960.',
  });
  return { units, dropped: [] };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv.includes('--fetch')) {
  await fetchRaw();
}
