#!/usr/bin/env node
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { setTimeout } from 'node:timers/promises';
import { heavySlot } from './heavy-lock.mjs';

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
});
const WORKFLOW = 'developer-build.yml';
const DETAIL = 'data/border-detail';
const DETAIL_INDEX = 'index-hist-admin-surveys.json';
const DETAIL_CHUNK = /^hist-admin-surveys-[a-f0-9]{16}\.json$/u;
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' }).trim();
const node = args => execFileSync(process.execPath, args, { stdio: 'inherit' });
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const input = () => ({
  revision: git('rev-parse', 'HEAD'),
  dataManifest: digest(readFileSync('data-assets.json')),
  packageLock: digest(readFileSync('package-lock.json')),
});

function receipt(name, request, patch) {
  return { version: 1, name, request, ...input(), patchSha256: digest(patch), runtime: process.version, platform: process.platform };
}

function selectSurveySources(job, keys) {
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
  return result?.version === 1 && result.name === name && result.request === request &&
    Object.entries(expected).every(([key, value]) => result[key] === value) &&
    result.patchSha256 === digest(patch);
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
  if (job.surveyDetail) node(['scripts/data-assets.mjs', 'materialize', 'border-detail']);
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
function detailFiles() {
  return readdirSync(DETAIL).filter(file => DETAIL_CHUNK.test(file));
}

function packSurveyDetail(out, previous) {
  const baseline = previous.index;
  const files = [DETAIL_INDEX, ...detailFiles().filter(file => !previous.files.has(file))];
  const detailOut = join(out, 'survey-detail');
  mkdirSync(detailOut, { recursive: true });
  const hashes = Object.fromEntries(files.map(file => {
    const path = join(DETAIL, file);
    copyFileSync(path, join(detailOut, file));
    return [file, digest(readFileSync(path))];
  }));
  return { baseline, hashes };
}

export function verifySurveyDetail(out, detail) {
  if (!/^[0-9a-f]{64}$/u.test(detail?.baseline ?? '')) throw new Error('Expected the baseline index digest for survey detail');
  const location = join(out, 'survey-detail');
  const actual = readdirSync(location);
  if (actual.length !== Object.keys(detail.hashes || {}).length || !actual.includes(DETAIL_INDEX) ||
    actual.some(file => (file !== DETAIL_INDEX && !DETAIL_CHUNK.test(file)) ||
      digest(readFileSync(join(location, file))) !== detail.hashes[file])) {
    throw new Error('Survey detail receipt does not match the returned index and chunks');
  }
  return location;
}

async function produce(name, job, out, request) {
  if (!/^[0-9a-f]{24}$/u.test(request ?? '') || trackedChanges()) throw new Error('The build request or checkout is invalid.');
  const original = job.surveyDetail ? {
    index: digest(readFileSync(join(DETAIL, DETAIL_INDEX))),
    files: new Set(detailFiles()),
  } : null;
  await build(job);
  mkdirSync(out, { recursive: true });
  const patch = job.outputs.length
    ? execFileSync('git', ['diff', '--binary', 'HEAD', '--', ...job.outputs], { maxBuffer: 256 * 1024 * 1024 })
    : Buffer.alloc(0);
  writeFileSync(join(out, 'result.patch'), patch);
  const result = receipt(name, request, patch);
  if (job.surveySources) result.surveySources = job.surveySources;
  if (original) result.surveyDetail = packSurveyDetail(out, original);
  writeFileSync(join(out, 'receipt.json'), JSON.stringify(result, null, 2) + '\n');
}

async function remoteBuild(name, job) {
  const ref = git('symbolic-ref', '--short', 'HEAD');
  const expected = {...input(), ...(job.surveySources ? {surveySources: job.surveySources} : {})};
  if (git('ls-remote', 'origin', 'refs/heads/' + ref).split(/\s+/u)[0] !== expected.revision) {
    throw new Error('Push the exact worktree commit before moving the build to a runner.');
  }
  const request = randomBytes(12).toString('hex');
  const fields = ['--raw-field', 'job=' + name, '--raw-field', 'request=' + request];
  if (job.surveySources) fields.push('--raw-field', 'survey_sources=' + job.surveySources);
  const response = gh('workflow', 'run', WORKFLOW, '--ref', ref, ...fields);
  let id = response.match(/\/actions\/runs\/(\d+)/u)?.[1];
  const started = Date.now();
  while (!id && Date.now() - started < 60_000) {
    const runs = JSON.parse(gh('run', 'list', '--workflow', WORKFLOW, '--commit', expected.revision, '--event',
      'workflow_dispatch', '--limit', '20', '--json', 'databaseId,displayTitle'));
    id = runs.find(r => r.displayTitle === 'Developer build ' + request)?.databaseId;
    if (!id) await setTimeout(2000);
  }
  if (!id) throw new Error('GitHub did not return a run for request ' + request);
  console.log('Waiting for developer build ' + id + ' at ' + expected.revision);
  execFileSync('gh', ['run', 'watch', String(id), '--exit-status'], { stdio: 'inherit' });
  const out = resolve('test-results', 'developer-build', request);
  gh('run', 'download', String(id), '--name', 'developer-build', '--dir', out);
  const patchPath = join(out, 'result.patch');
  const patch = readFileSync(patchPath);
  const result = JSON.parse(readFileSync(join(out, 'receipt.json'), 'utf8'));
  dedicatedCheckout();
  if (!verifyReceipt(result, name, request, expected, patch) || input().revision !== result.revision) {
    throw new Error('The returned build does not match the local revision or input digests.');
  }
  if (job.surveyDetail) {
    const path = verifySurveyDetail(out, result.surveyDetail);
    console.log('Verified survey detail at ' + path + '; the baseline index SHA-256 is ' + result.surveyDetail.baseline);
    return;
  }
  if (!patch.length) {
    console.log('Verified remote build produced identical outputs.');
    return;
  }
  const files = git('apply', '--numstat', '-z', patchPath).split('\0').filter(Boolean).map(row => row.split('\t').slice(2).join('\t'));
  if (files.length === 0 || files.some(path => !job.outputs.includes(path))) throw new Error('Unexpected files in the returned patch.');
  git('apply', '--check', patchPath);
  git('apply', patchPath);
  console.log('Verified and applied outputs from developer build ' + id + '.');
}

async function main([name, option, out, request, surveySources]) {
  const producing = name === 'produce';
  const jobName = producing ? option : name;
  if (!Object.hasOwn(JOBS, jobName)) throw new Error('Available builds are ' + Object.keys(JOBS).join(', '));
  const job = selectSurveySources(JOBS[jobName], producing ? surveySources : out);
  if (producing) return produce(jobName, job, out, request);

  dedicatedCheckout();
  if (option === '--remote') return remoteBuild(jobName, job);
  if (option && option !== '--local') throw new Error('Select --local, --remote or omit the option for automatic placement.');
  const slot = await heavySlot({ key: job.script, elastic: true, ...(option ? {} : { maxWaitMs: 5_000 }) })
    .catch(error => {
      if (option || error.code !== 'HEAVY_ADMISSION') throw error;
      return null;
    });
  return slot ? build(job) : remoteBuild(jobName, job);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try { await main(process.argv.slice(2)); }
  catch (error) { console.error('developer build: ' + error.message); process.exitCode = 1; }
}
