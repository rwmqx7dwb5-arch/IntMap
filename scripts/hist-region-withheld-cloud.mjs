import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const [configPath, output] = process.argv.slice(2);
const { seed, replacement } = JSON.parse(readFileSync(configPath, 'utf8'));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
function read({ path, digest, compressed = false }) {
  const source = readFileSync(path);
  const raw = compressed ? gunzipSync(source) : source;
  assert.equal(sha256(raw), digest, path);
  return JSON.parse(raw);
}
assert.deepEqual(seed.map(s => s.name), [
  'recon-withheld.top-level.json',
  'recon-withheld.east-asia.json',
  'recon-withheld.sasia-oceania.json',
]);
const seedParts = seed.map(read);
const keys = new Set(replacement.flatMap(part => part.keys));
assert.equal(keys.size, replacement.reduce((n, part) => n + part.keys.length, 0));
const replacements = replacement.map(part => {
  const own = new Set(part.keys);
  const portion = read(part);
  assert.ok(portion.units.every(unit => own.has(unit.key)), part.path);
  return portion;
});
const accepted = seedParts.flatMap((part, index) => part.units.filter(unit => {
  if (index !== 0) assert.ok(!keys.has(unit.key), 'Scoped top-level input collided with a region');
  return !keys.has(unit.key);
}));
const units = [...accepted, ...replacements.flatMap(part => part.units)];
const all = [...seedParts, ...replacements];
for (const part of all) {
  assert.equal(part.decimals, seedParts[0].decimals, 'Withheld polygon precision');
  assert.equal(part.tolerance, seedParts[0].tolerance, 'Withheld polygon tolerance');
}
units.sort((a, b) => a.s - b.s || cmp(a.key, b.key));
for (const unit of units) assert.ok(Number.isInteger(unit.s) && unit.s < unit.e && unit.key && unit.polys.length);
const materialized = {
  ...seedParts[0], built: all.map(part => part.built).sort().at(-1),
  parts: seed.map(part => part.name), units,
};
writeFileSync(output, JSON.stringify(materialized) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ kept: accepted.length, replaced: replacements.map((part, i) => ({
  keys: replacement[i].keys, windows: part.units.length,
})), total: units.length }));
