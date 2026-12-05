import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pc from 'polygon-clipping';
import test from 'node:test';
import { featureFilter } from '@maplibre/maplibre-gl-style-spec';
import area from '@turf/area';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { archiveCoverage, measurePlateRegistration, registerPlateLine, registerPlateRing } from '../scripts/histrecon/historical-plate.mjs';
import { applySurveyOutlineReviews } from '../scripts/histsurveys/reviewed-outlines.mjs';

import { withArchivedCoverage } from '../scripts/build-hist-admin-recon.mjs';
import { applySpans, spanLines } from '../scripts/histadmin/spans.mjs';

const plate = JSON.parse(await readFile(new URL('../scripts/histrecon/plates/chn-cia-1952.json', import.meta.url), 'utf8'));
const pingyuan = plate.traces.find(({ unit }) => unit === 'CHN49:Pingyuan');

test('the published survey draws the archival Pingyuan during its reviewed window without covering its neighbours', async () => {
  const bytes = await readFile(new URL('../data/hist-admin-surveys.js', import.meta.url), 'utf8');
  const data = JSON.parse(bytes.trim().replace(/^window\.__HISTADMSURVEY=/, '').replace(/;$/, ''));
  assert.equal(applySurveyOutlineReviews(data), data);
  const rowDay = (row, i) => row[i] * 10000 + row[i + 1] * 100 + row[i + 2];
  const polygons = (row) => row[8].map(poly => poly.map(i => data.rings[i]));
  const at = (day, point) => data.feats.filter((row) => row[12] === 'CHN' && rowDay(row, 2) <= day && day < rowDay(row, 5) &&
    booleanPointInPolygon(point, { type: 'MultiPolygon', coordinates: polygons(row) })).map(row => row[0]);
  const index = data.feats.findIndex(row => row[11] === 'archival:CHN:pingyuan-1949');
  const outline = data.feats[index];
  assert.deepEqual(outline.slice(2, 8), [1949, 10, 1, 1950, 1, 1]);
  assert.equal(data.dates[index].line.method, 'archival');
  assert.ok(data.dates[index].line.references.some(({ url }) => url.includes('shandong-chorography.org')));
  const probes = [
    ['Xinxiang', [113.88, 35.303]], ['Anyang', [114.35, 36.10]],
    ['Liaocheng', [115.985, 36.456]], ['Shanxian', [116.08, 34.80]],
  ];
  for (const [name, point] of probes) assert.deepEqual(at(19491001, point), ['Pingyuan'], name);
  assert.deepEqual(at(19490930, probes[0][1]), ['Henan']);
  assert.ok(!at(19500101, probes[0][1]).includes('Pingyuan'));
  assert.deepEqual(at(19491115, [117.001, 36.671]), ['Shandong']);
  assert.deepEqual(at(19491115, [113.63, 34.75]), ['Henan']);
  for (const point of [[116.66876, 35.09462], [116.598, 34.695]]) {
    assert.ok(!at(19491115, point).includes('Pingyuan'));
  }
  const retired = data.feats.filter(row => row[10] === 'virtualshanghai' && rowDay(row, 2) === 19491001);
  assert.equal(retired.length, 5);
  for (const row of retired) assert.deepEqual(pc.intersection(polygons(row), polygons(outline)), []);
});

test('1952 CIA print registration reproduces independent graticule intersections', () => {
  const measured = measurePlateRegistration(plate);
  assert.equal(measured.count, 7);
  assert.ok(measured.rms < 4.2, JSON.stringify(measured));
  assert.ok(measured.max < 7.3, JSON.stringify(measured));
});

test('the archival Pingyuan ring closes and places documented towns on their historical sides', () => {
  const ring = registerPlateRing(plate, pingyuan.arcs);
  assert.deepEqual(ring[0], ring.at(-1));
  const boundary = { type: 'Polygon', coordinates: [ring] };
  const historicalSeats = [
    ['Xinxiang', [113.93, 35.30]],
    ['Anyang', [114.35, 36.10]],
    ['Heze', [115.48, 35.23]],
    ['Liaocheng', [115.98, 36.46]],
    ['Puyang', [115.02, 35.77]],
  ];
  for (const [name, position] of historicalSeats) {
    assert.equal(booleanPointInPolygon(position, boundary), true, name);
  }
  for (const [name, position] of [['Kaifeng', [114.30, 34.80]], ['Jinan', [117.0, 36.67]]]) {
    assert.equal(booleanPointInPolygon(position, boundary), false, name);
  }
  const km2 = area(boundary) / 1e6;
  assert.ok(km2 > 50_000 && km2 < 53_000, String(km2));
});

const plate1954 = JSON.parse(await readFile(new URL('../scripts/histrecon/plates/chn-cia-1954.json', import.meta.url), 'utf8'));

test('the December 1954 plate is independently registered in Northeast China', () => {
  const measured = measurePlateRegistration(plate1954, 'holdout_northeast');
  assert.equal(measured.count, 11);
  assert.ok(measured.rms < 3.4, JSON.stringify(measured));
  assert.ok(measured.max < 5.4, JSON.stringify(measured));
});

test('the 1954 Jilin lines connect the two printed junctions of each province boundary', () => {
  const limits = {
    'kirin-heilungkiang': [[123.1353, 46.2968], [131.3121, 43.4472]],
    'kirin-liaoning': [[123.3542, 43.3565], [125.7558, 40.8614]],
  };
  assert.deepEqual(plate1954.arcs.map(({ id }) => id).sort(), Object.keys(limits));
  for (const arc of plate1954.arcs) {
    assert.deepEqual([arc.pixels[0], arc.pixels.at(-1)], arc.junctions.map((node) => node.point));
    const line = registerPlateLine(plate1954, arc.pixels);
    const ends = [line[0], line.at(-1)].map((point) => point.map((value) => Number(value.toFixed(4))));
    assert.deepEqual(ends, limits[arc.id], arc.id);
    assert.ok(arc.interruptions.every((gap) => gap[2] <= 14), arc.id);
  }
});

test('the reviewed Guan County and Huxi fills extend Pingyuan only on land the dossier leaves free', () => {
  const span = { plateCoverage: { plate: 'chn-cia-1952', fill: 'pingyuan-corroborated' } };
  const fill = archiveCoverage(span.plateCoverage, 'CHN49:Pingyuan');
  assert.deepEqual(fill.period, ['1949-10-01', '1952-12-01']);
  const [guan, huxi] = fill.polys.map((coordinates) => ({ type: 'Polygon', coordinates }));
  const guanKm2 = area(guan) / 1e6;
  const huxiKm2 = area(huxi) / 1e6;
  assert.ok(guanKm2 > 240 && guanKm2 < 243, String(guanKm2));
  assert.ok(huxiKm2 > 1470 && huxiKm2 < 1482, String(huxiKm2));
  assert.equal(booleanPointInPolygon([116.09608, 34.76267], huxi), true);
  assert.equal(booleanPointInPolygon([116.09608, 34.54], huxi), false);
  assert.deepEqual(pc.intersection([guan.coordinates], [huxi.coordinates]), []);

  const rectangle = (w, s, e, n) => [[[[w, s], [e, s], [e, n], [w, n], [w, s]]]];
  const own = rectangle(114, 35, 114.1, 35.1);
  const neighbour = rectangle(115.25, 36.25, 115.58, 36.8);
  const candidate = { from: 19500101, to: 19521201, unit: { id: 'CHN49:Pingyuan' }, span, polys: () => own };
  const adjacent = { from: 19500101, to: 19521201, unit: { id: 'CHN49:Hebei' }, span: {}, polys: () => neighbour };
  assert.ok(pc.intersection(fill.polys, neighbour).length);
  const [result, unchanged] = withArchivedCoverage([candidate, adjacent]);
  assert.equal(unchanged, adjacent);
  const output = result.polys();
  assert.deepEqual(pc.intersection(output, neighbour), []);
  assert.deepEqual(pc.difference(own, output), []);
  assert.ok(pc.difference(output, own).length);

  const after = { ...adjacent, from: 19521201, to: 19530101 };
  const [noOverlapInTime] = withArchivedCoverage([candidate, after]);
  assert.deepEqual(pc.difference(fill.polys, noOverlapInTime.polys()), []);
});

test('the April 1952 Jilin plate closes the old province and reports its eastern registration uncertainty', () => {
  const trace = plate.traces.find(({ unit }) => unit === 'CHN49:Jilin');
  const ring = registerPlateRing(plate, trace.arcs);
  const boundary = { type: 'Polygon', coordinates: [ring] };
  for (const [name, coordinates] of [['Jilin', [126.55, 43.84]], ['Changchun', [125.32, 43.88]], ['Yanji', [129.51, 42.90]]]) {
    assert.equal(booleanPointInPolygon(coordinates, boundary), true, name);
  }
  for (const [name, coordinates] of [['Harbin', [126.62, 45.75]], ['Shenyang', [123.43, 41.80]], ['Vladivostok', [131.89, 43.12]]]) {
    assert.equal(booleanPointInPolygon(coordinates, boundary), false, name);
  }
  const east = measurePlateRegistration(plate, 'check_east');
  assert.equal(east.count, 7);
  assert.ok(east.rms > 10 && east.rms < 11, JSON.stringify(east));
});

test('a reviewed OHM span keeps the source year and matches the tile date separately', () => {
  const span = {
    id: 2885964, name: 'Heilongjiang', level: 4, edge: 'start', raw: '1954', tileRaw: '1954-01-01', tileLevel: 4, tileOpposite: '',
    at: '1954-08-01', sources: [{ cite: '1954 implementation report' }], ways: [201785668],
  };
  const ledger = { spans: [span] };
  const record = { feats: [['Heilongjiang', 4, 1954, 1, 1, 9999, 1, 1, [], {}, 2885964]],
    dates: { 2885964: { start: { raw: '1954', precision: 'year' } } } };
  assert.deepEqual(applySpans([{ file: 'fixture', data: record }], ledger), ['fixture']);
  assert.deepEqual(record.feats[0].slice(2, 5), [1954, 8, 1]);
  assert.equal(record.dates[2885964].start.raw, '1954');
  assert.equal(record.dates[2885964].start.corrected.at, '1954-08-01');
  assert.deepEqual(spanLines([4], ledger), [{ id: 2885964, edge: 'start', raw: '1954-01-01', at: '1954-08-01', ways: [201785668], level: 4, opposite: '' }]);
});

test('the shipped Heilongjiang shape and its measured tile stroke appear at the post-transfer boundary date', async () => {
  const raw = await readFile(new URL('../data/hist-admin1.js', import.meta.url), 'utf8');
  const bundle = JSON.parse(raw.slice(raw.indexOf('=') + 1).trim().replace(/;$/, ''));
  const healed = bundle.feats.find(row => row[10] === 2885964);
  assert.deepEqual(healed.slice(2, 5), [1954, 8, 20]);
  assert.equal(bundle.dates[2885964].start.raw, '1954');
  assert.equal(bundle.dates[2885964].start.corrected.at, '1954-08-20');
  const shape = { type: 'MultiPolygon', coordinates: healed[8].map((poly) => poly.map((id) => bundle.rings[id])) };
  for (const [name, point] of [['Harbin', [126.63, 45.75]], ['Qiqihar', [123.96, 47.34]]]) {
    assert.equal(booleanPointInPolygon(point, shape), true, name);
  }
  for (const [name, point] of [
    ['Baicheng', [122.84, 45.62]], ['Zhenlai', [123.20, 45.85]], ['Taonan', [122.78, 45.34]], ['Jilin', [126.55, 43.84]],
  ]) {
    assert.equal(booleanPointInPolygon(point, shape), false, name);
  }
  const corrections = bundle.lines.filter(line => line.id === 2885964);
  assert.equal(corrections.length, 1);
  const win = {};
  const scaleSource = await readFile(new URL('../js/hist-scale.js', import.meta.url), 'utf8');
  new Function('window', scaleSource)(win);
  const HS = win.IntMapHistScale;
  const properties = { type: 'administrative', admin_level: 4, osm_id: 201785668,
    start_decdate: 1954, start_date: '1954-01-01', group_id: 0 };
  const visible = (d, attrs) => featureFilter(HS.ohmFilter(3, 4, d, corrections),
    'layers[imta-vt-line].filter').filter({ zoom: 9 }, { type: 2, properties: attrs });
  const before = HS.decYear(1954, 8, 19), after = HS.decYear(1954, 8, 20);
  assert.equal(visible(before, properties), false);
  assert.equal(visible(after, properties), true);
  assert.equal(HS.inForce(properties, 3, 4, before, corrections), false);
  assert.equal(HS.inForce(properties, 3, 4, after, corrections), true);
  assert.equal(HS.hasHistoricalTileLine(properties, corrections), true);
  assert.equal(HS.hasHistoricalTileLine({ ...properties, osm_id: 1 }, corrections), false);
  assert.equal(HS.hasHistoricalTileLine({ ...properties, osm_id: 1, end_decdate: 1956 }, corrections), true);
  const other = { ...properties, admin_level: 3 };
  assert.equal(visible(before, other), true);
  assert.equal(HS.inForce(other, 3, 4, before, corrections), true);
  assert.equal(HS.hasHistoricalTileLine(other, corrections), false);
  const closed = { ...properties, end_date: '1978-01-01', end_decdate: 1978 };
  assert.equal(visible(before, closed), true);
  assert.equal(HS.inForce(closed, 3, 4, before, corrections), true);
});
