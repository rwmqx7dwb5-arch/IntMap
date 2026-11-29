/* A completed answer stores its reader-facing regions. On reload, rebuild semantic
   elements and the controls whose exact dataset or route the answer referred to. */
const tags=new Set('div span b strong em i p br small details summary table caption thead tbody tr th td ul ol li a code'.split(' '));
const presentation=new Set('atlas-gis-result atlas-gis-detail atl-tablewrap atl-md-table atl-c-wrap atl-fold'.split(' '));
function captureNode(node) {
  if (node.nodeType===3) return node.textContent;
  if (node.nodeType!==1) return '';
  const children=Array.from(node.childNodes,captureNode);
  const cls=Array.from(node.classList).filter(c=>presentation.has(c));
  const control=node.matches('.atl-compute-dataset')?'dataset':node.matches('.rt-step,.atl-rstep')?'step':node.matches('.rt-alt,.atl-trip')?'alt':'';
  return {tag:node.localName,cls,children,control,ref:node.dataset.rset,si:node.dataset.si,ai:node.dataset.ai,
    dataset:node.dataset.dataset,version:node.dataset.version,href:node.localName==='a'?node.href:undefined};
}
function makeNode(data, doc, safeUrl) {
  if (typeof data==='string') return doc.createTextNode(data);
  if (!data || !Array.isArray(data.children)) return doc.createDocumentFragment();
  const control=['dataset','step','alt'].includes(data.control)?data.control:'';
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
  el.append(...data.children.map(child=>makeNode(child,doc,safeUrl)));
  return el;
}
export function captureReply(bubble, registry) {
  const body=bubble.querySelector('.atl-r-body'), ops=bubble.querySelector('.atl-r-ops');
  if (!body || !ops) return null;
  const datasets=[];
  for (const button of body.querySelectorAll('.atl-compute-dataset')) {
    const {dataset:id,version}=button.dataset, rec=registry?.get(id);
    if (!rec || rec.stale || registry.versionOf(id)!==version || datasets.some(d=>d.id===id)) continue;
    datasets.push({id,version,title:rec.title,sourceCrs:rec.sourceCrs,features:rec.features(),provenance:rec.provenance,time:rec.time,createdAt:rec.createdAt});
  }
  const maps=[...ops.querySelectorAll('.atl-mapctl')].map(row=>({kinds:row.dataset.ovls.split(','),
    names:[row.querySelector('.atl-ctl-lbl')?.textContent || '']}));
  const layers=[...ops.querySelectorAll('.atl-layer-control')].map(row=>({id:row.querySelector('[data-cb]')?.dataset.cb,label:row.querySelector('.atl-ctl-lbl')?.textContent}));
  return {body:Array.from(body.childNodes,captureNode), maps,layers,datasets,surfaces:bubble.__atlDrewSurf,unmet:bubble.__atlUnmet};
}
export function restoreReplyBody(answer, saved, safeUrl, registry) {
  if (!saved) return;
  const doc=answer.ownerDocument;
  answer.querySelector('.atl-r-body')?.replaceChildren(...saved.body.map(item=>makeNode(item,doc,safeUrl)));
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
