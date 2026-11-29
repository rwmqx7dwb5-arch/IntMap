/* Reloads and discarded tabs resume their own work. A new link must not
   inherit recovery records, even when the browser copies the opener's storage. */
const sections = ['map', 'route', 'atlas', 'drawings'];
const versions = new Map();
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
    // A new tab may have a copy of its opener's keys. Only retire records whose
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
    const req = indexedDB.open('intmap-tab-recovery',1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('records');
      req.result.createObjectStore('lastUse').createIndex('time','time');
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
    const transaction = opened.transaction(['records','lastUse'],mode);
    const request = action(transaction.objectStore('records'),transaction.objectStore('lastUse'));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = transaction.onerror = () => reject(transaction.error);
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
  return record('readwrite',(store,usage)=>{ usage.delete(id); return store.delete(id); });
}
// Interrupted writes and closed tabs can leave unreadable ciphertext. Reclaim records
// unused for 90 days, keeping the ones this tab is resuming even after a long absence.
async function collectAbandoned() {
  if (!available() || !(await indexedDB.databases?.())?.some(d=>d.name==='intmap-tab-recovery')) return;
  const held=new Set(sections.map(s=>token(sessionStorage.getItem(prefix+s))?.id).filter(Boolean));
  await record('readwrite',(store,usage)=>{
    for (const id of held) usage.put({time:Date.now()},id);
    const old=usage.index('time').openKeyCursor(IDBKeyRange.upperBound(Date.now()-90*86400000));
    old.onsuccess=()=>{
      const cursor=old.result;
      if (!cursor) return;
      if (!held.has(cursor.primaryKey)) { store.delete(cursor.primaryKey); usage.delete(cursor.primaryKey); }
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
  return cleanup(sessionStorage.getItem(key));
}
export async function readStoredCheckpoint(section) {
  if (!resumed) return null;
  try {
    const raw=sessionStorage.getItem(prefix + section), ref=token(raw);
    if (!ref) return JSON.parse(raw || 'null');
    const item=await record('readwrite',(store,usage)=>{
      const read=store.get(ref.id);
      read.onsuccess=()=>{ if(read.result) usage.put({time:Date.now()},ref.id); };
      return read;
    });
    if (!item) {
      if (sessionStorage.getItem(prefix+section)===raw) sessionStorage.removeItem(prefix+section);
      return null;
    }
    const key=await crypto.subtle.importKey('raw',Uint8Array.from(ref.secret),'AES-GCM',false,['decrypt']);
    const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:item.iv},key,item.body);
    const stream=new Blob([bytes]).stream();
    const json=await new Response(item.gzip ? stream.pipeThrough(new DecompressionStream('gzip')) : stream).text();
    return sessionStorage.getItem(prefix + section)===raw ? JSON.parse(json) : null;
  } catch (_) { return null; }
}
export async function writeCheckpoint(section, value) {
  if (!available()) return false;
  const version=(versions.get(section)||0)+1;
  versions.set(section,version);
  try {
    const key=prefix + section, prior=sessionStorage.getItem(key);
    if (value == null) { sessionStorage.removeItem(key); await cleanup(prior); return true; }
    const json=JSON.stringify(value);
    try { sessionStorage.setItem('intmap_resume_' + section,json); await cleanup(prior); return true; }
    catch (_) { /* Long journeys can exceed the entire Web Storage quota. */ }

    // Only this live tab has the decryption key. Store the committed result first,
    // then swap its small pointer. A slow write may never undo a clear or newer trip.
    const secret=crypto.getRandomValues(new Uint8Array(32)), iv=crypto.getRandomValues(new Uint8Array(12));
    const aes=await crypto.subtle.importKey('raw',secret,'AES-GCM',false,['encrypt']);
    const gzip=typeof CompressionStream==='function' && typeof DecompressionStream==='function';
    const stream=new Blob([json]).stream();
    const bytes=await new Response(gzip ? stream.pipeThrough(new CompressionStream('gzip')) : stream).arrayBuffer();
    const body=await crypto.subtle.encrypt({name:'AES-GCM',iv},aes,bytes), id=crypto.randomUUID();
    await record('readwrite',(store,usage)=>{ usage.put({time:Date.now()},id); return store.put({body,iv,gzip},id); });
    try {
      if (versions.get(section)!==version || sessionStorage.getItem(key)!==prior) return false;
      sessionStorage.setItem('intmap_resume_' + section,overflow + JSON.stringify({id,secret:[...secret],entry:globalThis.navigation?.currentEntry?.key}));
      await cleanup(prior);
      return true;
    } finally {
      if (token(sessionStorage.getItem(key))?.id!==id) await remove(id);
    }
  } catch (_) { return false; /* The previous committed record remains readable. */ }
}
