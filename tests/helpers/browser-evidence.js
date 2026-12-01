import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export function browserOutcome(expected, results) {
  const failed = results.filter(row => ['failed', 'timedOut'].includes(row.status));
  if (results.some(row => row.status === expected && row.status !== 'skipped')) {
    return results.some(row => row.status !== expected && row.status !== 'skipped') ? 'flaky' : 'passed';
  }
  if (failed.length) return failed.every(row => row.setupFailure) ? 'infrastructure' : 'failed';
  if (expected === 'skipped') return 'intentionally_skipped';
  if (results.some(row => row.status === 'passed')) return 'failed';
  return results.some(row => row.status === 'interrupted') ? 'interrupted' : 'not_run';
}

function failedSetup(steps) {
  // Playwright reports the actual failing fixture/hook under Before Hooks. A beforeEach assertion
  // can still be a product check, so classify only distinguishable fixture or module-load errors.
  const setup = steps.find(step => step.category === 'hook' && step.title === 'Before Hooks');
  if (!setup?.error) return false;
  const message = setup.error.message || '';
  return /failed to fetch dynamically imported module|cannot find module|browserType\.launch:|Executable doesn't exist|fixture .*timed out/i.test(message);
}

export default class BrowserEvidence {
  onBegin(_config, suite) {
    this.cases = suite.allTests();
    this.globalErrors = 0;
  }

  onError() {
    this.globalErrors += 1;
  }

  onEnd(result) {
    const cases = (this.cases || []).map(test => ({
      id: test.titlePath().slice(2).join(' › '),
      project: test.parent.project().name,
      outcome: browserOutcome(test.expectedStatus, test.results.map(attempt => ({
        status: attempt.status, setupFailure: failedSetup(attempt.steps),
      }))),
    }));
    const path = 'test-results/browser-evidence.json';
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify({ schema: 'intmap-browser-evidence/1', status: result.status, globalErrors: this.globalErrors || 0, cases }) + '\n');
  }
}
