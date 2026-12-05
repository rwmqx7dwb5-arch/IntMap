import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinnedFile } from './geopackage-source.mjs';

const EDITION = 'https://www.ssb.no/natur-og-miljo/geodata';
const COAST = 'https://nedlasting.geonorge.no/geonorge/Basisdata/N250KartdataHistoriskeData2007/FGDB/Basisdata_0000_Norge_25833_N250KartdataHistoriskeData2007_FGDB.zip';
const KLASS = 'https://data.ssb.no/api/klass/v1/classifications/104/codes?from=1986-01-01&to=2020-01-01';
const FILES = [
  ['municipalities.zip', 'https://www.ssb.no/natur-og-miljo/_attachment/461392?_ts=17e7710fc88', '64dbbb1b3e655ca24dfc8eeef14ba6e2a2d3bc634a3f6d83a3490fcb8e656a71'],
  ['coast.zip', COAST, '3a171157c87084e60e01d33b66c6d8be2232c38dd3222bfc02d5f6acc5c840fe'],
  ['counties.json', KLASS, '05c9a4784289b0d7e9d32c1c69e6e5c0322c7039f08cae8369915780e510a0e0'],
];
const cache = file => join(tmpdir(), 'intmap-histsurveys-cache', 'ssb-norway-counties', file);
const CONVERTER = fileURLToPath(new URL('./ssb_norway_counties.py', import.meta.url));

export const SOURCE = {
  key: 'ssb-norway-counties',
  publisher: 'Statistics Norway (SSB) and Norwegian Mapping Authority (Kartverket)',
  title: 'Norwegian counties from the annual historical municipal boundaries, 1986–2019',
  url: EDITION,
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
  licenceStatedAt: 'https://www.ssb.no/en/diverse/lisens',
  citation: 'Statistics Norway, historic municipal surfaces 1986–2019, and KLASS classification 104. IntMap dissolves the units to their recorded counties. Sea is removed with Kartverket’s 2007 N250 Kartdata under CC BY 4.0. The coastline is the archived 2007 cartographic edition; the annual municipal series establishes the land jurisdiction.',
  inheritedTerms: 'Kartverket, N250 Kartdata 2007, under CC BY 4.0 (https://data.norge.no/en/datasets/c5d150b6-c45e-3aac-9d5e-b1559b167920/n250-kartdata-historiske-versjoner).',
};

export async function fetchRaw() {
  await Promise.all(FILES.map(([file, url, sha256]) => pinnedFile(cache(file), { url, sha256, timeoutMs: 480_000 })));
}

export function annualCountyRows(...years) {
  return JSON.parse(execFileSync(process.env.PYTHON || 'python',
    ['-B', CONVERTER, ...FILES.map(([file]) => cache(file)), ...years.map(String)],
    { encoding: 'utf8', maxBuffer: 320 * 1024 * 1024 }));
}

export async function harvest() {
  const rows = annualCountyRows();
  const units = rows.map(({ id, name, start, end, coords }) => ({
    id, name, names: { nb: name }, sovereign: 'NOR', sovereignBounds: [4, 57.7, 32, 71.4], coords,
    start, startRaw: start, startPrecision: 'day', startDerived: true,
    startBasis: 'Statistics Norway’s municipality geography and KLASS county register dated 1 January. The units bearing the same county prefix are dissolved into their county.',
    end, endRaw: end, endPrecision: 'day', endDerived: true,
    endBasis: 'The following annual geometry or county-register period supersedes this outline. The series ends at Norway’s county reform on 1 January 2020.',
  }));
  return { units, dropped: [] };
}
