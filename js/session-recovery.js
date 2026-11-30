/* Reloads and discarded tabs resume their own work. A new link must not
   inherit recovery records, even when the browser copies the opener's storage. */
const sections = ['map', 'route', 'routeView', 'atlas', 'drawings'];
const versions = new Map();
let removalEpoch=0;
const prefix = 'intmap_resume_';
const overflow = 'db:';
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
  } catch (_) { /* storage can be disabled */ }
  return false;
})();

export function hasCheckpoint(section, onlyOnReload = true) {
  try { return (!onlyOnReload || resumed) && sessionStorage.getItem(prefix + section) != null; }
  catch (_) { return false; }
}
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
  return raw?.startsWith(overflow) ? JSON.parse(raw.slice(overflow.length)) : null;
}
function cleanup(raw) {
  const prior=token(raw);
  if (prior) return remove(prior.id);
}
function remove(id) {
  return record('readwrite',(store,usage,keys)=>{ keys.delete(id); usage.delete(id); return store.delete(id); });
}
function dataKey(root, binding) {
  const encode=new TextEncoder();
  return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:encode.encode(binding),info:encode.encode('IntMap tab recovery v2')},
    root,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
// Interrupted writes and closed tabs can leave unreadable ciphertext. Reclaim records
// unused for 90 days, keeping the ones this tab is resuming even after a long absence.
async function collectAbandoned() {
  if (!available() || !(await indexedDB.databases?.())?.some(d=>d.name==='intmap-tab-recovery')) return;
  const held=new Set(sections.map(s=>token(sessionStorage.getItem(prefix+s))?.id).filter(Boolean));
  await record('readwrite',(store,usage,keys)=>{
    for (const id of held) usage.put({time:Date.now()},id);
    const old=usage.index('time').openKeyCursor(IDBKeyRange.upperBound(Date.now()-90*86400000));
    old.onsuccess=()=>{
      const cursor=old.result;
      if (!cursor) return;
      if (!held.has(cursor.primaryKey)) { store.delete(cursor.primaryKey); keys.delete(cursor.primaryKey); usage.delete(cursor.primaryKey); }
      cursor.continue();
    };
    return old;
  });
}
if (available() && typeof window.addEventListener==='function') {
  const collect=()=>collectAbandoned().catch(()=>{});
  window.addEventListener('pageshow',collect);
  if (document.readyState==='complete') queueMicrotask(collect);
}
export function forgetCheckpoint(key) {
  if (key === 'intmap-tab-recovery') {
    removalEpoch++;
    for (const section of sections) {
      versions.set(section,(versions.get(section)||0)+1);
      const name=prefix+section;
      if (token(sessionStorage.getItem(name))) sessionStorage.removeItem(name);
    }
    return;
  }
  const section = sections.find(s => key===prefix+s);
  if (!section) return;
  versions.set(section,(versions.get(section)||0)+1);
  if (section==='atlas') removalEpoch++;
  return cleanup(sessionStorage.getItem(key));
}
async function readEncrypted(ref) {
  let root;
  const item=await record('readonly',(store,_usage,keys)=>{
    const keyRequest=keys.get(ref.id);
    keyRequest.onsuccess=()=>{root=keyRequest.result;};
    return store.get(ref.id);
  });
  if (!item) return null;
  const legacy=Array.isArray(ref.secret) && ref.secret.length===32;
  if (!legacy && (!root || typeof ref.binding!=='string')) return null;
  const key=legacy ? await crypto.subtle.importKey('raw',Uint8Array.from(ref.secret),'AES-GCM',false,['decrypt'])
    : await dataKey(root,ref.binding);
  const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:item.iv},key,item.body);
  void touchAssets([ref.id]);
  return {bytes,gzip:item.gzip,legacy};
}

export async function writeRecoveryAsset(blob) {
  if (!available()) return null;
  const generation=removalEpoch;
  try {
    const id=crypto.randomUUID(), binding=crypto.randomUUID(), iv=crypto.getRandomValues(new Uint8Array(12));
    const root=await crypto.subtle.importKey('raw',crypto.getRandomValues(new Uint8Array(32)),'HKDF',false,['deriveKey']);
    const key=await dataKey(root,binding);
    const body=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,await blob.arrayBuffer());
    // A device reset during encryption invalidates this write as well.
    if (generation!==removalEpoch) return null;
    await record('readwrite',(store,usage,keys)=>{ keys.put(root,id); usage.put({time:Date.now()},id); return store.put({body,iv},id); });
    if (generation===removalEpoch) return {id,binding};
    await remove(id);
    return null;
  } catch (_) { return null; }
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
    for (const id of ids) updated=usage.put({time},id);
    return updated;
  }).catch(()=>{});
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
export async function readStoredCheckpoint(section) {
  if (!resumed) return null;
  try {
    const raw=sessionStorage.getItem(prefix + section), ref=token(raw);
    if (!ref) return JSON.parse(raw || 'null');
    const generation=checkpointGeneration(section);
    const saved=await readEncrypted(ref);
    if (!saved) {
      if (sessionStorage.getItem(prefix+section)===raw) sessionStorage.removeItem(prefix+section);
      return null;
    }
    const {bytes,gzip,legacy}=saved;
    const stream=new Blob([bytes]).stream();
    const json=await new Response(gzip ? stream.pipeThrough(new DecompressionStream('gzip')) : stream).text();
    if (sessionStorage.getItem(prefix+section)!==raw || generation!==checkpointGeneration(section)) return null;
    const recovered=JSON.parse(json);
    if (legacy) {
      // Replace pre-release v1 pointers only after verifying their ciphertext. A newer edit wins.
      await writeCheckpoint(section,recovered);
      if (checkpointGeneration(section)!==generation+1) return null;
    }
    return recovered;
  } catch (_) { return null; }
}
export async function writeCheckpoint(section, value) {
  if (!available()) return false;
  const version=(versions.get(section)||0)+1;
  versions.set(section,version);
  try {
    const key=prefix + section, prior=sessionStorage.getItem(key);
    if (value == null) { sessionStorage.removeItem(key); await cleanup(prior); return true; }
    // Known large records yield before serialization, so a newer write can supersede them.
    if (!value.cleared && (token(prior) || section==='route')) await Promise.resolve();
    if (versions.get(section)!==version) return false;
    const json=JSON.stringify(value);
    try { sessionStorage.setItem('intmap_resume_' + section,json); await cleanup(prior); return true; }
    catch (_) { /* Long journeys can exceed the entire Web Storage quota. */ }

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
    await record('readwrite',(store,usage,keys)=>{ keys.put(root,id); usage.put({time:Date.now()},id); return store.put({body,iv,gzip},id); });
    try {
      if (versions.get(section)!==version || sessionStorage.getItem(key)!==prior) return false;
      sessionStorage.setItem('intmap_resume_' + section,overflow + JSON.stringify({id,binding,entry:globalThis.navigation?.currentEntry?.key}));
      await cleanup(prior);
      return true;
    } finally {
      if (token(sessionStorage.getItem(key))?.id!==id) await remove(id);
    }
  } catch (_) { return false; /* The previous committed record remains readable. */ }
}
