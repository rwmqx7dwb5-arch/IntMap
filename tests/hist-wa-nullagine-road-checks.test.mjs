import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import polygonClipping from 'polygon-clipping';
import { HIST_ADMIN_GAP_RECORDS, IntMapBorderCoast } from '../js/border-coast.js';
import { IntMapRefData } from '../js/reference-data.js';
import { GOVERNANCE } from '../scripts/histrecon/districts/governance.mjs';
import { pointInRing } from '../scripts/histborders/geom.mjs';

const read = file => readFileSync(new URL('../' + file, import.meta.url));
const facts = JSON.parse(read('scripts/histrecon/districts/western-australia-nullagine.json'));
const source = facts.geometry['wa-nullagine-1898'];
const outline = read(source.path);
const [ring] = JSON.parse(outline).features[0].geometry.coordinates;
const bambooSource = facts.geometry['wa-bamboo-1896'];
const bambooOutline = read(bambooSource.path);
const [bambooRing] = JSON.parse(bambooOutline).features[0].geometry.coordinates;
const nullagineId = 'AUS:WA:nullagine:road-district';
const bambooId = 'AUS:WA:bamboo:road-district';
const readBundle = file => {
  const text = read(file).toString('utf8');
  return JSON.parse(text.slice(text.indexOf('=') + 1).replace(/;\s*$/u, ''));
};
const dateStamp = ([year, month, day]) => year * 10000 + month * 100 + day;
const covers = (bundle, date) => bundle.feats.filter(row =>
  dateStamp(row.slice(2, 5)) <= date && date < dateStamp(row.slice(5, 8)));

test('the fixed Nullagine source shows its statutory limits and discloses uncertainty in both languages', () => {
  assert.equal(createHash('sha256').update(outline).digest('hex'), source.sha256);
  const tiles = read('scripts/histrecon/districts/sources/wa-nullagine-1898-tiles.json');
  assert.equal(createHash('sha256').update(tiles).digest('hex'), source.inputSha256);
  assert.deepEqual(ring[0], ring.at(-1));
  assert.equal(Math.max(...ring.map(([longitude]) => longitude)), 129);
  assert.equal(Math.min(...ring.map(([, latitude]) => latitude)), -23.4524192);
  assert.ok(pointInRing([120.10, -21.89], ring), 'Nullagine town is within the outline');
  for (const point of [[119.74, -21.17], [129.12, -22.25], [123.10, -23.55]]) {
    assert.ok(!pointInRing(point, ring), `outside control ${point.join(', ')}`);
  }
  for (const row of facts.districts.filter(row => row.id === nullagineId)) {
    assert.match(row.note, /16\.11 km/);
    assert.match(row.noteJp, /16\.11 km/);
    assert.ok(row.evidence.some(evidence => evidence.url.includes('gg1904_016a.pdf')));
  }
});

test('the two source outlines share the gazetted parallel and Bamboo marks only the statutory lines', () => {
  assert.equal(createHash('sha256').update(bambooOutline).digest('hex'), bambooSource.sha256);
  assert.equal(bambooSource.attribution.licence, 'CC BY 4.0');
  assert.deepEqual(bambooRing[0], bambooRing.at(-1));
  const mountEdgar = [120.16698606, -21.24213416];
  const eastEnd = [129, mountEdgar[1]];
  const b24Longitude = 119.91623885;
  const edgeIndex = ring.findIndex(([x, y]) => x === mountEdgar[0] && y === mountEdgar[1]);
  assert.ok(edgeIndex > 0);
  assert.deepEqual(ring[edgeIndex + 1], eastEnd);
  assert.deepEqual(bambooRing.slice(1, 4), [eastEnd, mountEdgar, [b24Longitude, mountEdgar[1]]]);
  assert.ok(b24Longitude < mountEdgar[0]);
  assert.deepEqual(polygonClipping.intersection([ring], [bambooRing]), [], 'no district area is double claimed');
  const marbleBar = [119.966, -21.176];
  const nullagineTown = [120.109, -21.889];
  assert.ok(pointInRing(marbleBar, bambooRing) && !pointInRing(marbleBar, ring));
  assert.ok(pointInRing(nullagineTown, ring) && !pointInRing(nullagineTown, bambooRing));
  const statutory = ([a, b]) => (a[0] === b[0] && [129, b24Longitude].includes(a[0])) ||
    (a[1] === b[1] && [-19.5, mountEdgar[1]].includes(a[1]));
  const expectedEdges = bambooRing.slice(0, -1).flatMap((a, i) => statutory([a, bambooRing[i + 1]]) ? [i] : []);
  for (const row of facts.districts.filter(row => row.id === bambooId)) {
    const [{ part, ring: number, runs }] = row.landEdges;
    assert.deepEqual([part, number], [0, 0]);
    const drawnEdges = runs.flatMap(([start, end]) => Array.from({ length: end - start }, (_, i) => start + i));
    assert.deepEqual(drawnEdges, expectedEdges);
    assert.ok(drawnEdges.length < bambooRing.length - 1, 'the proxy shoreline is excluded from road-border strokes');
  }
});

test('the normal district stroke draws the Edgar-to-129 boundary once', () => {
  const outlines = new Map([[nullagineId, ring], [bambooId, bambooRing]]);
  const features = facts.districts.filter(district => district.level === 4).map(district => ({
    type: 'Feature',
    geometry: {
      type: 'MultiLineString',
      coordinates: IntMapBorderCoast.ringLines(outlines.get(district.id), district.landEdges[0].runs),
    },
    properties: { district: district.id },
  }));
  const edgar = [120.16698606, -21.24213416], eastEnd = [129, edgar[1]];
  const isPoint = (a, b) => a[0] === b[0] && a[1] === b[1];
  const sharedCount = (features) => features.flatMap(({ geometry }) =>
    geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates
  ).reduce((count, line) => count + line.filter((a, index) => {
    const b = line[index + 1];
    return b && ((isPoint(a, edgar) && isPoint(b, eastEnd)) || (isPoint(a, eastEnd) && isPoint(b, edgar)));
  }).length, 0);
  assert.equal(sharedCount(features), 2, 'both marked rings supply the same endpoints');
  const drawn = IntMapBorderCoast.strokedOnce({ type: 'FeatureCollection', features });
  assert.equal(sharedCount(drawn.features), 1);
});

test('the source periods preserve both districts across federation and terminate at the new boundaries', () => {
  assert.deepEqual(facts.districts.map(({ id, level, from, to }) => [id, level, from, to]), [
    [nullagineId, 4, '1898-07-08', '1901-01-01'],
    [nullagineId, 6, '1901-01-01', '1904-03-18'],
    [bambooId, 4, '1896-09-04', '1901-01-01'],
    [bambooId, 6, '1901-01-01', '1904-03-18'],
  ]);
});

test('both road districts are shipped once at the applicable tier with their reviewed outlines', () => {
  const files = [1, 2].map(tier => 'data/hist-admin-recon-western-australia-nullagine-a' + tier + '.js');
  const registered = files.map(file => HIST_ADMIN_GAP_RECORDS.find(record => record.file === file));
  assert.deepEqual(registered.map(record => record.tier), [1, 2]);
  const bundles = files.map(readBundle);
  for (const [date, colony, state] of [
    [18960903, [], []], [18960904, [bambooId], []], [18980707, [bambooId], []],
    [18980708, [bambooId, nullagineId], []], [19001231, [bambooId, nullagineId], []],
    [19010101, [], [bambooId, nullagineId]], [19040317, [], [bambooId, nullagineId]], [19040318, [], []],
  ]) assert.deepEqual(bundles.map(bundle => covers(bundle, date).map(row => row[11]).sort()), [colony, state], String(date));

  for (const [index, bundle] of bundles.entries()) {
    for (const [id, expected, geometry] of [[nullagineId, ring, source], [bambooId, bambooRing, bambooSource]]) {
      const position = bundle.feats.findIndex(row => row[11] === id);
      assert.ok(position >= 0);
      const row = bundle.feats[position];
      assert.deepEqual(row[8].map(polygon => polygon.map(part => bundle.rings[part])), [[expected]]);
      const district = facts.districts.find(district => district.id === id && district.level === row[1]);
      assert.deepEqual(bundle.landEdgeMarks[row[8][0][0]], district.landEdges[0].runs);
      assert.equal(bundle.sources[row[10]].licence, geometry.attribution.licence);
      assert.deepEqual([bundle.dates[position].note, bundle.dates[position].noteJp], [district.note, district.noteJp]);
    }
    assert.deepEqual(bundle.gov, GOVERNANCE[files[index]]);
    const credit = IntMapRefData.dataSources.find(entry => entry.n === bundle.gov.paidBy);
    assert.ok(credit?.credit && credit.cite);
    assert.equal(credit.lic, bundle.gov.licence);
  }
});
