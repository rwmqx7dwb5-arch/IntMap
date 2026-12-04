import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [country, out] = process.argv.slice(2);
assert.ok(['FRA', 'CHL', 'COL'].includes(country));
const detail = 'data/border-detail';
const indexName = 'index-hist-admin-recon.json';
const global = '__HISTADMRECON';
const read = (name) => readFileSync(name, 'utf8');
const hash = (name) => createHash('sha256').update(readFileSync(name)).digest('hex');
const reconstructionPath = join(out, 'reconstruction.js');
const body = read(reconstructionPath);
const reconstruction = JSON.parse(body.slice(body.indexOf('=') + 1, body.lastIndexOf(';')));
assert.ok(reconstruction.feats.length > 0);
assert.ok(reconstruction.feats.every(row => row[12] === country));
const index = JSON.parse(read(join(detail, indexName)));
assert.equal(index.stats[global].records, reconstruction.feats.length);
const entries = index.sets[global];
const retained = reconstruction.feats.flatMap((row, order) => entries[order] ? [] : [[row[10], row[11], row[3], row[4]]]);
const paths = Object.values(entries).flatMap(([, parts]) => parts.map(([name]) => name));
const output = join(out, 'detail');
mkdirSync(output);
const assets = {};
for (const name of [indexName, ...new Set(paths.sort())]) {
  assert.match(name, /^(index-hist-admin-recon|hist-admin-recon-[a-f0-9]{16})\.json$/);
  const from = join(detail, name);
  copyFileSync(from, join(output, name));
  assets[name] = hash(from);
}
const receipt = {
  country,
  revision: process.env.GITHUB_SHA,
  inputs: Object.fromEntries(['reconstruction.js', 'withheld.json', 'report.json'].map(name => [name, hash(join(out, name))])),
  stats: index.stats[global],
  retained,
  assets,
};
writeFileSync(join(out, 'receipt.json'), JSON.stringify(receipt, null, 2) + '\n');
console.log(JSON.stringify({ country, ...receipt.stats, retained }));
