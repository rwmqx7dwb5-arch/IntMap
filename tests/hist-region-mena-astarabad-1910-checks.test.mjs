import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { area, booleanPointInPolygon, multiPolygon, point } from '@turf/turf';

const scope = {};
new Function('window', readFileSync(new URL('../data/hist-admin-archival-regions.js', import.meta.url), 'utf8'))(scope);
const archive = scope.__HISTADMARCHIVALREGIONS;

test('the 1910 map records the surveyed province of Astarabad at its documented tier and year', () => {
  const index = archive.feats.findIndex(row => row[11] === 'IRN:Astarabad@1910');
  assert.ok(index >= 0);
  const row = archive.feats[index];
  assert.deepEqual(row.slice(1, 8), [4, 1910, 1, 1, 1911, 1, 1]);
  assert.equal(row[9].local, 'استرآباد');
  const date = archive.dates[index];
  assert.equal(date.start.precision, 'year');
  assert.equal(date.end.precision, 'year');
  assert.equal(date.line.certainty, 'approximate');
  const source = archive.sources[row[10]];
  assert.match(source.title, /folding map/u);
  assert.ok(source.legalSources.some(url => url.endsWith('0x00003b')));
  const geometry = multiPolygon(row[8].map(polygon => polygon.map(ring => archive.rings[ring])));
  const contains = (lon, lat) => booleanPointInPolygon(point([lon, lat]), geometry);
  assert.ok(contains(54.444, 36.843), 'Astarabad');
  assert.ok(contains(53.946, 36.775), 'Bandar-e Gaz');
  assert.ok(contains(54.861, 36.908), 'Aliabad');
  assert.ok(contains(55.144, 37.016), 'Ramian');
  assert.ok(!contains(54.076, 37.073), 'Gomishan north of the historic Gurgan');
  assert.ok(!contains(54.976, 36.418), 'Shahrud');
  assert.ok(!contains(54.350, 36.169), 'Damghan');
  assert.ok(!contains(54.225, 37.471), 'the Gurgan–Atrek reach outside the province proper');
  assert.ok(Math.abs(area(geometry) / 1e6 - 8876.9) < 65);
});
