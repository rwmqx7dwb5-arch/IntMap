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
  const module = await readFile(new URL('../js/session-recovery.js', import.meta.url), 'utf8');
  const server = createServer((req,res) => {
    const script = req.url === '/checkpoint.js';
    res.setHeader('Content-Type',script ? 'text/javascript' : 'text/html');
    res.end(script ? module : '<title>Route</title>');
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try {
    const url = 'http://127.0.0.1:' + server.address().port + '/';
    await page.goto(url);
    const expected = await page.evaluate(async () => {
      const {writeCheckpoint} = await import('/checkpoint.js');
      const coordinates = Array.from({length:175000}, (_,i) => [12 + Math.sin(i / 10000), 45 + i / 200000]);
      const data = {coordinates, alternatives:[{coordinates}]};
      if (JSON.stringify(data).length < 6 * 1024 * 1024) throw Error('route fits without overflow');
      if (!await writeCheckpoint('route',data)) throw Error('route was not committed');
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(data)))));
    });
    expect(await page.evaluate(() => sessionStorage.getItem('intmap_resume_route'))).toMatch(/^db:/);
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
    await evaluate("import('/checkpoint.js').then(m=>m.writeCheckpoint('route',null))");
    const count=await evaluate(`new Promise((resolve,reject)=>{
      const open=indexedDB.open('intmap-tab-recovery');
      open.onsuccess=()=>{const db=open.result;const req=db.transaction('records').objectStore('records').count();
        req.onsuccess=()=>{db.close();resolve(req.result)};req.onerror=()=>reject(req.error);};
    })`);
    expect(count).toBe(0);
    await after.send('Page.reload');
    expect(await evaluate("import('/checkpoint.js').then(m=>m.readStoredCheckpoint('route'))")).toBeNull();
  } finally {
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
  }
}
