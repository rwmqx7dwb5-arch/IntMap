import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import polygonClipping from 'polygon-clipping';

const key = 'hawaiian-kingdom-tax-districts';
const law = 'https://www.usccr.gov/files/historical/2007/07-011.pdf#page=161';
const ledger = 'https://ueaeprints.uea.ac.uk/id/eprint/95760/2/FINAL_Kuaiwa_Vol.2_52824.pdf#page=24';
const moku = 'https://www.arcgis.com/home/item.html?id=cccddcec38bf4e0ea5516b17d6b104cf';
const sha256 = '489057a33d9438775890756f40e2ccc8d3ada307798538562f7d7de5e4619fec';
const geometryUrl = 'https://github.com/rwmqx7dwb5-arch/IntMap/releases/download/source-hawaii-moku-489057a33d94/hawaii-moku-source.geojson';

export const SOURCE = {
  key,
  publisher: 'Hawaiʻi State Historic Preservation Division and Hawaiʻi Statewide GIS Program',
  title: 'Hawaiian Kingdom — tax districts in 1847',
  url: moku,
  download: geometryUrl,
  licence: 'Public domain',
  licenceUrl: moku,
  licenceStatedAt: moku,
  citation: 'Hawaiʻi State Historic Preservation Division and Hawaiʻi Statewide GIS Program, Moku (Historic Land Divisions). Statute Laws of His Majesty Kamehameha III, 1845–1846, Part III, chapter II §§I–II, printed pp. 163–164. Hawaiʻi State Archives, tax ledger series 224-2-1847, John B. Kaiana.',
  basis: {
    en: 'The 1846 law describes the fiscal districts. The outlines follow the state’s reconstruction of historic moku from ahupuaʻa records, combined where the law lists several lands in one district. The 1847 tax ledger confirms the joint Hilo and Puna district. Coastlines follow the state GIS; the map is a year-resolution reconstruction.',
    jp: '徴税区の所属は1846年の王国法令に従い、州が旧来の土地単位アフプアアの記録からまとめたモクを結合しています。ヒロとプナの合同区は1847年の徴税台帳でも確認できます。海岸線には州の地理資料を使い、期間は年単位です。',
  },
  additionalSource: { url: law, label: 'Kamehameha III’s Organic Act, Part III, chapter II, §II' },
};

export const GOVERNANCE = {
  'data/hist-admin-hawaii-tax-districts.js': {
    period: { start: '1847', end: '1847' },
    extent: 'Fifteen Hawaiian Kingdom tax districts in 1847 on Hawaiʻi, Maui, Molokaʻi, Lānaʻi, Kauaʻi and Niʻihau',
    method: 'Match districts named in the law to state historic moku, combining them where the law lists several traditional lands in a district. Combine Hilo and Puna as confirmed by John B. Kaiana’s surviving 1847 tax ledger.',
    resolution: 'State source geometry in geographic coordinates, without simplification. The positional accuracy of the historic boundaries is unstated.',
    completeness: 'Hawaiʻi, Maui, Molokaʻi, Lānaʻi and Niʻihau main islands, and two districts of Kauaʻi. The reference year is 1847.',
    upstreams: [{
      publisher: 'Hawaiʻi State Historic Preservation Division and Hawaiʻi Statewide GIS Program',
      url: 'https://www.arcgis.com/home/item.html?id=cccddcec38bf4e0ea5516b17d6b104cf',
      licence: 'Public domain',
      licenceUrl: 'https://www.arcgis.com/home/item.html?id=cccddcec38bf4e0ea5516b17d6b104cf',
      attribution: false,
      creditRequired: false,
      paidBy: 'Hawaiʻi State GIS — Moku (Historic Land Divisions)',
    }],
    cadence: 'static',
    cadenceBasis: {
      kind: 'measured',
      observed: 'State historic moku export from the 2026 interface and the period law and ledger, assessed 2026-12-05',
      expires: 'when the state changes the corresponding historic Hawaiʻi island geometry or a more precise primary source is available',
      canon: 'scripts/histrecon/sasia-oceania/hawaii-tax-districts.mjs',
    },
  },
};

// Numbers follow the statute’s list for each governing island. The IDs in the
// last column are the state export’s permanent keys in the checked input.
// Niʻihau and Honuaʻula use the reviewed mainland component of multipart rows.
const districts = [
  ['hawaii', 1, 'Kona', 'コナ', 'Kona', [20]],
  ['hawaii', 2, 'Kaʻū', 'カウ', 'Kaʻū', [21]],
  ['hawaii', 3, 'Hilo and Puna', 'ヒロとプナ', 'Hilo a Puna', [16, 17], { ledger: true }],
  ['hawaii', 4, 'Hāmākua', 'ハマクア', 'Hāmākua', [18]],
  ['hawaii', 5, 'Kohala', 'コハラ', 'Kohala', [19]],
  ['maui', 1, 'Kahakuloa and Kāʻanapali', 'カハクロアとカアナパリ', 'Kahakuloa a Kāʻanapali', [23]],
  ['maui', 2, 'Lāhainā, Olowalu and Ukumehame', 'ラハイナ・オロワル・ウクメハメ', 'Lāhainā, Olowalu a ʻUkumehame', [27]],
  ['maui', 3, 'Waikapū to Waiheʻe and Hāmākuapoko to Kula', 'ワイカプーからワイヘエ、ハーマークアポコからクラ', 'Waikapū a Waiheʻe, Hāmākuapoko a Kula', [24, 26, 29]],
  ['maui', 4, 'Honuaʻula', 'ホヌアウラ', 'Honuaʻula', [22], { islandPart: 0 }],
  ['maui', 5, 'Hāmākualoa, Koʻolau, Hāna, Kīpahulu, Kaupō and Kahikinui', 'ハーマークアロア・コオラウ・ハーナ・キーパフル・カウポー・カヒキヌイ', 'Hāmākualoa, Koʻolau, Hāna, Kīpahulu, Kaupō a Kahikinui', [25, 28, 30, 31, 33, 32]],
  ['maui', 6, 'Molokaʻi', 'モロカイ', 'Molokaʻi', [7, 8]],
  ['maui', 7, 'Lānaʻi', 'ラナイ', 'Lānaʻi', [15]],
  ['kauai', 2, 'Haleleʻa', 'ハレレア', 'Haleleʻa', [3]],
  ['kauai', 3, 'Koʻolau', 'コオラウ', 'Koʻolau', [2]],
  ['kauai', 6, 'Niʻihau', 'ニイハウ', 'Niʻihau', [1], { islandPart: 0 }],
];

export async function fetchMoku() {
  const response = await fetch(geometryUrl, { signal: AbortSignal.timeout(90_000) });
  if (!response.ok) throw new Error(`Hawaiʻi moku: HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

export function districtsOfHawaii(bytes) {
  if (createHash('sha256').update(bytes).digest('hex') !== sha256) {
    throw new Error('Hawaiʻi moku: the input differs from the reviewed state export');
  }
  const { features } = JSON.parse(bytes);
  const byId = new Map(features.map(f => [f.properties.objectid, f.geometry]));
  return districts.map(([governor, number, name, jp, haw, mokuIds, options = {}]) => {
    const members = mokuIds.map(id => {
      const { type, coordinates } = byId.get(id) ?? {};
      if (!coordinates || !['MultiPolygon', 'Polygon'].includes(type)) {
        throw new Error(`Hawaiʻi moku: missing polygon for state record ${id}`);
      }
      const polygons = type === 'Polygon' ? [coordinates] : coordinates;
      if (options.islandPart === undefined) return polygons;
      if (!polygons[options.islandPart]) throw new Error(`Hawaiʻi moku: missing main island for state record ${id}`);
      return [polygons[options.islandPart]];
    });
    return {
      id: `${governor}-tax-1847-${number}`,
      name,
      names: { en: name, jp, haw },
      mokuIds,
      coords: members.length === 1 ? members[0] : polygonClipping.union(...members),
      start: '1847-01-01',
      end: '1848-01-01',
      evidence: options.ledger ? ledger : law,
    };
  });
}

export function hawaiiTaxDistrictBundle(bytes) {
  const dates = {}, feats = [], rings = [];
  const cite = 'Statute Laws of His Majesty Kamehameha III, Part III, chapter II, §II (printed page 163).';
  for (const district of districtsOfHawaii(bytes)) {
    dates[feats.length] = {
      start: { raw: '1847', precision: 'year', derived: true,
        basis: district.evidence === ledger ? `${cite} Kaiana’s 1847 tax ledger, Hawaiʻi State Archives series 224-2-1847: ${ledger}` : cite },
      end: { raw: '1847', precision: 'year', derived: true, basis: 'End of the historical reference year.' },
      line: { certainty: 'approximate', note: 'Hawaiʻi State GIS reconstruction of historic moku from ahupuaʻa records.' },
    };
    const polygons = district.coords.map(poly => poly.map(ring => rings.push(ring) - 1));
    feats.push([district.name, 6, ...district.start.split('-').map(Number), ...district.end.split('-').map(Number),
      polygons, district.names, SOURCE.key, district.id]);
  }
  return { v: 1, src: `${SOURCE.publisher} · ${SOURCE.title}`, dateSemantics: 'exclusive-end',
    levels: [6], sources: { [SOURCE.key]: SOURCE }, dates, rings, feats };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [output, input] = process.argv.slice(2);
  if (!output) throw new Error('Usage: hawaii-tax-districts.mjs <output JS> [verified state GIS export]');
  const bundle = hawaiiTaxDistrictBundle(input ? await readFile(input) : await fetchMoku());
  await writeFile(output, 'window.__HISTHAWAIITAXDISTRICTS=' + JSON.stringify(bundle) + ';\n');
}
