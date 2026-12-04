import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync, createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const global = '__HISTADMSURVEY';
export const scopeIndex = 'index-hist-admin-surveys.json';
const overviewPath = 'data/hist-admin-surveys.js';
const scopeFragment = /^hist-admin-surveys-([a-f0-9]{16})\.json$/;
const SHA = /^[a-f0-9]{64}$/;
const rows = {
  old: {
    commit: '5702b8d6b41cd44835e3b5594965d8c46d6e44a6',
    sha256: '08aab53ded928936a975d9aabcdf50d5283e6410cf8f4a373ba0cf36fe0646de',
    count: 222,
  },
  donor: {
    commit: '5ae7f0c120e8c86c600bef040eb634b66cb226ba',
    sha256: 'f5d068678ce107b5bd83322c7262c9576f23c604da130d5cc6efc6071dc65e37',
    count: 256,
  },
};
const fixedDonor = {
  sha256: 'f94dc46d6dfd7bbc6869a00efd48f7577d653aa05b22ac6097111ccd6df7dfaf',
  files: 9795,
  bytes: 875849514,
};
const fixedDonorTar = {
  tag: 'data-border-detail-f94dc46d6dfd',
  asset: 'border-detail-f94dc46d6dfd.tar.gz',
  sha256: '11a3aac564ef79b40343aba0a156e7aa77e5322526cf98a1ae101b4f9c5ba3af',
  bytes: 230399827,
};
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const json = file => JSON.parse(readFileSync(file, 'utf8'));
const fileSpec = bytes => ({ sha256: sha(bytes), bytes: bytes.length });
const assetSpec = ({ sha256, files, bytes }) => ({ sha256, files, bytes });
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const own = name => name === scopeIndex || scopeFragment.test(name);

async function streamSpec(file) {
  const h = createHash('sha256');
  let bytes = 0;
  for await (const chunk of createReadStream(file)) {
    h.update(chunk);
    bytes += chunk.length;
  }
  return { sha256: h.digest('hex'), bytes };
}

export function describe(files) {
  const h = createHash('sha256');
  let bytes = 0;
  for (const [name, value] of [...files].sort(([a], [b]) => compare(a, b))) {
    bytes += value.bytes;
    h.update(name + '\0' + value.sha256 + '\n');
  }
  return { sha256: h.digest('hex'), files: files.size, bytes };
}

function inventory(dir, filesUnder) {
  return new Map(filesUnder(dir).map(name => [name, fileSpec(readFileSync(path.join(dir, name)))]));
}

function readOverview(repo, source) {
  const bytes = execFileSync('git', ['show', source.commit + ':' + overviewPath], { cwd: repo, maxBuffer: 32 * 1024 * 1024 });
  assert.equal(sha(bytes), source.sha256, 'git overview bytes changed at ' + source.commit);
  const raw = bytes.toString('utf8').trim();
  const wrapper = 'window.' + global + '=';
  assert.ok(raw.startsWith(wrapper) && raw.endsWith(';'), 'wrong overview wrapper');
  const overview = JSON.parse(raw.slice(wrapper.length, -1));
  assert.equal(overview.feats.length, source.count);
  return overview;
}

export function oldRowIdentities(old, donor, geometryOf) {
  const ids = data => data.feats.map(row => sha(JSON.stringify([...row.slice(0, 8), geometryOf(data, row), ...row.slice(9)])));
  const oldIds = ids(old), allIds = ids(donor), next = new Set(allIds);
  assert.equal(new Set(oldIds).size, oldIds.length, 'ambiguous prior survey identities');
  assert.equal(next.size, allIds.length, 'ambiguous donor survey identities');
  assert.ok(oldIds.every(id => next.has(id)), 'donor lost or changed an existing survey row, source or date');
  return { old: oldIds.length, added: allIds.length - oldIds.length, sha256: sha(oldIds.join('\n')) };
}

function auditTree(dir, files, loadIndex, detailAssets) {
  const root = json(path.join(dir, 'index.json'));
  assert.equal(root.external?.[global], scopeIndex, 'root does not use the canonical survey index');
  const index = loadIndex(dir);
  const expected = new Set(['index.json', ...Object.values(root.external), ...detailAssets(index)]);
  assert.deepEqual(new Set(files.keys()), expected, 'detail tree and index reference different files');
  const otherSets = Object.entries(index.sets).filter(([name]) => name !== global);
  assert.ok([...detailAssets({ sets: Object.fromEntries(otherSets) })].every(name => !own(name)),
    'another set points into the survey scope');
  return index;
}

function checkedChunk(dir, name, inventory, licence) {
  const nameHash = scopeFragment.exec(name)?.[1];
  assert.ok(nameHash, 'non-survey fragment path ' + name);
  const bytes = readFileSync(path.join(dir, name));
  assert.deepEqual(fileSpec(bytes), inventory.get(name), 'survey fragment changed after discovery: ' + name);
  const text = bytes.toString('utf8');
  assert.equal(sha(text.trimEnd()).slice(0, 16), nameHash, 'fragment has a stale content-addressed name: ' + name);
  assert.ok(bytes.length <= 512 * 1024, 'fragment is larger than 512 KiB: ' + name);
  const data = JSON.parse(text);
  assert.equal(data.licence || null, licence);
  assert.equal(data.relations, undefined, 'survey fragment carries OHM records');
  assert.ok(data.lines && data.records);
  assert.deepEqual(Object.keys(data.lines).sort(), Object.keys(data.records).sort(), 'missing line/source relation: ' + name);
  return { bytes: bytes.length, data, vertices: 0 };
}

export function auditScope(dir, inventory, index, overview, { geometryOf, geometryKey }) {
  const entries = index.sets[global], stats = index.stats[global], publisher = index.publishers[global];
  const licence = overview.licence || null;
  assert.equal(licence, null, 'unexpected restrictions on the open survey bundle');
  assert.equal(publisher.licence || null, licence);
  assert.equal(publisher.file, overviewPath);
  assert.equal(publisher.targetTolerance, 0);
  assert.equal(publisher.inlandKm, index.inlandKm);
  assert.ok(Number.isInteger(publisher.decimals));
  for (const [key, source] of Object.entries(overview.sources || {})) {
    assert.equal(publisher.sources?.[key]?.publisher, source.publisher, 'survey publisher missing ' + key);
  }
  const map = new Map();
  for (const [i, entry] of Object.entries(entries)) {
    const row = overview.feats[i];
    assert.ok(row && /^(?:0|[1-9][0-9]*)$/.test(i), 'unknown detail index row ' + i);
    assert.equal(entry[0], geometryKey(geometryOf(overview, row)), 'stale survey shape at row ' + i);
    assert.ok(Array.isArray(entry[1]), 'missing survey fragment list at row ' + i);
    if (!map.has(entry[0])) map.set(entry[0], { refs: new Set(), segments: new Set() });
    map.get(entry[0]).refs.add(JSON.stringify(row.slice(10, 12)));
  }

  const chunks = new Map();
  const seen = new Map();
  for (const [key, parts] of Object.values(entries)) for (const [name, bounds] of parts) {
    if (!chunks.has(name)) chunks.set(name, checkedChunk(dir, name, inventory, licence));
    const shard = chunks.get(name).data;
    const lines = shard.lines[key];
    assert.ok(Array.isArray(lines) && lines.length, 'no indexed lines in ' + name);
    assert.ok(map.get(key).refs.has(JSON.stringify(shard.records[key])), 'source does not name this exact shape: ' + name);
    assert.ok(bounds.length === 4 && bounds.every(Number.isFinite), 'invalid fragment bounds');
    if (!seen.has(name)) seen.set(name, new Set());
    const first = !seen.get(name).has(key);
    if (first) seen.get(name).add(key);
    for (const line of lines) {
      assert.ok(line.length >= 2, 'short line in ' + name);
      for (const [i, p] of line.entries()) {
        assert.ok(p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90 &&
          p[0] >= bounds[0] && p[1] >= bounds[1] && p[0] <= bounds[2] && p[1] <= bounds[3], 'line outside claimed bounds in ' + name);
        if (first && i) {
          const ends = [JSON.stringify(line[i - 1]), JSON.stringify(p)].sort();
          map.get(key).segments.add(ends.join('/'));
        }
      }
      if (first) chunks.get(name).vertices += line.length;
    }
  }
  for (const [name, chunk] of chunks) {
    assert.deepEqual(new Set(Object.keys(chunk.data.lines)), seen.get(name), 'unused shape in survey fragment ' + name);
  }
  const actual = {
    records: overview.feats.length, refined: Object.keys(entries).length,
    retained: overview.feats.length - Object.keys(entries).length,
    vertices: [...chunks.values()].reduce((a, c) => a + c.vertices, 0),
    bytes: [...chunks.values()].reduce((a, c) => a + c.bytes, 0),
    chunks: chunks.size,
  };
  assert.deepEqual(stats, actual, 'survey index statistics do not describe its exact content');
  assert.equal(actual.retained, 0, 'survey archive is missing an index identity');
  const files = new Map([...inventory].filter(([name]) => own(name)));
  assert.deepEqual(new Set(files.keys()), new Set([scopeIndex, ...chunks.keys()]), 'orphan or stale survey shard');
  return { files, map, stats, emptyRows: Object.values(entries).filter(([, parts]) => !parts.length).length };
}

export function preserveOldLines(base, donor) {
  let segments = 0;
  for (const [key, prev] of base.map) {
    const next = donor.map.get(key);
    assert.ok(next, 'donor lost existing overview shape key ' + key);
    for (const relation of prev.refs) {
      assert.ok(next.refs.has(relation), 'donor lost existing record identity for ' + key);
    }
    for (const edge of prev.segments) {
      assert.ok(next.segments.has(edge), 'donor lost an existing precise segment for ' + key);
      segments++;
    }
  }
  return { geometryKeys: base.map.size, uniqueGeometrySegments: segments };
}

export function plan(base, target) {
  const untouched = new Map([...base].filter(([name]) => !own(name)));
  const old = new Map([...base].filter(([name]) => own(name)));
  assert.ok(target.size && [...target.keys()].every(own), 'donor attempted a non-survey operation');
  assert.ok(old.has(scopeIndex) && target.has(scopeIndex), 'missing survey index');
  const changes = { added: [], removed: [], replaced: [] };
  for (const [name, after] of target) {
    const before = old.get(name);
    if (!before) changes.added.push({ name, after });
    else if (before.sha256 !== after.sha256) {
      assert.equal(name, scopeIndex, 'same content-addressed shard name with different bytes ' + name);
      changes.replaced.push({ name, before, after });
    }
  }
  for (const [name, before] of old) if (!target.has(name)) changes.removed.push({ name, before });
  return { untouched, changes, expected: new Map([...untouched, ...target]) };
}

function baseSpec(proofPath, approved) {
  assert.match(approved, SHA, 'expected an exact base directory SHA');
  const raw = readFileSync(proofPath);
  const doc = JSON.parse(raw);
  const definition = doc.sets?.['border-detail'] ?? doc;
  const result = assetSpec(definition.result ?? definition);
  assert.equal(result.sha256, approved, 'base receipt or manifest names another directory');
  assert.ok(Number.isSafeInteger(result.files) && result.files > 0 && Number.isSafeInteger(result.bytes) && result.bytes > 0);
  return { result, release: definition.release, proofSHA: sha(raw) };
}

function outputPath(out, inputs) {
  assert.ok(!existsSync(out), 'use a fresh output directory ' + out);
  for (const input of inputs) {
    const rel = path.relative(input, out);
    assert.ok(rel && (path.isAbsolute(rel) || rel.split(path.sep)[0] === '..'), 'output cannot be inside an input tree');
  }
}

async function main(args) {
  const [repoArg, donorArg, donorTar, ...groups] = args;
  assert.ok(repoArg && donorArg && donorTar && groups.length && groups.length % 4 === 0,
    'usage: node survey-detail-overlay.mjs <checkout> <donor-dir> <donor-tar> <base-dir> <base-proof-json> <expected-base-dir-SHA> <fresh-output> [repeat 4 base args]');
  const repo = path.resolve(repoArg), donor = path.resolve(donorArg);
  const support = module => import(pathToFileURL(path.join(repo, module)).href);
  const [{ filesUnder, packSet }, { loadIndex, detailAssets },
    { geometryOf }, { IntMapBorderCoast }] = await Promise.all([
    support('scripts/data-assets.mjs'), support('scripts/build-border-detail.mjs'),
    support('scripts/histborders/precision.mjs'), support('js/border-coast.js'),
  ]);
  const tools = { geometryOf, geometryKey: IntMapBorderCoast.geometryKey };
  const manifestRaw = execFileSync('git', ['show', rows.donor.commit + ':data-assets.json'], { cwd: repo });
  const declaration = JSON.parse(manifestRaw).sets['border-detail'];
  assert.equal(declaration.kind, 'dir');
  assert.deepEqual(assetSpec(declaration), fixedDonor);
  assert.deepEqual(declaration.release, fixedDonorTar);
  assert.deepEqual(await streamSpec(donorTar), { bytes: fixedDonorTar.bytes, sha256: fixedDonorTar.sha256 }, 'donor compressed asset differs');
  const donorFiles = inventory(donor, filesUnder);
  assert.deepEqual(describe(donorFiles), fixedDonor, 'donor mounted directory differs from its release');
  const donorOverview = readOverview(repo, rows.donor);
  const oldOverview = readOverview(repo, rows.old);
  const oldIdentities = oldRowIdentities(oldOverview, donorOverview, geometryOf);
  const donorIndex = auditTree(donor, donorFiles, loadIndex, detailAssets);
  const imported = auditScope(donor, donorFiles, donorIndex, donorOverview, tools);

  for (let i = 0; i < groups.length; i += 4) {
    const [baseArg, proofPath, approved, outArg] = groups.slice(i, i + 4);
    const base = path.resolve(baseArg), out = path.resolve(outArg);
    outputPath(out, [base, donor]);
    const old = baseSpec(proofPath, approved);
    const baseFiles = inventory(base, filesUnder);
    assert.deepEqual(describe(baseFiles), old.result, 'mounted base directory does not match its receipt');
    const baseIndex = auditTree(base, baseFiles, loadIndex, detailAssets);
    const baseRows = baseIndex.stats[global].records;
    assert.ok(baseRows === rows.old.count || baseRows === rows.donor.count, 'unknown base survey revision');
    const beforeScope = auditScope(base, baseFiles, baseIndex, baseRows === rows.old.count ? oldOverview : donorOverview, tools);
    const identity = preserveOldLines(beforeScope, imported);
    const { changes, untouched, expected } = plan(baseFiles, imported.files);
    const stable = describe(untouched);
    const result = describe(expected);
    const alreadyCurrent = result.sha256 === old.result.sha256;
    mkdirSync(out);
    let release;
    if (alreadyCurrent) {
      assert.ok(old.release && SHA.test(old.release.sha256), 'supply the existing archive release receipt for an already-current base');
      release = old.release;
    } else {
      const staged = path.join(out, 'border-detail');
      mkdirSync(staged);
      for (const name of expected.keys()) {
        const dest = path.join(staged, name);
        mkdirSync(path.dirname(dest), { recursive: true });
        copyFileSync(path.join(own(name) ? donor : base, name), dest);
      }
      const final = inventory(staged, filesUnder);
      assert.deepEqual(final, expected, 'packed tree includes mutated bytes or an unexpected fragment');
      assert.deepEqual(describe(new Map([...final].filter(([name]) => !own(name)))), stable, 'bytes changed outside the open survey scope');
      const finalIndex = auditTree(staged, final, loadIndex, detailAssets);
      for (const group of ['sets', 'stats', 'publishers']) {
        const other = index => Object.fromEntries(Object.entries(index[group]).filter(([name]) => name !== global));
        assert.deepEqual(other(finalIndex), other(baseIndex), 'another scope changed: ' + group);
        assert.deepEqual(finalIndex[group][global], donorIndex[group][global], 'donor scope changed: ' + group);
      }
      const id = result.sha256.slice(0, 12);
      const asset = 'border-detail-' + id + '.tar.gz';
      release = { tag: 'data-border-detail-' + id, asset, ...await packSet(staged, declaration, path.join(out, asset)) };
    }
    const receipt = {
      version: 1, status: alreadyCurrent ? 'already-current' : 'packed', scope: global,
      base: old.result, baseProofSHA256: old.proofSHA,
      donor: { directory: fixedDonor, release: fixedDonorTar, manifestSHA256: sha(manifestRaw) },
      oldOverview: rows.old, donorOverview: rows.donor, oldIdentities,
      beforeScope: beforeScope.stats, donorScope: imported.stats,
      donorScopeIndexSHA256: imported.files.get(scopeIndex).sha256,
      retainedPrecision: identity, unchangedOutsideScope: stable,
      changes, result, release,
    };
    writeFileSync(path.join(out, 'receipt.json'), JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' });
    console.log(JSON.stringify({ status: receipt.status, base: old.result.sha256, result, release,
      receipt: path.join(out, 'receipt.json'), added: changes.added.length, replaced: changes.replaced.length, removed: changes.removed.length }));
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) await main(process.argv.slice(2));
