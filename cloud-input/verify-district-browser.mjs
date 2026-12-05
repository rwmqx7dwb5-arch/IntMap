import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
const directory = join(process.env.RUNNER_TEMP, 'intmap-dev-job', 'northern-sakhalin-browser');
mkdirSync(directory, { recursive: true });
const run = (cmd, args, extra = {}) => execFileSync(cmd, args, { stdio: 'inherit', env: { ...process.env, ...extra } });
run('node', ['--test', 'tests/northern-sakhalin-military-districts-checks.test.mjs']);
run('node', ['scripts/build-hist-admin-districts.mjs', '--check']);
run('npx', ['--no-install', 'playwright', 'install', '--with-deps', 'chromium']);
run('npm', ['run', 'build']);
let state = 'passed';
try {
  run('npx', ['--no-install', 'playwright', 'test', 'tests/northern-sakhalin-military-districts.spec.js', '--project=chromium', '--workers=1', '--retries=0', '--output', directory], {
    IM_PREBUILT_DIST: '1', INTMAP_DISTRICT_EVIDENCE: '1',
  });
} catch (error) {
  console.error(error.message);
  state = 'failed';
}
writeFileSync(join(directory, 'verification.json'), JSON.stringify({ state, commit: process.env.GITHUB_SHA }));
