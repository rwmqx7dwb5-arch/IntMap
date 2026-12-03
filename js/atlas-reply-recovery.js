/* A completed answer stores its reader-facing regions. On reload, rebuild semantic
   elements and the controls whose exact dataset or route the answer referred to. */
import { captureCards, restoreCards } from './atlas-entity-cards.js';
import { makeAtlasAnswerRender } from './atlas-answer-render.js';
import { controlRows, viewBlockHtml } from './atlas-cap-ui.js';
import { boardHtml } from './atlas-ui-spec.js';

const tags=new Set('div section span b strong em i p br small details summary table caption thead tbody tr th td ul ol li a code pre h1 h2 h3 h4 h5 h6 blockquote'.split(' '));
const presentation=new Set('atlas-gis-result atlas-gis-detail atl-tablewrap atl-md-table atl-c-wrap atl-fold atl-geo-ref atl-geo-n atl-cmp-l atl-cmp-rels atl-cmp-rel atl-cmp-arr atl-ui atl-ui-t atl-ui-b atl-ui-bt'.split(' '));
const {renderAnswerSnapshot}=makeAtlasAnswerRender();
const fileIds = root => [...root.querySelectorAll('button[data-atl-file]')].map(node=>node.dataset.atlFile);
const fileMaker = () => import('./atlas-file-make.js').then(m=>m.atlasFileOnce());

const savedAttachments=new WeakMap(), replyInputs=new WeakMap(), mapBodies=new WeakMap();
const gisRecovery=()=>import('./gis-recovery.js');
const sessionRecovery=()=>import('./session-recovery.js');
const versionKey=({id,version})=>JSON.stringify([id,version]);

export function createReplyRecovery() {
  const mapCache=makeReplyMapCache();
  return {captureReply,restoreReplyBody,restoreReplyAssets,restoreDatasets,restoreReplyGisDrawing,resolveReplyDataset,
    restoreMaps:(saved,kinds)=>restoreReplyMaps(saved,mapCache,kinds),replyMapIsStored,runReplyAssetAction,
    showReplyRecovery,releaseReplyFiles,prepareReplyAssets,watchDatasets,mountAttachmentRefs,replyWidgetState,openReplyBoard,prepareWidgetCalls};
}

function attachmentLabel(rec, file) {
  return {name:rec.name,kind:rec.kind,mime:rec.mime,external:rec.external,originalName:file?.name,
    attachmentSource:rec.attachmentSource,textLength:rec.text?.length ?? rec.textLength};
}

async function readAttachmentMetadata(ref) {
  const {readRecoveryAsset,recoveryTiming}=await sessionRecovery();
  const startRead=performance.now(), payload=await readRecoveryAsset(ref);
  if (!payload) return null;
  const json=await payload.text(), startJson=performance.now();
  recoveryTiming('attachment-read',startRead);
  try { return JSON.parse(json); }
  catch (_) { return null; }
  finally { recoveryTiming('attachment-json',startJson); }
}

async function readOriginalAttachment(ref, file) {
  const {readRecoveryAsset,recoveryTiming}=await sessionRecovery();
  const start=performance.now(), blob=await readRecoveryAsset(ref,file.type);
  recoveryTiming('attachment-original-read',start);
  return blob ? new File([blob],file.name,file) : null;
}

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
    const label=rec.kind ? attachmentLabel(rec,stored.file) : undefined;
    rows.push({...row,ref,original:original ?? (stored.file ? null : undefined),file:stored.file,label});
  }
  return {...snapshot,rows};
}

export async function restoreAttachmentRefs(saved) {
  if (!saved?.rows?.length) return null;
  const rows=await Promise.all(attachmentRows(saved).map(async ({id,turn,version,read})=>{
    const rec=await read(true);
    return rec && {id,turn,version,rec};
  }));
  return {...saved,rows:rows.filter(Boolean)};
}

// The ledger keeps labels and encrypted references. Body reads are shared only
// while a caller is opening that version; reopening never depends on heap state.
function attachmentRows(saved, replace=false) {
  const preferred=new Map(), descriptors=new Map(), rows=[];
  const identity=row=>row.version ?? row.id;
  for (const row of saved.rows) {
    if (!row.ref?.id) continue;
    const prior=preferred.get(identity(row));
    if (!prior || (!prior.original && row.original)) preferred.set(identity(row),row);
  }
  for (const row of saved.rows) {
    const {id,turn,version}=row, key=identity(row);
    const {ref,original,file,label}=preferred.get(key) || {};
    if (!ref?.id || replace && file && !original) continue;
    if (!descriptors.has(key)) descriptors.set(key,attachmentReader({ref,original,file,label}));
    rows.push({id,turn,version,...descriptors.get(key)});
  }
  return rows;
}

function attachmentReader({ref,original,file,label}) {
  const rec={name:'',...label,originalName:file?.name ?? label?.originalName};
  const stored={ref:Promise.resolve(ref),file};
  if (original && file) stored.original=Promise.resolve(original);
  savedAttachments.set(rec,stored);
  let pending, originalPending;
  const metadata=()=>pending ||= readAttachmentMetadata(ref).finally(()=>{ pending=undefined; });
  const read=withOriginal=>{
    if (!withOriginal || !original || !file) return metadata();
    return originalPending ||= Promise.all([metadata(),readOriginalAttachment(original,file)]).then(([data,source])=>{
      if (!data) return null;
      const result={...data};
      if (source) Object.defineProperty(result,'originalFile',{value:source});
      return result;
    }).finally(()=>{ originalPending=undefined; });
  };
  const describe=data=>{ if (data && !rec.kind) Object.assign(rec,attachmentLabel(data,file)); };
  return {rec,hasOriginal:!!(original && file),describe:()=>metadata().then(describe),read:async withOriginal=>{
    const data=await read(withOriginal);
    if (data) { describe(data); savedAttachments.set(data,stored); }
    return data;
  }};
}

export function mountAttachmentRefs(saved, ledger, {replace=false}={}) {
  if (saved?.rows?.length) ledger.restore({...saved,rows:attachmentRows(saved,replace)},{replace});
}

function releaseReplyFiles(bubble) {
  const ids=fileIds(bubble);
  if (ids.length) void fileMaker().then(m=>m.release(ids.filter(id=>
    ![...bubble.ownerDocument.querySelectorAll('button[data-atl-file]')].some(node=>node.dataset.atlFile===id))));
}
async function restoreReplyAssets(saved, needChart) {
  if (saved?.files?.length) (await fileMaker()).restore(saved.files);
  if (saved?.charts) await needChart();
}

function showReplyRecovery(target, state, L, retry) {
  let region=target.querySelector('.atl-recovery-status');
  if (!state) { region?.remove(); return; }
  if (!region) {
    region=target.ownerDocument.createElement('div');
    region.className='atl-recovery-status';
    region.setAttribute('role','status');
    target.append(region);
  }
  region.textContent=state==='saved' ? L('Results saved in this tab','このタブに成果を保存しました')
    : state==='saving' ? L('Saving results…','成果を保存しています…')
    : state==='partial' ? L('Some results could not be saved','一部の成果を保存できませんでした')
    : L('Could not save results in this tab','このタブに成果を保存できませんでした');
  if (retry) {
    const button=target.ownerDocument.createElement('button');
    button.type='button';
    button.className='atl-chip';
    button.textContent=L('Retry saving','保存を再試行');
    button.onclick=retry;
    region.append(' ',button);
  }
}

async function runReplyAssetAction(control, run, L) {
  if (control.hasAttribute('aria-busy')) return;
  control.setAttribute('aria-busy','true');
  const row=control.closest('.atl-mapctl');
  row.querySelector('.atl-map-read-error')?.remove();
  let ok=false;
  try { ok=await run(); } catch (_) { /* Show a storage or rendering failure at the affected control. */ }
  finally { control.removeAttribute('aria-busy'); }
  if (!ok && row.isConnected) {
    const status=row.ownerDocument.createElement('span');
    status.className='atl-map-read-error';
    status.setAttribute('role','status');
    status.textContent=L('Saved map could not be shown','保存した地図を表示できませんでした');
    row.append(status);
  }
}
function parseData(value) {
  try { return JSON.parse(value); } catch (_) { return null; }
}

function readWidgets(node) {
  const rows=parseData(node.dataset.atlControls);
  if (!Array.isArray(rows)) return [];
  const selected=new Map([...node.querySelectorAll('[data-confirmed][data-ctl-id]')].map(el=>
    [el.dataset.ctlId,el.dataset.confirmed===''?null:Number(el.dataset.confirmed)]));
  return rows.map(row=>selected.has(row.id)?{...row,selected:selected.get(row.id)}:row);
}

function replyWidgetState(answer) {
  const controls=Object.fromEntries([...answer.querySelectorAll('[data-atl-controls]')].flatMap(readWidgets)
    .filter(row=>row.selected!==undefined).map(row=>[row.id,row.selected]));
  const boards=Object.fromEntries([...answer.querySelectorAll('[data-atl-board]')].map(button=>parseData(button.dataset.atlBoard))
    .filter(board=>board?.state).map(board=>[board.key,board.state]));
  return {controls,boards};
}

function captureNode(node) {
  if (node.nodeType===3) return node.textContent;
  if (node.nodeType!==1) return '';
  if (node.matches('[data-atl-job]')) return {job:node.dataset.atlJob,label:node.textContent};
  if (node.dataset.atlStructured) return {structured:parseData(node.dataset.atlStructured)};
  if (node.dataset.atlControls) return {controls:readWidgets(node)};
  if (node.dataset.atlViewBlock) return {viewBlock:parseData(node.dataset.atlViewBlock)};
  if (node.matches('.atl-ui-bd')) {
    const board=parseData(node.querySelector('[data-atl-board]')?.dataset.atlBoard);
    if (board) return {board};
  }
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
    ...(cls.includes('atl-ui') && {label:node.getAttribute('aria-label')}),
    ...(cls.includes('atl-ui-b') && {kind:node.dataset.kind}),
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
  const ui=cardOptions?.ui;
  if (data?.chart || ui && (data?.structured || data?.controls || data?.viewBlock || data?.board)) {
    const state=cardOptions?.widgetState;
    let html='';
    if (data.chart) {
      const result=renderChart?.(data.chart);
      if (result?.ok) html=result.html;
    } else if (data.structured) html=renderAnswerSnapshot(data.structured,ui);
    else if (data.controls) {
      const rows=data.controls.map(row=>Object.hasOwn(state?.controls || {},row.id)?{...row,selected:state.controls[row.id]}:row);
      const rendered=controlRows(rows.map(row=>row.spec),ui,{rows});
      html=rendered.html+rendered.problems.map(problem=>'<div class="atl-ctl-why">'+ui.esc(problem.why)+'</div>').join('');
    } else if (data.viewBlock) html=viewBlockHtml(data.viewBlock,ui);
    else {
      const board=data.board;
      html=boardHtml({...board,state:state?.boards?.[board.key] ?? board.state},ui);
    }
    const template=doc.createElement('template');
    template.innerHTML=html;
    return template.content;
  }
  if (!data || !Array.isArray(data.children)) return doc.createDocumentFragment();
  const control=['dataset','step','alt','file'].includes(data.control)?data.control:'';
  const el=doc.createElement(control==='alt'?'div':control?'button':tags.has(data.tag)?data.tag:'span');
  for (const c of data.cls||[]) if (presentation.has(c)) el.classList.add(c);
  if (data.label && el.classList.contains('atl-ui')) el.setAttribute('aria-label',data.label);
  if (data.kind && el.classList.contains('atl-ui-b')) el.dataset.kind=data.kind;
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
  const widgetRefs=[...body.querySelectorAll('[data-atl-controls]')].flatMap(readWidgets).flatMap(row=>row.refs || [])
    .concat([...body.querySelectorAll('[data-atl-board]')].flatMap(button=>parseData(button.dataset.atlBoard)?.refs || []));
  const refs=[...inputDatasets,...gisDraws,...widgetRefs,...[...body.querySelectorAll('.atl-compute-dataset')].map(button=>({id:button.dataset.dataset,version:button.dataset.version}))];
  const datasets=[...new Map(refs.filter(ref=>ref?.id && ref.version).map(ref=>[versionKey(ref),{id:ref.id,version:ref.version}])).values()];
  const records=new Map(datasets.map(ref=>[versionKey(ref),registry?.versionOf(ref.id)===ref.version?registry.get(ref.id):null]));
  const maps=[...ops.querySelectorAll('.atl-mapctl')].map(row=>({kinds:row.dataset.ovls.split(','),
    names:[row.querySelector('.atl-ctl-lbl')?.textContent || ''], on:row.querySelector('.atl-map-toggle')?.classList.contains('on')}));
  const layers=[...ops.querySelectorAll('.atl-layer-control')].map(row=>({id:row.querySelector('[data-cb]')?.dataset.cb,label:row.querySelector('.atl-ctl-lbl')?.textContent}));
  const saved={body:Array.from(body.childNodes,captureNode), maps,layers,datasets,surfaces:bubble.__atlDrewSurf,unmet:bubble.__atlUnmet,
    geo:bubble.__atlGeoRefs, view:bubble.__viewSnap, visibility:bubble.__atlMapVisibility, hiddenFigures:[...(bubble.__atlHiddenFigures || [])], charts:!!body.querySelector('figure[data-atl-chart]'),
    jobs:[...new Set([...body.querySelectorAll('[data-atl-job]')].map(el=>el.dataset.atlJob))],
    ...(gisDraws.length && {gisDraws})};
  const overlays=new Map(Object.entries(bubble.__ovlSnap || {}).map(([kind,{sources,...view}])=>
    [kind,{view,pending:{...sources},refs:{}}]));
  if (records.size || overlays.size) replyInputs.set(saved,{records,overlays});
  return saved;
}
export function restoreReplyBody(answer, saved, safeUrl, registry, renderChart, cardOptions) {
  if (!saved) return;
  const doc=answer.ownerDocument;
  const options={...cardOptions,widgetState:saved.widgetState};
  answer.querySelector('.atl-r-body')?.replaceChildren(...(saved.body || []).map(item=>makeNode(item,doc,safeUrl,renderChart,options)));
  answer.__atlSavedDatasets=saved.datasets;
  for (const button of answer.querySelectorAll('.atl-compute-dataset')) {
    const {dataset:id,version}=button.dataset;
    const live=registry?.versionOf(id)===version && !registry.get(id)?.stale;
    button.disabled=!live && !saved.datasets?.some(ref=>ref.id===id && ref.version===version && (ref.body || ref.features));
  }
}
export async function saveReplyData(saved, previous, current) {
  const input=replyInputs.get(saved);
  const reused=new Map((previous?.datasets || []).filter(ref=>ref.body || ref.features).map(ref=>[versionKey(ref),ref]));
  for (const [index, ref] of saved.datasets.entries()) {
    if (!current()) return false;
    const key=versionKey(ref);
    if (ref.body || ref.features) { input?.records.delete(key); continue; }
    const record=input?.records.get(key) || replyInputs.get(previous)?.records.get(key);
    let stored=reused.get(key);
    try {
      if (!stored && record && !record.stale) stored=await (await gisRecovery()).saveDatasetVersion(record,ref.version);
    } catch (_) { /* other versions still save */ }
    if (stored) {
      saved.datasets[index]=stored;
      input?.records.delete(key);
    } else if (record) input?.records.set(key,record);
  }
  const overlays=input?.overlays;
  for (const [kind, {view,pending,refs}] of overlays || []) {
    for (const [id,data] of Object.entries(pending)) {
      if (!current()) return false;
      const storedByGis=saved.gisDraws?.some(drawing=>drawing.source===id && saved.datasets.some(ref=>
        ref.id===drawing.id && ref.version===drawing.version && (ref.body || ref.features)));
      if (storedByGis) { delete pending[id]; continue; }
      const ref=await saveMapBody(data);
      if (ref) {
        refs[id]=ref;
        delete pending[id];
      }
    }
    const complete=!Object.keys(pending).length;
    if (complete || !previous?.overlays?.[kind]) (saved.overlays ||= {})[kind]={...view,sources:{...refs}};
    if (complete) overlays.delete(kind);
  }
  if (!input?.records.size && !overlays?.size) replyInputs.delete(saved);
  return !overlays?.size && saved.datasets.every(ref=>ref.body || ref.features);
}

function replyMapIsStored(saved, kind) {
  return !!saved?.overlays?.[kind] && !replyInputs.get(saved)?.overlays.has(kind);
}

function hasReplyData(saved) {
  return !!(saved?.datasets?.length || replyInputs.get(saved)?.overlays.size || Object.keys(saved?.overlays || {}).length);
}

function prepareReplyAssets(bubble,saved,prior,{current,attachments,downloads}) {
  const {checkpoint,delivered}=saved;
  if (prior?.attachments) saved.attachments=prior.attachments;
  if (prior?.checkpoint?.downloads && checkpoint) saved.checkpoint={...checkpoint,downloads:prior.checkpoint.downloads};
  if (delivered) {
    const versions=new Map((prior?.delivered?.datasets || []).filter(ref=>ref.body || ref.features).map(ref=>[versionKey(ref),ref]));
    delivered.datasets=delivered.datasets.map(ref=>versions.get(versionKey(ref)) || ref);
    if (prior?.delivered?.overlays) delivered.overlays={...prior.delivered.overlays};
    if (prior?.delivered?.files) delivered.files=prior.delivered.files;
  }
  const ids=[...new Set([...(checkpoint?.attachmentIds || []),...(checkpoint?.imageAttachmentIds || [])])];
  const buttons=[...new Set(fileIds(bubble))], files=[...new Set(checkpoint?.fileIds || [])], data=hasReplyData(delivered);
  if (!data && !buttons.length && !ids.length && !files.length) return null;
  return async()=>{
    const start=performance.now(), writes=[];
    if (data) writes.push(saveReplyData(delivered,prior?.delivered,current));
    if (delivered && buttons.length) writes.push(fileMaker().then(m=>m.checkpoint(buttons)).then(rows=>{
      delivered.files=selectedAssets(buttons,delivered.files,rows);
      return delivered.files.length===buttons.length;
    }));
    if (ids.length) writes.push(saveAttachmentRefs(attachments.checkpoint(ids)).then(snapshot=>{
      const complete=(saved.attachments?.rows || []).filter(row=>row.original);
      const rows=selectedAssets(ids,saved.attachments?.rows,snapshot.rows,complete, snapshot.rows.filter(row=>row.original));
      saved.attachments={...snapshot,rows};
      return rows.length===ids.length && rows.every(row=>!row.file || row.original);
    }));
    if (files.length) writes.push(downloads.fileCheckpoint(files).then(rows=>{
      const kept=selectedAssets(files,saved.checkpoint?.downloads,rows);
      saved.checkpoint={...saved.checkpoint,downloads:kept};
      return kept.length===files.length;
    }));
    const results=await Promise.allSettled(writes);
    (await sessionRecovery()).recoveryTiming('answer-assets-save',start);
    const complete=(!buttons.length || delivered) && results.every(result=>result.status==='fulfilled'&&result.value);
    return complete?'saved':'partial';
  };
}

function selectedAssets(ids,...versions) {
  const byId=new Map(versions.flatMap(rows=>(rows || []).map(row=>[row.id,row])));
  return ids.flatMap(id=>byId.has(id)?[byId.get(id)]:[]);
}

function saveMapBody(data) {
  let written=mapBodies.get(data);
  if (!written) {
    written=(async()=>{
      try {
        const {writeRecoveryAsset,recoveryTiming}=await sessionRecovery();
        const start=performance.now(), blob=new Blob([JSON.stringify(data)]);
        recoveryTiming('map-serialize',start);
        const ref=await writeRecoveryAsset(blob);
        return ref && {...ref,bytes:blob.size};
      }
      catch (_) { return null; }
    })();
    mapBodies.set(data,written);
    void written.then(ref=>{ if (!ref && mapBodies.get(data)===written) mapBodies.delete(data); });
  }
  return written;
}

// Keep only small idle bodies, using actual serialized bytes. Visible drawing
// owners hold their own geometry and the byte budget applies to the idle cache.
function makeReplyMapCache(budget=512*1024) {
  const pending=new Map(), idle=new Map();
  let bytes=0;
  return {
    read(ref,load) {
      const retained=idle.get(ref.id);
      if (retained) {
        idle.delete(ref.id);
        idle.set(ref.id,retained);
        return retained.data;
      }
      if (!pending.has(ref.id)) pending.set(ref.id,load().then(result=>{
        if (!result) return null;
        if (result.bytes<=budget) {
          for (const [id,older] of idle) {
            if (bytes+result.bytes<=budget) break;
            idle.delete(id);
            bytes-=older.bytes;
          }
          idle.set(ref.id,result);
          bytes+=result.bytes;
        }
        return result.data;
      }).finally(()=>pending.delete(ref.id)));
      return pending.get(ref.id);
    },
  };
}

async function restoreReplyMaps(saved, bodies, kinds) {
  if (!saved?.overlays) return null;
  const {readRecoveryAsset,recoveryTiming}=await sessionRecovery();
  const omitted=new Set(saved.superseded), overlays={};
  for (const [kind,snapshot] of Object.entries(saved.overlays)) {
    if (kinds && !kinds.includes(kind)) continue;
    const sources={};
    for (const [source,ref] of Object.entries(snapshot.sources || {})) {
      const data=await bodies.read(ref,async()=>{
        const blob=await readRecoveryAsset(ref);
        try {
          if (!blob) return null;
          const json=await blob.text(), start=performance.now();
          const data=JSON.parse(json);
          recoveryTiming('map-json',start);
          if(data) mapBodies.set(data,Promise.resolve(ref));
          return {data,bytes:blob.size};
        } catch (_) { return null; }
      });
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

async function resolveReplyDataset(button, registry) {
  const {dataset:id,version}=button.dataset;
  if (registry?.versionOf(id)===version && !registry.get(id)?.stale) return {id,version};
  const ref=button.closest('.atl-b')?.__atlSavedDatasets?.find(entry=>entry.id===id && entry.version===version);
  if (!ref || !registry) return null;
  try { return await openReplyVersion(ref,registry); } catch (_) { return null; }
}

async function bindSavedVersions(control, value, refs, registry) {
  if (!refs.length) return value;
  const used=new Set();
  function visit(item, mapping) {
    if (typeof item==='string') { used.add(item); return mapping?.get(item) ?? item; }
    if (Array.isArray(item)) return item.map(entry=>visit(entry,mapping));
    if (item && typeof item==='object') return Object.fromEntries(Object.entries(item).map(([key,entry])=>[key,visit(entry,mapping)]));
    return item;
  }
  visit(value);
  const replacements=new Map();
  for (const ref of refs) {
    if (!used.has(ref.id)) continue;
    if (!registry) return null;
    const saved=control.closest('.atl-b')?.__atlSavedDatasets?.find(entry=>entry.id===ref.id && entry.version===ref.version);
    const resolved=await openReplyVersion(saved || ref,registry);
    if (!resolved) return null;
    replacements.set(ref.id,resolved.id);
  }
  return visit(value,replacements);
}

async function prepareWidgetCalls(control, calls, {registry,need}) {
  const group=control.closest('[data-atl-controls]');
  const id=control.closest('[data-ctl-id]')?.dataset.ctlId;
  const row=group && readWidgets(group).find(entry=>entry.id===id);
  const refs=row?.refs || [];
  if (refs.length && !registry()) await need('gisCore');
  return bindSavedVersions(control,calls,refs,registry());
}

async function openReplyBoard(button, {registry,need,board,L,changed}) {
  if (button.disabled) return;
  button.disabled=true;
  const row=button.closest('.atl-ui-bd'), definition=parseData(button.dataset.atlBoard);
  row?.querySelector('.atl-ctl-why')?.remove();
  try {
    await need('board');
    if (!definition) return board()?.openStaged(button.dataset.bd);
    if (definition.refs?.length && !registry()) await need('gisCore');
    const spec=await bindSavedVersions(button,definition.spec,definition.refs || [],registry());
    const result=spec && board()?.open(spec,{id:'bd-'+definition.key,state:definition.state,onState:state=>{
      definition.state=state;
      button.dataset.atlBoard=JSON.stringify(definition);
      changed();
    }});
    if (result?.ok) return result;
  } catch (_) { /* Report that this version of the workspace could not be read. */ }
  finally { button.disabled=false; }
  if (row) {
    const status=row.ownerDocument.createElement('div');
    status.className='atl-ctl-why';
    status.setAttribute('role','status');
    status.textContent=L('Could not open this saved workspace','保存したワークスペースを開けませんでした');
    row.append(status);
  }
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
