import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import proj4 from 'proj4';

const EXTRACTS = [
  {
    file: new URL('./data/ign-etat-major-basses-pyrenees-1851.geojson.gz', import.meta.url),
    sha256: '587fecc888408b16fa62b916f6c9c5fd290f4048a70ea0b5d5b0485d16c34f80',
    record: 'OCSHIST064AP_A0000007872',
    code: '64',
    name: 'Basses-Pyrénées',
    ja: 'バス・ピレネー県',
    span: 'The 1851 field sheets date the observed département footprint.',
  },
  {
    file: new URL('./data/ign-etat-major-hautes-pyrenees-enclaves-1851.geojson.gz', import.meta.url),
    sha256: 'ff3183220683d43ddf30af9392d0254d203b8295bdab0002589427571f9e8d09',
    record: 'OCSHIST065AP_A0000007846',
    code: '65',
    name: 'Hautes-Pyrénées',
    ja: 'オート・ピレネー県',
    span: 'Two exclaves were surveyed in 1851. This extract covers those two parts of the département.',
  },
];
const DATASET = 'https://www.data.gouv.fr/datasets/bd-carto-r-etat-major';
const SPECIFICATION = 'https://geoservices.ign.fr/sites/default/files/2021-07/DC_DL_BDCARTO_EM_1-0.pdf';
const HISTORICAL_NAME = 'https://www.legifrance.gouv.fr/jo_pdf.do?id=JORFTEXT000000332059&pageCourante=10257';
const LAMB93 = '+proj=lcc +lat_0=46.5 +lon_0=3 +lat_1=44 +lat_2=49 +x_0=700000 +y_0=6600000 +ellps=GRS80 +units=m +no_defs';
const toWgs84 = proj4(LAMB93, 'EPSG:4326');

export const SOURCE = {
  key: 'ign-etat-major-fra',
  publisher: 'Institut national de l’information géographique et forestière (IGN)',
  title: 'BD CARTO État-major — Pyrénées département boundaries, 1851',
  url: DATASET,
  download: 'https://data.geopf.fr/wfs',
  licence: 'Licence Ouverte / Open Licence 2.0',
  licenceUrl: 'https://www.data.gouv.fr/pages/legal/licences/etalab-2-0',
  licenceStatedAt: DATASET,
  retrievedAt: '2026-12-04',
  citation: `IGN, BD CARTO État-major v1.0, class A.2, OCSHIST064AP_A0000007872 and the two exclave parts of OCSHIST065AP_A0000007846. The 24 original 1:40,000 sheets covering Basses-Pyrénées are dated 1851 in the Géoplateforme cartes_anciennes:image index. IntMap reprojects the publisher’s polygons from Lambert-93 and uses the historical département names. Data: ${DATASET}. Specification: ${SPECIFICATION}. Name: ${HISTORICAL_NAME}.`,
};

function originalPolygon(extract) {
  const raw = gunzipSync(readFileSync(extract.file));
  assert.equal(createHash('sha256').update(raw).digest('hex'), extract.sha256, 'IGN A.2 snapshot hash');
  const data = JSON.parse(raw);
  assert.equal(data.crs.properties.name, 'urn:ogc:def:crs:EPSG::2154');
  assert.equal(data.features.length, 1);
  const feature = data.features[0];
  assert.equal(feature.properties.cleabs, extract.record);
  assert.equal(feature.properties.code_insee, extract.code);
  assert.equal(feature.geometry.type, 'MultiPolygon');
  return feature.geometry.coordinates;
}

function reprojectRing(ring) {
  const points = ring.map(point => toWgs84.forward(point).map(n => Math.round(n * 1e7) / 1e7));
  const unique = points.filter((point, i) => i === 0 || point.some((n, axis) => n !== points[i - 1][axis]));
  assert.ok(unique.length >= 4 && unique.every(point => point.every(Number.isFinite)));
  assert.deepEqual(unique[0], unique.at(-1), 'IGN A.2 closed ring');
  return unique;
}

export function fetchRaw() {
  EXTRACTS.forEach(originalPolygon);
  return fileURLToPath(EXTRACTS[0].file);
}

export async function harvest() {
  const units = EXTRACTS.map(extract => ({
    id: 'ign-etat-major-fra:' + extract.code + ':1851',
    name: extract.name, names: { fr: extract.name, ja: extract.ja },
    start: '1851-01-01', startPrecision: 'year', startDerived: true,
    startBasis: extract.span,
    end: '1852-01-01', endPrecision: 'year', endDerived: true,
    endBasis: 'The row covers the year of the source observation. Its end does not date an administrative change.',
    sovereign: 'FRA', kind: 'département', code: extract.code,
    coords: { type: 'MultiPolygon', coordinates: originalPolygon(extract).map(poly => poly.map(reprojectRing)) },
  }));
  return { source: SOURCE, dropped: [], units };
}
