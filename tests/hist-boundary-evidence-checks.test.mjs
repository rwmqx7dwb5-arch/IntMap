import { test } from 'node:test';
import assert from 'node:assert/strict';
import { harness } from '../scripts/place-history.mjs';
import { importModule } from '../scripts/lib/import-module.mjs';
import { boundaryWords, registerReader, sidesAt } from '../js/border-provenance.js';

const en = a => a;

test('the local line can be historical without any source classifying it as approximate', () => {
  for (const [T, approximate] of [['en', /approximate/], ['jp', /概略/]]) {
    const line = { kind: 'era', source: 'Survey A' };
    assert.match(boundaryWords(line, T), /Survey A/);
    assert.doesNotMatch(boundaryWords(line, T), approximate);
    assert.match(boundaryWords({ ...line, precision: 'approximate' }, T), approximate);
  }
});

test('the card distinguishes permission to use a modern segment from what was actually drawn', () => {
  const evidence = { kind: 'continuous', review: { source: 'Survey convention' } };
  assert.match(boundaryWords(evidence, 'en'), /can use.*Survey convention/);
  assert.match(boundaryWords({ ...evidence, supply: 'modern' }, 'en'), /shows the detailed present-day/);
  assert.match(boundaryWords({ ...evidence, supply: 'era' }, 'en'), /shows the historical outline/);
});

test('Atlas and the place card report the modern drawing after the dated national record ends', async () => {
  const H = await harness('en');
  const action = (await importModule('js/atlas-cap-time.js')).default.find(a => a.row[0] === 'time.placeHistory');
  const K = { R: (ok, html, extra) => ({ ok, html, ...extra }), esc: String, L: en, warn: String, HOST: { lang: 'en' } };
  const pt = { lng: 28.976, lat: 41.0122 };
  const date = '2021-01-07';
  const r = await action.run({ ...pt, date }, {}, K);
  assert.equal(r.ok, true);
  const history = r.exec.placeHistory;
  assert.deepEqual(history.atDate.nation, []);
  assert.equal(history.presentMap.from, '2020-01-01');
  assert.equal(history.boundaryEvidence.kind, 'modern');
  const map = await H.borders.boundaryEvidenceAt(new Date(date), pt);
  assert.equal(history.boundaryEvidence.source, map.source);
  assert.match(String(r.html), /present-day boundary/);
  const post = history.nation.gaps.find(g => g.afterTheRecords);
  assert.equal(post.scope, 'dated historical records');
  assert.equal(post.mapSource, map.source);
  assert.doesNotMatch(String(r.html), /No historical record covers these years/);
  // A change during a year must not return both jurisdictions for a question about one day.
  const magome = { lng: 137.5663, lat: 35.5261 };
  const mapped = await H.admin.placeRecords(magome.lng, magome.lat);
  for (const [at, day, unit, iso] of [
    ['2005-02-12', 20050212, 'Nagano', 'JP-20'],
    ['2005-02-13', 20050213, 'Gifu', 'JP-21'],
  ]) {
    const answer = await action.run({ ...magome, date: at }, {}, K);
    const entries = answer.exec.placeHistory.atDate.admin;
    assert.deepEqual(entries.map(e => e.name), [unit]);
    assert.deepEqual(mapped.filter(r => r.s <= day && day < r.e).map(r => r.id), [{ iso }],
      'the transferred prefecture replaces its fill row in the map record itself');
    assert.match(entries[0].transferSource, /city\.nakatsugawa\.lg\.jp/);
    assert.match(entries[0].geometrySource, /mlit\.go\.jp/);
    assert.ok(String(answer.html).includes(entries[0].geometrySource) && String(answer.html).includes(entries[0].transferSource));
  }
  const ancient = await action.run({ ...pt, date: '-44-03-15' }, {}, K);
  assert.equal(ancient.exec.placeHistory.atDate.date, '-000044-03-15');
  const invalid = await action.run({ ...pt, date: '2021-02-29' }, {}, K);
  assert.equal(invalid.ok, false);
});

test('a coordinate query returns the renderer’s evidence when the border data supplies no dated polygon', async () => {
  const point = { lng: 6.2, lat: 43.4 }, date = new Date('2023-09-19T12:00:00Z');
  const evidence = { kind: 'modern', source: 'Drawing source' };
  registerReader({ id: 'coordinate-query-test', family: 'country', layers: () => [], sidesAt: () => [],
    boundaryEvidenceAt(when, at) { assert.equal(when, date); assert.deepEqual(at, point); return evidence; } });
  const sections = await sidesAt(point, 0, date);
  assert.deepEqual(sections.find(s => s.reader === 'coordinate-query-test').line, { continuity: evidence });
});
