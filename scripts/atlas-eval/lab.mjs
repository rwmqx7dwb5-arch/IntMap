/* ============================================================================
 *  IntMap · ATLAS QUALITY LAB — the replay run, and the report read over time
 * ----------------------------------------------------------------------------
 *  Two things live here, both pure over data handed in (no browser, no network):
 *
 *    evaluateCassettes — every cassette in scripts/atlas-eval/cassettes/ replayed (replay.mjs) and judged
 *      (judge.mjs + grade.mjs), and held to what the cassette says the judge must conclude. Run on every
 *      PR by tests/atlas-quality-lab-checks.test.mjs and by `node scripts/atlas-eval.mjs --replay`.
 *
 *    summaryOf / renderTrend — one night's report folded into one row, and the rows read as a time
 *      series: by kind of question, by language, by capability. The nightly carries its history forward
 *      in its own report (the previous report is already downloaded for the regression reference), so
 *      the trend needs no store of its own.
 * ==========================================================================*/
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { judgeTurn, metricsOf } from './judge.mjs';
import { replayCassette, validateCassette, canon } from './replay.mjs';
import { eraReference } from './map-state.mjs';
import { validateOpenQuestions } from './initiative.mjs';
import { deliverablesOfTurn, validDeliverable } from './deliverables.mjs';
import { artifactWithBytes } from './artifact-content.mjs';

/** Open questions and published user cases share one namespace in live runs and replay. */
export function loadOpenCases(root) {
  return ['open-questions.json', 'user-cases.json'].flatMap((name) => {
    const path = join(root, 'scripts/atlas-eval', name);
    return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')).questions : [];
  });
}

export function loadUserCases(path) {
  if (!path) return [];
  const { questions } = JSON.parse(readFileSync(path, 'utf8'));
  if (!Array.isArray(questions)) throw new Error('Private cases require a questions array');
  const bad = validateOpenQuestions({ questions: questions.map(({ deliverables, ...q }) => q) });
  for (const q of questions) {
    if (!/^[a-z0-9][a-z0-9-]*$/u.test(q.id)) bad.push('invalid private case id');
    if (q.deliverables && (!Array.isArray(q.deliverables) || !q.deliverables.every(validDeliverable))) bad.push(q.id + ': invalid deliverables');
    if (q.earlier && (!Array.isArray(q.earlier) || q.earlier.some(row => !row?.text?.trim()))) bad.push(q.id + ': invalid earlier turn');
  }
  if (bad.length) throw new Error(bad.join('; '));
  return questions;
}

export function loadDeliveryCases(root) {
  return loadUserCases(join(root, 'scripts/atlas-eval/delivery-cases.json'));
}

export function loadSets(root, privateCases) {
  return {
    records: JSON.parse(readFileSync(join(root, 'scripts/atlas-eval/questions.json'), 'utf8')),
    answers: JSON.parse(readFileSync(join(root, 'scripts/atlas-eval/answer-key.json'), 'utf8')),
    open: { questions: loadOpenCases(root) },
    delivery: { questions: loadDeliveryCases(root) },
    user: { questions: loadUserCases(privateCases) },
  };
}

export function loadCassettes(root, recordDir) {
  const dir = recordDir || join(root, 'scripts/atlas-eval/cassettes');
  if (recordDir && !existsSync(dir)) throw new Error('Private cassette directory does not exist');
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith('.json')).sort()
    .map((f) => Object.assign(JSON.parse(readFileSync(join(dir, f), 'utf8')), {
      __file: recordDir ? join(dir, f) : 'scripts/atlas-eval/cassettes/' + f,
    }));
}

function recordedArtifacts(cas, root) {
  if (cas.origin?.kind !== 'recorded' || !Array.isArray(cas.artifacts)) return null;
  const dir = dirname(resolve(root, cas.__file || ''));
  return cas.artifacts.map(row => {
    if (typeof row?.file !== 'string' || basename(row.file) !== row.file || !/^[\w%.()-]+$/u.test(row.file)) return { unavailable: 'unsafe_artifact_reference' };
    try {
      const bytes = readFileSync(join(dir, row.file));
      const sha256 = createHash('sha256').update(bytes).digest('hex');
      if (sha256 !== row.sha256) return { ...row, bytes: bytes.length, unavailable: 'artifact_digest_mismatch' };
      return artifactWithBytes({ ...row, bytes: bytes.length }, bytes);
    } catch { return { ...row, unavailable: 'artifact_read_failed' }; }
  });
}

/** the question a cassette is graded as — by reference, so a cassette cannot carry a private copy of
 *  an expectation that has since changed in the problem set */
export function questionOf(sets, cas) {
  const ref = cas.question;
  if (!ref) return { id: cas.id, lang: cas.lang, text: cas.text, sendable: true, expect: {}, unset: {} };
  const set = Object.hasOwn(sets, ref.set) ? sets[ref.set] : null;
  const q = ((set && set.questions) || []).find((x) => x.id === ref.id);
  return q ? Object.assign({ sendable: true, expect: {} }, q) : null;
}

/** (atlas-delegation-eval) replyHeldTo(expect, reply) → [problem…] — what a cassette says the REPLY must contain, over and
 *  above the question's own answer: `expect.replyMustMatch` = [{ pattern, flags?, why }]. It exists for the property of a
 *  SCENARIO rather than of a question — a delegated child that came back unobservable is a fact of that turn's world, so
 *  the sentence that tells the reader so is held by the cassette that has such a child, not by the question every other
 *  turn of it also answers. (The nightly's live turns carry no such expectation: what the world does is not scripted.) */
export function replyHeldTo(expect, reply) {
  const bad = [];
  for (const p of (expect && expect.replyMustMatch) || []) {
    let rx = null;
    try { rx = new RegExp(p.pattern, p.flags == null ? 'i' : p.flags); } catch (_) { bad.push('expect.replyMustMatch has a bad pattern ' + p.pattern); continue; }
    if (!String(p.why || '').trim()) bad.push('expect.replyMustMatch /' + p.pattern + '/ carries no «why»');
    if (!rx.test(String(reply == null ? '' : reply))) bad.push('the reply does not match /' + p.pattern + '/ — ' + p.why);
  }
  return bad;
}

/** (atlas-delegation-eval) delegationHeld(expect, delegation) → [problem…] — `expect.delegation` is the delegation facts the
 *  judge must keep reading from the turn (judge.mjs delegationOf): each key named is compared, the others are not. `null`
 *  says the turn did not delegate. Absent = not held (a recording made before this existed). */
export function delegationHeld(expect, d) {
  const bad = [];
  if (!expect || !('delegation' in expect)) return bad;
  const want = expect.delegation;
  if (want === null) { if (d) bad.push('the turn delegated (' + d.calls + ' call(s)); recorded as not delegating'); return bad; }
  if (!d || !d.observed) return ['expect.delegation is declared but the replayed turn shows no delegation'];
  for (const k of Object.keys(want)) if (canon(d[k]) !== canon(want[k])) bad.push('delegation.' + k + ' is ' + canon(d[k]) + '; recorded ' + canon(want[k]));
  return bad;
}

/** rulesOf(P) — the rules the judge is handed, from the product (the same three the harness hands in) */
export function rulesOf(P) {
  const A = P.makeAtlasAgent();
  return { cutStops: A.CUT_STOPS, turnBudgetMs: A.LIMITS.turnBudgetMs, callKey: P.makeAtlasTurnResults({}).callKey };
}

/**
 * evaluateCassettes(cassettes, {P, sets, root}) → [{ id, file, origin, judged, divergences, problems }]
 * `problems` is everything that makes the replay red: a malformed cassette, a question it names that
 * does not exist or reads differently, a divergence, and a judgement other than the one declared.
 */
export async function evaluateCassettes(cassettes, { P, sets, root }) {
  /* (atlas-eval-map-state) the era criterion's enumeration (scripts/hist-fidelity.mjs) is handed in like
     every other rule; it runs only when a replayed snapshot is graded against an `era` */
  const rules = Object.assign(rulesOf(P), { eraReference: eraReference(root) });
  const out = [];
  for (const cas of cassettes) {
    const problems = validateCassette(cas);
    const q = questionOf(sets, cas);
    if (!q) problems.push('names question ' + JSON.stringify(cas.question) + ', which the problem set does not have');
    else if (q.text !== cas.text) problems.push('was recorded for «' + cas.text + '» but the problem set now asks «' + q.text + '» — re-record it');
    else {
      /* (atlas-completion-verdict) a conversation is recorded turn for turn: the earlier turns the question asks are the ones the cassette holds */
      const want = (q.earlier || []).map((e) => e.text), have = (cas.earlier || []).map((e) => e.text);
      if (canon(want) !== canon(have)) problems.push('the problem set asks the earlier turn(s) ' + JSON.stringify(want) + '; the cassette holds ' + JSON.stringify(have) + ' — re-record it');
    }
    if (problems.length) { out.push({ id: cas.id, file: cas.__file, origin: cas.origin, judged: null, divergences: [], problems }); continue; }
    const r = await replayCassette(cas, P);
    const judged = judgeTurn(q, r.obs, rules);
    const artifacts = recordedArtifacts(cas, root);
    const delivery = deliverablesOfTurn(q, { ...r.obs, artifacts, artifactLinks: cas.artifactLinks }, rules);
    const restored = cas.origin?.kind === 'recorded' && cas.recovery?.snapshot
      ? deliverablesOfTurn(q, { snapshot: cas.recovery.snapshot }, rules)?.rows.filter(row => row.kind === 'map')
      : null;
    for (const d of r.divergences) problems.push('divergence (' + d.kind + '): ' + d.detail);
    const e = cas.expect || {};
    const kinds = [...new Set(judged.failures.map((f) => f.kind))].sort();
    if (e.verdict === 'pass' && kinds.length) problems.push('the judge now fails a turn recorded as good: ' + judged.failures.map((f) => f.kind + ' — ' + f.detail).join(' | '));
    if (e.verdict === 'fail') {
      const want = [...new Set(e.failures || [])].sort();
      const missing = want.filter((k) => kinds.indexOf(k) < 0), extra = kinds.filter((k) => want.indexOf(k) < 0);
      if (missing.length) problems.push('the judge no longer finds the recorded defect: ' + missing.join(', ') + ' (found: ' + (kinds.join(', ') || 'nothing') + ')');
      if (extra.length) problems.push('the judge finds failures the cassette does not declare: ' + extra.join(', ') + ' — ' + judged.failures.filter((f) => extra.indexOf(f.kind) >= 0).map((f) => f.detail).join(' | '));
    }
    if (e.grade && (!judged.metrics.grade || judged.metrics.grade.verdict !== e.grade)) problems.push('the answer grades ' + (judged.metrics.grade ? judged.metrics.grade.verdict : '(not graded)') + '; recorded ' + e.grade);
    /* (atlas-eval-map-state) the map axis, held to what the cassette declares. ⚠ A cassette that declares
       nothing is graded and reported (the table's `map` column) but not held: a production recording made
       by scripts/atlas-eval.mjs `cassetteOf` does not write `expect.map` yet. Every SCRIPTED cassette whose
       question states a map declares it (tests/atlas-eval-map-state-checks.test.mjs). */
    const mv = judged.metrics.map ? judged.metrics.map.verdict : null;
    if (!q.mapState && e.map != null) problems.push('expect.map is declared but the question states no map (mapState)');
    else if (e.map != null && mv !== e.map) problems.push('the map grades ' + mv + '; recorded ' + e.map + ' — ' + judged.metrics.map.criteria.map((c) => c.criterion + ' ' + c.verdict + ': ' + c.detail).join(' | '));
    problems.push(...replyHeldTo(e, r.text), ...delegationHeld(e, judged.metrics.delegation));
    if (e.dispatched != null && r.dispatched !== e.dispatched) problems.push(r.dispatched + ' action(s) reached the dispatch; recorded ' + e.dispatched);
    if (artifacts?.some(row => row.unavailable)) problems.push('recorded artifact unavailable or its digest has changed');
    out.push({ id: cas.id, file: cas.__file, origin: cas.origin, judged, delivery, restored, divergences: r.divergences, problems });
  }
  return out;
}

/** renderReplay(results) — the PR-time report */
export function renderReplay(results) {
  const L = [];
  const bad = results.filter((r) => r.problems.length);
  const judged = results.filter((r) => r.judged).map((r) => r.judged);
  const M = metricsOf(judged, []);
  L.push('# Atlas replay — ' + (bad.length ? bad.length + ' of ' + results.length + ' cassette(s) red' : results.length + ' cassette(s) green'));
  L.push('');
  L.push('The replay uses captured or scripted model replies and tool results through the current turn engine, tools, registry and schemas. The origin column identifies where each cassette came from.');
  L.push('');
  L.push('| cassette | origin | stop | grade | map | judged | result |');
  L.push('|---|---|---|---|---|---|---|');
  for (const r of results) {
    const j = r.judged;
    L.push('| `' + r.id + '` | ' + (r.origin ? r.origin.kind : '?') + ' | ' + (j ? '`' + (j.metrics.stopped || '?') + '`' : '—') + ' | ' + (j && j.metrics.grade ? j.metrics.grade.verdict : '—') + ' | ' + (j && j.metrics.map ? j.metrics.map.verdict : '—') + ' | '
      + (j ? (j.failures.length ? [...new Set(j.failures.map((f) => f.kind))].join(', ') : 'clean') : '—') + ' | ' + (r.problems.length ? '**red**' : 'green') + ' |');
  }
  if (bad.length) {
    L.push('');
    L.push('## Red');
    for (const r of bad) { L.push(''); L.push('### `' + r.id + '` (' + r.file + ')'); for (const p of r.problems) L.push('* ' + p); }
  }
  L.push('');
  L.push('Map axis in the replayed set: ' + M.map.match + ' match / ' + M.map.mismatch + ' mismatch / ' + M.map.unobserved + ' unobserved of ' + M.map.graded + ' (a separate axis from the answer — scripts/atlas-eval/map-state.mjs).');
  L.push('');
  L.push('Graded answers in the replayed set: ' + M.answers.correct + ' correct / ' + M.answers.incorrect + ' incorrect / ' + M.answers.absent + ' absent of ' + M.answers.graded + '. These verdicts apply to saved responses.');
  const recordings = results.filter(row => row.origin?.kind === 'recorded' && (row.delivery || row.restored?.length));
  if (recordings.length) L.push('', '## Recorded deliverables', '',
    ...recordings.map(row => '- ' + row.id + ' · ' + (row.delivery?.rows.map(row => row.kind + ' ' + row.verdict).join(', ') || 'unobserved')
      + ' · archived map after reload: ' + (row.restored?.map(row => row.verdict).join(', ') || 'unobserved')));
  return L.join('\n');
}

/* ── the time series ──────────────────────────────────────────────────────────────────────────────
   HISTORY_KEEP: one row is ≈ 2 KB of JSON (≈ 9 categories, 2 languages, ≈ 25 capabilities, each two
   numbers); 180 rows — half a year of nights — is ≈ 360 KB inside a report that already carries every
   turn's record. Past that, the artifact (30-day retention) is not where a longer history belongs. */
export const HISTORY_KEEP = 180;

const pair = (t) => [t.correct, t.n];
/** summaryOf(report) — one night, one row */
export function summaryOf(r) {
  const M = r.metrics || {};
  const A = M.answers || { byCategory: {}, byLang: {}, byCapability: {} };
  const map = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, pair(v)]));
  /* (atlas-eval-map-state) the map axis as [match, observed] — unobserved is its own count, never a 0 */
  const MA = M.map || null;
  const mpair = (v) => [v.match, v.match + v.mismatch];
  const mmap = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, mpair(v)]));
  return {
    when: r.when, build: r.build || null, verdict: r.verdict, runUrl: r.runUrl || null,
    measured: M.measured || 0, questions: M.questions || 0,
    reach: M.reach ? [M.reach.reached, M.reach.of] : null,
    answers: [A.correct || 0, A.graded || 0], absent: A.absent || 0,
    rubric: A.rubric ? [A.rubric.pass, A.rubric.graded] : null,
    cut: M.cutTurns ? M.cutTurns.n : 0, sameCallAgain: M.secondOfSameOp ? M.secondOfSameOp.total : 0,
    p50: M.durationMs ? M.durationMs.p50 : null,
    byCategory: map(A.byCategory), byLang: map(A.byLang), byCapability: map(A.byCapability),
    map: MA ? mpair(MA) : null, mapUnobserved: MA ? MA.unobserved : 0,
    mapByCategory: MA ? mmap(MA.byCategory) : {}, mapByLang: MA ? mmap(MA.byLang) : {}, mapByCapability: MA ? mmap(MA.byCapability) : {},
  };
}

/** historyOf(previous, report) — the previous report's history with tonight appended (a dry or partial
 *  run appends nothing: it measured nothing comparable) */
export function historyOf(previous, report) {
  const h = (previous && Array.isArray(previous.history)) ? previous.history.slice() : [];
  if (!report.dryRun && !report.partial && report.metrics && report.metrics.measured) h.push(summaryOf(report));
  return h.slice(-HISTORY_KEEP);
}

const pct = (p) => (!p || !p[1] ? '—' : Math.round((100 * p[0]) / p[1]) + '% (' + p[0] + '/' + p[1] + ')');

/** renderTrend(history, nights) — the last `nights` rows as tables a reader can scan down a column */
export function renderTrend(history, nights = 14) {
  const rows = (history || []).slice(-nights);
  const L = ['## Over time', ''];
  if (!rows.length) { L.push('No measured night yet — the trend starts with the first night that measures something.'); return L.join('\n'); }
  const day = (r) => String(r.when || '').slice(0, 10);
  L.push('| night | verdict | measured | reach | answers right | map right (observed) | map unobserved | rubric pass | cut short | same call again | p50 |');
  L.push('|---|---|---|---|---|---|---|---|---|---|---|');
  for (const r of rows) L.push('| ' + day(r) + ' | ' + r.verdict + ' | ' + r.measured + '/' + r.questions + ' | ' + pct(r.reach) + ' | ' + pct(r.answers) + ' | ' + pct(r.map) + ' | ' + (r.map ? (r.mapUnobserved || 0) : '—') + ' | ' + pct(r.rubric) + ' | ' + r.cut + ' | ' + r.sameCallAgain + ' | ' + (r.p50 == null ? '—' : (r.p50 / 1000).toFixed(0) + ' s') + ' |');
  for (const [title, field] of [['By kind of question', 'byCategory'], ['By language', 'byLang'], ['By capability', 'byCapability'],
    ['Map by kind of question', 'mapByCategory'], ['Map by language', 'mapByLang'], ['Map by capability', 'mapByCapability']]) {
    const keys = [...new Set(rows.flatMap((r) => Object.keys(r[field] || {})))].sort();
    if (!keys.length) continue;
    L.push('');
    const isMap = field.startsWith('map');
    L.push('### ' + title + ' — ' + (isMap ? 'final map right of the observed' : 'answers right') + ', night by night (oldest → newest)');
    L.push('');
    L.push('| ' + field.replace(/^(?:map)?[bB]y/, '').toLowerCase() + ' | ' + rows.map(day).join(' | ') + ' |');
    L.push('|---|' + rows.map(() => '---|').join(''));
    /* worst first: the row a reader should look at is the one at the top */
    const latest = (k) => { const p = rows[rows.length - 1][field] && rows[rows.length - 1][field][k]; return p && p[1] ? p[0] / p[1] : 2; };
    for (const k of keys.sort((a, b) => latest(a) - latest(b))) L.push('| ' + k + ' | ' + rows.map((r) => { const p = r[field] && r[field][k]; return p && p[1] ? p[0] + '/' + p[1] : '—'; }).join(' | ') + ' |');
  }
  return L.join('\n');
}
