import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const MAP = 'http://atlas.fcsh.unl.pt/cartoweb35/atlas.php?lang=en';
const METHOD = 'https://revistas.uminho.pt/h2d/pt/article/view/6114';
const TILES = fileURLToPath(new URL('./nova-portugal-1849-map-tiles.zip', import.meta.url));
const CONVERTER = fileURLToPath(new URL('./nova_portugal_1849.py', import.meta.url));
const SHA256 = '343a49c0440affff4d7a3282f72dec66e5539833f1df715444c1024cbdc971e0';

export const SOURCE = {
  key: 'nova-portugal-1849',
  publisher: 'Atlas, Cartografia Histórica (NOVA FCSH / Instituto de História Contemporânea)',
  title: 'Portugal Continental, Divisão administrativa, Distritos, 1849',
  url: MAP,
  licence: 'unknown',
  licenceUrl: MAP,
  licenceStatedAt: METHOD,
  citation: 'NOVA FCSH / Instituto de História Contemporânea, Atlas, Cartografia Histórica, Portugal Continental, 1849, Distritos. IntMap traced the seams of the rendered atlas at 100 m per pixel. The atlas does not state reuse terms for this map layer.',
};

export function fetchRaw() {
  // The fixed edition is bundled with the converter.
  if (createHash('sha256').update(readFileSync(TILES)).digest('hex') !== SHA256) {
    throw new Error('The preserved 1849 NOVA atlas map tiles do not match their reviewed SHA-256');
  }
}

export async function harvest() {
  fetchRaw();
  const geometry = JSON.parse(execFileSync(process.env.PYTHON || 'python',
    ['-X', 'utf8', '-B', CONVERTER, TILES], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }));
  const units = Object.entries(geometry).map(([name, coords]) => ({
    id: name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll(' ', '-'),
    name, names: { pt: name }, sovereign: 'PRT', sovereignBounds: [-9.6, 36.9, -6.1, 42.2], coords,
    start: '1849-01-01', startRaw: '1849', startPrecision: 'year',
    end: '1851-01-01', endRaw: null, endPrecision: null, endDerived: true,
    endBasis: 'The 1850 Collecção Official de Legislação Portuguesa records no change between these administrative districts. The decree of 19 October 1850 affected two municipalities inside the same Lisbon district. The checked continuation ends with the 1850 collection.',
  }));
  return { units, dropped: [] };
}
