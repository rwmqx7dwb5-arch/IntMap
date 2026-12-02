import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { SITE_URL } from '../supabase/functions/_shared/site-origin.js';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const sha = value => /^[0-9a-f]{40}$/.test(value || '') ? value : null;
const git = args => execFileSync('git', args, { stdio: ['ignore', 'pipe', 'ignore'], timeout: 45_000, maxBuffer: 64 * 1024 * 1024 });
const gh = args => JSON.parse(execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 20_000 }));
const publicPath = path => /^data\/(?:[\w.-]+\/)*[\w.-]+$/.test(path) && !path.split('/').some(part => part === '.' || part === '..');
const stateOf = value => ['success', 'failure', 'cancelled', 'skipped'].includes(value) ? value : 'unobserved';
const site = process.env.PROD_URL || SITE_URL;

export function integrationOf(candidate, proposal, main) {
  const byBytes = candidate && main?.sha256 ? candidate === main.sha256 : null;
  const sameProposal = candidate && proposal?.sha && proposal.observedHead === proposal.sha;
  const state = byBytes || (sameProposal && proposal.state === 'MERGED') ? 'integrated'
    : sameProposal && proposal.state === 'OPEN' ? 'pending'
      : sameProposal && proposal.state === 'CLOSED' ? 'closed' : 'unobserved';
  return { ...main, state, ...(sameProposal && { proposalHead: proposal.sha, mergeCommit: proposal.mergeCommit ?? null }),
    ...(byBytes !== null && { candidateAtMain: byBytes }) };
}

async function fetchBytes(path) {
  const r = await fetch(new URL(path, site), { cache: 'no-store', signal: AbortSignal.timeout(12_000) });
  if (!r.ok) throw Object.assign(new Error('http_error'), { status: r.status });
  return Buffer.from(await r.arrayBuffer());
}

async function publishedVersions(paths) {
  let before;
  try { before = sha(JSON.parse((await fetchBytes('build-info.json')).toString()).sha); }
  catch { return { state: 'unobserved', reason: 'read_frontend_stamp' }; }
  if (!before) return { state: 'unobserved', reason: 'invalid_frontend_stamp' };
  const versions = Object.fromEntries(await Promise.all(paths.map(async path => {
    try { return [path, { state: 'observed', sha256: hash(await fetchBytes(path)) }]; }
    catch (error) { return [path, { state: 'unobserved', reason: error.status ? 'http_error' : 'transport', httpStatus: error.status ?? null }]; }
  })));
  let after;
  try { after = sha(JSON.parse((await fetchBytes('build-info.json')).toString()).sha); }
  catch { return { state: 'unobserved', reason: 'recheck_frontend_stamp' }; }
  if (after !== before) return { state: 'unobserved', reason: 'frontend_changed_during_observation' };
  return { state: 'observed', commit: before, versions };
}

function mainVersions(paths) {
  try { git(['fetch', '--quiet', 'origin', 'main']); }
  catch (error) { return { reason: error?.code === 'ETIMEDOUT' ? 'fetch_main_timeout' : 'fetch_main' }; }
  let commit;
  try { commit = sha(git(['rev-parse', 'origin/main']).toString().trim()); }
  catch { return { reason: 'resolve_main' }; }
  return { commit, versions: Object.fromEntries(paths.map(path => {
    try { return [path, { sha256: hash(git(['show', commit + ':' + path])) }]; }
    catch { return [path, { reason: 'bundle_unavailable_at_main' }]; }
  })) };
}

async function main() {
  const env = process.env, mainPath = process.argv[2];
  if (!publicPath(mainPath)) throw new Error('A relative public manifest path is required');
  let acquisitions = null, changed = [];
  try { acquisitions = JSON.parse(readFileSync('acquisitions.json', 'utf8')); } catch { /* acquisition was unobserved */ }
  try { changed = readFileSync('refresh-paths.txt', 'utf8').split(/\r?\n/).filter(publicPath); } catch { /* no path report */ }
  const paths = [...new Set([mainPath, ...changed])].sort();
  const proposal = { sha: sha(env.PROPOSAL_SHA), pr: /^\d+$/.test(env.PROPOSAL_PR || '') ? Number(env.PROPOSAL_PR) : null,
    outcome: stateOf(env.PROPOSAL_OUTCOME) };
  if (proposal.pr) {
    try {
      const pr = gh(['pr', 'view', String(proposal.pr), '--json', 'state,headRefOid,mergeCommit']);
      Object.assign(proposal, { state: pr.state, observedHead: sha(pr.headRefOid), mergeCommit: sha(pr.mergeCommit?.oid) });
    } catch { proposal.reason = 'pr_unreadable'; }
  }
  const main = mainVersions(paths);
  const published = await publishedVersions(paths);
  const bundles = paths.map(path => {
    const proposed = proposal.sha ? hashFileAt(proposal.sha, path) : null;
    const generated = path === mainPath && env.CATALOGUE_OUTCOME === 'success'
      ? { state: 'generated', sha256: proposed ?? hashWorkingFile(path) }
      : proposed ? { state: 'proposed_bytes', sha256: proposed } : { state: 'unobserved' };
    const candidate = generated.sha256;
    const deployed = published.versions?.[path];
    return { path, generated, integration: integrationOf(candidate, proposal, main.versions?.[path]),
      publication: { ...deployed, candidateServed: deployed?.sha256 && candidate ? deployed.sha256 === candidate : null } };
  });
  const report = { schema: 'intmap-data-update/1', observedAt: new Date().toISOString(), sourceCommit: sha(env.GITHUB_SHA),
    acquisitions: acquisitions ? { state: 'observed', upstreams: acquisitions } : { state: 'unobserved', reason: 'acquisition_receipt_missing' },
    generation: { outcome: stateOf(env.CATALOGUE_OUTCOME) }, proposal,
    landing: { outcome: stateOf(env.LAND_OUTCOME), result: env.LAND_RESULT || null, mainCommit: main.commit ?? null, reason: main.reason ?? null },
    publication: { state: published.state, frontendCommit: published.commit ?? null, reason: published.reason ?? null }, bundles };
  writeFileSync('data-update-evidence.json', JSON.stringify(report, null, 2) + '\n');
  console.log('data update: acquisition ' + report.acquisitions.state + ', generation ' + report.generation.outcome
    + ', landing ' + report.landing.outcome + ', publication ' + report.publication.state);
}

function hashFileAt(commit, path) {
  try { return hash(git(['show', commit + ':' + path])); } catch { return null; }
}
function hashWorkingFile(path) {
  try { return hash(readFileSync(path)); } catch { return null; }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
