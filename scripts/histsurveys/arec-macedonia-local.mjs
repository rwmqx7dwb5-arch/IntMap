import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pinnedFile } from './geopackage-source.mjs';

const EDITION = 'https://data.gov.mk/dataset/42e75d58-0d06-493f-be5f-cf94476e1d63/resource/bb355b9a-29f8-40e8-9d7c-96b92e76ea00';
const TERMS = 'https://data.gov.mk/api/3/action/package_show?id=42e75d58-0d06-493f-be5f-cf94476e1d63';
const CACHE = join(tmpdir(), 'intmap-histsurveys-cache', 'arec-macedonia-local', 'lokalna_samouprava.geojson');
const CONVERTER = fileURLToPath(new URL('./arec_macedonia.py', import.meta.url));

export const SOURCE = {
  key: 'arec-macedonia-local',
  publisher: 'Agency for Real Estate Cadastre of the Republic of North Macedonia (AREC)',
  title: 'Boundaries of units of local self-government, November 2026 edition',
  url: EDITION,
  licence: 'CC BY (version not specified by the publisher)',
  licenceUrl: 'https://opendefinition.org/licenses/cc-by/',
  licenceStatedAt: TERMS,
  citation: 'Agency for Real Estate Cadastre, boundaries of the units of local self-government. IntMap applies the North Macedonia datum transformation and derives the distinct City of Skopje from its ten legally constituent municipalities. The 2015 and 2019 statistical yearbooks show the same 80 municipalities.',
};

export function fetchRaw() {
  return pinnedFile(CACHE, {
    url: EDITION + '/download/lokalna_samouprava.geojson',
    sha256: '55988edc767fad36bb4e671e68453c58633c3611658e9e91ba58561fb9e35164',
  });
}

export async function harvest() {
  const rows = JSON.parse(execFileSync(process.env.PYTHON || 'python', ['-B', CONVERTER, CACHE],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
  const units = rows.map(({ id, name, latin, coords }) => ({
    id, name, names: { mk: name, en: latin }, coords, sovereign: 'MKD', sovereignBounds: [20.4, 40.8, 23.1, 42.4],
    start: '2015-01-01', startRaw: '2015-01-01', startPrecision: 'day', startDerived: true,
    startBasis: 'State Statistical Office map M2, 1 January 2015, corroborated in 2019 and the 2021 census. The 2004 law and its amendments define the modern units. The January 2014 map still gives the four predecessors of the merged Kichevo separately.',
    end: null, endRaw: null, endPrecision: null,
  }));
  return { units, dropped: [] };
}
