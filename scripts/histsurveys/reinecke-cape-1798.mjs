import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';

const catalogue = 'https://static-prod.lib.princeton.edu/visual_materials/maps/websites/africa/maps-southern/southern.html';
const chart = new URL('1804%20reinecke.jpg', catalogue).href;
const survey = 'https://archive.org/details/accountoftravels02barr/page/346/mode/2up';
const districtLaw = 'https://en.wikisource.org/wiki/Page:George_McCall_Theal%2C_History_of_South_Africa_from_1795_to_1872%2C_Volume_1_%284th_ed%2C_1915%29.djvu/63';
const ink = new URL('./cape-1798-ink.json', import.meta.url);
const correctedCoast = new URL('./cape-1798-coast.json', import.meta.url);

export const SOURCE = {
  key: 'reinecke-cape-1798',
  publisher: 'I. C. M. Reinecke; Princeton University Library, Historic Maps Collection',
  title: 'Charte der Südspitze Africa’s und der Colonie vom Vorgebirge der guten Hoffnung',
  url: catalogue,
  download: chart,
  licence: 'Public domain',
  licenceUrl: 'https://creativecommons.org/publicdomain/mark/1.0/',
  licenceStatedAt: 'https://library.princeton.edu/about/policies/copyright-and-permissions-policies',
  citation: 'I. C. M. Reinecke, Charte der Südspitze Africa’s …, Weimar, 1804. John Barrow, An Account of Travels into the Interior of Southern Africa, vol. II, 1804, pp. 319–383 (the 1797–1798 district returns). Shoreline reference: Natural Earth 1:10m.',
  additionalSource: { url: survey, label: 'Barrow’s survey and the 1798 district returns' },
  sourceCoordinates: true,
  basis: {
    en: 'Approximate district lines follow the 1797–1798 survey, with four river mouths checked separately and a modern coastline used to close the coastal faces. The graticule holdout error averaged 4.1 km and reached 10.8 km. Historical distortions can be larger. Graaff-Reinet shows the district proclaimed by the colony. In the Zuurveld, the colony’s claim overlapped Xhosa authority, including the Gqunukhwebe (Salem Party Club v Salem Community, paragraphs 22–29).',
    jp: '1797〜1798年の調査図から概略の地区境を採り、4か所の河口を個別に照合しました。沿岸の図形は現代の海岸線で閉じています。検証用の経緯線の誤差は平均4.1 km、最大10.8 kmで、原図の局所的な歪みはさらに大きい場合があります。グラーフ＝ライネットは植民地布告上の地区です。ズールフェルトでは植民地の主張が、グクヌクウェベなどのコーサ諸勢力の支配と重なっていました（Salem Party Club v Salem Community 22〜29項）。',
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

export async function harvest() {
  const [{ units: traced }, { units }] = await Promise.all([
    record(), fs.readFile(correctedCoast, 'utf8').then(JSON.parse),
  ]);
  const names = new Set(traced.map(unit => unit.name));
  if (units.length !== names.size || units.some(unit => !names.delete(unit.name))) {
    throw new Error('The Cape shoreline correction must retain the four measured districts');
  }
  return {
    units: units.map(({ name, polygons }) => ({
      id: name.toLowerCase().replaceAll(/[^a-z]+/g, '-'),
      name,
      names: name === 'Graaff-Reinet'
        ? { en: 'Graaff-Reinet (proclaimed bounds)', jp: 'グラーフ＝ライネット（布告上の範囲）' }
        : { en: name },
      kind: 'Cape Colony district, proclaimed limits',
      sovereign: 'ZAF',
      coords: polygons,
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
