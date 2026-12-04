// IBGE reconstructed the historical state and provincial surveys from its municipal
// geography and genealogy. A census geometry is evidence about that survey year.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import proj4 from 'proj4';
import { readDbf, readShp, shapefileParts, zipEntries } from '../lib/elections-geo.mjs';

const PRODUCT = 'https://www.ibge.gov.br/en/geosciences/territorial-organization/territorial-organization/19012-evolution-of-the-brazilian-territorial-division.html';
const ARCHIVE = 'https://geoftp.ibge.gov.br/organizacao_do_territorio/estrutura_territorial/evolucao_da_divisao_territorial_do_brasil/evolucao_da_divisao_territorial_do_brasil_1872_2010/municipios_1872_1991/divisao_territorial_1872_1991/';
const RIGHTS = 'https://geodata.lib.utexas.edu/catalog/stanford-sf351hx7032';
export const SOURCE = {
  key: 'ibge',
  publisher: 'Instituto Brasileiro de Geografia e Estatística (IBGE)',
  title: 'Evolução da Divisão Territorial do Brasil: provincial and state boundaries',
  url: PRODUCT,
  download: ARCHIVE,
  licence: 'Public domain',
  licenceUrl: RIGHTS,
  licenceStatedAt: RIGHTS,
  citation: 'IBGE, Evolução da Divisão Territorial do Brasil 1872–2010, provincial and state boundaries, historical reconstruction from the 1991 municipal geography.',
};

const CACHE = join(tmpdir(), 'intmap-histsurveys-cache', SOURCE.key);
// Counts are the rows of each edition, including federal territories, the neutral
// municipality or federal district, and the historical state of Guanabara where present.
const SURVEYS = [
  [1872, 21, '6afbff713d1d0c43541d684724b690218b3aed12a594672da1272f9a06e338cf'],
  [1900, 21, 'eee73e79e531c56b0bc0221102ce285695c161bdf8f73e5056ad60172bb7e2bd'],
  [1911, 22, '67bb0ce92ff5b218222ccc2c0bf05095cc01df270d3989df3a788c0174335765'],
  [1920, 22, '6d6426e9d287036a311b2a870ea5dfbe92440e2ca7cd5ef1ebfe0e1079c8ee91'],
  [1933, 22, '03cb0bd3fc8d12305691acf203743b67c4c3e4e57239e83aae7ad8b1bca7a6fa'],
  [1940, 22, '19d10e6df5c54cb7fcd287624218903974be1da34f8c211548316eb5740012e4'],
  [1950, 26, '25f9ee4b02f6cd974a773ca2f1d40dab7565b7b3f8ba2ea458a5471380dace33'],
  [1960, 27, 'a1b9a449af32fa057fb26bc62acb1e4a7dc4768174fd05027f14bfa566a44de2'],
  [1970, 27, '0611ac7eb0805ea96ba4f01079300edcbb1772bff1df8136d52a69fe07c5207d'],
  [1980, 27, '7d7970e9ae5875c80e071fede0b0b8c7b1a31dd08ffe4c72cfa4079a95ce4352'],
  [1991, 28, '0c0b900fc0601cfbf3708ed03b005a0842b3bc66f9dae3b8b5a7a4198d44d7b7'],
];
const nameOf = year => year === 1872 ? '04_limite_de_provincia_1872.zip' : '04_limite_estadual_' + year + '.zip';
const verified = (data, digest) => createHash('sha256').update(data).digest('hex') === digest;

export async function fetchRaw() {
  await mkdir(CACHE, { recursive: true });
  for (const [year, , digest] of SURVEYS) {
    const name = nameOf(year);
    const file = join(CACHE, name);
    const cached = await readFile(file).catch(e => { if (e.code !== 'ENOENT') throw e; });
    if (cached && verified(cached, digest)) continue;
    const response = await fetch(ARCHIVE + year + '/' + name, { signal: AbortSignal.timeout(45_000) });
    if (!response.ok) throw new Error('IBGE ' + year + ' returned HTTP ' + response.status);
    const data = Buffer.from(await response.arrayBuffer());
    if (!verified(data, digest)) throw new Error('IBGE changed its ' + year + ' archive. Check the survey before updating the hash.');
    await writeFile(file, data);
  }
  return CACHE;
}

const toWgs84 = proj4('+proj=poly +lat_0=0 +lon_0=-54 +ellps=GRS80 +units=m +no_defs', 'EPSG:4326');
const toWgs = point => toWgs84.forward(point.slice(0, 2)).map(n => Number(n.toFixed(6)));

export async function harvest() {
  const units = [];
  for (const [year, count, digest] of SURVEYS) {
    const data = await readFile(join(CACHE, nameOf(year)));
    if (!verified(data, digest)) throw new Error('IBGE cache hash mismatch for ' + year);
    const { dbf, shp, prj } = shapefileParts(zipEntries(data), '');
    const projection = prj?.toString();
    if (!projection?.includes('D_SIRGAS_2000') || !projection.includes('PROJECTION["Polyconic"]') ||
        !projection.includes('PARAMETER["Central_Meridian",-54.0]')) throw new Error('Unexpected IBGE polyconic grid in ' + year);
    const rows = readDbf(dbf, 'latin1');
    const shapes = readShp(shp);
    if (rows.length !== count || shapes.length !== count) throw new Error('IBGE ' + year + ' polygon/attribute counts differ');
    const names = new Set();
    rows.forEach(({ nome }, index) => {
      const name = nome?.trim();
      const shape = shapes[index];
      if (!name || names.has(name) || !shape) throw new Error('Invalid IBGE state record in ' + year + ' at shape ' + index);
      names.add(name);
      const polys = shape.type === 'Polygon' ? [shape.coordinates] : shape.coordinates;
      const coords = polys.map(poly => poly.map(ring => ring.map(toWgs)));
      if (coords.flat(2).some(([x, y]) => !(x >= -75 && x <= -28 && y >= -35 && y <= 7))) {
        throw new Error('IBGE coordinate outside the survey extent for ' + name + ' in ' + year);
      }
      units.push({
        id: SOURCE.key + ':' + year + ':' + name,
        name, names: { pt: name }, sovereign: 'BRA',
        start: year + '-01-01', startPrecision: 'year',
        end: year + 1 + '-01-01', endPrecision: 'year', endDerived: true,
        endBasis: 'The IBGE reconstruction represents the named survey year.',
        coords: { type: 'MultiPolygon', coordinates: coords },
      });
    });
  }
  return { source: SOURCE, units, dropped: [] };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (process.argv.includes('--fetch')) console.log(await fetchRaw());
  if (process.argv.includes('--summary')) console.log((await harvest()).units.length + ' IBGE state and provincial polygons');
}
