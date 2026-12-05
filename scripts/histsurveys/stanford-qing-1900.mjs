import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { outline } from './stanford-qing-1898.mjs';

const item = 'https://www.loc.gov/item/2006459040/';
const fourSheets = 'https://www.loc.gov/item/2007633876/';
const ledger = 'https://ctext.org/wiki.pl?chapter=697718&if=en';
const secondaryScan = {
  url: 'https://tile.loc.gov/image-services/iiif/service:gmd:gmd7:g7821:g7821e:ct005537/full/3840,/0/default.jpg',
  sha256: '04aa76349d2c0231b9cfd2bf53a569fc5bc6a7f38d367caa7e98d37754e56915',
};
const ink = new URL('./stanford-qing-1900-ink.json', import.meta.url);

export const SOURCE = {
  key: 'stanford-qing-1900',
  publisher: 'Edward Stanford Ltd.',
  title: 'Map of China prepared for the China Inland Mission (1900)',
  url: item,
  download: 'https://tile.loc.gov/image-services/iiif/service:gmd:gmd7:g7820:g7820:ct005536/full/3840,/0/default.jpg',
  licence: 'Public domain',
  licenceUrl: 'https://creativecommons.org/publicdomain/mark/1.0/',
  licenceStatedAt: item,
  citation: 'Edward Stanford, London, printed 1900. Library of Congress, Geography and Map Division, 2006459040. The four-sheet 1900 map (2007633876) was used to check folds and labels.',
  additionalSource: { url: fourSheets, label: '1900 four-sheet map at the Library of Congress' },
  basis: {
    en: 'Approximate province outlines follow the printed 1900 boundary. Registration against the scan’s graticule has holdout errors of 0.057° longitude and 0.043° latitude (RMS). Fold displacement and disagreements between editions can be larger. The two provinces share their measured common edge.',
    jp: '1900年刊の原図の省境を採りました。原図経緯線の交差検証による位置合わせ誤差は経度0.057°・緯度0.043°（二乗平均平方根）です。折り目や版の違いによる変位はさらに大きい場合があります。湖南と江西は計測した共通の境界線を共有します。',
  },
};

async function measurements() {
  return JSON.parse(await readFile(ink, 'utf8'));
}

export async function fetchRaw() {
  const record = await measurements();
  const images = [{ url: SOURCE.download, sha256: record.scan.sha256 }, secondaryScan];
  await Promise.all(images.map(async ({ url, sha256 }) => {
    const response = await fetch(url, { signal: AbortSignal.timeout(60000) });
    if (!response.ok) throw new Error('Stanford 1900 scan: HTTP ' + response.status);
    const actual = createHash('sha256').update(Buffer.from(await response.arrayBuffer())).digest('hex');
    if (actual !== sha256) throw new Error('The Stanford 1900 scan differs from the reviewed copy: ' + url);
  }));
}

export async function harvest() {
  const record = await measurements();
  return {
    units: record.units.map(unit => ({
      id: unit.id,
      name: unit.name,
      names: unit.names,
      kind: 'Qing province',
      sovereign: 'QNG',
      coords: [[outline(unit, record.graticule)]],
      start: '1900-01-01',
      startPrecision: 'year',
      startDerived: true,
      startBasis: 'Year printed on the surveyed map. The imperial gazetteer records the provinces (' + ledger + ').',
      end: '1901-01-01',
      endPrecision: 'year',
      endDerived: true,
      endBasis: 'End of the map’s reference year. This does not date the end of either province.',
    })),
    dropped: [],
  };
}
