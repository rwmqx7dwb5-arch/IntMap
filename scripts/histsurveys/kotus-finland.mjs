/* Finnish provinces from the dated Kotus parish survey and Statistics Finland's roster. */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinnedFile } from './geopackage-source.mjs';

const DIRECTORY = 'https://www.nic.funet.fi/index/geodata/kotus/pitajat/';
const PINS = {
  'pitajat_suomi.dbf': 'f6079e3346a0be28885274d4b37012566a23e509a95ad58d96dd805f312314ff',
  'pitajat_suomi.prj': '35fe3eb46b4ff7956d341972271f274fa443bbdb8739e49cfbecfba7e5875106',
  'pitajat_suomi.shp': 'ded7899695326863b22ea3ade3273300d9cb3e2db73a90ca7c3840240e9a967f',
  'pitajat_suomi.shx': '9dd88b1312b6d749b846cb9955cefcfb11854b1ca214bcd578f71859d90e9e76',
};
const CACHE = join(tmpdir(), 'intmap-histsurveys-cache', 'kotus-finland', PINS['pitajat_suomi.shp']);
const CONVERTER = fileURLToPath(new URL('./kotus_finland.py', import.meta.url));
const REVIEW = fileURLToPath(new URL('./kotus-finland-1938-review.json', import.meta.url));

export const SOURCE = {
  key: 'kotus-finland',
  publisher: 'Institute for the Languages of Finland (Kotus), via Paituli',
  title: 'Parishes, Finland, 1938, grouped by province',
  url: 'https://paituli.csc.fi/download?data_id=kotus_pitajat_1milj_1938_shape_euref',
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
  licenceStatedAt: 'https://www.nic.funet.fi/index/geodata/kotus/Kotus_ehdot.txt',
  citation: '© Institute for the Languages of Finland (Kotus), Parishes, Finland, 1938, 1:1,000,000, via Paituli. IntMap groups the ETRS-TM35FIN outlines by the administrative affiliations recorded in Statistics Finland’s 1939 Statistical Yearbook, Table 14, and reprojects to WGS84. Unassigned water and islands are outside this record.',
};

export async function fetchRaw() {
  await Promise.all(Object.entries(PINS).map(([name, sha256]) =>
    pinnedFile(join(CACHE, name), { url: DIRECTORY + name, sha256 })));
}

export async function harvest() {
  const path = join(CACHE, 'pitajat_suomi.shp');
  if (!existsSync(path)) throw new Error('Kotus cache missing; run node scripts/histsurveys/kotus-finland.mjs --fetch');
  const review = JSON.parse(readFileSync(REVIEW, 'utf8'));
  const areas = JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-B', CONVERTER, path, REVIEW],
    { encoding: 'utf8', maxBuffer: 4 * 1024 * 1024 }));
  return {
    units: areas.map(area => {
      const { fi, sv, en } = review.provinces[area.id];
      return {
        id: area.id, name: fi, names: { fi, sv, en }, sovereign: 'FIN', coords: area.coords,
        start: '1938-01-01', startRaw: '1938', startPrecision: 'year',
        end: '1939-01-01', endRaw: null, endPrecision: null, endDerived: true,
        endBasis: 'The Kotus parish geometry dates to 1938. The next annual map is outside the surveyed geometry.',
      };
    }),
    dropped: [],
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv.includes('--fetch')) {
  await fetchRaw();
}
