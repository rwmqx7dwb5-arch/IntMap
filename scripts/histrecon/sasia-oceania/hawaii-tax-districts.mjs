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
  title: 'Hawaiian Kingdom — tax districts of Hawaiʻi island in 1847',
  url: moku,
  download: geometryUrl,
  licence: 'Public domain',
  licenceUrl: moku,
  licenceStatedAt: moku,
  citation: 'Hawaiʻi State Historic Preservation Division and Hawaiʻi Statewide GIS Program, Moku (Historic Land Divisions). Statute Laws of His Majesty Kamehameha III, 1845–1846, Part III, chapter II §§I–II, printed pp. 163–164. Hawaiʻi State Archives, tax ledger series 224-2-1847, John B. Kaiana.',
  basis: {
    en: 'The law appointed tax officers for five districts of Hawaiʻi island. The 1847 tax ledger confirms District 3, Hilo and Puna. The outlines follow the state’s reconstruction of historic moku from ahupuaʻa records. Hilo and Puna share one fiscal district. Coastlines follow the state GIS; the map is a year-resolution reconstruction.',
    jp: 'ハワイ島の5徴税区は王国法令に基づき、第3区「ヒロとプナ」は1847年の徴税台帳でも確認できます。境界は州が旧来の土地単位アフプアアの記録からまとめたモクを使い、ヒロとプナを一つの徴税区に結合しています。海岸線は州の地理資料です。',
  },
  additionalSource: { url: law, label: 'Kamehameha III’s Organic Act, Part III, chapter II, §II' },
};

export const GOVERNANCE = {
  'data/hist-admin-hawaii-tax-districts.js': {
    period: { start: '1847', end: '1847' },
    extent: 'The five Hawaiian Kingdom tax districts of Hawaiʻi island in 1847',
    method: 'Match the districts named in the Organic Act to the state historic moku. Combine Hilo and Puna as confirmed by John B. Kaiana’s surviving 1847 tax ledger.',
    resolution: 'State source geometry in geographic coordinates, without simplification. The positional accuracy of the historic boundaries is unstated.',
    completeness: 'The five fiscal districts of Hawaiʻi island in the reference year. Other islands and dates are outside this reconstruction.',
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

const districts = [
  ['Kona', 'コナ', ['Kona']],
  ['Kaʻū', 'カウ', ['Kaʻū']],
  ['Hilo and Puna', 'ヒロとプナ', ['Hilo', 'Puna']],
  ['Hāmākua', 'ハマクア', ['Hāmākua']],
  ['Kohala', 'コハラ', ['Kohala']],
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
  const island = features.filter(f => f.properties.mokupuni === "Hawai'i");
  const byName = new Map(island.map(f => [f.properties.moku, f]));
  if (island.length !== districts.flatMap(d => d[2]).length || byName.size !== island.length) {
    throw new Error('Hawaiʻi moku: the reviewed land divisions are incomplete');
  }
  return districts.map(([name, jp, names], index) => {
    const members = names.map(n => {
      const member = byName.get(n);
      const { type, coordinates } = member?.geometry ?? {};
      if (!coordinates || !['MultiPolygon', 'Polygon'].includes(type)) {
        throw new Error(`Hawaiʻi moku: missing polygon for ${n}`);
      }
      return { id: member.properties.objectid, polygons: type === 'Polygon' ? [coordinates] : coordinates };
    });
    const number = index + 1;
    return {
      id: `hawaii-tax-1847-${number}`,
      number,
      name,
      names: { en: name, jp, haw: names.join(' a ') },
      mokuIds: members.map(m => m.id),
      coords: members.length === 1 ? members[0].polygons : polygonClipping.union(...members.map(m => m.polygons)),
      start: '1847-01-01',
      end: '1848-01-01',
      evidence: number === 3 ? ledger : law,
    };
  });
}

export function hawaiiTaxDistrictBundle(bytes) {
  const dates = {}, feats = [], rings = [];
  const cite = 'Statute Laws of His Majesty Kamehameha III, Part III, chapter II, §II (printed page 163).';
  for (const district of districtsOfHawaii(bytes)) {
    dates[feats.length] = {
      start: { raw: '1847', precision: 'year', derived: true,
        basis: district.number === 3 ? `${cite} Kaiana’s 1847 tax ledger, Hawaiʻi State Archives series 224-2-1847: ${ledger}` : cite },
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
