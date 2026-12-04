import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [input, out] = process.argv.slice(2);
const repo = 'rwmqx7dwb5-arch/IntMap';
const donor = 'f94dc46d6dfd7bbc6869a00efd48f7577d653aa05b22ac6097111ccd6df7dfaf';
const gh = (...args) => execFileSync('gh', [...args, '--repo', repo], { encoding: 'utf8' }).trim();

async function describe(body) {
  let bytes = 0;
  const hash = createHash('sha256');
  for await (const chunk of body) { bytes += chunk.byteLength; hash.update(chunk); }
  return { sha256: hash.digest('hex'), bytes };
}

for (const base of ['loans', 'east']) {
  const root = join(input, base);
  const receipt = JSON.parse(readFileSync(join(root, 'receipt.json')));
  const approved = JSON.parse(readFileSync(join('cloud-input', base + '-detail-pin.json')));
  assert.equal(receipt.version, 1);
  assert.equal(receipt.scope, '__HISTADMSURVEY');
  assert.deepEqual(receipt.base, approved.result);
  assert.equal(receipt.donor.directory.sha256, donor);
  assert.match(receipt.result.sha256, /^[a-f0-9]{64}$/u);
  const short = receipt.result.sha256.slice(0, 12);
  const { tag, asset, sha256, bytes } = receipt.release;
  assert.equal(tag, 'data-border-detail-' + short);
  assert.equal(asset, 'border-detail-' + short + '.tar.gz');
  const archive = join(root, asset);
  const expected = { sha256, bytes };
  if (receipt.status === 'packed') assert.deepEqual(await describe(createReadStream(archive)), expected);

  const found = spawnSync('gh', ['release', 'view', tag, '--repo', repo, '--json', 'assets'], { encoding: 'utf8' });
  if (found.status !== 0) {
    assert.match(found.stderr, /release not found/iu);
    assert.ok(existsSync(archive));
    gh('release', 'create', tag, archive, '--prerelease', '--latest=false', '--title', 'data: border-detail ' + short,
      '--notes', [
        'IntMap precision boundary data stored outside Git.',
        'Content SHA-256: ' + receipt.result.sha256,
        'Asset SHA-256: ' + sha256,
        'Source: Developer build ' + process.env.GITHUB_RUN_ID + ', open survey precision of main 5ae7f0c12.',
      ].join('\n'));
  } else {
    const current = JSON.parse(found.stdout).assets.find(row => row.name === asset);
    if (!current) {
      assert.ok(existsSync(archive));
      gh('release', 'upload', tag, archive);
    } else {
      assert.equal(current.size, bytes);
      if (current.digest) assert.equal(current.digest, 'sha256:' + sha256);
    }
  }
  const url = 'https://github.com/' + repo + '/releases/download/' + tag + '/' + asset;
  const publicData = await fetch(url, { signal: AbortSignal.timeout(240_000) });
  assert.ok(publicData.ok && publicData.body, url + ' returned HTTP ' + publicData.status);
  assert.deepEqual(await describe(publicData.body), expected, 'public archive differs from its verified build');
  const verified = { ...receipt, url, revision: process.env.GITHUB_SHA, request: process.env.REQUEST };
  writeFileSync(join(out, base + '.json'), JSON.stringify(verified, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ name: base, result: receipt.result, release: receipt.release, url }));
}
