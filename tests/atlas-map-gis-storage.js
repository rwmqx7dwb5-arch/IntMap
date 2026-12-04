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
      const failure = await store.settle().then(() => null, error => ({ why: error.why, ...error.detail }));
      const after = (await store.geometryAt(0)).coordinates;
      const stillResident = store.chunk(1)[0].geometry.coordinates;
      let blocked;
      try { add(3); } catch (error) { blocked = error.why; }
      await store.resume();
      const resumed = (await store.geometryAt(1)).coordinates;
      const writesAfterResume = writes;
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
      return {before, after, stillResident, stored, blocked, resumed, writesAfterResume,
        failure: failure && { why: failure.why, reason: failure.reason, chunksWritten: failure.chunksWritten }};
    });
    expect(result).toEqual({before:[0,0], after:[0,0], stillResident:[1,1], stored:0,
      blocked:'chunk-spill-failed', resumed:[1,1], writesAfterResume:3,
      failure:{why:'chunk-spill-failed', reason:'QuotaExceededError', chunksWritten:1}});
  });

  test('saved packed and array inputs reopen with the same field statements and time zone', async ({page}) => {
    await openStorageFixture(page);
    const result = await page.evaluate(async () => {
      const {makeGisDatasets} = await import('/js/gis-datasets.js');
      const {makeChunkStore} = await import('/js/gis-packed.js');
      const {makeGisProject} = await import('/js/gis-project.js');
      const {makeGisUnits} = await import('/js/gis-units.js');
      makeGisUnits();
      const data = makeGisDatasets(), project = makeGisProject(), store = makeChunkStore();
      const rows = ['9007199254740992', '9007199254740993'].map((code, i) => ({ type: 'Feature',
        id: code, geometry: { type: 'Point', coordinates: [139 + i, 35] },
        properties: { code, stamp: '2026-03-01T09:30', elevation: 60 + i } }));
      store.addFeatures(rows);
      const semantics = {
        time: { kind: 'instant', field: 'stamp', timeZone: 'Asia/Tokyo' },
        fieldStatements: { elevation: { unit: 'm', unitStated: 'source', unitFrom: 'survey',
          quantity: { kind: 'intensity' }, quantityStated: 'source', quantityFrom: 'survey' } },
      };
      data.add({ ...semantics, id: 'array-input', features: rows });
      data.add({ ...semantics, id: 'packed-input', chunked: store });
      const saved = await project.save('Input statements');
      if (!saved.ok) throw new Error(JSON.stringify(saved));
      data.clear();
      try {
        const opened = await project.load(saved.id);
        if (!opened.ok) throw new Error(JSON.stringify(opened));
        return ['array-input', 'packed-input'].map(id => {
          const record = data.get(id), field = record.fields.find(f => f.name === 'elevation');
          return { code: record.fields.find(f => f.name === 'code').type, zone: record.time.timeZone,
            start: data.timeSpan(record, rows[0]).start, unit: field.unit, unitBy: field.unitStatedAt, unitFrom: field.unitFrom,
            quantity: field.quantity, quantityBy: field.quantityStatedAt, quantityFrom: field.quantityFrom };
        });
      } finally { data.clear(); await project.remove(saved.id); }
    });
    const meaning = { code: 'text', zone: 'Asia/Tokyo', start: Date.parse('2026-03-01T00:30:00Z'),
      unit: 'm', unitBy: 'source', unitFrom: 'survey', quantity: { kind: 'intensity' }, quantityBy: 'source', quantityFrom: 'survey' };
    expect(result).toEqual([meaning, meaning]);
  });

  test('a changed declaration is independently recoverable and survives edit, undo and another checkpoint', async ({page}) => {
    await openStorageFixture(page);
    const state = await page.evaluate(async () => {
      const { makeGisDatasets } = await import('/js/gis-datasets.js');
      const { saveDatasetVersion, restoreDatasetVersion } = await import('/js/gis-recovery.js');
      const data = makeGisDatasets();
      const row = sample => ({ type: 'Feature', geometry: null, properties: { sample } });
      const original = data.add({ id: 'survey', createdAt: 120, features: [row(1000), row(2000)] });
      const id = original.id;
      data.declareField(id, 'sample', { unit: 'm', type: 'number' });
      const priorVersion = data.versionOf(id);
      const prior = await saveDatasetVersion(original, priorVersion);
      const derived = data.add({ features: [row(1500)], provenance: { kind: 'op', inputs: [id] } });
      data.declareField(id, 'sample', { unit: 'km' });
      const nextVersion = data.versionOf(id);
      const next = await saveDatasetVersion(original, nextVersion);
      data.declareField(id, 'sample', { unit: 'km', type: 'number' });
      const reopened = makeGisDatasets();
      const previous = await restoreDatasetVersion(prior, reopened, { id: 'previous' });
      const restored = await restoreDatasetVersion(next, reopened);
      reopened.editValues(id, [{ index: 0, field: 'sample', value: 3000 }]);
      const afterEdit = restored.fields[0].unit;
      reopened.undo(id);
      const latest = await saveDatasetVersion(restored, reopened.versionOf(id));
      const recovered = await restoreDatasetVersion(latest, makeGisDatasets());
      return {
        versionChanged: priorVersion !== nextVersion,
        noOpKeptVersion: data.versionOf(id) === nextVersion,
        independentBodies: prior.body.id !== next.body.id,
        dependent: derived.stale?.why,
        previous: previous.fields[0].unit,
        afterEdit,
        restoredAt: reopened.declarations(id).sample.at,
        statedAt: data.declarations(id).sample.at,
        finalValue: recovered.features()[0].properties.sample,
        finalUnit: recovered.fields[0].unit,
      };
    });
    expect(state).toEqual({
      versionChanged: true, noOpKeptVersion: true, independentBodies: true, dependent: 'input-semantics-changed',
      previous: 'm', afterEdit: 'km', restoredAt: state.statedAt, statedAt: expect.any(Number), finalValue: 1000, finalUnit: 'km',
    });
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
      await raster.loadBand(0);
      await raster.loadBand(1);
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
      const reopened = makeGisDatasets();
      const recovered = newSaved && await restoreDatasetVersion(newSaved, reopened);
      return {superseded, version, recoveredVersion:reopened.versionOf('crop'), value:recovered?.features()[0].properties.yield};
    });
    expect(outcome).toEqual({superseded:null, version:'100+e1', recoveredVersion:'100+e1', value:9});
  });

  test('restoring a grid reads its manifest, then GIS paints and analyzes only the requested bands', async ({page}) => {
    await openStorageFixture(page);
    const outcome = await page.evaluate(async () => {
      const {gisCore} = await import('/js/gis-core.js');
      const {saveDatasetVersion, restoreDatasetVersion} = await import('/js/gis-recovery.js');
      const {readRecoveryAsset} = await import('/js/session-recovery.js');
      const {makeGisExport} = await import('/js/gis-export.js');
      const gis = gisCore({});
      const {data} = gis;
      const width = 1100, height = 1100;
      const raster = data.add({id:'coastal-observations', kind:'raster', createdAt:500, width, height,
        grid:{west:-4, north:8, pixelLng:0.001, pixelLat:0.001},
        bands:['winter','spring','summer','autumn'].map(name => ({name})),
        read:i => new Float64Array(width * height).fill(15 + 5 * i)});
      const saved = await saveDatasetVersion(raster, '500');
      const {parts} = JSON.parse(await (await readRecoveryAsset(saved.body)).text());
      data.remove(raster.id);
      const get = IDBObjectStore.prototype.get, reads = [];
      IDBObjectStore.prototype.get = function(key) {
        if (this.name === 'records') reads.push(key);
        return get.call(this, key);
      };
      const loaded = await restoreDatasetVersion(saved, data);
      const metadata = {title:loaded.title, version:data.versionOf(loaded.id), empty:loaded.bands.every((_, i) => loaded.read(i) === null)};
      const sawManifestOnly = reads.length === 1 && reads.shift() === saved.body.id;
      let painted;
      window.GeoJSONUpload = {add() {}, addRaster(ds, _title, opts) {
        painted = {band:opts.band, first:ds.read(opts.band)[0], minimum:opts.stats[opts.band].min, unused:ds.read(0)};
        return {sid:'recovered-raster'};
      }};
      const drawn = await gis.atlas.draw({dataset:loaded.id, band:3});
      const drawingReadOnlyAutumn = reads.splice(0).join() === parts[3].refs.map(r => r.id).join();
      data.add({id:'reading-site', features:[{type:'Feature', properties:{}, geometry:{type:'Point', coordinates:[-3.99,7.99]}}]});
      const operation = {op:'sample', inputs:['reading-site',loaded.id], params:{band:'spring'}};
      const cacheKey = await gis.project.cache.keyFor(operation);
      const cacheReadNothing = reads.length === 0;
      const sampled = await gis.atlas.run(operation);
      const analysisReadOnlySpring = reads.splice(0).join() === parts[1].refs.map(r => r.id).join();
      const alreadyHeld = await loaded.loadBand(1);
      const samePlane = alreadyHeld === loaded.read(1), noAdditionalRead = reads.length === 0;
      const untouched = [loaded.read(0),loaded.read(2)];
      const exported = await makeGisExport().writeAsync(loaded.id, {format:'geotiff',band:2});
      const exportReadOnlySummer = reads.join() === parts[2].refs.map(r => r.id).join();
      return {metadata, partsPerBand:parts.map(p => p.refs.length), sawManifestOnly,
        drawn:drawn.ok && drawn.sid, painted, drawingReadOnlyAutumn, analysisReadOnlySpring,
        sampled:sampled.ok && data.get(sampled.dataset.id).features()[0].properties.spring,
        cacheKey:cacheKey.ok, cacheReadNothing,
        samePlane, noAdditionalRead, untouched, exportReadOnlySummer, exported:exported.ok};
    });
    expect(outcome).toEqual({metadata:{title:'coastal-observations',version:'500',empty:true}, partsPerBand:[2,2,2,2],
      sawManifestOnly:true, drawn:'recovered-raster', painted:{band:3,first:30,minimum:30,unused:null},
      drawingReadOnlyAutumn:true,analysisReadOnlySpring:true,sampled:20,cacheKey:true,cacheReadNothing:true,
      samePlane:true,noAdditionalRead:true,untouched:[null,null],
      exportReadOnlySummer:true,exported:true});
  });

  test('an oversized feature crosses byte parts with identical nested geometry and IDs', async ({page}) => {
    await openStorageFixture(page);
    const outcome = await page.evaluate(async () => {
      const {makeGisDatasets} = await import('/js/gis-datasets.js');
      const {saveDatasetVersion,restoreDatasetVersion} = await import('/js/gis-recovery.js');
      const {readRecoveryAsset} = await import('/js/session-recovery.js');
      const data = makeGisDatasets();
      const line = Array.from({length:340000}, (_, i) => [102.002000000001 + i / 140001, 36.004000000001 - i / 230003]);
      const ring = [[102,36],[103,36],[103,37],[102,37],[102,36]];
      const hole = [[102.1,36.1],[102.1,36.2],[102.2,36.2],[102.2,36.1],[102.1,36.1]];
      const geometry = {type:'GeometryCollection',geometries:[{type:'LineString',coordinates:line},{type:'Polygon',coordinates:[ring,hole]}]};
      const items = [{type:'Feature',id:0,geometry:null,properties:{}},
        {type:'Feature',id:'雪氷の観測',geometry,properties:{ordinary:'~intmap-gis:NaN', missing:NaN, exact:-0}},
        {type:'Feature',id:2,geometry:null,properties:{}}];
      const rec = data.add({id:'survey-archive', features:items});
      const saved = await saveDatasetVersion(rec, data.versionOf(rec.id));
      const {parts} = JSON.parse(await (await readRecoveryAsset(saved.body)).text());
      const assets = parts.flatMap(p => p.fragments || [p]);
      const sizes = [];
      for (const asset of assets) sizes.push((await readRecoveryAsset(asset)).size);
      const recovered = (await restoreDatasetVersion(saved, makeGisDatasets())).features();
      const got = recovered[1], [line2, poly2] = got.geometry.geometries;
      return {groupCount:parts.length, fragmentCount:parts[1].fragments?.length, maxBytes:Math.max(...sizes),
        ids:recovered.map(f => f.id), lineKept:line2.coordinates.length === line.length &&
          line2.coordinates.every(([x,y],i) => x === line[i][0] && y === line[i][1]),
        areaKept:JSON.stringify(poly2.coordinates) === JSON.stringify([ring,hole]),
        propertiesKept:got.properties.ordinary === '~intmap-gis:NaN' && Number.isNaN(got.properties.missing) && Object.is(got.properties.exact,-0)};
    });
    expect(outcome).toEqual({groupCount:3,fragmentCount:2,maxBytes:8 * 1024 * 1024,
      ids:[0,'雪氷の観測',2],lineKept:true,areaKept:true,propertiesKept:true});
  });

  test('a previous raster manifest still opens and reads its old typed storage on demand', async ({page}) => {
    await openStorageFixture(page);
    const old = await page.evaluate(async () => {
      const {makeGisDatasets} = await import('/js/gis-datasets.js');
      const {restoreDatasetVersion} = await import('/js/gis-recovery.js');
      const {writeRecoveryAsset} = await import('/js/session-recovery.js');
      const source = {id:'snowline-analysis',kind:'raster',title:'Snowline analysis',createdAt:41,
        width:2,height:1,grid:{west:29,north:62,pixelLng:0.1,pixelLat:0.1},bands:[{name:'old cover'},{name:'new cover'}]};
      const parts = [];
      for (const values of [[5,255],[8,12]]) parts.push({type:'Uint8Array',refs:[await writeRecoveryAsset(new Blob([new Uint8Array(values)]))]});
      const body = await writeRecoveryAsset(new Blob([JSON.stringify({schema:1,version:'41',source,format:'raster',parts})]));
      const ref = {id:source.id,kind:source.kind,version:'41',body};
      const rec = await restoreDatasetVersion(ref, makeGisDatasets());
      const [a,b] = await Promise.all([rec.loadBand(0),rec.loadBand(0)]);
      return {title:rec.title, same:a===b, type:a.constructor.name, samples:[...a], otherBand:rec.read(1)};
    });
    expect(old).toEqual({title:'Snowline analysis',same:true,type:'Uint8Array',samples:[5,255],otherBand:null});
  });

  test('an oversized spilled geometry and its attributes are split and its coordinates stay deferred', async ({page}) => {
    await openStorageFixture(page);
    const outcome = await page.evaluate(async () => {
      const {makeGisDatasets} = await import('/js/gis-datasets.js');
      const {makeChunkStore} = await import('/js/gis-packed.js');
      const {saveDatasetVersion,restoreDatasetVersion} = await import('/js/gis-recovery.js');
      const {readRecoveryAsset} = await import('/js/session-recovery.js');
      globalThis.IntMapGisScale = {residentBytes:1};
      const chunks = makeChunkStore();
      const coordinates = Array.from({length:550000}, (_,i) => [i / 55001, i ? 36 + i / 81623 : -0]);
      const archive = '測'.repeat(3000000);
      chunks.addFeatures([{type:'Feature',id:'archive-57',geometry:{type:'LineString',coordinates},properties:{archive}}]);
      chunks.addFeatures([{type:'Feature',id:'milepost',geometry:{type:'Point',coordinates:[5,2]},properties:{}}]);
      await chunks.settle();
      const data = makeGisDatasets(), record = data.add({id:'packed-archive',chunked:chunks});
      const saved = await saveDatasetVersion(record, data.versionOf(record.id));
      const manifest = JSON.parse(await (await readRecoveryAsset(saved.body)).text());
      const {body,info} = manifest.parts[0];
      const sizes = [];
      for (const ref of [...body.fragments, ...info.fragments]) sizes.push((await readRecoveryAsset(ref)).size);
      const get = IDBObjectStore.prototype.get, reads = [];
      IDBObjectStore.prototype.get = function(key) {
        if (this.name === 'records') reads.push(key);
        return get.call(this, key);
      };
      const reopened = await restoreDatasetVersion(saved, makeGisDatasets());
      const bodyIds = body.fragments.map(r=>r.id);
      const deferred = !reads.some(id=>bodyIds.includes(id));
      const {value:[row]} = await reopened.chunksAsync().next();
      const measured = row.geometry.coordinates;
      return {maxBytes:Math.max(...sizes), bodyFragments:body.fragments.length, infoFragments:info.fragments.length,
        spilled:reopened.spilled(), deferred, readOnDemand:bodyIds.every(id=>reads.includes(id)),
        id:row.id, attributeKept:row.properties.archive===archive, coordinatesKept:measured.length===coordinates.length &&
          measured.every(([x,y],i)=>Object.is(x,coordinates[i][0])&&Object.is(y,coordinates[i][1]))};
    });
    expect(outcome).toEqual({maxBytes:8*1024*1024,bodyFragments:2,infoFragments:2,spilled:1,deferred:true,readOnDemand:true,
      id:'archive-57',attributeKept:true,coordinatesKept:true});
  });
}
