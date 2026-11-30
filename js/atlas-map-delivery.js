/* The selected result owns its map version. The renderer reports visibility for that same selection. */

export function mapTargets(drawn) {
  const sources = new Set(), objects = new Map();
  for (const row of drawn) {
    for (const source of row.surfaces || []) {
      sources.add(source);
      const ids = row.objects?.[source];
      if (!ids?.length) continue;
      const set = objects.get(source) || new Set();
      for (const id of ids) set.add(String(id));
      objects.set(source, set);
    }
  }
  return { sources: [...sources], objectIds: Object.fromEntries([...objects].map(([key, ids]) => [key, [...ids]])) };
}

export function adoptedDrawings(answer) {
  const removed = new Set(answer.flatMap(result => [
    ...(result.removedObjects || []),
    ...(result.meta?.compose?.links || []).map(link => link.replaces).filter(Boolean),
  ]).map(String));
  return answer.flatMap(result => (result.drew || []).flatMap(row => {
    if (!row.objects) return [row];
    const surfaces = row.surfaces.filter(source =>
      !row.objects[source]?.length || row.objects[source].some(id => !removed.has(String(id))));
    const objects = Object.fromEntries(surfaces.filter(source => row.objects[source]).map(source => [
      source, row.objects[source].filter(id => !removed.has(String(id))),
    ]));
    return surfaces.length ? [{ ...row, surfaces, objects }] : [];
  }));
}

export function mapDeliveryOutcome(out, witness, L, adopted=[]){
  const missing=[...(witness?.bad || []).map(row=>({...row,state:'partial'})),
    ...(witness?.unconfirmed || []).map(row=>({...row,state:'unobserved'}))];
  const missingMap=out.answerMode==='map' && Array.isArray(out.deliverables) &&
    !adopted.some(row=>row.drew?.length || row.meta?.produced?.includes('map'));
  const offered=Array.isArray(out.results)?new Set(out.results.map(row=>row.deliveryId)):null;
  const unknown=offered&&Array.isArray(out.deliverables)?out.deliverables.filter(id=>!offered.has(id)):[];
  if(!missing.length && !missingMap && !unknown.length) return out;
  const unmet=[...(out.unmet || [])];
  if(unknown.length){
    const i=unmet.findIndex(item=>item.mode==='delivery');
    const item={...unmet[i],mode:'delivery',state:'failed',need:L('Selected result unavailable','採用先を確認できない成果')+' · '+unknown.join(', ')};
    if(i<0) unmet.push(item);
    else unmet[i]=item;
  }
  if(missingMap){
    const i=unmet.findIndex(item=>item.mode==='map' && !item.need);
    const requested={...unmet[i],mode:'map',state:'failed',need:L('Requested map','依頼された地図')};
    if(i>=0) unmet[i]=requested;
    else if(!unmet.some(item=>item.need===requested.need)) unmet.push(requested);
  }
  for (const row of missing) {
    const ids = [...new Set([...(row.objects?.outside || []),...(row.objects?.covered || []),...(row.objects?.unconfirmed || [])])];
    const need = L('Screen visibility', '画面上の表示') + ' · ' + row.name + (ids.length ? ' (' + ids.join(', ') + ')' : '');
    if (!unmet.some(item => item.need === need)) unmet.push({mode:'map', state:row.state, need});
  }
  return {...out, mapDrawn:missingMap?false:out.mapDrawn, produced:missingMap?out.produced?.filter(kind=>kind!=='map'):out.produced,
    completion:out.completion==='complete'?'partial':out.completion,
    unmet, verificationPending:!!missing.length || !!out.verificationPending};
}

export function answerForTarget(replies, owner, target) {
  if (!target) return null;
  return [...(replies || [])].findLast(reply => {
    const checkpoint = reply.__atlCheckpoint;
    return checkpoint?.owner === owner && ((target.turn != null && String(target.turn) === reply.dataset?.turn) || (target.ids?.length &&
      target.ids.some(id => checkpoint.mapObjectIds?.includes(id) ?? (checkpoint.mapReceipts || []).some(([, receipt]) => receipt?.objectIds?.includes(id)))));
  })?.__atlCheckpoint || null;
}
