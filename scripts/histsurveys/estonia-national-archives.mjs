import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinnedFile } from './geopackage-source.mjs';

const PAGE = 'https://geoportaal.maaruum.ee/est/ruumiandmed/haldus-ja-asustusjaotus/ajalooline-haldusjaotus-p827.html';
const DIRECTORY = 'https://geoportaal.maaruum.ee/docs/haldus_asustus/ajaloolised/';
const CACHE = join(tmpdir(), 'intmap-histsurveys-cache', 'estonia-national-archives');
const EDITIONS = [
  {
    file: 'Maakond_1922.zip', sha256: 'd92bd38419c057ab08321564d103bc42593d480beb33311c170c954250fdd934',
    start: '1922-01-01', startRaw: '1922', startPrecision: 'year',
    end: '1923-01-01', endDerived: true,
    endBasis: 'The National Archives and Statistics Estonia document this edition for 1922.',
  },
  {
    file: 'Maakond_1938.zip', sha256: 'b324be61e553f1ea75b1abf6ce5f145e6f4d168eb68b666f7060ef30a30285d3',
    start: '1939-04-01', startRaw: '1938-10-07', startPrecision: 'day', startDerived: true,
    startBasis: 'Published as Presidential Decision 88 (Riigi Teataja 1938, 87, 776), effective 1 April 1939. The archive geometry shows Karksi in Viljandi after the transfer.',
    end: '1940-06-17', endDerived: true,
    endBasis: 'Scope ends when Soviet forces occupied the Estonian Republic on 17 June 1940.',
  },
];
const CONVERTER = fileURLToPath(new URL('./estonia_national_archives.py', import.meta.url));
const TARTU = fileURLToPath(new URL('./estonia-tartu-1938-trace.json', import.meta.url));

export const SOURCE = {
  key: 'estonia-national-archives',
  publisher: 'National Archives of Estonia (Rahvusarhiiv), via the Land and Spatial Development Board',
  title: 'County boundaries of the interwar Republic of Estonia',
  url: PAGE,
  licence: 'Attribution required by the publisher',
  licenceUrl: PAGE,
  licenceStatedAt: PAGE,
  citation: 'Rahvusarhiiv, historical administrative divisions, county layers Maakond 1922 and Maakond 1938. IntMap reprojects from L-EST97 and uses the 1939 legal effective date. The 1:2,000 Tartu city plan, also from Rahvusarhiiv and published by the Land and Spatial Development Board under CC BY 4.0, supplies the independently administered city boundary.',
};

export async function fetchRaw() {
  await Promise.all(EDITIONS.map(({ file, sha256 }) => pinnedFile(join(CACHE, file), { url: DIRECTORY + file, sha256 })));
}

export async function harvest() {
  const units = [], dropped = [];
  for (const { file, sha256, ...span } of EDITIONS) {
    const archive = join(CACHE, file);
    if (!existsSync(archive)) throw new Error('Estonian archive cache missing; run this harvester with --fetch');
    const args = ['-B', CONVERTER, archive, ...(span.start.startsWith('1939') ? [TARTU] : [])];
    const reviewed = JSON.parse(execFileSync(process.env.PYTHON || 'python', args, { encoding: 'utf8', maxBuffer: 6 * 1024 * 1024 }));
    units.push(...reviewed.units.map(({ id, name, coordinates }) => ({
      id, name, names: { et: name }, sovereign: 'EST', sovereignBounds: reviewed.sovereign_bounds, coords: coordinates,
      ...span, endRaw: null, endPrecision: null,
    })));
    dropped.push(...reviewed.dropped);
  }
  return { units, dropped };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv.includes('--fetch')) {
  await fetchRaw();
}
