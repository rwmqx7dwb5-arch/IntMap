import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const layer = 'https://ide.ign.gob.ar/geoservicios/rest/services/ANIDA/circulacion_imperio_inca_SUDAMERICA/MapServer/2';
const download = layer + '/query?where=1%3D1&outFields=*&returnGeometry=true&outSR=4326&f=geojson';
const checksum = '87739a3c4af82a936d63d303f1a8617b3af05d507d9b88444bef143a0c9d6d55';
const cache = path.join(os.tmpdir(), 'intmap-histsurveys-cache', 'anida-inca', checksum + '.geojson');
const historicalAtlas = 'https://dia.upenn.edu/en/content/BOL0001Y';
const printedMap = 'https://static.ign.gob.ar/anida/fasciculos/fasc_ae_transporte.pdf#page=11';

export const SOURCE = {
  key: 'anida-inca',
  publisher: 'Instituto Geográfico Nacional (Argentina), Atlas Nacional Interactivo de Argentina',
  title: 'Distritos del Imperio inca — approximate conquest-era reconstruction',
  url: layer,
  download,
  licence: 'No licence stated for the ANIDA district layer',
  licenceUrl: layer,
  licenceStatedAt: layer,
  citation: `IGN Argentina, ANIDA, La circulación en el Imperio inca, layer 2 (Distritos del Imperio inca); published map and underlying references: ${printedMap}. The University of Pennsylvania Digital Indigeneity Atlas (${historicalAtlas}) confirms the four first-level districts and identifies the eastern frontier as uncertain. The geometry is approximate; the selected year is a reference year for the reconstruction. IntMap simplifies the geometry for the overview.`,
};

function read(bytes) {
  if (createHash('sha256').update(bytes).digest('hex') !== checksum) {
    throw new Error('ANIDA Inca districts: the retrieved layer differs from the reviewed snapshot');
  }
  return JSON.parse(bytes);
}

export async function fetchRaw() {
  const response = await fetch(download, { signal: AbortSignal.timeout(90_000) });
  if (!response.ok) throw new Error(`ANIDA Inca districts: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  read(bytes);
  await fs.mkdir(path.dirname(cache), { recursive: true });
  await fs.writeFile(cache, bytes);
  return cache;
}

export async function harvest() {
  const { features } = read(await fs.readFile(cache));
  if (features.length !== 4 || new Set(features.map(f => f.properties.Region)).size !== 4) {
    throw new Error('ANIDA Inca districts: expected the four suyus described by the contemporary-period atlas');
  }
  const units = features.map(({ properties, geometry }) => ({
    id: String(properties.OBJECTID),
    name: properties.Region,
    coords: geometry,
    kind: 'suyu',
    sovereign: 'INCA',
    // The atlas describes the conquest-era extent. 1532 is the display year of the
    // snapshot, rather than a claim about the creation or dissolution of any suyu.
    start: '1532-01-01',
    startPrecision: 'year',
    startDerived: true,
    startBasis: `Conquest-era reference year; district boundaries are approximate (${historicalAtlas})`,
    end: '1533-01-01',
    endPrecision: 'year',
    endDerived: true,
    endBasis: 'End of the reference year for this reconstructed snapshot',
  }));
  return { units, dropped: [] };
}
