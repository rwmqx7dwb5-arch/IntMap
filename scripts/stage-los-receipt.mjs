import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [destination] = process.argv.slice(2);
const git = (...args) => execFileSync('git', args, { maxBuffer: 128 * 1024 * 1024 });
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const required = [
  'data/cshapes.js', 'data/hist-borders-late.js', 'data/hist-clio.js',
  'data/hist-eras-rest.js', 'data/hist-coast-snap.js',
];
const allowed = new Set([...required, 'data/cshapes-continuity.json', 'data/cshapes-continuity.n03-aichi.json.gz']);
const paths = git('diff', '--name-only', '-z', 'HEAD').toString().split('\0').filter(Boolean);
assert.ok(paths.every(path => allowed.has(path)) && required.every(path => paths.includes(path)), paths.join('\n'));
const files = Object.fromEntries(paths.map(path => [path, {
  prior: digest(git('show', 'HEAD:' + path)),
  result: digest(readFileSync(path)),
}]));
const { REQUEST: request, REVISION: revision, BASIS: basis } = process.env;
const patchSha256 = digest(readFileSync(join(destination, 'result.patch')));
const inputs = Object.fromEntries([
  'data-assets.json', 'package-lock.json', 'scripts/cshapes/review.json',
  'scripts/cshapes/regions.json', 'scripts/cshapes/archival-shapes/los-islands.geojson',
].map(path => [path, digest(readFileSync(path))]));
writeFileSync(join(destination, 'receipt.json'), JSON.stringify({ revision, basis, request, patchSha256, inputs, files }, null, 2) + '\n');
