import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ONS = 'https://services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services/';
const LICENCE = 'https://www.ons.gov.uk/methodology/geography/licences/';
const EDITIONS = new URL('./ons-england-wales-editions.json', import.meta.url);
const CONVERTER = fileURLToPath(new URL('./ons_england_wales_counties.py', import.meta.url));
const CACHE = join(tmpdir(), 'intmap-histsurveys-cache', 'ons-england-wales-counties');
const config = JSON.parse(readFileSync(EDITIONS, 'utf8'));

export const SOURCE = {
  key: 'ons-england-wales-counties',
  publisher: 'Office for National Statistics and Ordnance Survey',
  title: 'Historical administrative boundaries of England and Wales, 1921, 1961, 1971 and 1981',
  url: 'https://www.data.gov.uk/dataset/8d7d2583-3848-4959-99e7-46c86988a8a7/administrative-counties-1971-boundaries-ew',
  licence: 'Open Government Licence v3.0',
  licenceUrl: 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/',
  licenceStatedAt: LICENCE,
  citation: 'Source: Office for National Statistics licensed under the Open Government Licence v.3.0. Contains OS data © Crown copyright and database right 2026. Historical census boundaries digitised by ONS, the 1972 Local Government Act, and the Ordnance Survey schedule of statutory boundary changes from 1973.',
};

const layers = config.periods.flatMap(({counties, independent}) => [...counties, ...independent]);

function layerUrl(layer) {
  const params = new URLSearchParams({
    where: layer.where ?? '1=1', outFields: '*', outSR: '27700', f: 'json',
  });
  return ONS + layer.service + '/FeatureServer/0/query?' + params;
}

function verify(bytes, input) {
  if (createHash('sha256').update(bytes).digest('hex') !== input.sha256) {
    throw new Error('The source does not match the reviewed ONS edition: ' + input.file);
  }
}

async function fetchPinned(input) {
  const path = join(CACHE, input.file);
  try {
    verify(readFileSync(path), input);
    return;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const response = await fetch(input.url ?? layerUrl(input), {signal: AbortSignal.timeout(180000)});
  if (!response.ok) throw new Error('ONS returned HTTP ' + response.status + ' for ' + input.file);
  const bytes = Buffer.from(await response.arrayBuffer());
  verify(bytes, input);
  const temporary = path + '.' + process.pid + '.tmp';
  writeFileSync(temporary, bytes);
  renameSync(temporary, path);
}

export async function fetchOnsInputs(inputs) {
  mkdirSync(CACHE, {recursive: true});
  for (let offset = 0; offset < inputs.length; offset += 3) {
    await Promise.all(inputs.slice(offset, offset + 3).map(fetchPinned));
  }
}

export function convertOnsInputs(inputs, editionFile, ...options) {
  for (const input of inputs) verify(readFileSync(join(CACHE, input.file)), input);
  const converted = execFileSync(process.env.PYTHON || 'python', ['-X', 'utf8', '-B', CONVERTER, CACHE, fileURLToPath(editionFile), ...options], {
    encoding: 'utf8', maxBuffer: 160 * 1024 * 1024,
  });
  return JSON.parse(converted);
}

const countyInputs = [config.referenceGrid, ...layers];

export const fetchRaw = () => fetchOnsInputs(countyInputs);

export async function harvest() {
  const editions = convertOnsInputs(countyInputs, EDITIONS);
  return {
    units: editions.flatMap(({units, extent}, index) => {
      const period = config.periods[index];
      return units.map(({id, name, start, coordinates}) => ({
        id: period.start.slice(0, 4) + ':' + id, name, names: {en: name}, sovereign: 'GBR',
        // OpenHistoricalMap uses both 5 and 6 for these county jurisdictions.
        peerLevels: [5, 6],
        sovereignBounds: extent, coords: coordinates,
        start, startRaw: start, startPrecision: 'day', startDerived: true, startBasis: period.basis,
        end: period.end, endRaw: period.end, endPrecision: 'day', endDerived: true,
        endBasis: period.london ? 'The next boundary orders took effect on 1 April 1982.' :
          'The census edition documents this reference year; earlier and later boundary orders require separate review.',
        ...(period.london ? {} : {snapshotAt: period.start}),
      }));
    }),
    dropped: ['The early census editions do not establish the intervening county and county borough borders.',
      'The 1981 edition applies before 1981 only where the statutory county outline was already in force.',
      'The England and Wales publications do not document Scotland or Northern Ireland.'],
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv.includes('--fetch')) {
  await fetchRaw();
}
