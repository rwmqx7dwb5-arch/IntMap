import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const read = rel => readFileSync(new URL('../' + rel, import.meta.url), 'utf8');
const sandbox = { window: {} };
runInNewContext(read('data/hist-admin-surveys.js'), sandbox);
const surveys = sandbox.window.__HISTADMSURVEY;
const provenance = JSON.parse(read('data/border-provenance-gaps.json')).sets['data/hist-admin-surveys.js'];

test('premodern reference years, historical geometry and publisher survive the production bundles', () => {
  const snapshots = [
    { key: 'awmc-roman-republic', year: -59, name: 'Macedonia', licence: 'ODbL 1.0' },
    { key: 'brabant-quarters', year: 1374, name: 'Tienen', licence: 'CC BY-SA 4.0', count: 6 },
    { key: 'france-generalites', year: 1789, name: 'Paris', licence: 'CC BY 4.0' },
  ];
  for (const { key, year, name, licence, count } of snapshots) {
    const rows = surveys.feats.map((row, i) => ({ row, i })).filter(({ row }) => row[10] === key);
    assert.ok(rows.some(({ row }) => row[0] === name), `${key} has a rendered row at ${name}`);
    assert.equal(provenance.sources[key].licence, licence);
    if (count) assert.equal(rows.length, count);
    for (const { row, i } of rows) {
      assert.equal(Array.from(row.slice(2, 8)).join(','), `${year},1,1,${year + 1},1,1`);
      assert.equal(surveys.dates[i].start.precision, 'year');
      assert.equal(surveys.dates[i].end.derived, true);
      assert.ok(row[8].length && row[8].every(poly => poly.length));
      assert.equal(provenance.rows[i][1], key);
      assert.equal(provenance.rows[i][2], row[11]);
    }
  }
});
