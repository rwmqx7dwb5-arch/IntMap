import { declarations } from './merge-driver.mjs';
import { regen } from './regen.mjs';

export function trainOutputs(cwd = process.cwd()) {
  return declarations(cwd)
    .filter(item => (item.kind === 'regen' && item.regen.some(command => !command.manual)) ||
      (item.kind === 'json' && item.tighten?.length))
    .map(item => item.path);
}

export function checkTrainSnapshot(expected, actual) {
  if (actual.base !== expected.base || actual.head !== expected.head) {
    throw new Error('The tested integration does not match current main and the train commit.');
  }
  const current = new Map(actual.candidates.map(item => [item.n, item]));
  for (const candidate of expected.candidates) {
    const found = current.get(candidate.n);
    if (!found || found.sha !== candidate.sha || found.state !== 'OPEN') {
      throw new Error('Candidate #' + candidate.n + ' changed while its integration was being checked.');
    }
  }
}

export function checkedTrain(required, checks) {
  return required.length > 0 && required.every(name =>
    checks.some(check => check.name === name && check.status === 'COMPLETED' && check.conclusion === 'SUCCESS'));
}

export function savedDraftUrl(draft, head, body) {
  if (!draft) return undefined;
  if (!draft.isDraft || draft.headRefOid !== head || draft.body.trim() !== body.trim()) {
    throw new Error('The existing pull request does not match the saved draft integration.');
  }
  return draft.url;
}

export async function regenerateTrain(cwd = process.cwd()) {
  const result = await regen(cwd, { concurrency: 3 });
  if (!result.ok) throw new Error('The integrated tree did not regenerate successfully.');
}
