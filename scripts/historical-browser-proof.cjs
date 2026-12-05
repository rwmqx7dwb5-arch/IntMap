const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { chromium } = createRequire(path.join(process.cwd(), 'package.json'))('playwright');

const [base, stamp, phase = 'all'] = process.argv.slice(2);
const work = path.join(__dirname, stamp?.replace(/:/g,'-') || 'unverified');
const politics = ['imtb-line', 'imtb-now-line', 'imtb-vt-line'];
const divisions = ['imta-gap-line', 'imta-line', 'imta-now-line', 'imta-vto-line', 'imta-vt-line', 'ref-admin1'];
const modes = [[true,true], [false,true], [false,false], [true,false]];
const monitor = { errors:[], failures:[], stepIssues:[], checks:[], details:new Map(), screenshots:[] };

const areas = {
  lacar: { center:[-71.66,-40.11], zoom:9, box:[-71.82,-40.30,-71.43,-39.95], anchor:[-71.676667,-40.033333] },
  monuments: { center:[-71.67,-40.103], zoom:10.75, box:[-71.81,-40.205,-71.53,-40.008], anchor:[-71.67325556,-40.10261389] },
  'santa-cruz': { center:[-73.24,-48.945], zoom:8.35, box:[-73.55,-49.07,-72.95,-48.82], anchor:[-73.25,-48.945] },
  chubut: { center:[-72.27,-43.15], zoom:8.75, box:[-72.54,-43.32,-72.00,-42.98], anchor:[-72.275892,-43.150730] },
  inland: { center:[-70.65,-42], zoom:8, box:[-71.4,-42.05,-69.9,-41.95], anchor:[-70.4773,-41.99216] },
};
const markers = {
  352:[-71.67355278,-40.10336944], 353:[-71.67325556,-40.10261389], 354:[-71.67258889,-40.10046667],
};
const lakeSites = [
  { key:'san-martin', coordinate:[-71.349,-40.157] },
  { key:'junin', coordinate:[-71.069,-39.95] },
];
const colombia = [
  { key:'cali', coordinate:[-76.532,3.451], before:/cali/i, after:/valle del cauca/i },
  { key:'buga', coordinate:[-76.30389,3.90194], before:/buga/i, after:/valle del cauca/i },
  { key:'palmira', coordinate:[-76.30028,3.52750], before:/cali/i, after:/valle del cauca/i },
];
const pacific = [
  { key:'buenaventura', coordinate:[-77.0296,3.8801], before:/cali/i, after:/valle del cauca/i },
  { key:'lopez-de-micay', coordinate:[-77.2465,2.8466], before:/popay[aá]n/i, after:/cauca/i },
  { key:'timbiqui', coordinate:[-77.6655,2.7734], before:/popay[aá]n/i, after:/cauca/i },
  { key:'guapi', coordinate:[-77.8869,2.5717], before:/popay[aá]n/i, after:/cauca/i },
];
const reviewed = JSON.parse(fs.readFileSync(path.join(process.cwd(),'scripts/cshapes/review.json'),'utf8')).localCourses;
const award = reviewed.find(row => row.id === 'hua-hum-1902-award');
const fieldSurvey = reviewed.find(row => row.id === 'hua-hum-1903-survey');
const controls1914 = [
  { key:'rio-gallegos', coordinate:[-69.218,-51.624], name:/santa cruz national territory/i },
  { key:'trelew', coordinate:[-65.305,-43.248], name:/chubut national territory/i },
  { key:'san-fernando', coordinate:[-67.472,7.888], name:/apure/i },
];
const sleep = ms => new Promise(resolve => setTimeout(resolve,ms));

function note(kind, value) {
  const line = JSON.stringify({ kind, ...value });
  fs.appendFileSync(path.join(work,'observations.jsonl'),line+'\n');
  console.log(line);
}

async function picture(page,name) {
  const file=path.join(work,name+'.png');
  await page.screenshot({path:file,timeout:42000});
  monitor.screenshots.push(file);
}

async function safely(key, action) {
  try { return await action(); }
  catch (error) { const problem={key,message:error.message.split('\n').slice(0,12).join('\n')}; monitor.stepIssues.push(problem); note('step-error',problem); }
}

async function boot(page) {
  const document = await fetch(base,{signal:AbortSignal.timeout(12000)});
  const raw = await document.text();
  const direct = [...raw.matchAll(/(?:__imBuild|INTMAP_BUILD)='([^']+)'/g)].map(match=>match[1]);
  const response = await page.goto(base,{waitUntil:'domcontentloaded',timeout:80000});
  const browser = await page.evaluate(()=>[window.__imBuild,window.INTMAP_BUILD]);
  note('build',{direct,browser,httpStatus:[document.status,response.status()]});
  if(!document.ok || !response.ok() || direct.length!==2 || browser.length!==2 ||
      [...direct,...browser].some(value=>value!==stamp)) throw Error('Candidate stamp mismatch');
  await page.waitForFunction(()=>window.__imap?.isStyleLoaded(),null,{timeout:100000,polling:250});
}

async function move(page,center,zoom) {
  // The camera is test placement. Chronos, layer controls, and clicks use their ordinary UI.
  await page.evaluate(({center,zoom})=>{ window.__imap.jumpTo({center,zoom,bearing:0,pitch:0}); },{center,zoom});
  await sleep(2100);
  const pose=await page.evaluate(()=>({center:window.__imap.getCenter().toArray(),zoom:window.__imap.getZoom()}));
  if (Math.abs(pose.center[0]-center[0])>0.06 || Math.abs(pose.center[1]-center[1])>0.06 ||
      Math.abs(pose.zoom-zoom)>0.21) throw Error('Camera did not reach '+JSON.stringify({center,zoom,pose}));
}

async function setDate(page,date) {
  const input=page.locator('#ntl-jump');
  if(!await input.isVisible()) await page.locator('#ntl-toggle').press('Enter',{timeout:20000});
  await page.locator('#ntl-zone').selectOption('UTC',{timeout:18000});
  await input.fill(date+'T12:00',{timeout:24000});
  await input.press('Tab');
  await page.waitForFunction(day=>{
    const receipt=window.IntMapTime?.drawnState?.()?.layers;
    return document.querySelector('#ntl-jump')?.value===day+'T12:00' &&
      receipt?.borders?.iso===day && receipt?.['subdivisions:a1']?.iso===day;
  },date,{timeout:125000,polling:300});
  note('date-drawn',{date,receipts:await page.evaluate(()=>window.IntMapTime.drawnState().layers)});
}

async function switches(page,mode) {
  const goals=[['cb-borders',mode[0]],['cb-admin1',mode[1]]];
  const current=()=>page.evaluate(ids=>ids.map(id=>document.getElementById(id)?.checked),goals.map(([id])=>id));
  const initial=await current();
  if(initial.every((value,i)=>value===mode[i])) return;
  const timelineClose=page.locator('#ntl-x');
  if(await timelineClose.isVisible()) await timelineClose.press('Enter',{timeout:15000});
  const side=page.locator('#layer-sidebar-r');
  if(!await side.evaluate(el=>el.classList.contains('open')).catch(()=>false))
    await page.locator('#btn-layers').press('Enter',{timeout:18000});
  const search=side.locator('#lsr-q');
  try {
    for(const [[id,desired],index] of goals.map((value,index)=>[value,index])) {
      if((await current())[index]===desired) continue;
      const label=await page.evaluate(id=>[...document.getElementById(id).closest('label').querySelectorAll('span')]
        .find(span=>span.textContent.trim())?.textContent.trim(),id);
      if(!label) throw Error('Missing Layers UI label for '+id);
      await search.fill(label,{timeout:16000});
      const control=side.locator('.lst-tile[data-lid="'+id+'"]:visible').first();
      await control.waitFor({state:'visible',timeout:20000});
      await control.press('Space',{timeout:16000});
      await page.waitForFunction(({id,desired})=>document.getElementById(id)?.checked===desired,
        {id,desired},{timeout:24000,polling:250});
    }
  } finally {
    if(await side.evaluate(el=>el.classList.contains('open')).catch(()=>false))
      await side.locator('.lsr-x').press('Enter',{timeout:16000}).catch(()=>{});
  }
  const final=await current();
  note('switch-ui',{requested:mode,from:initial,final});
  if(final.some((value,index)=>value!==mode[index])) throw Error('Layer control state mismatch');
}

function measure({box,anchor,labels,policy,admin,monuments}) {
  const map=window.__imap;
  const ids=[...policy,...admin].filter(id=>map.getLayer(id));
  const features=map.queryRenderedFeatures({layers:ids});
  function clip(a,b) {
    const dx=b[0]-a[0],dy=b[1]-a[1];
    let left=0,right=1;
    for(const [p,q] of [[-dx,a[0]-box[0]],[dx,box[2]-a[0]],[-dy,a[1]-box[1]],[dy,box[3]-a[1]]]){
      if(p===0){ if(q<0) return null; continue; }
      if(p<0) left=Math.max(left,q/p); else right=Math.min(right,q/p);
      if(left>=right) return null;
    }
    return [[a[0]+left*dx,a[1]+left*dy],[a[0]+right*dx,a[1]+right*dy]];
  }
  function distance(a,b) {
    return 111.195*Math.hypot((a[0]-b[0])*Math.cos((a[1]+b[1])*Math.PI/360),a[1]-b[1]);
  }
  function nearest(p,a,b) {
    const sx=Math.cos(p[1]*Math.PI/180), dx=(b[0]-a[0])*sx, dy=b[1]-a[1];
    const t=Math.max(0,Math.min(1,(((p[0]-a[0])*sx)*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));
    const coordinate=[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])];
    return {position:coordinate,km:distance(p,coordinate)};
  }
  const groups=new Map(ids.map(id=>[id,{entries:new Map(), records:new Set(), distances:{}}]));
  const probes={anchor,...monuments};
  for(const feature of features) {
    const geometry=feature.geometry;
    if(!geometry || !['LineString','MultiLineString'].includes(geometry.type)) continue;
    const lines=geometry.type==='LineString'?[geometry.coordinates]:geometry.coordinates;
    const part=groups.get(feature.layer.id);
    for(const line of lines) for(let i=1;i<line.length;i++) {
      const segment=clip(line[i-1],line[i]);
      if(!segment) continue;
      const key=segment.map(pt=>pt.map(value=>value.toFixed(7)).join(',')).sort().join('|');
      part.entries.set(key,distance(...segment));
      for(const [name,p] of Object.entries(probes)){
        const candidate=nearest(p,...segment);
        if(!part.distances[name] || candidate.km<part.distances[name].km) part.distances[name]=candidate;
      }
      const {_rec,_gw,precision,localId,_frontierSource,disputed,claimed_by}=feature.properties||{};
      part.records.add(JSON.stringify({record:_rec,owner:_gw,precision,localId,source:_frontierSource,disputed,claimedBy:claimed_by}));
    }
  }
  const km=entries=>Math.round(100*[...entries.values()].reduce((sum,n)=>sum+n,0))/100;
  const layers=Object.fromEntries([...groups].map(([id,part])=>[id,{
    visibility:map.getLayoutProperty(id,'visibility')??'visible',km:km(part.entries),
    segments:part.entries.size,nearest:part.distances,records:[...part.records].map(value=>JSON.parse(value)),
  }]));
  const shared=[];
  for(const id of policy) for(const other of admin) {
    const a=groups.get(id)?.entries, b=groups.get(other)?.entries;
    if(!a||!b) continue;
    const same=[...a].filter(([key])=>b.has(key));
    if(same.length) shared.push({political:id,subdivision:other,segments:same.length,km:km(new Map(same))});
  }
  const labelRows=labels.filter(id=>map.getLayer(id));
  const names=labelRows.length?map.queryRenderedFeatures({layers:labelRows})
    .map(f=>f.properties.NAME||f.properties.name).filter(Boolean):[];
    const strokeVisibility=Object.fromEntries(['imtb-casing','imtb-now-casing','imtb-approx-label'].filter(id=>map.getLayer(id))
    .map(id=>[id,map.getLayoutProperty(id,'visibility')??'visible']));
  return { camera:{center:map.getCenter().toArray(),zoom:map.getZoom()}, day:document.querySelector('#ntl-jump')?.value, strokeVisibility,
    controls:[document.getElementById('cb-borders')?.checked,document.getElementById('cb-admin1')?.checked],
    drawn:window.IntMapTime?.drawnState?.()?.layers, collection:window.IntMapTimeAdmin1?.current(),
    layers, shared, names:[...new Set(names)].filter(s=>/lac.r|neuqu.n|santa cruz|chubut|valle del cauca|approx|survey|disputed/i.test(s)) };
}

async function settled(page,area,withMonuments=false) {
  let previous, stable=0, state;
  for(let attempt=0;attempt<15;attempt++){
    await sleep(1200);
    state=await page.evaluate(measure,{...area,politics,policy:politics,admin:divisions,
      monuments:withMonuments?markers:{},labels:['imta-lbl','imtb-lbl','imtb-approx-label']});
    const digest=JSON.stringify(state.layers);
    stable=previous===digest?stable+1:0;
    if(attempt>=5&&stable>=3) return {...state,stable:true};
    previous=digest;
  }
  return {...state,stable:false};
}

async function closeCards(page) {
  for(const selector of ['.bp-popup .maplibregl-popup-close-button','#pd-close','.plc-popup .maplibregl-popup-close-button']){
    const button=page.locator(selector).first();
    if(await button.isVisible()) await button.press('Enter',{timeout:8500}).catch(()=>{});
  }
}

async function boundaryClick(page,key,area,expectedLayerIds,coordinate=area.anchor) {
  const candidates=await page.evaluate(({area,coordinate,ids})=>{
    const map=window.__imap, allowed=ids.filter(id=>map.getLayer(id));
    const symbols=map.getStyle().layers.filter(l=>l.type==='symbol'&&l.layout?.visibility!=='none').map(l=>l.id);
    const visible=pt=>pt.x>55&&pt.x<innerWidth-100&&pt.y>90&&pt.y<innerHeight-90&&document.elementFromPoint(pt.x,pt.y)?.tagName==='CANVAS';
    const px=(ll)=>map.project(ll);
    const actual=px(coordinate), choices=visible(actual)?[{...actual,coordinate,kind:'reference',covering:[]}]:[];
    if(!allowed.length) return choices;
    const drawn=map.queryRenderedFeatures({layers:allowed});
    const others=[];
    for(const f of drawn){
      const geom=f.geometry;
      if(!geom||!['LineString','MultiLineString'].includes(geom.type)) continue;
      const lines=geom.type==='LineString'?[geom.coordinates]:geom.coordinates;
      for(const line of lines) for(let i=1;i<line.length;i++) for(const k of [0.23,0.48,0.73]){
        const a=line[i-1],b=line[i];
        const p=[a[0]+k*(b[0]-a[0]),a[1]+k*(b[1]-a[1])];
        if(p[0]<area.box[0]||p[0]>area.box[2]||p[1]<area.box[1]||p[1]>area.box[3]) continue;
        const q=px(p);
        if(!visible(q)) continue;
        const box=[[q.x-10,q.y-10],[q.x+10,q.y+10]];
        if(symbols.length&&map.queryRenderedFeatures(box,{layers:symbols}).length) continue;
        others.push({...q, coordinate:p, kind:'nearest-visible-segment', covering:[f.layer.id], distance:Math.hypot(q.x-actual.x,q.y-actual.y)});
      }
    }
    return choices.concat(others.sort((a,b)=>a.distance-b.distance)
      .filter((p,i,all)=>!all.slice(0,i).some(q=>Math.hypot(p.x-q.x,p.y-q.y)<19)).slice(0,4));
  },{area,coordinate,ids:expectedLayerIds});
  const popup=page.locator('.bp-popup');
  for(const choice of candidates){
    await closeCards(page);
    await page.mouse.click(choice.x,choice.y);
    const opened=await popup.waitFor({state:'visible',timeout:5600}).then(()=>true).catch(()=>false);
    if(!opened) { note('boundary-click',{key,choice,result:'no boundary card'}); continue; }
    const detail=await popup.evaluate(el=>({text:el.innerText,
      hyperlinks:[...el.querySelectorAll('a')].map(a=>({text:a.innerText,href:a.href}))}));
    note('boundary-click',{key,choice,detail,political:/COUNTRY BORDERS/i.test(detail.text),
      administrative:/SUBDIVISION BOUNDARIES/i.test(detail.text),
      preciseWord:/approximate|surveyed|measured|近似|測量|概略/i.test(detail.text)});
    await picture(page,key+'-'+choice.kind+'-card');
    const wantsPolitical=expectedLayerIds.some(id=>politics.includes(id));
    const wantsAdministrative=expectedLayerIds.some(id=>divisions.includes(id));
    if(wantsPolitical!==wantsAdministrative &&
        (wantsPolitical?!/COUNTRY BORDERS/i.test(detail.text):!/SUBDIVISION BOUNDARIES/i.test(detail.text))) {
      await closeCards(page);
      continue;
    }
    await closeCards(page);
    return detail;
  }
  if(!candidates.length) note('boundary-click',{key,result:'no clickable map point'});
}

async function compare(page,label,area,date) {
  await move(page,area.center,area.zoom);
  for(const mode of modes){
    await switches(page,mode);
    const key=label+'-'+date+'-'+mode.map(value=>value?'on':'off').join('-');
    const result=await settled(page,area);
    const politicalKm=politics.reduce((n,id)=>n+(result.layers[id]?.km||0),0);
    const divisionKm=divisions.reduce((n,id)=>n+(result.layers[id]?.km||0),0);
    const offLayerStillDrawn=(!mode[0]&&politicalKm>0)||(!mode[1]&&divisionKm>0);
    monitor.checks.push({key,passed:result.stable&&!offLayerStillDrawn&&result.controls.every((state,i)=>state===mode[i])});
    note('matrix',{key,mode,politicalKm,divisionKm,offLayerStillDrawn,...result});
    await picture(page,key);
    const active=mode[0]?(mode[1]?[...politics,...divisions]:politics):(mode[1]?divisions:[]);
    const datedCourse = label==='lacar' && (date==='1903-02-03' ? fieldSurvey :
      ['1902-11-20','1903-02-02'].includes(date) ? award : null);
    if(datedCourse && (mode[0]!==mode[1])) {
      const seam = datedCourse.stable[Math.trunc(datedCourse.stable.length/2)];
      const halfWidth = 0.025;
      const local = { ...area, anchor:seam, box:[seam[0]-halfWidth,seam[1]-halfWidth,seam[0]+halfWidth,seam[1]+halfWidth] };
      const detail = await page.evaluate(measure,{...local,policy:politics,admin:divisions,monuments:{},labels:[]});
      const nearest = Math.min(...active.map(id=>detail.layers[id]?.nearest?.anchor?.km??Infinity));
      const card = await boundaryClick(page,key+'-shared-course',local,active,seam);
      monitor.checks.push({key:key+'-shared-course',passed:nearest<0.12&&!!card});
      note('independent-course-render',{key,course:datedCourse.id,nearest,cardOpened:!!card,detail});
    } else {
      await boundaryClick(page,key,area,active);
    }
  }
  await switches(page,[true,true]);
}

async function place(page, date, {key,coordinate,name}) {
  await closeCards(page);
  await page.waitForFunction(day=>{
    const map=window.__imap;
    const receipt=window.IntMapTime?.drawnState?.()?.layers;
    return map?.areTilesLoaded() && !map.isMoving() && receipt?.['subdivisions:a1']?.iso===day;
  },date,{timeout:50000,polling:300});
  const observation=await page.evaluate(ll=>{
    const m=window.__imap, p=m.project(ll), t=window.IntMapTimeAdmin1;
    function inside([x,y],ring){
      let hit=false;
      for(let i=0,j=ring.length-1;i<ring.length;j=i++){
        const [a,b]=ring[i],[c,d]=ring[j];
        if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a) hit=!hit;
      }
      return hit;
    }
    const f=t.currentFC()?.features||[];
    const found=f.filter(f=>{
      const g=f.geometry;
      const polys=g.type==='Polygon'?[g.coordinates]:g.coordinates;
      return polys.some(([shell,...holes])=>inside(ll,shell)&&!holes.some(hole=>inside(ll,hole)));
    }).map(f=>({name:f.properties.NAME,row:f.properties._ck}));
    const hatch=(m.getStyle().layers||[]).filter(l=>/unknown|hatch|claim|imta-know-fill/.test(l.id)&&l.layout?.visibility!=='none').map(l=>l.id);
    const hatches=hatch.length?m.queryRenderedFeatures([p.x,p.y],{layers:hatch}).map(f=>f.layer.id):[];
    return {found,hatches,x:p.x,y:p.y,onCanvas:document.elementFromPoint(p.x,p.y)?.tagName==='CANVAS'};
  },coordinate);
  const shouldHaveCoverage = date>='1908-10-01';
  const expectedDivision = name?observation.found.some(f=>name.test(f.name)):null;
  const settledCoverage = !shouldHaveCoverage || !observation.hatches.includes('imta-know-fill');
  const matches = expectedDivision === null ? null : expectedDivision && settledCoverage;
  if(matches!==null) monitor.checks.push({key:date+'-'+key,passed:matches});
  note('point-affiliation',{date,key,coordinate,expected:name?.source,observed:observation,matches});
  await picture(page,key+'-'+date+'-map');
  if(!observation.onCanvas) {
    monitor.checks.push({key:date+'-'+key+'-visible-map-point',passed:false});
    note('place-card',{date,key,result:'point is obscured'});
    return;
  }
  await page.mouse.click(observation.x,observation.y,{button:'right'});
  const entry=page.locator('#ctx-menu button[data-act]',{hasText:'About the place'});
  if(!await entry.isVisible()){
    const section=await entry.evaluate(el=>el.closest('.ctx-sec')?.getAttribute('data-sec')).catch(()=>null);
    if(section) await page.locator('#ctx-menu .ctx-grp[data-grp="'+section+'"]').click({timeout:14000});
  }
  await entry.click({timeout:20000});
  const card=page.locator('#pd-popup');
  const section=card.getByText('First-level divisions here',{exact:true});
  if(await section.waitFor({state:'visible',timeout:46000}).then(()=>true).catch(()=>false)){
    const history=await section.evaluate(el=>[...el.nextElementSibling.querySelectorAll('.ph-row')].map(row=>({
      label:row.querySelector('.ph-n')?.innerText,
      range:row.querySelector('.ph-when')?.innerText,
      sources:[...row.querySelectorAll('a')].map(a=>({text:a.innerText,href:a.href})),
    })));
    const confirmed = !name || history.some(row=>name.test(row.label||'')&&row.sources.some(source=>source.href));
    monitor.checks.push({key:date+'-'+key+'-place-card-and-source',passed:confirmed});
    note('place-card',{date,key,history,confirmed});
    const relevant=card.locator('.ph-sub + .ph-list .ph-row').filter({hasText:/1898|1902|1903|1910|1914|Apure|Chubut|Santa Cruz/i}).first();
    if(await relevant.count()) await relevant.scrollIntoViewIfNeeded().catch(()=>{});
    else await section.scrollIntoViewIfNeeded().catch(()=>{});
    await picture(page,key+'-'+date+'-place-card');
  } else {
    monitor.checks.push({key:date+'-'+key+'-place-card-and-source',passed:false});
    note('place-card',{date,key,result:'first-level section not seen',cardVisible:await card.isVisible()});
  }
  await closeCards(page);
}

async function run() {
  if(base!=='https://rwmqx7dwb5-arch.github.io/IntMap/' && !/^http:\/\/127\.0\.0\.1:\d+\/$/.test(base||'')||!/^\d{4}-.+Z-[a-f0-9]{7,40}$/.test(stamp||'')||
      !['all','frontier','dates','places','region'].includes(phase)) throw Error('Pass loopback URL, a verified build stamp, and optional phase');
  fs.mkdirSync(work,{recursive:true});
  const browser=await chromium.launch({headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  const ctx=await browser.newContext({viewport:{width:1440,height:950},locale:'en-US',timezoneId:'UTC'});
  ctx.setDefaultTimeout(26000);
  const page=await ctx.newPage();
  page.on('console',message=>{if(message.type()==='error')monitor.errors.push({text:message.text(),url:message.location().url});});
  page.on('pageerror',error=>monitor.errors.push({pageerror:error.message}));
  page.on('requestfailed',request=>{
    const error=request.failure()?.errorText;
    if(error!=='net::ERR_ABORTED') monitor.failures.push({url:request.url(),error});
  });
  page.on('response',res=>{
    const url=res.url();
    if(res.status()>=400||/cshapes-continuity|hist-courses|border-detail|border-provenance/.test(url))
      monitor.details.set(res.status()+' '+url,{url,status:res.status()});
  });
  try {
    await boot(page);
    if(phase==='all'||phase==='frontier') {
      await move(page,areas.lacar.center,areas.lacar.zoom);
      await setDate(page,'1900-07-01');
      for(const key of ['lacar','santa-cruz','chubut']) await safely('1900-'+key,()=>compare(page,key,areas[key],'1900-07-01'));
      await safely('1900-inland',async()=>{
        await switches(page,[false,true]);
        await move(page,areas.inland.center,areas.inland.zoom);
        note('inland-render',await settled(page,areas.inland));
        await boundaryClick(page,'inland-admin-only-1900',areas.inland,divisions);
        await switches(page,[true,true]);
      });
    }
    if(phase==='all'||phase==='dates') {
      for(const date of ['1902-11-19','1902-11-20','1903-02-02','1903-02-03']) await safely(date,async()=>{
        await switches(page,[true,true]);
        await move(page,areas.lacar.center,areas.lacar.zoom);
        await setDate(page,date);
        await compare(page,'lacar',areas.lacar,date);
        await switches(page,[true,true]);
        await settled(page,areas.lacar);
        const shapes = await page.evaluate(async ({award,fieldSurvey}) => {
          const map = window.__imap;
          const points = (geometry) => {
            const depth = {Point:0,MultiPoint:1,LineString:1,MultiLineString:2,Polygon:2,MultiPolygon:3};
            const coords = geometry?.coordinates;
            return !coords || depth[geometry.type] === undefined ? [] : depth[geometry.type] === 0 ? [coords] : coords.flat(depth[geometry.type] - 1);
          };
          const keys = list => list.map(p=>JSON.stringify(p));
          const out = {};
          for (const id of ['imtb-ln-src','imta-gap-src']) {
            const source = map.getSource(id);
            const data = source?.getData ? await source.getData() : source?.serialize?.().data;
            const matching = new Set(keys((data?.features||[]).flatMap(feature=>points(feature.geometry))));
            out[id] = {award:keys(award).filter(p=>matching.has(p)).length,field:keys(fieldSurvey).filter(p=>matching.has(p)).length,
              awardVertices:keys(award).filter(p=>matching.has(p)), fieldVertices:keys(fieldSurvey).filter(p=>matching.has(p)),
              provenance:(data?.features||[]).filter(f=>f.properties?.course?.startsWith('hua-hum')).map(f=>({course:f.properties.course,precision:f.properties.precision}))};
          }
          return out;
        },{award:award.stable,fieldSurvey:fieldSurvey.stable});
        const awarded = date==='1902-11-20'||date==='1903-02-02';
        const surveyed = date==='1903-02-03';
        const occurrences = (key) => shapes['imtb-ln-src'][key].filter(point=>shapes['imta-gap-src'][key].includes(point)).length;
        const pass = (awarded?occurrences('awardVertices')===award.stable.length:Object.values(shapes).every(s=>s.award===0)) &&
          (surveyed?occurrences('fieldVertices')===fieldSurvey.stable.length:Object.values(shapes).every(s=>s.field===0)) &&
          (awarded?shapes['imtb-ln-src'].provenance.some(f=>f.course===award.id&&f.precision==='approximate'):
            !shapes['imtb-ln-src'].provenance.some(f=>f.course===award.id));
        monitor.checks.push({key:'hua-hum-exact-source-'+date,passed:pass});
        note('shared-source-geometry',{date,sharedAwardVertices:occurrences('awardVertices'),sharedSurveyVertices:occurrences('fieldVertices'),shapes,passed:pass});
        await move(page,areas.monuments.center,areas.monuments.zoom);
        note('markers',{date,coordinates:markers,...await settled(page,areas.monuments,true)});
        await picture(page,'hua-hum-markers-'+date);
        await boundaryClick(page,'hua-hum-'+date,areas.monuments,politics,markers[353]);
        await move(page,[-71.25,-40.13],8.65);
        for(const location of lakeSites) {
          const name=location.key==='san-martin'&&date==='1902-11-19'?/lago lacar disputed area/i:/neuqu[eé]n national territory/i;
          await safely(date+'-'+location.key,()=>place(page,date,{...location,name}));
        }
      });
    }
    if(phase==='region') {
      await switches(page,[true,true]);
      const transfers=[
        ['escaufourt',[3.49455562,50.05107555],'1973-08-31',/^aisne$/i,'1973-09-01',/^nord$/i],
        ['frettes',[5.56580207,47.68158025],'1974-06-30',/^haute.marne$/i,'1974-07-01',/^haute.sa[oô]ne$/i],
        ['sainte-liviere',[4.82816142,48.59910085],'1974-12-31',/^marne$/i,'1975-01-01',/^haute.marne$/i],
        ['gernicourt',[3.86663515,49.39428340],'2016-12-30',/^aisne$/i,'2016-12-31',/^marne$/i],
        ['pont-farcy',[-1.02994414,48.94107030],'2017-12-31',/^calvados$/i,'2018-01-01',/^manche$/i],
        ['chillan',[-72.1034,-36.6063],'2018-09-05',/bio.?b[ií]o/i,'2018-09-06',/[ñn]uble/i],
        ['neiva',[-75.2809,2.9273],'1910-04-30',/neiva/i,'1910-05-01',/huila/i],
        ['mato-grosso',[-56.7189,-21.0698],'1943-09-30',/mato grosso/i,'1943-10-01',/ponta por[aã]/i],
      ];
      for(const [key,coordinate,before,prior,after,next] of transfers) {
        await safely(key+'-move',()=>move(page,coordinate,key==='mato-grosso'?7.6:9.6));
        for(const [day,name] of [[before,prior],[after,next]]) await safely(key+'-'+day,async()=>{
          await setDate(page,day);
          await place(page,day,{key,coordinate,name});
        });
      }
      await setDate(page,'1851-06-15');
      for(const [key,coordinate,name] of [
        ['basses-pyrenees',[-0.73690786,43.18141642],/basses.pyr[eé]n[eé]es/i],
        ['southern-enclave',[-0.11191842,43.27672082],/hautes.pyr[eé]n[eé]es/i],
        ['northern-enclave',[-0.07625776,43.34191414],/hautes.pyr[eé]n[eé]es/i],
      ]) await safely(key,async()=>{
        await move(page,coordinate,10.5);
        await place(page,'1851-06-15',{key,coordinate,name});
      });
      for(const day of ['1900-06-15','1914-06-15']) await safely('mato-coverage-'+day,async()=>{
        const coordinate=[-56.7189,-21.0698];
        await move(page,coordinate,7.6);
        await setDate(page,day);
        await place(page,day,{key:'mato-grosso',coordinate,name:/mato grosso/i});
      });
    }
    if(phase==='all'||phase==='places') {
      await switches(page,[true,true]);
      for(const [date,expectation] of [['1910-04-30','before'],['1910-05-01','after']]) await safely('colombia-'+date,async()=>{
        await move(page,[-76.47,3.672],7.55);
        await setDate(page,date);
        for(const item of colombia) await safely(date+'-'+item.key,()=>place(page,date,{...item,name:item[expectation]}));
      });
      for(const [date,expectation] of [['1908-10-01','before'],['1910-04-30','before'],['1910-05-01','after']]) await safely('pacific-'+date,async()=>{
        await move(page,[-77.38,3.18],7.0);
        await setDate(page,date);
        for(const item of pacific) await safely(date+'-'+item.key,()=>place(page,date,{...item,name:item[expectation]}));
      });
      await setDate(page,'1914-06-15');
      for(const item of controls1914) await safely('1914-'+item.key,async()=>{
        await move(page,item.coordinate,7.5);
        await place(page,'1914-06-15',item);
      });
    }
  } finally {
    const failedChecks=monitor.checks.filter(check=>!check.passed);
    if(monitor.stepIssues.length||failedChecks.length) process.exitCode=2;
    note('receipt',{screenshots:monitor.screenshots,consoleErrors:monitor.errors,transportFailures:monitor.failures,
      pendingVisualReview:true,stepIssues:monitor.stepIssues,failedChecks,checks:monitor.checks.length,
      responses:[...monitor.details.values()]});
    await browser.close();
  }
}
run().catch(error=>{console.error(error);process.exitCode=1;});
