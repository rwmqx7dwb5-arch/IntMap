import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const RECORD = new URL('./istat-italy-regions.json', import.meta.url);
const CONVERTER = fileURLToPath(new URL('./istat_italy_regions.py', import.meta.url));
const DIRECTORY = join(tmpdir(), 'intmap-histsurveys-cache', 'istat-italy-regions');
const ARCHIVE = 'https://www.istat.it/storage/cartografia/confini-amministrativi-storici/';
const PAGE = 'https://www.istat.it/notizia/confini-statistico-amministrativi-analisi-storica/';
const {editions, end, withheldZones} = JSON.parse(readFileSync(RECORD, 'utf8'));
const inputs = editions.map(edition => ({...edition, file: 'Limiti_' + edition.year + '.zip'})).concat(withheldZones);

export const SOURCE = {
  key: 'istat-italy-regions',
  publisher: 'Istituto nazionale di statistica (Istat)',
  title: 'Italy’s 20 regions from the 1971 and 1981 census boundaries',
  url: PAGE,
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
  licenceStatedAt: 'https://www.istat.it/note-legali/',
  citation: 'Istat, Confini statistico-amministrativi: analisi storica, 1971 and 1981. IntMap took the union of the provinces assigned to each region by the published legal census population table. Istat requires attribution under CC BY 4.0.',
};

function verify(bytes, {file, sha256}) {
  if (createHash('sha256').update(bytes).digest('hex') !== sha256) {
    throw new Error('The ISTAT archive differs from the reviewed census edition: ' + file);
  }
}

export async function fetchRaw() {
  mkdirSync(DIRECTORY, {recursive:true});
  await Promise.all(inputs.map(async edition => {
    const target = join(DIRECTORY, edition.file);
    try {
      verify(readFileSync(target), edition);
      return;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    const response = await fetch(edition.url ?? ARCHIVE + edition.file, {signal: AbortSignal.timeout(120_000)});
    if (!response.ok) throw new Error('ISTAT download failed: HTTP ' + response.status + ' for ' + edition.file);
    const bytes = Buffer.from(await response.arrayBuffer());
    verify(bytes, edition);
    const temporary = target + '.' + process.pid + '.tmp';
    writeFileSync(temporary, bytes);
    renameSync(temporary, target);
  }));
}

export async function harvest() {
  const archives = inputs.map(edition => {
    const target = join(DIRECTORY, edition.file);
    verify(readFileSync(target), edition);
    return target;
  });
  const result = execFileSync(process.env.PYTHON || 'python',
    ['-X', 'utf8', '-B', CONVERTER, fileURLToPath(RECORD), ...archives], {encoding:'utf8', maxBuffer:32 * 1024 * 1024});
  const {units, extent} = JSON.parse(result);
  const [{day: start}] = editions;
  return {units: units.map(({id, name, coordinates}) => ({
    id: id + '@' + start, name, names: {it: name}, sovereign: 'ITA', sovereignBounds: extent,
    coords: coordinates, start, startRaw: start, startPrecision: 'day', startDerived: true,
    startBasis: 'The 1971 census documents the regional boundaries on 24 October 1971, during Italian administration of the former Zone A of Trieste.',
    end, endRaw: end, endPrecision: 'day', endDerived: true,
    endBasis: 'The 25 October 1981 census edition reproduces all 20 outlines, with Oristano drawn as a province within the same Sardinia region.',
  })), dropped: [
    'The provincial archives before the regional system entered into force do not establish equivalent historic regional jurisdictions.',
    'The 1951 census archive shows the outline of present-day Trieste, which was a Free Territory then.',
    ...withheldZones.map(zone => 'A disputed area shown as assigned by the retrospective delineation has been withheld. ' + zone.citation + '.'),
  ]};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv.includes('--fetch')) {
  await fetchRaw();
}
