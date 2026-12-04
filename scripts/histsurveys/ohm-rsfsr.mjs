import fs from 'node:fs';

export const SOURCE = {
  key: 'ohm-rsfsr',
  publisher: 'OpenHistoricalMap contributors',
  title: 'Reviewed RSFSR oblast and krai relations',
  url: 'https://www.openhistoricalmap.org/',
  licence: 'CC0 1.0',
  licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
  licenceStatedAt: 'https://www.openhistoricalmap.org/copyright',
  citation: 'OpenHistoricalMap contributors (CC0 1.0).',
  geometryTolerance: 0.004,
};

const extract = new URL('./ohm-rsfsr-record.json', import.meta.url);
export async function fetchRaw() { return extract; }

export async function harvest() {
  const { rows } = JSON.parse(fs.readFileSync(extract, 'utf8'));
  const units = rows.map(row => ({
    id: 'relation/' + row.id, name: row.names.en, names: row.names,
    coords: row.geometry, sovereign: 'SUN', peerLevel: 4,
    start: row.start, end: row.end, startPrecision: 'day', endPrecision: 'day',
  }));
  return { source: SOURCE, units, dropped: [] };
}
