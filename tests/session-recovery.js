import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';

// Exercise the cited-answer spec's existing turn, including the source as opened by the reader.
export async function recoverCitedTurn(page) {
  const body=page.locator('.atl-b.a').last();
  const prose=await body.locator('.atl-r-head .atl-md').last().innerText();
  const source='https://apnews.com/article/a1';
  const coords=Array.from({length:175000},(_,i)=>[-1.08+Math.sin(i/53000)*.03,51.2+i/2000000]);
  const drawn=()=>page.evaluate(()=>window.IntMapGeoEngine.layers.sourceData('nlq-line-src')?.features?.[0]?.geometry?.coordinates);
  const transect=[[179,1],[179.5,1.2],[-179.6,1.5]];
  expect(await drawn()).toEqual(transect);
  let calls=0;
  await page.route('**/route/v1/**',route=>{
    calls++;
    return route.fulfill({json:{code:'Ok',routes:[{distance:8000,duration:600,
      geometry:{type:'LineString',coordinates:coords},legs:[{duration:600,steps:[]}]}]}});
  });
  await page.evaluate(async ([first,last])=>{
    const r=await window.IntMapRouting.route({lng:first[0],lat:first[1]}, {lng:last[0],lat:last[1]}, {mode:'driving'});
    if (!r.ok) throw Error(JSON.stringify(r));
    const geometry=sessionStorage.getItem('intmap_resume_route');
    if (!geometry?.startsWith('db:')) throw Error('route geometry did not spill');
    const stringify=JSON.stringify;
    let geometryWrites=0;
    JSON.stringify=(value,...args)=>{
      if (Array.isArray(value?.set?.alts)) geometryWrites++;
      return stringify(value,...args);
    };
    for (const shown of [false,true,false,true,false,true,false]) window.IntMapGeoEngine.render.showSurface('imroute-src',shown);
    JSON.stringify=stringify;
    if (geometryWrites || sessionStorage.getItem('intmap_resume_route')!==geometry) throw Error('geometry was rewritten');
    for (const type of ['beforeunload','pagehide','unload','visibilitychange'])
      window.addEventListener(type,event=>event.stopImmediatePropagation(),true);
    // Restore had not yet cleared its crash-loop marker for the old address.
    sessionStorage.setItem('intmap_restore_try',location.hash);
    window.IntMapTime.setYear(1873);
    window.__imap.jumpTo({center:[-1.05,51.23],zoom:8});
  },[coords[0],coords.at(-1)]);
  await page.reload({waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.IntMapTime?.year()===1873);
  await expect.poll(()=>page.evaluate(()=>window.__imap?.getCenter().lat)).toBeCloseTo(51.23,2);
  await expect.poll(()=>page.evaluate(()=>window.IntMapRouting?.summary().coords?.length)).toBe(coords.length);
  await expect.poll(()=>page.evaluate(()=>window.IntMapRouting.painted())).toBe(true);
  expect(await page.evaluate(()=>window.IntMapRouting.visible())).toBe(false);
  await page.evaluate(()=>window.IntMapGeoEngine.render.showSurface('imroute-src',true));
  expect(await page.evaluate(()=>window.IntMapRouting.visible())).toBe(true);
  expect(calls).toBe(1);
  await expect.poll(drawn).toEqual(transect);
  await page.evaluate(async ()=>{ await window.IntMapLazy.need('atlasConsole'); window.IntMapConsole.open(); });
  const normalized = text=>text.replace(/\s+/g,'').trim();
  const text=normalized(await body.innerText());
  expect(text).toContain(normalized(prose));
  await expect(body.locator('a[href="'+source+'"]').first()).toBeVisible();
  await expect(body.locator('.atl-srcs')).toContainText(/Smithsonian|Global Volcanism|GVP/);
  await expect(body.locator('sup.atl-srcn a').first()).toBeVisible();
}

export async function recoverOversizeRoute(page, context) {
  const modules=new Map();
  for (const file of ['session-recovery','atlas-reply-recovery','gis-datasets','gis-raster','render-witness'])
    modules.set('/'+file+'.js',await readFile(new URL('../js/'+file+'.js',import.meta.url),'utf8'));
  const server = createServer((req,res) => {
    const script=modules.get(req.url==='/checkpoint.js'?'/session-recovery.js':req.url);
    res.setHeader('Content-Type',script ? 'text/javascript' : 'text/html');
    res.end(script || '<title>Route</title>');
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try {
    const url = 'http://127.0.0.1:' + server.address().port + '/';
    await page.goto(url);
    const result=await page.evaluate(async()=>{
      const {makeRenderWitness}=await import('/render-witness.js');
      const makeCanvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
      const canvas=makeCanvas(3840,2160), painter=canvas.getContext('2d');
      document.body.append(canvas);
      const features=[
        {properties:{id:'marker-coral'},geometry:{type:'Point',coordinates:[300,180]}},
        {properties:{id:'marker-white'},geometry:{type:'Point',coordinates:[756,478]}},
      ];
      const paint=new Map();
      function redraw(){
        painter.fillStyle='white'; painter.fillRect(0,0,canvas.width,canvas.height);
        if (paint.get('circle-opacity')===0) return;
        painter.fillStyle='coral'; painter.fillRect(295,175,10,10);
        painter.fillStyle='white'; painter.fillRect(751,473,10,10);
      }
      const adapter={
        getCanvas:()=>canvas, getStyle:()=>({layers:[{type:'circle',id:'marks',source:'survey'}]}),
        getZoom:()=>6, isVisible:()=>true, getPaint:(_id,key)=>paint.get(key),
        setPaint:(_id,key,value)=>paint.set(key,value), redraw,
        project:([x,y])=>({x,y}), queryRenderedFeatures:()=>features, sourceData:()=>({features}),
      };
      redraw();
      const out=await makeRenderWitness({makeCanvas}).look(adapter,{observable:true,surfaces:{survey:{state:'drawn'}}},
        {objectIds:{survey:features.map(f=>f.properties.id)}},null,callback=>callback(true));
      return out.surfaces.survey;
    });
    expect(result.objects.seen).toEqual(['marker-coral']);
    expect(result.objects.unconfirmed).toEqual(['marker-white']);
    expect(result.pixels).toEqual({changed:100,looked:512,peakReadBytes:2048});
    expect(result.verdict).toBe('unconfirmed');
    // Test-only v1 fixture. Exercise the upgrade with the same two stores and pointer
    // the previous release candidate left before it ever had a keys object store.
    await page.evaluate(async()=>{
      const fixture=new Uint8Array(32), iv=new Uint8Array(12);
      const key=await crypto.subtle.importKey('raw',fixture,'AES-GCM',false,['encrypt']);
      const body=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,new TextEncoder().encode('{"year":1867}'));
      await new Promise((resolve,reject)=>{
        const req=indexedDB.open('intmap-tab-recovery',1);
        req.onupgradeneeded=()=>{
          req.result.createObjectStore('records').put({iv,body},'fixture');
          const usage=req.result.createObjectStore('lastUse');
          usage.createIndex('time','time'); usage.put({time:Date.now()},'fixture');
        };
        req.onsuccess=()=>{req.result.close(); resolve();}; req.onerror=()=>reject(req.error);
      });
      sessionStorage.setItem('intmap_resume_map','db:'+JSON.stringify({id:'fixture',secret:Array(32).fill(0)}));
    });
    await page.reload();
    expect(await page.evaluate(async()=>(await import('/checkpoint.js')).readStoredCheckpoint('map'))).toEqual({year:1867});
    expect(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('intmap_resume_map')))).toEqual({year:1867});
    const table=await page.evaluate(async()=>{
      const {makeGisDatasets}=await import('/gis-datasets.js');
      const {captureReply,restoreReplyBody,restoreDatasets,watchDatasets}=await import('/atlas-reply-recovery.js');
      const registry=makeGisDatasets();
      const rows=Array.from({length:23},(_,i)=>({type:'Feature',geometry:null,properties:{stops:i+1}}));
      const rec=registry.add({title:'Stops per route',features:rows});
      const bubble=document.createElement('div');
      bubble.innerHTML='<div class="atl-r-body"><table><tr><th>stops</th><td>1</td></tr></table><button class="atl-compute-dataset">Open table</button></div><div class="atl-r-ops"></div>';
      Object.assign(bubble.querySelector('button').dataset,{dataset:rec.id,version:registry.versionOf(rec.id)});
      const saved=JSON.parse(JSON.stringify(captureReply(bubble,registry)));
      const fresh=makeGisDatasets();
      restoreDatasets(saved.datasets,fresh);
      restoreReplyBody(bubble,saved,()=>'',fresh);
      const available=!bubble.querySelector('button').disabled, last=fresh.get(rec.id).features().at(-1).properties.stops;
      let removed=false;
      watchDatasets(saved,fresh,()=>{removed=true;});
      fresh.remove(rec.id);
      restoreDatasets(saved.datasets,fresh);
      restoreReplyBody(bubble,saved,()=>'',fresh);
      return {last,available,removed,stillHeld:!!fresh.get(rec.id),disabled:bubble.querySelector('button').disabled,
        preview:bubble.querySelector('td').textContent};
    });
    expect(table).toEqual({last:23,available:true,removed:true,stillHeld:false,disabled:true,preview:'1'});
    const expected = await page.evaluate(async () => {
      const {writeCheckpoint} = await import('/checkpoint.js');
      const coordinates = Array.from({length:175000}, (_,i) => [12 + Math.sin(i / 10000), 45 + i / 200000]);
      const data = {coordinates, alternatives:[{coordinates}]};
      if (JSON.stringify(data).length < 6 * 1024 * 1024) throw Error('route fits without overflow');
      if (!await writeCheckpoint('route',data)) throw Error('route was not committed');
      await writeCheckpoint('routeView',{id:'survey-fixture',shown:false,sel:1});
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(data)))));
    });
    const keyState=await page.evaluate(async()=>{
      const pointer=JSON.parse(sessionStorage.getItem('intmap_resume_route').slice(3));
      const req=indexedDB.open('intmap-tab-recovery');
      return new Promise((resolve,reject)=>{
        req.onsuccess=()=>{
          const db=req.result, read=db.transaction('keys').objectStore('keys').get(pointer.id);
          read.onsuccess=()=>{
            db.close(); const key=read.result;
            resolve({fields:Object.keys(pointer).sort(),algorithm:key.algorithm.name,extractable:key.extractable,usages:key.usages});
          };
          read.onerror=()=>reject(read.error);
        };
      });
    });
    expect(keyState.fields.filter(f=>f!=='entry')).toEqual(['binding','id']);
    expect(keyState).toMatchObject({algorithm:'HKDF',extractable:false,usages:['deriveKey']});
    const opened=context.waitForEvent('page');
    await page.evaluate(()=>window.open(location.href,'_blank'));
    const other=await opened;
    await other.waitForLoadState();
    expect(await other.evaluate(async ()=>(await import('/checkpoint.js')).readStoredCheckpoint('route'))).toBeNull();
    await other.close();
    const before = await context.newCDPSession(page);
    await before.send('Page.enable');
    const crashed = page.waitForEvent('crash');
    before.send('Page.crash').catch(()=>{});
    await crashed;

    // A fresh DevTools session can ask the browser to reload the same tab even after
    // the renderer handling the previous session has died.
    const after = await context.newCDPSession(page);
    await after.send('Page.reload');
    const evaluate = async expression => {
      const result = await after.send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
      if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
      return result.result.value;
    };
    const digest=await evaluate(`import('/checkpoint.js').then(async m=>{
      const route=await m.readStoredCheckpoint('route');
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(route)))));
    })`);
    expect(digest).toEqual(expected);
    expect(await evaluate("import('/checkpoint.js').then(m=>m.readCheckpoint('routeView'))")).toEqual({
      id:'survey-fixture',shown:false,sel:1,
    });
    await evaluate("import('/checkpoint.js').then(m=>m.writeCheckpoint('route',null))");
    const count=await evaluate(`new Promise((resolve,reject)=>{
      const open=indexedDB.open('intmap-tab-recovery');
      open.onsuccess=()=>{const db=open.result, names=['records','lastUse','keys'];
        const tx=db.transaction(names), reads=names.map(name=>tx.objectStore(name).count());
        tx.oncomplete=()=>{db.close();resolve(reads.map(r=>r.result));};tx.onerror=()=>reject(tx.error);};
    })`);
    expect(count).toEqual([0,0,0]);
    await after.send('Page.reload');
    expect(await evaluate("import('/checkpoint.js').then(m=>m.readStoredCheckpoint('route'))")).toBeNull();
  } finally {
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
  }
}

// The comparison spec hands over its open Atlas session, so this adds only
// the reload under test to the same browser and app boot.
export async function recoverStoppedAnswer(page, openAtlas) {
  const context=page.context();
  const seen=[];
  let acquisitions=0;
  const url='https://surveys.example.org/river-gauges.geojson';
  const source=Buffer.from(JSON.stringify({type:'FeatureCollection',features:[
    {type:'Feature', id:'sundial-gauge', properties:{name:'Sundial Gauge'},geometry:{type:'Point',coordinates:[131.29,32.48]}},
  ]}));
  await page.route('**/functions/v1/web-browse',route=>{
    acquisitions++;
    return route.fulfill({json:{ok:true,file:{url,name:'river-gauges.geojson',type:'application/geo+json',
      b64:source.toString('base64'),bytes:source.length,sha256:createHash('sha256').update(source).digest('hex')}}});
  });
  const call=(id,capability,args)=>({type:'function_call',call_id:id,name:'run_capability',
    arguments:JSON.stringify({id:capability,args})});
  const output=[
    call('source-file','web.fetchFile',{url,draw:false}),
    call('report-file','file.create',{format:'txt',title:'Transect notes',markdown:'Signed water level was 3.5 m.'}),
    call('report-chart','chart.compose',{kind:'line',title:'River survey',source:'Survey measurements',
      series:[{points:[{x:1,y:3.5},{x:2,y:5},{x:3,y:7}]}]}),
  ];
  await page.route('**/functions/v1/ai-proxy',async route=>{
    const body=route.request().postDataJSON();
    const reply={used:1,limit:100,charged:true,meta:{protocol:2},text:'{}'};
    if (body.task==='atlas_turn') {
      seen.push({body,headers:route.request().headers()});
      if (seen.length===1) Object.assign(reply,{output,text:JSON.stringify({turn:'continuing',final_text:'Collected the measurements.'})});
      else if (seen.length===2) return route.fulfill({status:409,json:{error:'turn_cost',message:'Attempt limited',
        spend:{capUsd:3,spentUsd:2.95,reservedUsd:0.04,estimateUsd:0.08,priceKnown:true}}});
      else if (seen.length===3) Object.assign(reply,{output:[call('reuse-file','web.fetchFile',{url,draw:false})],
        text:JSON.stringify({turn:'continuing',final_text:''})});
      else if (seen.length===5) return route.fulfill({status:409,json:{error:'day_cost',message:'Daily allowance exhausted'}});
      else Object.assign(reply,{output:[],text:JSON.stringify({turn:'final',answer_mode:'text',deliverables:[],final_text:'The river survey is ready.'})});
    }
    if (body.task==='atlas_verify') reply.text=JSON.stringify({met:[{need:'river survey',how:'recorded measurements'}],unmet:[]});
    return route.fulfill({status:200,json:reply});
  });
  await page.locator('#atlas-panel .atl-in').fill('Keep the measured river transect.');
  await page.locator('#atlas-panel .atl-go').click();
  const answer=page.locator('#atlas-panel .atl-b.a').last();
  // The first turn warms three independent tools after reloading the map.
  await expect(answer.locator('.atl-cut-go')).toBeVisible({timeout:45_000});
  await expect(answer.locator('figure.atl-ch')).toBeVisible();
  await expect(answer.locator('button[data-atl-file]')).toHaveCount(2);
  await expect.poll(()=>page.evaluate(()=>sessionStorage.getItem('intmap_resume_atlas')?.includes('"turn_cost"'))).toBe(true);
  const before=await answer.evaluate(el=>el.__atlCheckpoint);
  expect(before.results.map(r=>r.ref)).toEqual(expect.arrayContaining([expect.stringContaining('report-file'),expect.stringContaining('report-chart')]));
  expect(before.requestId).toBe(before.requestKey);
  expect(before.costTurnIds).toEqual([before.requestId]);
  expect(before.results.find(r=>r.ref.endsWith('source-file'))?.fileId).toBeTruthy();
  expect(acquisitions).toBe(1);

  await page.reload();
  await openAtlas(page);
  await expect(answer.locator('.atl-cut-go')).toBeVisible();
  await expect(answer.locator('figure.atl-ch')).toContainText('River survey');
  await expect(answer.locator('button[data-atl-file]')).toHaveCount(2);
  expect(await answer.evaluate(el=>el.__atlResume)).toMatchObject({requestKey:before.requestKey,requestId:before.requestId,
    costTurnIds:before.costTurnIds,stopInfo:{code:'turn_cost',meta:{spentUsd:2.95}},results:JSON.parse(JSON.stringify(before.results))});
  const download=page.waitForEvent('download');
  await answer.locator('button[data-atl-how=save]').click();
  const file=await download;
  expect(file.suggestedFilename()).toBe('Transect notes.txt');
  expect(await readFile(await file.path(),'utf8')).toContain('Signed water level was 3.5 m.');
  const opened=context.waitForEvent('page');
  await answer.locator('button[data-atl-how=open]').click();
  const viewer=await opened;
  await viewer.waitForURL(/^blob:/);
  await expect(viewer.locator('body')).toContainText('Signed water level was 3.5 m.');
  await viewer.close();

  await answer.locator('.atl-cut-go').click();
  await expect(page.locator('#atlas-panel .atl-b.a').last()).toContainText('The river survey is ready.');
  expect(seen).toHaveLength(4);
  expect(acquisitions).toBe(1);
  expect(JSON.stringify(seen[2].body.input)).toContain('report-file');
  const after=await page.locator('#atlas-panel .atl-b.a').last().evaluate(el=>el.__atlCheckpoint);
  expect(after.requestKey).toBe(before.requestKey);
  expect(after.costTurnIds).toEqual([before.requestId,after.requestId]);
  expect(after.requestId).not.toBe(before.requestId);
  expect(seen[0].headers['x-intmap-turn']).toBe(before.requestId);
  expect(seen[2].headers).toMatchObject({'x-intmap-turn':after.requestId,'x-intmap-request':before.requestKey});

  await page.locator('#atlas-panel .atl-in').fill('A separate request for the next stretch.');
  await page.locator('#atlas-panel .atl-go').click();
  await expect(answer.locator('.atl-cut')).toContainText(/daily AI spending limit|日次AI費用枠/);
  await expect(answer.locator('.atl-cut-go')).toHaveCount(0);
  const toolbar=answer.locator('xpath=following-sibling::*[1]');
  await expect(toolbar).toHaveClass(/atl-msgt/);
  await expect(toolbar.locator('.atl-msg-continue')).toHaveCount(0);
}
