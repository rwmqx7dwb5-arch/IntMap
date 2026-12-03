/* ============================================================================
 *  IntMap · Pleiades places must not label the map where the base map already speaks
 *  (js/hist-places.js nameShownAt · data/hist-places.json)
 * ----------------------------------------------------------------------------
 *  A date label from a Pleiades "Modern" period (AD 1700 - "now" = 2100) is today's name for a site; the
 *  base map writes today. An ancient site must label the map only in the years its own periods name.
 *  Measured on the real bundle for 2023, 1900 and 100 CE, through the same year conversion the runtime uses.
 * ==========================================================================*/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { importModule } from './helpers/import-module.mjs';

const read = f => JSON.parse(readFileSync(new URL('../' + f, import.meta.url), 'utf8'));
const data = read('data/hist-places.json');
const globals = { window: {}, document: { baseURI: 'https://example.invalid/' } };
const hs = await importModule('js/hist-scale.js', { globals });
const HS = globals.window.IntMapHistScale;
const stub = { IntMapGeoEngine: { events: { on() {}, off() {} }, layers: {} }, IntMapLang: { pick: () => () => '' },
  IntMapTime: { isLive: () => true, on: () => () => {} } };
globals.window.addEventListener = () => {}; globals.window.removeEventListener = () => {};
globals.window.IntMapPlaceReaders = { register: () => () => {} };
const { histPlaces } = await importModule('js/hist-places.js', { globals,
  mocks: { 'js/geo-engine.js': stub, 'js/lang-registry.js': stub, 'js/chronos.js': stub } });
/* the real factory, on a live clock (draws nothing); the rule is read from the object it returns */
const places = histPlaces({ canDraw: () => false, lang: 'en' });
const nameShownAt = (n, year) => places.nameShownAt(n, year);
/* The source's own numbers, written out again on purpose: the oracle must not read the rule it checks. */
const MODERN_START = 1700, PRESENT_FROM = 1999;
const astro = raw => HS.fromEra(Math.abs(raw), raw < 0);
const shown = year => data.places.filter(p => p.names.some(n => nameShownAt(n, year, astro)));

test('modern-period names are today\'s names: no Pleiades label in 2023 or 1900 for a name still in use', () => {
  for (const year of [2023, 1900, 1750]) {
    const bad = [];
    for (const p of data.places) for (const n of p.names)
      if (nameShownAt(n, year, astro) && n.e >= PRESENT_FROM) bad.push(p.title + ' ' + n.s + '~' + n.e);
    assert.deepEqual(bad.slice(0, 5), [], year + ': a still-in-use name was drawn over the base map');
  }
});

test('all six names reported from production are in the bundle and excluded in 1900 and 2023', () => {
  // Match the name assertions. The source title is often different, and the renderer adds the question mark.
  const reported = ['Castra Ad Lunam', 'Vertault', 'Gergovie', 'Pont-Ambroix (Ambrussum)',
    'Antro di Tiberio', 'Römischer Gutshof Seeb'];
  for (const literal of reported) {
    const matches = data.places.flatMap(p => p.names.filter(n => n.r === literal || n.a === literal));
    assert.ok(matches.length, 'source fixture missing: ' + literal);
    assert.ok(matches.some(n => n.s <= 2023 && 2023 <= n.e), 'old filter must have shown: ' + literal);
    for (const year of [1900, 2023]) {
      assert.ok(matches.every(n => !nameShownAt(n, year)), literal + ' drawn in ' + year);
    }
  }
});

test('2023 draws only places whose own period ended in the past; 100 CE draws the ancient world', () => {
  assert.ok(shown(2023).every(p => p.names.some(n => nameShownAt(n, 2023, astro) && n.e < PRESENT_FROM)));
  assert.ok(shown(100).length > 3000, 'Roman-period places must still reach the map: ' + shown(100).length);
  assert.ok(shown(1900).length < shown(100).length / 10);
  /* Ambrussum is attested -330..300: drawn in 100 CE, not in 1900 or 2023. */
  const amb = data.places.find(p => p.title === 'Ambrussum');
  assert.ok(amb.names.some(n => nameShownAt(n, 100, astro)));
  assert.ok(!amb.names.some(n => nameShownAt(n, 1900, astro) || nameShownAt(n, 2023, astro)));
});

test('the rule is the source\'s own: a name that ended keeps its period, a living name stops at the Modern start', () => {
  assert.equal(MODERN_START, 1700);
  assert.ok(nameShownAt({ s: 1300, e: 1923 }, 1900, astro), 'abandoned in 1923: still evidence in 1900');
  assert.ok(!nameShownAt({ s: 1300, e: 1923 }, 1950, astro));
  assert.ok(nameShownAt({ s: -1200, e: 2000 }, 100, astro));
  assert.ok(!nameShownAt({ s: -1200, e: 2000 }, 1900, astro));
  assert.ok(!nameShownAt({ s: 1700, e: 2100 }, 1900, astro));
  assert.ok(!nameShownAt({ s: 1900, e: 1999 }, 1950, astro));
});

test('the sentinel gap the PRESENT_FROM threshold rests on still holds in the data', () => {
  const ends = new Set(data.places.flatMap(p => p.names.map(n => n.e)).filter(e => e >= 1951 && e < PRESENT_FROM));
  assert.deepEqual([...ends], [], 'name ends between 1951 and 1998 appeared; re-measure the threshold');
});

test('sweep: in every year from 3000 BCE to 2100, only names current in THAT year are drawn, and none is skipped wrongly', () => {
  /* An oracle written from the source's meaning, not from nameShownAt: Pleiades writes 1 BCE as -1, so a raw
     negative year is raw + 1 in astronomical numbering; a name is current in a year its period covers; a name
     still in use today (end >= PRESENT_FROM) belongs to the base map from MODERN_START on. */
  const years = [];
  for (let y = -3000; y <= 2100; y += 13) years.push(y);
  for (const edge of [-1, 1, 299, 300, 301, 640, 1453, 1699, 1700, 1701, 1923, 1924, 1950, 1951, 1999, 2000, 2023, 2099, 2100]) years.push(edge);
  const names = data.places.flatMap(p => p.names);
  const ast = raw => (raw < 0 ? raw + 1 : raw);
  let drawn = 0, wrong = [];
  for (const y of years) {
    for (const n of names) {
      const current = ast(n.s) <= y && ast(n.e) >= y && (n.e < PRESENT_FROM || y < MODERN_START);
      const got = nameShownAt(n, y, astro);
      if (got) drawn++;
      if (got !== current && wrong.length < 5) wrong.push(y + ' ' + n.s + '~' + n.e + ' got ' + got);
    }
  }
  assert.deepEqual(wrong, []);
  assert.ok(drawn > 100000, 'the sweep must actually exercise drawn names: ' + drawn);
  for (const y of years) {
    if (y < MODERN_START) continue;
    for (const p of data.places) for (const n of p.names)
      if (nameShownAt(n, y, astro)) assert.ok(n.e < PRESENT_FROM && ast(n.s) <= y && ast(n.e) >= y, p.title + ' @' + y);
  }
});
