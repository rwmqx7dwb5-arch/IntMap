import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeAtlasTurnResults } from '../js/atlas-turn-results.js';
import { makeAtlasTurnContinuity } from '../js/atlas-turn-continuity.js';
import { routeReceiptLines } from '../js/atlas-goal-verify.js';

const surface = makeAtlasTurnResults({});
const control = (deliveryId, before, on) => ({
  act: { type: 'layer', __deliveryId: deliveryId, name: 'Estuary corridors', on },
  ok: true,
  meta: { layerControl: { id: 'dl-estuary', label: 'Estuary corridors', before, on } }
});
const output = (deliveryId, type, meta = {}) => ({ act: { type, __deliveryId: deliveryId }, ok: true, meta });

test('a final deliverable is stable across additional working calls, and a comparison keeps both requested surfaces', () => {
  const draw = output('line', 'compose');
  const search = output('catalogue', 'gisRemote');
  const calculation = output('calculation', 'python', { working: true });
  const on = control('on', false, true);
  const off = control('off', true, false);
  const direct = surface.delivery([draw], ['line']);
  const indirect = surface.delivery([on, search, calculation, off, draw], ['line']);
  assert.deepEqual(indirect.answer, direct.answer);
  assert.deepEqual(indirect.layers, []);
  assert.deepEqual(indirect.working, [on, search, calculation, off]);
  assert.deepEqual(surface.delivery([on, off, draw]).layers, []);
  const result = surface.delivery([on, off, on, draw], ['on', 'line']);
  assert.deepEqual(result.answer, [on, draw]);
  assert.deepEqual(result.layers.map(row => row.id), ['dl-estuary']);
  assert.deepEqual(surface.delivery([search], ['catalogue']).answer, [search]);
  assert.deepEqual(surface.delivery([calculation], ['calculation']).answer, [calculation]);
  assert.deepEqual(surface.delivery([off]).layers.map(row => row.on), [false]);
});

test('a human-readable Japanese reason survives with no spaces and machine diagnostics stay out of the completed answer', () => {
  const t = makeAtlasTurnContinuity();
  const L = (en, jp) => jp;
  const text = String(t.unfinishedHtml([
    { need: '西埠頭から岬', state: 'partial', explanation: '公表経路未取得' },
    { need: '航路', state: 'failed', why: 'unresolved_geometry' }
  ], L, String));
  assert.match(text, /西埠頭から岬.*公表経路未取得/);
  assert.doesNotMatch(text, /unresolved_geometry/);
});

test('only the selected mapped route contributes source, extent and screen evidence to completion', () => {
  const receipts = [
    { id: 'old', deliveryId: 'draft', objectIds: ['sample'] },
    { id: 'now', deliveryId: 'selected', objectIds: ['outbound'], details: {
      compose: { links: [{ id: 'outbound', from: 'Coastal Junction', to: 'Pine Harbour', via: ['Kiln Halt'] }] },
      seen: { bad: [{ objects: { covered: ['outbound'], seen: ['other'] } }] }
    } },
  ];
  const segment = { basis: 'published', source: 'https://example.org/rail/schedule', sourceFeatureId: 'shape-x',
    sourceVersion: 2, coordinates: [[18,42], [18.2,42.6], [19,43]] };
  const map = { items: [{ id: 'sample', segments: [segment] }, { id: 'outbound', revision: 4, segments: [segment] },
    { id: 'another-turn', segments: [segment] }] };
  const result = routeReceiptLines(map, { results: receipts, deliverables: ['selected'] });
  assert.equal(result.length, 1);
  const facts = JSON.parse(result[0].slice('Mapped route/line: '.length));
  assert.equal(facts.screenAtDraw, 'covered');
  assert.equal(facts.objectId, 'outbound');
  assert.equal(facts.call, 'now');
  assert.deepEqual(facts.via, ['Kiln Halt']);
  assert.deepEqual(facts.segments[0].last, [19,43]);
  assert.equal(facts.segments[0].sourceFeatureId, 'shape-x');
  assert.equal(facts.segments[0].pointCount, 3);
  assert.equal('coordinates' in facts.segments[0], false);
});
