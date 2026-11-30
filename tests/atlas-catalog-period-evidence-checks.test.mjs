import assert from 'node:assert/strict';
import test from 'node:test';
import { defaultProbe, normalizeGeo, preflight } from '../js/atlas-geoplan.js';
import { periodEvidence, temporalRelation, timeSpan } from '../js/gis-catalog-search.js';
import { makeGisDatasets } from '../js/gis-datasets.js';
import { makeGisRemote } from '../js/gis-remote.js';

const utc = span => {
  const iso = value => value == null ? null : new Date(value).toISOString();
  const { from, to } = timeSpan(span);
  return [iso(from), iso(to)];
};

test('calendar windows preserve the stated date precision in early CE and BCE', () => {
  const dates = [
    ['0000-02-29', '0000-02-29', '0000-03-01'],
    ['0028-02', '0028-02-01', '0028-03-01'],
    ['0050', '0050-01-01', '0051-01-01'],
    ['0099', '0099-01-01', '0100-01-01'],
    ['0100', '0100-01-01', '0101-01-01'],
    ['-0044-03-15', '-000044-03-15', '-000044-03-16'],
    ['-000001', '-000001-01-01', '0000-01-01'],
    ['+010000-12', '+010000-12-01', '+010001-01-01'],
  ];
  for (const [input, from, to] of dates) assert.deepEqual(utc(input), [from, to].map(day => day + 'T00:00:00.000Z'), input);
  assert.deepEqual(utc('0048-02-29T00:06:01.123+09:00'), Array(2).fill('0048-02-28T15:06:01.123Z'));
  assert.deepEqual(utc('0032/..'), ['0032-01-01T00:00:00.000Z', null]);
  assert.deepEqual(utc('/0032-02'), [null, '0032-03-01T00:00:00.000Z']);
});

test('invalid calendar days and malformed extents never become open bounds or a different date', () => {
  for (const input of ['0099-02-29', '1900-02-29', '2023-02-29', '2025-13-01', '0032-04-31T22:00:00-02:00',
    '2012-00', '2012-11-00', '2021/2020', '2021//2023', '.. / ..', '10/01/2023', '-000000', '2023-05-26T25:00Z']) {
    assert.deepEqual(timeSpan(input), { bad: true }, input);
  }
  assert.equal(temporalRelation([['2019-01-01', '2019-03-01']], '1998/2022'), 'overlaps');
  assert.equal(temporalRelation([['0098-12-31', '0100-01-02']], '0099'), 'overlaps');
  assert.equal(temporalRelation([['0098-12-31', '0098-12-31']], '0099'), 'outside');
  assert.equal(temporalRelation([['0048-02-30', null], ['0290-12-03', '0280'], [null, null]], '0050'), 'unstated');
  assert.equal(periodEvidence([['1902-01-01', '1902-06-30'], ['1902-07-01', '1902-12-31']], '1902').extent, 'covers');
  assert.equal(periodEvidence([['1902-01-01', '1902-06-30'], ['1902-07-02', '1902-12-31']], '1902').extent, 'overlaps');
  assert.equal(periodEvidence([[null, '1902-06-30'], ['1902-07-01', '1902-12-31']], '../1902').extent, 'covers');
});

const bounds = [-55, -20, -54, -19];
const plan = (time, source, timeEvidence) => normalizeGeo({
  region: { bounds }, time, needs: [{ source, timeEvidence, completeness: 'sample' }],
}).spec;
const catalogue = { kind: 'stac', ref: 'ice core' };
const fixture = (interval, dates, { complete = true } = {}) => {
  const queries = [];
  const remote = makeGisRemote({ fetch: async (url, init) => {
    const send = body => ({ ok: true, status: 200, text: async () => JSON.stringify(body) });
    if (String(url).startsWith('https://catalogue.example/collections')) return send({
      collections: [{ type: 'Collection', id: 'ice-core', title: 'Ice core samples',
        extent: { spatial: { bbox: [bounds] }, temporal: { interval } } }], links: [],
    });
    if (String(url) === 'https://catalogue.example/search') {
      queries.push(JSON.parse(init.body));
      return send({ type: 'FeatureCollection', features: dates.map((datetime, id) => ({
        id, type: 'Feature', bbox: bounds, geometry: { type: 'Point', coordinates: [bounds[0], bounds[1]] }, properties: { datetime }, assets: {},
      })), links: complete ? [] : [{ href: 'https://catalogue.example/search?page=2', rel: 'next' }] });
    }
    throw new Error('unexpected request');
  } });
  remote.add({ id: 'fixture', kind: 'stac', url: 'https://catalogue.example' });
  const discover = req => remote.search({ ...req, bbox: req.bounds, catalogs: ['fixture'] });
  const check = async (time, mode) => (await preflight(plan(time, catalogue, mode), { discover })).needs[0];
  return { check, queries };
};

test('the catalogue search still finds an overlap, while preflight needs the declared range and names the observed dates separately', async () => {
  const { check, queries } = fixture([['2019-07-01', '2019-07-02']], ['2019-07-02T10:00:00Z']);
  const time = { from: '2000', to: '2025' };
  const range = await check(time);
  const item = range.candidates[0];
  assert.equal(range.state, 'partial');
  assert.equal(item.temporal, 'overlaps');
  assert.equal(item.coversPeriod, false);
  assert.equal(item.periodSatisfied, false);
  assert.equal(item.periodEvidence.observations.inside, true);
  assert.equal(queries.length, 1);
  const inside = await check(time, 'inside');
  assert.equal(inside.state, 'available', JSON.stringify(inside));
  const observations = inside.candidates[0].periodEvidence.observations;
  assert.equal(observations.inside, true);
  assert.equal(observations.everyYear, false);
  assert.deepEqual(observations.years, [2019]);
  assert.equal((await check(time, 'endpoints')).state, 'partial');
  assert.equal((await check({ at: '2019' })).state, 'available');
});

test('with the same extent, endpoint and annual observation requirements answer different questions', async () => {
  const interval = [['0018-01-01', '0020-12-31']];
  const time = { from: '0018', to: '0020' };
  const ends = fixture(interval, ['0018-08-02T00:00:00Z', '0020-05-01T00:00:00Z']);
  const endpoint = (await ends.check(time, 'endpoints')).candidates[0];
  assert.equal(endpoint.coversPeriod, true);
  assert.equal(endpoint.periodSatisfied, true);
  assert.equal(endpoint.periodEvidence.observations.atStart, true);
  assert.equal(endpoint.periodEvidence.observations.atEnd, true);
  assert.equal((await ends.check(time, 'each-year')).candidates[0].periodSatisfied, false);
  const sequence = fixture(interval, ['0018-08-02T00:00:00Z', '0019-02-22T00:00:00Z', '0020-05-01T00:00:00Z']);
  assert.equal((await sequence.check(time, 'each-year')).candidates[0].periodSatisfied, true);
  assert.deepEqual(sequence.queries.map(q => q.datetime), ['0018-01-01T00:00:00.000Z/0020-12-31T23:59:59.999Z']);
  const incomplete = fixture(interval, ['0018-08-02T00:00:00Z'], { complete: false });
  assert.equal((await incomplete.check(time, 'endpoints')).candidates[0].periodSatisfied, null);
  assert.equal((await incomplete.check(time, 'each-year')).candidates[0].periodSatisfied, null);
  await sequence.check({ to: '0018-08-02T00:00:00Z' }, 'inside');
  assert.equal(sequence.queries.at(-1).datetime, '../0018-08-02T00:00:00.000Z');
});

test('the same requirement reads actual held rows and a declared layer validity cannot impersonate observations', async () => {
  const data = makeGisDatasets();
  const observations = data.add({ title: 'Sediment samples',
    features: ['0032', '0034', '0034'].map(sample => ({ type: 'Feature', geometry: null, properties: { sample } })),
    time: { kind: 'instant', field: 'sample' },
  });
  const root = { IntMapGis: { data, flow: { find: () => ({ datasets: [{ id: observations.id, title: observations.title, bounds }] }) },
    atlas: { describe: () => ({ bounds, period: { statedTime: '0032/0034' } }) } } };
  const probe = defaultProbe(root);
  const time = { from: '0032', to: '0034' };
  const from = mode => preflight(plan(time, { kind: 'dataset', ref: observations.id }, mode), probe).then(check => check.needs[0]);
  const endpoints = await from('endpoints');
  assert.equal(endpoints.periodEvidence.extent, 'unstated');
  assert.equal(endpoints.periodEvidence.observations.basis, 'held-time-axis');
  assert.equal(endpoints.periodSatisfied, true);
  assert.equal(endpoints.state, 'available');
  const annual = await from('each-year');
  assert.deepEqual(annual.periodEvidence.observations.years, [32, 34]);
  assert.equal(annual.periodSatisfied, false);
  assert.equal(annual.state, 'partial');
  const layer = { kind: 'layer', ref: 'layer:record' };
  const result = (await preflight(plan(time, layer, 'endpoints'), probe)).needs[0];
  assert.equal(result.coversPeriod, true);
  assert.equal(result.periodEvidence.observations, null);
  assert.equal(result.periodSatisfied, null);
  assert.equal(result.state, 'unknown');
});
