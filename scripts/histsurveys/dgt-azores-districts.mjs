import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinnedFile } from './geopackage-source.mjs';

const PAGE = 'https://www.dgterritorio.gov.pt/atividades/cartografia/cartografia-tematica/caop#2024';
const TERMS = 'https://www.dgterritorio.gov.pt/dados-abertos';
const CACHE = join(tmpdir(), 'intmap-histsurveys-cache', 'dgt-azores-districts', 'CAOP_RAA_2024-gpkg.zip');
const ARCHIVE = 'https://raw.githubusercontent.com/patterninstitute/CAOP.RAA.2024/7bc67d9d6866fffaedfbe3553d915ebd22712961/data-raw/CAOP_RAA_2024-gpkg.zip';
const CONVERTER = fileURLToPath(new URL('./dgt_azores_districts.py', import.meta.url));
const REFORM = '1836-03-28';
const REGIONAL_BOARD = '1975-08-22';

export const SOURCE = {
  key: 'dgt-azores-districts',
  publisher: 'Direção-Geral do Território (DGT)',
  title: 'Carta Administrativa Oficial de Portugal, Azores, 2024',
  url: PAGE,
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
  licenceStatedAt: TERMS,
  citation: 'Direção-Geral do Território, CAOP RAA 2024 (CC BY 4.0). IntMap dissolves the official municipality polygons into the islands named in the historical laws and uses Zhao et al. (2020), figure 2a, for the pre-eruption shoreline at Capelinhos.',
};

export function fetchRaw() {
  return pinnedFile(CACHE, { url: ARCHIVE, sha256: '4d09e2dab336d5552c97de736bc7f1dabc9dda7a9db363aa615d3ea2cab13687' });
}

const FIRST_DISTRICTS = 'The decree of 12 September 1835 grouped the Azores into the districts of Angra and Ponta Delgada.';
const THIRD_DISTRICT = 'The law of 28 March 1836 separated Faial, Pico, Flores and Corvo from Angra to form Horta.';
const REGIONAL_TRANSITION = 'Decree-Law 458-B/75 placed the three district boards under the Azores Regional Board on 22 August 1975.';
const ERUPTION = 'The Capelinhos eruption started on 27 September 1957. The reconstructed coastline follows the first dated figure, before new land formed.';
const DISTRICTS = [
  { id: 'ponta-delgada', name: 'Distrito de Ponta Delgada', start: '1835-09-12', end: REGIONAL_BOARD, startBasis: FIRST_DISTRICTS, endBasis: REGIONAL_TRANSITION },
  { id: 'angra-before-horta', name: 'Distrito de Angra do Heroísmo', start: '1835-09-12', end: REFORM, startBasis: FIRST_DISTRICTS, endBasis: THIRD_DISTRICT },
  { id: 'angra', name: 'Distrito de Angra do Heroísmo', start: REFORM, end: REGIONAL_BOARD, startBasis: THIRD_DISTRICT, endBasis: REGIONAL_TRANSITION },
  { id: 'horta', name: 'Distrito da Horta', start: REFORM, end: '1957-09-27', startBasis: THIRD_DISTRICT, endBasis: ERUPTION },
];

export async function harvest() {
  const polygons = JSON.parse(execFileSync(process.env.PYTHON || 'python',
    ['-B', CONVERTER, CACHE], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }));
  const units = DISTRICTS.map(({ id, name, start, end, startBasis, endBasis }) => ({
    id, name, names: { pt: name }, sovereign: 'PRT', coords: polygons[id],
    start, startRaw: start, startPrecision: 'day', startBasis, startDerived: true,
    end, endRaw: null, endPrecision: null, endBasis, endDerived: true,
  }));
  return { units, dropped: [] };
}

