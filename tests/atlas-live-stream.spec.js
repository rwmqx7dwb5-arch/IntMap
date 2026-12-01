/* ============================================================================
 *  atlas-live-stream · the page, while the turn streams
 * ----------------------------------------------------------------------------
 *  The server half is run in tests/atlas-live-stream-checks.test.mjs. This is the reader's half,
 *  in the real page: the session is seeded the way tests/r783-attach-recall.spec.js does (#R753 —
 *  supabase-js answers getSession() from localStorage), and ONLY ai-proxy is played — by a fetch
 *  wrapper installed before the page's own scripts, because Playwright's route.fulfill delivers a
 *  body all at once and what is under test here is what happens BETWEEN its bytes.
 *
 *  The upstream speaks exactly ai-proxy's wire (supabase/functions/_shared/ai-stream.js): `open`,
 *  previews, one `done` carrying {status, body}. Everything else — js/ai-core.js, js/atlas-agent.js,
 *  js/atlas-console.js, js/atlas-live.js, js/atlas-progress.js, the executor — is the product's.
 *
 *  It holds, in the page:
 *    ① a note on the way («まず…», `turn:"continuing"`) goes to the trace, never the reply bubble;
 *    ② the reply that would end the turn is visible WHILE it is written — in the trace, as a candidate, never in the answer's
 *       place while the turn can still hand it back (atlas-completion-verdict) — and the answer the loop returns takes its place
 *       once: the candidate's row goes and the sentence is in the reply exactly once; the operation's row is ticked in the trace,
 *       and while the trace can be seen the map carries no progress of its own (atlas-progress-one);
 *    ③ a stop mid-sentence keeps what was written, readable and marked unfinished, and records no answer;
 *    ④ a stream that breaks before `done` is asked again once, plainly, and the turn still answers;
 *    ⑤ (atlas-plan-on-map) a plan Atlas declared stands in the work trace with each step's OBSERVED
 *       state, stays when the turn ends, goes back to what its step drew, and is put in front of the model;
 *    ⑥ (notebook-hidden) the investigation notebook is not shown (js/atlas-notebook-store.js NOTEBOOK_SHOWN — the reader,
 *       2026-10-04: 「機能だけ残すけど、いったんユーザーには存在せず、見えないように。」): after an answered turn there
 *       is no notebook strip and no notebook button in the panel, and NOTHING NEW IS WRITTEN to its database — a reader is
 *       not recorded by a feature they cannot see. The notebook's own logic (filing, replay, Markdown) is held by
 *       tests/atlas-os-checks.test.mjs against the shown build (tests/helpers/notebook-shown.mjs); when NOTEBOOK_SHOWN goes back
 *       to true, this test's earlier form (the strip counts 2, IndexedDB holds both, replay and Markdown) is the one to restore —
 *       dev-notes/2026-10-04-notebook-hidden.md names the commit.
 * ==========================================================================*/
import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { installHermeticRouting } from './helpers/network.js';
import { seededStorageState } from './helpers/session-seed.js';

const FAKE_SESSION = {
  access_token: 'hermetic.test.token', token_type: 'bearer', expires_in: 86400,
  expires_at: Math.floor(Date.now() / 1000) + 86400, refresh_token: 'hermetic-test-refresh',
  user: { id: '00000000-0000-4000-8000-0000000005e1', aud: 'authenticated', role: 'authenticated',
    email: 'live.reader@example.invalid', app_metadata: { provider: 'google', providers: ['google'] },
    user_metadata: { full_name: 'Live Reader' }, created_at: new Date().toISOString() },
};
const NOTE = 'まず東京へ移動します。';
const ANSWER = '東京は日本の**首都**で、関東平野の南部、東京湾の北西岸にあります。';

/* The upstream, installed in the page before anything else runs. `window.__live` is its control:
   `mode` picks the script, `hold` keeps step 2 from sending `done` until the test releases it. */
function upstream(arg) {
  const { NOTE, ANSWER } = arg;
  const real = window.fetch.bind(window);
  const enc = new TextEncoder();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ev = (e, d) => enc.encode('event: ' + e + '\ndata: ' + JSON.stringify(d) + '\n\n');
  const callsByTurn = new Map();
  const repliesByCall = new Map();
  window.__live = { n: 0, bodies: [], hold: true, disconnect: null, faults: [] };
  window.fetch = async (u, init) => {
    const s = String(u && u.url ? u.url : u);
    if (!/functions\/v1\/ai-proxy/.test(s)) return real(u, init);
    let b = {}; try { b = JSON.parse(init.body); } catch (_) { b = {}; }
    const L = window.__live;
    if (b.task === 'vision_read' && L.mapMarkerFixture) {
      L.mapMarkerCalls.push({ prompt: JSON.parse(b.prompt), imageCount: b.images.length, webMode: b.webMode });
      const body = { text: JSON.stringify({ marks: L.mapMarkerFixture }), used: 1, limit: 100,
        meta: { modelServed: 'source-markers-fixture' } };
      return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (b.task !== 'atlas_turn') return new Response(JSON.stringify({ text: '{}', used: 1, limit: 100, charged: true, meta: {} }), { status: 200, headers: { 'content-type': 'application/json' } });
    const headers = new Headers(init.headers);
    const turn = headers.get('x-intmap-turn');
    const request = headers.get('x-intmap-request') || turn;
    const callId = headers.get('x-intmap-call');
    const history = (b.input || []).filter(it => it?.type === 'function_call_output');
    // A prior native output may be present in a resumed/replayed payload even when this build
    // sends the completed turn as ordinary history. Exercise that independent transport shape.
    if (L.priorNativeOutput && turn !== L.priorNativeOutput.turn) history.unshift(L.priorNativeOutput.item);
    const stepCall = callsByTurn.get(turn);
    const stage = stepCall && history.some(it => it.call_id === stepCall.call_id) ? 'answer' : 'tool';
    const retry = b.stream !== true && repliesByCall.get(callId);
    L.bodies.push({ request, turn, callId, stage, stepCallId: stepCall?.call_id, replayKey: b.replayKey, replayHeader: headers.get('x-intmap-replay'),
      pastOutputs: history.filter(it => it.call_id !== stepCall?.call_id).length,
      stream: b.stream === true, plan: JSON.stringify(b.input || []).includes('[YOUR PLAN') });
    const plain = body => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
    if (retry) return plain(retry.body);
    const n = ++L.n;
    const tool = (b.tools || []).map((t) => t.name).find((x) => /fly|view|camera/i.test(x)) || 'find_capability';
    const call = { type: 'function_call', call_id: 'c' + n, name: tool, arguments: JSON.stringify(/find/.test(tool) ? { query: 'Tokyo' } : { place: 'Tokyo' }) };
    const step1 = JSON.stringify({ turn: 'continuing', answer_mode: 'map', final_text: NOTE });
    const step2 = JSON.stringify({ turn: 'final', answer_mode: 'mixed', final_text: ANSWER });
    const first = stage === 'tool';
    if (first) callsByTurn.set(turn, call);
    if (L.disconnect && !L.disconnect.turn && first && turn && request && callId) {
      Object.assign(L.disconnect, { request, turn });
    }
    const cuts = b.stream === true && L.disconnect?.request === request && L.disconnect?.turn === turn
      && L.disconnect?.stage === stage && !L.disconnect.callId;
    if (cuts) L.disconnect.callId = callId;
    const text = first ? step1 : step2;
    /* ⑤ Atlas declares a plan in the same reply as the call of its step 1 */
    const planCall = { type: 'function_call', call_id: 'p' + n, name: 'plan', arguments: JSON.stringify({ goal: '東京を示す', steps: ['東京へ移動する', '答える'], current: 1 }) };
    const done = { status: 200, body: { text, used: 1, limit: 100, charged: true, meta: { protocol: 2 }, output: first ? (L.plan ? [planCall, call] : [call]) : [], citations: [] } };
    if (b.stream !== true) return plain(done.body);
    if (cuts) repliesByCall.set(callId, done);
    const body = new ReadableStream({ async start(c) {
      c.enqueue(ev('open', { protocol: 2 }));
      c.enqueue(ev('think', { d: first ? '**東京の位置を確かめる**' : '**答えをまとめる**' }));
      await sleep(20);
      /* (atlas-plan-on-map) 4 ms a delta (was 25) and 20 ms before the text (was 150): every claim about the draft is made while `hold` keeps
         `done` back, so the pace only has to leave the deltas apart — the time went to ⑤ (test budget) */
      for (let i = 0; i < text.length; i += 4) { c.enqueue(ev('text', { d: text.slice(i, i + 4) })); await sleep(4); }
      if (first) c.enqueue(ev('call', { id: call.call_id, name: call.name }));
      if (cuts) {
        L.faults.push({ request, turn, callId, stage });
        c.error(new TypeError('network error'));
        return;
      }
      if (!first) {
        while (L.hold && !L.released) await sleep(50);
        L.released = false;
      }
      c.enqueue(ev('done', done)); c.close();
    } });
    return new Response(body, { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };
}

const atlasTest = test.extend({
  atlasPage: async ({ browser }, use) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, storageState: seededStorageState(), acceptDownloads: true });
    try { await use(await bootAtlas(context)); }
    finally { await context.close(); }
  },
});

async function bootAtlas(context) {
  await installHermeticRouting(context);
  await context.addInitScript((sess) => {
    try {
      localStorage.setItem('intmap_ws4', JSON.stringify({ on: false }));
      localStorage.setItem('sb-vpekfwdpurzejrrmacac-auth-token', JSON.stringify(sess));
    } catch { /* ignore */ }
  }, FAKE_SESSION);
  await context.addInitScript(upstream, { NOTE, ANSWER });
  const page = await context.newPage();
  await page.goto('/', { waitUntil: 'load' });
  await page.waitForFunction(() => !!(window.IntMapGeoEngine && window.IntMapGeoEngine.hasRenderer && window.IntMapGeoEngine.hasRenderer()), null, { timeout: 60_000 });
  await page.waitForFunction(() => !!document.querySelector('#btn-account .acct-av'), null, { timeout: 60_000 });
  await page.evaluate(() => window.IntMapLazy.need('atlasConsole'));
  await page.waitForFunction(() => !!window.IntMapConsole, null, { timeout: 60_000 });
  await page.evaluate(() => window.IntMapConsole.open());
  await page.waitForSelector('#atlas-panel .atl-in', { timeout: 30_000 });
  return page;
}

const ask = async (page, q) => {
  await page.fill('#atlas-panel .atl-in', q);
  await page.click('#atlas-panel .atl-go');
};
const lastReply = (page) => page.locator('#atlas-panel .atl-b.a').last();

atlasTest('①② the note goes to the trace, the answer is shown while written and then replaced, the trace follows the operation', async ({ atlasPage: page }) => {
  await ask(page, '東京はどこ？');
  /* ① the note, live, in the trace — and not in the reply */
  await expect(page.locator('#atlas-panel .atl-trace-row.say').last()).toContainText(NOTE, { timeout: 20_000 });
  await expect(lastReply(page).locator('.atl-draft')).toHaveCount(0);
  await expect(lastReply(page)).not.toContainText(/Done\.|完了しました。/);
  /* (2026-11-26) the statement of intent (「次: …」) stands in the head beside the live word while the call is being decided and goes when the operation starts —
     it is not a history row any more, so it is not asserted here (tests/atlas-progress-display-checks.test.mjs ① covers that the wait leaves no row) */
  /* ② step 2 holds before `done`: the candidate is on screen, live, in the trace — and NOT in the answer's place */
  const cand = page.locator('#atlas-panel .atl-trace-row.say').last();
  await expect(cand).toContainText('関東平野', { timeout: 20_000 });
  await expect(lastReply(page).locator('.atl-draft')).toHaveCount(0);
  /* the trace ticked the operation — and, the trace being on screen, nothing on the map said it again
     (atlas-progress-one: four indicators for one turn was the defect) */
  await expect(page.locator('#atlas-panel .atl-trace').last().locator('.atl-trace-rows .atl-trace-row.ok')).not.toHaveCount(0, { timeout: 20_000 });
  await expect(page.locator('.atl-hud.on')).toHaveCount(0);
  await page.evaluate(() => { window.__live.released = true; });
  /* the answer takes the candidate's place: one copy of the sentence, the candidate's row gone, no draft */
  await expect(lastReply(page)).toContainText('関東平野の南部', { timeout: 20_000 });
  await expect(lastReply(page).locator('.atl-draft')).toHaveCount(0);
  await expect(page.locator('#atlas-panel .atl-trace-row.say', { hasText: '関東平野の南部' })).toHaveCount(0);
  expect(await lastReply(page).evaluate((el) => el.textContent.split('関東平野の南部').length - 1)).toBe(1);
  const lat = await page.evaluate(() => window.IntMapAtlasDebug.latency().slice(-1)[0]);
  expect(lat.how).toBe('answered');
  expect(lat.streamed).toBe(true);
  expect(lat.firstVisible).toBeLessThan(lat.firstAnswer);
  expect(lat.firstAnswer).toBeLessThan(lat.answer);
  expect(await page.evaluate(() => window.__live.bodies.every((b) => b.stream))).toBe(true);

  // Rebuild an older answer after the reader asked to follow the end of a long conversation.
  const scroll = await page.evaluate(async () => {
    const panel = document.querySelector('#atlas-panel');
    const chat = panel.querySelector('.atl-chat');
    const oldQuestion = document.createElement('div');
    oldQuestion.className = 'atl-b u';
    oldQuestion.textContent = 'Earlier question';
    const longReply = document.createElement('div');
    longReply.className = 'atl-b a';
    const content = document.createElement('div');
    content.style.height = (chat.clientHeight * 3) + 'px';
    longReply.append(content);
    chat.append(oldQuestion, longReply);
    panel.querySelector('.atl-jump').click();
    const latest = chat.scrollHeight - chat.clientHeight;
    const ended = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await ended();
    const oldTop = chat.scrollTop;
    longReply.append(document.createElement('div'));
    await ended();
    const afterRepaint = chat.scrollTop;
    chat.dispatchEvent(new WheelEvent('wheel', { deltaY: -200 }));
    chat.scrollTo({ top: latest - 200, behavior: 'instant' });
    const manual = chat.scrollTop;
    content.style.height = (chat.clientHeight * 4) + 'px';
    longReply.append(document.createElement('div'));
    await ended();
    const afterManual = chat.scrollTop;
    oldQuestion.remove();
    longReply.remove();
    return { latest, oldTop, afterRepaint, manual, afterManual };
  });
  expect(scroll.latest).toBeGreaterThan(200);
  expect(scroll.oldTop).toBeCloseTo(scroll.latest, 0);
  expect(scroll.afterRepaint).toBeCloseTo(scroll.oldTop, 0);
  expect(scroll.afterManual).toBeCloseTo(scroll.manual, 0);
});

atlasTest('③ a stop mid-sentence keeps what was written, marked unfinished, and records no answer', async ({ atlasPage: page }) => {
  await ask(page, 'もう一度');
  const cand = page.locator('#atlas-panel .atl-trace-row.say', { hasText: '関東平野' }).last();
  await expect(cand).toContainText('関東平野', { timeout: 20_000 });
  await page.click('#atlas-panel .atl-go');   /* the busy send button is Stop */
  /* stopped: what was written stays readable, marked unfinished — it never became an answer */
  await expect(lastReply(page).locator('.atl-draft.stopped')).toContainText('関東平野', { timeout: 10_000 });
  await expect(lastReply(page).locator('.atl-cancelled')).toHaveCount(1);
  await expect(lastReply(page).locator('.atl-caret')).toHaveCount(0);
  const lat = await page.evaluate(() => window.IntMapAtlasDebug.latency().slice(-1)[0]);
  expect(lat.how).toBe('cancelled');
  expect(lat.answer).toBeUndefined();
  await page.evaluate(() => { window.__live.released = true; });
});

for (const stage of ['tool', 'answer']) {
  atlasTest('④ a stream that breaks before done at the ' + stage + ' stage is received again once', async ({ atlasPage: page }) => {
    await page.evaluate(() => { window.__live.hold = false; });
    await ask(page, '東京はどこですか');
    await expect(lastReply(page)).toContainText('関東平野の南部');
    await page.evaluate((stage) => {
      const earlier = window.__live.bodies.find(row => row.stage === 'answer');
      window.__live.priorNativeOutput = { turn: earlier.turn, item: { type: 'function_call_output', call_id: earlier.stepCallId, output: 'earlier turn result' } };
      window.__live.disconnect = { stage };
    }, stage);
    await ask(page, 'もう一度、場所を短く教えてください');
    await expect(page.locator('#atlas-panel .atl-b.a')).toHaveCount(2);
    await expect(lastReply(page)).toContainText('関東平野の南部', { timeout: 30_000 });
    await expect(lastReply(page).locator('.atl-draft')).toHaveCount(0);
    const { bodies, faults } = await page.evaluate(() => window.__live);
    expect(faults).toHaveLength(1);
    expect(faults[0]).toMatchObject({ stage });
    const firstTurn = bodies[0].turn;
    const { request, turn, callId } = faults[0];
    expect(turn).not.toBe(firstTurn);
    expect(bodies.filter(b => b.turn === firstTurn).every(b => b.stream)).toBe(true);
    const [broken, receipt] = bodies.filter(b => b.turn === turn && b.callId === callId);
    expect(broken).toMatchObject({ stream: true, request, stage });
    expect(broken.pastOutputs).toBeGreaterThan(0);
    expect(broken.replayKey).toBeTruthy();
    expect(receipt).toMatchObject({ stream: false, request, turn, callId, stage, replayHeader: broken.replayKey });
    expect(bodies.filter(b => !b.stream)).toEqual([receipt]);
  });
}

atlasTest('⑤ the declared plan stands in the work trace with observed states, outlives the turn, and goes back to what a step drew', async ({ atlasPage: page }) => {
  await page.evaluate(() => { window.__live.hold = false; window.__live.plan = true; });
  await ask(page, '地図で東京を示してから答えてください');
  await expect(lastReply(page)).toContainText('関東平野の南部');
  const trace = page.locator('#atlas-panel .atl-trace').filter({ has: page.locator('.atl-plan') });
  await expect(trace).toHaveCount(1);                              /* one plan, in one place */
  await expect(page.locator('.atl-hud .atl-plan, .atl-hud-plan')).toHaveCount(0);   /* and not on the map */
  const steps = trace.locator('.atl-plan .atl-plan-step');
  await expect(steps).toHaveCount(2);
  const snap = await page.evaluate(() => window.IntMapAtlasDebug.plan());
  expect(snap.goal).toBe('東京を示す');
  await expect(trace.locator('.atl-plan-goal')).toHaveText('東京を示す');
  expect(snap.steps[0].ops.length).toBe(1);                       /* the call made after the plan call serves step 1 */
  expect(snap.steps[1].state).toBe('pending');                     /* never made current: not started */
  /* the state is the executor's verdict — and only `completed` wears the tick (the trace's own mark) */
  await expect(steps.nth(0)).toHaveClass(new RegExp('s-' + snap.steps[0].ops[0].state));
  expect(await steps.nth(0).evaluate((el) => el.classList.contains('ok'))).toBe(snap.steps[0].ops[0].state === 'completed');
  /* The model was shown the plan on the step after it was declared. */
  expect(await page.evaluate(() => window.__live.bodies.map((b) => b.plan))).toEqual([false, true]);
  /* the turn ended: the trace folded, the plan's head (goal and N/M) still stands, the steps open with the trace */
  await expect(trace.locator('.atl-plan-count')).toBeHidden();          /* (2026-11-26) the checklist is not on the page until the reader opens the trace */
  await expect(steps.nth(0)).toBeHidden();
  await trace.locator('.atl-trace-head').click();
  await expect(trace.locator('.atl-plan-count')).toBeVisible();
  await expect(steps.nth(0)).toBeVisible();
  /* the way back to what step 1 drew: the camera is sent elsewhere and the step is pressed */
  await expect(steps.nth(0)).toHaveClass(/(^|\s)can(\s|$)/);
  await page.evaluate(() => { window.IntMapGeoEngine.camera.jumpTo({ center: [-40, -30], zoom: 2 }); });
  await steps.nth(0).click();
  await page.waitForFunction(() => { const c = window.IntMapGeoEngine.camera.getCenter(); return Math.abs(c.lng - 139.7) < 3 && Math.abs(c.lat - 35.7) < 3; }, null, { timeout: 10_000 });
});

atlasTest('⑥ (notebook-hidden) the notebook is not shown, and the answered turns are not written to it', async ({ atlasPage: page }) => {
  await page.evaluate(() => { window.__live.hold = false; });
  await ask(page, '東京はどこですか');
  await expect(lastReply(page)).toContainText('関東平野の南部');
  /* no strip, no sheet, no notebook button anywhere in the panel */
  await expect(page.locator('#atlas-panel .atl-nb-strip')).toHaveCount(0);
  await expect(page.locator('#atlas-panel .atl-nb')).toHaveCount(0);
  await expect(page.locator('#atlas-panel [data-act="keep"], #atlas-panel [data-act="file"]')).toHaveCount(0);
  /* nothing new in the database a reload would read — opened fresh, not the page's cache. A browser that never had a
     notebook has no such database at all, which is the same answer: zero entries. */
  const stored = await page.evaluate(() => new Promise((res) => {
    const have = indexedDB.databases ? indexedDB.databases() : Promise.resolve(null);
    have.then((list) => {
      if (list && !list.some((d) => d.name === 'intmap-atlas-notebook')) { res(0); return; }
      const rq = indexedDB.open('intmap-atlas-notebook');
      rq.onsuccess = () => { const db = rq.result; if (!db.objectStoreNames.contains('entries')) { res(0); return; }
        const g = db.transaction('entries').objectStore('entries').count(); g.onsuccess = () => res(g.result); g.onerror = () => res(-1); };
      rq.onerror = () => res(-1);
    }, () => res(-1));
  }));
  expect(stored).toBe(0);
});

/* Geography recovery boots the same signed-in Atlas fixture in each case. */
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 80">
<g id="wooded-area" style="fill:#35a870;fill-rule:evenodd" transform="translate(2,3)"><path d="M 8 7 H 78 V 57 H 8 Z M 28 27 H 48 V 37 H 28 Z"/></g>
<g transform="translate(2 3)"><path id="survey-trace" fill="none" stroke="#5500ff" d="M 15 62 H 30 L 70 68"/></g>
</svg>`;

const surveyMarks = [[5,5],[95,5],[95,95],[5,95],[50,8],[8,50],[87,50],[50,89],[35,27],[65,73]]
  .map((pixel,i) => ({ pixel, name:'Survey point '+(i+1) }));
const distortedSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">
  <path id="embankment" fill="none" stroke="#145171" d="M 15 22 L 80 74"/>
  <g transform="translate(1 2)">${surveyMarks.map(({name,pixel:[x,y]}) => `<circle cx="${x-1}" cy="${y-2}" r="1"><title>${name}</title></circle>`).join('')}</g>
</svg>`;
const rasterMarks = [[5,5],[90,5],[5,75],[90,75],[40,12],[65,55]].map((pixel,i) => ({ pixel, name:'Marsh marker '+(i+1) }));

function vectorPdf() {
  const commands = '0.2 0.4 0.6 RG\n2 w\n10 10 m\n30 30 50 55 80 70 c\nS\nq [4 2] 0 d 10 60 m 60 64 l S Q\n';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 80] /Resources <<>> /Contents 4 0 R >>',
    '<< /Length ' + commands.length + ' >>\nstream\n' + commands + 'endstream',
  ];
  let out = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, i) => { offsets.push(out.length); out += (i+1) + ' 0 obj\n' + object + '\nendobj\n'; });
  const xref = out.length;
  return out + 'xref\n0 ' + offsets.length + '\n0000000000 65535 f \n' +
    offsets.slice(1).map((n) => String(n).padStart(10, '0') + ' 00000 n \n').join('') +
    'trailer\n<< /Root 1 0 R /Size ' + offsets.length + ' >>\nstartxref\n' + xref + '\n%%EOF\n';
}

atlasTest('Atlas recovers geographic features from unseen SVG, PDF and PNG sources', async ({ atlasPage: page }) => {
  const calls = [];
  let png;
  await page.exposeBinding('__provideMapRaster', (_, bytes) => { png = Buffer.from(bytes, 'base64'); });
  await page.evaluate((marks) => {
    window.__live.mapMarkerFixture = marks;
    window.__live.mapMarkerCalls = [];
  }, rasterMarks);
  await page.route('**/functions/v1/web-browse', async (route) => {
    const req = route.request().postDataJSON();
    calls.push(req.url);
    const isPdf = req.url.endsWith('.pdf');
    const isPng = req.url.endsWith('.png');
    const bytes = isPng ? png : Buffer.from(isPdf ? vectorPdf() : req.url.endsWith('/distortion.svg') ? distortedSvg : svg);
    await route.fulfill({ json: { ok: true, file: { name: new URL(req.url).pathname.split('/').at(-1),
      type: isPng ? 'image/png' : isPdf ? 'application/pdf' : 'image/svg+xml', url: req.url, bytes: bytes.length,
      sha256: createHash('sha256').update(bytes).digest('hex'), b64: bytes.toString('base64') } } });
  });
  const evidence = await page.evaluate(async ({marks,rasterMarks}) => {
    const gis = async () => { await window.IntMapLazy.need('gisCore'); return window.IntMapGis; };
    const fetchFile = (a) => window.IntMapConsole.dispatch({ type: 'fetchFile', ...a });
    const areaUrl = 'https://public.example.org/editions/survey.svg', pdfUrl = 'https://public.example.org/assets/plate.pdf';
    const read = async (url) => {
      const r = await fetchFile({ url, mapSource: { action: 'inspect' } });
      if (!r?.ok || !r.exec?.mapSource) throw new Error(JSON.stringify(r));
      return r.exec.mapSource;
    };
    const area = await read(areaUrl);
    const G = await gis();
    const ground = ([x, y]) => [17 + x / 100, 42 - y / 100];
    const tie = (pixel) => ({ pixel, ground: ground(pixel) });
    const ring = (l, t, r, b) => [[l,t], [r,t], [r,b], [l,b], [l,t]].map(ground);
    const reference = G.data.add({ title: 'independently stated test boundary', features: [{
      type: 'Feature', properties: { featureClass: 'woodland' },
      geometry: { type: 'Polygon', coordinates: [ring(10,10,80,60), ring(30,30,50,40)] },
    }] });
    const georef = { control: [[0,0], [100,0], [0,80], [100,80]].map(tie), check: [{ ...tie([43,29]), evidence: 'independent-observation' }], maxErrorM: 0.001 };
    const extract = (record, extra) => fetchFile({ mapSource: { action: 'extract', source: record.source.id, ...georef, ...extra } });
    const a = await extract(area, { legend: [{ label: 'woodland', color: '#35a870' }], reference: { dataset: reference.id, field: 'featureClass' }, crop: [0, 0, 100, 61], period: { start: '1980', end: '1985' } });
    const l = await extract(area, { method: 'linework', legend: [{ label: 'survey', elementIds: ['survey-trace'] }] });
    const vectorArea = await extract(area, { method: 'linework', legend: [
      { id: 'woods', label: 'woodland', geometry: 'Polygon', elementIds: ['wooded-area'] },
      { id: 'meadow', label: 'meadow', color:'#97ad58', geometry: 'Polygon', elementIds: ['no-such-group'] },
    ] });
    const pdf = await read(pdfUrl);
    const p = await extract(pdf, { method: 'linework', legend: [
      { label: 'river', color: '#336699', dash: 'solid' }, { label: 'seasonal', color: '#336699', dashArray: [4,2] },
    ] });
    const ambiguous = await extract(pdf, { method: 'linework', legend: [
      { label: 'river', color: '#336699' }, { label: 'seasonal', color: '#336699' },
    ] });
    const canvas = document.createElement('canvas');
    canvas.width = 100; canvas.height = 80;
    const context = canvas.getContext('2d');
    context.fillStyle = '#442290';
    context.fillRect(25, 20, 40, 30);
    context.fillRect(90, 70, 5, 5);
    context.fillStyle = '#171717';
    for (const {pixel:[x,y]} of rasterMarks) context.fillRect(x,y,1,1);
    const png = canvas.toDataURL('image/png').split(',')[1];
    // Hand the normal file relay a third, independently generated document.
    const rasterUrl = 'https://public.example.org/assets/archive.png';
    await window.__provideMapRaster(png);
    const retained = await fetchFile({ url: rasterUrl, draw: false });
    const pinned = retained.exec?.web?.sourceId;
    if (!pinned) throw new Error('Normal file intake did not return its retained source ID: ' + JSON.stringify(retained));
    const raster = (await fetchFile({ mapSource: { action: 'inspect', sourceId: pinned } })).exec.mapSource;
    const siteSpec = { method: 'symbols', representation: 'point-symbols', requestedGeometry: 'Polygon',
      legend: [{ id: 'survey', label: 'Survey site' }], symbols: rasterMarks.map(({ pixel }) => ({ classId: 'survey', pixel })) };
    const sites = await extract(raster, siteSpec);
    const falseArea = await extract(raster, { ...siteSpec, method: 'palette', legend: [{ label: 'Survey site', color: '#171717' }] });
    const z = await extract(raster, { legend: [{ label: 'marsh', swatch: [92, 72] }], crop: [0, 0, 85, 60] });
    const namedRasterReference = G.data.add({ title:'separate marsh ground survey', features:rasterMarks.map(({name,pixel}) => ({
      type:'Feature', properties:{name}, geometry:{type:'Point', coordinates:ground(pixel)},
    })) });
    const v = await fetchFile({ mapSource:{ action:'extract',source:raster.source.id,
      landmarks:{dataset:namedRasterReference.id,field:'name'}, maxErrorM:1,
      legend:[{label:'marsh',color:'#442290'}], crop:[0,0,85,60] } });
    const warped = await read('https://public.example.org/editions/distortion.svg');
    const survey = G.data.add({ title:'separate ground survey', features:marks.map(({name,pixel:[x,y]}) => ({
      type:'Feature', properties:{name}, geometry:{type:'Point',coordinates:[19+x/100+(y/120)**2/4, 38-y/100+x*y/50000]},
    })) });
    const n = await fetchFile({ mapSource:{ action:'extract', source:warped.source.id, method:'linework',
      landmarks:{dataset:survey.id,field:'name'}, transformModel:'auto', maxErrorM:1,
      legend:[{ label:'embankment', elementIds:['embankment'] }] } });
    const featuresOf = (r) => G.data.get(r.exec?.mapSource?.dataset?.id)?.features();
    const measured = a.ok ? await G.atlas.run({ op: 'measure', inputs: [a.exec.mapSource.dataset.id], params: { what: 'area' } }) : null;
    const display = await G.atlas.draw({ dataset: vectorArea.exec.mapSource.dataset.id });
    const vectorFeatures = featuresOf(vectorArea);
    const body = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(vectorFeatures)));
    const vectorFingerprint = [...new Uint8Array(body)].map(n => n.toString(16).padStart(2, '0')).join('');
    return { area, pdf, a, l, p, z, n, v, sites, siteFeatures:featuresOf(sites), falseArea, vectorArea, display, vectorFeatures, vectorFingerprint, ambiguous, nonlinearLines:featuresOf(n), rasterFeatures: featuresOf(z), areaFeatures: featuresOf(a), svgLines: featuresOf(l), pdfLines: featuresOf(p),
      measurement: measured?.ok };
  }, { marks:surveyMarks, rasterMarks });
  expect(evidence.sites.exec.mapSource.quality.semantic).toMatchObject({ geometryTypes:['Point'], requestedGeometryMet:false });
  expect(evidence.siteFeatures).toHaveLength(rasterMarks.length);
  expect(evidence.siteFeatures[0].properties.sourcePixel).toEqual(rasterMarks[0].pixel);
  expect(evidence.siteFeatures[0].geometry.coordinates[0]).toBeCloseTo(17.05, 8);
  expect(evidence.falseArea.exec.mapSource.why).toBe('map-representation-mismatch');
  expect(evidence.area.size).toMatchObject({ width: 100, height: 80, origin: 'top-left' });
  expect(evidence.area.preview.frame).toBeTruthy();
  expect(evidence.area.vectorSelectors.elementIds).toContain('wooded-area');
  expect(evidence.vectorArea.ok, JSON.stringify(evidence.vectorArea)).toBe(true);
  const structural = evidence.vectorArea.exec.mapSource;
  expect(structural.quality.classification).toMatchObject({ field: 'classId', missingClassIds: ['meadow'],
    classes: [{ id: 'woods', color: '#35a870', selectedShapes: 1, registeredFeatures: 1 },
      { id: 'meadow', selectedShapes: 0, registeredFeatures: 0 }],
    unclassified: { missingSelectors: 1 } });
  expect(evidence.display).toMatchObject({ ok:true, legend:{field:'classId', classes:[
    {id:'woods',label:'woodland',color:'#35a870',count:1},{id:'meadow',label:'meadow',color:'#97ad58',count:0},
  ]} });
  expect(evidence.vectorFeatures[0].geometry.coordinates).toHaveLength(2);
  expect(evidence.vectorFeatures[0].properties).toMatchObject({ classId: 'woods', sourceElementId: 'wooded-area' });
  expect(structural.output).toMatchObject({ id: structural.dataset.id, version: structural.dataset.version, sha256: evidence.vectorFingerprint });
  expect(structural.dataset.provenance.output.sha256).toBe(evidence.vectorFingerprint);
  expect(structural.dataset.provenance.output.provenanceSha256).toBe(structural.output.provenanceSha256);
  expect(evidence.pdf.vectorSelectors.strokeStyles.map(row => row.dash).sort()).toEqual(['dashed','solid']);
  expect(evidence.ambiguous.exec.mapSource.detail.classification.unclassified.ambiguous).toBe(2);
  expect(evidence.ambiguous.exec.mapSource.detail.classification.missingClassIds).toEqual(['river','seasonal']);
  expect(evidence.a.ok, JSON.stringify(evidence.a)).toBe(true);
  expect(evidence.areaFeatures[0].geometry.coordinates).toHaveLength(2);
  expect(evidence.a.exec.mapSource.quality.reference.results[0].iou).toBeCloseTo(1, 7);
  expect(evidence.a.exec.mapSource.quality.positional.independent.rmseM).toBeLessThan(0.001);
  expect(evidence.a.exec.mapSource.quality.positional.independentlyCheckedErrorM).toBeLessThan(0.001);
  expect(evidence.a.exec.mapSource.quality.positional.checkEvidence['independent-observation'].pixelBounds)
    .toEqual([43, 29, 43, 29]);
  expect(evidence.a.exec.mapSource.dataset.time.kind).toBe('constant');
  expect(evidence.a.exec.mapSource.dataset.sourceCrs).toBeNull();
  expect(evidence.a.exec.mapSource.dataset.provenance.recipe.transform.crs).toBe('EPSG:4326');
  expect(evidence.a.exec.mapSource.dataset.provenance.sourceSha256).toBe(evidence.area.source.sha256);
  expect(evidence.measurement).toBe(true);
  expect(evidence.l.ok, JSON.stringify(evidence.l)).toBe(true);
  expect(evidence.svgLines[0].geometry.coordinates[0][0]).toBeCloseTo(17.17);
  expect(evidence.svgLines[0].geometry.coordinates[0][1]).toBeCloseTo(41.35);
  expect(evidence.p.ok, JSON.stringify(evidence.p)).toBe(true);
  expect(evidence.pdfLines.map(f => f.properties.classId)).toEqual(['river','seasonal']);
  expect(evidence.pdfLines[0].geometry.coordinates.length).toBeGreaterThan(2);
  expect(evidence.pdfLines[0].geometry.coordinates[0][0]).toBeCloseTo(17.10);
  expect(evidence.pdfLines[0].geometry.coordinates.at(-1)[1]).toBeCloseTo(41.90);
  expect(evidence.z.ok, JSON.stringify(evidence.z)).toBe(true);
  expect(evidence.z.exec.mapSource.quality.extraction.classes).toEqual([{ label: 'marsh', pixels: 1200 }]);
  expect(evidence.rasterFeatures[0].properties).toMatchObject({ class: 'marsh', sourcePixels: 1200, color: '#442290' });
  expect(evidence.n.ok, JSON.stringify(evidence.n)).toBe(true);
  expect(evidence.n.exec.mapSource.quality.positional).toMatchObject({
    transformModel:'quadratic', controlSource:{method:'named-svg-markers'},
    independent:{count:2}, accepted:true,
  });
  expect(evidence.nonlinearLines[0].geometry.coordinates.length).toBeGreaterThan(10);
  expect(evidence.nonlinearLines[0].geometry.coordinates[0][0]).toBeCloseTo(19.15+(22/120)**2/4, 8);
  expect(evidence.v.ok, JSON.stringify(evidence.v)).toBe(true);
  expect(evidence.v.exec.mapSource.quality.positional.independentlyCheckedErrorM).toBeNull();
  expect(evidence.v.exec.mapSource.quality.positional.checkEvidence['shared-visual-reading'].count).toBeGreaterThan(0);
  expect(evidence.v.exec.mapSource.quality.positional).toMatchObject({
    transformModel:'affine', controlSource:{method:'visual-landmark-estimates',model:'source-markers-fixture'},
    independent:{count:1}, accepted:true,
  });
  const visual = await page.evaluate(() => window.__live.mapMarkerCalls);
  expect(visual).toHaveLength(1);
  expect(visual[0].prompt).toMatchObject({width:100,height:80,names:rasterMarks.map(mark=>mark.name)});
  expect(visual[0].imageCount).toBe(1);
  expect(visual[0].webMode).toBe('off');
  expect(calls).toHaveLength(4);
});

atlasTest('Atlas restores a pinned original and its extraction from device storage after reload', async ({ atlasPage: page }) => {
  test.setTimeout(120_000); // The saved work crosses two real page reloads.
  const url = 'https://archive.example.test/sheet-1973.svg';
  const descriptionUrl = 'https://archive.example.test/sheet-1973-key';
  const text = 'Sheet 1973\nWestern survey\n1. Gravel\n2. Peat\nEastern survey\n3. Clay\n4. Silt\nReferences\n1. Catalogue';
  const original = '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="80"><path id="gravel" d="M10 10L40 25" stroke="#251b30"/><path id="peat" d="M15 20L45 30" stroke="#305420"/></svg>';
  const bytes = Buffer.from(original);
  const hash = createHash('sha256').update(bytes).digest('hex');
  let requests = 0, online = true;
  await page.route('**/functions/v1/web-browse', async route => {
    const req = route.request().postDataJSON();
    if (![url, descriptionUrl].includes(req.url)) return route.fallback();
    requests++;
    if (!online) return route.fulfill({ json: { ok:false, code:'upstream_unreachable' } });
    if (req.url === descriptionUrl) return route.fulfill({ json: { ok:true,
      state:{ url:descriptionUrl }, page:{ title:'Archived map key', text, links:[{ href:url, text:'Sheet 1973' }], files:[], forms:[] } } });
    return route.fulfill({ json: { ok:true, file:{ url, name:'sheet-1973.svg', type:'image/svg+xml',
      bytes:bytes.length, sha256:hash, b64:bytes.toString('base64') } } });
  });
  const found = await page.evaluate(async ({url, descriptionUrl}) => {
    const dispatch = action => window.IntMapConsole.dispatch(action);
    const classes = [{ id:'1', label:'Gravel' }, { id:'2', label:'Peat' }];
    const page = await dispatch({ type:'browse', action:'open', url:descriptionUrl });
    if (!page.ok) throw new Error(JSON.stringify(page));
    return dispatch({ type:'fetchFile', url, mapSource:{ action:'inspect', sourceLegend:{ ref:descriptionUrl, region:{heading:'Sheet 1973',endHeading:'References'}, classes } } });
  }, {url,descriptionUrl});
  expect(found.ok, JSON.stringify(found)).toBe(true);
  const { source, checkpoint } = found.exec.mapSource;
  expect(source).toMatchObject({ deviceSaved:true, sha256:hash });
  expect(checkpoint).toMatchObject({ saved:true, stage:'legend' });
  expect(found.exec.mapSource.sourceLegend.region).toMatchObject({ page:1, sourceSha256:hash, firstLine:1, lastLine:7,
    headings:[{line:1,text:'Sheet 1973'},{line:2,text:'Western survey'},{line:5,text:'Eastern survey'}] });
  expect(requests).toBe(2);
  online = false;
  const reopen = async () => {
    await page.reload({ waitUntil:'domcontentloaded' });
    await page.evaluate(() => window.IntMapLazy.need('atlasConsole'));
    await page.waitForFunction(() => !!window.IntMapConsole);
  };
  await reopen();
  const extracted = await page.evaluate(async ({ sourceId, checkpointId }) => {
    const dispatch = action => window.IntMapConsole.dispatch(action);
    const at = pixel => ({ pixel, ground:[11+pixel[0]/100,39-pixel[1]/100] });
    const prior = await dispatch({ type:'fetchFile', mapSource:{ action:'inspect', sourceId } });
    const result = await dispatch({ type:'fetchFile', mapSource:{ action:'extract', sourceId, checkpointId,
      control:[[0,0],[100,0],[0,80],[100,80]].map(at), check:[[12,15],[62,45],[91,67]].map(at),
      method:'linework', representation:'boundary-lines', requestedGeometry:'LineString',
      legend:[{ id:'1', label:'Gravel', elementIds:['gravel'] }, { id:'2', label:'Peat', elementIds:['peat'] }],
    } });
    return { prior, result };
  }, { sourceId:source.sourceId, checkpointId:checkpoint.id });
  expect(extracted.prior.exec.mapSource.checkpoints).toContainEqual(expect.objectContaining({ id:checkpoint.id, stage:'legend' }));
  expect(extracted.result.ok, JSON.stringify(extracted.result)).toBe(true);
  const saved = extracted.result.exec.mapSource;
  expect(saved.checkpoint).toMatchObject({ saved:true, stage:'registered' });
  expect(saved.quality.classification).toMatchObject({ identifiedClassCount:4, extractedClassCount:2, missingClassIds:['3','4'], requestedClassIds:['1','2'], missingRequestedClassIds:[] });
  expect(requests).toBe(2);
  await reopen();
  const download = page.waitForEvent('download');
  const restored = await page.evaluate(async ({ sourceId, checkpointId }) => {
    const dispatch = action => window.IntMapConsole.dispatch(action);
    const result = await dispatch({ type:'fetchFile', mapSource:{ action:'resume', sourceId, checkpointId } });
    if (!result.ok) return { result };
    const again = await dispatch({ type:'fetchFile', mapSource:{ action:'resume', sourceId, checkpointId } });
    const output = result.exec.mapSource.output;
    const exported = await dispatch({ type:'gisExport', dataset:output.id, format:'geojson' });
    return { result, again, exported };
  }, { sourceId:source.sourceId, checkpointId:saved.checkpoint.id });
  expect(restored.result.ok, JSON.stringify(restored.result)).toBe(true);
  expect(restored.result.exec.mapSource).toMatchObject({
    output:{ sha256:saved.output.sha256, provenanceSha256:saved.output.provenanceSha256 },
    checkpoint:{ id:saved.checkpoint.id, recipe:{ control:expect.arrayContaining([{pixel:[0,0],ground:[11,39]}]) } },
  });
  expect(restored.again.exec.mapSource.output.id).toBe(restored.result.exec.mapSource.output.id);
  expect(restored.exported.ok, JSON.stringify(restored.exported)).toBe(true);
  const stream = await (await download).createReadStream();
  const parts = [];
  for await (const part of stream) parts.push(part);
  const geojson = JSON.parse(Buffer.concat(parts).toString('utf8'));
  expect(geojson.features.map(feature => feature.properties.classId)).toEqual(['1','2']);
  expect(requests).toBe(2);
});

atlasTest('an unnumbered figure key keeps its rows and appends only unfinished polygon classes after reload', async ({ atlasPage: page }) => {
  test.setTimeout(120_000);
  const url = 'https://archive.example.test/lower-basin.svg';
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80">' +
    '<rect width="120" height="80" fill="white"/><rect x="4" y="8" width="24" height="50" fill="#2e835f"/>' +
    '<rect x="28" y="8" width="25" height="50" fill="#98713b"/><rect x="65" y="10" width="8" height="10" fill="#2e835f"/>' +
    '<rect x="65" y="30" width="8" height="10" fill="#98713b"/><text x="76" y="18" font-size="8">Floodplain</text>' +
    '<text x="76" y="38" font-size="8">Salt marsh</text><text x="76" y="67" font-size="8">Other map</text></svg>';
  const body = Buffer.from(svg);
  const sha256 = createHash('sha256').update(body).digest('hex');
  let downloads = 0;
  await page.route('**/functions/v1/web-browse', async route => {
    if (route.request().postDataJSON().url !== url) return route.fallback();
    downloads++;
    return route.fulfill({ json: { ok: true, file: { url, name: 'lower-basin.svg', type: 'image/svg+xml',
      bytes: body.length, b64: body.toString('base64'), sha256 } } });
  });
  const first = await page.evaluate(async sourceUrl => {
    const dispatch = args => window.IntMapConsole.dispatch({ type: 'fetchFile', ...args });
    const classes = [{ id: 'A', label: 'Floodplain' }, { id: 'B', label: 'Salt marsh' }];
    const frame = { bounds: [62, 5, 120, 45], rows: [
      { id: 'A', labelBounds: [74, 8, 120, 23], swatchBounds: [64, 9, 74, 21] },
      { id: 'B', labelBounds: [74, 28, 120, 43], swatchBounds: [64, 29, 74, 41] },
    ] };
    const inspect = await dispatch({ url: sourceUrl, mapSource: { action: 'inspect', sourceLegend: { classes, frame } } });
    if (!inspect.ok) return inspect;
    const { source, checkpoint } = inspect.exec.mapSource;
    const ground = ([x, y]) => [162 + x / 200, -46 - y / 200];
    const tie = pixel => ({ pixel, ground: ground(pixel) });
    const extracted = await dispatch({ mapSource: {
      action: 'extract', sourceId: source.sourceId, checkpointId: checkpoint.id, method: 'palette',
      crop: [0, 0, 60, 75], representation: 'filled-areas', requestedGeometry: 'Polygon',
      legend: [classes[0]], control: [[0, 0], [60, 0], [0, 75], [60, 75]].map(tie),
      check: [[12, 14], [46, 49]].map(pixel => ({ ...tie(pixel), evidence: 'independent-observation' })),
      maxErrorM: 1, distributionChecks: [
        { pixel: [12, 20], classId: 'A' }, { pixel: [27, 20], classId: 'A' },
        { pixel: [29, 20], classId: 'B' }, { pixel: [58, 62] },
      ],
    } });
    return { inspect, extracted };
  }, url);
  expect(first.inspect?.ok, JSON.stringify(first)).toBe(true);
  const keys = first.inspect.exec.mapSource.sourceLegend;
  expect(keys).toMatchObject({ inventory: 'figure-region', association: { state: 'embedded-frame', page: 1 },
    coverage: { selectedFrame: 'verified', fullFigure: 'unconfirmed' },
    frame: { complete: true, rows: [{ color: '#2e835f' }, { color: '#98713b' }] } });
  expect(first.extracted?.ok, JSON.stringify(first.extracted)).toBe(true);
  const saved = first.extracted.exec.mapSource;
  expect(saved.quality.classification.missingClassIds).toEqual(['B']);
  expect(saved.quality.coverage.distribution).toMatchObject({ matched: 3, mismatched: 1, unknown: 0 });
  expect(saved.quality.positional.independentlyCheckedErrorM).toBeLessThan(1);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.evaluate(() => window.IntMapLazy.need('atlasConsole'));
  await page.waitForFunction(() => !!window.IntMapConsole);
  const continued = await page.evaluate(async ({ sourceId, id }) => {
    const result = await window.IntMapConsole.dispatch({ type: 'fetchFile', mapSource: {
      action: 'extract', sourceId, checkpointId: id, continueMissing: true,
    } });
    if (!result.ok) return result;
    const map = result.exec.mapSource;
    const rows = window.IntMapGis.data.get(map.output.id).features();
    return { result, classes: rows.map(feature => feature.properties.classId).sort() };
  }, { sourceId: saved.source.sourceId, id: saved.checkpoint.id });
  expect(continued.result?.ok, JSON.stringify(continued)).toBe(true);
  const complete = continued.result.exec.mapSource;
  expect(complete.quality.classification.missingClassIds).toEqual([]);
  expect(complete.quality.coverage.distribution).toMatchObject({ matched: 4, mismatched: 0, unknown: 0 });
  expect(complete.quality.coverage.reason).toBe('map-source-coverage-incomplete');
  expect(continued.classes).toEqual(['A', 'B']);
  expect(downloads).toBe(1);
});

atlasTest('an internal legend is masked in both the geography and the transparent original', async ({ atlasPage: page }) => {
  const url = 'https://public.example.org/editions/islands.svg';
  const body = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="120" height="80">' +
    '<rect width="120" height="80" fill="white"/><g fill="#2e835f">' +
    '<rect x="9" y="9" width="20" height="20"/><rect x="91" y="51" width="20" height="20"/>' +
    '<rect x="37" y="34" width="8" height="9"/></g><text x="48" y="41" font-size="8">Woodland</text></svg>');
  const sha256 = createHash('sha256').update(body).digest('hex');
  let downloads = 0;
  await page.route('**/functions/v1/web-browse', async route => {
    if (route.request().postDataJSON().url !== url) return route.fallback();
    downloads++;
    return route.fulfill({ json: { ok: true, file: { url, name: 'islands.svg', type: 'image/svg+xml',
      bytes: body.length, b64: body.toString('base64'), sha256 } } });
  });
  const measured = await page.evaluate(async sourceUrl => {
    const run = args => window.IntMapConsole.dispatch({ type:'fetchFile', ...args });
    const classes = [{id:'wood',label:'Woodland'}];
    const frame = {bounds:[35,29,91,48],rows:[{id:'wood',swatchBounds:[36,32,46,45],labelBounds:[47,32,87,45]}]};
    const inspected = await run({url:sourceUrl,mapSource:{action:'inspect',sourceLegend:{classes,frame}}});
    if (!inspected.ok) return {inspected};
    const info = inspected.exec.mapSource;
    const tie = ([x,y]) => ({pixel:[x,y],ground:[32+x/500,41-y/500]});
    const extracted = await run({draw:false,mapSource:{action:'extract',sourceId:info.source.sourceId,checkpointId:info.checkpoint.id,
      control:[[0,0],[120,0],[120,80],[0,80]].map(tie),check:[tie([11,16]),tie([93,56])],maxErrorM:1,
      representation:'filled-areas',requestedGeometry:'Polygon',legend:classes,
      distributionChecks:[{pixel:[14,14],classId:'wood'},{pixel:[100,60],classId:'wood'},{pixel:[40,39]}]}});
    if (!extracted.ok) return {inspected,extracted};
    const vect = extracted.exec.mapSource;
    const overlay = await run({mapSource:{action:'overlay',sourceId:info.source.sourceId,checkpointId:vect.checkpoint.id,
      requestedGeometry:'Polygon'}});
    const plate = overlay.exec.mapSource;
    const raster = plate.dataset && window.IntMapGis.data.get(plate.dataset.id);
    const values = raster?.read(0);
    const pixel = (x,y) => values?.[y*raster.width+x];
    return {inspected,extracted,overlay,masked:pixel(40,39),present:pixel(14,14),
      vectorCount:window.IntMapGis.data.get(vect.output.id).features().length,
      drawn:plate.draw?.sid && window.IntMapGeoEngine.layers.hasDynamicImage(plate.draw.sid)};
  }, url);
  expect(measured.extracted?.ok, JSON.stringify(measured)).toBe(true);
  expect(measured.vectorCount).toBe(2);
  expect(measured.extracted.exec.mapSource.quality.coverage).toMatchObject({
    completeness:'partial', sourceExtent:{excluded:[[35,29,91,48]],excludedPixels:1064},
    distribution:{matched:2,mismatched:0,unknown:1},
  });
  expect(measured.overlay?.ok, JSON.stringify(measured)).toBe(true);
  expect(measured.overlay.exec.mapSource).toMatchObject({source:{sha256},dataset:{kind:'raster'},
    draw:{ok:true}, quality:{coverage:{completeness:'partial',missingClassIds:['wood'],requestedGeometryMet:false}}});
  expect(Number.isNaN(measured.masked)).toBe(true);
  expect(measured.present).toBe(0x2e835fff);
  expect(measured.drawn).toBe(true);
  expect(downloads).toBe(1);
});
