#!/usr/bin/env node
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { closeSync, copyFileSync, createReadStream, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout } from 'node:timers/promises';
import { heavySlot } from './heavy-lock.mjs';
import { HIST_ADMIN_GAPS, RECON_REGIONS } from '../js/border-coast.js';
import { withheldFile, withheldPartFile } from './histrecon/withheld-file.mjs';
import { topShards, topCountryJob, shardFile } from './histrecon/top-shards.mjs';

const RECON = 'hist-recon';
const RECON_SCRIPT = 'scripts/build-hist-admin-recon.mjs';
const REGIONS = ['top-level', ...RECON_REGIONS];
const partName = region => `${RECON}-region-${region}`;
const regionOutputs = region => [
  HIST_ADMIN_GAPS.find(gap => gap.reconstructed && (gap.region || 'top-level') === region).file,
  `scripts/histrecon/atoms/catalogue-lock${region === 'top-level' ? '' : '-' + region}.json`,
];
const RECON_OUTPUTS = [...REGIONS.flatMap(regionOutputs), 'scripts/histrecon/region-governance-facts.mjs'];
const TILE_SCRIPT = 'scripts/build-hist-tiles.mjs';
const partFile = region => withheldPartFile(region === 'top-level' ? null : region);

const adminDerived = {
  script: 'scripts/hist-fidelity.mjs',
  steps: [['--update']],
  verify: ['--check'],
  after: [['scripts/hist-not-drawn.mjs', '--check']],
};
const adminDerivedSteps = [
  ['scripts/build-border-coast.mjs'],
  ['scripts/build-hist-courses.mjs', '--rebasis'],
  ['scripts/hist-line-precision.mjs', '--check', '--update'],
  ['scripts/build-hist-admin-surveys.mjs', '--check'],
  ['scripts/build-border-provenance.mjs', '--gaps'],
  ['scripts/build-border-provenance.mjs', '--check'],
  ['scripts/hist-continuity.mjs', '--update'],
  ['scripts/upstream-change.mjs', '--update', '--missing-only'],
  ['scripts/data-governance.mjs', '--rule=ledger-shrinks'],
  ['scripts/data-governance.mjs', '--update'],
  ['scripts/data-governance.mjs', '--check'],
];
const adminDerivedOutputs = [
  'data/border-coast.js', 'data/hist-courses.js', 'data/hist-continuity.json', 'data/hist-fidelity.json',
  'data/hist-coverage-holes.json', 'data/hist-claims.json', 'data/data-facts.json', 'data/governance-ledger.json',
  'data/upstream-fingerprints.json', 'data/border-provenance-gaps.json', 'tests/hist-line-precision-ledger.json',
];

const deeperSurveys = HIST_ADMIN_GAPS.filter(gap =>
  gap.derived === false && gap.level > 4 && gap.surveyPublisher);

const JOBS = Object.freeze({
  'hist-clio': {
    script: 'scripts/build-hist-clio.mjs',
    outputs: ['data/hist-clio.js', 'data/hist-eras-rest.js', 'scripts/histclio/review.json'],
    steps: [['--fetch-shapes'], []],
    verify: ['--check'],
  },
  'hist-polity': {
    script: 'scripts/build-hist-clio.mjs',
    outputs: ['data/hist-clio.js', 'data/hist-eras-rest.js', 'scripts/histclio/review.json', 'data/hist-coast-snap.js'],
    // Use the reviewed late OHM bundle in the checkout. Refreshing OHM is a separate source update.
    steps: [['--fetch-shapes'], [], ['--coast-snap']],
    verify: ['--check'],
  },
  'hist-admin1-reviewed-spans': {
    script: 'scripts/build-hist-admin1.mjs',
    outputs: ['data/hist-admin1.js', 'data/hist-admin2.js', 'data/hist-admin3.js'],
    steps: [['--withdrawn']],
  },
  'hist-surveys-central': {
    script: 'scripts/build-hist-admin-surveys.mjs',
    outputs: ['data/hist-admin-surveys.js'],
    surveyExtension: true,
    verify: ['--check'],
  },
  'hist-surveys-deeper': {
    script: 'scripts/build-hist-admin-surveys.mjs',
    deeperSurvey: true,
  },
  'hist-surveys-deeper-detail': {
    script: 'scripts/build-border-detail.mjs',
    deeperSurvey: true,
    surveyDetail: true,
  },
  'hist-surveys-detail': {
    script: 'scripts/build-border-detail.mjs',
    outputs: [],
    steps: [['--sets', 'hist-admin-surveys', '--append-survey-sources']],
    surveyDetail: true,
  },
  'hist-border-coast': {
    script: 'scripts/build-border-coast.mjs',
    outputs: ['data/border-coast.js'],
    steps: [[]],
  },
  'hist-surveys-delivery': {
    script: 'scripts/hist-fidelity.mjs',
    before: [['scripts/build-border-coast.mjs']],
    commands: [
      ['scripts/hist-fidelity.mjs', '--update'],
      ['scripts/hist-continuity.mjs', '--update'],
      ['scripts/hist-region-cover.mjs', '--update'],
      ['scripts/build-hist-courses.mjs', '--rebasis'],
      ['scripts/build-border-provenance.mjs', '--gaps'],
    ],
    outputs: [
      'data/hist-continuity.json', 'data/hist-fidelity.json', 'data/hist-coverage-holes.json', 'data/hist-claims.json',
      'scripts/hist-region-cover-ledger.json', 'data/border-coast.js',
      'data/hist-courses.js', 'data/border-provenance-gaps.json',
    ],
  },
  'hist-fidelity': {
    script: 'scripts/hist-fidelity.mjs',
    outputs: ['data/hist-fidelity.json', 'data/hist-coverage-holes.json', 'data/hist-claims.json'],
    steps: [['--update']],
  },
  'hist-region-cover': {
    script: 'scripts/hist-region-cover.mjs',
    outputs: ['scripts/hist-region-cover-ledger.json'],
    steps: [['--update']],
  },
  'hist-derived': {
    script: 'scripts/build-hist-derived.mjs',
    outputs: [
      'data/border-coast.js',
      'data/border-provenance-gaps.json',
      'data/data-facts.json',
      'data/governance-ledger.json',
      'data/hist-admin-recon-east-asia.js',
      'data/hist-admin-recon-sasia-oceania.js',
      'data/hist-admin-recon-siberia.js',
      'data/hist-claims.json',
      'data/hist-continuity.json',
      'data/hist-courses.js',
      'data/hist-coverage-holes.json',
      'data/hist-fidelity.json',
      'scripts/hist-not-drawn-loans.json',
      'scripts/hist-region-cover-ledger.json',
      'scripts/histrecon/region-governance-facts.mjs',
    ],
    steps: [[]],
  },
  'hist-admin-dates': {
    script: 'scripts/hist-fidelity.mjs',
    before: [['scripts/build-hist-admin1.mjs', '--withdrawn']],
    outputs: ['data/hist-admin1.js', 'data/hist-admin2.js', 'data/hist-fidelity.json',
      'data/hist-coverage-holes.json', 'data/hist-claims.json'],
    steps: [['--update']],
    verify: ['--check'],
  },
  'hist-soviet-surveys': {
    ...adminDerived,
    before: [
      ['scripts/build-hist-admin1.mjs', '--withdrawn'],
      ['scripts/build-hist-admin-surveys.mjs', '--only', 'rusmap,ristat-rsfsr,ohm-rsfsr,transcultural', '--fetch'],
      ...adminDerivedSteps,
    ],
    outputs: ['data/hist-admin1.js', 'data/hist-admin2.js', 'data/hist-admin-surveys-ohm-rsfsr.js',
      'data/hist-admin-surveys-rusmap.js', 'data/hist-admin-surveys-transcultural.js',
      'data/hist-admin-surveys-ristat-rsfsr.js', ...adminDerivedOutputs],
  },
  'hist-russian-regional-integration': {
    ...adminDerived,
    before: [
      ['scripts/build-hist-admin-recon.mjs', '--check'],
      ['scripts/build-hist-admin-surveys.mjs', '--only', 'ristat-rsfsr', '--fetch'],
      ...adminDerivedSteps,
    ],
    outputs: ['data/hist-admin-surveys-ristat-rsfsr.js', ...adminDerivedOutputs],
  },
  'hist-siberia-reconstruction': {
    script: 'scripts/build-hist-admin-recon.mjs',
    outputs: ['data/hist-admin-recon-siberia.js', 'scripts/histrecon/atoms/catalogue-lock-siberia.json',
      'scripts/histrecon/region-governance-facts.mjs'],
    steps: [['--region', 'siberia', '--records-only']],
    verify: ['--check'],
  },
  'static-checks': { script: 'scripts/static-checks.mjs', outputs: [], steps: [[]] },
  [RECON]: { script: RECON_SCRIPT, outputs: RECON_OUTPUTS, steps: [[]], verify: ['--check'] },
});
const WORKFLOW = 'developer-build.yml';
const DETAIL = 'data/border-detail';
const CENTRAL_DETAIL = ['hist-admin-surveys'];
const detailIndexes = sets => sets.map(set => 'index-' + set + '.json');
const detailChunk = (file, sets) =>
  sets.some(set => file.startsWith(set + '-') && /^[a-f0-9]{16}\.json$/u.test(file.slice(set.length + 1)));
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }).trim();
const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' }).trim();
const node = args => execFileSync(process.execPath, args, { stdio: 'inherit' });
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
async function digestFile(file) {
  const hash = createHash('sha256');
  for await (const bytes of createReadStream(file)) hash.update(bytes);
  return hash.digest('hex');
}
const input = () => ({
  revision: git('rev-parse', 'HEAD'),
  dataManifest: digest(readFileSync('data-assets.json')),
  packageLock: digest(readFileSync('package-lock.json')),
});

function receipt(name, request, patchSha256, extra = {}) {
  return { version: 1, name, request, ...input(), patchSha256, runtime: process.version, platform: process.platform, ...extra };
}

function matchesReceipt(result, name, request, expected, patchSha256) {
  return result?.version === 1 && result.name === name && result.request === request &&
    Object.entries(expected).every(([key, value]) => result[key] === value) &&
    result.patchSha256 === patchSha256;
}

function selectSurveySources(job, keys) {
  if (job.deeperSurvey) {
    const publishers = keys ? keys.split(',') : deeperSurveys.map(gap => gap.surveyPublisher);
    const selected = deeperSurveys.filter(gap => publishers.includes(gap.surveyPublisher));
    if (!selected.length || selected.length !== publishers.length) {
      throw new Error('Select distinct publishers that each have a deeper survey bundle.');
    }
    const surveySources = selected.map(gap => gap.surveyPublisher).join(',');
    if (job.surveyDetail) {
      const detailSets = selected.map(gap => basename(gap.file, '.js'));
      return {...job, surveySources, detailSets, outputs: [], steps: [['--sets', detailSets.join(','), '--fetch-survey-sources']]};
    }
    return {...job, surveySources, outputs: selected.map(gap => gap.file),
      steps: [['--only', surveySources, '--fetch']], verify: ['--check', '--only', surveySources]};
  }
  if (!job.surveyExtension) {
    if (keys) throw new Error('This build does not select survey publishers');
    return job;
  }
  const publishers = keys?.split(',') ?? [];
  if (!publishers.length || new Set(publishers).size !== publishers.length ||
      publishers.some(key => !/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(key))) {
    throw new Error('List distinct survey publisher keys separated by commas');
  }
  return {...job, surveySources: keys, steps: [['--extend', keys, '--fetch']]};
}

export function verifyReceipt(result, name, request, expected, patch) {
  return matchesReceipt(result, name, request, expected, digest(patch));
}

export function jobMatrix(name, previous) {
  if (name === RECON) {
    const jobs = [...RECON_REGIONS.map(partName), ...topShards().map(shard => shard.name)];
    const reuse = previous ? reusableJobs(previous) : new Set();
    if (previous && !reuse.size) throw new Error('The previous run has no reusable group under the current tracked inputs.');
    return jobs.filter(job => !reuse.has(job));
  }
  if (!Object.hasOwn(JOBS, name) && !topCountryJob(name)) throw new Error('Available builds are ' + Object.keys(JOBS).join(', '));
  return [name];
}

function trackedChanges() {
  return git('status', '--porcelain=v1', '--untracked-files=no');
}

function dedicatedCheckout() {
  const root = resolve(git('rev-parse', '--show-toplevel'));
  const gitDir = resolve(git('rev-parse', '--absolute-git-dir'));
  const commonDir = resolve(git('rev-parse', '--git-common-dir'));
  if (gitDir === commonDir) throw new Error('Use a dedicated IntMap worktree for this build.');
  if (resolve('.') !== root || trackedChanges()) throw new Error('Run the build from the worktree root with clean tracked files.');
}

function checkOutputs(job, changed) {
  const files = changed ? changed.split('\n') : [];
  if (files.some(path => !job.outputs.includes(path))) throw new Error('The build changed files outside its output contract.');
}

async function build(job) {
  const newOutputs = new Set(job.outputs.filter(path => !existsSync(path)));
  const step = args => {
    node(args);
    const ready = [...newOutputs].filter(path => existsSync(path));
    if (ready.length) git('add', '--intent-to-add', '--', ...ready);
    for (const path of ready) newOutputs.delete(path);
  };
  for (const args of job.before || []) step(args);
  if (job.commands) {
    const results = await Promise.allSettled(job.commands.map(args => new Promise((ok, fail) => {
      const task = spawn(process.execPath, args, { stdio: 'inherit' });
      task.once('error', fail);
      task.once('exit', (status, signal) => status === 0 ? ok() : fail(new Error(args[0] + ' exited with ' + (signal || status))));
    })));
    const failed = results.filter(result => result.status === 'rejected').map(result => result.reason.message);
    if (failed.length) throw new Error(failed.join(String.fromCharCode(10)));
  } else {
    for (const args of job.steps) step([job.script, ...args]);
  }
  if (job.verify) step([job.script, ...job.verify]);
  for (const args of job.after || []) step(args);
  if (job.surveyDetail) node(['--input-type=module', '-e', "import { check } from './scripts/build-border-detail.mjs'; check();"]);
  checkOutputs(job, git('diff', '--name-only', 'HEAD'));
}

/* Transfer only the selected survey index and new content-addressed chunks.
   Other release sets can advance independently while this runs. */
function detailFiles(sets = CENTRAL_DETAIL) {
  return readdirSync(DETAIL).filter(file => detailChunk(file, sets));
}

function packSurveyDetail(out, previous, sets) {
  const baseline = previous.index;
  const files = [...detailIndexes(sets), ...detailFiles(sets).filter(file => !previous.files.has(file))];
  const detailOut = join(out, 'survey-detail');
  mkdirSync(detailOut, { recursive: true });
  const hashes = Object.fromEntries(files.map(file => {
    const path = join(DETAIL, file);
    copyFileSync(path, join(detailOut, file));
    return [file, digest(readFileSync(path))];
  }));
  return {baseline, hashes, ...(sets !== CENTRAL_DETAIL && {sets})};
}

export function verifySurveyDetail(out, detail, sets = CENTRAL_DETAIL) {
  if (!/^[0-9a-f]{64}$/u.test(detail?.baseline ?? '')) throw new Error('Expected the baseline index digest for survey detail');
  const location = join(out, 'survey-detail');
  const actual = readdirSync(location);
  const indexes = detailIndexes(sets);
  if (JSON.stringify(detail.sets || CENTRAL_DETAIL) !== JSON.stringify(sets) ||
    actual.length !== Object.keys(detail.hashes || {}).length || indexes.some(file => !actual.includes(file)) ||
    actual.some(file => (!indexes.includes(file) && !detailChunk(file, sets)) ||
      digest(readFileSync(join(location, file))) !== detail.hashes[file])) {
    throw new Error('Survey detail receipt does not match the returned index and chunks');
  }
  return location;
}

function recordableChanges(outputs) {
  const added = outputs.filter(file => existsSync(file) && !git('ls-files', '--', file));
  if (added.length) git('add', '-N', '--', ...added);
}

async function writeArtifact(name, out, request, outputs, extra = {}) {
  mkdirSync(out, { recursive: true });
  recordableChanges(outputs);
  checkOutputs({ outputs }, git('diff', '--name-only', 'HEAD'));
  const patchPath = join(out, 'result.patch');
  const fd = openSync(patchPath, 'w');
  try {
    if (outputs.length) execFileSync('git', ['diff', '--binary', 'HEAD', '--', ...outputs], { stdio: ['ignore', fd, 'inherit'] });
  } finally {
    closeSync(fd);
  }
  writeFileSync(join(out, 'receipt.json'), JSON.stringify(receipt(name, request, await digestFile(patchPath), extra), null, 2) + '\n');
}

function validatePatch(patch, outputs) {
  if (!statSync(patch).size) return false;
  const files = git('apply', '--numstat', '-z', patch).split('\0').filter(Boolean).map(row => row.split('\t').slice(2).join('\t'));
  if (files.length === 0 || files.some(file => !outputs.includes(file))) throw new Error('Unexpected files in the returned patch.');
  git('apply', '--check', patch);
  return true;
}

function revisionDate(revision) {
  return new Date(Number(git('show', '-s', '--format=%ct', revision)) * 1000).toISOString().slice(0, 10);
}

function requireCleanRequest(request, revision) {
  if (!/^[0-9a-f]{24}$/u.test(request ?? '') || !/^[0-9a-f]{40}$/u.test(revision ?? '') ||
    revision !== input().revision || trackedChanges()) throw new Error('The build request or checkout is invalid.');
  process.env.INTMAP_HISTRECON_BUILD_DATE = revisionDate(revision);
}

// Only archived inputs with declared geographic consumers may be changed while
// reusing an earlier result. A new or global input requires a fresh build.
const SCOPED_INPUTS = new Map([['scripts/histrecon/estat-koaza.mjs', new Set(['JPN'])]]);
const TRANSPORT = new Set(['.github/workflows/developer-build.yml', 'scripts/heavy-job.mjs',
  'docs/TESTING.md', 'tests/remote-historical-reconstruction-checks.test.mjs']);

export function reusableNames(changed, shards, regions) {
  const countries = new Set();
  for (const file of changed) {
    if (TRANSPORT.has(file)) continue;
    if (!SCOPED_INPUTS.has(file)) return new Set();
    for (const country of SCOPED_INPUTS.get(file)) countries.add(country);
  }
  const names = shards.filter(shard => shard.countries.every(country => !countries.has(country))).map(shard => shard.name);
  if ([...countries].every(country => shards.some(shard => shard.countries.includes(country)))) {
    names.push(...regions.map(partName));
  }
  return new Set(names);
}

function reusableJobs(previous) {
  if (!/^[0-9a-f]{40}$/u.test(previous)) throw new Error('Invalid previous reconstruction revision.');
  git('merge-base', '--is-ancestor', previous, 'HEAD');
  const files = git('diff', '--name-only', previous + '..HEAD').split('\n').filter(Boolean);
  const regions = revisionDate(previous) === revisionDate('HEAD') ? RECON_REGIONS : [];
  return reusableNames(files, topShards(), regions);
}

export function routedDossiers(region, tree, cwd = process.cwd()) {
  const files = tree.split('\n').map(line => /^\d+ blob (\w+)\t(scripts\/histrecon\/dossiers\/.+\.json)$/u.exec(line)).filter(Boolean);
  if (!files.length) return new Set();
  const input = files.map(([, id]) => id).join('\n') + '\n';
  const objects = execFileSync('git', ['cat-file', '--batch'], { cwd, input, maxBuffer: 96 * 1024 * 1024 });
  const routed = new Set();
  let offset = 0;
  for (const [, id, file] of files) {
    const headerEnd = objects.indexOf(10, offset);
    const [hash, type, length] = objects.toString('utf8', offset, headerEnd).split(' ');
    const end = headerEnd + 1 + Number(length);
    if (hash !== id || type !== 'blob' || objects[end] !== 10) throw new Error('Cannot read pinned dossier ' + file);
    const dossier = JSON.parse(objects.toString('utf8', headerEnd + 1, end));
    if (dossier.units?.some(unit => unit.spans?.some(span => span.delivery === region))) routed.add(file);
    offset = end + 1;
  }
  return routed;
}

function reconstructionCacheKey(name, revision = 'HEAD') {
  const shard = topCountryJob(name);
  const region = RECON_REGIONS.find(region => partName(region) === name);
  if (!shard && !region) return '';
  const files = git('ls-tree', '-r', revision, '--', 'scripts', 'data', 'js', 'package-lock.json', 'data-assets.json', '.nvmrc');
  const dossiers = 'scripts/histrecon/dossiers/';
  const countries = new Set(shard?.countries ?? []);
  const routed = region ? routedDossiers(region, files) : new Set();
  const inputLines = files.split('\n').filter(line => {
    const file = line.split('\t')[1];
    if (!file) throw new Error('Cannot fingerprint the reconstruction inputs.');
    // Other reconstruction outputs do not participate in the builder's era or authority queries.
    // The current region's base files are still inputs to its binary patch.
    if (RECON_OUTPUTS.includes(file) && file !== 'scripts/histrecon/region-governance-facts.mjs' &&
        !(region && regionOutputs(region).includes(file))) return false;
    if (!file.startsWith(dossiers)) return true;
    const suffix = file.slice(dossiers.length);
    if (!suffix.endsWith('.json')) return true;
    if (region) return suffix.startsWith(region + '/') || routed.has(file);
    return !suffix.includes('/') && countries.has(JSON.parse(readFileSync(file, 'utf8')).country);
  });
  const buildDate = region ? revisionDate(revision) : '';
  return digest(JSON.stringify(['history-cache-v1', name, shard?.countries, buildDate,
    process.version, process.platform, process.arch, inputLines]));
}

async function reuseReconstruction(name, out, request, key, outputs, sidecar, sidecarKey) {
  const report = join(out, 'receipt.json');
  if (!key || !existsSync(report)) return false;
  const old = JSON.parse(readFileSync(report, 'utf8'));
  const patch = join(out, 'result.patch');
  const checksum = await digestFile(patch);
  if (old.version !== 1 || old.name !== name || old.cacheKey !== key || old.patchSha256 !== checksum ||
      old[sidecarKey] !== await digestFile(join(out, sidecar))) {
    throw new Error('Invalid cached historical result for ' + name);
  }
  validatePatch(patch, outputs);
  writeFileSync(report, JSON.stringify(receipt(name, request, checksum, {
    cacheKey: key, [sidecarKey]: old[sidecarKey], elapsedMs: 0,
  }), null, 2) + '\n');
  console.log('Reused checked historical output for ' + name + ' at input ' + key);
  return true;
}

async function produce(name, out, request, revision, surveySources) {
  requireCleanRequest(request, revision);
  const shard = topCountryJob(name);
  const cacheKey = process.env.INTMAP_HISTRECON_CACHE ? reconstructionCacheKey(name) : '';
  if (shard) {
    if (await reuseReconstruction(name, out, request, cacheKey, [], 'top-shard.json', 'shardSha256')) return;
    const started = Date.now();
    mkdirSync(out, { recursive: true });
    const file = join(out, 'top-shard.json');
    node([RECON_SCRIPT, '--top-shard', name, '--shard-file', file]);
    return writeArtifact(name, out, request, [], {
      cacheKey, shardSha256: await digestFile(file), elapsedMs: Date.now() - started,
    });
  }
  const region = RECON_REGIONS.find(region => partName(region) === name);
  if (region) {
    if (await reuseReconstruction(name, out, request, cacheKey, regionOutputs(region), 'withheld.json', 'withheldSha256')) return;
    const started = Date.now();
    node([RECON_SCRIPT, '--region', region, '--part-only']);
    mkdirSync(out, { recursive: true });
    const withheld = join(out, 'withheld.json');
    copyFileSync(partFile(region), withheld);
    return writeArtifact(name, out, request, regionOutputs(region), {
      cacheKey, withheldSha256: await digestFile(withheld), elapsedMs: Date.now() - started,
    });
  }
  if (!JOBS[name] || name === RECON) throw new Error('Unknown standalone build ' + name);
  const job = selectSurveySources(JOBS[name], surveySources);
  const detailSets = job.detailSets || CENTRAL_DETAIL;
  let original;
  if (job.surveyDetail) {
    node(['scripts/data-assets.mjs', 'materialize', 'border-detail']);
    const index = detailSets === CENTRAL_DETAIL ? detailIndexes(detailSets)[0] : 'index.json';
    original = {index: digest(readFileSync(join(DETAIL, index))), files: new Set(detailFiles(detailSets))};
  }
  await build(job);
  return writeArtifact(name, out, request, job.outputs, {
    ...(job.surveySources && {surveySources: job.surveySources}),
    ...(original && {surveyDetail: packSurveyDetail(out, original, detailSets)}),
  });
}

export function artifactDirectory(root, name) {
  const nested = join(root, name);
  return existsSync(join(nested, 'receipt.json')) ? nested : root;
}

async function assemble(out, request, revision, partsRoot) {
  requireCleanRequest(request, revision);
  const expected = input();
  const { INTMAP_RECON_REUSE_SOURCES: planned, INTMAP_RECON_REUSE_DIR: priorDir } = process.env;
  const earlier = planned ? JSON.parse(planned) : [];
  const reuse = new Map();
  for (const run of earlier) {
    const allowed = reusableJobs(run.revision);
    if (!priorDir || !/^[1-9][0-9]*$/u.test(run.id) || !/^[0-9a-f]{24}$/u.test(run.request) ||
        run.jobs.some(name => !allowed.has(name) || reuse.has(name))) {
      throw new Error('Invalid ownership in previous reconstruction artifacts.');
    }
    for (const name of run.jobs) reuse.set(name, run);
  }
  const source = (name) => {
    const run = reuse.get(name);
    if (!run) return { dir: artifactDirectory(partsRoot, name), request, input: expected };
    return {
      dir: artifactDirectory(join(priorDir, run.id), name), request: run.request,
      input: { ...expected, revision: run.revision }, key: reconstructionCacheKey(name, run.revision),
    };
  };
  const accepted = (result, name, src, patchSha256) =>
    matchesReceipt(result, name, src.request, src.input, patchSha256) && (!src.key || result.cacheKey === src.key);
  const parts = [];
  for (const region of RECON_REGIONS) {
    const name = partName(region);
    const src = source(name);
    const { dir } = src;
    const patch = join(dir, 'result.patch');
    const withheld = join(dir, 'withheld.json');
    const result = JSON.parse(readFileSync(join(dir, 'receipt.json'), 'utf8'));
    if (!accepted(result, name, src, await digestFile(patch)) ||
      result.withheldSha256 !== await digestFile(withheld)) throw new Error('Cannot verify the regional artifacts for ' + region);
    parts.push({ region, patch, withheld, changed: validatePatch(patch, regionOutputs(region)), elapsedMs: result.elapsedMs });
  }
  const shards = [];
  for (const { name } of topShards()) {
    const src = source(name);
    const { dir } = src;
    const patch = join(dir, 'result.patch');
    const file = join(dir, 'top-shard.json');
    const result = JSON.parse(readFileSync(join(dir, 'receipt.json'), 'utf8'));
    if (!accepted(result, name, src, await digestFile(patch)) ||
        result.shardSha256 !== await digestFile(file) || statSync(patch).size > 0) {
      throw new Error('Cannot verify the country shard ' + name);
    }
    shards.push({ name, file, elapsedMs: result.elapsedMs });
  }
  const started = Date.now();
  const work = join(out, 'withheld-parts');
  mkdirSync(work, { recursive: true });
  process.env.INTMAP_HISTRECON_WITHHELD_DIR = work;
  for (const part of parts) {
    if (part.changed) git('apply', part.patch);
    copyFileSync(part.withheld, partFile(part.region));
  }
  const shardDir = join(out, 'shards');
  mkdirSync(shardDir);
  for (const part of shards) copyFileSync(part.file, shardFile(shardDir, part.name));
  node([RECON_SCRIPT, '--join-top-shards', shardDir]);
  node([RECON_SCRIPT, '--assemble-parts']);
  const withheld = join(out, 'withheld.json');
  copyFileSync(withheldFile(), withheld);
  node([RECON_SCRIPT, '--check']);
  const tiles = join(out, 'tiles');
  node([TILE_SCRIPT, '--check', '--out', tiles]);
  const tileSha256 = {};
  for (const file of readdirSync(tiles).sort()) tileSha256[file] = await digestFile(join(tiles, file));
  const regionMilliseconds = Object.fromEntries(parts.map(part => [part.region, part.elapsedMs]));
  const shardMilliseconds = Object.fromEntries(shards.map(part => [part.name, part.elapsedMs]));
  console.log('Regional duration (ms): ' + JSON.stringify(regionMilliseconds) + '; country shards (ms): ' + JSON.stringify(shardMilliseconds) + '; serial assembly: ' + (Date.now() - started));
  await writeArtifact(RECON, out, request, RECON_OUTPUTS, {
    withheldSha256: await digestFile(withheld), tileSha256, regionMilliseconds, shardMilliseconds,
    ...(earlier.length && { reused: earlier }),
    assemblyMilliseconds: Date.now() - started,
  });
}

const RUN_IDS = /^[1-9][0-9]*(?:,[1-9][0-9]*){0,3}$/u;

function reusePlan(ids) {
  if (!RUN_IDS.test(ids ?? '')) throw new Error('Select one to four previous reconstruction run IDs.');
  const repo = process.env.GITHUB_REPOSITORY;
  const unused = new Set(jobMatrix(RECON));
  const sources = [];
  for (const id of new Set(ids.split(','))) {
    const url = 'repos/' + repo + '/actions/runs/' + id;
    const run = JSON.parse(gh('api', url));
    const request = previousBuild(run, run.head_sha);
    git('fetch', '--no-tags', 'origin', run.head_sha);
    const allowed = reusableJobs(run.head_sha);
    const available = JSON.parse(gh('api', url + '/artifacts?per_page=100',
      '--jq', '[.artifacts[] | select(.expired == false) | .name]'));
    const jobs = available.filter(name => allowed.has(name) && unused.delete(name)).sort();
    if (jobs.length) sources.push({ id, request, revision: run.head_sha, jobs });
  }
  if (!sources.length) throw new Error('The previous runs have no reusable group under the current tracked inputs.');
  return { builds: [...unused], sources };
}

function downloadReuse(directory, sources) {
  for (const { id, revision, jobs } of JSON.parse(sources)) {
    if (!/^[1-9][0-9]*$/u.test(id) || !/^[0-9a-f]{40}$/u.test(revision)) throw new Error('Invalid previous run metadata.');
    git('fetch', '--no-tags', 'origin', revision);
    const allowed = reusableJobs(revision);
    if (jobs.some(name => !allowed.has(name))) throw new Error('Invalid previous group metadata.');
    gh('run', 'download', id, '--dir', join(directory, id), ...jobs.flatMap(name => ['--name', name]));
  }
}

async function remoteBuild(name, job, reuseRun) {
  const ref = git('symbolic-ref', '--short', 'HEAD');
  const expected = {...input(), ...(job.surveySources ? {surveySources: job.surveySources} : {})};
  if (git('ls-remote', 'origin', 'refs/heads/' + ref).split(/\s+/u)[0] !== expected.revision) {
    throw new Error('Push the exact worktree commit before moving the build to a runner.');
  }
  const request = randomBytes(12).toString('hex');
  const args = ['workflow', 'run', WORKFLOW, '--ref', ref, '--raw-field', 'job=' + name,
    '--raw-field', 'request=' + request, '--raw-field', 'revision=' + expected.revision];
  if (reuseRun) args.push('--raw-field', 'reuse_run=' + reuseRun);
  if (job.surveySources) args.push('--raw-field', 'survey_sources=' + job.surveySources);
  const response = gh(...args);
  let id = response.match(/\/actions\/runs\/(\d+)/u)?.[1];
  const started = Date.now();
  while (!id && Date.now() - started < 60_000) {
    const runs = JSON.parse(gh('run', 'list', '--workflow', WORKFLOW, '--commit', expected.revision, '--event',
      'workflow_dispatch', '--limit', '20', '--json', 'databaseId,displayTitle'));
    id = runs.find(r => r.displayTitle === 'Developer build ' + request)?.databaseId;
    if (!id) await setTimeout(2000);
  }
  if (!id) throw new Error('GitHub did not return a run for request ' + request);
  await collectRemoteBuild(name, job, id, request, expected);
}

export function previousBuild(run, revision) {
  const match = /^Developer build ([0-9a-f]{24})$/u.exec(run.display_title);
  if (!match || run.path?.split('@', 1)[0] !== '.github/workflows/' + WORKFLOW ||
      run.event !== 'workflow_dispatch' || run.head_sha !== revision) {
    throw new Error('The selected run is not a developer build for this worktree revision.');
  }
  return match[1];
}

async function collectRemoteBuild(name, job, id, request, expected, status, conclusion) {
  console.log('Waiting for developer build ' + id + ' at ' + expected.revision);
  if (status !== 'completed') {
    try {
      execFileSync('gh', ['run', 'watch', String(id), '--exit-status', '--interval', '60'], { stdio: 'inherit' });
    } catch (error) {
      throw new Error(error.message + '\nInspect the run or retry collection with: node scripts/heavy-job.mjs ' + name + ' --resume ' + id);
    }
  } else if (conclusion !== 'success') {
    throw new Error('Developer build ' + id + ' ended with ' + conclusion + '.');
  }
  const parent = resolve('test-results', 'developer-build', request);
  mkdirSync(parent, { recursive: true });
  const out = mkdtempSync(join(parent, 'download-'));
  try {
    gh('run', 'download', String(id), '--name', 'developer-build', '--dir', out);
  } catch (error) {
    throw new Error(error.message + '\nRetry collection with: node scripts/heavy-job.mjs ' + name + ' --resume ' + id);
  }
  const patchPath = join(out, 'result.patch');
  const patchSha256 = await digestFile(patchPath);
  const result = JSON.parse(readFileSync(join(out, 'receipt.json'), 'utf8'));
  dedicatedCheckout();
  if (!matchesReceipt(result, name, request, {...input(), ...(job.surveySources ? {surveySources: job.surveySources} : {})}, patchSha256) || expected.revision !== result.revision) {
    throw new Error('The returned build does not match the local revision or input digests.');
  }
  if (name === RECON && result.withheldSha256 !== await digestFile(join(out, 'withheld.json'))) {
    throw new Error('The assembled withheld ground does not match the receipt.');
  }
  if (topCountryJob(name) && result.shardSha256 !== await digestFile(join(out, 'top-shard.json'))) {
    throw new Error('The returned country shard does not match the receipt.');
  }
  if (job.surveyDetail) {
    validatePatch(patchPath, job.outputs);
    const path = verifySurveyDetail(out, result.surveyDetail, job.detailSets);
    console.log('Verified survey detail at ' + path + '; the baseline index SHA-256 is ' + result.surveyDetail.baseline);
    return;
  }
  console.log('Verified artifacts: ' + out);
  if (!validatePatch(patchPath, job.outputs)) {
    console.log('Verified remote build produced identical outputs.');
    return;
  }
  git('apply', patchPath);
  console.log('Verified and applied outputs from developer build ' + id + '.');
}

async function main([name, option, out, request, revision, surveySources]) {
  if (name === 'plan') {
    console.log(JSON.stringify(jobMatrix(option, out)));
    return;
  }
  if (name === 'reuse-plan') {
    console.log(JSON.stringify(reusePlan(option)));
    return;
  }
  if (name === 'download-reuse') return downloadReuse(option, out);
  if (name === 'cache-key') {
    const shard = topCountryJob(option);
    console.log('key=' + reconstructionCacheKey(option));
    console.log('n03=' + Boolean(shard?.countries.includes('JPN')));
    return;
  }
  if (name === 'produce') return produce(option, out, request, revision, surveySources);
  if (name === 'assemble') return assemble(option, out, request, revision);
  jobMatrix(name);
  const surveyJob = JOBS[name]?.surveyExtension || JOBS[name]?.deeperSurvey;
  const keys = surveyJob ? (option === '--resume' ? request : out) : null;
  const job = selectSurveySources(JOBS[name] ?? { outputs: [] }, keys);
  const shard = topCountryJob(name);

  dedicatedCheckout();
  if (option === '--resume') {
    if (!/^[1-9][0-9]*$/u.test(out ?? '') || (request && !surveyJob)) throw new Error('Select one developer build run ID.');
    const expected = input();
    const run = JSON.parse(gh('api', 'repos/{owner}/{repo}/actions/runs/' + out));
    const requestId = previousBuild(run, expected.revision);
    return collectRemoteBuild(name, job, out, requestId, expected, run.status, run.conclusion);
  }
  if (!surveyJob && out && !['--resume', '--reuse'].includes(option)) throw new Error('This build does not select survey publishers');
  if (option === '--reuse') {
    if (name !== RECON || !RUN_IDS.test(out ?? '') || request) {
      throw new Error('--reuse needs one to four previous reconstruction run IDs.');
    }
    return remoteBuild(name, job, out);
  }
  if (option === '--remote' || ((name === RECON || shard) && !option)) return remoteBuild(name, job);
  if (option && option !== '--local') throw new Error('Select --local, --remote, --resume <run-id>, --reuse <run-id> or omit the option for automatic placement.');
  if (shard) throw new Error('Country shards use a cloud runner.');
  const slot = await heavySlot({ key: job.script, elastic: true, ...(option ? {} : { maxWaitMs: 5_000 }) })
    .catch(error => {
      if (option || error.code !== 'HEAVY_ADMISSION') throw error;
      return null;
    });
  if (!slot) return remoteBuild(name, job);
  if (job.surveyDetail) node(['scripts/data-assets.mjs', 'materialize', 'border-detail']);
  await build(job);
  if (name === RECON) node([TILE_SCRIPT, '--check']);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { await main(process.argv.slice(2)); }
  catch (error) { console.error('developer build: ' + error.message); process.exitCode = 1; }
}
