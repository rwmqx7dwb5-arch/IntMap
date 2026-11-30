// IntMap · jp-country-ambiguous — one country held twice (country table + gazetteer) is one place, in every UI language.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { importModule, swappable, langRegistry } from './helpers/import-module.mjs';
import { readLF } from '../scripts/eol.mjs';
import { codeOnly } from '../scripts/code-only.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
if (typeof globalThis.window === 'undefined') globalThis.window = globalThis;
langRegistry();
globalThis.IntMapSafe = globalThis.IntMapSafe || { html: (s) => String(s) };
await import(pathToFileURL(join(ROOT, 'js/place-framing.js')).href);
const { makeAtlasGeoResolve } = await import(pathToFileURL(join(ROOT, 'js/atlas-geo-resolve.js')).href);
await import(pathToFileURL(join(ROOT, 'js/data-door.js')).href);
await import(pathToFileURL(join(ROOT, 'js/gazetteer.js')).href);
const engine = swappable();
const { searchGeocode } = await importModule('js/search-geocode.js', { mocks: { 'js/geo-engine.js': { IntMapGeoEngine: engine.value } } });
window.IntMapNominatimGate = { nominatimSlot: () => Promise.resolve(true) };

/* the world gazetteer, read from the file this repository ships */
const WORLD = fs.readFileSync(join(ROOT, 'data/gazetteer-world.json.gz'));
let netCalls = 0, remote = {};
globalThis.fetch = async (url) => {
  const u = String(url);
  if (u.endsWith('/gazetteer-world.json.gz') || u.endsWith('gazetteer-world.json.gz')) return new Response(WORLD);
  netCalls++;
  const host = new URL(u).hostname;
  const body = host.startsWith('geocoding-api.open-meteo') ? (remote.om || { results: [] }) : host.startsWith('nominatim') ? (remote.nom || []) : host.startsWith('photon') ? (remote.ph || { features: [] }) : [];
  return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
};
await window.IntMapGazetteer.warm();
assert.ok((window.IntMapGazetteer.world() || []).length > 1000, 'the world gazetteer loaded');


const COUNTRIES = {
  JPN: { nameEn: 'Japan', nameJp: '日本', capital: 'Tokyo', a2: 'JP', latlng: [36.143, 138.442], bbox: [122.9, 24.2, 145.8, 45.5], pop: 124e6 },
  IND: { nameEn: 'India', nameJp: 'インド', capital: 'New Delhi', a2: 'IN', latlng: [22.687, 79.358], bbox: [68.1, 6.7, 97.4, 35.5], pop: 1366e6 },
  FRA: { nameEn: 'France', nameJp: 'フランス', capital: 'Paris', a2: 'FR', latlng: [46.6, 2.4], bbox: [-5.2, 41.3, 9.6, 51.1], pop: 67e6 },
  DEU: { nameEn: 'Germany', nameJp: 'ドイツ', capital: 'Berlin', a2: 'DE', latlng: [51.1, 10.4], bbox: [5.9, 47.3, 15.0, 55.1], pop: 83e6 },
};
const HOST = { lang: 'jp', countryStats: COUNTRIES, get BUILTIN_GAZETTEER() { return window.IntMapGazetteer.index(); }, t: (k) => k, fmtLL: () => '', fmtElevVal: () => '', isMobile: () => false };
const S = searchGeocode(HOST);
const inBox = (b, lng, lat) => lng >= b[0] && lng <= b[2] && lat >= b[1] && lat <= b[3];

for (const lang of ['jp', 'en']) {
  test(`jp-country-ambiguous: a country the table and the gazetteer both hold is ONE exact row (${lang} UI)`, () => {
    HOST.lang = lang;
    for (const c of Object.values(COUNTRIES)) {
      for (const q of [c.nameEn, c.nameJp]) {
        const rows = S.localFuzzyPlaces(q).filter((r) => r.exact && r.kind === 'country');
        assert.equal(rows.length, 1, `「${q}」 is one country, got ${JSON.stringify(rows.map((r) => [r.name, r.lng, r.lat]))}`);
      }
    }
  });
}

test('jp-country-ambiguous: no two rows are the same kind, share a name, and stand inside the other extent', () => {
  HOST.lang = 'jp';
  for (const q of ['Japan', 'France', 'Paris', 'Tokyo', 'India', '日本', 'パリ']) {
    const rows = S.localFuzzyPlaces(q);
    rows.forEach((a, i) => rows.forEach((b, j) => {
      if (i >= j || a.kind !== b.kind || !a.bbox) return;
      const shared = (a.names || []).some((n) => (b.names || []).includes(n));
      assert.ok(!(shared && inBox(a.bbox, b.lng, b.lat)), `「${q}」: ${a.name} and ${b.name} are one place`);
    }));
  }
});
