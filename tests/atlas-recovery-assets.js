import { readFile } from 'node:fs/promises';
import { test, expect } from '@playwright/test';
import { installHermeticRouting } from './helpers/network.js';
import { checkAttachmentSaveRetry } from './atlas-attachment-save-retry.js';

const fixture = 'https://atlas-recovery-assets.test';
const deployed=process.env.INTMAP_VERIFY_RECOVERY_URL;

async function openFixture(page) {
  await page.context().route(fixture+'/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    if (!path.startsWith('/js/')) return route.fulfill({contentType:'text/html',body:'<!doctype html>'});
    return route.fulfill({contentType:'text/javascript',body:await readFile(new URL('..'+path,import.meta.url))});
  });
  await page.goto(fixture);
}

export function registerRecoveryAssetTests() {
  test('archived Atlas tool text reopens from its original encrypted asset after reload', async ({page})=>{
    test.skip(!!deployed,'This test ages records in an isolated browser origin');
    await openFixture(page);
    await page.evaluate(async ()=>{
      const [{atlasWorkingMemoryArchive,atlasWorkingMemoryKey},{makeAtlasWorkingMemory}]=await Promise.all([
        import('/js/session-recovery.js'),import('/js/atlas-working-memory.js'),
      ]);
      const memory=makeAtlasWorkingMemory({store:sessionStorage,key:atlasWorkingMemoryKey,archive:atlasWorkingMemoryArchive,
        limits:{bodyChars:100,persistChars:100}});
      memory.noteResult(1,'same','survey.read',{},{
        source:{edition:'provisional field notes',items:[{description:'gravel below the flood gauge'}]},
        text:'x'.repeat(380),ok:true,
      });
      await memory.recallStored('t1.same','source.items[0].description');
      memory.save();
    });
    await page.waitForFunction(()=>sessionStorage.getItem('intmap_resume_atlasMemory')?.startsWith('db:'));
    const stored=await page.evaluate(async ()=>{
      const {atlasWorkingMemoryKey}=await import('/js/session-recovery.js');
      const memory=sessionStorage.getItem(atlasWorkingMemoryKey);
      const handle=JSON.parse(memory).results['t1.same'].archive;
      const db=await new Promise((resolve,reject)=>{
        const request=indexedDB.open('intmap-tab-recovery');
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
      });
      const encrypted=await new Promise((resolve,reject)=>{
        const request=db.transaction('records').objectStore('records').get(handle.id);
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
      });
      await new Promise((resolve,reject)=>{
        const transaction=db.transaction('lastUse','readwrite');
        const all=transaction.objectStore('lastUse');
        const read=all.openCursor();
        read.onsuccess=()=>{
          const cursor=read.result;
          if (cursor) {
            cursor.update({...cursor.value,time:Date.now()-91*86400000});
            cursor.continue();
          }
        };
        transaction.oncomplete=resolve;
        transaction.onerror=()=>reject(transaction.error);
      });
      db.close();
      return {inline:memory.includes('gravel below the flood gauge'),
        bytes:new TextDecoder().decode(encrypted.body).includes('gravel below the flood gauge')};
    });
    expect(stored).toEqual({inline:false,bytes:false});
    await page.reload();
    const result=await page.evaluate(async ()=>{
      const [{atlasWorkingMemoryArchive,atlasWorkingMemoryKey,canResumeRecovery},{makeAtlasWorkingMemory}]=await Promise.all([
        import('/js/session-recovery.js'),import('/js/atlas-working-memory.js'),
      ]);
      const memory=makeAtlasWorkingMemory({store:sessionStorage,key:atlasWorkingMemoryKey,archive:atlasWorkingMemoryArchive});
      const loaded=memory.load();
      const restored=await memory.recallStored('t1.same','source.items[0].description');
      return {resumed:canResumeRecovery(),loaded,text:restored.text,bodyChars:memory.stats().bodyChars};
    });
    expect(result).toEqual({resumed:true,loaded:true,
      text:'t1.same source.items[0].description = "gravel below the flood gauge"',bodyChars:0});
    const popupReady=page.waitForEvent('popup');
    await page.evaluate(()=>window.open('/independent','_blank'));
    const popup=await popupReady;
    await popup.evaluate(()=>import('/js/session-recovery.js'));
    expect(await popup.evaluate(()=>sessionStorage.getItem('intmap_resume_atlasMemory'))).toBeNull();
    expect(await popup.evaluate(()=>sessionStorage.getItem('intmap.atlas.working-memory.v1'))).toBeNull();
  });

  for (const storage of ['encrypted','inline']) test(`reload repairs a legacy ${storage} Atlas manifest before asset collection`, async ({page})=>{
    test.skip(!!deployed,'The legacy record is seeded in an isolated browser origin');
    await openFixture(page);
    const ids=await page.evaluate(async storage=>{
      const {writeCheckpoint,writeRecoveryAsset}=await import('/js/session-recovery.js');
      const asset=async (text,children)=>writeRecoveryAsset(new Blob([text]),{children});
      const part=storage==='encrypted' ? await asset('GIS fragment') : null;
      const refs={
        dataset:part ? await asset('GIS manifest',[part.id]) : null,
        map:await asset('map geometry'),
        attachment:await asset('attachment metadata'),
        original:await asset('original attachment'),
        file:await asset('generated file'),
        download:await asset('downloaded research material'),
        orphan:await asset('unreachable file'),
      };
      const legacy={turn:1,attachments:{rows:[{ref:refs.attachment,original:refs.original}]},
        checkpoint:{downloads:[{ref:refs.download}]},delivered:{
          datasets:part ? [{id:'transect',version:'2020',body:refs.dataset}] : [],
          overlays:{lines:{sources:{transect:refs.map}}},
          files:[{id:'report',ref:refs.file}],
        }};
      const value={turn:2,previousAnswers:[legacy]};
      let manifest;
      if (part) {
        await writeCheckpoint('atlas',value);
        manifest=JSON.parse(sessionStorage.getItem('intmap_resume_atlas').slice(3)).id;
      } else sessionStorage.setItem('intmap_resume_atlas',JSON.stringify(value));
      const age=Date.now()-91*86400000;
      await new Promise((resolve,reject)=>{
        const open=indexedDB.open('intmap-tab-recovery');
        open.onerror=()=>reject(open.error);
        open.onsuccess=()=>{
          const tx=open.result.transaction('lastUse','readwrite'), usage=tx.objectStore('lastUse');
          const entries=usage.openCursor();
          entries.onsuccess=()=>{
            const cursor=entries.result;
            if (!cursor) return;
            if (cursor.key===manifest) cursor.update({time:age,managed:true,children:[refs.dataset.id]});
            else cursor.update({...cursor.value,time:age});
            cursor.continue();
          };
          tx.oncomplete=()=>{open.result.close();resolve();};
          tx.onerror=()=>reject(tx.error);
        };
      });
      return {manifest,part,refs};
    },storage);
    await page.reload();
    await page.evaluate(async()=>{await import('/js/session-recovery.js');});
    const keys=()=>page.evaluate(()=>new Promise((resolve,reject)=>{
      const open=indexedDB.open('intmap-tab-recovery');
      open.onerror=()=>reject(open.error);
      open.onsuccess=()=>{
        const request=open.result.transaction('records').objectStore('records').getAllKeys();
        request.onsuccess=()=>{open.result.close();resolve(request.result);};
        request.onerror=()=>reject(request.error);
      };
    }));
    await expect.poll(async()=>(await keys()).includes(ids.refs.orphan.id)).toBe(false);
    const recovered=await page.evaluate(async({refs,part})=>{
      const {readStoredCheckpoint,readRecoveryAsset}=await import('/js/session-recovery.js');
      const checkpoint=await readStoredCheckpoint('atlas');
      const text=async ref=>(await readRecoveryAsset(ref))?.text();
      return {turn:checkpoint?.previousAnswers[0].turn,values:await Promise.all(
        [refs.dataset,part,refs.map,refs.attachment,refs.original,refs.file,refs.download].filter(Boolean).map(text))};
    },ids);
    expect(recovered).toEqual({turn:1,values:[...(storage==='encrypted'?['GIS manifest','GIS fragment']:[]),'map geometry','attachment metadata',
      'original attachment','generated file','downloaded research material']});
  });

  test('only failed geometry stays in the write inputs and retry reuses the already saved source', async ({page})=>{
    test.skip(!!deployed,'The forced IndexedDB failure is isolated from the deployed application');
    await openFixture(page);
    const initial=await page.evaluate(async()=>{
      const {captureReply,saveReplyData}=await import('/js/atlas-reply-recovery.js');
      const bubble=document.createElement('div');
      bubble.innerHTML='<div class="atl-r-body"></div><div class="atl-r-ops"></div>';
      const polygon=name=>({type:'FeatureCollection',features:[{type:'Feature',properties:{name},
        geometry:{type:'LineString',coordinates:Array.from({length:60000},(_,i)=>[i/600,Math.sin(i/500)])}}]});
      const already=polygon('kept'), retry=polygon('retry');
      bubble.__ovlSnap={lines:{sources:{already,retry},layers:{}}};
      const saved=captureReply(bubble);
      const inputRefs=[new WeakRef(already),new WeakRef(retry)];
      const put=IDBObjectStore.prototype.put;
      let attempts=0;
      IDBObjectStore.prototype.put=function(value,...key){
        if (this.name==='records' && ++attempts===2) throw new DOMException('fixture quota','QuotaExceededError');
        return put.call(this,value,...key);
      };
      try {
        const complete=await saveReplyData(saved,null,()=>true);
        window.geometryRetry={saved,inputRefs};
        return {complete,attempts,id:saved.overlays.lines.sources.already.id};
      } finally { IDBObjectStore.prototype.put=put; }
    });
    expect(initial).toMatchObject({complete:false,attempts:2});
    const cdp=await page.context().newCDPSession(page);
    await cdp.send('HeapProfiler.collectGarbage');
    expect(await page.evaluate(()=>window.geometryRetry.inputRefs.map(ref=>!!ref.deref()))).toEqual([false,true]);
    const retried=await page.evaluate(async()=>{
      const {saveReplyData,createReplyRecovery}=await import('/js/atlas-reply-recovery.js');
      const {saved}=window.geometryRetry;
      const complete=await saveReplyData(saved,null,()=>true);
      const geometry=await createReplyRecovery().restoreMaps(saved);
      return {complete,id:saved.overlays.lines.sources.already.id,restored:geometry.lines.sources.retry.features[0].properties.name};
    });
    expect(retried).toEqual({complete:true,id:initial.id,restored:'retry'});
    await cdp.send('HeapProfiler.collectGarbage');
    expect(await page.evaluate(()=>window.geometryRetry.inputRefs.map(ref=>!!ref.deref()))).toEqual([false,false]);
  });

  test('a saved GIS reply releases its large input while the reply and exact version remain usable', async ({page})=>{
    test.skip(!!deployed,'Memory is measured without unrelated application allocations');
    await openFixture(page);
    const written=await page.evaluate(async()=>{
      const {captureReply,saveReplyData,restoreDatasets}=await import('/js/atlas-reply-recovery.js');
      const {makeGisDatasets}=await import('/js/gis-datasets.js');
      const bubble=document.createElement('div');
      bubble.innerHTML='<div class="atl-r-body"></div><div class="atl-r-ops"></div>';
      const registry=makeGisDatasets();
      const feature={type:'Feature',properties:{name:'Continental transect'},geometry:{
        type:'LineString',coordinates:Array.from({length:300000},(_,i)=>[-70+i/6000,24+Math.sin(i/12000)])}};
      const record=registry.add({id:'continental-transect',createdAt:100,features:[feature]});
      const version=registry.versionOf(record.id), saved=captureReply(bubble,registry,[{id:record.id,version}]);
      const complete=await saveReplyData(saved,null,()=>true);
      registry.remove(record.id);
      window.savedGis={saved,input:new WeakRef(record)};
      const reopened=makeGisDatasets();
      await restoreDatasets(saved.datasets,reopened);
      return {complete,version:reopened.versionOf(record.id),vertices:reopened.get(record.id).features()[0].geometry.coordinates.length};
    });
    expect(written).toEqual({complete:true,version:'100',vertices:300000});
    const cdp=await page.context().newCDPSession(page);
    await cdp.send('HeapProfiler.collectGarbage');
    expect(await page.evaluate(()=>({retained:!!window.savedGis.input.deref(),body:!!window.savedGis.saved.datasets[0].body}))).toEqual({retained:false,body:true});
  });

  test('partial attachment, generated file and download writes retry using bytes that are still held', async ({page})=>{
    test.skip(!!deployed,'The forced IndexedDB failure is isolated from the deployed application');
    await openFixture(page);
    await checkAttachmentSaveRetry(page);
    const recovered=await page.evaluate(async()=>{
      const {atlasFileOnce}=await import('/js/atlas-file-make.js');
      const {makeWebEvidence}=await import('/js/atlas-web-evidence.js');
      const {readRecoveryAsset}=await import('/js/session-recovery.js');
      const {mountAttachmentRefs}=await import('/js/atlas-reply-recovery.js');
      const {ATTACH_LOG}=await import('/js/atlas-attach-log.js');
      const files=atlasFileOnce(), downloads=makeWebEvidence();
      const put=IDBObjectStore.prototype.put;
      let attempts=0;
      IDBObjectStore.prototype.put=function(value,...key){
        if (this.name==='records' && ++attempts<=2) throw new DOMException('fixture quota','QuotaExceededError');
        return put.call(this,value,...key);
      };
      const generated=await files.offer('analysis.txt','text/plain','Generated content');
      const id=downloads.fileId(), meta={name:'field-notes.txt',type:'text/plain',sha256:'fixture-sha'};
      downloads.rememberFile({fileId:id,requestedUrl:'https://example.com/notes.txt',meta,file:new File(['Downloaded content'],meta.name)});
      try {
        const pending=(await downloads.fileCheckpoint([id])).length===0;
        const live=(await downloads.readFile(id))?.file;
        const generatedRows=await files.checkpoint([generated.id]), downloadedRows=await downloads.fileCheckpoint([id]);
        const read=async ({ref})=>(await readRecoveryAsset(ref)).text();
        const saved=JSON.parse(sessionStorage.getItem('complete-attachments'));
        mountAttachmentRefs(saved,ATTACH_LOG);
        const {files:[original]}=await ATTACH_LOG.openOriginals([saved.rows[0].id]);
        return {pending,live:await live?.text(),generated:await read(generatedRows[0]),downloaded:await read(downloadedRows[0]),
          name:original.originalFile.name,exactOriginal:original.text===await original.originalFile.text(),attempts};
      } finally { IDBObjectStore.prototype.put=put; }
    });
    expect(recovered).toEqual({pending:true,live:'Downloaded content',generated:'Generated content',downloaded:'Downloaded content',
      name:'samples.svg',exactOriginal:true,attempts:4});
  });

  test('existing answer cards load their exact map and attachment assets on demand after reload', async ({page,baseURL})=>{
    test.skip(!baseURL && !deployed,'The application server is required');
    if (!deployed) await installHermeticRouting(page.context());
    const home=deployed || baseURL;
    const fixtureModule=new URL('recovery-fixture.js',home).href;
    await page.route(fixtureModule,route=>readFile(new URL('../js/session-recovery.js',import.meta.url)).then(body=>
      route.fulfill({contentType:'text/javascript',body})));
    await page.context().addInitScript(()=>{
      const get=IDBObjectStore.prototype.get;
      window.recoveryReads=[];
      IDBObjectStore.prototype.get=function(key){
        if (this.name==='records') window.recoveryReads.push(key);
        return get.call(this,key);
      };
    });
    await page.goto(home,{waitUntil:'domcontentloaded'});
    const seeded=await page.evaluate(async moduleUrl=>{
      const {writeCheckpoint,writeRecoveryAsset}=await import(moduleUrl);
      const asset=async content=>writeRecoveryAsset(new Blob([JSON.stringify(content)]));
      const source='saved-transect', layer='saved-transect-line';
      const previousAnswers=[], maps=[], attachments=[];
      for(let i=0;i<12;i++){
        const label='Transect '+i, name='samples-'+i+'.csv';
        const body={type:'FeatureCollection',features:[{type:'Feature',properties:{label},geometry:{
          type:'LineString',coordinates:Array.from({length:50000},(_,j)=>[-64+j/9000,41+i/10+Math.sin(j/800)/10]),
        }}]};
        const ref=await asset(body);
        maps.push(ref.id);
        const csv='station,latitude,longitude,value\nAlpha,41.25,-64.27,42\nBeta,41.35,-64.17,71';
        const attachment=await asset({name,kind:'text',text:csv});
        const original=await writeRecoveryAsset(new Blob([csv],{type:'text/csv'}));
        attachments.push(attachment.id,original.id);
        previousAnswers.push({q:label,markdown:label,turn:i+1,
          attachments:{rows:[{id:i+1,turn:i+1,version:i+1,ref:attachment,original,
            file:{name,type:'text/csv',lastModified:123},label:{name,kind:'text',textLength:csv.length}}],attachmentSeq:i+1},
          delivered:{maps:[{kinds:['lines'],names:[label],on:false}],overlays:{lines:{sources:{[source]:ref},layers:{
            [layer]:{definition:{id:layer,source,type:'line',paint:{'line-color':'#246fa8','line-width':3}}},
          }}}}});
      }
      const ok=await writeCheckpoint('atlas',{q:'Latest reply',markdown:'Latest reply',turn:13,previousAnswers});
      if (!ok) throw Error('could not seed saved answers');
      return {maps,attachments};
    },fixtureModule);
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>typeof window.IntMapAtlas?.ensure==='function');
    await page.evaluate(async()=>{ (await window.IntMapAtlas.ensure()).open(); });
    const map=page.getByRole('switch',{name:'Transect 7',exact:true});
    await expect(map).toHaveAttribute('aria-checked','false');
    const readCounts=()=>page.evaluate(({maps,attachments})=>{
      const seen=window.recoveryReads;
      return {maps:seen.filter(key=>maps.includes(key)),attachments:seen.filter(key=>attachments.includes(key))};
    },seeded);
    expect(await readCounts()).toEqual({maps:[],attachments:[]});
    await expect(map).toBeEnabled();
    await map.click();
    await expect(map).toHaveAttribute('aria-checked','true');
    expect(await readCounts()).toEqual({maps:[seeded.maps[7]],attachments:[]});
    const painted=await page.evaluate(()=>{
      const engine=window.IntMapGeoEngine;
      const id=Object.keys(engine.scene.getStyle().sources).find(key=>key.endsWith('-s-saved-transect'));
      const data=id && engine.layers.sourceData(id);
      const layer=engine.scene.getStyle().layers.find(layer=>layer.source===id);
      return {label:data?.features[0].properties.label,vertices:data?.features[0].geometry.coordinates.length,color:layer?.paint['line-color']};
    });
    expect(painted).toEqual({label:'Transect 7',vertices:50000,color:'#246fa8'});
    await map.click();
    await expect(map).toHaveAttribute('aria-checked','false');
    const count=await page.evaluate(()=>Object.keys(window.IntMapGeoEngine.scene.getStyle().sources).filter(id=>id.endsWith('-s-saved-transect')).length);
    expect(count).toBe(0);
    await map.click();
    await expect(map).toHaveAttribute('aria-checked','true');
    expect((await readCounts()).maps).toEqual([seeded.maps[7],seeded.maps[7]]);
    const attached=await page.evaluate(()=>window.IntMapConsole.dispatch({type:'dataStudio',action:'open',attachment:'samples-9.csv'}));
    expect(attached.ok,JSON.stringify(attached.meta?.dataStudio?.problem || attached.meta?.code || {})).toBe(true);
    expect((await readCounts()).attachments).toEqual([seeded.attachments[18]]);
    const phases=await page.evaluate(()=>performance.getEntriesByType('measure')
      .filter(entry=>entry.name.startsWith('intmap:recovery:')).map(({name,duration})=>({name,duration})));
    expect(phases.map(row=>row.name)).toEqual(expect.arrayContaining(['intmap:recovery:checkpoint-decrypt','intmap:recovery:checkpoint-json',
      'intmap:recovery:map-json','intmap:recovery:map-generate','intmap:recovery:attachment-read','intmap:recovery:attachment-json']));
    console.log(JSON.stringify(phases));
  });

  test('the registered Undo restores changes to colour, palette and display name independently', async ({page,baseURL})=>{
    test.skip(!baseURL && !deployed,'The application server is required');
    if (!deployed) await installHermeticRouting(page.context());
    await page.goto(deployed || baseURL);
    await page.waitForFunction(()=>typeof window.IntMapAtlas?.ensure==='function');
    const observed=await page.evaluate(async()=>{
      (await window.IntMapAtlas.ensure()).open();
      await window.IntMapGeoEngine.whenCanDraw();
      const {IntMapAtlasState:state,IntMapGeoEngine:engine}=window;
      const capture=()=>state.captureSections(['atlas']).atlas;
      const before={...capture(),pois:[{lng:-64,lat:41,name:'Survey marker'}],poiColor:'#246fa8',name:'Survey label'};
      await state.restoreSections({atlas:before});
      const baseline=capture();
      const changes=[
        {writes:['map.poi'],apply:()=>window._imHlPoi.setColor('#e54f37'),read:()=>engine.layers.sourceData('nlq-poi-src').features[0].properties.color},
        {writes:['map.choropleth'],apply:()=>state.restoreSections({atlas:{...capture(),ramp:baseline.ramp.map(()=> '#ff00aa')}}),read:()=>capture().ramp},
        {writes:['map.highlight'],apply:()=>state.restoreSections({atlas:{...capture(),name:'Renamed survey'}}),read:()=>capture().name},
      ];
      const results=[];
      for (const [index,{writes,apply,read}] of changes.entries()){
        const turn=100+index*2;
        state.beginTurn(turn,'appearance change',{observeWrites:true});
        const finish=state.observeWrites(turn,writes);
        await apply();
        finish();
        const changed=read(), entries=state.turn(turn).writeIntervals.length;
        const undone=await state.undo(turn+1,{turn});
        results.push({changed,entries,restored:undone.restored.includes('atlas'),value:read()});
      }
      return {results,baseline:baseline.ramp};
    });
    expect(observed.results).toEqual([
      {changed:'#e54f37',entries:1,restored:true,value:'#246fa8'},
      {changed:observed.baseline.map(()=> '#ff00aa'),entries:1,restored:true,value:observed.baseline},
      {changed:'Renamed survey',entries:1,restored:true,value:'Survey label'},
    ]);
  });
}
