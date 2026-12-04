import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { load } from 'js-yaml';
import { artifactDirectory, jobMatrix, previousBuild, reusableNames, routedDossiers, verifyReceipt } from '../scripts/heavy-job.mjs';
import { RECON_REGIONS } from '../js/border-coast.js';
import { topCountryJob, topShards } from '../scripts/histrecon/top-shards.mjs';
import { zip } from './helpers/zip.mjs';
import { checkedRows, readPinnedArchive, readPinnedRows, repackedShapefileDigest } from '../scripts/histrecon/source-cache.mjs';

test('the developer build requests each configured reconstruction region exactly once', () => {
  const jobs = jobMatrix('hist-recon');
  const shards = topShards();
  assert.deepEqual(jobs, [...RECON_REGIONS.map(region => 'hist-recon-region-' + region), ...shards.map(part => part.name)]);
  const countries = shards.flatMap(part => part.countries);
  assert.equal(new Set(countries).size, countries.length);
  assert.deepEqual(jobMatrix(shards[0].name), [shards[0].name]);
  assert.equal(new Set(jobs).size, jobs.length);
  assert.deepEqual(jobMatrix('hist-clio'), ['hist-clio']);
  assert.throws(() => jobMatrix('hist-recon-region-../../elsewhere'), /Available builds/);
});

test('a regional fingerprint includes dossiers delivered from outside its directory', async (t) => {
  const cwd = await mkdtemp(join(tmpdir(), 'histrecon-routes-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const git = (args, input) => execFileSync('git', args, { cwd, input, encoding: 'utf8' }).trim();
  git(['init', '--quiet']);
  const routed = 'scripts/histrecon/dossiers/ABC.json';
  const other = 'scripts/histrecon/dossiers/local/DEF.json';
  const records = [[routed, '{"units":[{"spans":[{"\\u0064elivery":"north"}]}]}'], [other, '{"units":[{"spans":[]}]}']];
  const tree = records.map(([file, json]) => '100644 blob ' + git(['hash-object', '-w', '--stdin'], json) + '\t' + file).join('\n');
  assert.deepEqual([...routedDossiers('north', tree, cwd)], [routed]);
  assert.deepEqual([...routedDossiers('south', tree, cwd)], []);
});

test('standalone developer builds use one worker and aggregate builds still validate reuse', async () => {
  const { jobs } = load(await readFile(new URL('../.github/workflows/developer-build.yml', import.meta.url), 'utf8'));
  assert.equal(jobs.plan.if, "${{ inputs.job == 'hist-recon' || inputs.reuse_run != '' }}");
  assert.match(jobs.plan.steps.at(-1).run, /\[\[ "\$JOB" == hist-recon \]\]/);
  assert.match(jobs.build.if, /!cancelled\(\).*inputs\.reuse_run == '' && needs\.plan\.result == 'skipped'/s);
  assert.match(jobs.build.strategy.matrix.build, /needs\.plan\.outputs\.builds \|\| format\('\[\{0\}\]', toJSON\(inputs\.job\)\)/);
  assert.equal(jobs.build.strategy['max-parallel'], 3);
  assert.match(jobs.assemble.if, /inputs\.job == 'hist-recon' && needs\.plan\.result == 'success'/);
});

test('a targeted reconstruction is limited to the requested countries', () => {
  const [first, second] = topShards().flatMap(part => part.countries).sort();
  const name = 'hist-recon-country-' + first + '-' + second;
  assert.deepEqual(jobMatrix(name), [name]);
  assert.deepEqual(topCountryJob(name)?.countries, [first, second]);
  assert.equal(topCountryJob('hist-recon-country-' + first + '-' + first), null);
  assert.equal(topCountryJob('hist-recon-country-../../scripts'), null);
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

test('a resumed run must be from the developer workflow at the same revision', () => {
  const revision = 'a'.repeat(40);
  const request = 'b'.repeat(24);
  const run = { path: '.github/workflows/developer-build.yml', event: 'workflow_dispatch',
    head_sha: revision, display_title: 'Developer build ' + request };
  assert.equal(previousBuild(run, revision), request);
  for (const field of Object.keys(run)) {
    assert.throws(() => previousBuild({ ...run, [field]: 'different' }, revision), /not a developer build/);
  }
});

test('repacked e-Stat inputs can change write dates but no geometry or database records', () => {
  const archive = (day, record = 42, longitude = 43) => zip([
    ['layer.dbf', Buffer.from([3, 126, 12, day, record])],
    ['layer.shp', Buffer.from([longitude])],
  ]);
  const pinned = repackedShapefileDigest(archive(4));
  assert.equal(repackedShapefileDigest(archive(5)), pinned);
  assert.notEqual(repackedShapefileDigest(archive(5, 43)), pinned);
  assert.notEqual(repackedShapefileDigest(archive(5, 42, 44)), pinned);
});

test('earlier outputs are reused only outside declared changed source scopes', () => {
  const shards = [{ name: 'japan', countries: ['JPN'] }, { name: 'india', countries: ['IND'] }];
  const assets = ['scripts/histrecon/estat-koaza.mjs', '.github/workflows/developer-build.yml'];
  assert.deepEqual([...reusableNames(assets, shards, ['regional'])], ['india', 'hist-recon-region-regional']);
  assert.deepEqual([...reusableNames([...assets, 'data-assets.json'], shards, ['regional'])], []);
});

test('a single flat artifact and artifacts grouped by job both resolve', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'histrecon-parts-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  assert.equal(artifactDirectory(root, 'job'), root);
  const nested = join(root, 'job');
  await mkdir(nested);
  await writeFile(join(nested, 'receipt.json'), '{}');
  assert.equal(artifactDirectory(root, 'job'), nested);
});
