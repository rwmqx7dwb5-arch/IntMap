import assert from 'node:assert/strict';
import test from 'node:test';
import { registerReader, remember } from '../js/border-provenance.js';
import { BorderProvenanceCard } from '../js/border-provenance-card.js';
import { makeGisSemantics } from '../js/gis-semantics.js';
import { buildExtract } from '../js/border-extract.js';
import { IntMapTime } from '../js/chronos.js';

test('Chronos and Atlas retain each stated date with its own meaning', async () => {
  const side = {
    rec: 'ohm', name: 'Indexed boundary', start: [1860, 1, 1], end: [1870, 1, 1],
    bundle: 'fixture',
    index: { name: 'ohm', file: 'fixture', i: 0, key: 'matching' },
    temporalProvenance: { period: { start: 1862, end: 1865 }, publishedAt: '1871', updatedAt: '2025-09-02', adoptedAt: '2026-11-30' },
  };
  const stale = { ...side, name: 'Stale index', index: { ...side.index, key: 'does-not-match' }, temporalProvenance: null };
  registerReader({ id: 'dated-reader', family: 'country', layers: () => [], sidesAt: () => [side, stale] });
  const previousFetch = globalThis.fetch;
  const index = {
    v: 1, built: '2026-12-01',
    sets: { fixture: [['matching', 451, '1860-01-01', 'derived', null, '1870-01-01', 'derived', null]] },
  };
  globalThis.fetch = async () => Response.json(index);
  try {
    const result = await BorderProvenanceCard.atlas({ lng: 9, lat: 54, open: false }, { HOST: { lang: 'en' }, esc: String });
    assert.equal(result.ok, true);
    const [read, unmatched] = result.exec.borderSource.sections[0].sides;
    assert.deepEqual(read.times, {
      validity: { from: '1860-01-01', to: '1870-01-01', endInclusive: false },
      sourceReference: { start: 1862, end: 1865 }, publishedAt: '1871', updatedAt: '2025-09-02', retrievedAt: null,
      adoptedAt: '2026-11-30', compiledAt: '2026-12-01',
    });
    assert.equal(unmatched.times.compiledAt, null);
    const html = String(result.html);
    assert.match(html, /Period covered by the source[^>]*<\/div>[^]*?1862 – 1865/);
    assert.match(html, /Compiled by IntMap[^>]*<\/div>[^]*?2026-12-01/);
    assert.doesNotMatch(html, /Retrieved by IntMap|read 2026-12-01/);
    const geometry = { type: 'Polygon', coordinates: [[[8, 53], [9, 53], [9, 54], [8, 53]]] };
    const { geojson } = buildExtract({ features: [{ geometry }], sideOf: () => side,
      catalog: { datasets: [{ id: 'fixture', files: [{ path: 'fixture' }] }] }, indexes: { ohm: index },
      at: { y: 1863, m: 1, d: 1, exact: true }, generatedAt: '2026-12-03' });
    assert.deepEqual(geojson.features[0].properties.times, read.times);
    assert.equal(geojson.intmap.generatedAt, '2026-12-03');
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test('changing date clears the old boundary card and refuses a late answer on its previous date', async (t) => {
  const HOST = { lang: 'en' };
  const K = { HOST, esc: String };
  const at = { lng: 9, lat: 54 };
  const choose = year => IntMapTime.setYear(year, { source: 'test' });
  t.after(() => IntMapTime.setNow({ source: 'test' }));
  choose(1863);
  remember({ kind: 'area', at, date: { y: 1863, m: 1, d: 1, exact: true }, sources: [],
    sections: [{ family: 'country', sides: [{ rec: 'ohm', name: 'Previous district', start: [1850, 1, 1], end: [1864, 1, 1] }] }] });
  choose(1864);
  assert.equal((await BorderProvenanceCard.atlas({ open: false }, K)).meta.code, 'NEEDS_INPUT');

  let closed = 0;
  const pop = {
    setLngLat() { return this; }, setHTML() { return this; }, remove() { closed++; },
    getElement() { return { querySelectorAll: () => [], querySelector: () => null }; },
  };
  const GE = () => ({ ui: { attach: value => value, popup: () => pop } });
  await BorderProvenanceCard.openArea({ GE, HOST, lngLat: at });
  assert.equal(closed, 0);
  choose(1865);
  assert.equal(closed, 1);

  let entered, release;
  const checking = new Promise(resolve => { entered = resolve; });
  const blocked = new Promise(resolve => { release = resolve; });
  registerReader({ id: 'late-boundary-answer', family: 'subdivision', layers: () => [], sidesAt: () => [],
    async queryAt() { entered(); await blocked; return { sides: [] }; } });
  const pending = BorderProvenanceCard.atlas({ ...at, open: false }, K);
  await checking;
  choose(1866);
  release();
  assert.equal((await pending).meta.code, 'DATE_CHANGED');
});

test('the GIS semantic record keeps recording separate from acquisition', () => {
  const previous = globalThis.window;
  const provenance = { kind: 'op', recordedAt: '2026-12-02T08:00:00Z' };
  globalThis.window = { IntMapData: { get: () => ({ id: 'history', title: 'History', time: null, provenance }) } };
  try {
    const semantics = makeGisSemantics();
    const time = semantics.describe('history').time;
    assert.equal(time.acquired.state, 'unstated');
    assert.equal(time.recorded.value, provenance.recordedAt);
    provenance.retrievedAt = '2026-11-01T13:00:00Z';
    assert.equal(semantics.describe('history').time.acquired.value, provenance.retrievedAt);
  } finally {
    if (previous === undefined) delete globalThis.window;
    else globalThis.window = previous;
  }
});
