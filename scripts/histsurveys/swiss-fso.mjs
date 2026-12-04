/* Switzerland's own historical canton vectors. The reviewed change dates come
 * from comparing unions of the BFS G1 temporal series. Fetch uses the detailed
 * G0 canton layer for the geometry at each of those dates. */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinnedFile } from './geopackage-source.mjs';

const PAGE = 'https://statistik.admin.ch/en/asset/33807929';
const SNAPSHOTS = new Map([
  ['1850-01-01', 'b5483ede88deb1794cfd7774c4505754fe11035a4e4b62f3ab2973b010fc2240'],
  ['1863-01-01', 'ccbd5140cf89881d52d2b14f10a959475ba262aea0fad6a7b8e142779e6c41a4'],
  ['1874-01-01', '53c0d625cd07758a6c51d89ce3ab94645d815fab307199395f1c145d14716b4a'],
  ['1875-01-01', '6e85d360edaf0312655533f3a25699f12cc37b7da9ba5d869f053a81fb2e2435'],
  ['1882-01-01', '496974f177ec9dac0e0516e153ad4a42979182e523d1dff3e705f5b02ff54469'],
  ['1891-01-01', '618926ec12220bb3483c5d4acd2433ffe285e4453e8ca9d38a7154308157ac33'],
  ['1951-01-01', '902ae964460f46603b82906956b212f211b021d098dfc73d47e746ce8a2961c2'],
]);
const NAMES = {
  ZH: 'Zürich', BE: 'Bern', LU: 'Luzern', UR: 'Uri', SZ: 'Schwyz', OW: 'Obwalden', NW: 'Nidwalden',
  GL: 'Glarus', ZG: 'Zug', FR: 'Fribourg', SO: 'Solothurn', BS: 'Basel-Stadt', BL: 'Basel-Landschaft',
  SH: 'Schaffhausen', AR: 'Appenzell Ausserrhoden', AI: 'Appenzell Innerrhoden', SG: 'St. Gallen',
  GR: 'Graubünden', AG: 'Aargau', TG: 'Thurgau', TI: 'Ticino', VD: 'Vaud', VS: 'Valais',
  NE: 'Neuchâtel', GE: 'Genève',
};
const revision = createHash('sha256').update(JSON.stringify([...SNAPSHOTS])).digest('hex');
const DIRECTORY = join(tmpdir(), 'intmap-histsurveys-cache', 'swiss-fso', revision);
const CACHE = join(DIRECTORY, 'cantons-wgs84-v1.json');

export const SOURCE = {
  key: 'swiss-fso',
  publisher: 'Swiss Federal Statistical Office (FSO / GEOSTAT)',
  title: 'Historized administrative boundaries since 1850, canton layer G0',
  url: PAGE,
  licence: 'OPEN-BY',
  licenceUrl: 'https://statistik.admin.ch/en/terms-use',
  licenceStatedAt: PAGE,
  citation: 'Swiss Federal Statistical Office, Municipal boundaries: time series since 1850. Detailed canton layer, reprojected from LV95 (EPSG:2056). The historical reconstruction by GEOSTAT omits some small uninhabited enclaves; its metadata describes these limitations.',
};

export async function fetchRaw() {
  if (existsSync(CACHE)) return CACHE;
  const files = [];
  for (const [date, sha256] of SNAPSHOTS) {
    const stem = 'historisierte-administrative_grenzen_g0_' + date;
    const url = 'https://data.geo.admin.ch/ch.bfs.historisierte-administrative_grenzen_g0/' + stem + '/' + stem + '_2056.gpkg';
    const file = join(DIRECTORY, date + '.gpkg');
    await pinnedFile(file, { url, sha256 });
    files.push(date + '=' + file);
  }
  const converter = fileURLToPath(new URL('./swiss-fso.py', import.meta.url));
  const payload = execFileSync(process.env.PYTHON || 'python', ['-B', converter, ...files], { maxBuffer: 64 * 1024 * 1024 });
  const rows = JSON.parse(payload);
  if (new Set(rows.map(row => row.code)).size !== 25) throw new Error('Swiss FSO extract has an incomplete canton roster');
  writeFileSync(CACHE, payload);
  return CACHE;
}

export async function harvest() {
  if (!existsSync(CACHE)) throw new Error('Swiss FSO cache missing; run node scripts/histsurveys/swiss-fso.mjs --fetch');
  const rows = JSON.parse(readFileSync(CACHE, 'utf8'));
  const dossier = new URL('../histrecon/dossiers/CHE-cantons-1960.json', import.meta.url);
  const { scope } = JSON.parse(readFileSync(dossier, 'utf8'));
  return {
    units: rows.map(row => ({
      id: row.id, name: NAMES[row.code], sovereign: 'CHE', coords: row.coords,
      start: row.start, startPrecision: 'day',
      end: row.next || scope.from, endRaw: row.next, endPrecision: row.next ? 'day' : null,
      ...(!row.next ? { endDerived: true, endBasis: 'The municipal-atom canton dossier starts on ' + scope.from } : {}),
    })),
    dropped: [],
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv.includes('--fetch')) {
  console.log(await fetchRaw());
}
