import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { jobMatrix, verifyReceipt } from '../scripts/heavy-job.mjs';
import { RECON_REGIONS } from '../js/border-coast.js';
import { checkedRows, readPinnedArchive, readPinnedRows } from '../scripts/histrecon/source-cache.mjs';

test('the developer build requests each configured reconstruction region exactly once', () => {
  const jobs = jobMatrix('hist-recon');
  assert.deepEqual(jobs, ['top-level', ...RECON_REGIONS].map(region => 'hist-recon-region-' + region));
  assert.equal(new Set(jobs).size, jobs.length);
  assert.deepEqual(jobMatrix('hist-clio'), ['hist-clio']);
  assert.throws(() => jobMatrix('hist-recon-region-../../elsewhere'), /Available builds/);
});

test('an artifact must describe the requested job, exact inputs and unchanged patch', () => {
  const inputs = { revision: 'a'.repeat(40), dataManifest: 'manifest', packageLock: 'lock' };
  const patch = Buffer.from('diff');
  const checksum = createHash('sha256').update(patch).digest('hex');
  const receipt = { version: 1, name: 'hist-recon', request: 'request', ...inputs, patchSha256: checksum };
  assert.equal(verifyReceipt(receipt, 'hist-recon', 'request', inputs, patch), true);
  for (const property of Object.keys(inputs)) {
    assert.equal(verifyReceipt({ ...receipt, [property]: 'different' }, 'hist-recon', 'request', inputs, patch), false);
  }
  assert.equal(verifyReceipt(receipt, 'hist-recon', 'wrong-request', inputs, patch), false);
  assert.equal(verifyReceipt(receipt, 'hist-recon', 'request', inputs, Buffer.from('different')), false);
});

test('historical snapshots reject modified rows even when their claimed hash is unchanged', async () => {
  const rows = [{ id: 'A', polys: [] }];
  const sha256 = createHash('sha256').update(JSON.stringify(rows)).digest('hex');
  const snapshot = { sha256, rows };
  assert.equal(checkedRows(snapshot, sha256), snapshot);
  const fetcher = async url => {
    assert.ok(url.endsWith(sha256 + '.json.gz'));
    return new Response(gzipSync(JSON.stringify(snapshot)));
  };
  assert.deepEqual(await readPinnedRows(sha256, fetcher), snapshot);
  assert.throws(() => checkedRows({ ...snapshot, rows: [] }, sha256), /does not match/);
  assert.equal(await readPinnedRows(sha256, async () => new Response(null, { status: 404 })), null);
});

test('archive cache retries a temporary response and stores only verified bytes', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'histrecon-archive-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'source.zip');
  const url = 'https://example.invalid/source.zip';
  const bytes = Buffer.from('pinned source bytes');
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  await writeFile(file, 'damaged cache');
  let requests = 0;
  const fetchImpl = async () => ++requests === 1 ? new Response(null, { status: 502 }) : new Response(bytes);
  assert.deepEqual(await readPinnedArchive(file, url, sha256, { fetchImpl, backoffMs: 0, log() {} }), bytes);
  assert.equal(requests, 2);
  assert.deepEqual(await readFile(file), bytes);
  assert.deepEqual(await readPinnedArchive(file, url, sha256, { fetchImpl }), bytes);
  assert.equal(requests, 2);
  await assert.rejects(
    readPinnedArchive(join(dir, 'changed.zip'), url, sha256, { fetchImpl: async () => new Response('changed') }),
    /does not match pinned SHA-256/,
  );
  await assert.rejects(readFile(join(dir, 'changed.zip')), { code: 'ENOENT' });
});
