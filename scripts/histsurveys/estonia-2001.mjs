import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import proj4 from 'proj4';
import { readDbf, readShp, shapefileParts, zipEntries } from '../lib/elections-geo.mjs';

const catalogue = 'https://geoportaal.maaruum.ee/est/ruumiandmed/haldus-ja-asustusjaotus/ajalooline-haldusjaotus-p827.html';
const archive = 'https://geoportaal.maaruum.ee/docs/haldus_asustus/ajaloolised/maakond_2001.zip';
const sha256 = '4105ba691dcadc9f4161e5b310f9171af3331195d77ac077efbe9fd8549e9fa0';
const cache = path.join(os.tmpdir(), 'intmap-histsurveys-cache', 'estonia-2001', sha256 + '.zip');
const snapshotAt = '2001-01-01';

export const SOURCE = {
  key: 'estonia-2001',
  publisher: 'Maa- ja Ruumiamet',
  title: 'Ajalooline haldusjaotus — Maakond 01.01.2001',
  url: catalogue,
  download: archive,
  licence: 'Maa- ja Ruumiamet historical data attribution terms',
  licenceUrl: catalogue,
  licenceStatedAt: catalogue,
  retrievedAt: '2026-12-05',
  citation: 'Haldus- ja asustusjaotus: Maa- ja Ruumiamet 01.01.2001. IntMap reprojects the supplied county polygons from EPSG:3301 to WGS84.',
  sourceCoordinates: true,
};

function checkedArchive(bytes) {
  if (createHash('sha256').update(bytes).digest('hex') !== sha256) {
    throw new Error('Estonia 2001: the county archive differs from the pinned SHA-256');
  }
  return bytes;
}

export async function fetchRaw() {
  try {
    checkedArchive(await fs.readFile(cache));
    return cache;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const response = await fetch(archive, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`Estonia 2001: HTTP ${response.status} for ${archive}`);
  const bytes = checkedArchive(Buffer.from(await response.arrayBuffer()));
  const parent = path.dirname(cache);
  await fs.mkdir(parent, { recursive: true });
  const staging = await fs.mkdtemp(path.join(parent, 'download-'));
  const stagedArchive = path.join(staging, path.basename(cache));
  try {
    await fs.writeFile(stagedArchive, bytes, { flag: 'wx' });
    await fs.rename(stagedArchive, cache);
  } finally {
    await fs.unlink(stagedArchive).catch(error => { if (error.code !== 'ENOENT') throw error; });
    await fs.rmdir(staging);
  }
  return cache;
}

export async function harvest(bytes) {
  const compressed = checkedArchive(bytes ?? await fs.readFile(cache));
  const { shp, dbf, prj, cpg } = shapefileParts(zipEntries(compressed), 'maakond_' + snapshotAt);
  const projection = prj?.toString('utf8');
  if (!projection?.endsWith('AUTHORITY["EPSG",3301]]') || cpg?.toString('utf8').trim() !== 'UTF-8' || !dbf || !shp) {
    throw new Error('Estonia 2001: expected the EPSG:3301 shapefile and UTF-8 attributes');
  }
  const toWgs84 = proj4(projection, 'EPSG:4326');
  const counties = readDbf(dbf);
  const geometries = readShp(shp);
  if (counties.length !== 15 || geometries.length !== counties.length) {
    throw new Error('Estonia 2001: expected 15 matched county geometries and attribute rows');
  }

  const dossier = new URL('../histrecon/dossiers/EST-maakonnad-1991.json', import.meta.url);
  const labels = new Map(JSON.parse(await fs.readFile(dossier, 'utf8')).units.map(({ names }) => [names.local, names]));
  const codes = new Set(), names = new Set();
  const units = counties.map(({ MKOOD: code, MNIMI: local }, index) => {
    const geometry = geometries[index];
    const label = labels.get(local);
    if (!/^\d{4}$/.test(code) || !label?.en || !label.ja || !geometry || codes.has(code) || names.has(local)) {
      throw new Error(`Estonia 2001: invalid county or duplicate identity on row ${index + 1}`);
    }
    codes.add(code);
    names.add(local);
    const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    const coordinates = polygons.map(polygon => polygon.map(ring => ring.map(point => toWgs84.forward(point))));
    return {
      id: code, code, name: label.en, names: { en: label.en, ja: label.ja, et: local, local },
      sovereign: 'EST', kind: 'maakond', snapshotAt,
      start: snapshotAt, startPrecision: 'day', startDerived: true,
      startBasis: 'Date of the published county snapshot. It does not establish the creation date of the county.',
      end: '2002-01-01', endPrecision: 'year', endDerived: true,
      endBasis: 'End of the reference year for the 2001 county snapshot. It does not establish the abolition date of the county.',
      coords: { type: 'MultiPolygon', coordinates },
    };
  });
  return { source: SOURCE, units, dropped: [] };
}
