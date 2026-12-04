import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { reviewedTitle } from '../js/hist-sheet-pick.js';
import { timeBorders } from '../scripts/histeras/time-borders.mjs';
import { politiesAt, repoFetch } from '../scripts/hist-fidelity.mjs';

const county = 'County of Brabant';
const duchy = 'Duchy of Brabant';
const landgraviate = 'Landgraviate of Brabant';
const packedDate = (year, month, day) => year * 10000 + month * 100 + day;

test('the dated title review covers the eight pinned Cliopatria rows and distinguishes other identities', async () => {
  const text = await readFile(new URL('../data/hist-clio.js', import.meta.url), 'utf8');
  const window = {};
  new Function('window', text)(window);
  const rows = window.__HISTCLIO.feats.filter((row) => row[0].en === county);
  assert.equal(rows.length, 8);
  for (const [names, , sy, sm, sd, ey, em, ed, , meta] of rows) {
    const review = reviewedTitle('clio', names.en, meta.w, packedDate(sy, sm, sd), packedDate(ey, em, ed));
    assert.equal(review?.names.en, duchy);
    assert.equal(review?.qid, 'Q159856');
  }
  assert.equal(reviewedTitle('clio', county, landgraviate, 12590101, 12610101), null);
  assert.equal(reviewedTitle('clio', county, landgraviate, 14310101, 14320101), null);
  assert.equal(reviewedTitle('clio', county, 'Brabant', 13740101, 13750101), null);
  assert.equal(reviewedTitle('ohm', county, landgraviate, 13740101, 13750101), null);
  const measured = politiesAt(1374);
  assert.ok(measured.some(({ nm }) => nm === duchy));
  assert.ok(measured.every(({ nm }) => nm !== county));
});

test('Chronos resolves the duchy, empire and overlapping minor states as distinct selectable polities', async () => {
  const { api } = await timeBorders({ lang: 'en', fetch: repoFetch });
  const date = new Date(1374, 5, 15);
  await api._go(date);
  const point = { lng: 5.8895, lat: 50.7125 };
  assert.equal(api.featureAt(county, point), null);
  const feature = api.featureAt(duchy, point);
  assert.equal(feature.properties._i18n.jp, 'ブラバント公国');
  assert.equal(feature.properties._of, 'Holy Roman Empire');
  const proof = api.provenanceOf(feature, date);
  assert.equal(proof.recordName, county);
  assert.deepEqual(proof.start, [1305, 1, 1]);
  assert.deepEqual(proof.end, [1402, 1, 1]);
  assert.equal(proof.nameReview.originalWiki, landgraviate);
  assert.equal(proof.nameReview.sources.length, 2);
  assert.ok(proof.ids.some(({ kind, value }) => kind === 'wikidata' && value === 'Q159856'));
  for (const name of [duchy, 'Holy Roman Empire', 'Holy Roman Empire Minor States']) {
    const picked = api.featureAt(name, point);
    const selected = api.resolveHist(name, point);
    assert.equal(selected.name, name);
    assert.equal(selected.wiki, name.replaceAll(' ', '_'));
    assert.equal(selected.geometry, picked.geometry);
    if (name !== duchy) assert.notEqual(picked.geometry, feature.geometry);
  }
  const timeline = await api.placeRecords(point.lng, point.lat);
  assert.ok(timeline.pieces.some((piece) => piece.name === duchy && piece.id.qid === 'Q159856'));
});
