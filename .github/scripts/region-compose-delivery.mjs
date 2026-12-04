import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  copyFileSync, createReadStream, lstatSync, mkdirSync, mkdtempSync, readFileSync,
  readdirSync, rmSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { check as checkDetail } from '../../scripts/build-border-detail.mjs';
import { inlandKmFor, markRing, water } from '../../scripts/build-border-coast.mjs';
import { digestOf, filesUnder, packSet, pull, readManifest, requireData, storeFromArchive } from '../../scripts/data-assets.mjs';

const OLD_BASE = '5702b8d6b41cd44835e3b5594965d8c46d6e44a6';
const MAIN_BASE = '5ae7f0c120e8c86c600bef040eb634b66cb226ba';
const DERIVATION = '19ad89418eb526320a1f2008206c38b234366273';
const SOURCE_REVISION = 'ca296e24fc3cbabf1ab13e5fdb27531dc4c0de19';
const SOURCE_REQUEST = 'ca296e24fc3cbabf1ab13e5f';
const DONOR_RUN = 47386541930;
const MANIFEST = 'data-assets.json';
const TOP = 'data/hist-admin-recon.js';
const LOCK = 'scripts/histrecon/atoms/catalogue-lock.json';
const FILL = 'data/hist-admin-fill.js';
const COAST = 'data/border-coast.js';
const SURVEY = 'data/hist-admin-surveys.js';
const DETAIL = 'border-detail';
const TOP_GLOBAL = '__HISTADMRECON';
const TOP_SET = 'histadmrecon';
const TOP_INDEX = 'index-hist-admin-recon.json';
const TOP_FRAGMENT = /^hist-admin-recon-[a-f0-9]{16}\.json$/u;
const ROW_COUNT = 4642;
const SHA256 = /^[a-f0-9]{64}$/u;
const COMPOSE_OUTPUTS = new Set([MANIFEST, TOP, LOCK, COAST]);
const DONOR_OUTPUTS = new Set([
  ...COMPOSE_OUTPUTS, FILL, 'data/hist-admin-continuity.json', 'data/hist-courses.js',
  'data/border-provenance-gaps.json', 'data/hist-fidelity.json', 'data/hist-continuity.json',
  'data/hist-coverage-holes.json', 'data/hist-claims.json', 'data/data-facts.json',
  'data/governance-ledger.json', 'scripts/hist-region-cover-ledger.json',
  'scripts/hist-not-drawn-loans.json',
]);

const git = (args, env = process.env) => execFileSync('git', args, { env, maxBuffer: 128 * 1024 * 1024 });
const gitText = (...args) => git(args).toString('utf8').trim();
const fromGit = (ref, path) => git(['show', ref + ':' + path]);
const sha = value => createHash('sha256').update(value).digest('hex');
const json = path => JSON.parse(readFileSync(path, 'utf8'));
const writeJson = (path, value) => writeFileSync(path, JSON.stringify(value, null, 2) + '\n');
const nulList = bytes => bytes.toString('utf8').split('\0').filter(Boolean);

function bundle(bytes, global) {
  const text = bytes.toString('utf8');
  const prefix = 'window.' + global + '=';
  assert.ok(text.startsWith(prefix) && text.trimEnd().endsWith(';'), 'Unexpected bundle ' + global);
  return JSON.parse(text.slice(prefix.length, text.lastIndexOf(';')));
}

function confirmFillGeometry(before, candidate) {
  const { built: mainBuilt, feats: mainRows, rings: mainRings, ...mainFields } = bundle(before, '__HISTADMFILL');
  const { built: donorBuilt, feats: donorRows, rings: donorRings, ...donorFields } = bundle(candidate, '__HISTADMFILL');
  assert.equal(donorRows.length, mainRows.length, 'The old fill has a different row count');
  const rowFields = ['display name', 'level', 'start year', 'start month', 'start day',
    'end year', 'end month', 'end day', 'geometry', 'localized names', 'unit ID', 'country'];
  const columnChanges = new Map();
  let rowsWithMetadataDifferences = 0;

  const coordinates = (row, rings) => row[8].map(poly => poly.map(index => {
    assert.ok(Array.isArray(rings[index]), 'Missing fill ring ' + index);
    return rings[index];
  }));
  for (const [index, row] of mainRows.entries()) {
    const donor = donorRows[index];
    const identity = [row[10], row[11], row[1]];
    const donorIdentity = [donor[10], donor[11], donor[1]];
    assert.deepEqual(donorIdentity, identity, 'Fill identity, level or row order changed at index ' + index);
    if (!isDeepStrictEqual(coordinates(row, mainRings), coordinates(donor, donorRings))) {
      throw new Error('Fill coordinates changed at row ' + index + ' (' + identity.join(', ') + ')');
    }
    let changed = false;
    for (let column = 0; column < Math.max(row.length, donor.length); column++) {
      if ([1, 8, 10, 11].includes(column) || isDeepStrictEqual(row[column], donor[column])) continue;
      columnChanges.set(column, (columnChanges.get(column) ?? 0) + 1);
      changed = true;
    }
    if (changed) rowsWithMetadataDifferences++;
  }

  const fieldChanges = [];
  for (const field of new Set([...Object.keys(mainFields), ...Object.keys(donorFields)])) {
    const main = mainFields[field], donor = donorFields[field];
    if (isDeepStrictEqual(main, donor)) continue;
    const entries = value => value && typeof value === 'object' ? value : {};
    const mainEntries = entries(main), donorEntries = entries(donor);
    const keys = [...new Set([...Object.keys(mainEntries), ...Object.keys(donorEntries)])];
    const differences = keys.length
      ? keys.filter(key => !isDeepStrictEqual(mainEntries[key], donorEntries[key])).length
      : 1;
    fieldChanges.push({ field, differences });
  }
  return {
    source: 'latest main', sha256: sha(before), mainBuilt, donorBuilt, rows: mainRows.length,
    mainRingPool: mainRings.length, donorRingPool: donorRings.length, rowsWithMetadataDifferences,
    rowColumns: [...columnChanges].sort(([a], [b]) => a - b).map(([column, rows]) =>
      ({ column, field: rowFields[column] ?? 'auxiliary field', rows })),
    bundleFields: fieldChanges,
  };
}

function patchedFiles(inbox, temp, receipt) {
  const path = join(inbox, 'result.patch');
  const patch = readFileSync(path);
  assert.equal(sha(patch), receipt.patchSha256, 'Wrong checkpoint patch digest');
  const env = { ...process.env, GIT_INDEX_FILE: join(temp, 'donor.index') };
  git(['read-tree', DERIVATION], env);
  const paths = nulList(git(['apply', '--numstat', '-z', path], env)).map(row => row.split('\t')[2]);
  assert.ok(paths.includes(MANIFEST) && paths.includes(COAST) && new Set(paths).size === paths.length);
  assert.ok(paths.every(name => DONOR_OUTPUTS.has(name)), 'Unexpected output in the donor patch');
  assert.deepEqual([...paths].sort(), [...receipt.paths].sort(), 'The donor receipt and patch disagree');
  git(['apply', '--check', '--cached', path], env);
  git(['apply', '--cached', path], env);
  const statuses = nulList(git(['diff', '--cached', '--name-status', '--no-renames', '-z', DERIVATION], env));
  assert.deepEqual(statuses.filter((_, n) => n % 2 === 0), paths.map(() => 'M'));
  assert.deepEqual(statuses.filter((_, n) => n % 2 === 1).sort(), [...paths].sort());
  return name => git(['show', ':' + name], env);
}

async function verifyArchive(inbox, donorManifest, receipt) {
  const set = donorManifest.sets[DETAIL];
  const { sha256, files, bytes, release } = set;
  assert.match(sha256, SHA256);
  assert.match(release.sha256, SHA256);
  assert.deepEqual(receipt.asset.content, { sha256, files, bytes });
  assert.deepEqual(receipt.asset.release, release);
  assert.equal(files, receipt.assetFiles);
  const suffix = sha256.slice(0, 12);
  assert.equal(release.tag, 'data-border-detail-' + suffix);
  assert.equal(release.asset, 'border-detail-' + suffix + '.tar.gz');
  assert.deepEqual(readdirSync(join(inbox, 'asset')), [release.asset]);
  const archive = join(inbox, 'asset', release.asset);
  const stat = lstatSync(archive);
  assert.ok(stat.isFile() && stat.size === release.bytes, 'Wrong checkpoint archive size');
  const digest = createHash('sha256');
  for await (const bytes of createReadStream(archive)) digest.update(bytes);
  assert.equal(digest.digest('hex'), release.sha256, 'Wrong checkpoint archive digest');
  return { set, archive };
}

function markTop(donor, current, top) {
  const from = bundle(donor, '__IMBCOAST');
  const keep = bundle(current, '__IMBCOAST');
  for (const key of ['v', 'authority', 'inlandKm', 'sampleKm', 'means']) assert.deepEqual(from[key], keep[key], key);
  const mark = from.sets[TOP_SET];
  assert.equal(mark.file, TOP);
  assert.equal(mark.global, TOP_GLOBAL);
  assert.equal(mark.rings, top.rings.length);
  assert.equal(mark.draw.length, top.rings.length);
  assert.equal(mark.inlandKm ?? from.inlandKm, inlandKmFor(TOP_GLOBAL));
  const sea = water();
  const band = inlandKmFor(TOP_GLOBAL);
  for (const [i, ring] of top.rings.entries()) {
    assert.deepEqual(mark.draw[i], markRing(sea, ring, band), 'Wrong H coast mark in ring ' + i);
  }
  keep.sets[TOP_SET] = mark;
  return { content: 'window.__IMBCOAST=' + JSON.stringify(keep) + ';\n', rings: mark.rings };
}

function preservedDigest(dir) {
  const files = filesUnder(dir).filter(name => name !== TOP_INDEX && !TOP_FRAGMENT.test(name));
  const digest = createHash('sha256');
  for (const name of files) digest.update(name + '\0' + sha(readFileSync(join(dir, name))) + '\n');
  return { files: files.length, sha256: digest.digest('hex') };
}

function spliceTopDetail(donor, target) {
  for (const dir of [donor, target]) assert.equal(json(join(dir, 'index.json')).external[TOP_GLOBAL], TOP_INDEX);
  const sourceIndex = json(join(donor, TOP_INDEX));
  assert.equal(sourceIndex.global, TOP_GLOBAL);
  const entries = Object.values(sourceIndex.sets[TOP_GLOBAL]);
  const stats = sourceIndex.stats[TOP_GLOBAL];
  assert.equal(stats.records, ROW_COUNT);
  assert.equal(stats.refined, entries.length);
  assert.equal(stats.retained, ROW_COUNT - entries.length);
  const files = new Set(entries.flatMap(entry => entry[1].map(fragment => fragment[0])));
  assert.ok(files.size && [...files].every(name => TOP_FRAGMENT.test(name)));
  assert.equal(files.size, stats.chunks);
  const preserved = preservedDigest(target);
  for (const name of readdirSync(target)) {
    if (TOP_FRAGMENT.test(name) && !files.has(name)) unlinkSync(join(target, name));
  }
  for (const name of [TOP_INDEX, ...files]) copyFileSync(join(donor, name), join(target, name));
  assert.deepEqual(preservedDigest(target), preserved, 'A non-H detail file changed');
  return { ...preserved, hFragments: files.size, hRefined: entries.length };
}

async function compose(inbox, out, revision, temp) {
  assert.match(revision, /^[a-f0-9]{40}$/u);
  assert.equal(gitText('rev-parse', 'HEAD'), revision, 'Wrong runner checkout');
  assert.equal(gitText('status', '--porcelain=v1', '--untracked-files=no'), '', 'Tracked checkout has changes');
  assert.equal(gitText('ls-remote', '--exit-code', 'origin', 'refs/heads/main').split(/\s+/u)[0], MAIN_BASE);
  assert.equal(gitText('merge-base', DERIVATION, MAIN_BASE), OLD_BASE);
  git(['merge-base', '--is-ancestor', SOURCE_REVISION, DERIVATION]);
  git(['merge-base', '--is-ancestor', MAIN_BASE, revision]);
  git(['merge-base', '--is-ancestor', DERIVATION, revision]);

  const receipt = json(join(inbox, 'receipt.json'));
  assert.equal(receipt.derivationRevision, DERIVATION);
  const input = receipt.input;
  assert.equal(input.version, 1);
  assert.equal(input.name, 'hist-recon-scoped');
  assert.equal(input.revision, SOURCE_REVISION);
  assert.equal(input.request, SOURCE_REQUEST);
  assert.equal(input.dataManifest, sha(fromGit(SOURCE_REVISION, MANIFEST)));
  assert.equal(input.packageLock, sha(fromGit(SOURCE_REVISION, 'package-lock.json')));
  assert.match(input.patchSha256, SHA256);
  assert.match(input.withheldSha256, SHA256);
  const patched = patchedFiles(inbox, temp, receipt);
  const donorManifest = JSON.parse(patched(MANIFEST));
  const base = readManifest();
  assert.deepEqual(base, JSON.parse(fromGit(MAIN_BASE, MANIFEST)), 'Keep the latest main asset manifest');
  const surveyHash = sha(readFileSync(SURVEY));
  assert.equal(surveyHash, sha(fromGit(MAIN_BASE, SURVEY)), 'Keep the latest main surveys');
  assert.equal(sha(readFileSync(COAST)), sha(fromGit(MAIN_BASE, COAST)), 'Keep the latest main coast marks');
  const fillHash = sha(readFileSync(FILL));
  assert.equal(fillHash, sha(fromGit(MAIN_BASE, FILL)), 'Keep the latest main fill');
  const fillProof = confirmFillGeometry(readFileSync(FILL), patched(FILL));

  const owned = new Map([TOP, LOCK].map(name => [name, patched(name)]));
  for (const [name, candidate] of owned) {
    const current = sha(readFileSync(name));
    assert.ok(current === sha(candidate) || current === sha(fromGit(DERIVATION, name)), 'H changed since the checkpoint: ' + name);
  }
  const top = bundle(owned.get(TOP), TOP_GLOBAL);
  assert.equal(top.feats.length, ROW_COUNT, 'Unexpected H top population');
  const coast = markTop(patched(COAST), readFileSync(COAST), top);
  const { set, archive } = await verifyArchive(inbox, donorManifest, receipt);
  const oldManifest = JSON.parse(fromGit(DERIVATION, MANIFEST));
  oldManifest.sets[DETAIL] = { ...oldManifest.sets[DETAIL], sha256: set.sha256, files: set.files, bytes: set.bytes, release: set.release };
  assert.deepEqual(donorManifest, oldManifest, 'The old patch changed another asset');
  const donorRoot = join(temp, 'donor');
  mkdirSync(donorRoot);
  writeJson(join(donorRoot, MANIFEST), donorManifest);
  await storeFromArchive(DETAIL, set, archive);
  assert.deepEqual(await pull(donorRoot, { only: DETAIL }), [], 'Failed to restore donor details');

  requireData(resolve('.'), base.sets[DETAIL].path);
  execFileSync(process.execPath, ['scripts/data-assets.mjs', 'materialize', DETAIL], { stdio: 'inherit' });
  const target = resolve(base.sets[DETAIL].path);
  const preservation = spliceTopDetail(join(donorRoot, set.path), target);
  for (const [name, candidate] of owned) writeFileSync(name, candidate);
  writeFileSync(COAST, coast.content);
  assert.equal(sha(readFileSync(SURVEY)), surveyHash);
  assert.equal(sha(readFileSync(FILL)), fillHash);
  checkDetail();

  const content = digestOf(target, 'dir');
  const suffix = content.sha256.slice(0, 12);
  const asset = 'border-detail-' + suffix + '.tar.gz';
  const assetDir = join(out, 'asset');
  mkdirSync(assetDir, { recursive: true });
  const packed = await packSet(target, base.sets[DETAIL], join(assetDir, asset));
  const release = { tag: 'data-border-detail-' + suffix, asset, ...packed };
  base.sets[DETAIL] = { ...base.sets[DETAIL], ...content, release };
  writeJson(MANIFEST, base);
  const paths = nulList(git(['diff', '--name-only', '-z', 'HEAD']));
  assert.ok(paths.every(path => COMPOSE_OUTPUTS.has(path)), 'Unexpected composed output');
  const result = git(['diff', '--binary', '--full-index', 'HEAD', '--', ...paths]);
  writeFileSync(join(out, 'result.patch'), result);
  writeJson(join(out, 'receipt.json'), {
    stage: 'composition', revision, mainBase: MAIN_BASE, checkpointRun: DONOR_RUN,
    checkpointRevision: DERIVATION, checkpointPatchSha256: receipt.patchSha256,
    paths, patchSha256: sha(result), asset: { content, release }, fill: fillProof,
    surveySha256: surveyHash, coastRingsVerified: coast.rings, preservation,
  });
}

const [checkpoint, output, revision] = process.argv.slice(2);
assert.ok(checkpoint && output && revision, 'Usage: region-compose-delivery.mjs <checkpoint-dir> <output-dir> <expected-head>');
const temp = mkdtempSync(join(tmpdir(), 'intmap-delivery-compose-'));
try {
  await compose(resolve(checkpoint), resolve(output), revision, temp);
} finally {
  rmSync(temp, { recursive: true, force: true });
}
