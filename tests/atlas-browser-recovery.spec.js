import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { installHermeticRouting } from './helpers/network.js';
import { recoverOversizeRoute } from './session-recovery.js';

test.use({channel:'chromium'});

test('4K pixel readback attributes the change to its own point', async ({page})=>{
  await page.route('http://witness.test/**',route=>route.fulfill({body:'<title>Pixel check</title>',contentType:'text/html'}));
  await page.route('http://witness.test/render-witness.js',async route=>route.fulfill({
    body:await readFile(new URL('../js/render-witness.js',import.meta.url),'utf8'),contentType:'text/javascript',
  }));
  await page.goto('http://witness.test/');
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
  test.info().annotations.push({type:'pixel measurement',description:JSON.stringify(result.pixels)});
});

test('a 175,000-vertex route keeps visibility through immediate reload', async ({page,context})=>{
  test.setTimeout(180000);
  await installHermeticRouting(context);
  const coords=Array.from({length:175000},(_,i)=>[12+Math.sin(i/53000),45+i/200000]);
  let routeReads=0;
  await page.route('**/route/v1/**',route=>{
    routeReads++;
    return route.fulfill({json:{code:'Ok',routes:[{distance:84000,duration:3100,
      geometry:{type:'LineString',coordinates:coords},legs:[{duration:3100,steps:[]}]}]}});
  });
  await page.goto('/');
  await page.waitForFunction(()=>window.IntMapRouting?.route);
  const current=await page.evaluate(async ([first,last])=>{
    const r=await window.IntMapRouting.route({lng:first[0],lat:first[1]},{lng:last[0],lat:last[1]},{mode:'driving'});
    if (!r.ok) throw Error(r.status);
    return sessionStorage.getItem('intmap_resume_route');
  },[coords[0],coords.at(-1)]);
  expect(current).toMatch(/^db:/);
  await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),page.evaluate(prior=>{
    const stringify=JSON.stringify;
    let geometryWrites=0;
    JSON.stringify=(value,...args)=>{
      if (Array.isArray(value?.set?.alts)) geometryWrites++;
      return stringify(value,...args);
    };
    for (const shown of [false,true,false,true,false,true,false]) window.IntMapGeoEngine.render.showSurface('imroute-src',shown);
    if (sessionStorage.getItem('intmap_resume_route')!==prior || geometryWrites) throw Error('geometry was rewritten');
    location.reload();
  },current)]);
  await page.waitForFunction(()=>window.IntMapRouting?.painted());
  expect(await page.evaluate(()=>window.IntMapRouting.visible())).toBe(false);
  expect(await page.evaluate(()=>window.IntMapRouting.summary().coords.length)).toBe(coords.length);
  expect(await page.evaluate(()=>sessionStorage.getItem('intmap_resume_route'))).toBe(current);

  expect(routeReads).toBe(1);
});

test('the route body and separate view survive an actual renderer crash', async ({page,context})=>{
  test.setTimeout(120000);
  await recoverOversizeRoute(page,context);
});

const auth = {
  access_token:'hermetic.test.token', token_type:'bearer', expires_in:86400,
  expires_at:Math.floor(Date.now()/1000)+86400, refresh_token:'hermetic',
  user:{id:'00000000-0000-4000-8000-00000000081a',aud:'authenticated',email:'recovery@example.invalid',
    app_metadata:{provider:'google'},user_metadata:{full_name:'Recovery Reader'},created_at:new Date().toISOString()},
};

test('the unfinished answer restores its continuation and locally generated chart and download', async ({page,context})=>{
  test.setTimeout(120000);
  await installHermeticRouting(context);
  await context.addInitScript(session=>{
    localStorage.setItem('intmap_ws4',JSON.stringify({on:false}));
    localStorage.setItem('sb-vpekfwdpurzejrrmacac-auth-token',JSON.stringify(session));
  },auth);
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
  await page.goto('/');
  await page.waitForFunction(()=>!!document.querySelector('#btn-account .acct-av'));
  async function openAtlas(){
    await page.waitForFunction(()=>typeof document.querySelector('#btn-community')?.onclick==='function');
    if (!await page.locator('#atlas-panel .atl-in').isVisible()) await page.locator('#btn-community').click();
  }
  await openAtlas();
  await page.locator('#atlas-panel .atl-in').fill('Keep the measured river transect.');
  await page.locator('#atlas-panel .atl-go').click();
  const answer=page.locator('#atlas-panel .atl-b.a').last();
  await expect(answer.locator('.atl-cut-go')).toBeVisible();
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
  await openAtlas();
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

  await page.locator('#atlas-panel .atl-in').fill('A separate request for the next stretch.');
  await page.locator('#atlas-panel .atl-go').click();
  await expect(answer.locator('.atl-cut')).toContainText(/daily Atlas allowance|日次利用枠/);
  await expect(answer.locator('.atl-cut-go')).toHaveCount(0);
  const toolbar=answer.locator('xpath=following-sibling::*[1]');
  await expect(toolbar).toHaveClass(/atl-msgt/);
  await expect(toolbar.locator('.atl-msg-continue')).toHaveCount(0);
});
