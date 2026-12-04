import test from 'node:test';
import assert from 'node:assert/strict';
import { makeAtlasWorkingMemory } from '../js/atlas-working-memory.js';
import { makeDelegationStore } from '../js/atlas-delegate.js';
import { makeAtlasTurnContinuity } from '../js/atlas-turn-continuity.js';
import { requestCutNote } from '../js/atlas-msg-tools.js';
import { runJob, INLINE_OUTPUT_BYTES } from '../supabase/functions/_shared/atlas-job-runner.js';
import { makeJobsClient } from '../js/atlas-jobs-client.js';
import { fakeDb } from './helpers/atlas-job-runner-db.mjs';

test('a late adopted result and the latest useful input beat failed attempts at a tight storage budget', () => {
  let saved;
  const store = { getItem: () => saved, setItem: (_key, value) => { saved = value; } };
  const wm = makeAtlasWorkingMemory({ store });
  for (let i = 0; i < 13; i++) wm.noteResult(8, 'step-' + i, 'test', {}, {
    ok: i >= 11, deliveryId: 'result-' + i, payload: String(i).padEnd(95000, 'x'),
  });
  wm.adopt(8, ['result-11']);
  assert.ok(wm.save());
  const loaded = makeAtlasWorkingMemory({ store });
  assert.ok(loaded.load());
  assert.ok(loaded.recall('t8.step-11').ok);
  assert.ok(loaded.recall('t8.step-12').ok);
  assert.ok(loaded.recall('t8.step-10').ok);
  assert.equal(loaded.recall('t8.step-0').error, 'body_evicted');
});

test('a full storage area can still commit recent work when the older indexes outgrow it', () => {
  let saved;
  const store = {
    getItem: () => saved,
    setItem(_key, json) {
      if (json.length > 45000) throw Object.assign(new Error('test quota'), { name:'QuotaExceededError' });
      saved=json;
    },
  };
  const wm=makeAtlasWorkingMemory({store,limits:{persistChars:8000}});
  for (let i=0;i<75;i++) wm.noteResult(11,'run-'+i,'test',{}, { ok:i===74, figures:Array.from({length:30}, (_,j)=>i*j) });
  assert.ok(wm.save());
  const loaded=makeAtlasWorkingMemory({store});
  assert.ok(loaded.load());
  assert.ok(loaded.recall('t11.run-74').ok);
  assert.ok(wm.recall('t11.run-0').ok);
});

test('reading one delegation uses its primary key', async () => {
  const calls = [];
  const backend = {
    get: async id => { calls.push(id); return {id,at:5,snapshot:{results:['ready']}}; },
    all: async () => { throw Error('must never scan result bodies'); },
  };
  const store=makeDelegationStore(backend,{now:()=>5});
  assert.deepEqual(await store.get('selected'),{results:['ready'],savedAt:5,responseExpired:false});
  assert.deepEqual(calls,['selected']);
});

test('an interrupted attempt carries its receipts and resumes after a checkpoint round trip', () => {
  const source={requestId:'atlas-attempt-b',costTurnIds:['atlas-attempt-a','atlas-attempt-b'],jobIds:['durable-survey']};
  const checkpoint=makeAtlasTurnContinuity().checkpoint({cut:true,stopped:'interrupted',unmet:[{need:'Position the survey'}]},
    {},2,'Use the survey results',null,'atlas-attempt-a',source);
  const restored=JSON.parse(JSON.stringify(checkpoint));
  assert.deepEqual(restored.costTurnIds,source.costTurnIds);
  assert.deepEqual(restored.jobIds,source.jobIds);
  assert.equal(restored.unmet[0].need,'Position the survey');
  const html=String(requestCutNote(restored.stopped,{cost_micros:12000,cost_known:false},restored,en=>en,String));
  assert.match(html,/The tab closed while Atlas was working.*at least \$0\.012.*atl-cut-go/);
});

test('one 135,000-vertex job feature is stored in bounded parts and three dependencies share its version', async t => {
  const coordinates=Array.from({length:135000},(_,i)=>[11+Math.sin(i/53000),44+i/80000]);
  const feature={type:'Feature',id:'watershed-main-stem',properties:{id:'segment-27',name:'Surveyed stem'},
    geometry:{type:'LineString',coordinates}};
  const input={type:'FeatureCollection',features:[feature]};
  const plan=['head','north','east','south'].map(id=>({id,deps:id==='head'?[]:['head'],
    contract:{kind:'capability',capability:'data.gis',args:{id}}}));
  const db=fakeDb(plan), job=db.st.job, from=db.from;
  let artifactReads=0;
  db.from=table=>{ if(table==='atlas_job_artifacts') artifactReads++; return from(table); };
  let consumers=0;
  const outcome=await runJob({db,job,holder:job.lease_holder,now:()=>0,leaseSeconds:120,budgetMs:5000,
    capabilities:{has:()=>true,async run(_cap,{id},{outputs}){
      if (id==='head') return {ok:true,data:{result:input},sources:[]};
      const received=outputs.get('head');
      assert.deepEqual(received.features,[feature]);
      assert.ok(received.intmap.version);
      consumers++;
      return {ok:true,data:{count:received.features.length},sources:[]};
    }}});
  assert.equal(outcome.outcome,'finished');
  assert.equal(consumers,3);
  assert.equal(artifactReads,1);
  const sizes=db.st.artifacts.map(part=>Buffer.byteLength(JSON.stringify(part.body)));
  assert.ok(sizes.length>1);
  assert.ok(Math.max(...sizes)<=INLINE_OUTPUT_BYTES, String(Math.max(...sizes)));
  const recovered=await makeJobsClient({sb:db}).output(job.id,'head');
  assert.ok(recovered.ok,recovered.code);
  assert.deepEqual(recovered.value,input);
  t.diagnostic('largest part: '+Math.max(...sizes));
});
