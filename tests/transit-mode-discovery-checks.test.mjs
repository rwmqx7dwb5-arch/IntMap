/* Candidate detection reads the same committed source index as the browser. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { leadsFor } from '../js/transit-catalogue.js';
import { deriveCatalogue } from '../scripts/transit-discover.mjs';

const { feeds } = JSON.parse(fs.readFileSync(new URL('../data/transit-feed-catalogue.json', import.meta.url), 'utf8'));

test('a rail schedule with shapes is discoverable using only Paris and Amsterdam stations', () => {
  const points = [{ lng:2.3556, lat:48.8809 }, { lng:4.9002, lat:52.378 }];
  const source = feeds.find((row) => row[9]?.publisher === 'Eurostar' && row[9]?.coverage)?.[9];
  assert.ok(source, 'the published rail evidence is present in the deployment data');
  const opts = { transitModes:['RAIL'], date:source.coverage.start, geometry:'published' };
  const rails = leadsFor(feeds, points, 1.2, undefined, opts);
  const eurostar = rails.candidates[0];
  assert.equal(eurostar.published.publisher, 'Eurostar');
  assert.equal(eurostar.modeEvidence, 'matching');
  assert.equal(eurostar.dateEvidence, 'in-window');
  assert.equal(eurostar.published.hasShapes, true);
  assert.equal(eurostar.published.licence.spdx, 'etalab-2.0');
  assert.ok(eurostar.published.updated);
  assert.match(eurostar.published.sourceUrl, /^https:\/\/transport\.data\.gouv\.fr\/resources\/\d+$/);
  assert.ok(rails.candidates.some((lead) => !lead.published && lead.modeEvidence === 'unverified'));
  const reverse = leadsFor(feeds, points.slice().reverse(), 1.2, undefined, opts);
  assert.equal(reverse.candidates[0].id, eurostar.id, 'geographic discovery alone cannot determine direction');
  const buses = leadsFor(feeds, points, 1.2, undefined, { ...opts, transitModes:['BUS'] });
  assert.equal(buses.candidates[0].modeEvidence, 'matching');
  assert.equal(buses.candidates.find((lead) => lead.id === eurostar.id).modeEvidence, 'different');
  const older = leadsFor(feeds, points, 1.2, undefined, { ...opts, date:'2000-01-01' });
  assert.equal(older.candidates.find((lead) => lead.id === eurostar.id).dateEvidence, 'outside-window');
});

test('a different publisher and mode are discovered for the Strasbourg–Kehl tram request', () => {
  const points = [{ lng:7.735, lat:48.585 }, { lng:7.8125, lat:48.5705 }];
  const find = (transitModes, date) => leadsFor(feeds, points, 1.2, undefined, { transitModes, date, geometry:'published' });
  const publisher = (lead) => lead.published?.publisher?.startsWith('CTS - ');
  const tramSource = find(['TRAM']).candidates.find(publisher).published;
  const tram = find(['TRAM'], tramSource.coverage.start);
  assert.equal(tram.candidates[0].published.publisher, tramSource.publisher);
  assert.equal(tram.candidates[0].modeEvidence, 'matching');
  assert.ok(tram.candidates[0].published.modes.includes('tramway'));
  const rail = find(['RAIL'], tramSource.coverage.start);
  assert.equal(rail.candidates.find(publisher).modeEvidence, 'different');
  assert.equal(rail.candidates[0].modeEvidence, 'matching');
});

test('only unique matching GTFS download identities bring in official resource metadata', () => {
  const resourceId = '12345678-1234-4321-8765-123456789098';
  const resourceUrl = 'https://www.data.gouv.fr/api/1/datasets/r/' + resourceId;
  const original = 'https://example.org/schedules.zip';
  const featured = { page_url:'https://transport.data.gouv.fr/resources/42', format:'GTFS',
    url:resourceUrl, original_url:original, is_available:true, updated:'2026-11-29T00:00:00Z',
    metadata:{ start_date:'2026-11-30', end_date:'2026-12-31', has_shapes:true, modes:['rail'] } };
  const realTime = { ...featured, page_url:'https://transport.data.gouv.fr/resources/43', format:'GTFS-RT' };
  const separate = { ...featured, page_url:'https://transport.data.gouv.fr/resources/44', url:original + '?feed=b',
    metadata:{ ...featured.metadata, modes:['coach'] } };
  const datasets = [{ publisher:{ name:'Test Provider' }, licence:'lov2', resources:[featured, realTime, separate] }];
  const header = 'id,data_type,status,location.country_code,provider,urls.direct_download,urls.authentication_type,urls.license';
  const row = (id, url) => [id,'gtfs','active','FR','Test Operator',url,'0',''].join(',');
  const [a, b, c, d] = deriveCatalogue([header,
    row('a', resourceUrl.replace('www.', '') + '/?token=hidden'), row('b', original),
    row('c', original + '?feed=b'), row('d', original + '?feed=c')].join('\n'), datasets);
  assert.equal(a[9].sourceUrl, featured.page_url);
  assert.equal(a[9].downloadUrl, resourceUrl);
  assert.deepEqual(a[9].modes, ['rail']);
  assert.equal(a[9].licence.commercial, true);
  assert.equal(b[9], undefined, 'two resources share this original URL');
  assert.deepEqual(c[9].modes, ['coach']);
  assert.equal(d[9], undefined, 'an unrelated feed retains its original facts');
});
