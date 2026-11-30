import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';

async function openStorageFixture(page) {
  await page.route('https://gis-recovery.test/**', route => {
    const {pathname} = new URL(route.request().url());
    if (pathname.startsWith('/js/')) return route.fulfill({path:fileURLToPath(new URL('..' + pathname, import.meta.url))});
    return route.fulfill({contentType:'text/html', body:'<!doctype html><meta charset="utf-8">'});
  });
  await page.goto('https://gis-recovery.test/');
}

export function registerGisRecoveryTests() {
  test('a refused spill write leaves the previous coordinates readable and disposable', async ({page}) => {
    await openStorageFixture(page);
    const result = await page.evaluate(async () => {
      const {makeChunkStore} = await import('/js/gis-packed.js');
      StorageManager.prototype.getDirectory = async () => { throw new Error('force IndexedDB'); };
      const put = IDBObjectStore.prototype.put;
      let writes = 0;
      IDBObjectStore.prototype.put = function(value, key) {
        if (this.name === 'c' && key !== 'probe' && ++writes === 2) throw new DOMException('storage quota', 'QuotaExceededError');
        return put.call(this, value, key);
      };
      globalThis.IntMapGisScale = {residentBytes:1};
      const store = makeChunkStore();
      const add = x => store.addFeatures([{type:'Feature', id:x, geometry:{type:'Point', coordinates:[x,x]}, properties:{}}]);
      add(0); add(1);
      await Promise.all([store.settle(), store.settle()]);
      const before = (await store.geometryAt(0)).coordinates;
      add(2);
      await store.settle();
      const after = (await store.geometryAt(0)).coordinates;
      const stillResident = store.chunk(1)[0].geometry.coordinates;
      await store.dispose();
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('intmap-gis-spill');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const stored = await new Promise((resolve, reject) => {
        const request = db.transaction('c').objectStore('c').count();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      db.close();
      return {before, after, stillResident, stored, writes, error:store.spillError};
    });
    expect(result).toEqual({before:[0,0], after:[0,0], stillResident:[1,1], stored:0, writes:2, error:'storage quota'});
  });

  test('a failed GIS generation preserves the previous version and three dataset types recover after reload', async ({page}) => {
    await openStorageFixture(page);
    const stage = await page.evaluate(async () => {
      const {makeGisDatasets} = await import('/js/gis-datasets.js');
      const {makeChunkStore, memoryBackend} = await import('/js/gis-packed.js');
      const {saveDatasetVersion} = await import('/js/gis-recovery.js');
      const data = makeGisDatasets();
      const point = (id, x, props) => ({type:'Feature', id, properties:props, geometry:{type:'Point', coordinates:[x, 10]}});
      const eye = data.add({id:'transect', createdAt:100, features:[point('survey', 110, {sample:1})]});
      const a = saveDatasetVersion(eye, '100'), b = saveDatasetVersion(eye, '100');
      const old = await a;
      data.remove('transect');
      const moved = data.add({id:'transect', createdAt:200, features:[point('survey', 112, {sample:2})]});

      const put = IDBObjectStore.prototype.put;
      let writes = 0;
      IDBObjectStore.prototype.put = function(value, key) {
        if (this.name === 'records' && ++writes === 2) throw new DOMException('storage quota', 'QuotaExceededError');
        return put.call(this, value, key);
      };
      const failed = await saveDatasetVersion(moved, '200');
      IDBObjectStore.prototype.put = put;
      const afterFailure = await new Promise((resolve, reject) => {
        const open = indexedDB.open('intmap-tab-recovery', 2);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const stores = ['records', 'lastUse', 'keys'];
          const counts = Object.fromEntries(stores.map(name => [name, open.result.transaction(name).objectStore(name).count()]));
          Promise.all(Object.values(counts).map(request => new Promise((res, rej) => {
            request.onsuccess = () => res(request.result);
            request.onerror = () => rej(request.error);
          }))).then(resolve, reject).finally(() => open.result.close());
        };
      });
      const retry = await saveDatasetVersion(moved, '200');

      const parts = makeChunkStore();
      globalThis.IntMapGisScale = {residentBytes:1, backend:memoryBackend(), materializeMaxPositions:0};
      parts.addFeatures([point('upper', -5, {sample:-0, missing:NaN, label:'~intmap-gis:NaN'})]);
      parts.addFeatures([point('lower', -6, {sample:Infinity, basin:'B'})]);
      await parts.settle();
      const chunked = data.add({id:'samples', createdAt:300, chunked:parts});
      const packed = await saveDatasetVersion(chunked, '300');
      const raster = data.add({id:'elevation', kind:'raster', createdAt:400, width:2, height:2,
        time:{kind:'constant',start:'1970-01-01T00:00:00Z'},
        grid:{west:-7, north:11, pixelLng:1, pixelLat:1, latAxis:{edges:new Float64Array([11,10.1,9])}},
        bands:[{name:'height',unit:'m',nodata:65535},{name:'trend',unit:'m'}],
        read:i => i === 0 ? new Uint16Array([1,2,65535,4]) : new Float64Array([NaN,-0,-4,Infinity])});
      const grid = await saveDatasetVersion(raster, '400');
      sessionStorage.setItem('fixture-versions', JSON.stringify({old,retry,packed,grid}));
      return {shared:a === b && old.body.id === (await b).body.id, failed, afterFailure, versions:[old.version,retry.version,packed.version,grid.version]};
    });
    expect(stage).toEqual({shared:true, failed:null, afterFailure:[2,2,2], versions:['100','200','300','400']});
    await page.reload();
    const recovered = await page.evaluate(async () => {
      const {makeGisDatasets} = await import('/js/gis-datasets.js');
      const {restoreDatasetVersion} = await import('/js/gis-recovery.js');
      const {readRecoveryAsset,deleteRecoveryAsset} = await import('/js/session-recovery.js');
      const {old,retry,packed,grid} = JSON.parse(sessionStorage.getItem('fixture-versions'));
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function(value, key) {
        if (this.name === 'lastUse') throw new DOMException('no room to extend usage', 'QuotaExceededError');
        return put.call(this, value, key);
      };
      const data = makeGisDatasets();
      const current = await restoreDatasetVersion(retry, data);
      const prior = await restoreDatasetVersion(old, data, {id:'previous-transect'});
      const foreign = await restoreDatasetVersion(old, data);
      const vector = await restoreDatasetVersion(packed, data);
      const raster = await restoreDatasetVersion(grid, data);
      const vectorRows = [];
      for await (const block of vector.chunksAsync()) vectorRows.push(...block);
      const [upper] = vectorRows;
      const manifest = JSON.parse(await (await readRecoveryAsset(packed.body)).text());
      await deleteRecoveryAsset(manifest.parts[0].body);
      const missingPacked = await restoreDatasetVersion(packed, makeGisDatasets());
      return {missingPacked, current:current.features()[0], prior:prior.features()[0], foreign,
        ids:vectorRows.map(f => f.id), positions:vectorRows.map(f => f.geometry.coordinates),
        valuesKept:Object.is(upper.properties.sample,-0) && Number.isNaN(upper.properties.missing) && vectorRows[1].properties.sample === Infinity,
        stringKept:upper.properties.label, count:vector.count, spilled:vector.spilled(),
        raster:{bands:raster.bands.map(b => b.name), typed:raster.read(0) instanceof Uint16Array, heights:[...raster.read(0)],
          invalids:Number.isNaN(raster.read(1)[0]) && Object.is(raster.read(1)[1],-0) && raster.read(1)[3] === Infinity,
          northEdges:[...raster.grid.latAxis.edges], time:raster.time},
      };
    });
    expect(recovered).toEqual({
      missingPacked:null,
      current:{type:'Feature',id:'survey',properties:{sample:2},geometry:{type:'Point',coordinates:[112,10]}},
      prior:{type:'Feature',id:'survey',properties:{sample:1},geometry:{type:'Point',coordinates:[110,10]}}, foreign:null,
      ids:['upper','lower'], positions:[[-5,10],[-6,10]], valuesKept:true, stringKept:'~intmap-gis:NaN', count:2, spilled:1,
      raster:{bands:['height','trend'],typed:true,heights:[1,2,65535,4],invalids:true,northEdges:[11,10.1,9],time:{kind:'constant',start:0,end:0}},
    });
  });

  test('editing a dataset during the write refuses a mixed version and leaves the new version saveable', async ({page}) => {
    await openStorageFixture(page);
    const outcome = await page.evaluate(async () => {
      const {makeGisDatasets} = await import('/js/gis-datasets.js');
      const {saveDatasetVersion, restoreDatasetVersion} = await import('/js/gis-recovery.js');
      const data = makeGisDatasets();
      const record = data.add({id:'crop', createdAt:100, features:[{type:'Feature', geometry:null, properties:{yield:8}}]});
      const put = IDBObjectStore.prototype.put;
      let writes = 0;
      IDBObjectStore.prototype.put = function(value, key) {
        if (this.name === 'records' && ++writes === 2) data.editValues(record.id, [{index:0, field:'yield', value:9}]);
        return put.call(this, value, key);
      };
      const superseded = await saveDatasetVersion(record, '100');
      IDBObjectStore.prototype.put = put;
      const version = data.versionOf(record.id);
      const newSaved = await saveDatasetVersion(record, version);
      const recovered = newSaved && await restoreDatasetVersion(newSaved, makeGisDatasets());
      return {superseded, version, value:recovered?.features()[0].properties.yield};
    });
    expect(outcome).toEqual({superseded:null, version:'100+e1', value:9});
  });
}
