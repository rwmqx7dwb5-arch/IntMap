import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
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
} else if (mode === 'overlay') {
  const source = join(root, 'detail');
  const destination = 'data/border-detail';
  const baseline = JSON.parse(read(join(destination, 'index.json')));
  const candidate = JSON.parse(read(join(source, 'index.json')));
  for (const name of ['v', 'source', 'targetTolerance', 'decimals', 'inlandKm']) {
    assert.deepEqual(candidate[name], baseline[name], name);
  }
  const set = '__HISTADM1';
  const before = baseline.sets[set], after = candidate.sets[set];
  const modified = new Set([2905825, 2905826, 2905827]);
  const rows = bundle('data/hist-admin1.js').feats;
  assert.equal(rows.length, Object.keys(after).length);
  assert.deepEqual(Object.keys(after), Object.keys(before));
  assert.equal(Object.keys(after).filter(key => modified.has(rows[key][10])).length, 3);
  for (const [key, item] of Object.entries(after)) {
    if (modified.has(rows[key][10])) assert.notEqual(item[0], before[key][0]);
    else assert.deepEqual(item, before[key], 'untouched detail row ' + rows[key][10]);
  }
  const names = entries => new Set(Object.values(entries).flatMap(row => row[1].map(([name]) => name)));
  const oldNames = names(before), newNames = names(after);
  for (const name of new Set([...oldNames, ...newNames])) {
    assert.match(name, /^hist-admin1-[a-f0-9]{16}\.json$/);
    if (!newNames.has(name)) unlinkSync(join(destination, name));
    else if (!oldNames.has(name)) {
      const asset = join(source, name);
      assert.ok(existsSync(asset), 'missing proved detail ' + name);
      assert.equal(digest(readFileSync(asset)).slice(0, 16), name.slice(-21, -5));
      copyFileSync(asset, join(destination, name));
    }
  }
  baseline.sets[set] = after;
  baseline.stats[set] = candidate.stats[set];
  writeFileSync(join(destination, 'index.json'), JSON.stringify(baseline) + '\n');
  console.log('Composed 3 Mato Grosso detail rows, with '+(rows.length - modified.size)+' peers unchanged');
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
