/* Finnish provinces from the dated Kotus parish survey and Statistics Finland's roster. */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinnedFile } from './geopackage-source.mjs';

const DIRECTORY = 'https://www.nic.funet.fi/index/geodata/kotus/pitajat/';
const NLS = 'https://www.nic.funet.fi/index/geodata/mml/hallintorajat_100k/2025/';
const NLS_NAME = 'SuomenValtakunta_2025_100k';
const NLS_PINS = {
  dbf: '45a0703c4e88be1241a4f311438a7cf68f7a3a2ea42109a44505893f201ece5f',
  prj: '8e9c5bedaa1822e9a10f0219eaf24bac503f688477e3fde6005872d520cf54e4',
  shp: '9b2fe4ef4ad92555b6294be8b6a05b71f1aef2bdc92cea06613c7d9fefed8bce',
  shx: '769e1c48c1bf15faccb9828cb9e7aa676c224d876d10feb303b7f122bc6f75dd',
};
const SAPO_PIN = 'daf3cfa33a06d89c86a978ee9a8b3844b86d6f83b881d75f850ca4aa294b224d';
const PINS = {
  'pitajat_suomi.dbf': 'f6079e3346a0be28885274d4b37012566a23e509a95ad58d96dd805f312314ff',
  'pitajat_suomi.prj': '35fe3eb46b4ff7956d341972271f274fa443bbdb8739e49cfbecfba7e5875106',
  'pitajat_suomi.shp': 'ded7899695326863b22ea3ade3273300d9cb3e2db73a90ca7c3840240e9a967f',
  'pitajat_suomi.shx': '9dd88b1312b6d749b846cb9955cefcfb11854b1ca214bcd578f71859d90e9e76',
};
const CACHE = join(tmpdir(), 'intmap-histsurveys-cache', 'kotus-finland', PINS['pitajat_suomi.shp']);
const CONVERTER = fileURLToPath(new URL('./kotus_finland.py', import.meta.url));
const REVIEW = fileURLToPath(new URL('./kotus-finland-1938-review.json', import.meta.url));
const POSTWAR = fileURLToPath(new URL('./kotus-finland-1950-review.json', import.meta.url));
const SAPO = join(CACHE, 'sapo-kuusankoski.txt');

export const SOURCE = {
  key: 'kotus-finland',
  publisher: 'Institute for the Languages of Finland (Kotus), via Paituli',
  title: 'Provinces of Finland in 1938 and 1950',
  url: 'https://paituli.csc.fi/download?data_id=kotus_pitajat_1milj_1938_shape_euref',
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
  licenceStatedAt: 'https://www.nic.funet.fi/index/geodata/kotus/Kotus_ehdot.txt',
  citation: '© Kotus, Parishes, Finland, 1938, 1:1,000,000, via Paituli. Kuusankoski outline: National Archives and Aalto University, SAPO, CC BY 4.0 (https://dev.hipla.fi/). Later membership: the Finnish statistical office, Population Changes 1941–1950, Table 1. The postwar eastern land limit and the mapped Porkkala lease use National Land Survey data, including General Map F3 (1950), CC BY 4.0. IntMap groups the reviewed parishes and reprojects them to WGS84.',
};

function checkSapo(polygon) {
  if (createHash('sha256').update(polygon).digest('hex') !== SAPO_PIN) {
    throw new Error('Kuusankoski geometry does not match the reviewed SAPO record');
  }
}

async function fetchSapo() {
  if (existsSync(SAPO)) return checkSapo(readFileSync(SAPO));
  const query = 'SELECT ?polygon WHERE { <http://ldf.fi/warsa/places/municipalities/m_place_524> <http://schema.org/polygon> ?polygon }';
  const response = await fetch('https://ldf.fi/warsa/sparql?' + new URLSearchParams({ query }), {
    headers: { Accept: 'application/sparql-results+json' }, signal: AbortSignal.timeout(120000),
  });
  if (!response.ok) throw new Error('SAPO Kuusankoski HTTP ' + response.status);
  const data = await response.json();
  const [record] = data.results.bindings;
  const polygon = record?.polygon?.value;
  if (typeof polygon !== 'string') throw new Error('Missing SAPO Kuusankoski polygon');
  checkSapo(polygon);
  mkdirSync(CACHE, { recursive: true });
  const temporary = SAPO + '.' + process.pid + '.tmp';
  writeFileSync(temporary, polygon);
  renameSync(temporary, SAPO);
}

export async function fetchRaw() {
  const files = Object.entries(PINS).map(([name, sha256]) => pinnedFile(join(CACHE, name), { url: DIRECTORY + name, sha256 }));
  for (const [extension, sha256] of Object.entries(NLS_PINS)) {
    const name = NLS_NAME + '.' + extension;
    files.push(pinnedFile(join(CACHE, name), { url: NLS + name, sha256 }));
  }
  await Promise.all([...files, fetchSapo()]);
}

export async function harvest() {
  const path = join(CACHE, 'pitajat_suomi.shp');
  if (!existsSync(path)) throw new Error('Kotus cache missing; run node scripts/histsurveys/kotus-finland.mjs --fetch');
  const review = JSON.parse(readFileSync(REVIEW, 'utf8'));
  const late = JSON.parse(readFileSync(POSTWAR, 'utf8'));
  checkSapo(readFileSync(SAPO));
  const args = ['-B', CONVERTER, path, REVIEW, SAPO, join(CACHE, NLS_NAME + '.shp'), POSTWAR];
  const areas = JSON.parse(execFileSync(process.env.PYTHON || 'python', args, { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }));
  return {
    units: areas.map(area => {
      const { fi, sv, en } = review.provinces[area.id] ?? late.provinces[area.id];
      const span = area.year === 1938 ? {
        start: '1938-01-01', startRaw: '1938', startPrecision: 'year',
        end: '1939-01-01', endRaw: null, endPrecision: null, endDerived: true,
        endBasis: 'The Kotus parish geometry dates to 1938. The next annual map is outside the surveyed geometry.',
      } : late.span;
      return {
        id: area.year === 1938 ? area.id : area.id + '-' + area.year,
        name: fi, names: { fi, sv, en }, sovereign: 'FIN', coords: area.coords,
        ...span,
      };
    }),
    dropped: [],
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv.includes('--fetch')) {
  await fetchRaw();
}
