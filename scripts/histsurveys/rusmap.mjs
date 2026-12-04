import fs from 'node:fs';

export const SOURCE = {
  key: 'rusmap',
  publisher: 'A. D. Volkov, Historical Map of Russia',
  title: 'Historical Map of Russia (Rusmap)',
  url: 'https://rusmap.org/data/',
  licence: 'ODbL 1.0',
  licenceUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
  licenceStatedAt: 'https://rusmap.org/data/',
  citation: 'Historical Map of Russia, rusmap.org. Selected administrative outlines under ODbL 1.0.',
  shareAlike: true,
  sourceCoordinates: true,
};

// A frozen extract retains the geometry that was compared with the historical
// maps. The publisher overwrites the live files when its reconstruction changes.
const extract = new URL('./rusmap-record.json', import.meta.url);
export async function fetchRaw() { return extract; }

export async function harvest() {
  const { features } = JSON.parse(fs.readFileSync(extract, 'utf8'));
  const units = features.map(({ geometry, properties, review }) => ({
    id: 'rusmap:' + properties.oid + ':' + properties.from,
    name: review.en,
    names: { en: review.en, jp: review.jp, ru: properties.name },
    coords: geometry,
    sovereign: review.sovereign,
    peerLevel: 4,
    start: review.start,
    startPrecision: review.startPrecision || 'day',
    startDerived: true,
    startBasis: review.startBasis,
    end: review.end,
    endPrecision: 'day',
    endDerived: true,
    endBasis: review.endBasis,
  }));
  return { source: SOURCE, units, dropped: [] };
}
