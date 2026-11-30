/* A completed answer stores its reader-facing regions. On reload, rebuild semantic
   elements and the controls whose exact dataset or route the answer referred to. */
const tags=new Set('div span b strong em i p br small details summary table caption thead tbody tr th td ul ol li a code'.split(' '));
const presentation=new Set('atlas-gis-result atlas-gis-detail atl-tablewrap atl-md-table atl-c-wrap atl-fold atl-geo-ref atl-geo-n atl-cmp-l atl-cmp-rels atl-cmp-rel atl-cmp-arr'.split(' '));
const fileIds = root => [...root.querySelectorAll('button[data-atl-file]')].map(node=>node.dataset.atlFile);
const fileMaker = () => import('./atlas-file-make.js').then(m=>m.atlasFileOnce());

const savedAttachments=new WeakMap();

export async function saveAttachmentRefs(snapshot) {
  const {writeRecoveryAsset}=await import('./session-recovery.js');
  const rows=[];
  for (const {rec,...row} of snapshot.rows) {
    let stored=savedAttachments.get(rec);
    if (!stored) {
      stored=(async()=>{
        const ref=await writeRecoveryAsset(new Blob([JSON.stringify({...rec,attachmentSource:rec.attachmentSource})]));
        if (!ref) return null;
        const f=rec.originalFile;
        return {ref,original:f && await writeRecoveryAsset(f),file:f && {name:f.name,type:f.type,lastModified:f.lastModified}};
      })();
      savedAttachments.set(rec,stored);
    }
    const held=await stored;
    if (held) rows.push({...row,...held});
  }
  return {...snapshot,rows};
}

export async function restoreAttachmentRefs(saved) {
  if (!saved?.rows?.length) return null;
  const {readRecoveryAsset}=await import('./session-recovery.js');
  const byVersion=new Map(), rows=[];
  for (const {id,turn,version,ref,original,file} of saved.rows) {
    let rec=byVersion.get(version);
    if (!rec) {
      const payload=await readRecoveryAsset(ref);
      if (!payload) continue;
      try { rec=JSON.parse(await payload.text()); } catch (_) { continue; }
      if (original && file) {
        const blob=await readRecoveryAsset(original,file.type);
        if (blob) Object.defineProperty(rec,'originalFile',{value:new File([blob],file.name,file)});
      }
      byVersion.set(version,rec);
      savedAttachments.set(rec,Promise.resolve({ref,original,file}));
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
  const children=Array.from(node.childNodes,captureNode);
  const cls=Array.from(node.classList).filter(c=>presentation.has(c));
  const control=node.matches('.atl-compute-dataset')?'dataset':node.matches('.rt-step,.atl-rstep')?'step':node.matches('.rt-alt,.atl-trip')?'alt':node.matches('button[data-atl-file]')?'file':'';
  return {tag:node.localName,cls,children,control,ref:node.dataset.rset,si:node.dataset.si,ai:node.dataset.ai,
    dataset:node.dataset.dataset,version:node.dataset.version,href:node.localName==='a'?node.href:undefined,
    geo:node.dataset.geo, geoTab:node.getAttribute('tabindex')==='0', file:node.dataset.atlFile, how:node.dataset.atlHow,
    style:control==='file' ? { color:node.style.color, background:node.style.background, padding:node.style.padding, border:node.style.border,
      fontSize:node.style.fontSize, borderRadius:node.style.borderRadius,cursor:node.style.cursor } : undefined };
}
function makeNode(data, doc, safeUrl, renderChart) {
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
  el.append(...data.children.map(child=>makeNode(child,doc,safeUrl,renderChart)));
  return el;
}
export function captureReply(bubble, registry, inputDatasets=[]) {
  const body=bubble.querySelector('.atl-r-body'), ops=bubble.querySelector('.atl-r-ops');
  if (!body || !ops) return null;
  const datasets=[];
  const refs=[...inputDatasets,...[...body.querySelectorAll('.atl-compute-dataset')].map(button=>({id:button.dataset.dataset,version:button.dataset.version}))];
  for (const {id,version} of refs) {
    const rec=registry?.get(id);
    if (!rec || rec.stale || registry.versionOf(id)!==version || datasets.some(d=>d.id===id)) continue;
    datasets.push({id,version,title:rec.title,sourceCrs:rec.sourceCrs,features:rec.features(),provenance:rec.provenance,time:rec.time,createdAt:rec.createdAt});
  }
  const maps=[...ops.querySelectorAll('.atl-mapctl')].map(row=>({kinds:row.dataset.ovls.split(','),
    names:[row.querySelector('.atl-ctl-lbl')?.textContent || '']}));
  const layers=[...ops.querySelectorAll('.atl-layer-control')].map(row=>({id:row.querySelector('[data-cb]')?.dataset.cb,label:row.querySelector('.atl-ctl-lbl')?.textContent}));
  return {body:Array.from(body.childNodes,captureNode), maps,layers,datasets,surfaces:bubble.__atlDrewSurf,unmet:bubble.__atlUnmet,
    geo:bubble.__atlGeoRefs, charts:!!body.querySelector('figure[data-atl-chart]'), jobs:[...new Set([...body.querySelectorAll('[data-atl-job]')].map(el=>el.dataset.atlJob))]};
}
export function restoreReplyBody(answer, saved, safeUrl, registry, renderChart) {
  if (!saved) return;
  const doc=answer.ownerDocument;
  answer.querySelector('.atl-r-body')?.replaceChildren(...saved.body.map(item=>makeNode(item,doc,safeUrl,renderChart)));
  for (const button of answer.querySelectorAll('.atl-compute-dataset')) {
    const {dataset,version}=button.dataset;
    button.disabled=!registry?.get(dataset) || registry.get(dataset).stale || registry.versionOf(dataset)!==version;
  }
}
export function restoreDatasets(datasets, registry) {
  for (const rec of datasets || []) if (registry && !registry.get(rec.id) && Array.isArray(rec.features)) registry.add(rec);
}
export function watchDatasets(saved, registry, change) {
  if (!saved?.datasets?.length || !registry) return;
  return registry.subscribe((event,rec)=>{
    const at=saved.datasets.findIndex(d=>d.id===rec?.id);
    if (at<0 || (event!=='remove' && !rec.stale && registry.versionOf(rec.id)===saved.datasets[at].version)) return;
    saved.datasets.splice(at,1);
    change();
  });
}
