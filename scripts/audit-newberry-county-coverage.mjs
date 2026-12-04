#!/usr/bin/env node
import { execFileSync, execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { SOURCE } from './histsurveys/newberry-counties.mjs';

const run = promisify(execFile);
const repo = 'rwmqx7dwb5-arch/IntMap';
const checkoutRun = process.env.DEVELOPER_EVIDENCE_RUN || '';
const [option, output] = process.argv.slice(2);
if (option !== '--report' || !output || !/^\d+$/.test(checkoutRun)) {
  throw new Error('Select --report <directory> and the regional source build in DEVELOPER_EVIDENCE_RUN');
}

const samples = ['1775-07-01', '1788-07-27', '1800-07-01', '1850-07-01', '1900-07-01', '1950-07-01', '2000-12-31'];
const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8' });
const runInfo = JSON.parse(gh('run', 'view', checkoutRun, '--repo', repo, '--json', 'headSha,conclusion,workflowName'));
const artifactInfo = JSON.parse(gh('api', 'repos/' + repo + '/actions/runs/' + checkoutRun + '/artifacts'));
const artifact = artifactInfo.artifacts.find(a => a.name === 'developer-build' && !a.expired);
if (runInfo.workflowName !== 'Developer build' || runInfo.conclusion !== 'success' || !/^sha256:[a-f\d]{64}$/.test(artifact?.digest ?? '')) {
  throw new Error('The input must be the archived result of a successful Developer build');
}

const scratch = await mkdtemp(join(tmpdir(), 'intmap-county-coverage-'));
try {
  const input = join(scratch, 'inputs'), dependencies = join(scratch, 'packages');
  await Promise.all([
    run('gh', ['run', 'download', checkoutRun, '--repo', repo, '--name', 'developer-build', '--dir', input]),
    run('python3', ['-m', 'pip', 'install', '--disable-pip-version-check', '--target', dependencies, 'numpy==2.2.6', 'Shapely==2.1.2', 'pyproj==3.7.2']),
  ]);
  const receipt = JSON.parse(await readFile(join(input, 'receipt.json'), 'utf8'));
  const shards = join(input, 'newberry-county-shards');
  const manifestBytes = await readFile(join(shards, 'newberry-manifest.json'));
  const manifest = JSON.parse(manifestBytes);
  if (receipt.name !== 'newberry-county-shards' || receipt.revision !== runInfo.headSha || manifest.v !== 1 ||
      manifest.candidateOnly || manifest.archiveSha256 !== SOURCE.archiveSha256) {
    throw new Error('The candidate artifact does not match its run receipt and pinned Newberry archive');
  }
  const coverageInput = {
    run: checkoutRun, artifact: artifact.id, digest: artifact.digest, revision: receipt.revision,
    manifestSha256: createHash('sha256').update(manifestBytes).digest('hex'),
  };
  await mkdir(output, { recursive: true });
  await writeFile(join(output, 'input.json'), JSON.stringify(coverageInput, null, 2) + '\n');
  const measure = async (list) => {
    for (const day of list) {
      const result = await run('python3', ['scripts/measure-newberry-county-coverage.py',
        day, 'data/us-states.json', 'data/hist-admin2.js', shards], { env: { ...process.env, PYTHONPATH: dependencies } });
      const report = JSON.parse(result.stdout);
      if (report.date !== day || Object.keys(report.states).length !== 51 || report.previewInput) {
        throw new Error('Unexpected report for ' + day);
      }
      await writeFile(join(output, day + '.json'), result.stdout);
      const existing = Object.values(report.states).reduce((area, row) => area + row.existingKm2, 0);
      const combined = Object.values(report.states).reduce((area, row) => area + row.unionKm2, 0);
      console.log(day + ' | present-day state reference: ' + existing.toFixed(2) + ' → ' + combined.toFixed(2) + ' km²');
    }
  };
  await Promise.all([measure(samples.filter((_, i) => i % 2 === 0)), measure(samples.filter((_, i) => i % 2 === 1))]);
} finally {
  await rm(scratch, { recursive: true, force: true });
}
