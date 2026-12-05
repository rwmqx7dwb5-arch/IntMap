import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const EDITION = fileURLToPath(new URL('./scotland-census-1991.json', import.meta.url));
const CONVERTER = fileURLToPath(new URL('./scotland_census_1991.py', import.meta.url));
const CACHE = join(tmpdir(), 'intmap-histsurveys-cache', 'scotland-census-1991');
const config = JSON.parse(readFileSync(EDITION, 'utf8'));
const endpoint = 'https://maps.gov.scot/server/rest/services/NRS/Census1991/MapServer/1/query';

function censusUrl(first, last) {
  return endpoint + '?' + new URLSearchParams({
    where: 'objectid >= ' + first + ' AND objectid <= ' + last,
    outFields: 'o91_code,objectid', outSR: '27700', returnGeometry: 'true', orderByFields: 'objectid', f: 'json',
  });
}
const inputs = [
  config.referenceGrid,
  {file: 'CATT_lookup_tables.zip', sha256: config.crosswalkSha256, url: 'https://sls.lscs.ac.uk/wp-content/uploads/CATT_lookup_tables.zip'},
  ...config.areas.map(({first, last, sha256}) => ({file: first + '.json', sha256, url: censusUrl(first, last)})),
];

const verify = (input, data) => {
  if (createHash('sha256').update(data).digest('hex') !== input.sha256) throw new Error('Scottish Census input differs: ' + input.file);
};
async function fetchOne(input) {
  const target = join(CACHE, input.file);
  try {
    verify(input, readFileSync(target));
    return;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const response = await fetch(input.url, {signal: AbortSignal.timeout(180000)});
  if (!response.ok) throw new Error('Could not download ' + input.file + ' (HTTP ' + response.status + ')');
  const data = Buffer.from(await response.arrayBuffer());
  verify(input, data);
  const scratch = target + '.' + process.pid + '.tmp';
  writeFileSync(scratch, data);
  renameSync(scratch, target);
}

export async function fetchRaw() {
  mkdirSync(CACHE, {recursive: true});
  for (let i = 0; i < inputs.length; i += 5) await Promise.all(inputs.slice(i, i + 5).map(fetchOne));
}

export const PROVIDER = {
  publisher: 'National Records of Scotland',
  url: 'https://www.data.gov.uk/dataset/33b0c436-dfe2-448e-a61c-bb9b1449d15c/census-1991-output-areas',
  licence: 'No conditions apply (Scottish Spatial Data Infrastructure)',
  licenceUrl: 'https://www.data.gov.uk/dataset/33b0c436-dfe2-448e-a61c-bb9b1449d15c/census-1991-output-areas',
  licenceStatedAt: 'https://www.data.gov.uk/dataset/33b0c436-dfe2-448e-a61c-bb9b1449d15c/census-1991-output-areas',
  citation: 'National Records of Scotland, Census 1991 Output Areas, February 1993. Joined to 1991 district codes with the Consistent Areas Through Time lookup by Exeter et al., with dates from the 1973 Local Government (Scotland) Act and subsequent territorial orders.',
};

const changesByUnit = new Map();
for (const [date, authority, districts] of config.changes) {
  const regions = new Set(districts.map(id => id.slice(0, 2)));
  for (const id of districts) {
    if (!Object.hasOwn(config.regions[id.slice(0, 2)]?.members ?? {}, id)) throw new Error('Unknown district in statutory order: ' + id);
  }
  for (const id of [...districts, ...(regions.size > 1 ? regions : [])]) {
    if (!changesByUnit.has(id)) changesByUnit.set(id, []);
    changesByUnit.get(id).push({date, authority});
  }
}

let converted;
export function legalUnits(collection, peerLevels) {
  if (!converted) {
    for (const input of inputs) verify(input, readFileSync(join(CACHE,input.file)));
    converted = JSON.parse(execFileSync(process.env.PYTHON || 'python',
      ['-X', 'utf8', '-B', CONVERTER, CACHE, EDITION], {encoding: 'utf8', maxBuffer: 120 * 1024 * 1024}));
  }
  const founding = 'Local Government (Scotland) Act 1973, section 1 and Schedule 1.';
  const abolition = 'Local Government etc. (Scotland) Act 1994, section 1 and Schedule 1.';
  return {
    units: converted[collection].flatMap(({id, name, coordinates}) => {
      const changes = changesByUnit.get(id) ?? [];
      const previous = changes.findLast(change => change.date <= config.sample);
      const next = changes.find(change => change.date > config.sample);
      const start = previous?.date ?? config.begins;
      const end = next?.date ?? config.ends;
      const legal = change => 'Territorial change in the Ordnance Survey and Boundaries Scotland registers: ' + change.authority + '.';
      const startBasis = previous ? legal(previous) : founding;
      const endBasis = next ? legal(next) : abolition;
      const [earlierName, renamed] = config.names[id] ?? [];
      const entry = (localName, first, last, firstBasis, lastBasis) => ({
        id: id + ':' + first, name: localName, names: {en: localName}, sovereign: 'GBR',
        sovereignBounds: converted.extent, coords: coordinates, peerLevels,
        start: first, startRaw: first, startPrecision: 'day', startDerived: true, startBasis: firstBasis,
        end: last, endRaw: last, endPrecision: 'day', endDerived: true, endBasis: lastBasis,
      });
      if (renamed && start < renamed && renamed < end) {
        const basis = 'Renaming recorded in the Ordnance Survey statutory register and effective 1 September 1980.';
        return [entry(earlierName, start, renamed, startBasis, basis), entry(name, renamed, end, basis, endBasis)];
      }
      return [entry(name, start, end, startBasis, endBasis)];
    }),
    dropped: [
      'The publisher gives area code 999 no district assignment. Its approximately 149.69 square kilometres remain unassigned.',
      'A 1991 boundary is used only within the dates bounded by the surrounding legal boundary changes.',
      'Island authorities appear at the regional tier because they had no subordinate district council.',
    ],
  };
}
