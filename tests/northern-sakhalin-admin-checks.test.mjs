import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { ptInPoly } from '../js/routing-ops.js';
import { importModule } from '../scripts/lib/import-module.mjs';
import { harness } from '../scripts/place-history.mjs';

const north = [142.950, 53.584];
const west = [142.165, 50.899];
const east = [143.021, 50.630];
const south = [142.710, 47.925];
const mainland = [140.724, 53.146];
const southernMainland = [135.582, 49.181];

function bundle() {
  const window = {};
  const path = new URL('../data/hist-admin-recon-siberia.js', import.meta.url);
  new Function('window', fs.readFileSync(path, 'utf8'))(window);
  return window.__HISTADMRECON_SIBERIA;
}

const day = (row, i) => row[i] * 10000 + row[i + 1] * 100 + row[i + 2];
function at(data, date, point) {
  return data.feats.flatMap((row, i) => {
    if (day(row, 2) > date || day(row, 5) <= date) return [];
    const geometry = { type: 'MultiPolygon', coordinates: row[8].map(poly => poly.map(ring => data.rings[ring])) };
    return ptInPoly(point, geometry) ? [{ name: row[0], authorities: data.dates[i].authorities }] : [];
  });
}

test('Sakhalin island uses the surveyed parallel, and Udsky crosses that latitude undivided', () => {
  const data = bundle();
  const names = (date, point) => at(data, date, point).map(r => r.name);
  assert.deepEqual(names(19071021, north), ['Sakhalin Island (Sakhalin Department)']);
  assert.deepEqual(names(19071021, south), []);
  assert.deepEqual(names(19140310, mainland), []);
  assert.deepEqual(names(19140311, mainland), ['Sakhalin Oblast']);
  assert.deepEqual(names(19150615, southernMainland), ['Sakhalin Oblast']);
  assert.deepEqual(names(19150615, south), []);
});

test('the Japanese military administration withdraws by documented zone', () => {
  const data = bundle();
  const occupied = (date, point) => at(data, date, point).some(r => r.authorities?.some(a => a.role === 'administration'));
  assert.equal(occupied(19200724, north), false);
  assert.equal(occupied(19200725, north), true);
  assert.equal(occupied(19240615, south), false);
  assert.equal(occupied(19250403, north), true);
  assert.equal(occupied(19250404, north), false);
  assert.equal(occupied(19250413, east), true);
  assert.equal(occupied(19250414, east), false);
  assert.equal(occupied(19250513, west), true);
  assert.equal(occupied(19250514, west), false);
});

test('the dated Atlas answer and place card carry the administrator and sovereign together', async () => {
  await harness('en');
  const action = (await importModule('js/atlas-cap-time.js')).default.find(a => a.row[0] === 'time.placeHistory');
  const K = { R: (ok, html, extra) => ({ ok, html, ...extra }), esc: String, L: a => a, warn: String, HOST: { lang: 'en' } };
  const answer = await action.run({ lng: north[0], lat: north[1], date: '1924-06-15' }, {}, K);
  assert.equal(answer.ok, true);
  assert.deepEqual(answer.exec.placeHistory.atDate.governingAuthorities.map(a => [a.role, a.state.en]),
    [['administration', 'Japan (military administration)'], ['sovereignty', 'Soviet Union']]);
  assert.match(String(answer.html), /Japan \(military administration\)/);
  assert.match(String(answer.html), /Soviet Union/);
  for (const [date, state] of [
    ['1920-09-06', 'Russia'],
    ['1920-09-07', 'Far Eastern Republic (constitutional jurisdiction)'],
    ['1922-11-15', 'Russian SFSR'],
    ['1922-12-30', 'Soviet Union'],
  ]) {
    const dated = await action.run({ lng: north[0], lat: north[1], date }, {}, K);
    const authority = dated.exec.placeHistory.atDate.governingAuthorities.find(a => a.role === 'sovereignty');
    assert.equal(authority.state.en, state);
  }
});
