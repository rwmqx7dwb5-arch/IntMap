import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

const [mode, root] = process.argv.slice(2);
const read = (file) => readFileSync(file, 'utf8');
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
const bundle = (file) => {
  const raw = read(file);
  return JSON.parse(raw.slice(raw.indexOf('=') + 1, raw.lastIndexOf(';')));
};
if (mode === 'input') {
  const input = '.cloud-input-brazil';
  const entries = JSON.parse(read(join(input, 'manifest.json')));
  const ids = [2905414, 2905825, 2905826, 2905827];
  assert.deepEqual(Object.keys(entries), ids.map(id => id + '.json.gz'));
  const target = join(tmpdir(), 'ohm-adm34-cache', 'rel');
  mkdirSync(target, { recursive:true });
  for (const id of ids) {
    const name = id + '.json.gz';
    const gz = readFileSync(join(input, name));
    assert.equal(digest(gz), entries[name].gzip);
    const raw = gunzipSync(gz);
    assert.equal(digest(raw), entries[name].raw);
    const relation = JSON.parse(raw);
    assert.equal(relation.id, id);
    assert.ok(relation.members.length);
    writeFileSync(join(target, id + '.json'), raw);
  }
} else if (mode === 'verify-details') {
  const candidate = JSON.parse(read(join(root, 'detail', 'index.json')));
  const current = JSON.parse(read('data/border-detail/index.json'));
  const set = '__HISTADM1';
  const oldEntries = candidate.sets[set], newEntries = current.sets[set];
  const ids = new Set([2905825, 2905826, 2905827]);
  const rows = bundle('data/hist-admin1.js').feats;
  const target = rows.map((row, i) => ({row, i})).filter(({row}) => ids.has(row[10]));
  assert.equal(target.length, ids.size);
  const lines = (dir, [fingerprint, parts]) => parts.flatMap(([name]) =>
    JSON.parse(read(join(dir, name))).lines[fingerprint].map(line => JSON.stringify(line))).sort();
  for (const {row, i} of target) {
    assert.equal(newEntries[i][0], oldEntries[i][0], 'overview fingerprint for ' + row[10]);
    assert.deepEqual(lines('data/border-detail', newEntries[i]), lines(join(root, 'detail'), oldEntries[i]), 'detail geometry for ' + row[10]);
  }
  console.log('All 3 regenerated Mato Grosso details match the earlier source coordinates');
} else if (mode === 'fill') {
  const original = bundle(join(root, 'previous-fill.js'));
  const scoped = bundle(join(root, 'scoped-fill.js'));
  const brazil = (d) => d.feats.filter(row => row[11] === 'BRA')
    .map(row => ({ row:row.filter((_, col) => col !== 8), shape:row[8].map(p => p.map(i => d.rings[i])) }));
  assert.deepEqual(brazil(original), brazil(scoped), 'Brazil changed the carried-back fill; integrate it before publication');
  for (const key of ['deferred', 'unplaced']) {
    const codes = (data) => data[key].filter(code => code.startsWith('BR-'));
    assert.deepEqual(codes(original), codes(scoped), key);
  }
  for (const key of ['inception', 'inceptionVia', 'lives']) {
    const values = (data) => Object.entries(data[key]).filter(([code]) => code.startsWith('BR-'));
    assert.deepEqual(values(original), values(scoped), key);
  }
  assert.deepEqual(original.refused.BRA, scoped.refused.BRA);
  console.log('Scoped Brazil fill agrees with the published derivation');
} else {
  throw new Error('Unknown Brazil generation step: ' + mode);
}
