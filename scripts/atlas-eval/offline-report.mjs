import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const MEANING = {
  replay: 'Replays checked-in scripted or reviewed recorded responses through current code and compares the observed behavior with fixture expectations.',
  reach: 'Measures expected capability occurrences found by lexical search of the original question. Semantic search and model rewrites are unmeasured.',
  live: 'Model responses, end-user answer quality, live availability, and production success rates are unmeasured.',
};

export function checkoutOf(root) {
  let commit = null, workingTreeDirty = null;
  const git = (...args) => execFileSync('git', args, {
    cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
  }).trim();
  try {
    commit = git('rev-parse', 'HEAD');
    workingTreeDirty = Boolean(git('status', '--porcelain'));
  } catch { /* The requested CI SHA remains available when checkout failed. */ }
  return { commit, workingTreeDirty, requestedCommit: process.env.GITHUB_SHA || commit };
}

export function offlineReport({ replay = null, reach = null, at = new Date().toISOString(), commit = null,
  requestedCommit = commit, workingTreeDirty = null, versions = null, unavailable = [] }) {
  const byOrigin = (kind) => {
    const rows = replay.filter(row => row.origin?.kind === kind);
    return { cassettes: rows.length, clean: rows.filter(row => !row.problems.length).length };
  };
  const recordedDelivery = replay?.filter(row => row.origin?.kind === 'recorded' && (row.delivery || row.restored?.length))
    .map(row => ({ id: row.id, delivery: row.delivery ?? null, archivedMapAfterReload: row.restored ?? null }));
  return {
    schema: 'intmap-atlas-eval-offline/2', at, commit, requestedCommit, workingTreeDirty, versions, meaning: MEANING,
    state: !replay && !reach ? 'unmeasured' : unavailable.length ? 'partial'
      : replay?.some(row => row.problems.length) ? 'regression' : 'measured',
    unavailable,
    replay: replay && { cassettes: replay.length, clean: replay.filter(r => !r.problems.length).length,
      scripted: byOrigin('scripted').cassettes, recorded: byOrigin('recorded').cassettes,
      byOrigin: { scripted: byOrigin('scripted'), recorded: byOrigin('recorded') },
      recordedDelivery,
      problems: replay.filter(r => r.problems.length).map(r => ({ id: r.id, problems: r.problems.slice(0, 3) })) },
    reach: reach && { basis: reach.basis, questions: reach.measured, allFound: reach.allFound,
      pairs: reach.byQuestion.reduce((n, b) => n + b.expected.length, 0),
      reached: reach.byQuestion.reduce((n, b) => n + b.expected.filter(e => e.rank != null).length, 0),
      reachedInFirstFive: reach.byQuestion.reduce((n, b) => n + b.expected.filter(e => e.position != null && e.position <= 5).length, 0),
      reachedAtRankFiveOrBetter: reach.byQuestion.reduce((n, b) => n + b.expected.filter(e => e.rank != null && e.rank <= 5).length, 0),
      missedCaps: reach.missedCaps, byQuestion: reach.byQuestion },
  };
}

export function writeOffline(outDir, report, details = []) {
  const { versions, unavailable } = report;
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'atlas-eval-offline.json'), JSON.stringify(report, null, 2) + '\n');
  const md = ['# Atlas offline checks', '', 'State: ' + report.state + ' · ' + report.at,
    'Checkout: ' + (report.commit || 'unobserved') + ' · requested ' + (report.requestedCommit || 'unobserved')
      + (report.workingTreeDirty ? ' · working tree has changes' : ''),
    ...(versions ? ['Corpus SHA-256: ' + versions.corpusSha256, 'Cassette SHA-256: ' + versions.cassettesSha256] : []), '',
    ...Object.entries(report.meaning).map(([metric, meaning]) => '- ' + metric + ': ' + meaning),
    ...unavailable.map(row => '- Unmeasured: ' + row.phase + ' (' + row.reason + (row.kind ? ', ' + row.kind : '') + ')'),
    '', ...details].join('\n\n');
  writeFileSync(join(outDir, 'atlas-eval-offline.md'), md + '\n');
  console.log('atlas offline: ' + report.state + (unavailable.length ? ' (' + unavailable.map(row => row.phase + ': ' + row.reason).join(', ') + ')' : ''));
}
