/* A completed answer stores its reader-facing regions. On reload, rebuild semantic
   elements and the controls whose exact dataset or route the answer referred to. */
import { captureCards, restoreCards } from './atlas-entity-cards.js';

const tags=new Set('div span b strong em i p br small details summary table caption thead tbody tr th td ul ol li a code'.split(' '));
const presentation=new Set('atlas-gis-result atlas-gis-detail atl-tablewrap atl-md-table atl-c-wrap atl-fold atl-geo-ref atl-geo-n atl-cmp-l atl-cmp-rels atl-cmp-rel atl-cmp-arr'.split(' '));
const fileIds = root => [...root.querySelectorAll('button[data-atl-file]')].map(node=>node.dataset.atlFile);
const fileMaker = () => import('./atlas-file-make.js').then(m=>m.atlasFileOnce());

const savedAttachments=new WeakMap(), replyInputs=new WeakMap(), mapBodies=new WeakMap();
const gisRecovery=()=>import('./gis-recovery.js');
const sessionRecovery=()=>import('./session-recovery.js');
const versionKey=({id,version})=>JSON.stringify([id,version]);

function saveAttachmentPart(stored, key, write) {
  // Share a pending write. Only a durable part prevents a later attempt.
  return stored[key] ||= Promise.resolve().then(write).catch(()=>null).then(ref=>{
    if (!ref) delete stored[key];
    return ref;
  });
}

export async function saveAttachmentRefs(snapshot) {
  const {writeRecoveryAsset}=await sessionRecovery();
  const rows=[];
  for (const {rec,...row} of snapshot.rows) {
    let stored=savedAttachments.get(rec);
    if (!stored) savedAttachments.set(rec,stored={});
    const ref=await saveAttachmentPart(stored,'ref',()=>writeRecoveryAsset(new Blob([JSON.stringify({
      ...rec,originalFile:undefined,attachmentSource:rec.attachmentSource,
    })])));
    if (!ref) continue;
    const f=rec.originalFile;
    if (f) stored.file ??= {name:f.name,type:f.type,lastModified:f.lastModified};
    const original=f ? await saveAttachmentPart(stored,'original',()=>writeRecoveryAsset(f)) : await stored.original;
    rows.push({...row,ref,original:original ?? (stored.file ? null : undefined),file:stored.file});
  }
  return {...snapshot,rows};
}

export async function restoreAttachmentRefs(saved) {
  if (!saved?.rows?.length) return null;
  const {readRecoveryAsset}=await sessionRecovery();
  const byVersion=new Map(), rows=[];
  for (const {id,turn,version,ref,original,file} of saved.rows) {
    let rec=byVersion.get(version);
    if (!rec) {
      const payload=await readRecoveryAsset(ref);
      if (!payload) continue;
      try { rec=JSON.parse(await payload.text()); } catch (_) { continue; }
      byVersion.set(version,rec);
      savedAttachments.set(rec,{ref:Promise.resolve(ref),file});
    }
    if (original && file && !rec.originalFile) {
      const stored=savedAttachments.get(rec);
      const blob=await readRecoveryAsset(original,file.type);
      if (blob) Object.defineProperty(rec,'originalFile',{value:new File([blob],file.name,file)});
      if (blob || !stored.original) {
        stored.original=Promise.resolve(original);
        stored.file=file;
      }
    }
    rows.push({id,turn,version,rec});
  }
  return {...saved,rows};
}

export async function replyFiles(bubble) {
  const ids=fileIds(bubble);
  return ids.length ? (await fileMaker()).checkpoint(ids) : [];
}
export function releaseReplyFiles(bubble) {
  const ids=fileIds(bubble);
  if (ids.length) void fileMaker().then(m=>m.release(ids.filter(id=>
    ![...bubble.ownerDocument.querySelectorAll('button[data-atl-file]')].some(node=>node.dataset.atlFile===id))));
}
export async function restoreReplyAssets(saved, needChart) {
  if (saved?.files?.length) (await fileMaker()).restore(saved.files);
  if (saved?.charts) await needChart();
}
function captureNode(node) {
  if (node.nodeType===3) return node.textContent;
  if (node.nodeType!==1) return '';
  if (node.matches('[data-atl-job]')) return {job:node.dataset.atlJob,label:node.textContent};
  if (node.matches('figure[data-atl-chart]')) {
    try { return { chart:JSON.parse(node.dataset.atlChart) }; } catch (_) {}
  }
  if (node.matches('.atl-ent-l')) return {cards:captureCards(node)};
  const children=Array.from(node.childNodes,captureNode);
  const cls=Array.from(node.classList).filter(c=>presentation.has(c));
  const control=node.matches('.atl-compute-dataset')?'dataset':node.matches('.rt-step,.atl-rstep')?'step':node.matches('.rt-alt,.atl-trip')?'alt':node.matches('button[data-atl-file]')?'file':'';
  return {tag:node.localName,cls,children,control,ref:node.dataset.rset,si:node.dataset.si,ai:node.dataset.ai,
    dataset:node.dataset.dataset,version:node.dataset.version,href:node.localName==='a'?node.href:undefined,
    geo:node.dataset.geo, geoTab:node.getAttribute('tabindex')==='0', file:node.dataset.atlFile, how:node.dataset.atlHow,
    style:control==='file' ? { color:node.style.color, background:node.style.background, padding:node.style.padding, border:node.style.border,
      fontSize:node.style.fontSize, borderRadius:node.style.borderRadius,cursor:node.style.cursor } : undefined };
}
function makeNode(data, doc, safeUrl, renderChart, cardOptions) {
  if (Array.isArray(data?.cards) && cardOptions) return restoreCards(data.cards,doc,cardOptions);
  if (typeof data==='string') return doc.createTextNode(data);
  if (data?.job && typeof data.job==='string') {
    const shell=doc.createElement('div');
    shell.className='atl-job'; shell.dataset.atlJob=data.job; shell.textContent=data.label || '';
    return shell;
  }
  if (data?.chart) {
    const result=renderChart?.(data.chart);
    const template=doc.createElement('template');
    if (result?.ok) template.innerHTML=result.html;
    return template.content;
  }
  if (!data || !Array.isArray(data.children)) return doc.createDocumentFragment();
  const control=['dataset','step','alt','file'].includes(data.control)?data.control:'';
  const el=doc.createElement(control==='alt'?'div':control?'button':tags.has(data.tag)?data.tag:'span');
  for (const c of data.cls||[]) if (presentation.has(c)) el.classList.add(c);
  if (el.localName==='a') {
    const url=safeUrl(data.href);
    if (url) { el.href=url; el.target='_blank'; el.rel='noopener'; }
  }
  if (data.ref) el.dataset.rset=data.ref;
  if (control==='dataset') { el.type='button'; el.className='atl-chip atl-compute-dataset'; el.dataset.dataset=data.dataset; el.dataset.version=data.version; }
  if (control==='step' && /^\d+$/.test(data.si)) { el.type='button'; el.className='rt-step'; el.dataset.si=data.si; }
  if (control==='alt' && /^\d+$/.test(data.ai)) { el.className='rt-alt'; el.dataset.ai=data.ai; }
  if (typeof data.geo==='string') {
    el.dataset.geo=data.geo;
    if (data.geoTab) { el.role='button'; el.tabIndex=0; }
  }
  if (control==='file' && typeof data.file==='string' && ['save','open'].includes(data.how)) {
    el.type='button'; el.dataset.atlFile=data.file; el.dataset.atlHow=data.how;
    for (const key of ['color','background','padding','border','fontSize','borderRadius','cursor']) {
      if (typeof data.style?.[key]==='string' && !/url\s*\(/i.test(data.style[key])) el.style[key]=data.style[key];
    }
  }
  el.append(...data.children.map(child=>makeNode(child,doc,safeUrl,renderChart,cardOptions)));
  return el;
}
export function captureReply(bubble, registry, inputDatasets=[], results=[]) {
  const body=bubble.querySelector('.atl-r-body'), ops=bubble.querySelector('.atl-r-ops');
  if (!body || !ops) return null;
  const gisDraws=[];
  for (const {act,meta} of results) {
    const gis=meta?.gis;
    const ref=gis?.drawn && gis.sid && meta.datasetsRead?.find(item=>item.ok && item.id===gis.dataset && item.version);
    if (ref) gisDraws.push({id:ref.id,version:ref.version,source:gis.sid,band:act?.band,spec:act?.spec});
  }
  const refs=[...inputDatasets,...gisDraws,...[...body.querySelectorAll('.atl-compute-dataset')].map(button=>({id:button.dataset.dataset,version:button.dataset.version}))];
  const datasets=[...new Map(refs.filter(ref=>ref?.id && ref.version).map(ref=>[versionKey(ref),{id:ref.id,version:ref.version}])).values()];
  const records=new Map(datasets.map(ref=>[versionKey(ref),registry?.versionOf(ref.id)===ref.version?registry.get(ref.id):null]));
  const maps=[...ops.querySelectorAll('.atl-mapctl')].map(row=>({kinds:row.dataset.ovls.split(','),
    names:[row.querySelector('.atl-ctl-lbl')?.textContent || ''], on:row.querySelector('.atl-map-toggle')?.classList.contains('on')}));
  const layers=[...ops.querySelectorAll('.atl-layer-control')].map(row=>({id:row.querySelector('[data-cb]')?.dataset.cb,label:row.querySelector('.atl-ctl-lbl')?.textContent}));
  const saved={body:Array.from(body.childNodes,captureNode), maps,layers,datasets,surfaces:bubble.__atlDrewSurf,unmet:bubble.__atlUnmet,
    geo:bubble.__atlGeoRefs, visibility:bubble.__atlMapVisibility, hiddenFigures:[...(bubble.__atlHiddenFigures || [])], charts:!!body.querySelector('figure[data-atl-chart]'),
    jobs:[...new Set([...body.querySelectorAll('[data-atl-job]')].map(el=>el.dataset.atlJob))],
    ...(gisDraws.length && {gisDraws})};
  replyInputs.set(saved,{records,overlays:bubble.__ovlSnap});
  return saved;
}
export function restoreReplyBody(answer, saved, safeUrl, registry, renderChart, cardOptions) {
  if (!saved) return;
  const doc=answer.ownerDocument;
  answer.querySelector('.atl-r-body')?.replaceChildren(...(saved.body || []).map(item=>makeNode(item,doc,safeUrl,renderChart,cardOptions)));
  answer.__atlSavedDatasets=saved.datasets;
  for (const button of answer.querySelectorAll('.atl-compute-dataset')) {
    const {dataset:id,version}=button.dataset;
    const live=registry?.versionOf(id)===version && !registry.get(id)?.stale;
    button.disabled=!live && !saved.datasets?.some(ref=>ref.id===id && ref.version===version && (ref.body || ref.features));
  }
}
export async function saveReplyData(saved, previous, current) {
  const {records,overlays}=replyInputs.get(saved) || {};
  const reused=new Map((previous?.datasets || []).filter(ref=>ref.body || ref.features).map(ref=>[versionKey(ref),ref]));
  for (const [index, ref] of saved.datasets.entries()) {
    if (!current()) return;
    const existing=reused.get(versionKey(ref));
    if (existing) { saved.datasets[index]=existing; continue; }
    const record=records?.get(versionKey(ref));
    if (!record || record.stale) continue;
    try { saved.datasets[index]=await (await gisRecovery()).saveDatasetVersion(record,ref.version) || ref; } catch (_) { /* other versions still save */ }
  }
  for (const [kind, snap] of Object.entries(overlays || {})) {
    if (!current()) return;
    const {sources, ...view}=snap;
    const stored={};
    for (const [id,data] of Object.entries(sources || {})) {
      if (saved.gisDraws?.some(drawing=>drawing.source===id && saved.datasets.some(ref=>
        ref.id===drawing.id && ref.version===drawing.version && (ref.body || ref.features)))) continue;
      const ref=await saveMapBody(data);
      if (ref) stored[id]=ref;
    }
    (saved.overlays ||= {})[kind]={...view,sources:stored};
  }
}

function saveMapBody(data) {
  let written=mapBodies.get(data);
  if (!written) {
    written=(async()=>{
      try { return await (await sessionRecovery()).writeRecoveryAsset(new Blob([JSON.stringify(data)])); }
      catch (_) { return null; }
    })();
    mapBodies.set(data,written);
    void written.then(ref=>{ if (!ref && mapBodies.get(data)===written) mapBodies.delete(data); });
  }
  return written;
}

export async function restoreReplyMaps(saved, bodies=new Map()) {
  if (!saved?.overlays) return null;
  const {readRecoveryAsset}=await sessionRecovery();
  const omitted=new Set(saved.superseded), overlays={};
  for (const [kind,snapshot] of Object.entries(saved.overlays)) {
    const sources={};
    for (const [source,ref] of Object.entries(snapshot.sources || {})) {
      if (!bodies.has(ref.id)) bodies.set(ref.id,(async()=>{
        const blob=await readRecoveryAsset(ref);
        try {
          const data=blob && JSON.parse(await blob.text());
          if(data) mapBodies.set(data,Promise.resolve(ref));
          return data;
        } catch (_) { return null; }
      })());
      const data=await bodies.get(ref.id);
      if (data) {
        const features=omitted.size&&data.features?.filter(f=>!omitted.has(String(f.properties?.id ?? f.id)));
        sources[source]=features&&features.length!==data.features.length?{...data,features}:data;
      }
    }
    if (Object.keys(sources).length) overlays[kind]={...snapshot,sources};
  }
  return overlays;
}

export async function restoreDatasets(datasets, registry) {
  if (!registry) return;
  for (const ref of datasets || []) if (!registry.get(ref.id)) {
    if (Array.isArray(ref.features)) registry.add(ref);
    else if (ref.body) {
      try { await (await gisRecovery()).restoreDatasetVersion(ref,registry); } catch (_) { /* other versions still load */ }
    }
  }
}

export async function restoreReplyGisDrawing(saved, drawing, registry, draw) {
  if (!registry) return null;
  const ref=saved.datasets.find(item=>item.id===drawing.id && item.version===drawing.version);
  if (!ref) return null;
  const recovered=await openReplyVersion(ref,registry);
  if (!recovered) return null;
  const result=await draw(recovered.id,{band:drawing.band,spec:drawing.spec,fit:false});
  return result?.ok && result.sid ? result.sid : null;
}

async function openReplyVersion(ref, registry) {
  const {id,version}=ref;
  if (registry.versionOf(id)===version && !registry.get(id)?.stale) return {id,version};
  if (ref.features && !registry.get(id)) registry.add(ref);
  if (ref.body) {
    const alias=registry.get(id)?id+'@'+version:id;
    const record=await (await gisRecovery()).restoreDatasetVersion(ref,registry,{id:alias});
    if (record) return {id:record.id,version:registry.versionOf(record.id)};
  }
  return registry.versionOf(id)===version && !registry.get(id)?.stale ? {id,version} : null;
}

export async function resolveReplyDataset(button, registry) {
  const {dataset:id,version}=button.dataset;
  if (registry?.versionOf(id)===version && !registry.get(id)?.stale) return {id,version};
  const ref=button.closest('.atl-b')?.__atlSavedDatasets?.find(entry=>entry.id===id && entry.version===version);
  if (!ref || !registry) return null;
  try { return await openReplyVersion(ref,registry); } catch (_) { return null; }
}
export function watchDatasets(saved, registry, change) {
  if (!saved?.datasets?.length || !registry) return;
  return registry.subscribe((event,rec)=>{
    const at=saved.datasets.findIndex(d=>d.id===rec?.id);
    if (at<0 || event!=='remove' || saved.datasets[at].body) return;
    saved.datasets.splice(at,1);
    change();
  });
}
