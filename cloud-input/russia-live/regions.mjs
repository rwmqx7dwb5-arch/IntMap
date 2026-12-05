
import {chromium} from 'playwright';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const wanted=['cshapes.js','hist-admin1.js','hist-admin-surveys-ohm-rsfsr.js','hist-admin-surveys-ristat-rsfsr.js',
  'hist-admin-surveys-transcultural.js','hist-admin-surveys-rusmap.js','hist-admin-recon-siberia.js'];
const assets = new Map();
const assetIdentity = bytes => ({
  hash:createHash('sha1').update('blob ' + bytes.length + String.fromCharCode(0)).update(bytes).digest('hex'),
  bytes:bytes.length,
});
const output = process.env.TEMP.replaceAll('\\','/') + '/intmap-russian';
const browser = await chromium.launch({channel: 'chrome', headless:true, args:['--enable-webgl','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const production = process.env.INTMAP_RUSSIA_SAMPLE === 'after';
const failures = [];
try {
 const page = await browser.newPage({viewport:{width:1440,height:960}});
 page.on('response', response => {
   if (!production || !response.ok()) return;
   const path = new URL(response.url()).pathname;
   const asset = wanted.find(name => path.endsWith('/data/' + name));
   if (asset && !assets.has(asset)) assets.set(asset, response.body().then(bytes => {
     return assetIdentity(bytes);
   }, err => ({error:String(err)})));
 });
 page.on('pageerror',e=>console.log('browser error',e.message)); await page.goto(process.env.INTMAP_RUSSIA_WEB, {waitUntil:'commit',timeout:90000});
 await page.waitForFunction(()=>window.IntMapTime?.drawnState && window.__imap?.isStyleLoaded(),{},{timeout:90000});
 for (const [name,day,center,zoom] of [['imperial-steppe','1914-06-15',[53.0,49.0],5.75],['siberia','1920-06-15',[89,60],4.1],['europe','1920-06-15',[39,55],5.1],['south','1920-06-15',[39,50],5.6],['orenburg','1920-06-15',[57,51.9],6.0],['ural','1924-07-01',[62,58],4.8],['siberia-formed','1925-07-01',[88,56],4.5],['census','1926-12-17',[78,57],3.75],['census-west','1926-12-17',[43,56],5.1],['census-east','1926-12-17',[99,56],4.9],['late','1929-07-01',[43,55],4.6],['reform','1929-12-01',[40,55],4.6]]) {
   const check=await page.evaluate(async ({name,day,center,zoom})=>{
    const m=window.__imap;
    m.jumpTo({center,zoom});
    const clock=window.IntMapTime;
    clock.set(new Date(day+'T12:00:00Z'),{source:'manual-verify'});
    const {movedAt} = clock.drawnState();
    const drawn = () => {
      const d=clock.drawnState().layers['subdivisions:a1'];
      return d?.at >= movedAt && d.iso === clock.iso() && d.iso.slice(0,10) === day;
    };
    const expiry=performance.now()+180000;
    const sourceIds=['imtb-src','imtb-ln-src','imta-src','imta-ln-src','imta-gap-src','imta-know-src','imta-know-lbl-src'];
    while(performance.now()<expiry){
      if(drawn() && sourceIds.every(id => m.getSource(id) && m.isSourceLoaded(id)) && m.areTilesLoaded()) {
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        if(drawn() && sourceIds.every(id=>m.isSourceLoaded(id)) && m.areTilesLoaded()) break;
      }
      await new Promise(resolve=>setTimeout(resolve,250));
    }
    function get(id){try{return m.queryRenderedFeatures(undefined,{layers:[id]}).map(f=>f.properties.NAME||f.properties.name||f.properties.label||f.properties.txt||f.id||'').filter(Boolean);}catch{return[];}}
    if (!drawn() || !m.areTilesLoaded() || !sourceIds.every(id => m.getSource(id) && m.isSourceLoaded(id))) throw Error('Unpainted subdivisions at '+day+' '+JSON.stringify({draw:clock.drawnState(), sources:Object.fromEntries(sourceIds.map(k=>[k,!!m.getSource(k)&&m.isSourceLoaded(k)])), tiles:m.areTilesLoaded()}));
    const s=window.IntMapTimeAdmin1?.coverage?.(); const k=s?.known;
    const admin=window.IntMapTimeAdmin1;
    const selected=(admin?.currentFC?.()?.features||[]).map(f=>f.properties).filter(p=>p?._gap)
      .map(p=>p.NAME||p.name||p.label||'').filter(n=>/yenis|tver|yaroslav|kursk|orenburg|ural|siberian|muscow|moscow|воронеж/i.test(n));
    const features=admin?.currentFC?.()?.features||[];
    const points={
      'imperial-steppe':{Uralsk:[51.37,51.23],Guryev:[51.91,47.10],Temir:[57.13,49.14],Aqtobe:[57.18,50.28]},
      siberia:{Krasnoyarsk:[92.9,56.0]},
      europe:{Tver:[35.91,56.85],Yaroslavl:[39.88,57.63]},
      south:{Kursk:[36.19,51.74]},
      orenburg:{Orenburg:[55.097,51.768],Orsk:[59.002,51.229],Chelyabinsk:[61.402,55.16]},
      ural:{Yekaterinburg:[60.61,56.84]},
      'siberia-formed':{Novosibirsk:[82.92,55.04],Irkutsk:[104.30,52.28]},
      'census-east':{Irkutsk:[104.30,52.28]},
      reform:{Tula:[37.62,54.19],Astrakhan:[48.04,46.35]},
    }[name]||{};
    const inside=([x,y],r)=>{let k=false;for(let i=1;i<r.length;i++){const[a,b]=r[i-1],[c,d]=r[i];if((b>y)!=(d>y)&&x<(c-a)*(y-b)/(d-b)+a)k=!k;}return k;};
    const holds=(g,pt)=>(g.type==='Polygon'?[g.coordinates]:g.type==='MultiPolygon'?g.coordinates:[]).some(p=>inside(pt,p[0])&&!p.slice(1).some(r=>inside(pt,r)));
    const holdings=Object.fromEntries(Object.entries(points).map(([id,pt])=>[id,[...new Set(features.filter(f=>f.geometry&&f.properties._lvl===4&&holds(f.geometry,pt)).map(f=>f.properties.NAME))]]));
    const targets=[];
    if(name==='orenburg'){
      const f=features.find(f=>f.properties._gap && /Orenburg|Оренбург|オレンブルク/i.test(f.properties.NAME));
      const gg=f?.geometry; const ring=gg?.type==='MultiPolygon'?gg.coordinates[0][0]:gg?.coordinates[0];
      if(ring) {
        const canvas=m.getCanvas().getBoundingClientRect();
        const positions=ring.map(c=>m.project(c)).filter(p=>p.x>canvas.width*.23&&p.x<canvas.width*.77&&p.y>canvas.height*.22&&p.y<canvas.height*.79&&m.getLayer('imta-gap-line')&&m.queryRenderedFeatures([[p.x-2,p.y-2],[p.x+2,p.y+2]],{layers:['imta-gap-line']}).length>0);
        for (const p of positions) {
          const q={x:canvas.left+p.x,y:canvas.top+p.y};
          if (targets.every(t=>Math.hypot(t.x-q.x,t.y-q.y)>48)) targets.push(q);
          if (targets.length === 5) break;
        }
      }
    }
    return {holdings,targets,date:clock.iso(), stamp:window.INTMAP_BUILD??window.__imBuild, candidates:[...new Set(selected)], clockUnits:s?.units, coverageRead:k?{area:k.pctArea,claims:k.claims}:null, sources:sourceIds.map(id=>[id,!!m.getSource(id),m.getSource(id)?m.isSourceLoaded(id):false]),
     tiles:m.areTilesLoaded(), names:[...new Set(get('imta-lbl'))], coverage:[...new Set(get('imta-know-lbl'))], lines:m.getLayer('imta-gap-line')?m.queryRenderedFeatures(undefined,{layers:['imta-gap-line']}).length:0};
   },{name,day,center,zoom});
   const filename=output+'-'+process.env.INTMAP_RUSSIA_SAMPLE+'-'+name+'.png';
   await page.screenshot({path:filename,timeout:30000});
   if (check.targets.length && process.env.INTMAP_RUSSIA_SAMPLE!=='baseline-drawn') {
     const card=page.locator('.bp-popup');
     const credit = card.getByText(/Transcultural|Heidelberg/i).first();
     for (const target of check.targets) {
       await page.mouse.click(target.x,target.y);
       const matched = await credit.waitFor({state:'visible',timeout:4500}).then(()=>true,()=>false);
       if (matched) {
         check.boundaryCard=(await card.innerText()).slice(0,1800);
         await page.screenshot({path:filename.replace('.png','-source.png'),timeout:30000});
       }
       const close = card.locator('button.maplibregl-popup-close-button');
       if (await close.isVisible()) await close.click();
       if (matched) break;
     }
   }
   console.log(JSON.stringify({name,filename,...check}));
   if (production) {
     const expected = {
       'imperial-steppe': { Uralsk: [/ural/i], Guryev: [/ural/i], Temir: [/ural/i], Aqtobe: [/ural (?:region|oblast)/i, false] },
       siberia: { Krasnoyarsk: [/yenis/i] },
       europe: { Tver: [/tver/i], Yaroslavl: [/yaroslav/i] },
       south: { Kursk: [/kursk/i] },
       orenburg: { Orenburg: [/orenburg/i], Orsk: [/orenburg/i], Chelyabinsk: [/orenburg/i, false] },
       ural: { Yekaterinburg: [/ural/i] },
       'siberia-formed': { Novosibirsk: [/siber/i], Irkutsk: [/siber/i, false] },
       'census-east': { Irkutsk: [/siber/i] },
       reform: { Tula: [/tula/i, false], Astrakhan: [/astrakhan/i, false] },
     }[name] || {};
     for (const [place, [pattern, want = true]] of Object.entries(expected)) {
       if (check.holdings[place].some(unit => pattern.test(unit)) !== want)
         failures.push([name, place, pattern.source, want, check.holdings[place]]);
     }
     if (name === 'orenburg' && !check.boundaryCard) failures.push([name, 'source card unavailable']);
   }
 }
 if (failures.length) throw new Error('Public-map assertions: '+JSON.stringify(failures));
 if(production){
   const stamp=await page.evaluate(()=>window.INTMAP_BUILD??window.__imBuild);
   const commit=String(stamp).split('-').at(-1);
   const compared=await Promise.all(wanted.map(async name=>{
     let actual=await assets.get(name);
     if (!actual?.hash) {
       const served=await fetch(new URL('data/'+name,process.env.INTMAP_RUSSIA_WEB),{signal:AbortSignal.timeout(90000)});
       assert.ok(served.ok,'No public asset for '+name+': '+served.status);
       actual=assetIdentity(Buffer.from(await served.arrayBuffer()));
     }
     const expected=execFileSync('git',['rev-parse',commit+':data/'+name], {encoding:'utf8'}).trim();
     assert.equal(actual.hash,expected,'Published bytes do not match revision for '+name);
     return [name, actual];
   }));
   console.log(JSON.stringify({stamp,distributedFiles:Object.fromEntries(compared)}));
 }
} finally {await browser.close();}
