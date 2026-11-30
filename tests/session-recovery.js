import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';

// Exercise the cited-answer spec's existing turn, including the source as opened by the reader.
export async function recoverCitedTurn(page) {
  const body=page.locator('.atl-b.a').last();
  const prose=await body.locator('.atl-r-head .atl-md').last().innerText();
  const source='https://apnews.com/article/a1';
  const coords=[[-1.08,51.2],[-1.05,51.23],[-1.01,51.25]];
  const drawn=()=>page.evaluate(()=>window.IntMapGeoEngine.layers.sourceData('nlq-line-src')?.features?.[0]?.geometry?.coordinates);
  const transect=[[179,1],[179.5,1.2],[-179.6,1.5]];
  expect(await drawn()).toEqual(transect);
  let calls=0;
  await page.route('**/route/v1/**',route=>{
    calls++;
    return route.fulfill({json:{code:'Ok',routes:[{distance:8000,duration:600,
      geometry:{type:'LineString',coordinates:coords},legs:[{duration:600,steps:[]}]}]}});
  });
  await page.evaluate(async ([first,,last])=>{
    const r=await window.IntMapRouting.route({lng:first[0],lat:first[1]}, {lng:last[0],lat:last[1]}, {mode:'driving'});
    if (!r.ok) throw Error(JSON.stringify(r));
    window.IntMapGeoEngine.render.showSurface('imroute-src',false);
    for (const type of ['beforeunload','pagehide','unload','visibilitychange'])
      window.addEventListener(type,event=>event.stopImmediatePropagation(),true);
    // Restore had not yet cleared its crash-loop marker for the old address.
    sessionStorage.setItem('intmap_restore_try',location.hash);
    window.IntMapTime.setYear(1873);
    window.__imap.jumpTo({center:[-1.05,51.23],zoom:8});
    location.reload();
  },coords);
  await page.waitForFunction(()=>window.IntMapTime?.year()===1873);
  await expect.poll(()=>page.evaluate(()=>window.__imap?.getCenter().lat)).toBeCloseTo(51.23,2);
  await expect.poll(()=>page.evaluate(()=>window.IntMapRouting?.summary().coords)).toEqual(coords);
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
  for (const file of ['session-recovery','atlas-reply-recovery','gis-datasets','gis-raster'])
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
