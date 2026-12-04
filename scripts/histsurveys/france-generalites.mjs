import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import polygonClipping from 'polygon-clipping';
import proj4 from 'proj4';
import { readDbf, readShp, shapefileParts, zipEntries } from '../lib/elections-geo.mjs';

const doi = 'https://doi.org/10.7910/DVN/T8UXHK';
const article = 'https://doi.org/10.1016/j.jhg.2024.03.008';
const download = 'https://dataverse.harvard.edu/api/access/datafile/10148648';
const md5 = '88e4c896d06c940e2626c6d820b79fc1';
const cache = path.join(os.tmpdir(), 'intmap-histsurveys-cache', 'france-generalites', md5 + '.zip');

export const SOURCE = {
  key: 'france-generalites',
  publisher: 'Victor Gay, Paula E. Gobbi and Marc Goñi',
  title: 'Généralités and associated territories of France in 1789 — reconstructed from Brette',
  url: doi,
  download,
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
  licenceStatedAt: doi,
  citation: `Gay, Gobbi and Goñi, Bailliages in 1789 France, V2 (${doi}); The Atlas of Local Jurisdictions of Ancien Régime France (${article}), Appendix Figure A2. The authors use Armand Brette's reconstruction from the 1789 convocation records. IntMap dissolves the mapped bailliages by the authors' GEN_N assignment, reprojects and simplifies them for the overview. Boundary and membership are attested for the 1789 cross-section.`,
};

function check(bytes) {
  if (createHash('md5').update(bytes).digest('hex') !== md5) {
    throw new Error('1789 bailliages: archive differs from the checksum in the Dataverse V2 record');
  }
  return bytes;
}

export async function fetchRaw() {
  const response = await fetch(download, { signal: AbortSignal.timeout(90_000) });
  if (!response.ok) throw new Error(`1789 bailliages: HTTP ${response.status}`);
  const bytes = check(Buffer.from(await response.arrayBuffer()));
  await fs.mkdir(path.dirname(cache), { recursive: true });
  await fs.writeFile(cache, bytes);
  return cache;
}

export async function harvest() {
  const parts = shapefileParts(zipEntries(check(await fs.readFile(cache))), 'BAILLIAGES_1789_BRETTE');
  const projection = parts.prj.toString('utf8');
  if (!projection.includes('RGF93_Lambert_93')) throw new Error('1789 bailliages: expected Lambert-93');
  const toWgs84 = proj4(projection, 'EPSG:4326');
  const rows = readDbf(parts.dbf, 'utf8');
  const geometries = readShp(parts.shp);
  if (rows.length !== geometries.length) throw new Error('1789 bailliages: geometry and attributes disagree');

  const byGeneralite = new Map();
  rows.forEach(({ GEN_N: name }, index) => {
    const geometry = geometries[index];
    if (!name || !geometry) throw new Error(`1789 bailliages: missing group or geometry on row ${index + 1}`);
    if (!byGeneralite.has(name)) byGeneralite.set(name, []);
    byGeneralite.get(name).push(geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates);
  });
  const units = [...byGeneralite].map(([id, polygons]) => {
    const name = id.toLocaleLowerCase('fr').replace(/(^|\s)\p{L}/gu, ch => ch.toLocaleUpperCase('fr'));
    const coords = polygonClipping.union(...polygons).map(poly => poly.map(ring => ring.map(p => toWgs84.forward(p))));
    return {
      id,
      name,
      names: { fr: name },
      coords,
      kind: 'généralité or associated territory',
      sovereign: 'FRA',
      start: '1789-01-01',
      startPrecision: 'year',
      startDerived: true,
      startBasis: `1789 convocation of the Estates General; reconstructed jurisdiction boundaries (${article})`,
      end: '1790-01-01',
      endPrecision: 'year',
      endDerived: true,
      endBasis: 'End of the reference year for the reconstruction',
    };
  });
  return { units, dropped: [] };
}
