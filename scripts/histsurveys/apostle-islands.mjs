import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const catalogue = 'https://www.arcgis.com/home/item.html?id=e1489a48819e4db0a252262ed56afbf3';
const service = 'https://services.arcgis.com/uHAHKfH1Z5ye1Oe0/ArcGIS/rest/services/Great_Lakes_High_Resolution_Shorelines_1/FeatureServer/0';
const statute = 'https://tile.loc.gov/storage-services/service/ll/llsl/llsl-c30/llsl-c30.pdf#page=25';
const digest = '923eadb5c6a4eaee925039dca779a3a3e228821e0f29687b86af32301a0af04a';
const cache = path.join(os.tmpdir(), 'intmap-histsurveys-cache', 'apostle-islands', 'great-lakes-huron-superior-nhd-shore.geojson');
const mirror = 'https://github.com/rwmqx7dwb5-arch/IntMap/releases/download/source-great-lakes-nhd-shore-923eadb5c6a4/great-lakes-huron-superior-nhd-shore.geojson';

export const SOURCE = {
  key: 'apostle-islands',
  publisher: 'Great Lakes Aquatic Habitat Framework',
  title: 'Great Lakes High Resolution Shorelines — Apostle Islands',
  url: catalogue,
  download: service + '/query?objectIds=1%2C2&outFields=GNIS_Name&returnGeometry=true&outSR=4326&geometryPrecision=7&f=geojson',
  licence: 'Terms not stated',
  licenceUrl: catalogue,
  licenceStatedAt: catalogue,
  citation: 'Great Lakes Aquatic Habitat Framework, Great Lakes High Resolution Shorelines, Lake Superior (National Hydrography Dataset at 1:24,000); Wisconsin Admission Act, 9 Stat. 233, §§1–2.',
  sourceCoordinates: true,
  basis: {
    en: 'The state boundary follows the 1848 admission act. The land outlines are the Lake Superior shoreline inventory’s island rings. The outlines use the modern shoreline and do not assert a surveyed nineteenth-century waterline.',
    jp: '州の所属は1848年の州昇格法に従います。島の輪郭にはスペリオル湖の現代の湖岸資料を使用しました。',
  },
  additionalSource: { url: statute, label: 'Wisconsin Admission Act, 9 Stat. 233' },
};

// First coordinate of each reviewed Ashland County island in the fixed input.
// Sand Island already has a state outline. Raspberry and York belong to Bayfield County.
const ringStarts = new Set([
  '-90.5307833,46.9680398', '-90.4206957,47.0760966', '-90.7341012,46.9141006',
  '-90.7584415,46.8312066', '-90.7689329,47.0035325', '-90.4611243,46.8958383',
  '-90.6390747,46.9813404', '-90.5633974,47.0407199', '-90.6869038,46.9893455',
  '-90.6927543,47.0308422', '-90.6814895,46.8818332', '-90.6040072,47.0042573',
  '-90.6394177,47.0276353', '-90.7294314,47.0807381', '-90.5853719,47.0735919',
  '-90.4437562,46.9068718',
]);

function checked(bytes) {
  if (createHash('sha256').update(bytes).digest('hex') !== digest) {
    throw new Error('Apostle Islands: the reviewed shoreline file has changed');
  }
  return bytes;
}

export async function fetchRaw() {
  try {
    checked(await fs.readFile(cache));
    return cache;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  // Keep the publisher link for attribution. Cloud runners use the same bytes from the fixed mirror.
  const result = await fetch(mirror, { signal: AbortSignal.timeout(60000) });
  if (!result.ok) throw new Error('Great Lakes shoreline source mirror: HTTP ' + result.status);
  const bytes = checked(Buffer.from(await result.arrayBuffer()));
  await fs.mkdir(path.dirname(cache), { recursive: true });
  await fs.writeFile(cache, bytes);
  return cache;
}

export async function harvest() {
  const { features } = JSON.parse(checked(await fs.readFile(cache)));
  const superior = features.find(feature => feature.properties.GNIS_Name === 'Lake Superior')?.geometry;
  if (superior?.type !== 'Polygon') throw new Error('Apostle Islands: Lake Superior has no polygon');
  const rings = superior.coordinates.slice(1).filter(ring => ringStarts.has(ring[0].join(',')));
  if (rings.length !== ringStarts.size) throw new Error('Apostle Islands: a reviewed island ring is missing');
  return { units: [{
    id: 'wisconsin-ashland-apostle-islands',
    name: 'Wisconsin',
    names: { en: 'Wisconsin', jp: 'ウィスコンシン州' },
    kind: 'State',
    sovereign: 'USA',
    coords: rings.map(ring => [[...ring].reverse()]),
    start: '1848-05-29',
    startPrecision: 'day',
    end: null,
    endPrecision: null,
  }], dropped: [] };
}
