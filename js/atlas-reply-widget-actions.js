import { openReplyVersion } from './atlas-reply-recovery.js';

function parseData(value) {
  try { return JSON.parse(value); } catch (_) { return null; }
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

function savedControl(control) {
  const group=control.closest('[data-atl-controls]');
  const id=control.closest('[data-ctl-id]')?.dataset.ctlId;
  const rows=group && parseData(group.dataset.atlControls);
  return Array.isArray(rows) ? rows.find(entry=>entry.id===id) : undefined;
}

export function widgetCommand(control) {
  const row=savedControl(control);
  const command=row?.command ?? (row?.spec?.run || row?.spec?.command);
  if (typeof command==='string' && command) return command;
  try { return decodeURIComponent(control.dataset.run || ''); } catch (_) { return ''; }
}

export async function prepareWidgetCalls(control, calls, {registry,need}) {
  const refs=savedControl(control)?.refs || [];
  if (refs.length && !registry()) await need('gisCore');
  return bindSavedVersions(control,calls,refs,registry());
}

export async function openReplyBoard(button, {registry,need,board,L,changed}) {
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
