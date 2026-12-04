import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const [input, output] = process.argv.slice(2);
const repo = 'rwmqx7dwb5-arch/IntMap';
const tag = 'data-border-detail-2d2f772daaa5';
const asset = 'border-detail-2d2f772daaa5.tar.gz';
const sha256 = '2d2f772daaa529d27d2cbb39fbaf585a22317ed8b8c528e1d4fcd610513e8245';
const receipt = JSON.parse(readFileSync(path.join(input, 'receipt.json'), 'utf8'));
assert.equal(receipt.version, 1);
assert.equal(receipt.revision, '29f26f638c4aaa237787f37adfb74de5a37cef60');
assert.equal(receipt.request, 'a5b78e8c0d5d8771ff0ece12');
assert.equal(receipt.base, 'ec07e2d7e4e3bae25b888a95671229267219e054390d62914edf862cff97eab9');
assert.equal(receipt.transfer, '686dba98e2c2493ab730a87fb2b6b1253c7f64761809de6ade88457ad8a2312b');
assert.deepEqual(receipt.result, { sha256, files: 9927, bytes: 897414392 });
assert.equal(receipt.release.tag, tag);
assert.equal(receipt.release.asset, asset);
assert.equal(receipt.release.sha256, '797aa8c08a857b3dd865881a264878bc186684e70b3a6ffab8037db19d241d91');
assert.equal(receipt.release.bytes, 234703946);

async function digest(body) {
  const hash = createHash('sha256');
  let bytes = 0;
  for await (const chunk of body) {
    bytes += chunk.byteLength;
    hash.update(chunk);
  }
  return { sha256: hash.digest('hex'), bytes };
}

const archive = path.join(input, asset);
const expected = { sha256: receipt.release.sha256, bytes: receipt.release.bytes };
assert.equal(statSync(archive).size, expected.bytes);
assert.deepEqual(await digest(createReadStream(archive)), expected);

const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' }).trim();
const found = spawnSync('gh', ['release', 'view', tag, '--repo', repo, '--json', 'tagName'], { encoding: 'utf8' });
if (found.status !== 0) {
  assert.match(found.stderr, /release not found/i);
  gh('release', 'create', tag, archive, '--repo', repo, '--prerelease', '--latest=false',
    '--title', 'data: border-detail 2d2f772daaa5',
    '--notes', [
      'Dataset data/border-detail for IntMap, outside git.',
      'Content SHA-256: ' + sha256,
      '9,927 files, 897,414,392 bytes.',
      'Asset SHA-256: ' + expected.sha256,
      'Source: Developer build 47369725239. Built by scripts/build-border-detail.mjs.',
    ].join('\n'));
}

const url = 'https://github.com/' + repo + '/releases/download/' + tag + '/' + asset;
const response = await fetch(url, { signal: AbortSignal.timeout(240_000) });
assert.ok(response.ok && response.body, 'Published archive unavailable (HTTP ' + response.status + ')');
assert.deepEqual(await digest(response.body), expected, 'Published archive bytes do not match the build');
mkdirSync(output);
writeFileSync(path.join(output, 'receipt.json'), JSON.stringify({ ...receipt, url }, null, 2) + '\n', { flag: 'wx' });
