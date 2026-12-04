import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PAGE = 'https://www.natt.is/is/frettir/2020/11/gomlu-sveitarfelogin-eru-thau-gleymd';
const LICENCE = 'https://www.natt.is/is/midlun/opin-gogn';
const WFS = 'https://gis.lmi.is/geoserver/wfs?service=WFS&version=2.0.0&request=GetFeature&typeNames=LMI_vektor:sveitarfelog_desember_1948&srsName=EPSG:3057&outputFormat=application%2Fjson';
const SHA256 = '0f995b5e5d7eff1ede000b14c805df900239d5824dd5530d5c8e329be530d107';
const CACHE = join(tmpdir(), 'intmap-histsurveys-cache', 'lmi-iceland-counties');
const EDITION = join(CACHE, 'municipalities-1948-12-31.json');
const CONVERTER = fileURLToPath(new URL('./lmi_iceland_counties.py', import.meta.url));
const REVIEW = fileURLToPath(new URL('./lmi-iceland-counties-review.json', import.meta.url));

const DATE_BASIS = {
  '1948-01-01': '1948 municipality edition and the Statistics Iceland historical municipality register. Parliamentary proceedings of 12 December 1949 give the pre-existing town rights.',
  '1949-03-22': 'Law 17 of 1949 gives Keflavíkurhreppur independent town status effective 22 March 1949.',
  '1949-05-23': 'Law 38 of 1949 transfers land between the Naustalækur stream and the Ormsstaðir farm to Neskaupstaður. The survey polygon agrees with the later legal boundary.',
  '1949-12-30': 'Law 109 of 1949 gives Húsavíkurhreppur independent town status effective 30 December 1949.',
  '1951-01-01': 'End of the reviewed 1948–1950 interval.',
};

export const SOURCE = {
  key: 'lmi-iceland-counties',
  publisher: 'National Land Survey of Iceland (Landmælingar Íslands), now the Icelandic Institute of Natural History',
  title: 'Icelandic counties and independent towns, 1948–1950',
  url: PAGE,
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
  licenceStatedAt: LICENCE,
  citation: 'Landmælingar Íslands, Sveitarfélög frá 1948 and Gömlu sýslurnar 1990, and Icelandic Parliament, 1949 laws 17, 38 and 109. IntMap dissolves legally affiliated municipalities in the Icelandic National Grid and adjusts Vestmannaeyjar to the U.S. Army Map Service 1:50,000 survey from 1945–1946 aerial photography.',
};

function verifyEdition(bytes) {
  if (createHash('sha256').update(bytes).digest('hex') !== SHA256) {
    throw new Error('The 1948 Icelandic municipalities no longer match the reviewed edition');
  }
}

export async function fetchRaw() {
  try {
    verifyEdition(readFileSync(EDITION));
    return;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const response = await fetch(WFS, {signal: AbortSignal.timeout(180000)});
  if (!response.ok) throw new Error('1948 Icelandic municipalities: HTTP ' + response.status);
  const {crs, features} = await response.json();
  // Exclude the generated response time and normalize feature order before checking the publisher's data.
  features.sort((a, b) => a.properties.nrsveitarfelags - b.properties.nrsveitarfelags);
  const bytes = JSON.stringify({crs, features});
  verifyEdition(bytes);
  mkdirSync(CACHE, {recursive: true});
  const temporary = EDITION + '.' + process.pid + '.tmp';
  writeFileSync(temporary, bytes);
  renameSync(temporary, EDITION);
}

export async function harvest() {
  verifyEdition(readFileSync(EDITION));
  const command = execFileSync(process.env.PYTHON || 'python', ['-B', CONVERTER, EDITION, REVIEW], {
    encoding: 'utf8',
    maxBuffer: 24 * 1024 * 1024,
  });
  const {units, sovereign_bounds: sovereignBounds} = JSON.parse(command);
  return {
    units: units.map(({id, name, start, end, coordinates}) => ({
      id, name, names: {is: name}, sovereign: 'ISL', sovereignBounds, coords: coordinates,
      start, startRaw: start === '1948-01-01' ? '1948' : start,
      startPrecision: start === '1948-01-01' ? 'year' : 'day',
      startDerived: true, startBasis: DATE_BASIS[start],
      end, endRaw: null, endPrecision: null, endDerived: true, endBasis: DATE_BASIS[end],
    })),
    dropped: ['The pre-May 1949 Neskaupstaður and Suður-Múlasýsla boundary awaits the surveyed lines of the 1943 land transfer.'],
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv.includes('--fetch')) {
  await fetchRaw();
}
