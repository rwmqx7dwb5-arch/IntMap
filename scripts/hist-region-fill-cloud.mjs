import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const file = 'data/hist-admin-fill.js';
const parse = raw => JSON.parse(raw.slice(raw.indexOf('=') + 1, raw.lastIndexOf(';')));
const prior = parse(execFileSync('git', ['show', 'HEAD:' + file], { encoding:'utf8', maxBuffer:96 * 1024 * 1024 }));
const fresh = parse(readFileSync(file, 'utf8'));
const targets = new Set(['ARG','COL','RUS','RUE','JPN','IND','THA','VNM','BRI']);
function expanded(data, row) {
  const copy = row.slice();
  copy[8] = row[8].map(poly => poly.map(i => data.rings[i]));
  return copy;
}
const other = dataset => dataset.feats.filter(row => !targets.has(row[11]));
const old = other(prior);
const next = other(fresh);
assert.equal(old.length, next.length, 'Unrelated fill count changed');
const known = new Set();
for (const [i, row] of next.entries()) {
  const expected = expanded(prior, old[i]);
  const actual = expanded(fresh, row);
  if (row[10] === 'AE-RK' && row[2] === 1971) {
    assert.deepEqual(row.slice(5, 8), [1972,2,10]);
    assert.deepEqual(expected.slice(5, 8), [1972,1,10]);
    actual.splice(5, 3, ...expected.slice(5, 8));
    row.splice(5, 3, ...expected.slice(5, 8));
    known.add('AE-RK');
  }
  if (row[10] === 'GL-UO' && (row[2] === 2009 || row[2] === 2018)) {
    assert.equal(actual[9].en, expected[9].en);
    assert.ok(Object.keys(actual[9]).every(key => key === 'en' || key === 'ja'));
    actual[9] = row[9] = expected[9];
    known.add('GL-UO-' + row[2]);
  }
  assert.deepEqual(actual, expected, 'Unrelated fill changed at ' + expected[10]);
}
assert.equal(known.size, 3);
writeFileSync(file, 'window.__HISTADMFILL=' + JSON.stringify(fresh) + ';\n');
console.log('Retained all ' + next.length + ' fill rows outside the affected countries including the three existing labels/dates.');
