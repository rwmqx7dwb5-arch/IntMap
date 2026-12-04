import test from 'node:test';
import assert from 'node:assert/strict';
import { compareDocumentClaim } from '../js/atlas-claim-evidence.js';
import { observeDocumentExcerpt } from '../js/atlas-evidence.js';
import { mergeFacts } from '../js/atlas-fact-merge.js';
import { claimFromInput, normalize } from '../js/atlas-knowledge-store.js';
import { makeGisUnits } from '../js/gis-units.js';
import { parseHtml } from '../supabase/functions/_shared/web-browse.js';

test('the body binds value, concept, region, period and direction in one observation', () => {
  const text = 'Survey results.\nFalcon Estuary depth was 0.8 m in 2022. In 2023, Falcon Estuary depth was 1.1 m.\n'
    + 'Raven Estuary depth was 1.1 m in 2022.\nFalcon Estuary width was 1.1 m in 2022.';
  const held = { text, url: 'https://example.org/estuaries', sourceVersion: 'pe-17' };
  const valid = compareDocumentClaim('In 2022, Falcon Estuary depth was 80 cm.', held);
  assert.equal(valid.status, 'supported');
  assert.equal(valid.period, '2022');
  assert.equal(valid.version, 'pe-17');
  assert.equal(compareDocumentClaim('In 2022, Falcon Estuary depth was 80 cm.', held, { geography: 'Raven Estuary' }).status, 'insufficient');
  assert.equal(text.slice(valid.location.start, valid.location.end), 'Falcon Estuary depth was 0.8 m in 2022.');
  for (const statement of ['Falcon Estuary depth was 110 cm in 2022.', 'Falcon Estuary depth was 80 cm in 2023.',
    'Raven Estuary depth was 80 cm in 2022.', 'Falcon Estuary width was 80 cm in 2022.', 'The value was 80 cm in 2022.']) {
    assert.notEqual(compareDocumentClaim(statement, held).status, 'supported', statement);
  }
  assert.equal(compareDocumentClaim('Between 2018 and 2021, Nacre Ridge discharge rose by 6%.',
    'Nacre Ridge discharge increased 6% between 2018 and 2021.').status, 'supported');
  assert.equal(compareDocumentClaim('Between 2018 and 2021, Nacre Ridge discharge rose by 6%.',
    'Nacre Ridge discharge fell 6% between 2018 and 2021.').reason, 'direction');
  assert.notEqual(compareDocumentClaim('Nacre Ridge discharge increased to 6%.',
    'Nacre Ridge discharge increased by 6%.').status, 'supported');
  assert.equal(compareDocumentClaim('Falcon Estuary depth was <80 cm in 2022.',
    'Falcon Estuary depth was >0.8 m in 2022.').reason, 'operator');
  assert.notEqual(compareDocumentClaim('The value was 25 m.', 'The value was 25 m.').status, 'supported');
  assert.notEqual(compareDocumentClaim('Quarry Lake was 25 m deep.', 'Quarry Lake was 25 m deep?').status, 'supported');
  assert.notEqual(compareDocumentClaim('Quarry Lake was 25 m deep.', 'Quarry Lake was about 25 m deep.').status, 'supported');
  assert.equal(compareDocumentClaim('Berth 4 depth is 2.5 m.', 'Berth 5 depth is 3 m.\nBerth 4 depth is 2.5 m.').status, 'supported');
});

test('an intact retrieved quote and a contradictory passage can coexist', () => {
  const excerpt = 'In 2013, Birch Weir discharge was 700 L/s.';
  const held = { text: excerpt + '\nIn 2013, Birch Weir discharge was 200 L/s.', sourceVersion: 'v2' };
  assert.equal(observeDocumentExcerpt(held, excerpt).matched, true);
  const clash = compareDocumentClaim(excerpt, held, { excerpt });
  assert.equal(clash.status, 'contradicted');
  assert.equal(clash.location.paragraph, 2);
  const quoted = 'The installation started';
  assert.equal(observeDocumentExcerpt('The installation started late; testing is still pending.', quoted).matched, true);
  assert.equal(compareDocumentClaim(quoted, 'The installation started late; testing is still pending.', { excerpt: quoted }).status, 'insufficient');
});

test('the parsed HTML table ties a cell to its headings, row, period and unit', () => {
  const url = 'https://example.org/depth-ledger';
  const { text } = parseHtml('<p>Depth survey.</p><table><tr><th>Station</th><th>Year</th><th>Water depth (m)</th><th>Gauge elevation (m)</th></tr>'
    + '<tr><td>Gannet Pier</td><td>2020</td><td>14</td><td>4</td></tr><tr><td>Tern Pier</td><td>2020</td><td>4</td><td>14</td></tr></table>', url);
  const held = { text, url, sourceVersion: 'october' };
  const statement = 'The water depth at Gannet Pier was 1,400 cm in 2020.';
  const excerpt = 'Gannet Pier | 2020 | 14 | 4 |';
  const result = compareDocumentClaim(statement, held, { excerpt });
  assert.equal(result.status, 'supported');
  assert.equal(result.geography, 'Gannet Pier');
  assert.equal(result.concept, 'Water depth');
  assert.equal(result.location.headerParagraph, 2);
  assert.equal(result.location.row, 1);
  assert.equal(result.location.column, 3);
  assert.equal(text.slice(result.location.start, result.location.end), '14');
  for (const wrong of [statement.replace('Gannet', 'Tern'), statement.replace('water depth', 'gauge elevation'), statement.replace('2020', '2021')]) {
    assert.notEqual(compareDocumentClaim(wrong, held).status, 'supported', wrong);
  }
  assert.notEqual(compareDocumentClaim(statement, excerpt).status, 'supported', 'a detached row has no column headings');
  const separately = 'Station | Year | Water depth (m) |\nGannet Pier | 2020 | 14 |\nStation | Year | Gauge elevation (m) |\nTern Pier | 2020 | 14 |';
  assert.notEqual(compareDocumentClaim(statement.replace('Gannet', 'Tern'), separately).status, 'supported');
});

test('verified memory requires calculation identity and units, and retains older document-only claims as leads', () => {
  const resultRef = 't2.survey', path = 'details.compute.values.result.value.value';
  const save = (statement, geography, concept, unit) => claimFromInput({ statement, kind: 'verified', evidence: [{}] }, 1, null, {
    observeEvidence: () => ({ origin: 'calculation', label: resultRef, proof: { resultRef, path, value: 36, unit },
      measurements: geography ? [{ geography, concept, seriesId: 'survey:elevation', value: 36, unit }] : [] }),
  });
  for (const unit of ['km', 'km²', '%', 'メートル']) {
    assert.equal(save('Quartz Weir elevation was 36 ' + unit + '.', 'Quartz Weir', 'elevation').error.code, 'tool_claim_unsupported');
  }
  assert.equal(save('Quartz Weir elevation was 36 m.', undefined, undefined, 'm').error.code, 'tool_claim_unsupported');
  assert.equal(save('石灰岩の露頭の標高は36メートルです。', '石灰岩の露頭', '標高', 'm').claim.kind, 'verified');
  assert.equal(save('Quartz Weir elevation was 0.036 km.', 'Quartz Weir', 'elevation', 'm').claim.kind, 'verified');
  assert.equal(compareDocumentClaim('白浜港では1億2,000万トンを扱った。', '白浜港では120,000,000 tを扱った。').status, 'supported');
  const legacy = normalize({ id: 'kn-abcd-1234', kind: 'verified', statement: 'The gauge read 2 m.',
    sources: [{ origin: 'web', canonicalUrl: 'https://example.org/old', evidenceId: 'ev-old', proof: { fetchedAt: 1 } }] });
  assert.equal(legacy.kind, 'inferred');
  assert.equal(legacy.verificationUnobserved, true);
  assert.equal(legacy.sources[0].evidenceId, 'ev-old');
});

test('merged facts keep inequalities and calendar years distinct', async () => {
  const observation = (id, fields) => ({ id, state: 'done', facts: [{ subject: { ref: 'admin:pine-hill' },
    attribute: 'Flood exposure', metricId: 'survey:flood-exposure', scope: 'admin-area', denominator: 'land area', ...fields }] });
  const workers = [observation('a', { value: '<7%', year: 1998 }), observation('b', { value: '>7%', at: '1998' }),
    observation('c', { value: '<9%', year: 2014 }), observation('d', { value: '<9%', at: '2014' }),
    observation('e', { value: 9, at: '2014-01-01' })];
  const options = { units: makeGisUnits({ publish: false }) };
  const [pine] = (await mergeFacts(workers, options)).objects;
  assert.deepEqual(pine.attributes.map((row) => [row.at, row.status]), [['1998', 'conflict'], ['2014', 'agree'], ['2014-01-01', 'single']]);
  assert.equal((await mergeFacts(workers.slice(0, 2))).counts.conflict, 1);
});
