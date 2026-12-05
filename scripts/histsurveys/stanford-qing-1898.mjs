import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const item = 'https://www.loc.gov/item/2006458459/';
const independentCopy = 'https://texashistory.unt.edu/ark:/67531/metapth298407/';
const qingGazetteer = 'https://ctext.org/wiki.pl?chapter=457832&if=gb';
const ink = new URL('./stanford-qing-1898-ink.json', import.meta.url);
const mirroredScan = 'https://github.com/rwmqx7dwb5-arch/IntMap/releases/download/source-stanford-1898-2abedd81a08a/qing-stanford-1898-loc-3840.jpg';

export const SOURCE = {
  key: 'stanford-qing-1898',
  publisher: 'Edward Stanford Ltd.',
  title: 'Map of China prepared for the China Inland Mission (1898)',
  url: item,
  download: 'https://tile.loc.gov/image-services/iiif/service:gmd:gmd7:g7820:g7820:ct005548/full/3840,/0/default.jpg',
  licence: 'Public domain',
  licenceUrl: 'https://creativecommons.org/publicdomain/mark/1.0/',
  licenceStatedAt: item,
  additionalSource: { label: '1898 map at the University of Texas at Arlington', url: independentCopy },
  citation: 'Edward Stanford, London, 1898, approximately 1:3,168,000. IntMap follows the printed province outline and georeferences it against the map’s own Greenwich graticule. Jiangxi is identified as Kiangsi on the map and 江西 in the Qing imperial gazetteer. The outline is approximate and represents the date of the map.',
  basis: {
    en: 'An independent 1896 map gives an overlapping but locally different outline. The 1898 line is a provincial-scale reconstruction; the original map scale and discrepancies limit local boundary accuracy.',
    jp: '1896年の別系統の原図と省の範囲はおおむね一致しますが、局所的に線の位置が異なります。1898年の境界は省の範囲を示す復元で、原図の縮尺と資料間の差が局所の精度を制約します。',
  },
};

async function measurements() {
  return JSON.parse(await readFile(ink, 'utf8'));
}

export async function fetchRaw() {
  const expected = (await measurements()).scan.sha256;
  const errors = [];
  for (const url of [SOURCE.download, mirroredScan]) {
    try {
      const resp = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const digest = createHash('sha256').update(Buffer.from(await resp.arrayBuffer())).digest('hex');
      if (digest !== expected) throw new Error('The scan differs from the digitized copy');
      return;
    } catch (error) { errors.push(error); }
  }
  throw new AggregateError(errors, 'Cannot read the verified Stanford 1898 scan');
}

function locate([x, y], { conicParameters, latitudePolynomial }) {
  const [originX, originY, centralLongitude, cone] = conicParameters;
  const [quadratic, linear, constant] = latitudePolynomial;
  const dx = x - originX, dy = y - originY, radius = Math.hypot(dx, dy);
  const lon = centralLongitude + Math.atan2(dx, dy) * 180 / Math.PI / cone;
  const lat = (quadratic * radius + linear) * radius + constant;
  return [lon, lat];
}

export function outline(unit, graticule) {
  const sections = Object.values(unit.sectionsInScanPixels);
  for (const [i, section] of sections.entries()) {
    const next = sections[(i + 1) % sections.length];
    if (section.length < 2 || section.at(-1).some((value, axis) => value !== next[0][axis])) {
      throw new Error(`Unjoined provincial outline: ${unit.id}`);
    }
  }
  const ring = sections.flatMap(section => section.slice(0, -1)).map(point => locate(point, graticule));
  return [...ring, ring[0]];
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
      start: '1898-01-01',
      startPrecision: 'year',
      startDerived: true,
      startBasis: `Year printed on the map. The province is also named in the imperial gazetteer (${qingGazetteer}).`,
      end: '1899-01-01',
      endPrecision: 'year',
      endDerived: true,
      endBasis: 'End of the displayed map year. The date is not the dissolution of the province.',
    })),
    dropped: [],
  };
}
