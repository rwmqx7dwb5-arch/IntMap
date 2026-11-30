import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import { checkAttachmentSaveRetry } from './atlas-attachment-save-retry.js';

const fixture = 'https://atlas-recovery-memory.test';
async function openFixture(context) {
  await context.route(fixture+'/**', async route => {
    const path=new URL(route.request().url()).pathname;
    if (!path.startsWith('/js/')) return route.fulfill({contentType:'text/html',body:'<!doctype html>'});
    return route.fulfill({contentType:'text/javascript',body:await readFile(new URL('..'+path,import.meta.url))});
  });
}

const remaining=(tab,refs)=>tab.evaluate(refs=>new Promise((resolve,reject)=>{
  const open=indexedDB.open('intmap-tab-recovery');
  open.onerror=()=>reject(open.error);
  open.onsuccess=()=>{
    const db=open.result, tx=db.transaction('records'), store=tx.objectStore('records');
    const requests=refs.map(ref=>store.getKey(ref.id));
    tx.oncomplete=()=>{ db.close(); resolve(requests.filter(row=>row.result!==undefined).length); };
    tx.onerror=()=>reject(tx.error);
  };
}),refs);

async function checkDelegationVersions(page) {
  const observed=await page.evaluate(async()=>{
    const {makeDelegation,makeDelegationStore}=await import('/js/atlas-delegate.js');
    const {idbBackend}=await import('/js/atlas-notebook-store.js');
    const backend=idbBackend(indexedDB,'delegation-recovery-fixture',{expires:true});
    let now=100;
    const store=makeDelegationStore(backend,{now:()=>now,ttlMs:100});
    const put=IDBObjectStore.prototype.put, writes=[];
    let refuseBody=false;
    IDBObjectStore.prototype.put=function(value,...key) {
      if (this.name==='entries') {
        if (refuseBody && value.owner) throw new DOMException('quota','QuotaExceededError');
        writes.push({owner:value.owner,bytes:new Blob([JSON.stringify(value)]).size});
      }
      return put.call(this,value,...key);
    };
    const legacy={v:1,results:[{id:'legacy',key:'legacy',result:{state:'done'},payload:{observations:['original']}}]};
    await backend.put({id:'legacy',at:now,snapshot:legacy});
    const old=(await store.get('legacy')).results[0].payload.observations;
    writes.length=0;
    const tasks=Array.from({length:8},(_,i)=>({id:'survey-'+i,goal:'Survey plot '+i}));
    const executor={run:async ({id})=>({state:'done',data:{result:'shared',body:id.padEnd(65536,'a')}})};
    const delegation=makeDelegation({executor});
    for (const task of tasks) {
      await delegation.start(task).promise;
      if (!await store.save('survey',delegation.checkpoint())) throw Error('save refused');
      now+=16;
    }
    const first=writes.filter(row=>row.owner);
    const bytes=writes.reduce((sum,row)=>sum+row.bytes,0);
    const persisted=await store.get('survey');
    const recovered=makeDelegation({resume:persisted,executor:{run:()=>{throw Error('unexpected rerun');}}});
    const result=await recovered.run(tasks);
    const newVersion=makeDelegation({executor:{run:async()=>({state:'done',data:{result:'shared',body:'changed'.padEnd(65536,'b')}})}});
    await newVersion.start(tasks[0]).promise;
    refuseBody=true;
    const writeFailed=!await store.save('survey',newVersion.checkpoint());
    const priorIntact=(await store.get('survey')).results.length===tasks.length;
    refuseBody=false;
    await store.save('survey',newVersion.checkpoint());
    const next=await store.get('survey');
    const refs=persisted.results.map(row=>row.bodyVersion);
    const altered=refs[0]!==next.results[0].bodyVersion && next.results[0].payload.body.startsWith('changed');
    return {old,bodies:first.length,bytes,distinct:new Set(refs).size,altered,writeFailed,priorIntact,
      resumed:result.every(row=>row.resumed),data:recovered.workspace.read(tasks[0].id).data.body.slice(0,8)};
  });
  expect(observed).toMatchObject({old:['original'],bodies:8,distinct:8,altered:true,
    writeFailed:true,priorIntact:true,resumed:true,data:'survey-0'});
  expect(observed.bytes).toBeLessThan(700000);
}

async function checkAnswerRetention(page,context) {
  const stored=await page.evaluate(async()=>{
    const {writeCheckpoint,writeRecoveryAsset}=await import('/js/session-recovery.js');
    const part=await writeRecoveryAsset(new Blob(['coordinates']));
    const band=await writeRecoveryAsset(new Blob(['samples']));
    const manifest=await writeRecoveryAsset(new Blob([JSON.stringify([part,band])]),{children:[part.id,band.id]});
    const orphan=await writeRecoveryAsset(new Blob(['unreferenced']));
    const old={turn:1,delivered:{datasets:[{id:'combined',version:'1',body:manifest}]}};
    const saved=await writeCheckpoint('atlas',{turn:2,previousAnswers:[old]});
    if (!saved) throw Error('answer write refused');
    const root=JSON.parse(sessionStorage.getItem('intmap_resume_atlas').slice(3));
    const open=indexedDB.open('intmap-tab-recovery');
    await new Promise((resolve,reject)=>{
      open.onerror=()=>reject(open.error);
      open.onsuccess=()=>{
        const db=open.result, tx=db.transaction('lastUse','readwrite'), usage=tx.objectStore('lastUse');
        for (const [id,days] of [[root.id,91],[part.id,91],[band.id,89],[manifest.id,91],[orphan.id,91]]) {
          const row=usage.get(id);
          row.onsuccess=()=>usage.put({...row.result,time:Date.now()-days*86400000},id);
        }
        tx.oncomplete=()=>{ db.close(); resolve(); };
        tx.onerror=()=>reject(tx.error);
      };
    });
    return {part,band,manifest,orphan};
  });
  const collector=await context.newPage();
  await collector.goto(fixture);
  await collector.evaluate(async()=>{ await import('/js/session-recovery.js'); });
  await expect.poll(()=>remaining(collector,[stored.orphan])).toBe(0);
  await page.reload();
  const recovered=await page.evaluate(async stored=>{
    const {readStoredCheckpoint,readRecoveryAsset}=await import('/js/session-recovery.js');
    const answer=await readStoredCheckpoint('atlas');
    const read=async ref=>(await readRecoveryAsset(ref))?.text();
    return {turn:answer.turn,previous:answer.previousAnswers[0].turn,manifest:!!await read(stored.manifest),
      part:await read(stored.part),band:await read(stored.band)};
  },stored);
  expect(recovered).toEqual({turn:2,previous:1,manifest:true,part:'coordinates',band:'samples'});
  await page.evaluate(async ({part,band,manifest})=>{
    const {writeCheckpoint}=await import('/js/session-recovery.js');
    await writeCheckpoint('atlas',{turn:2});
    const open=indexedDB.open('intmap-tab-recovery');
    await new Promise((resolve,reject)=>{
      open.onerror=()=>reject(open.error);
      open.onsuccess=()=>{
        const db=open.result, tx=db.transaction('lastUse','readwrite'), usage=tx.objectStore('lastUse');
        for (const {id} of [part,band,manifest]) {
          const row=usage.get(id);
          row.onsuccess=()=>usage.put({...row.result,time:Date.now()-91*86400000},id);
        }
        tx.oncomplete=()=>{ db.close(); resolve(); };
        tx.onerror=()=>reject(tx.error);
      };
    });
  },stored);
  await collector.reload();
  // A read renews age, so inspect the storage keys without opening the records.
  await collector.evaluate(async()=>{ await import('/js/session-recovery.js'); });
  await expect.poll(()=>remaining(collector,[stored.part,stored.band,stored.manifest])).toBe(0);
  await collector.close();
}

export async function checkAtlasRecoveryMemory(page) {
  const context=page.context();
  await openFixture(context);
  await page.goto(fixture);
  await checkDelegationVersions(page);
  await checkAttachmentSaveRetry(page);
  await checkAnswerRetention(page,context);
}
