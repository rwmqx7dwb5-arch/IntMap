import { chromium } from 'playwright';
import { strict as assert } from 'node:assert';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
const output=process.env.TEMP;
const browser=await chromium.launch({channel: 'chrome', headless:true,args:['--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const results=[];
try {
  const page=await browser.newPage({viewport:{width:1440,height:960}});
  await page.goto(process.env.INTMAP_RUSSIA_WEB,{waitUntil:'commit',timeout:90000});
  await page.waitForFunction(()=>window.IntMapTime?.drawnState && window.__imap?.isStyleLoaded(),null,{timeout:90000});
  for (const row of [
    {key:'ural-census',day:'1926-12-17',center:[70.563153,57.698765],way:205109753,start:'1923-11-03',end:'1934-01-17',unit:'Ural'},
    {key:'siberia-before',day:'1926-06-29',center:[101.083832,57.948183],way:205105095,start:'1925-05-25',end:'1926-06-30',unit:'Siberian Krai'},
    {key:'siberia-switch',day:'1926-06-30',center:[101.083832,57.948183],expired:205105095,start:'1926-06-30',end:'1930-07-30',unit:'Siberian Krai'},
    {key:'siberia-shared',day:'1926-12-17',center:[108.610234,63.631986],way:205098953,start:'1926-06-30',end:'1930-07-30',unit:'Siberian Krai'},
  ]) {
    const record=await page.evaluate(async row=>{
      const map=window.__imap,clock=window.IntMapTime;
      map.jumpTo({center:row.center,zoom:7.05,bearing:0,pitch:0});
      clock.set(new Date(row.day+'T12:00:00Z'),{source:'manual-verify'});
      const moved=clock.drawnState().movedAt;
      const requirement=['imtb-src','imtb-ln-src','imta-src','imta-ln-src','imta-gap-src','imta-know-src','ohm-vt'];
      const fresh=()=>{
        const phase=clock.drawnState().layers['subdivisions:a1'];
        return phase?.at>=moved&&phase.iso===clock.iso()&&phase.iso.startsWith(row.day)&&requirement.every(id=>map.getSource(id)&&map.isSourceLoaded(id))&&map.areTilesLoaded();
      };
      const end=performance.now()+180000;
      while(performance.now()<end){
        if(fresh()){await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));if(fresh())break;}
        await new Promise(r=>setTimeout(r,220));
      }
      if(!fresh())throw Error('Undrawn '+row.key);
      const center=map.project(row.center), near=(p,r)=>[[p.x-r,p.y-r],[p.x+r,p.y+r]];
      const query=(layers,box=undefined)=>map.queryRenderedFeatures(box,{layers:layers.filter(l=>map.getLayer(l))});
      const vector=query(['imta-vt-line','imta-vto-line']);
      const vectorAt=query(['imta-vt-line','imta-vto-line'],near(center,10));
      const atGap=query(['imta-gap-line'],near(center,10));
      const units=window.IntMapTimeAdmin1.currentFC().features.filter(f=>f.properties._ck?.startsWith('hist-admin-surveys-ohm-rsfsr:')&&f.properties.NAME.includes(row.unit));
      const span=units.map(f=>({name:f.properties.NAME,id:f.properties._ck,dates:f.properties.dates}));
      const mapRect=map.getCanvas().getBoundingClientRect();
      const describe=f=>({layer:f.layer.id,way:Number(f.properties.osm_id),level:f.properties.admin_level,start:f.properties.start_date??null,end:f.properties.end_date??null});
      return {date:clock.iso(),span,visible:vectorAt.map(describe),expectedWay:vector.filter(f=>Number(f.properties.osm_id)===row.way).map(describe),expiredWay:vector.filter(f=>Number(f.properties.osm_id)===row.expired).map(describe),bundledAt:atGap.length,point:{x:center.x+mapRect.left,y:center.y+mapRect.top},ready:clock.drawnState().layers['subdivisions:a1'].iso};
    },row);
    if (row.way && record.visible.some(v=>v.way===row.way) && record.bundledAt) {
      await page.mouse.click(record.point.x,record.point.y);
      const popup=page.locator('.bp-popup');
      if(await popup.waitFor({state:'visible',timeout:5000}).then(()=>true,()=>false)){
        record.sourceCard=(await popup.innerText()).slice(0,2200);
        await page.screenshot({path:join(output,`intmap-russian-published-${row.key}-sources.png`),timeout:30000});
        const close=popup.locator('button.maplibregl-popup-close-button');
        if(await close.isVisible())await close.click();
      }
    }
    await page.screenshot({path:join(output,`intmap-russian-published-${row.key}.png`),timeout:30000});
    const result={...row,...record};
    console.log(JSON.stringify(result));results.push(result);
    assert.ok(record.span.some(s=>s.dates?.start?.raw===row.start&&s.dates?.end?.raw===row.end),`Wrong source period for ${row.key}`);
    if (row.way) {assert.ok(record.expectedWay.length, `No rendered vector for ${row.key}`);assert.ok(record.bundledAt,`No bundled line at review point ${row.key}`);}
    if (row.expired) assert.equal(record.expiredWay.length,0,'Expired tile way still visible');
  }
  writeFileSync(join(output,'intmap-russian-published-line-sources.json'),JSON.stringify(results));
}finally{await browser.close();}
