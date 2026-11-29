/* Original bytes and reconstruction checkpoints are device-local. Source
 * rows use a separate store so reading one version never loads feature bodies. */
const DB = 'intmap-gis-map-sources';

async function transaction(store, mode, run) {
  const idb = globalThis.indexedDB;
  if (!idb) return null;
  let db;
  try {
    db = await new Promise((resolve, reject) => {
      const open = idb.open(DB, 1);
      let blocked = false;
      open.onupgradeneeded = () => {
        const sources = open.result.createObjectStore('sources', { keyPath: ['scope','id'] });
        sources.createIndex('alias', 'aliases', { multiEntry: true });
        const checkpoints = open.result.createObjectStore('checkpoints', { keyPath: ['scope','sourceId','page','id'] });
        checkpoints.createIndex('sourcePage', ['scope','sourceId','page']);
        open.result.createObjectStore('bodies');
      };
      open.onerror = () => reject(open.error);
      open.onblocked = () => { blocked = true; reject(new Error('map-source-storage-blocked')); };
      open.onsuccess = () => { if (blocked) open.result.close(); else resolve(open.result); };
    });
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(store, mode);
      let result;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error);
      try {
        run(tx.objectStore(Array.isArray(store) ? store[0] : store), value => { result = value; }, tx);
      } catch (error) {
        tx.abort();
        reject(error);
      }
    });
  } catch (_) {
    return null;
  } finally {
    db?.close();
  }
}

export function mapAttachmentScope() {
  try {
    const storage = globalThis.sessionStorage;
    const key = 'intmap.gis.map-source-scope';
    const saved = storage?.getItem(key);
    if (saved) return saved;
    const scope = globalThis.crypto.randomUUID();
    storage.setItem(key, scope);
    return scope;
  } catch (_) {
    return null;
  }
}

export function putOriginal(record) {
  return transaction('sources', 'readwrite', (store, done) => {
    const read = store.get([record.scope,record.id]);
    read.onsuccess = () => {
      const prior = read.result;
      const original = {
        ...record, aliases: [...new Set([...(prior?.aliases || []), ...record.aliases])],
        firstRetrievedAt: prior?.firstRetrievedAt || record.firstRetrievedAt,
      };
      store.put(original);
      done(original.firstRetrievedAt);
    };
  });
}

export function getOriginal(scope, id, alias, sha256) {
  return transaction('sources', 'readonly', (store, done) => {
    if (id) {
      const read = store.get([scope,id]);
      read.onsuccess = () => done(read.result);
      return;
    }
    const cursor = store.index('alias').openCursor(alias);
    let newest = null;
    cursor.onsuccess = () => {
      const row = cursor.result?.value;
      if (!row) { done(newest); return; }
      if (row.scope === scope && (!sha256 || sha256 === row.meta.sha256)
        && (!newest || row.retrievedAt > newest.retrievedAt)) newest = row;
      cursor.result.continue();
    };
  });
}

export function putMapCheckpoint(scope, sourceId, page, checkpoint) {
  const { body, ...metadata } = checkpoint;
  return transaction(['checkpoints','bodies'], 'readwrite', (store, done, tx) => {
    store.put({ ...metadata, scope, sourceId, page });
    if (body) tx.objectStore('bodies').put(body, [scope,sourceId,page,checkpoint.id]);
    done(true);
  });
}

export function getMapCheckpoint(scope, sourceId, page, id, includeBody = false) {
  const key = [scope,sourceId,page,id];
  return transaction(includeBody ? ['checkpoints','bodies'] : 'checkpoints', 'readonly', (store, done, tx) => {
    const read = store.get(key);
    read.onsuccess = () => {
      const checkpoint = read.result;
      if (!includeBody || !checkpoint?.output) { done(checkpoint); return; }
      const payload = tx.objectStore('bodies').get(key);
      payload.onsuccess = () => done({ ...checkpoint, body: payload.result });
    };
  });
}

export function listMapCheckpoints(scope, sourceId, page) {
  return transaction('checkpoints', 'readonly', (store, done) => {
    const cursor = store.index('sourcePage').openCursor([scope,sourceId,page]);
    const results = [];
    cursor.onsuccess = () => {
      const row = cursor.result?.value;
      if (!row) { done(results.sort((a,b) => b.savedAt.localeCompare(a.savedAt))); return; }
      const { id, savedAt, stage, output, classification } = row;
      results.push({ id, savedAt, stage, output, missingClassIds: classification?.missingClassIds });
      cursor.result.continue();
    };
  });
}
