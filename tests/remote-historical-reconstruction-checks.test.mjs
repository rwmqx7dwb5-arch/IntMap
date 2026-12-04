import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { jobMatrix, verifyReceipt } from '../scripts/heavy-job.mjs';
import { RECON_REGIONS } from '../js/border-coast.js';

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
