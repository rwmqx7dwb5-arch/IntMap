import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { area, booleanPointInPolygon, multiPolygon, point } from '@turf/turf';

const dossier = JSON.parse(readFileSync(new URL(
  '../scripts/histrecon/archival-regions/kenya-northern-frontier-1924.json', import.meta.url
)));
const [province] = dossier.regions;
const geometry = multiPolygon(province.polygons);
const within = coordinates => booleanPointInPolygon(point(coordinates), geometry);

test('the Gazette’s Northern Frontier province follows the 1924 district map', () => {
  assert.equal(province.id, 'KEN:NorthernFrontierProvince@1924');
  for (const [place, coordinates] of [
    ['Marsabit', [37.9899, 2.3284]],
    ['Wajir', [40.061, 1.7488]],
    ['Kenyan south approach to Moyale', [39.0542, 3.4185]],
  ]) assert.ok(within(coordinates), place);
  for (const [place, coordinates] of [
    ['Turkana extra-provincial district at Lodwar', [35.5973, 3.1199]],
    ['Jubaland at Kismayo', [42.5454, -0.358]],
    ['Meru district', [37.645, -0.0463]],
    ['Coast Province at Malindi', [40.1183, -3.2175]],
    ['Ethiopian north approach to Moyale', [39.058, 3.6025]],
  ]) assert.ok(!within(coordinates), place);
  assert.ok(area(geometry) / 1e6 > 249_000 && area(geometry) / 1e6 < 253_000);
});

test('the province starts at publication and is bounded by the pre-cession evidence', () => {
  assert.equal(dossier.span.from, '1924-02-29');
  assert.equal(dossier.span.to, '1925-06-29');
  assert.match(dossier.span.endBasis, /actual handover of adjoining Jubaland/);
  assert.equal(dossier.source.dataSha256, '9e0e4ea7821466c86beb6ccdd948bb037ecb153adde660103ea50b2550b74244');
});
