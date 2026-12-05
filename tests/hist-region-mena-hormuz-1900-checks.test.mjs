import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { area, booleanPointInPolygon, multiPolygon, point } from '@turf/turf';

const scope = {};
new Function('window', readFileSync(new URL('../data/hist-admin-archival-regions.js', import.meta.url), 'utf8'))(scope);
const archive = scope.__HISTADMARCHIVALREGIONS;

test('Hormuz is a detached first-level Gulf Ports component during the documented years', () => {
  const index = archive.feats.findIndex(row => row[11] === 'IRN:Gulf-Ports-Hormuz@1900');
  assert.ok(index >= 0);
  const row = archive.feats[index];
  assert.deepEqual(row.slice(1, 8), [4, 1900, 1, 1, 1909, 1, 1]);
  assert.deepEqual(row[9], { en: 'Gulf Ports — Hormuz Island', ja: 'ペルシャ湾岸管区（ホルムズ島）', local: 'هرمز' });
  const dates = archive.dates[index];
  assert.equal(dates.start.precision, 'year');
  assert.equal(dates.end.precision, 'year');
  assert.equal(dates.line.certainty, 'approximate');
  const source = archive.sources[row[10]];
  assert.equal(source.dataSha256, 'caf982493784532ef564255c8855584e38acbfbfc5eb9a1eccc069a5f417fa46');
  assert.ok(source.legalSources.some(url => url.endsWith('0x000045')));
  const outline = multiPolygon(row[8].map(polygon => polygon.map(ring => archive.rings[ring])));
  const inside = (longitude, latitude) => booleanPointInPolygon(point([longitude, latitude]), outline);
  assert.ok(inside(56.4586, 27.062), 'Hormuz Island interior');
  assert.ok(inside(56.453144, 27.092253), 'historic Hormuz town');
  assert.ok(!inside(56.36, 26.894), 'Larak is a separate island');
  assert.ok(!inside(56.277, 26.96), 'Qeshm is a separate island');
  assert.ok(!inside(56.284, 27.18), 'Bandar Abbas is on the mainland');
  assert.ok(!inside(56.46, 26.99), 'the open water is outside the physical shore');
  assert.ok(Math.abs(area(outline) / 1e6 - 43.254) < 0.3);
});
