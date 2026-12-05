import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinnedFile } from './geopackage-source.mjs';

const PAGE = 'https://commons.wikimedia.org/wiki/File:Poland_(1975%E2%80%931991)_location_map.svg';
const ARCHIVE = 'https://upload.wikimedia.org/wikipedia/commons/f/ff/Poland_%281975%E2%80%931991%29_location_map.svg';
const CACHE = join(tmpdir(), 'intmap-histsurveys-cache', 'poland-1975-provinces', 'national-1975.svg');
const CONVERTER = fileURLToPath(new URL('./poland_1975_provinces.py', import.meta.url));

export const SOURCE = {
  key: 'poland-1975-provinces',
  publisher: 'Lukasb1992 and Krzysztof Zajączkowski (Malyszkz), Wikimedia Commons',
  title: 'Poland (1975–1991) location map, June 2011 SVG',
  url: PAGE,
  licence: 'CC BY-SA 3.0',
  licenceUrl: 'https://creativecommons.org/licenses/by-sa/3.0/',
  licenceStatedAt: PAGE,
  shareAlike: true,
  citation: 'Lukasb1992 and Malyszkz, Poland (1975–1991) location map, CC BY-SA 3.0. IntMap extracts the vector faces and compares their positions with the historical geodatabase map by W. Spallek and M. Nowakowski. Polish labels and the legal start come from the official gazette.',
};

export function fetchRaw() {
  return pinnedFile(CACHE, { url: ARCHIVE, sha256: '8c0175fef49ab6ebfe51a278e33104ff338a2ac7641284f9de832f3d189aecdb' });
}

export async function harvest() {
  const rows = JSON.parse(execFileSync(process.env.PYTHON || 'python',
    ['-B', CONVERTER, CACHE], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }));
  const units = rows.map(({ id, name, coords }) => ({
    id, name, names: { pl: name }, coords, sovereign: 'POL', sovereignBounds: [14.1, 49, 24.2, 54.9],
    start: '1975-06-01', startRaw: '1975-06-01', startPrecision: 'day', startDerived: true,
    startBasis: 'The Polish two-tier administrative division and the municipalities in each voivodeship took effect on 1 June 1975 (Dz.U. 1975 nos. 91 and 92).',
    end: '1976-01-01', endRaw: null, endPrecision: null, endDerived: true,
    endBasis: 'This reconstruction was independently checked against the 1975 historical map. Specific later transfers are outside this checked edition.',
  }));
  return { units, dropped: [] };
}
