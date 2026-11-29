import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRunLedger, registerRunLedger, bindAtlasResourceSignal } from '../js/atlas-run-ledger.js';
import { fetchViaProxy } from '../js/proxy-fetch.js';

test('a child and resumed search share an observed HTTP refusal until the read budget elapses', async t => {
  let now = 0, requests = 0;
  t.mock.method(globalThis, 'fetch', async () => {
    requests++;
    return new Response('', { status: 429 });
  });
  function start(key, resume) {
    const ledger = makeRunLedger({ now: () => now, resume });
    t.after(registerRunLedger(key, ledger));
    return ledger;
  }
  async function read(key, query) {
    const signal = new AbortController().signal, note = {};
    bindAtlasResourceSignal(key, signal);
    await fetchViaProxy('https://api.gdeltproject.org/api/v2/doc/doc?query=' + query,
      { direct: true, as: 'json', budgetMs: 5000, signal, note });
    return note;
  }
  const parent = start('parent');
  assert.equal((await read('parent', 'river')).failure.status, 429);
  const afterParent = requests;
  assert.equal((await read('parent', 'river')).reused, true);
  const resume = { requestKey: 'parent' };
  parent.checkpointResources(resume);
  start('resume', resume);
  assert.equal((await read('resume', 'river')).reused, true);
  assert.equal(requests, afterParent);
  assert.equal((await read('resume', 'coast')).failure.status, 429);
  assert.ok(requests > afterParent);
  now += 5000;
  assert.ok((await read('resume', 'river')).attempts > 0);
});
import researchEntries from '../js/atlas-cap-research.js';
import { installAtlasKernel } from '../js/atlas-executor.js';
import { makeAtlasCapabilities } from '../js/atlas-capabilities.js';
import { makeAtlasSchemas } from '../js/atlas-schemas.js';
import { makeAtlasSources } from '../js/atlas-sources.js';
import { makeFetchJSON } from '../js/atlas-deadlines.js';
import { makeResearchSearch } from '../js/atlas-research-search.js';

test('a late worker and a manual continuation use the originating request for documents and supplier failures', async t => {
  const originalWindow = globalThis.window;
  globalThis.window = {SUPABASE_URL:'https://research-test.invalid'};
  t.after(() => { if (originalWindow === undefined) delete globalThis.window; else globalThis.window = originalWindow; });
  const ctx = { _fetchJSON:makeFetchJSON(() => AbortSignal.abort()), turnSignal:() => AbortSignal.abort(),
    EVIDENCE_BUDGET_MS:300, WEB_BUDGET_MS:300 };
  const sources = makeAtlasSources({lang:'en'},ctx);
  const K = { ...sources, _curTurnKey:'unrelated-turn', esc:String, warn:String, L:s=>s,
    R:(ok,html,extra)=>({ok,html,...extra}) };
  const search = researchEntries.find(c=>c.row[0] === 'research.search');
  const capabilities = makeAtlasCapabilities({});
  let payload;
  capabilities.bindRuntime({schemas:makeAtlasSchemas(), dispatch:async(a,dctx)=>{
    payload = await search.run(a,dctx,K);
    return payload;
  }});
  const kernel = installAtlasKernel({}, {}, {capabilities});
  const origin = makeRunLedger({});
  t.after(registerRunLedger('origin-turn',origin,'origin-request'));
  const check = {requestKey:'origin-request'};
  t.after(registerRunLedger('unrelated-turn',makeRunLedger({}),'other-request'));
  const attempts = [];
  let available = true;
  t.mock.method(globalThis,'fetch',async url=>{
    attempts.push(String(url));
    return available ? Response.json({articles:[{url:'https://example.org/record',title:'Station log',domain:'example.org'}]})
      : new Response('',{status:429});
  });
  async function read(q,resourceTurnKey,engine='gdelt'){
    payload = undefined;
    await kernel.exec.execute('research.search',{queries:[{q,engine}]},{source:'atlas-worker',turnKey:'worker-key',resourceTurnKey});
    assert.ok(payload,'the real executor dispatched the search');
    return payload.meta.research;
  }
  assert.equal((await read('coastal log','origin-turn')).documents[0].title,'Station log');
  available = false;
  assert.equal((await read('interior log','origin-turn')).queries[0].state,'unavailable');
  const beforeFeed = attempts.length;
  await read('reports','origin-turn','gnews');
  assert.ok(attempts.length > beforeFeed, 'Google News uses the operation signal even when the foreground signal is already aborted');
  const afterParent = attempts.length;
  origin.checkpointResources(check);
  const resumed = makeRunLedger({resume:check});
  t.after(registerRunLedger('resume-turn',resumed,check.requestKey));
  const replay = await read('coastal log','resume-turn');
  assert.equal(replay.queries[0].documents[0].title,'Station log');
  await read('interior log','resume-turn');
  await read('reports','resume-turn','gnews');
  assert.equal(attempts.length,afterParent,'both supplier ladders replay their observed refusals');
  const other = await read('coastal log','unrelated-turn');
  assert.equal(other.queries[0].state,'unavailable');
  assert.ok(attempts.length>afterParent,'the other request starts a new supplier read');
});

test('one cancelled waiter leaves a shared lookup running for the other caller', async () => {
  const started = Promise.withResolvers(), finish = Promise.withResolvers();
  let reads=0;
  const search = makeResearchSearch({async gdelt(query,sink,_span,_budget,note,context){
    reads++;
    started.resolve(context);
    await finish.promise;
    context.signal.throwIfAborted();
    note.reason='ok';
    sink.push({url:'https://example.org/reading',title:'reading'});
  }});
  const query = {queries:[{q:'sediment core',engine:'gdelt'}]};
  const parent = new AbortController(), child = new AbortController();
  const first = search.run(query,'shared-request',parent.signal);
  const context = await started.promise;
  for (let i=0; i<12; i++) search.ledgerOf('foreground-' + i);
  const second = search.run(query,'shared-request',child.signal);
  parent.abort();
  await assert.rejects(first,{name:'AbortError'});
  assert.equal(context.signal.aborted,false);
  assert.equal(context.requestKey,'shared-request');
  finish.resolve();
  assert.equal((await second).documents[0].title,'reading');
  assert.equal(reads,1);
  assert.equal(search.ledgerOf('shared-request').rounds.length,1);
});
test('abandoning the final waiter aborts the supplier and a new waiter can start a fresh read', async () => {
  const started = Promise.withResolvers();
  let reads = 0;
  const search = makeResearchSearch({async gdelt(_query,_sink,_span,_budget,note,context) {
    reads++;
    if (reads === 1) {
      started.resolve(context.signal);
      await new Promise(resolve => context.signal.addEventListener('abort', resolve, {once:true}));
    } else note.reason = 'ok';
  }});
  const query = {queries:[{q:'snow gauge',engine:'gdelt'}]};
  const owner = new AbortController();
  const abandoned = search.run(query,'request',owner.signal);
  const upstream = await started.promise;
  owner.abort();
  const replacement = search.run(query,'request',new AbortController().signal);
  await assert.rejects(abandoned,{name:'AbortError'});
  assert.equal(upstream.aborted,true);
  assert.equal((await replacement).queries[0].state,'empty');
  assert.equal(reads,2);
  assert.equal(search.ledgerOf('request').rounds.length,1);
});
