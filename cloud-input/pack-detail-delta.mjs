import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [checkoutPath, deltaPath, outputPath, transferSha256] = process.argv.slice(2);
assert.ok(checkoutPath && deltaPath && outputPath && /^[a-f0-9]{64}$/.test(transferSha256 ?? ''),
  'Usage: node pack-detail-delta.mjs <checkout> <verified delta directory> <new scratch directory> <manifest SHA-256>');
const root = path.resolve(checkoutPath);
const delta = path.resolve(deltaPath);
const output = path.resolve(outputPath);
const { GITHUB_SHA: revision, REQUEST: request } = process.env;
assert.match(revision ?? '', /^[0-9a-f]{40}$/);
assert.match(request ?? '', /^[0-9a-f]{24}$/);
const { digestOf, filesUnder, packSet, readManifest } = await import(
  pathToFileURL(path.join(root, 'scripts/data-assets.mjs')).href);
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

const definitionBytes = readFileSync(path.join(delta, 'scope-delta.json'));
assert.equal(sha256(definitionBytes), transferSha256, 'Received another scope delta');
const definition = JSON.parse(definitionBytes);
const original = readManifest(root).sets['border-detail'];
assert.equal(original.sha256, definition.base.sha256, 'The commit declares a different immutable input archive');
assert.equal(original.files, definition.base.files, 'The commit declares a different input file count');
const source = path.join(root, original.path);
assert.deepEqual(digestOf(source, 'dir'), {
  sha256: original.sha256, files: original.files, bytes: original.bytes,
}, 'The mounted base does not match the release manifest');
assert.equal(definition.removed.length, 0, 'This overlay contract includes only additions and index replacements');

const changes = new Map();
for (const { name, from, to, bytes } of definition.operations) {
  assert.match(name, /^(?:index(?:-hist-admin-recon)?|hist-admin-recon-[a-f0-9]{16})\.json$/);
  assert.ok(!changes.has(name), 'Duplicate overlay ' + name);
  assert.match(to, /^[a-f0-9]{64}$/);
  const prior = path.join(source, name);
  assert.equal(existsSync(prior), from !== null, 'Invalid action for ' + name);
  if (from !== null) assert.equal(sha256(readFileSync(prior)), from, 'Changed prior file ' + name);
  const candidate = path.join(delta, name);
  const stored = readFileSync(candidate);
  assert.equal(stored.length, bytes, 'Truncated overlay ' + name);
  assert.equal(sha256(stored), to, 'Altered overlay ' + name);
  changes.set(name, candidate);
}

mkdirSync(output);
const staged = mkdtempSync(path.join(path.dirname(output), 'border-detail-stage-'));
const names = new Set([...filesUnder(source), ...changes.keys()]);
for (const name of names) {
  const file = path.join(staged, name);
  mkdirSync(path.dirname(file), { recursive: true });
  copyFileSync(changes.get(name) ?? path.join(source, name), file);
}
const result = digestOf(staged, 'dir');
assert.deepEqual(result, definition.result, 'Assembled directory differs from the reviewed candidate');
const assetName = 'border-detail-' + result.sha256.slice(0, 12) + '.tar.gz';
const archive = await packSet(staged, original, path.join(output, assetName));
writeFileSync(path.join(output, 'receipt.json'), JSON.stringify({
  version: 1, revision, request, base: original.sha256, transfer: transferSha256, result,
  release: { tag: 'data-border-detail-' + result.sha256.slice(0, 12), asset: assetName, ...archive },
}, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({result, archive}));
