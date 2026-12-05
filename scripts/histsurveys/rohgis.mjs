/* RoHGIS's dated county survey, before the reorganization of the 1930s. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { extractGeoPackage, pinnedFile } from './geopackage-source.mjs';

const PAGE = 'https://rohgis.ro/judete_plasi_1930/';
const DATA = {
  url: 'https://gitlab.com/m8ro/rohgis/-/raw/master/date_geografice/date_rohgis_v01.gpkg?inline=false&ref_type=heads',
  sha256: 'c05bd3307e6866428c154a334c2b760b625abf6ae98d7047f04d7e34509d5543',
};
const DIRECTORY = join(tmpdir(), 'intmap-histsurveys-cache', 'rohgis', DATA.sha256);
const CACHE = join(DIRECTORY, 'counties-wgs84-v1.json');

export const SOURCE = {
  key: 'rohgis',
  publisher: 'RoHGIS (Andrei Nacu and Cezar Buterez)',
  title: 'Județele și plășile din Regatul României (1930)',
  url: PAGE,
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
  licenceStatedAt: PAGE,
  citation: 'Andrei Nacu and Cezar Buterez, RoHGIS, Județele și plășile din Regatul României (1930), version 1.0.0. County polygons reprojected from Stereo70 (EPSG:3844).',
};

export async function fetchRaw() {
  if (existsSync(CACHE)) return CACHE;
  const file = join(DIRECTORY, 'date_rohgis_v01.gpkg');
  await pinnedFile(file, DATA);
  const content = extractGeoPackage(file, 'jud_interb', 'fid', 'Nume');
  if (JSON.parse(content).length !== 71) throw new Error('RoHGIS must contain all 71 counties from the 1930 census');
  writeFileSync(CACHE, content);
  return CACHE;
}

export async function harvest() {
  if (!existsSync(CACHE)) throw new Error('RoHGIS cache missing; run node scripts/histsurveys/rohgis.mjs --fetch');
  const rows = JSON.parse(readFileSync(CACHE, 'utf8'));
  return {
    units: rows.map(row => ({
      id: row.id, name: row.name, names: { ro: row.name }, sovereign: 'ROU', coords: row.coords,
      start: '1930-01-01', startRaw: '1930', startPrecision: 'year',
      end: '1931-01-01', endRaw: null, endPrecision: null, endDerived: true,
      endBasis: 'End of the observation year audited in RoHGIS. The later boundary adjustments require their own source.',
    })),
    dropped: [],
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv.includes('--fetch')) {
  console.log(await fetchRaw());
}
