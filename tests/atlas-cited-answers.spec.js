/* ============================================================================
 *  atlas-cited-answers · an answer's sources, in the real page
 * ----------------------------------------------------------------------------
 *  The core is run in tests/atlas-cited-answers-checks.test.mjs. This is the reader's half: a real Atlas turn,
 *  with ONLY ai-proxy played (the tests/r783-attach-recall.spec.js harness — a seeded session, the upstream
 *  replaced, everything else the product's). The model asks for two tools a reader's question would need —
 *  a query of the volcano table and the map's clock set to 1900 — and then writes an answer that repeats ONE
 *  value the query returned (read out of the tool result it was handed, as a model would) and one number that
 *  no tool returned. It holds:
 *    ① the returned value carries [n], the invented one does not, and [n] is the query's column and its record
 *    ② the line items are the border records drawn at 1900, each with its licence; the line card opens
 *    ③ the answer can be cited: the credit line names the map and every listed source
 *    ④ the copy of the reply carries the list
 * ==========================================================================*/
import { recoverCitedTurn, recoverOversizeRoute, recoverStoppedAnswer } from './session-recovery.js';
import { test, expect } from '@playwright/test';
import { registerGisRecoveryTests } from './atlas-map-gis-storage.js';
import { checkAtlasRecoveryMemory } from './atlas-recovery-memory.js';
import { registerRecoveryAssetTests } from './atlas-recovery-assets.js';
import { installHermeticRouting, collectPageDiagnostics } from './helpers/network.js';
import { seededStorageState } from './helpers/session-seed.js';

test.use({channel:'chromium'});
const deployed = process.env.INTMAP_VERIFY_ANSWER_URL;
if (!deployed) test.describe('Atlas recovery assets',registerRecoveryAssetTests);
if (!deployed) registerGisRecoveryTests();
if (!deployed) test('Atlas keeps the saved child, attachment and GIS versions across recovery', async ({page}) => {
  await checkAtlasRecoveryMemory(page);
});

const FAKE_SESSION = {
  access_token: 'hermetic.test.token', token_type: 'bearer', expires_in: 86400,
  expires_at: Math.floor(Date.now() / 1000) + 86400, refresh_token: 'hermetic-test-refresh',
  user: { id: '00000000-0000-4000-8000-00000000c17e', aud: 'authenticated', role: 'authenticated',
    email: 'cited.reader@example.invalid', app_metadata: { provider: 'google', providers: ['google'] },
    user_metadata: { full_name: 'Cited Reader' }, created_at: new Date().toISOString() },
};
const INVENTED = '4,321';   /* a number no tool returns: it must stay unmarked */
let page, diag, turnBodies, echoed;

/* Read the first elevation stated by the query. Coordinates, timestamps and other calls are not evidence for this figure. */
function valueFrom(body) {
  const query = body.input?.find((item) => item.type === 'function_call_output' && item.call_id === 'c1_0');
  if (!query) return null;
  const text = String(query.output || '');
  try {
    const result = JSON.parse(text.split('\n').find((line) => line.startsWith('{')) || '');
    const column = result.details?.provenance?.find((p) => p.kind === 'number' && p.unit === 'm');
    const fact = column?.facts?.[0];
    if (fact?.geography && Number.isFinite(fact.value)) return { name: fact.geography, value: fact.value.toLocaleString('en-US') };
  } catch (_) { /* a different result does not identify the observed volcano */ }
  return null;
}

test.describe('Cited answers and confirmation', () => {
test.describe.configure({ mode: 'serial' });
test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);   /* a whole turn, then the 1900 borders drawn and their records read */
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, storageState: seededStorageState() });
  await installHermeticRouting(context, deployed ? [new URL(deployed).hostname] : []);
  await context.addInitScript((sess) => {
    try { localStorage.setItem('intmap_ws4', JSON.stringify({ on: false })); localStorage.setItem('sb-vpekfwdpurzejrrmacac-auth-token', JSON.stringify(sess)); } catch { /* ignore */ }
  }, FAKE_SESSION);
  turnBodies = []; echoed = null;
  await context.route('**/functions/v1/ai-proxy', async (route) => {
    let body = {}; try { body = JSON.parse(route.request().postData() || '{}'); } catch { body = {}; }
    let text = '{}', extra = {};
    if (String(body.task || '') === 'atlas_turn' && body.protocol === 2) {
      turnBodies.push(body);
      const n = turnBodies.length;
      let r;
      if (n === 1) r = { turn: 'continuing', final_text: '調べます。', calls: [
        { name: 'query_data', arguments: { from: 'volcanoes', where: [{ col: 'elevM', op: '>=', value: 6000 }], show: ['elevM'], order: { col: 'elevM', dir: 'desc' }, limit: 1 } },
        { name: 'set_time', arguments: { year: 1900 } },
        { name:'run_capability', arguments:{id:'map.drawLine',args:{points:[[179,1],[179.5,1.2],[-179.6,1.5]],label:'Pacific survey transect'}} }] };
      else { echoed = valueFrom(body) || echoed; r = { turn: 'final', final_text: (echoed?.name || '?') + ' の標高は ' + (echoed?.value || '?') + ' m です。参考までに ' + INVENTED + ' という数もあります。 ([apnews.com](https://apnews.com/article/a1))' }; }
      text = JSON.stringify({ turn: r.turn, final_text: r.final_text });
      extra = { citations: [{ url: 'https://apnews.com/article/a1', title: 'Ceasefire talks continue' }], output: (r.calls || []).map((c, i) => ({ type: 'function_call', call_id: 'c' + n + '_' + i, name: c.name, arguments: JSON.stringify(c.arguments) })), meta: { protocol: 2 } };
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(Object.assign({ text, used: 1, limit: 100, charged: true }, extra)) });
  });
  page = await context.newPage();
  diag = collectPageDiagnostics(page);
  await page.goto(deployed || '/', { waitUntil: 'load' });
  await page.waitForFunction(() => !!(window.IntMapGeoEngine && window.IntMapGeoEngine.hasRenderer && window.IntMapGeoEngine.hasRenderer()), null, { timeout: 60_000 });
  await page.waitForFunction(() => !!document.querySelector('#btn-account .acct-av'), null, { timeout: 60_000 });
  await page.evaluate(() => window.IntMapLazy.need('atlasConsole'));
  await page.waitForFunction(() => !!window.IntMapConsole, null, { timeout: 60_000 });
  await page.evaluate(() => window.IntMapConsole.open());
  await page.waitForSelector('#atlas-panel .atl-in', { timeout: 30_000 });
  await page.fill('#atlas-panel .atl-in', '6000m を超える火山で一番高いのは？ 1900年の国境と指定した3点を結ぶ調査線も見せて');
  await page.click('#atlas-panel .atl-go');
  await expect.poll(() => turnBodies.length, { timeout: 120_000 }).toBeGreaterThanOrEqual(2);
  /* the sources are ONE collapsed line (<details class="atl-srcs">): wait for the rows to exist, then open it as a reader would */
  await page.waitForSelector('#atlas-panel details.atl-srcs .atl-srcs-list li', { state: 'attached', timeout: 60_000 });
  await page.locator('#atlas-panel details.atl-srcs > summary').last().click();
  /* the map's half (the border records) lands after the answer */
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('#atlas-panel .atl-srcs-list li[data-kind="line"]').length), { timeout: 60_000 }).toBeGreaterThan(0);
});
test.afterAll(async () => { try { await page.context().close(); } catch { /* */ } });

test('① a value the query returned carries [n]; a number no tool returned does not', async () => {
  expect(echoed, 'the tool result handed to the model carried a value to repeat').toBeTruthy();
  /* the marks land with the answer's repaint, the border records with another: read after the reader's [n] is on screen, not at the instant the list is (CI's nightly
     run read the page between the two — its own failure snapshot, taken a moment later, shows the [1] beside 6,879) */
  await expect.poll(() => page.evaluate(() => document.querySelectorAll('#atlas-panel sup.atl-srcn a').length), { timeout: 30_000 }).toBeGreaterThan(0);
  const got = await page.evaluate(() => {
    const bub = [...document.querySelectorAll('#atlas-panel .atl-srcs')].pop().closest('.atl-b');
    const sups = [...bub.querySelectorAll('sup.atl-srcn a')].map((a) => ({ n: a.getAttribute('data-atl-srcn'), before: a.parentElement.previousSibling ? a.parentElement.previousSibling.textContent.slice(-8) : '' }));
    const items = [...bub.querySelectorAll('.atl-srcs-list li')].map((li) => ({ n: li.getAttribute('data-n'), kind: li.getAttribute('data-kind'), text: li.textContent }));
    return { sups, items, html: bub.innerHTML.length };
  });
  expect(got.sups.length, JSON.stringify(got)).toBeGreaterThanOrEqual(1);
  expect(got.sups.some((s) => s.before.includes('4,321')), 'the invented number is unmarked').toBe(false);
  const item = got.items.find((i) => i.n === got.sups[0].n);
  expect(item.kind).toBe('number');
  expect(item.text).toMatch(/Smithsonian|GVP|Global Volcanism/);
});

test('② the lines are the border records of 1900, each with its licence, and the line card opens', async () => {
  const lines = await page.evaluate(() => [...document.querySelectorAll('#atlas-panel .atl-srcs-list li[data-kind="line"]')].map((li) => li.textContent));
  expect(lines.length).toBeGreaterThan(0);
  expect(lines.join('\n')).toMatch(/1900/);
  expect(lines.some((t) => /CC|ODbL|GPL|licen|ライセンス|BY/.test(t)), lines.join('\n')).toBe(true);
  await page.locator('#atlas-panel .atl-srcs-btn[data-atl-line]').first().click();
  await page.waitForSelector('.bp-popup', { timeout: 20_000 });
});

test('③ the answer can be cited, naming the map and every listed source', async () => {
  await page.locator('#atlas-panel .atl-srcs-citebox summary').last().click();
  await page.waitForSelector('#atlas-panel .atl-srcs-citebody textarea.atl-srcs-credit', { timeout: 30_000 });
  const credit = await page.locator('#atlas-panel .atl-srcs-citebody textarea.atl-srcs-credit').last().inputValue();
  expect(credit).toMatch(/IntMap/);
  expect(credit).toMatch(/Smithsonian|GVP|Global Volcanism/);
  const ref = await page.locator('#atlas-panel .atl-srcs-citebody textarea.atl-srcs-ref').last().inputValue();
  expect(ref).toMatch(/IntMap/);
});

test('④ the visible credit line and the list are part of what Copy copies', async () => {
  const txt = await page.evaluate(() => [...document.querySelectorAll('#atlas-panel .atl-srcs')].pop().parentElement.textContent);
  expect(txt).toMatch(/この回答の出典|Sources of this answer/);
  expect(txt).toMatch(/出典表記|Credit line/);
  expect(diag.pageErrors || [], 'no page errors').toEqual([]);
});

/* (atlas-answer-sources) the page the prose cites is a source chip, the background map's credit is not counted as a source, and on a phone the first press opens the card */
test('⑤ a cited host is a chip with a card; the basemap credit is not a source; a phone press opens the card', async () => {
  const got = await page.evaluate(() => {
    const bub = [...document.querySelectorAll('#atlas-panel .atl-srcs')].pop().closest('.atl-b');
    return { chips: [...bub.querySelectorAll('a.atl-sc')].map((a) => a.getAttribute('data-host')), blue: bub.querySelectorAll('.atl-md a.atl-a').length,
      sum: bub.querySelector('details.atl-srcs > summary').textContent, mapRows: bub.querySelectorAll('.atl-srcs-list li[data-kind="map"]').length,
      h2: (() => { const h = bub.querySelector('h2.atl-h2'); return h ? parseFloat(getComputedStyle(h).fontSize) / parseFloat(getComputedStyle(bub.querySelector('.atl-md')).fontSize) : 0; })() };
  });
  expect(got.chips).toContain('apnews.com');
  expect(got.blue, 'prose carries no blue link for a host').toBe(0);
  expect(got.mapRows, 'no background credit is a row of the sources list').toBe(0);
  await page.setViewportSize({ width: 390, height: 780 });
  await page.locator('#atlas-panel a.atl-sc').first().scrollIntoViewIfNeeded();
  await page.locator('#atlas-panel a.atl-sc').first().hover();
  await expect(page.locator('.atl-scard')).toBeVisible();
  const sourceLink = page.locator('.atl-scard .atl-scard-open');
  await expect(sourceLink).toHaveCSS('text-decoration-line', 'none');
  await expect(sourceLink).toHaveAttribute('href', 'https://apnews.com/article/a1');
  await expect(sourceLink).toHaveText('Ceasefire talks continue');
  await expect(page.locator('.atl-scard')).not.toContainText(/Open the original article|元記事を開く/);
  const card = await page.locator('.atl-scard').boundingBox();
  expect(card.x).toBeGreaterThanOrEqual(0);
  expect(card.x + card.width).toBeLessThanOrEqual(390);
});

test('the cited turn and a spilled route recover together after reload', async () => {
  // The full route write and reload consumed over 50 s in the runner trace on their own.
  // Give recovery its own budget, while retaining every assertion on the cited turn.
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 780 });
  await recoverCitedTurn(page);
});

test('⑥ confirmation stays in the answer and hands the receipt to the same and next model requests', async () => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const jobId = '00000000-0000-4000-8000-000000000202';
  let starts = 0;
  await page.route('**/functions/v1/atlas-jobs', (route) => {
    starts++;
    return route.fulfill({ status: 202, json: { jobId, created: true, status: 'queued' } });
  });
  await page.route('**/rest/v1/atlas_jobs?*', (route) => route.fulfill({
    json: [{ id: jobId, title: 'Confirmation regression', status: 'queued', tasks_total: 1 }],
  }));
  await page.route('**/rest/v1/atlas_job_tasks?*', (route) => route.fulfill({ json: [] }));

  const aiEndpoint = '**/functions/v1/ai-proxy';
  const input = page.locator('#atlas-panel .atl-in');
  const send = page.locator('#atlas-panel .atl-go');
  for (const approve of [true, false]) {
    const beforeStarts = starts;
    const model = [];
    const staleAnswer = Promise.withResolvers();
    const callId = approve ? 'confirm-run' : 'confirm-decline';
    const serveTurn = async (route) => {
      const body = route.request().postDataJSON();
      const output = [], meta = { protocol: 2 };
      let text = '{}';
      if (body.task === 'atlas_turn' && body.protocol === 2) {
        model.push(body);
        if (model.length === 1) {
          text = JSON.stringify({ turn: 'continuing', final_text: 'I will ask before starting the background job.' });
          meta.webUsed = true;
          output.push({ type: 'function_call', call_id: callId, name: 'run_capability',
            arguments: JSON.stringify({ id: 'jobs.start', args: { title: 'Confirmation regression', tasks: [{ goal: 'Read one public map source' }] } }) });
        } else {
          const raw = body.input.find(it => it.type === 'function_call_output' && it.call_id === callId)?.output;
          const result = raw && JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1));
          const job = result?.details?.job;
          if (approve && result?.code === 'needs_confirm') await staleAnswer.promise;
          const say = job ? `Job ${job.id} is ${job.status}.`
            : result?.code === 'confirmation_declined' ? 'You declined the operation.' : 'The job has not started.';
          text = JSON.stringify({ turn: 'final', final_text: say });
        }
      }
      await route.fulfill({ status: 200, json: { text, used: 1, limit: 100, charged: true, output, meta } });
    };
    await page.route(aiEndpoint, serveTurn);
    try {
      await input.fill('Start the background job once I confirm.');
      await send.click();
      const answer = page.locator('#atlas-panel .atl-b.a').last();
      const choice = answer.locator('[data-confirm="' + (approve ? 'run' : 'no') + '"]');
      await expect(choice).toBeVisible({ timeout: 12_000 });
      expect(starts).toBe(beforeStarts);
      await choice.evaluate(button => button.click());
      await expect(choice).toBeEnabled();
      await choice.click({ timeout: 12_000 });

      if (approve) {
        const card = answer.locator(`[data-atl-job="${jobId}"]`);
        await expect(card).toBeVisible({timeout:35_000});
        staleAnswer.resolve();
        await expect(answer.locator('.atl-md')).toContainText(`Job ${jobId} is queued.`);
        await expect(card).toContainText(/waiting|待機中/);
        expect(starts).toBe(beforeStarts + 1);
      } else {
        await expect(answer.locator('.atl-md')).toContainText('You declined the operation.');
        expect(starts).toBe(beforeStarts);
      }
      await expect(choice).toHaveCount(0);
      await expect(send).not.toHaveClass(/busy/);
      await input.fill('What happened to my background job?');
      await send.click();
      await expect.poll(() => model.length).toBeGreaterThanOrEqual(3);
      await expect(send).not.toHaveClass(/busy/);
      const prefix = 'IntMap confirmation receipt: ';
      const saved = model[2].input.findLast(it => typeof it.content === 'string' && it.content.startsWith(prefix));
      expect(saved).toBeDefined();
      const nextReceipt = JSON.parse(saved.content.slice(prefix.length));
      if (approve) expect(nextReceipt.details.job).toMatchObject({ id: jobId, status: 'queued' });
      else expect(nextReceipt.code).toBe('confirmation_declined');
    } finally {
      staleAnswer.resolve();
      await page.unroute(aiEndpoint, serveTurn);
    }
  }
});

});


test('a survey route and its view survive an actual renderer crash', async ({page,context})=>{
  await recoverOversizeRoute(page,context);
});

/* The published-route regression shares this suite’s browser and Atlas boot. */
const publisher = 'https://example.org/railway/published-service';
const stations = [{ name: 'Tokyo', country: 'Japan' }, { name: 'Yokohama', country: 'Japan' }];
const routeTitle = '東京から横浜への公表経路';
const layerName = 'World railways';
const missing = '運河口から北埠頭までの公表形状が得られていません';

const scenarios = [
  ['en', 'direct and repaired published routes have the same controls', compareRoutes],
  ['jp', 'an incomplete published route identifies the missing section', incompleteRoute],
  ['jp', 'adopted route and layer switches survive immediate reload', restoreComparison],
  ['jp', 'stopped Atlas answers retain results and request cost across a reload',
    ({page}) => recoverStoppedAnswer(page,openAtlas)],
];
for (const [language, title, exercise] of scenarios) {
  test(title, async ({ page, context }) => {
    test.setTimeout(120_000);
    await installHermeticRouting(context, deployed ? [new URL(deployed).hostname] : []);
    await context.addInitScript(sess => {
      const prior=JSON.parse(localStorage.getItem('intmap_session2') || '{}');
      localStorage.setItem('intmap_session2', JSON.stringify({...prior,tabInit:true}));
      localStorage.setItem('intmap_ws4', JSON.stringify({on:false}));
      localStorage.setItem('sb-vpekfwdpurzejrrmacac-auth-token', JSON.stringify(sess));
    }, FAKE_SESSION);
    await page.setViewportSize({width:1280,height:900});
    await page.goto(deployed || '/');
    await page.waitForFunction(() => !!document.querySelector('#btn-account .acct-av'));
    await page.evaluate(lang => { const s=document.getElementById('setting-lang'); s.value=lang; s.dispatchEvent(new Event('change',{bubbles:true})); },language);
    await expect(page.locator('#setting-lang')).toHaveValue(language);
    await openAtlas(page);
    await testAdoptedSurface(page, exercise);
  });
}
async function openAtlas(page) {
  // Atlas can be selected before its console has mounted and while startup is
  // still restoring the sidebar. Use the same idempotent open as the app's commands.
  await page.waitForFunction(() => window.__imBoot?.isDone() && typeof window.IntMapAtlas?.ensure==='function');
  await page.evaluate(async () => {
    const console=await window.IntMapAtlas.ensure();
    if (!console) throw new Error('The Atlas console failed to load');
    console.open();
  });
  await expect(page.locator('#atlas-panel .atl-in')).toBeVisible({timeout:30_000});
}

async function testAdoptedSurface(page, exercise) {
  let replies = [], verification = [], tasks = [];
  let finalCandidate;
  const endpoint = '**/functions/v1/ai-proxy';
  const serveAdopted = async (route) => {
    const req = JSON.parse(route.request().postData() || '{}');
    tasks.push(req.task);
    if (req.task === 'atlas_turn') for (const item of req.input || []) {
      if (item.type === 'function_call_output' && String(item.output).includes('"ok":false')) tasks.push([item.call_id, item.output]);
    }
    const response = { used: 1, limit: 100, charged: true, meta: { protocol: 2 } };
    if (req.task === 'atlas_turn') {
      const review = (req.input || []).some(item => String(item.output || item.content || '').includes('map_visibility'));
      const reply = replies.shift() || (review ? finalCandidate : null);
      if (!reply) return route.abort();
      const [output, text] = reply;
      if(text.turn==='final') finalCandidate=reply;
      Object.assign(response, { output, text: JSON.stringify(text), citations: [] });
    } else if (req.task === 'atlas_verify') {
      response.text = JSON.stringify(verification.shift() || { unmet: [], met: [{ need: '経路', how: '地図に描画済み' }] });
    } else response.text = '{}';
    await route.fulfill({ status: 200, contentType: 'application/json', json: response });
  };
  await page.route(endpoint, serveAdopted);
  const dataset = await page.evaluate(async ({ publisher }) => {
    await window.IntMapLazy.need('gisCore');
    const record = window.IntMapData.add({
      title: 'Coastal Rail schedule',
      provenance: { sourceUrl: publisher, url: publisher + '.zip', licence: 'CC BY 4.0' },
      features: [{ type: 'Feature', id: 'outbound', properties: { agencyName: 'Coastal Rail', shapeBasis: 'published', travelMode: 'RAIL' },
        geometry: { type: 'LineString', coordinates: [[139.6917, 35.6895], [139.692, 35.611], [139.638, 35.444]] } }]
    });
    return record.id;
  }, { publisher });
  const compose = (id, relation = {}) => call(id, 'compose_map', {
    title: routeTitle, items: stations, relations: [{ from: 1, to: 2, type: 'route', mode: 'rail', basis: 'source',
      source: { dataset, featureId: 'outbound', maxOffsetM: 10000 }, ...relation }]
  });
  const draw = (id) => compose(id);
  const layer = (id, on) => call(id, 'set_layer', { name: layerName, on });
  const final = (ids) => [[], { turn: 'final', answer_mode: 'map', deliverables: ids, final_text: '青い線は公表経路です。' }];
  const work = (calls) => [calls, { turn: 'continuing', final_text: '' }];
  const latest = () => page.locator('#atlas-panel .atl-b.a').last();
  const diagnostic = async () => JSON.stringify({ tasks, remaining: replies.length, checks: verification.length,
    ...await page.evaluate(() => {
      const record = window.IntMapAtlasState.lastTurn();
      const reply = Array.from(document.querySelectorAll('#atlas-panel .atl-b.a')).at(-1);
      return { status: record?.status, unmet: record?.unmet, operations: record?.operations?.map(o => [o.capabilityId, o.status, o.code]),
        selected: reply?.__atlDeliverables, layers: reply?.__atlResults?.filter(row=>row.meta?.layerControl).map(row=>
          ({delivery:row.act?.__deliveryId, operation:row.act?.__result?.operationId, layer:row.meta.layerControl, status:row.meta.status})),
        answer: reply?.textContent };
    }) });
  async function ask(question, nextReplies, nextVerification = []) {
    const before = await page.locator('#atlas-panel .atl-b.a').count();
    replies = nextReplies.slice();
    verification = nextVerification.slice();
    tasks = [];
    finalCandidate = undefined;
    await page.locator('#atlas-panel .atl-in').fill(question);
    await page.locator('#atlas-panel .atl-go').click();
    await expect(page.locator('#atlas-panel .atl-b.a')).toHaveCount(before + 1);
    if(nextReplies.some(([output])=>output.length)){
      await expect(page.locator('#atlas-panel .atl-trace-head').last()).toContainText(/回答しました|Answered|回答できませんでした|Could not answer/, { timeout: 45_000 });
    } else {
      await expect(latest().locator('.atl-r-head .atl-md')).toContainText(nextReplies.at(-1)[1].final_text,{timeout:45_000});
    }
    expect(await latest().locator('.atl-md').count(), await diagnostic()).toBe(1);
    await expect(latest().locator('.atl-md')).toContainText('公表経路');
    const count = await page.locator('#atlas-panel .atl-b.a').count();
    return page.locator('#atlas-panel .atl-b.a').nth(count - 1);
  }
  async function surface(reply) {
    return reply.evaluate((el, url) => ({
      switches: [...el.querySelectorAll('.atl-r-ops [role=switch]')].map(sw => sw.getAttribute('aria-label')),
      source: [...el.querySelectorAll('.atl-r-body a[href]')].find(a => a.href === url)?.textContent,
      opacity: el.querySelectorAll('.atl-r .atl-ctl-op').length,
      unfinished: el.querySelectorAll('.atl-unmet, .atl-cut-go').length,
      workingInAnswer: el.querySelectorAll('.atl-interim').length,
    }), publisher);
  }

  await exercise({ page, ask, work, final, draw, compose, layer, latest, surface, diagnostic });
}

async function compareRoutes({ page, ask, work, final, draw, compose, layer, surface, diagnostic }) {
  const direct = await ask('東京都から横浜市までの公表経路を表示', [work([draw('direct')]), final(['direct'])]);
  const answerIndex = await page.locator('#atlas-panel .atl-b.a').count() - 1;
  const original = page.locator('#atlas-panel .atl-b.a').nth(answerIndex);
  const oldRelation = await page.evaluate(() => window.IntMapAtlasState.snapshot({ only: ['routeGeometry'] }).routeGeometry.items
    .find(item => item.segments.some(segment => segment.sourceFeatureId === 'outbound'))?.id);
  expect(oldRelation).toBeTruthy();
  const {unfinished:directUnfinished,...directSurface}=await surface(direct);
  expect(directSurface).toEqual({switches:[routeTitle],source:'Coastal Rail',opacity:0,workingInAnswer:0});
  const witnessed=await page.evaluate(()=>window.IntMapAtlasState.lastTurn().mapVisibility);
  const observedIds=[...witnessed.visible,...witnessed.bad,...witnessed.unconfirmed].flatMap(row=>
    ['seen','outside','covered','unconfirmed'].flatMap(kind=>row.objects?.[kind] || []));
  expect(new Set(observedIds).size).toBe(3);
  if(witnessed.bad.length || witnessed.unconfirmed.length) expect(directUnfinished).toBeGreaterThan(0);
  await direct.getByRole('switch', { name: routeTitle }).click();
  await expect(direct.getByRole('switch', { name: routeTitle })).toHaveAttribute('aria-checked', 'false');

  const repaired = await ask('公表経路を地図で見せて', [
    work([layer('exploration-on', true), layer('exploration-off', false), call('empty-search', 'run_capability', {
      id: 'data.gisRemote', args: { action: 'search', origins: ['held'], q: 'unknown-fixture-catalogue-title' }
    })]),
    [[], { turn: 'final', answer_mode: 'text', deliverables: [], final_text: '公表経路の形状はまだ取得できていません。' }],
    work([compose('recovered', { replaces: oldRelation })]),
    final(['recovered']),
  ], [
    { met: [], unmet: [{ need: '指定区間の公表形状を表示', why: '公表形状未取得', seen: 'missing' }] },
    { met: [{ need: '両市をつなぐ公表経路', how: '地図の出典付きの線', prev: 'g1' }], unmet: [] }
  ]);
  const {unfinished:repairedUnfinished,...repairedSurface}=await surface(repaired);
  expect(repairedSurface,await diagnostic()).toEqual(directSurface);
  const repairedWitness=await page.evaluate(()=>window.IntMapAtlasState.lastTurn().mapVisibility);
  if(repairedWitness.bad.length || repairedWitness.unconfirmed.length) expect(repairedUnfinished).toBeGreaterThan(0);
  const trace = page.locator('#atlas-panel .atl-trace').last();
  await trace.locator('.atl-trace-head').click();
  await expect(trace).toContainText(/World railways|世界の鉄道/);
  await expect(repaired).not.toContainText(/Visibility confirmed|表示確認済み/);
  await original.getByRole('switch', { name: routeTitle }).click();
  await expect(original.getByRole('switch', { name: routeTitle })).toHaveAttribute('aria-checked', 'true');
  const oldSnapshot = await original.evaluate(el => Object.values(el.__ovlSnap['map.compose'].sources).flatMap(source => source.features));
  expect(oldSnapshot.length).toBeGreaterThan(0);
  expect(oldSnapshot.some(f => f.properties?.id === oldRelation)).toBe(false);

  const unfinished=await repaired.evaluate(el=>el.__atlCheckpoint.unfinished);
  await expect(repaired.locator('xpath=following-sibling::*[1]').locator('.atl-msg-continue')).toHaveCount(unfinished?1:0);
  const unadopted=await ask('別の丘陵を調べて公表経路を表示',[
    work([draw('survey-only')]),final([]),final([]),final([]),
  ]);
  await expect(unadopted.locator('.atl-r-ops [role=switch]')).toHaveCount(0);
  await expect(unadopted.locator('.atl-unmet').filter({hasText:/依頼された地図|Requested map/}).first()).toBeVisible();
  expect(await page.evaluate(()=>window.IntMapAtlasCompose.isVisible())).toBe(false);
}

async function incompleteRoute({ ask, work, final, draw }) {
  const partial = await ask('別の輸送経路で公表形状の確認できた区間を表示', [work([draw('known-leg')]), final(['known-leg']), final(['known-leg'])],
    [{ unmet: [{ need: '運河口から北埠頭までの区間', why: missing, seen: 'missing' }], met: [] }]);
  await expect(partial.locator('.atl-unmet[role="status"]')).toContainText(missing);
}

async function restoreComparison({ page, ask, work, final, draw, latest, diagnostic }) {
  test.setTimeout(150_000);
  const name='世界の鉄道';
  const comparison = await ask('鉄道網と公表経路を比較', [work([call('network','set_layer',{name,on:true,temporary:true}), draw('comparison')]), final(['network', 'comparison'])]);
  const switches = await comparison.locator('.atl-r-ops [role="switch"]').evaluateAll(elements => elements.map(el => el.getAttribute('aria-label')));
  expect(switches, await diagnostic()).toHaveLength(2);
  expect(new Set(switches).size).toBe(2);
  expect(switches).toContain(routeTitle);
  const network = comparison.locator('.atl-layer-control [role="switch"]');
  await expect(page.locator('#beta-dl-rail'),await diagnostic()).toBeChecked();
  const savedRail=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('intmap_session2')||'{}').layers?.includes('beta-dl-rail'));
  await expect.poll(savedRail).toBe(true);
  await network.click();
  expect(await savedRail()).toBe(false);
  await expect(network).toHaveAttribute('aria-checked', 'false');
  await expect(comparison.locator('.atl-layer-opacity')).toBeHidden();

  const routeSwitch=comparison.getByRole('switch',{name:routeTitle});
  await expect(comparison.locator('.atl-recovery-status')).toContainText(/Results saved in this tab|このタブに成果を保存しました/);
  await page.evaluate(()=>{
    const importKey=crypto.subtle.importKey.bind(crypto.subtle);
    crypto.subtle.importKey=(format,data,algorithm,...args)=>algorithm==='HKDF'
      ? new Promise(()=>{}) : importKey(format,data,algorithm,...args);
  });
  await routeSwitch.click();
  await expect(routeSwitch).toHaveAttribute('aria-checked','false');
  await page.reload();
  await openAtlas(page);
  await expect(page.locator('#setting-lang')).toHaveValue('jp');
  const resumed=latest();
  const restoredSwitch=resumed.getByRole('switch',{name:routeTitle});
  await expect(restoredSwitch).toHaveAttribute('aria-checked','false',{timeout:30_000});
  await expect(resumed.locator('.atl-layer-control [role=switch]')).toHaveAttribute('aria-checked','false');
  await expect(resumed.locator('.atl-r-body a').filter({hasText:'Coastal Rail'})).toHaveAttribute('href',publisher);
  expect(await page.evaluate(()=>window.IntMapAtlasCompose.isVisible())).toBe(false);
  await restoredSwitch.click();
  await expect.poll(()=>page.evaluate(()=>window.IntMapAtlasCompose.isVisible())).toBe(true);
  expect(await page.evaluate(()=>window.IntMapAtlasState.snapshot({only:['routeGeometry']}).routeGeometry.items
    .some(item=>item.segments.some(segment=>segment.sourceFeatureId==='outbound')))).toBe(true);
  const card=resumed.locator('.atl-ent').first();
  const point=card.locator('.atl-ent-el').first();
  await expect(card.locator('.atl-ent-sw[role=switch]')).toBeVisible();
  const pointId=await point.getAttribute('data-figs');
  const drawn=()=>page.evaluate(id=>window.IntMapGeoEngine.layers.sourceData('atl-compose-src')?.features
    .some(feature=>feature.properties.id===id),pointId);
  await expect.poll(drawn).toBe(true);
  await point.click();
  await expect(point).toHaveAttribute('aria-pressed','false');
  await expect.poll(drawn).toBe(false);
  await point.click();
  await expect.poll(drawn).toBe(true);

  const target=await resumed.evaluate(el=>el.__atlCheckpoint.requestKey);
  await resumed.locator('xpath=following-sibling::*[1]').getByRole('button',{name:'この回答に返信',exact:true}).click();
  await expect(page.locator('.atl-reply-target')).toContainText('鉄道網と公表経路を比較');
  const reply=await ask('この公表経路の説明を続けて',[[[],{turn:'final',answer_mode:'text',deliverables:[],final_text:'公表経路を引き継ぎました。'}]]);
  expect(await reply.evaluate(el=>el.__atlCheckpoint.requestKey)).toBe(target);
  await expect(page.locator('.atl-reply-target')).toHaveCount(0);

  const textAnswer=text=>[[],{turn:'final',answer_mode:'text',deliverables:[],final_text:text}];
  const independent=await ask('地図に関係しない別の質問です', [textAnswer('公表経路とは独立した質問です。')]);
  expect(await independent.evaluate(el=>el.__atlCheckpoint.requestKey)).not.toBe(target);
  expect(await page.evaluate(id=>window.IntMapObjects.focus(id),pointId)).toBe(true);
  const selected=await ask('選択した場所を引き継いで確認して', [textAnswer('公表経路の選択地点を確認しました。')]);
  expect(await selected.evaluate(el=>el.__atlCheckpoint.requestKey)).toBe(target);
}

function call(call_id, name, args) {
  return { type: 'function_call', call_id, name, arguments: JSON.stringify(args) };
}

if (!deployed) test.describe('GIS map recovery', () => {
  test.use({ storageState: seededStorageState() });

  test('Atlas restores the exact drawn dataset and its map switch after a reload', async ({ page }) => {
    test.setTimeout(120_000);
    await installHermeticRouting(page.context());
    await page.goto('/');
    await page.waitForFunction(() => window.IntMapAtlas && window.IntMapGeoEngine?.render.available());
    await openAtlas(page);
    const original = await page.evaluate(async () => {
      await window.IntMapLazy.need('gisCore');
      const shape = [[4.37, 51.93], [4.42, 51.98], [4.50, 52.04]];
      const registry = window.IntMapData;
      const dataset = registry.add({ id: 'published-canal', title: 'Published canal survey', features: [{
        type: 'Feature', id: 'survey-line', properties: { id: 'survey-line' },
        geometry: { type: 'LineString', coordinates: shape },
      }] });
      await window.IntMapConsole.runDirect('Show the surveyed canal', [{ type: 'gisDraw', dataset: dataset.id }]);
      return { id: dataset.id, version: registry.versionOf(dataset.id), shape };
    });
    const control = page.locator('#atlas-panel .atl-b.a').last().locator('.atl-map-toggle');
    await expect(control).toHaveAttribute('aria-checked', 'true');

    await page.reload();
    await page.waitForFunction(() => window.IntMapAtlas && window.IntMapGeoEngine?.render.available());
    await openAtlas(page);
    await expect(control).toBeVisible();
    await expect(control).toHaveAttribute('aria-checked', 'true');
    const restored = await page.evaluate((id) => {
      const registry = window.IntMapData;
      const answer = Array.from(document.querySelectorAll('#atlas-panel .atl-b.a')).at(-1);
      const source = answer.__atlDrewSurf['map.object'][0];
      const [feature] = window.IntMapGeoEngine.layers.sourceData(source).features;
      return { source, version: registry.versionOf(id), shape: feature.geometry.coordinates };
    }, original.id);
    expect(restored.version).toBe(original.version);
    expect(restored.shape).toEqual(original.shape);
    await control.click();
    await expect(control).toHaveAttribute('aria-checked', 'false');
    await control.click();
    await expect(control).toHaveAttribute('aria-checked', 'true');
    await expect.poll(() => page.evaluate(source =>
      window.IntMapGeoEngine.layers.sourceData(source).features[0].geometry.coordinates,
    restored.source)).toEqual(original.shape);
  });
});
