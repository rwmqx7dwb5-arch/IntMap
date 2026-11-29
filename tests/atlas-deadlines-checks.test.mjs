/* ============================================================================
 *  Atlas · deadlines — A TURN THAT ALWAYS ENDS  (js/atlas-deadlines.js, js/proxy-fetch.js,
 *  js/fetch-deadline.js, and the clocks of js/atlas-agent.js)
 * ----------------------------------------------------------------------------
 *  (tests-by-topic) Formerly tests/r452-checks.test.mjs; the test titles keep their #R452 names.
 * ----------------------------------------------------------------------------
 *  R452 — A TURN THAT ALWAYS ENDS
 * ----------------------------------------------------------------------------
 *  Reported from production (build R430 / R433, measured 2026-08-24): open a News event's detail
 *  through `.ev-sources`, ask Atlas 「この出来事について詳しく」, and the bubble stays on 「Searching」
 *  for more than two minutes before the renderer itself stops responding — taking other tabs on the
 *  same origin with it. `ai-proxy` answered 200 both times (5.1 s and 33.3 s), so nothing was wrong
 *  with the model, the account or the transport. What never came back was the EVIDENCE.
 *
 *  ⚠⚠⚠ THE DEFECT WAS THE ABSENCE OF A CLOCK, NOT THE PRESENCE OF A LOOP. There is no runaway
 *  recursion and no unbounded retry anywhere in that path; every ceiling the loop had counted
 *  something (steps, calls, malformed replies) and NONE of them measured time. Between 「Atlas chose
 *  a tool」 and 「the answer is drawn」 the awaits with no deadline of any kind were:
 *
 *      js/atlas-agent.js        await execute(call)              — and one step may carry eight
 *      js/atlas-toolsurface.js  await runAction(built.action)
 *      js/atlas-console.js      await Promise.all(jobs)          — waits for the SLOWEST source
 *      js/atlas-console.js      _fetchJSON — 3 proxies × 9 s, WALKED, clock cleared at the headers
 *      js/atlas-sources.js      _fetchText — the same ladder again
 *      js/atlas-geo-resolve.js  geocode() / _nomExtent()         — Nominatim, no signal at all
 *      js/atlas-verify.js       _atlGeocodeStrict()              — Nominatim, ×24 in a file, and
 *                                                                  the LAST await before drawing
 *
 *  Every test below drives the real module, not a copy of it.
 * ==========================================================================*/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { makeAtlasAgent } from '../js/atlas-agent.js';
import { fetchViaProxy } from '../js/proxy-fetch.js';
import { jsonWithin } from '../js/fetch-deadline.js';
import { makeAtlasSources } from '../js/atlas-sources.js';
import { makeFetchJSON, newTurnController, settleWithin } from '../js/atlas-deadlines.js';
import { codeOnly } from '../scripts/code-only.mjs';
import { capsSource } from './helpers/atlas-kernel.mjs';   /* (atlas-capability-modules) what each capability does lives in js/atlas-cap-<namespace>.js now — the kernel is both */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');
/* ⚠ (#R345, fourteen rounds of it) A COMMENT THAT DESCRIBES THE DEFECT IS NOT THE DEFECT. Every
   file touched this round explains in prose what it used to do, so a check for 「the old ladder is
   gone」 read against the raw text would be satisfied by the note saying it is gone. */
const code = (p) => codeOnly(read(p));

const AGENT = makeAtlasAgent();

/* A body that begins and then stalls — a 200 whose bytes never finish arriving. This is what
   api.allorigins.win did on the live site (headers in ~8.7 s, body later or never), and it is the
   ONE shape the old `clearTimeout`-on-headers pattern could not survive. A real Response rejects
   `.text()` when its signal aborts; so does this one, and if the caller has stopped arming the
   signal across the body read, nothing here ever settles — which is the failure being tested. */
function stallingFetch() {
  const calls = [];
  return Object.assign(async (url, init) => {
    calls.push(String(url));
    const signal = init && init.signal;
    return {
      ok: true, status: 200,
      text: () => new Promise((_res, rej) => {
        if (!signal) return;                                  /* unbounded on purpose: the test races it */
        if (signal.aborted) return rej(new Error('AbortError'));
        signal.addEventListener('abort', () => rej(new Error('AbortError')));
      }),
    };
  }, { calls });
}
/* the test's own backstop, so a regression FAILS instead of hanging the suite */
const orHang = (p, ms) => Promise.race([p, new Promise((res) => setTimeout(() => res('HUNG'), ms))]);

/* ── ① a body that never finishes is still bounded ─────────────────────────────────────────────── */
test('R452 ①: fetchViaProxy keeps the clock armed until the body is READ, not until the headers land', async () => {
  const real = globalThis.fetch;
  const realWindow = globalThis.window;
  const stub = stallingFetch();
  globalThis.fetch = stub;
  /* (own-fetch-relay) a configured Supabase URL, so the rung that stalls is our own relay — without one the
     ladder has no rung at all and this would pass without testing anything */
  globalThis.window = { SUPABASE_URL: 'https://sb.test' };
  try {
    const t0 = Date.now();
    const out = await orHang(fetchViaProxy('https://news.google.com/rss/search?q=x', { budgetMs: 1500 }), 12000);
    assert.ok(stub.calls.length > 0, 'a rung was actually attempted');
    assert.notEqual(out, 'HUNG', 'a proxy that answers 200 and then stalls mid-body must not hold the call open');
    assert.equal(out, null, 'nothing was fetched, so nothing is what the caller is told');
    assert.ok(Date.now() - t0 < 9000, 'the whole ladder must finish inside the budget it was given, not per-attempt');
  } finally { globalThis.fetch = real; globalThis.window = realWindow; }
});

test('R452 ①b: jsonWithin rejects on its deadline rather than waiting out a stalled body', async () => {
  const real = globalThis.fetch;
  globalThis.fetch = stallingFetch();
  try {
    const out = await orHang(jsonWithin('https://nominatim.openstreetmap.org/search?q=x', 300)
      .then(() => 'RESOLVED', () => 'REJECTED'), 8000);
    assert.equal(out, 'REJECTED', 'the deadline must reach the caller as a failure, the way a refusal does');
  } finally { globalThis.fetch = real; }
});

/* ── ② a tool that never returns no longer takes the turn with it ──────────────────────────────── */
test('R452 ②: a tool that never settles is reported to Atlas, and the turn goes on', async () => {
  const replies = [
    { text: '', toolCalls: [{ id: 't0', name: 'web_search', arguments: { query: 'news' } }] },
    { text: 'ここまでで分かったことを答えます。', toolCalls: [] },
  ];
  let i = 0;
  const model = async () => replies[Math.min(i++, replies.length - 1)];
  const out = await orHang(AGENT.runTurn({
    model,
    tools: { web_search: { name: 'web_search', description: 'x', parameters: { type: 'object', required: ['query'], properties: { query: { type: 'string', minLength: 1 } } } } },
    execute: () => new Promise(() => { /* the network that never answers */ }),
    messages: [{ role: 'user', content: 'この出来事について詳しく' }],
    limits: { toolTimeoutMs: 60 },
  }), 8000);
  assert.notEqual(out, 'HUNG', 'the turn must not inherit the tool’s silence');
  assert.equal(out.results.length, 1);
  assert.equal(out.results[0].ok, false);
  assert.equal(out.results[0].error, 'tool_timeout', 'and Atlas is TOLD what happened, rather than the loop deciding for it');
  assert.equal(out.text, 'ここまでで分かったことを答えます。', 'the reader still gets a sentence');
});

/* ── ③ …and neither does a turn that has simply run long ───────────────────────────────────────── */
test('R452 ③: past a turn clock a caller set, the loop stops calling tools — and does not force an answer', async () => {
  /* an injected clock — the loop reads `opts.now`, so this asserts the real branch with no sleeping */
  let t = 0;
  const now = () => (t += 100);
  const model = async (req) => (req.final
    ? { text: '取得できなかったものを添えて答えます。', toolCalls: [] }
    : { text: '', toolCalls: [{ id: 't0', name: 'web_search', arguments: { query: 'news' } }] });
  const out = await orHang(AGENT.runTurn({
    model, now,
    tools: { web_search: { name: 'web_search', description: 'x', parameters: { type: 'object', required: ['query'], properties: { query: { type: 'string', minLength: 1 } } } } },
    execute: async () => ({ ok: true }),
    messages: [{ role: 'user', content: 'この出来事について詳しく' }],
    limits: { turnBudgetMs: 250 },
  }), 8000);
  assert.notEqual(out, 'HUNG');
  assert.equal(out.stopped, 'time_budget');
  /* (atlas-unbounded-execution) the product sets no turn clock now (LIMITS.turnBudgetMs 0); a caller still may. And a
     stopped turn is not made to write an answer it could not reach (the user, 2026-11-24) — the caller shows what it has. */
  assert.equal(out.text, '', 'no answer is forced out of a turn that was stopped');
  assert.ok(out.calls >= 1, 'and it is not a turn that was prevented from doing anything');
});

test('R452 ③b: the two clocks are LIMITS, and limits are technical — none of them is a smaller world', () => {
  /* (atlas-unbounded-execution) no ceiling Atlas had may be LOWERED — and since 2026-11-24 there is none to lower: the
     counts bound nothing by default (tests/atlas-unbounded-execution-checks.test.mjs ⑩) */
  for (const k of ['maxSteps', 'maxToolCalls', 'maxPerStep']) assert.equal(AGENT.LIMITS[k], Infinity, k);
  /* ⚠ MEASURED, NOT PICKED. One ordinary turn about an open news article took 191 s on the live
     site (four ai-proxy calls: 8.1 / 51.2 / 48.9 / 17.2 s), the slowest single call was 73.2 s, and
     ONE working `analyze` can cost ~200 s (2 model calls + a 32 s gather + a 20 s pinning pass).
     A deadline under those cuts turns that were about to succeed — the defect, re-introduced as a
     limit, which is exactly what CONSTITUTION.md §5 forbids. */
  assert.ok(AGENT.LIMITS.toolTimeoutMs >= 210000, 'a tool deadline this tight would cut a working analyze');
  assert.ok(!(AGENT.LIMITS.turnBudgetMs > 0) || AGENT.LIMITS.turnBudgetMs >= 400000, 'no turn clock — or none that would cut a turn that was about to answer');
});

/* ── ④ Atlas stopped keeping private copies of the relay ladder ────────────────────────────────── */
test('R452 ④: Atlas fetches evidence through the app’s ONE relay ladder', () => {
  /* a spelling on purpose: «no private copy of the ladder exists» is a claim about the source text itself */
  for (const f of ['js/atlas-console.js', 'js/atlas-sources.js', 'js/atlas-deadlines.js']) {
    const s = code(f);
    assert.ok(!/PROX\s*=\s*\[\s*x\s*=>\s*x\s*,/.test(s), `${f} still carries its own sequential proxy ladder`);
    assert.ok(!/corsproxy\.io/.test(s), `${f} names a public relay directly instead of going through js/proxy-fetch.js`);
  }
  for (const f of ['js/atlas-sources.js', 'js/atlas-deadlines.js']) {
    assert.match(code(f), /fetchViaProxy\(/, `${f} must reach the relays through the one module that clocks them`);
  }
  /* …and the module it now uses is the one that puts OUR Edge Function first (#R216)
     ⚠ (#R533) THIS LINE USED TO READ `assert.match(…, /news-relay\?u=/)`, AND THAT IS A SPELLING.
     When #R533 generalised the single hard-coded relay into the OWN_RELAYS table — because a
     second caller (the Companies tab's share prices) needed the same treatment — the literal
     `news-relay?u=` became `${r.fn}?u=` and this assertion went red WITHOUT ANYTHING BREAKING.
     #R488's lesson, one more time: pin the fact, not the characters. The fact #R216 bought is that
     a URL one of our own relays can serve is offered to that relay BEFORE any public one. */
  const pf = read('js/proxy-fetch.js');
  const tbl = /const OWN_RELAYS = \[([\s\S]*?)\n {2}\];/.exec(pf);
  assert.ok(tbl, 'js/proxy-fetch.js publishes the table of our own relays');
  const rows = [...tbl[1].matchAll(/fn: '([a-z-]+)',\s*test: \(u\) => (\/[^\n]*?\/)\.test\(u\)/g)]
    .map(([, fn, re]) => ({ fn, re: new RegExp(re.slice(1, -1)) }));
  assert.ok(rows.length, 'the table has entries');
  const news = rows.find((r) => r.re.test('https://news.google.com/rss/search?q=x'));
  assert.ok(news, 'a Google News RSS URL is still routed through one of our own Edge Functions');
  /* (own-fetch-relay) …and there is no public one left to be tried after it: the list is built from our own
     relays alone, so the defect #R216 bought its way out of — a reader's request walking a ladder of
     strangers — cannot come back as a tail either. */
  assert.match(pf, /return mine\.map\(/, 'the list is built from our own relays alone');
  assert.ok(!/PUBLIC_PROXIES|corsproxy\.io|allorigins\.win|corsfix\.com|codetabs\.com/.test(code('js/proxy-fetch.js')),
    'and no public relay stands behind them');
});

/* ── ⑤ every await between the tool call and the drawing has a deadline ────────────────────────── */
test('R452 ⑤: no Atlas path awaits Nominatim without a clock', () => {
  /* a spelling: which helper a call goes THROUGH is not observable from outside without waiting out the helper's own clock */
  for (const f of ['js/atlas-verify.js', 'js/atlas-geo-resolve.js']) {
    const s = code(f);
    assert.ok(!/fetch\(\s*['"`]https:\/\/nominatim/.test(s), `${f} still calls Nominatim with a bare fetch`);
    assert.match(s, /jsonWithin\(\s*['"`]https:\/\/nominatim/, `${f} must go through the deadline helper`);
  }
  /* the mapping self-check awaits up to 24 of them one after another — the PASS needs the budget */
  assert.match(code('js/atlas-verify.js'), /PINPASS_BUDGET_MS/, 'the pinning pass has no budget');
});

/* ── ⑥ Stop reaches the network, and a superseding turn does not stack on top of the old one ───── */
test('R452 ⑥: an aborted turn stops fetching, instead of running its relay ladder out', async () => {
  const real = globalThis.fetch;
  const realWindow = globalThis.window;
  const stub = stallingFetch();
  globalThis.fetch = stub;
  /* (own-fetch-relay) the ladder's rungs are our own relays, which exist only when a Supabase URL is configured
     — as it is on the live site. Without one there is nothing to start, and nothing to stop. */
  globalThis.window = { SUPABASE_URL: 'https://sb.test' };
  const ctl = new AbortController();
  try {
    const p = fetchViaProxy('https://news.google.com/rss/search?q=x', { budgetMs: 60000, signal: ctl.signal, direct: true });
    await new Promise((r) => setTimeout(r, 80));
    const opened = stub.calls.length;
    assert.ok(opened > 0, 'the racer never started, so this proves nothing');
    ctl.abort();
    const out = await orHang(p, 4000);
    assert.notEqual(out, 'HUNG', 'Stop must not leave the ladder running its full budget');
    assert.equal(out, null);
    await new Promise((r) => setTimeout(r, 120));
    assert.equal(stub.calls.length, opened, 'a cancelled call must not open further relay attempts');
  } finally { globalThis.fetch = real; globalThis.window = realWindow; ctl.abort(); }
});

test('R452 ⑥c: asking a second question ABORTS the first turn instead of joining it', () => {
  /* ⚠ (tests-by-topic) THE MODULE HALF IS RUN, NOT READ. This used to match the text
     `newTurnController(prev)…prev.abort()`, which a rename of the parameter turns red and a body that
     aborts the WRONG controller leaves green. What #R452 needs is the behaviour: the controller being
     replaced is aborted, and the one handed back is a fresh, live one. */
  const prev = new AbortController();
  const next = newTurnController(prev);
  assert.equal(prev.signal.aborted, true, 'newTurnController must actually cancel the controller it replaces');
  assert.ok(next && next !== prev, 'and hand back a new controller rather than the cancelled one');
  assert.equal(next.signal.aborted, false, '…which is live, so the new turn is not born cancelled');
  assert.ok(newTurnController(null), 'the first turn has nothing to cancel and still gets a controller');
  /* the console half stays a spelling: `_abortCtl` is a closure variable inside js/atlas-console.js's
     factory, which needs the whole app (DOM, map, AI transport) to construct */
  const s = (code('js/atlas-console.js') + '\n' + capsSource());
  /* the run() path installs a fresh controller — and must cancel the one it is replacing. Measured
     on the live site before this line existed: a superseded ai-proxy call ran 12.6 s more and
     returned 200, a superseded turn issued a NEW external fetch 3.7 s after being replaced, and
     calls were still going out 280 s after the reader's last message with the button idle. */
  assert.match(s, /_abortCtl=newTurnController\(_abortCtl\)/, 'a new turn still replaces the old AbortController without aborting it');
  assert.ok(!/_abortCtl=\(typeof AbortController/.test(s), 'the un-aborting replacement is still in the file');
  /* …and the Stop button's own path is unchanged */
  assert.match(s, /function _stopRun\(\)[\s\S]{0,160}_abortCtl\.abort\(\)/, 'Stop must still abort');
});

test('R452 ⑥b: Atlas hands its turn signal to the evidence fetches, not only to the model call', async t => {
  /* kept as a spelling: the turn signal is closure state inside js/atlas-console.js, which needs the whole app to construct */
  /* ⚠ the signal is a THUNK read at call time — one captured when the module was wired would belong
     to no turn at all, because `run()` installs the controller when a turn starts */
  const s = (code('js/atlas-console.js') + '\n' + capsSource());
  assert.match(s, /turnSignal\s*=\s*\(\)\s*=>[\s\S]{0,90}_abortCtl\.signal/, 'there is no way for a fetch to see the turn’s controller');
  assert.match(s, /makeFetchJSON\(turnSignal\)/, 'the JSON evidence fetcher is not given the thunk');
  const oldWindow = globalThis.window;
  globalThis.window = {SUPABASE_URL:'https://relay.test'};
  t.after(() => { globalThis.window = oldWindow; });
  const reads = [];
  t.mock.method(globalThis,'fetch',async url => {
    reads.push(String(url));
    return String(url).includes('news.google') ? new Response('<rss><channel/></rss>') : Response.json({articles:[]});
  });
  let foreground = AbortSignal.abort();
  const turnSignal = () => foreground;
  const sources = makeAtlasSources({lang:'en'},{_fetchJSON:makeFetchJSON(turnSignal),turnSignal,WEB_BUDGET_MS:1000,EVIDENCE_BUDGET_MS:1000});
  async function states() {
    const jsonNote = {}, rssNote = {};
    await sources._gdeltNews('rail',[],'1d',1000,jsonNote);
    await sources._gnewsNews('rail',[],() => rssNote);
    return [jsonNote.reason,rssNote.reason];
  }
  assert.deepEqual(await states(),['aborted','aborted']);
  assert.equal(reads.length,0);
  foreground = new AbortController().signal;
  assert.deepEqual(await states(),['ok','ok']);
  assert.ok(reads.length >= 2);
});

test('R452 ⑤b: the evidence gather is bounded, and says how many sources did not arrive', async () => {
  /* the call sites are closure code in js/atlas-console.js (the app-wide factory), so they stay spellings */
  const s = (code('js/atlas-console.js') + '\n' + capsSource());
  assert.ok(!/await\s+Promise\.all\(jobs\)/.test(s), 'the gather still waits for the slowest source with no ceiling');
  assert.match(s, /settleWithin\(jobs,\s*GATHER_BUDGET_MS\)/, 'the gather is not bounded');
  assert.match(s, /missing\.push\(lateNote\(/, 'a source that did not arrive in time must be named, not silently dropped');
  /* …and the gather reports the count rather than swallowing it.
     ⚠ (tests-by-topic) RUN, NOT READ: this matched the text `res(n - done)`, which is one way to write
     the count and not the count. Two jobs that never settle and one that does, under a 40 ms budget. */
  const never = () => new Promise(() => {});
  const late = await orHang(settleWithin([never(), Promise.resolve(1), never()], 40), 4000);
  assert.equal(late, 2, 'settleWithin must say HOW MANY were still in flight');
  assert.equal(await settleWithin([Promise.resolve(1), Promise.reject(new Error('x'))], 4000), 0,
    'a gather whose jobs all settled — a refusal is settled too — reports nothing missing');
  assert.equal(await settleWithin([], 10), 0, 'and an empty gather is not a late one');
});

/* ── (atlas-timeout-cancel) the deadline ends the WORK: the call's signal is aborted when it passes ───────── */
test('atlas-timeout-cancel: a tool past its deadline has its callSignal aborted, and Atlas is told it was cancelled', async () => {
  let seen = null;
  const replies = [
    { text: '', toolCalls: [{ id: 't0', name: 'web_search', arguments: { query: 'news' } }] },
    { text: 'answer', toolCalls: [] },
  ];
  let i = 0;
  const out = await orHang(AGENT.runTurn({
    model: async () => replies[Math.min(i++, replies.length - 1)],
    tools: { web_search: { name: 'web_search', description: 'x', parameters: { type: 'object', required: ['query'], properties: { query: { type: 'string', minLength: 1 } } } } },
    execute: (call, facts) => { seen = facts.callSignal; return new Promise(() => {}); },
    messages: [{ role: 'user', content: 'q' }],
    limits: { toolTimeoutMs: 40 },
  }), 8000);
  assert.ok(seen, 'the executor is handed the call signal');
  assert.equal(seen.aborted, true, 'and it is aborted once the deadline has passed');
  assert.match(out.results[0].message, /was cancelled/);
});

test('a tool waits past its execution deadline for reader input, then resumes its deadline', async () => {
  const ready = Promise.withResolvers();
  const decision = Promise.withResolvers();
  let requests = 0;
  const out = AGENT.runTurn({
    model: async () => ++requests === 1
      ? { text: '', toolCalls: [{ id: 't0', name: 'tool', arguments: {} }] }
      : { text: 'answer', toolCalls: [] },
    tools: { tool: { name: 'tool', description: 'x', parameters: { type: 'object' } } },
    execute: async (call, facts) => {
      ready.resolve(facts.callSignal);
      await facts.awaitInput(decision.promise);
      return new Promise(() => {}); // Execution stalls after the reader answers.
    },
    messages: [{ role: 'user', content: 'q' }],
    limits: { toolTimeoutMs: 30 },
  });
  const signal = await ready.promise;
  await new Promise(resolve => setTimeout(resolve, 90));
  assert.equal(requests, 1);
  assert.equal(signal.aborted, false);
  decision.resolve('run');
  const verdict = await orHang(out, 8000);
  assert.equal(verdict.results[0].error, 'tool_timeout');
  assert.equal(signal.aborted, true);
});
