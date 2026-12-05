import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { area, booleanPointInPolygon, multiPolygon, point } from '@turf/turf';

function readBundle(file, name) {
  const scope = {};
  new Function('window', readFileSync(new URL('../data/' + file + '.js', import.meta.url), 'utf8'))(scope);
  return scope[name];
}

test('the 1948 official map supplies two island districts within their respective provinces', () => {
  const districts = readBundle('hist-admin-districts', '__HISTADMDISTRICTS');
  const regions = readBundle('hist-admin-archival-regions', '__HISTADMARCHIVALREGIONS');
  const checks = [
    ['Nossi-Bé', 'Majunga Province', [48.265, -13.402], 288.708],
    ['Sainte-Marie', 'Tamatave Province', [49.854, -16.976], 211.013],
  ];
  for (const [name, parent, seat, km2] of checks) {
    const index = districts.feats.findIndex(row => row[11] === 'MDG:District' + name + '@1948-10-01');
    assert.ok(index >= 0);
    const row = districts.feats[index];
    assert.deepEqual(row.slice(1, 8), [6, 1948, 10, 1, 1952, 1, 1]);
    assert.equal(row[9].local, name);
    assert.equal(districts.dates[index].parentRegion, parent);
    const polygons = row[8].map(polygon => polygon.map(ring => districts.rings[ring]));
    const geometry = multiPolygon(polygons);
    assert.ok(booleanPointInPolygon(point(seat), geometry), name + ' contains its seat');
    assert.ok(Math.abs(area(geometry) / 1e6 - km2) / km2 < 0.005, name + ' retains its measured area');
    const province = regions.feats.find(region => region[10] === 'MDG-1948' && region[0] === parent);
    assert.ok(province, parent);
    const provinceRings = province[8].flat().map(ring =>
      regions.rings[ring].map(pair => pair.map(value => +value.toFixed(6))));
    for (const ring of polygons.flat()) assert.ok(provinceRings.some(candidate =>
      candidate.length === ring.length && candidate.every((pair, i) => pair.every((value, j) => value === ring[i][j]))));
  }
});

test('the 1957 gazette moves Nossi-Bé to Diégo-Suarez while Sainte-Marie remains with Tamatave', () => {
  const read = path => JSON.parse(readFileSync(new URL('../scripts/histrecon/' + path, import.meta.url)));
  const previous = read('districts/madagascar-1948-islands.json');
  const next = read('districts/madagascar-1957-islands.json');
  const regions = read('archival-regions/madagascar-1957.json');
  assert.deepEqual(next.span, regions.span);
  assert.deepEqual([next.span.from, next.span.to], ['1957-01-19', '1960-06-26']);
  assert.equal(next.source.dataSha256, regions.source.legalSourceSha256);
  const seats = [[48.265, -13.402], [49.854, -16.976]];
  assert.deepEqual(next.districts.map(district => district.region), ['Diégo-Suarez Province', 'Tamatave Province']);
  for (const [index, district] of next.districts.entries()) {
    assert.equal(regions.regions[index].names.en, district.region);
    assert.deepEqual(district.polygons, previous.districts[index].polygons);
    assert.deepEqual(district.polygons, regions.regions[index].polygons.slice(0, district.polygons.length));
    assert.ok(booleanPointInPolygon(point(seats[index]), multiPolygon(district.polygons)));
  }
});
