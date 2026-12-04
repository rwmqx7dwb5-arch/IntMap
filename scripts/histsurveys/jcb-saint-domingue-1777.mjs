import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const map = 'https://americana.jcblibrary.org/projects/the-other-revolution-haiti-1789-1804-digital-catalogue-167/annotations/';
const laws = 'https://archive.org/details/loixetconstituti05fran/page/748/mode/2up';
const treaty = 'https://pares.cultura.gob.es/ParesBusquedas20/catalogo/description/5650560/imprimir';
const scan = 'https://github.com/rwmqx7dwb5-arch/IntMap/releases/download/source-jcb-c8205-6101374f6e7e/hispaniola-saint-domingue-jcb-C-8205.jpg';
const scanHash = '6101374f6e7e768f4d0c3e487fceaa469404d71350f01b287f6d4b984e7a044f';

export const SOURCE = {
  key: 'jcb-saint-domingue-1777',
  publisher: 'John Carter Brown Library',
  title: 'Carte de St. Domingue ou sont marqués les paroisses jurisdictions',
  url: map,
  download: scan,
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
  licenceStatedAt: 'https://jcblibrary.org/permissions/',
  shareAlike: true,
  inheritedTerms: 'Haiti shoreline from geoBoundaries HTI ADM0, ODbL 1.0. Dominican shoreline from geoBoundaries DOM ADM0, CC BY 4.0. Historical outer limit follows IntMap’s existing French Saint-Domingue outline.',
  citation: 'Courtesy of the John Carter Brown Library, C-8205, ca. 1770. M. L. É. Moreau de Saint-Méry, Loix et constitutions des colonies françoises de l’Amérique sous le vent, vol. V, pp. 748–751, 20 Dec. 1776 ordinance registered in March 1777. Treaty of Aranjuez, 3 June 1777, and Calon de Felcourt’s 1776 survey.',
  additionalSource: { url: laws, label: 'Saint-Domingue ordinance and registrations' },
  basis: {
    en: 'Two internal boundaries were traced from the manuscript. Checks against places withheld from registration averaged 7.7 km and reached 19 km. The coastline follows geoBoundaries. The outer colonial boundary uses the existing historical outline, compared with Calon de Felcourt’s 1776 treaty survey.',
    jp: '手稿から内部境界2本を採りました。位置合わせに使わなかった地点での確認では誤差は平均7.7 km、最大19 kmでした。海岸線にはgeoBoundariesを使用し、植民地の外周は既存の歴史境界を1776年のカロン・ド・フェルクールの条約測量図と照合しました。',
  },
};

export async function fetchRaw() {
  const response = await fetch(scan, { signal: AbortSignal.timeout(45000) });
  if (!response.ok) throw new Error('Saint-Domingue manuscript: HTTP ' + response.status);
  const actual = createHash('sha256').update(Buffer.from(await response.arrayBuffer())).digest('hex');
  if (actual !== scanHash) throw new Error('Saint-Domingue manuscript differs from the reviewed scan');
}

export async function harvest() {
  const file = new URL('./saint-domingue-1777-shapes.json', import.meta.url);
  const { units } = JSON.parse(await readFile(file, 'utf8'));
  return {
    units: units.map(({ id, name, polygons }) => ({
      id,
      name,
      names: { fr: name },
      kind: 'Commandement of French Saint-Domingue',
      sovereign: 'HTI',
      coords: polygons,
      start: '1777-06-03',
      startPrecision: 'day',
      startDerived: true,
      startBasis: 'Date of the treaty used for this reconstruction (' + treaty + '). The internal commands predate the treaty.',
      end: '1778-01-01',
      endPrecision: 'year',
      endDerived: true,
      endBasis: 'End of the reviewed year. The three commands continued afterwards.',
    })),
    dropped: [],
  };
}
