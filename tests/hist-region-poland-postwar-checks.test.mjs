import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

function bundle(name) {
  const text = readFileSync(new URL('../data/' + name, import.meta.url), 'utf8').trim();
  return JSON.parse(text.slice(text.indexOf('=') + 1, -1));
}

test('the Polish 1975 reform ends the two old outlines and draws their seven successors from June 1', () => {
  const ohm = bundle('hist-admin1.js');
  const reviewed = [2695693, 2695694, 2747941, 2747942, 2747943];
  for (const id of reviewed) {
    const row = ohm.feats.find(feature => feature[10] === id);
    const edge = ohm.dates[id].end?.corrected?.at === '1975-06-01' ? 'end' : 'start';
    assert.deepEqual(edge === 'end' ? row.slice(5,8) : row.slice(2,5), [1975,6,1], row[0]);
    const revision = ohm.lines.find(line => line.id === id && line.edge === edge);
    assert.equal(revision?.at, '1975-06-01', row[0]);
    assert.equal(revision?.level, 4, row[0]);
    assert.ok(revision.ways.length, row[0]);
  }
  const after = bundle('hist-admin-surveys.js').feats.filter(row => row[10] === 'poland-1975-provinces');
  for (const name of ['suwalskie','łomżyńskie','białostockie','bialskopodlaskie','zamojskie','chełmskie','lubelskie']) {
    const row = after.find(feature => feature[0] === 'Województwo ' + name);
    assert.ok(row, name);
    assert.deepEqual(row.slice(2,8), [1975,6,1,1976,1,1], name);
  }
});
