import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const [input, output] = process.argv.slice(2);
const repo = 'rwmqx7dwb5-arch/IntMap';
const tag = 'data-border-detail-ec07e2d7e4e3';
const asset = 'border-detail-ec07e2d7e4e3.tar.gz';
const sha256 = 'ec07e2d7e4e3bae25b888a95671229267219e054390d62914edf862cff97eab9';
const receipt = JSON.parse(readFileSync(path.join(input, 'receipt.json'), 'utf8'));
assert.equal(receipt.version, 1);
assert.equal(receipt.revision, '8a277acd5f26b13ba169a87f49113ff34c712fa4');
assert.equal(receipt.request, 'c5514f90ef1871f0f75efc09');
assert.equal(receipt.base, '013bf24466684662d52ab6a6e3eee083b7a2e3f7f88cdc2983780cd7422544b2');
assert.equal(receipt.transfer, 'be2c615d2262d455c23ae3255df808a5afe0e55d58ca63e961704b2d928789fc');
assert.deepEqual(receipt.result, { sha256, files: 9719, bytes: 860550458 });
assert.equal(receipt.release.tag, tag);
assert.equal(receipt.release.asset, asset);
assert.match(receipt.release.sha256, /^[a-f0-9]{64}$/);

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
    '--title', 'data: border-detail ec07e2d7e4e3',
    '--notes', [
      'Dataset data/border-detail for IntMap, outside git.',
      'Content SHA-256: ' + sha256,
      '9,719 files, 860,550,458 bytes.',
      'Asset SHA-256: ' + expected.sha256,
      'Source: Developer build 47367122104. Built by scripts/build-border-detail.mjs.',
    ].join('\n'));
}

const url = 'https://github.com/' + repo + '/releases/download/' + tag + '/' + asset;
const response = await fetch(url, { signal: AbortSignal.timeout(240_000) });
assert.ok(response.ok && response.body, 'Published archive unavailable (HTTP ' + response.status + ')');
assert.deepEqual(await digest(response.body), expected, 'Published archive bytes do not match the build');
mkdirSync(output);
writeFileSync(path.join(output, 'receipt.json'), JSON.stringify({ ...receipt, url }, null, 2) + '\n', { flag: 'wx' });
