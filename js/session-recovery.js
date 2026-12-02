/* Reloads and discarded tabs resume their own work. A new link must not
   inherit recovery records, even when the browser copies the opener's storage. */
const sections = ['map', 'route', 'routeView', 'atlas', 'drawings', 'atlasView', 'atlasMemory'];
const atlasAssetSections = new Set(['atlas', 'atlasMemory']);
export const atlasWorkingMemoryKey = 'intmap.atlas.working-memory.v1';
const versions = new Map();
let removalEpoch=0;
const prefix = 'intmap_resume_';
const overflow = 'db:';
const atlasLock = 'intmap-tab-recovery:atlas:';
const atlasGraph = 2;
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const heldAtlas = new Map();
let readingAtlas;
function available() {
  try { return window.top === window && !!document.documentElement && !window.IntMapDevice?.embedded(); }
  catch (_) { return false; }
}
let database;
const resumed = (() => {
  if (!available()) return false;
  try {
    if (document.wasDiscarded || performance.getEntriesByType('navigation')[0]?.type === 'reload') return true;
    // A new tab may have a copy of its opener's sessionStorage recovery references. Only retire records whose
    // previous navigation entry still belongs to this tab's own history.
    const previous=new Set(globalThis.navigation?.entries().filter(e=>e!==globalThis.navigation.currentEntry).map(e=>e.key));
    sections.forEach(section=>{
      const key=prefix+section, raw=sessionStorage.getItem(key);
      if (!window.opener && previous.has(token(raw)?.entry)) cleanup(raw)?.catch(()=>{});
      sessionStorage.removeItem(key);
    });
    sessionStorage.removeItem(atlasWorkingMemoryKey);
  } catch (_) { /* storage can be disabled */ }
  return false;
})();

export function hasCheckpoint(section, onlyOnReload = true) {
  try { return (!onlyOnReload || resumed) && sessionStorage.getItem(prefix + section) != null; }
  catch (_) { return false; }
}
export function canResumeRecovery() { return resumed; }
export function checkpointGeneration(section) { return versions.get(section)||0; }
export function readCheckpoint(section) {
  if (!resumed) return null;
  try { return JSON.parse(sessionStorage.getItem(prefix + section) || 'null'); }
  catch (_) { return null; }
}
function db() {
  if (!database) database = new Promise((resolve,reject) => {
    const req = indexedDB.open('intmap-tab-recovery',2);
    req.onupgradeneeded = event => {
      if (event.oldVersion<1) {
        req.result.createObjectStore('records');
        req.result.createObjectStore('lastUse').createIndex('time','time');
      }
      req.result.createObjectStore('keys');
    };
    req.onsuccess = () => {
      req.result.onversionchange = () => { req.result.close(); database=null; };
      resolve(req.result);
    };
    req.onerror = () => { database=null; reject(req.error); };
  });
  return database;
}
async function record(mode, action) {
  const opened = await db();
  return new Promise((resolve,reject) => {
    const transaction = opened.transaction(['records','lastUse','keys'],mode);
    let request;
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = transaction.onerror = () => reject(transaction.error);
    try { request = action(transaction.objectStore('records'),transaction.objectStore('lastUse'),transaction.objectStore('keys')); }
    catch (err) { transaction.abort(); reject(err); }
  });
}
function token(raw) {
  try { return raw?.startsWith(overflow) ? JSON.parse(raw.slice(overflow.length)) : null; }
  catch (_) { return null; }
}
function cleanup(raw) {
  const prior=token(raw);
  if (prior) return remove(prior.id);
}
function setAtlasLock(section,id) {
  const prior=heldAtlas.get(section);
  if (prior?.id === id) return;
  prior?.release();
  heldAtlas.delete(section);
  if (!id || !globalThis.navigator?.locks) return;
  let release;
  const lifetime=new Promise(resolve=>{ release=resolve; });
  heldAtlas.set(section,{id,release});
  void navigator.locks.request(atlasLock+id,{mode:'shared'},()=>lifetime).catch(()=>{});
}

// An opaque asset handle is the edge declaration, regardless of which producer
// or which version of an answer stored it. GIS sub-assets have their own manifests.
function atlasDependencies(value) {
  const ids=new Set(), pending=value ? [value] : [];
  while (pending.length) {
    const node=pending.pop();
    if (typeof node.id==='string' && uuid.test(node.id) && typeof node.binding==='string' && uuid.test(node.binding)) {
      ids.add(node.id);
      continue;
    }
    for (const entry of Object.values(node)) if (entry && typeof entry==='object') pending.push(entry);
  }
  return [...ids];
}
export function recoveryTiming(phase, start) {
  const name='intmap:recovery:'+phase;
  performance.clearMeasures(name);
  performance.measure(name,{start,end:performance.now()});
}
function remove(id) {
  return record('readwrite',(store,usage,keys)=>{ keys.delete(id); usage.delete(id); return store.delete(id); });
}
function dataKey(root, binding) {
  const encode=new TextEncoder();
  return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:encode.encode(binding),info:encode.encode('IntMap tab recovery v2')},
    root,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
// Trace usable checkpoints through manifests, without reading or decrypting their bodies.
// A live tab can own an Atlas checkpoint older than the policy for abandoned records.
async function collectAbandoned(atlasRefs=[]) {
  if (!available() || !(await indexedDB.databases?.())?.some(d=>d.name==='intmap-tab-recovery')) return;
  const held=new Set(sections.map(s=>token(sessionStorage.getItem(prefix+s))?.id).filter(Boolean));
  const locks=await globalThis.navigator?.locks?.query().catch(()=>null);
  const atlasOwners=new Set([...atlasAssetSections].map(section=>token(sessionStorage.getItem(prefix+section))?.id).filter(Boolean));
  for (const {name} of [...(locks?.held || []),...(locks?.pending || [])]) if (name.startsWith(atlasLock)) atlasOwners.add(name.slice(atlasLock.length));
  for (const id of atlasOwners) held.add(id);
  const now=Date.now(), cutoff=now-90*86400000;
  await record('readwrite',(store,usage,keys)=>{
    const old=usage.index('time').count(IDBKeyRange.upperBound(cutoff));
    old.onsuccess=()=>{
      if (!old.result) {
        for (const id of held) amendUsage(usage,id,row=>({...row,time:now}));
        return;
      }
      const ids=usage.getAllKeys(), rows=usage.getAll();
      rows.onsuccess=()=>collect(new Map(ids.result.map((id,index)=>[id,rows.result[index]])));
    };
    function collect(entries) {
      const reachable=new Set([...held,...atlasRefs]);
      const pending=[...reachable];
      // Another tab can still be on a pre-graph version. Its encrypted rows
      // can only be repaired by their owner, which holds the binding.
      const legacyOwner=[...atlasOwners].some(id=>entries.has(id) && entries.get(id).atlasGraph!==atlasGraph);
      for (const [id,row] of entries) {
        // An older writer did not publish edges. An owning tab can still migrate those
        // encrypted rows when it next opens the manifest, regardless of its age.
        if ((row.managed && row.time <= cutoff && !(legacyOwner && !row.graphAware)) || reachable.has(id)) continue;
        reachable.add(id);
        pending.push(id);
      }
      while (pending.length) for (const id of entries.get(pending.pop())?.children || []) {
        if (reachable.has(id)) continue;
        reachable.add(id);
        pending.push(id);
      }
      for (const [id,row] of entries) {
        if (held.has(id)) usage.put({...row,time:now},id);
        if (!reachable.has(id)) { store.delete(id); keys.delete(id); usage.delete(id); }
      }
    }
    return old;
  });
}
if (available() && typeof window.addEventListener==='function') {
  const collect=()=>{
    for (const section of atlasAssetSections) setAtlasLock(section,token(sessionStorage.getItem(prefix+section))?.id);
    // Repair this tab's legacy root before the collector can follow its edges.
    void atlasCollectionRoots().then(collectAbandoned).catch(()=>{});
  };
  window.addEventListener('pageshow',collect);
  window.addEventListener('pagehide',()=>{ for (const section of atlasAssetSections) setAtlasLock(section); });
  if (document.readyState==='complete') queueMicrotask(collect);
}
export function forgetCheckpoint(key) {
  if (key === 'intmap-tab-recovery') {
    removalEpoch++;
    for (const section of atlasAssetSections) setAtlasLock(section);
    for (const section of sections) {
      versions.set(section,(versions.get(section)||0)+1);
      const name=prefix+section;
      if (token(sessionStorage.getItem(name))) sessionStorage.removeItem(name);
    }
    sessionStorage.removeItem(atlasWorkingMemoryKey);
    return;
  }
  const section = sections.find(s => key===prefix+s);
  if (!section) return;
  versions.set(section,(versions.get(section)||0)+1);
  if (section==='atlas') removalEpoch++;
  if (atlasAssetSections.has(section)) setAtlasLock(section);
  return cleanup(sessionStorage.getItem(key));
}
async function readEncrypted(ref, atlas=false) {
  let root, graph;
  const item=await record('readonly',(store,usage,keys)=>{
    const keyRequest=keys.get(ref.id);
    keyRequest.onsuccess=()=>{root=keyRequest.result;};
    if (atlas) {
      const entry=usage.get(ref.id);
      entry.onsuccess=()=>{graph=entry.result?.atlasGraph;};
    }
    return store.get(ref.id);
  });
  if (!item) return null;
  const legacy=Array.isArray(ref.secret) && ref.secret.length===32;
  if (!legacy && (!root || typeof ref.binding!=='string')) return null;
  const key=legacy ? await crypto.subtle.importKey('raw',Uint8Array.from(ref.secret),'AES-GCM',false,['decrypt'])
    : await dataKey(root,ref.binding);
  const start=performance.now();
  const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:item.iv},key,item.body);
  if (atlas || item.gzip===undefined) recoveryTiming(atlas?'checkpoint-decrypt':'asset-decrypt',start);
  void touchAssets([ref.id]);
  return {bytes,gzip:item.gzip,legacy,graph};
}

export async function writeRecoveryAsset(blob, {children=[]} = {}) {
  if (!available()) return null;
  const generation=removalEpoch;
  try {
    const id=crypto.randomUUID(), binding=crypto.randomUUID(), iv=crypto.getRandomValues(new Uint8Array(12));
    const root=await crypto.subtle.importKey('raw',crypto.getRandomValues(new Uint8Array(32)),'HKDF',false,['deriveKey']);
    const key=await dataKey(root,binding);
    const body=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,await blob.arrayBuffer());
    // A device reset during encryption invalidates this write as well.
    if (generation!==removalEpoch) return null;
    await record('readwrite',(store,usage,keys)=>{ keys.put(root,id); usage.put({time:Date.now(),managed:true,children,graphAware:true},id); return store.put({body,iv},id); });
    if (generation===removalEpoch) return {id,binding};
    await remove(id);
    return null;
  } catch (_) { return null; }
}

/* Old manifests already encode their references. Register those edges when the owning tab reads one. */
export async function linkRecoveryAssets(ref, children, {markChildren=true, atlas=false} = {}) {
  if (!ref?.id || !available()) return;
  try {
    await record('readwrite',(_store,usage)=>{
      const parent=usage.get(ref.id);
      parent.onsuccess=()=>{
        const row=parent.result;
        if (!row || (row.managed && (!atlas || row.atlasGraph===atlasGraph) &&
            row.children?.length===children.length && children.every(id=>row.children.includes(id)))) return;
        if (putUsage(usage,ref.id,{...row,managed:true,children,...(atlas && {atlasGraph})}) && markChildren) {
          for (const id of children) amendUsage(usage,id,row=>row.managed ? null : {...row,managed:true});
        }
      };
      return parent;
    });
  } catch (_) { /* A full drive can still read the older records. */ }
}

export async function readRecoveryAsset(ref, type) {
  if (!available() || !ref?.id || !ref?.binding) return null;
  try {
    const data=await readEncrypted(ref);
    return data ? new Blob([data.bytes],{type}) : null;
  } catch (_) { return null; }
}

/* A full drive can refuse an age update while reads still work. Renew separately. */
function touchAssets(ids) {
  return record('readwrite', (_store,usage)=>{
    let updated;
    const time=Date.now();
    for (const id of ids) updated=amendUsage(usage,id,row=>({...row,time}));
    return updated;
  }).catch(()=>{});
}

function putUsage(usage,id,row) {
  try { usage.put(row,id); return true; } catch (_) { usage.transaction.abort(); return false; }
}

function amendUsage(usage,id,update) {
  const request=usage.get(id);
  request.onsuccess=()=>{
    const next=request.result && update(request.result);
    if (next) putUsage(usage,id,next);
  };
  return request;
}

/* Verify a group of unopened bodies without cloning their ciphertext into the tab. */
export async function keepRecoveryAssets(refs) {
  if (!refs.length) return true;
  if (!available()) return false;
  try {
    let complete = true;
    await record('readonly', (store, _usage, keys) => {
      let checked;
      const check = request => {
        request.onsuccess = () => { if (request.result === undefined) complete = false; };
        return request;
      };
      for (const {id} of refs) {
        check(store.getKey(id));
        checked = check(keys.getKey(id));
      }
      return checked;
    });
    if (complete) void touchAssets(refs.map(ref => ref.id));
    return complete;
  } catch (_) { return false; }
}

export function deleteRecoveryAsset(ref) {
  if (ref?.id) return remove(ref.id).catch(()=>{});
}
export const atlasWorkingMemoryArchive = {
  write:body=>writeRecoveryAsset(new Blob([body],{type:'application/json'})),
  read:async ref=>(await readRecoveryAsset(ref,'application/json'))?.text(),
  remove:deleteRecoveryAsset,
  keep:refs=>writeCheckpoint('atlasMemory',refs.length ? {refs} : null),
};
async function atlasCollectionRoots() {
  if (!resumed) return [];
  const ref=token(sessionStorage.getItem(prefix+'atlas'));
  if (ref && (await record('readonly',(_store,usage)=>usage.get(ref.id)))?.atlasGraph===atlasGraph) return [];
  return atlasDependencies(await readStoredCheckpoint('atlas'));
}

export function readStoredCheckpoint(section) {
  if (section!=='atlas') return loadCheckpoint(section);
  return readingAtlas ||= loadCheckpoint(section).finally(()=>{ readingAtlas=undefined; });
}

async function loadCheckpoint(section) {
  if (!resumed) return null;
  try {
    const raw=sessionStorage.getItem(prefix + section), ref=token(raw);
    if (!ref) {
      const start=performance.now(), recovered=JSON.parse(raw || 'null');
      if (raw && section==='atlas') recoveryTiming('checkpoint-json',start);
      if (section==='atlas' && atlasDependencies(recovered).length) await writeCheckpoint(section,recovered);
      return recovered;
    }
    const generation=checkpointGeneration(section);
    const saved=await readEncrypted(ref,section==='atlas');
    if (!saved) {
      if (sessionStorage.getItem(prefix+section)===raw) sessionStorage.removeItem(prefix+section);
      return null;
    }
    const {bytes,gzip,legacy,graph}=saved, expandStart=performance.now();
    const stream=new Blob([bytes]).stream();
    const json=await new Response(gzip ? stream.pipeThrough(new DecompressionStream('gzip')) : stream).text();
    if (sessionStorage.getItem(prefix+section)!==raw || generation!==checkpointGeneration(section)) return null;
    if (section==='atlas') recoveryTiming('checkpoint-expand',expandStart);
    const start=performance.now(), recovered=JSON.parse(json);
    if (section==='atlas') recoveryTiming('checkpoint-json',start);
    if (legacy) {
      // Replace pre-release v1 pointers only after verifying their ciphertext. A newer edit wins.
      await writeCheckpoint(section,recovered);
      if (checkpointGeneration(section)!==generation+1) return null;
    } else if (section==='atlas' && graph!==atlasGraph) {
      await linkRecoveryAssets(ref,atlasDependencies(recovered),{markChildren:false,atlas:true});
      if (sessionStorage.getItem(prefix+section)!==raw || generation!==checkpointGeneration(section)) return null;
    }
    return recovered;
  } catch (_) { return null; }
}
export async function writeCheckpoint(section, value) {
  if (!available()) return false;
  const version=(versions.get(section)||0)+1;
  versions.set(section,version);
  try {
    const key=prefix + section, prior=sessionStorage.getItem(key), tracksAssets=atlasAssetSections.has(section);
    if (value == null) {
      sessionStorage.removeItem(key);
      if (tracksAssets) setAtlasLock(section);
      if (section==='atlas') void writeCheckpoint('atlasView',null);
      await cleanup(prior);
      return true;
    }
    // Known large records yield before serialization, so a newer write can supersede them.
    if (!value.cleared && (token(prior) || section==='route')) await Promise.resolve();
    if (versions.get(section)!==version) return false;
    const json=JSON.stringify(value);
    const children=tracksAssets ? atlasDependencies(value) : [];
    if (!children.length) {
      try {
        sessionStorage.setItem(key,json);
        if (tracksAssets) setAtlasLock(section);
        await cleanup(prior);
        return true;
      } catch (_) { /* Long journeys can exceed the entire Web Storage quota. */ }
    }

    // IndexedDB holds the non-extractable derivation key. Only the tab holds the
    // independent binding. Neither stored half is the AES key for this record.
    const binding=crypto.randomUUID(), iv=crypto.getRandomValues(new Uint8Array(12));
    const root=await crypto.subtle.importKey('raw',crypto.getRandomValues(new Uint8Array(32)),'HKDF',false,['deriveKey']);
    const aes=await dataKey(root,binding);
    if (versions.get(section)!==version) return false;
    const gzip=typeof CompressionStream==='function' && typeof DecompressionStream==='function';
    const stream=new Blob([json]).stream();
    const bytes=await new Response(gzip ? stream.pipeThrough(new CompressionStream('gzip')) : stream).arrayBuffer();
    if (versions.get(section)!==version) return false;
    const body=await crypto.subtle.encrypt({name:'AES-GCM',iv},aes,bytes), id=crypto.randomUUID();
    if (versions.get(section)!==version) return false;
    await record('readwrite',(store,usage,keys)=>{
      keys.put(root,id);
      usage.put({time:Date.now(),managed:true,children,graphAware:true,...(tracksAssets && {atlasGraph})},id);
      return store.put({body,iv,gzip},id);
    });
    try {
      if (versions.get(section)!==version || sessionStorage.getItem(key)!==prior) return false;
      sessionStorage.setItem(key,overflow + JSON.stringify({id,binding,entry:globalThis.navigation?.currentEntry?.key}));
      if (tracksAssets) setAtlasLock(section,id);
      await cleanup(prior);
      return true;
    } finally {
      if (token(sessionStorage.getItem(key))?.id!==id) await remove(id);
    }
  } catch (_) { return false; /* The previous committed record remains readable. */ }
}
