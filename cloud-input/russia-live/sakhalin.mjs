import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {writeFile} from 'node:fs/promises';
import {ptInPoly} from '../../js/routing-ops.js';
const out = process.env.TEMP.replaceAll('\x5c','/') + '/intmap-northern-sakhalin';
const phase = process.env.INTMAP_SAKHALIN_VERIFICATION;
const production = phase === 'published';
const browser = await chromium.launch({channel: 'chrome', headless:true,args:['--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const points = {
  Okha: [142.950,53.584],
  Aleksandrovsk: [142.165,50.899],
  East: [143.021,50.630],
  South: [142.710,47.925],
  Nikolaevsk: [140.724,53.146],
  LowerUdsky: [135.582,49.181],
};
const cases = [['1907-06-15','imperial'],['1915-06-15','udsky'],['1924-06-15','occupation'],
   ...(production ? [['1920-07-24','before-military'],['1920-07-25','handover-military'],['1924-06-15','occupation-detail',8.5],['1925-04-04','transfer-north'],['1925-04-14','transfer-east'],['1925-05-14','transfer-final'],['1926-12-17','census-far-east']] : [])];
try {
 const page = await browser.newPage({viewport:{width:1440,height:960}});
 await page.goto(process.env.INTMAP_SAKHALIN_SITE,{waitUntil:'commit',timeout:90000});
 await page.waitForFunction(()=>window.IntMapTime?.drawnState && window.__imap?.isStyleLoaded(),{},{timeout:90000});
 for (const [day,sample,zoom=5.65] of cases) {
  const observed = await page.evaluate(async ({day, points, zoom})=>{
   const m=window.__imap, clock=window.IntMapTime, admin=window.IntMapTimeAdmin1;
   m.jumpTo({center:zoom>8?[142.6,50]:[142,51.8],zoom});
   clock.set(new Date(day+'T12:00:00Z'),{source:'manual-verify'});
   const {movedAt}=clock.drawnState();
   const current=()=>{
     const state=clock.drawnState().layers;
     const needed=zoom>8?['borders','subdivisions:a1','subdivisions:a2','subdivisions:a3']:['borders','subdivisions:a1'];
     return needed.every(key=>state[key]?.at>=movedAt&&state[key].iso.slice(0,10)===day);
   };
   const sources=['imtb-src','imtb-ln-src','imta-src','imta-ln-src','imta-gap-src','imta-know-src','imta-know-lbl-src', ...(zoom>8?['imta2-src','imta2-ln-src','imta3-src','imta3-ln-src']:[])];
   const ready=()=>current() && sources.every(id=>m.getSource(id)&&m.isSourceLoaded(id))&&m.areTilesLoaded();
   const tDebug=()=>clock.drawnState(); const deadline=performance.now()+180000;
   while (performance.now()<deadline) {
     if (ready()) {
       await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
       if (ready()) break;
     }
     await new Promise(r=>setTimeout(r,250));
   }
   if (!ready()) throw new Error('Map did not finish painting at '+day+' '+JSON.stringify({draw:tDebug(), sources:Object.fromEntries(sources.map(k=>[k,!!m.getSource(k)&&m.isSourceLoaded(k)])), tiles:m.areTilesLoaded()}));
   const date=+day.replaceAll('-','');
   const holdings=Object.fromEntries(await Promise.all(Object.entries(points).map(async ([name,[x,y]])=>{
     const rows=await admin.placeRecords(x,y);
     return [name,rows.filter(row=>row.level===4&&row.s<=date&&date<row.e).map(row=>({name:row.name,file:row.file,authorities:row.dates?.authorities}))];
   })));
   const land = window.IntMapTimeBorders.shapesHolding({lng:points.Okha[0],lat:points.Okha[1]})
     .map(f=>f.properties?.NAME||f.properties?.name||f.properties?.LABEL||f.properties?.label||f.properties);
   const cfg=admin.currentFC()?.features||[];
   const named=cfg.filter(f=>/Sakhalin.*Japanese military/i.test(f.properties?.NAME||''));
   const targets=[];
   for(const f of named) {
     const g=f.geometry; const shell=g.type==='MultiPolygon'?g.coordinates[0][0]:g.coordinates[0];
     const el=m.getCanvas().getBoundingClientRect();
     for(const p of shell.map(c=>m.project(c))) {
       if(p.x<el.width*.22||p.x>el.width*.78||p.y<el.height*.2||p.y>el.height*.78)continue;
       if(!m.queryRenderedFeatures([[p.x-2,p.y-2],[p.x+2,p.y+2]],{layers:['imta-gap-line']}).length)continue;
       const q={x:el.left+p.x,y:el.top+p.y};
       if(targets.every(t=>Math.hypot(t.x-q.x,t.y-q.y)>37))targets.push(q);
       if(targets.length>=5)break;
     }
   }
   const overlaps = (g) => {
     const scope={west:132,east:146,south:47,north:55};
     const coords = g.type==='MultiPolygon'?g.coordinates.flat(2):g.coordinates.flat(1);
     const b = coords.reduce((v,[x,y])=>[Math.min(v[0],x),Math.min(v[1],y),Math.max(v[2],x),Math.max(v[3],y)], [Infinity,Infinity,-Infinity,-Infinity]);
     return b[0]<scope.east&&b[1]<scope.north&&b[2]>scope.west&&b[3]>scope.south;
   };
   const activeGeometries = cfg.filter(f=>f.properties._lvl===4&&f.geometry&&overlaps(f.geometry))
     .map(f=>({name:f.properties.NAME,geometry:f.geometry}));
   const inspectionHatches=day==='1924-06-15'?(await m.getSource('imta-know-src').getData()).features.filter(f=>f.geometry&&overlaps(f.geometry)):[];
   return { activeGeometries, inspectionHatches, holdings, land, zoom, date:clock.iso(), stamp:window.INTMAP_BUILD??window.__imBuild, targets,
     lines:m.queryRenderedFeatures(undefined,{layers:['imta-gap-line']}).length, layerNames:[...new Set(m.queryRenderedFeatures(undefined,{layers:['imta-lbl']}).map(f=>f.properties.NAME||f.properties.name||f.properties.label).filter(Boolean))] };
  },{day,points,zoom});
  const filename=out+'-'+phase+'-'+sample+'.png';
    const {activeGeometries,inspectionHatches,...visible}=observed;
  if (sample==='occupation'||sample==='occupation-detail') {
   visible.hatchedAt=Object.fromEntries(['Okha','Aleksandrovsk','East'].map(name=>[name,
      inspectionHatches.filter(f=>ptInPoly(points[name],f.geometry)).map(f=>f.properties.nm)]));
  }
  await writeFile(filename.replace('.png','-polygons.json'), JSON.stringify(activeGeometries));
  await page.screenshot({path:filename,timeout:30000});
  if (production && sample==='occupation') {
   const card=page.locator('.bp-popup');
   for(const target of observed.targets) {
    await page.mouse.click(target.x,target.y);
    const sovereignty=card.getByText('Sovereignty',{exact:true}).first();
    const visible=await sovereignty.waitFor({state:'visible',timeout:4500}).then(()=>true,()=>false);
    if (visible) {
     const details=await card.innerText();
     if (/Administration\s+Japan \(military administration\)/i.test(details) && /Sovereignty\s+Soviet Union/i.test(details)) {
      const first=details.search(/Administration\s+Japan \(military administration\)/i);
      observed.sourceCard=details.slice(Math.max(0, first-200),first+1100);
      await sovereignty.scrollIntoViewIfNeeded();
      await page.screenshot({path:filename.replace('.png','-source.png'),timeout:30000});
     }
    }
    const close=card.locator('button.maplibregl-popup-close-button');
    if(await close.isVisible())await close.click();
    if(observed.sourceCard)break;
   }
  }
  console.log(JSON.stringify({sample,filename,...visible,sourceCard: observed.sourceCard}));
  if(production){
   const has=(p,pattern)=>observed.holdings[p].some(r=>pattern.test(r.name));
   const occupation=/Japanese military administration/i;
   assert.equal(has('South',occupation),false);
   if(sample==='imperial') assert.ok(has('Okha',/Sakhalin.*department/i));
   if(sample==='udsky'){assert.ok(has('Okha',/Sakhalin Oblast/i));assert.ok(has('Nikolaevsk',/Sakhalin Oblast/i));assert.ok(has('LowerUdsky',/Sakhalin Oblast/i));}
   if(sample==='before-military') assert.ok(!has('Okha',occupation));
   if(sample==='handover-military') assert.ok(has('Okha',occupation));
   if(sample==='census-far-east'){assert.ok(has('Okha',/Far East/i));assert.ok(!has('Okha',occupation));}
   if(sample==='occupation'||sample==='occupation-detail'){
    assert.ok(has('Okha',occupation)); assert.ok(has('Aleksandrovsk',occupation));
    const row=observed.holdings.Okha.find(r=>occupation.test(r.name));
    assert.ok(row.authorities.some(a=>a.role==='sovereignty'&&a.state.en==='Soviet Union'));
    assert.ok(row.authorities.some(a=>a.role==='administration'&&a.state.en.includes('Japan')));
    assert.ok(observed.land.some(n=>/Russia|Soviet|USSR/i.test(typeof n==='string'?n:JSON.stringify(n))));
    assert.deepEqual(visible.hatchedAt,{Okha:[],Aleksandrovsk:[],East:[]});
    if(sample==='occupation') assert.ok(observed.sourceCard);
   }
   if(sample==='transfer-north'){assert.ok(!has('Okha',occupation));assert.ok(has('East',occupation));assert.ok(has('Aleksandrovsk',occupation));}
   if(sample==='transfer-east'){assert.ok(!has('East',occupation));assert.ok(has('Aleksandrovsk',occupation));}
   if(sample==='transfer-final'){assert.ok(!has('Aleksandrovsk',occupation));}
  }
 }
} finally { await browser.close(); }
