import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const [input, output] = process.argv.slice(2);
const repo = 'rwmqx7dwb5-arch/IntMap';
const tag = 'data-border-detail-5a9c16a4daf4';
const asset = 'border-detail-5a9c16a4daf4.tar.gz';
const sha256 = '5a9c16a4daf4564b0a74044a565436c25a4d0dbb3d4097c407cb8ce3bc687717';
const receipt = JSON.parse(readFileSync(path.join(input, 'receipt.json'), 'utf8'));
assert.equal(receipt.version, 1);
assert.equal(receipt.revision, '5d0f0db6e744a2a85297aa81e35ff84487676469');
assert.equal(receipt.request, 'f4455c4366919b79a7781f61');
assert.equal(receipt.inputContractSha256, 'a43d803d9bddbe69d10bc3f55997f2120c500b9576d0612a9301d7eba34ff869');
assert.equal(receipt.fill.indexSha256, 'c5b5aeadf8373c3fc62029d3dedd50a1a29def5f2e5348f936e41d9f46e5eef0');
assert.deepEqual(receipt.result, { sha256, files: 10365, bytes: 903972654 });
assert.equal(receipt.release.tag, tag);
assert.equal(receipt.release.asset, asset);
assert.equal(receipt.release.sha256, '1ef6eac8eee7bfee1789f135d86eee4e1e4774655134799719410062876b7329');
assert.equal(receipt.release.bytes, 236602529);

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
    '--title', 'data: border-detail 5a9c16a4daf4',
    '--notes', [
      'Dataset data/border-detail for IntMap, outside git.',
      'Content SHA-256: ' + sha256,
      '10,365 files, 903,972,654 bytes.',
      'Asset SHA-256: ' + expected.sha256,
      'Source: Developer build 47377793393. Reindexed from the verified historical Fill precision archive.',
    ].join('\n'));
}

const url = 'https://github.com/' + repo + '/releases/download/' + tag + '/' + asset;
const response = await fetch(url, { signal: AbortSignal.timeout(240_000) });
assert.ok(response.ok && response.body, 'Published archive unavailable (HTTP ' + response.status + ')');
assert.deepEqual(await digest(response.body), expected, 'Published archive bytes do not match the build');
mkdirSync(output);
writeFileSync(path.join(output, 'receipt.json'), JSON.stringify({ ...receipt, url }, null, 2) + '\n', { flag: 'wx' });
