/* (hist-border-labels) on a past date today's country keeps today's name — the base map's own label (`ofm-country`),
   narrowed to the countries the date draws as today's — and the era layer does not name it a second time. A renamed
   or vanished polity keeps its era name. js/time-borders.js `tagSame` (`_nowA2`), `presentCountries`, `countryNames`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { timeBorders } from '../scripts/histeras/time-borders.mjs';
import { repoFetch } from '../scripts/hist-fidelity.mjs';

const row = (nameEn, a2) => ({ nameEn, a2, sov: true });
const countryStats = { FRA: row('France', 'FR'), CHE: row('Switzerland', 'CH'), ESP: row('Spain', 'ES'), AUT: row('Austria', 'AT') };

test('1900: France, Switzerland and Spain are today\'s countries under today\'s names; Austria-Hungary is not', async () => {
  const { api } = await timeBorders({ lang: 'en', fetch: repoFetch, countryStats });
  await api._go(new Date(1900, 6, 1));
  const a2 = api.presentCountries();
  for (const c of ['FR', 'CH', 'ES']) assert.ok(a2.includes(c), c + ' is named by today\'s label in 1900');
  assert.ok(!a2.includes('AT'), 'Austria-Hungary is not today\'s Austria: its era name stays');
  const fc = api.currentFC();
  const ah = fc.features.find((f) => /Austria-Hungary/.test(f.properties.NAME || ''));
  assert.ok(ah && !ah.properties._nowA2, 'the Austro-Hungarian polygon carries no present-day code');
});

test('the base map\'s country label is narrowed, not hidden, and the era layer leaves those countries to it', () => {
  const tb = fs.readFileSync(new URL('../js/time-borders.js', import.meta.url), 'utf8');
  assert.match(tb, /\['in',\['get','iso_a2'\],\['literal',a2\]\]/, 'ofm-country is narrowed to the present countries\' iso_a2');
  assert.match(tb, /\['all',_LBL2_FILTER,\['!',\['has','_nowA2'\]\]\]/, 'imtb-lbl2 does not name a country today\'s label names');
  const pl = fs.readFileSync(new URL('../js/place-labels.js', import.meta.url), 'utf8');
  assert.match(pl, /IntMapTimeBorders\.countryNames\(show\)/, 'the place-name switch hands the country tier to its owner on a past date');
  const ab = fs.readFileSync(new URL('../js/app-body.js', import.meta.url), 'utf8');
  assert.match(ab, /TB\.countryNames\(_imbOfmWas==='visible'\)/, 'travelling narrows the layer instead of hiding it');
});

test('the country hover answers on a past date where the shape under the cursor is today\'s country', () => {
  const cu = fs.readFileSync(new URL('../js/countries-ui.js', import.meta.url), 'utf8');
  assert.match(cu, /shapesHolding\(e\.lngLat\)\.some\(f=>f\.properties&&f\.properties\._nowA2===a2\)/, 'the hover asks the drawn era shape, by the same judgement as the label');
  assert.match(cu, /_TBh\.active\(\)&&!_nowHere\(\)/, 'the hover is dropped only where the country under the cursor is not today\'s');
});

test('a row an era rename is standing over is not today\'s country, even where a polygon carries its era name (production 2026-12-04)', async () => {
  /* measured on production at 1900-06-01: countryStats.FRA is called «French Third Republic» while travelling, and a
     Kerguelen piece named so by its source was tagged FR — today's «France» label was let through by it */
  const stats = { FRA: row('French Third Republic', 'FR'), CHE: row('Switzerland', 'CH') };
  const IntMapHistId = { _applied: () => ({ FRA: { nameEn: 'France', nameJp: 'フランス' } }), at: () => null };
  const { api } = await timeBorders({ lang: 'en', fetch: repoFetch, countryStats: stats, window: { IntMapHistId } });
  await api._go(new Date(1900, 6, 1));
  const a2 = api.presentCountries();
  assert.ok(!a2.includes('FR'), 'France renamed for the date is named by its era name, not today\'s label');
  assert.ok(a2.includes('CH'), 'an unrenamed country is still today\'s');
  assert.ok(!api.currentFC().features.some((f) => f.properties._nowA2 === 'FR'));
});
