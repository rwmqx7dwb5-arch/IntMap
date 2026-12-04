/* ============================================================================
 *  IntMap · Pleiades places label the map only while the site existed, and never over today's map
 *  (js/hist-places.js nameShownAt · data/hist-places.json · scripts/build-hist-places.mjs)
 * ----------------------------------------------------------------------------
 *  A name period says when a text used a name. The site's own period (`u`, from its locations) says when
 *  there was a place to label. A ruin labels the map only inside that period; a site still in use belongs to
 *  the base map from the vocabulary's "Modern" (AD 1700) on. Measured on the real bundle across many years,
 *  through the same year conversion the runtime uses, with an oracle written from the source's meaning.
 * ==========================================================================*/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { importModule } from './helpers/import-module.mjs';
import { licenceOf, isPointPlace, usedSpan, eligible } from '../scripts/build-hist-places.mjs';

const read = f => JSON.parse(readFileSync(new URL('../' + f, import.meta.url), 'utf8'));
const data = read('data/hist-places.json');
const record = read('scripts/histplaces/pleiades-record.json');
const globals = { window: {}, document: { baseURI: 'https://example.invalid/' } };
await importModule('js/hist-scale.js', { globals });
const HS = globals.window.IntMapHistScale;
const stub = { IntMapGeoEngine: { events: { on() {}, off() {} }, layers: {} }, IntMapLang: { pick: () => () => '' },
  IntMapTime: { isLive: () => true, on: () => () => {} } };
globals.window.addEventListener = () => {}; globals.window.removeEventListener = () => {};
globals.window.IntMapPlaceReaders = { register: () => () => {} };
const { histPlaces } = await importModule('js/hist-places.js', { globals,
  mocks: { 'js/geo-engine.js': stub, 'js/lang-registry.js': stub, 'js/chronos.js': stub } });
/* the real factory, on a live clock (draws nothing); the rule is read from the object it returns */
const places = histPlaces({ canDraw: () => false, lang: 'en' });
const shownAt = (p, n, year) => places.nameShownAt(p, n, year);
const drawn = (p, year) => p.names.some(n => shownAt(p, n, year));
const at = year => data.places.filter(p => drawn(p, year));
/* The source's own numbers, written out again on purpose: the oracle must not read the rule it checks. */
const MODERN_START = 1700, SITE_PRESENT_FROM = 2000, NAME_PRESENT_FROM = 1999;
const ast = raw => (raw < 0 ? raw + 1 : raw);   /* Pleiades writes 1 BCE as -1 */

const YEARS = [];
for (let y = -3000; y <= 2100; y += 13) YEARS.push(y);
for (const edge of [-1, 1, 299, 300, 301, 640, 1453, 1699, 1700, 1701, 1923, 1924, 1950, 1951, 1999, 2000, 2023, 2099, 2100]) YEARS.push(edge);

test('sweep: in every year from 3000 BCE to 2100, a name is drawn exactly when the site existed and the base map does not already speak', () => {
  let total = 0; const wrong = [];
  for (const y of YEARS) for (const p of data.places) for (const n of p.names) {
    const named = ast(n.s) <= y && ast(n.e) >= y;
    const current = named && (p.u
      ? ast(p.u[0]) <= y && ast(p.u[1]) >= y && (p.u[1] < SITE_PRESENT_FROM || y < MODERN_START)
      : n.e < NAME_PRESENT_FROM || y < MODERN_START);
    const got = shownAt(p, n, y);
    if (got) total++;
    if (got !== current && wrong.length < 5) wrong.push(y + ' ' + p.id + ' ' + n.s + '~' + n.e + ' got ' + got);
  }
  assert.deepEqual(wrong, []);
  assert.ok(total > 100000, 'the sweep must exercise drawn names: ' + total);
});

test('from the Modern start, no site still in use is drawn, and no ruin is drawn outside its own period', () => {
  for (const y of YEARS.filter(v => v >= MODERN_START)) for (const p of data.places) if (drawn(p, y)) {
    if (p.u) assert.ok(p.u[1] < SITE_PRESENT_FROM && ast(p.u[0]) <= y && ast(p.u[1]) >= y, p.title + ' @' + y);
    else assert.ok(p.names.some(n => n.e < NAME_PRESENT_FROM && ast(n.s) <= y && ast(n.e) >= y), p.title + ' @' + y);
  }
});

test('the six names reported from production are in the bundle, draw in their own era, and not in 1900 or 2023', () => {
  const reported = ['Castra Ad Lunam', 'Vertault', 'Gergovie', 'Pont-Ambroix (Ambrussum)', 'Antro di Tiberio', 'Römischer Gutshof Seeb'];
  for (const literal of reported) {
    const owners = data.places.filter(p => p.names.some(n => n.r === literal || n.a === literal));
    assert.ok(owners.length, 'fixture missing: ' + literal);
    for (const p of owners) {
      assert.ok(p.u, literal + ': the site period must be in the bundle');
      for (const y of [1900, 2023]) assert.ok(!drawn(p, y), literal + ' drawn in ' + y);
    }
  }
  const amb = data.places.find(p => p.title === 'Ambrussum');
  assert.ok(drawn(amb, 100) && !drawn(amb, 1900) && !drawn(amb, 2023));
});

test('2023 labels no site in use; 100 CE labels the ancient world', () => {
  assert.equal(at(2023).filter(p => p.u && p.u[1] >= SITE_PRESENT_FROM).length, 0);
  assert.ok(at(100).length > 3000, 'Roman-period places must reach the map: ' + at(100).length);
  assert.ok(at(1900).length < at(100).length / 10);
});

test('the rule, case by case', () => {
  const p = (u, n) => ({ u, names: [n] });
  assert.ok(shownAt(p([300, 1923], { s: 1300, e: 1923 }), { s: 1300, e: 1923 }, 1900), 'abandoned 1923: still a place in 1900');
  assert.ok(!shownAt(p([300, 1923], { s: 1300, e: 1923 }), { s: 1300, e: 1923 }, 1950));
  const ruin = { u: [-330, 300] };
  assert.ok(!shownAt(ruin, { s: 1700, e: 2100 }, 2023), 'a modern name of a ruin');
  assert.ok(shownAt(ruin, { s: -330, e: 300 }, 100));
  const living = { u: [-700, 2100] };
  assert.ok(shownAt(living, { s: -700, e: 2100 }, 100) && !shownAt(living, { s: -700, e: 2100 }, 1900));
  assert.ok(!shownAt({ u: [-100, 50] }, { s: -500, e: 500 }, 100), 'a name outside the site period');
  /* no dated location: nothing is inferred; the name's own period decides, a name still in use is the base map's */
  assert.ok(shownAt({}, { s: 1300, e: 1923 }, 1900) && !shownAt({}, { s: 1900, e: 1999 }, 1950));
});

test('the fallback threshold for places without a dated location rests on a gap that still holds', () => {
  const noSpan = data.places.filter(p => !p.u);
  assert.ok(noSpan.length < data.places.length * 0.1, 'most places must carry a site period: ' + noSpan.length);
  const ends = new Set(noSpan.flatMap(p => p.names.map(n => n.e)).filter(e => e >= 1951 && e < NAME_PRESENT_FROM));
  assert.deepEqual([...ends], [], 'name ends between 1951 and 1998 appeared; re-measure the threshold');
});

test('licence: share-alike is carried, non-commercial and no-derivatives are refused, nothing else is dropped for licence', () => {
  assert.equal(licenceOf('Sharing and remixing permitted under terms of the Creative Commons Attribution 3.0 License'), 'CC-BY-3.0');
  assert.equal(licenceOf('Creative Commons Attribution-Share Alike 3.0'), 'CC-BY-SA-3.0');
  assert.equal(licenceOf('Creative Commons Attribution-NonCommercial 3.0'), null);
  assert.equal(licenceOf('Creative Commons Attribution-NoDerivs 3.0'), null);
  assert.equal(licenceOf(''), null);
  const sa = data.places.filter(p => p.offeredUnder);
  assert.ok(sa.length >= 1 && sa.every(p => p.offeredUnder === 'CC-BY-SA-3.0'));
  const src = new Map(record.places.map(p => ['pl-' + p.id, p]));
  for (const p of data.places) assert.equal(!!p.offeredUnder, licenceOf(src.get(p.id).rights) === 'CC-BY-SA-3.0', p.id);
});

test('what may be a point label: a settlement or a place with a located Point; lines, areas and unlocated places are not', () => {
  assert.ok(isPointPlace({ types: ['settlement'] }));
  assert.ok(isPointPlace({ types: ['villa'], loc: [{ g: 'Point' }] }));
  assert.ok(!isPointPlace({ types: ['river'], loc: [{ g: 'LineString' }] }));
  assert.ok(!isPointPlace({ types: ['region'], loc: [{ g: 'Polygon' }] }));
  assert.ok(!isPointPlace({ types: ['people'], loc: [] }));
  assert.deepEqual(usedSpan({ loc: [{ s: -330, e: 300 }, { s: 1, e: 640 }, { s: null, e: 9 }] }), [-330, 640]);
  assert.equal(usedSpan({ loc: [{ s: null, e: null }] }), null);
  const base = { id: '1', rp: [1, 2], rights: 'Creative Commons Attribution 3.0', names: [{ r: 'A', s: -500, e: 500 }] };
  assert.ok(eligible({ ...base, types: ['villa'], loc: [{ g: 'Point' }] }, 2026));
  assert.ok(!eligible({ ...base, types: ['river'], loc: [{ g: 'LineString' }] }, 2026));
  assert.ok(data.places.length > 9000, 'the bundle must carry the wider population: ' + data.places.length);
});
