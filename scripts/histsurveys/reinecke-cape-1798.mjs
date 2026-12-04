import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';

const catalogue = 'https://static-prod.lib.princeton.edu/visual_materials/maps/websites/africa/maps-southern/southern.html';
const chart = new URL('1804%20reinecke.jpg', catalogue).href;
const survey = 'https://archive.org/details/accountoftravels02barr/page/346/mode/2up';
const districtLaw = 'https://en.wikisource.org/wiki/Page:George_McCall_Theal%2C_History_of_South_Africa_from_1795_to_1872%2C_Volume_1_%284th_ed%2C_1915%29.djvu/63';
const ink = new URL('./cape-1798-ink.json', import.meta.url);

export const SOURCE = {
  key: 'reinecke-cape-1798',
  publisher: 'I. C. M. Reinecke; Princeton University Library, Historic Maps Collection',
  title: 'Charte der Südspitze Africa’s und der Colonie vom Vorgebirge der guten Hoffnung',
  url: catalogue,
  download: chart,
  licence: 'Public domain',
  licenceUrl: 'https://creativecommons.org/publicdomain/mark/1.0/',
  licenceStatedAt: 'https://library.princeton.edu/about/policies/copyright-and-permissions-policies',
  citation: 'I. C. M. Reinecke, Charte der Südspitze Africa’s …, Weimar, 1804. John Barrow, An Account of Travels into the Interior of Southern Africa, vol. II, 1804, pp. 319–383 (the 1798 district returns).',
  additionalSource: { url: survey, label: 'Barrow’s survey and the 1798 district returns' },
  basis: {
    en: 'The yellow administrative lines were digitized from Reinecke’s account of the 1797–1798 survey. The 1798 district returns confirm the four units. The graticule and selected coastal landmarks provide registration. Check points on the graticule averaged 4.1 km, with a maximum of 10.8 km. Local distortions can be larger.',
    jp: '1797〜1798年の調査をもとにライネッケが描いた黄色い行政境界を採りました。1798年の徴税記録で4地区を確認しています。経緯線と海岸の基準点で位置を合わせ、検証用の経緯線の誤差は平均4.1 km、最大10.8 kmでした。地点によって原図の歪みはさらに大きくなります。',
  },
};

async function record() {
  return JSON.parse(await fs.readFile(ink, 'utf8'));
}

export async function fetchRaw() {
  const response = await fetch(SOURCE.download, { signal: AbortSignal.timeout(45_000) });
  if (!response.ok) throw new Error('Reinecke Cape scan: HTTP ' + response.status);
  const digest = createHash('sha256').update(Buffer.from(await response.arrayBuffer())).digest('hex');
  if (digest !== (await record()).chart.sha256) throw new Error('Reinecke Cape scan differs from the reviewed source');
}

function locate([x, y], { controlPoints, weights }) {
  const px = x / 1000;
  const py = y / 1000;
  const terms = controlPoints.map(([ax, ay]) => {
    const r2 = (px - ax / 1000) ** 2 + (py - ay / 1000) ** 2;
    return r2 > 0 ? r2 * Math.log(r2) / 2 : 0;
  });
  terms.push(1, px, py);
  return terms.reduce(([lon, lat], value, i) => [lon + value * weights[i][0], lat + value * weights[i][1]], [0, 0]);
}

export async function harvest() {
  const { georeference, units } = await record();
  if (georeference.weights.length !== georeference.controlPoints.length + 3) {
    throw new Error('The Cape georeference weights do not match the recorded control points');
  }
  return {
    units: units.map(({ name, ring }) => ({
      id: name.toLowerCase().replaceAll(/[^a-z]+/g, '-'),
      name,
      names: { en: name },
      kind: 'District of the Cape Colony',
      sovereign: 'ZAF',
      coords: [[ring.map(point => locate(point, georeference))]],
      start: '1798-07-14',
      startPrecision: 'day',
      startBasis: 'Macartney frontier proclamation dated 14 July 1798 (' + districtLaw + ').',
      end: '1799-01-01',
      endPrecision: 'year',
      endDerived: true,
      endBasis: 'End of the reviewed year. The survey does not date a later change.',
    })),
    dropped: [],
  };
}
