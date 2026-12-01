/* ============================================================================
 *  gis-chain-audit — the four internal tasks, run end to end in a real page
 * ----------------------------------------------------------------------------
 *  Measured 2026-11-16 by running each task through the shipped doors (IntMapGis.atlas, the project
 *  kernel, IntMapOS.execute) rather than reading the code:
 *    ① acquiring `layer:temp` while the layer was off walked width×height pixels through the
 *       registry's one-position door — one Open-Meteo request per pixel, 91 in 30 s for 16×16 and
 *       unfinished. The row now states a window door (js/map-ui.js `region`), and the window is
 *       asked in blocks of positions.
 *    ② `layer:earthquakes` (and every other features row with no supplier) was listed as a GRID while
 *       undrawn, so its acquisition was refused `bad-param width` — a statement about the camera.
 *    ③ the project kernel (save → change one step → reopen) worked and Atlas had no capability for it.
 *  ⚠ OPEN-METEO IS STUBBED, AND THE STUB IS THE CLAIM: it answers the multi-position form only, so a
 *  regression to one-request-per-pixel shows as a request count, not as a flaky network wait.
 * ==========================================================================*/
import { test, expect, bootPage } from './helpers/app.js';
import area from '@turf/area';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dataManifest } from '../js/atlas-job-core.js';

test('the four GIS chains reach their end through the shipped doors', async ({ app }) => {
  const page = app.page;
  const asked = [];
  await page.route(/https:\/\/api\.open-meteo\.com\/v1\/forecast\?.*/, (route) => {
    const u = new URL(route.request().url());
    const lats = (u.searchParams.get('latitude') || '').split(',');
    const lngs = (u.searchParams.get('longitude') || '').split(',');
    // The app also fetches weather for its widgets while the window is being read.
    if (u.searchParams.get('current') !== 'temperature_2m'
      || !lats.every((lat) => Number(lat) > 30 && Number(lat) < 46)
      || !lngs.every((lng) => Number(lng) > 129 && Number(lng) < 146)) return route.fallback();
    asked.push(lats.length);
    const one = (i) => ({ latitude: +lats[i], current: { temperature_2m: 10 + i % 7 } });
    const body = lats.length > 1 ? lats.map((_, i) => one(i)) : one(0);
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  try {
    const r = await page.evaluate(async () => {
      await window.IntMapLazy.need('gisCore');
      const A = window.IntMapGis.atlas;
      const out = {};
      const cat = await A.catalogue();
      out.kinds = Object.fromEntries(cat.layers.map((row) => [row.ref, row.quantity.payload]));
      // ① a field read as a window while its layer is off
      const t = await A.run({ inputs: ['layer:temp'], acquire: { bounds: [129, 30, 146, 46], width: 16, height: 16 } });
      out.temp = { ok: t.ok, why: t.why || null, count: t.dataset && t.dataset.count };
      // ② a features row nobody has drawn
      const q = await A.run({ inputs: ['layer:earthquakes'], acquire: { bounds: [129, 30, 146, 46] } });
      out.eq = { ok: q.ok, why: q.why || null, param: q.detail && q.detail.param };
      // the buffer → dissolve chain, through Atlas's own door
      const h = await window.IntMapOS.execute('data.gis', { inputs: ['layer:heritage'], acquire: { bounds: [135, 34, 136.5, 35.5] } });
      const hid = h.meta && h.meta.gis && h.meta.gis.dataset;
      const b = await window.IntMapOS.execute('data.gis', { op: 'buffer', inputs: [hid], params: { radiusKm: 10 } });
      const bid = b.meta && b.meta.gis && b.meta.gis.dataset;
      const d = await window.IntMapOS.execute('data.gis', { op: 'dissolve', inputs: [bid] });
      out.chain = { acquired: !!hid, buffered: !!bid, dissolved: !!(d.meta && d.meta.gis && d.meta.gis.dataset), polygons: d.meta && d.meta.gis && d.meta.gis.count };
      // ③ the project, from Atlas
      const s = await window.IntMapOS.execute('data.gisProject', { action: 'save', name: 'gis-chain-audit' });
      const rr = await window.IntMapOS.execute('data.gisProject', { action: 'rerun', dataset: bid, params: { radiusKm: 20 } });
      const ls = await window.IntMapOS.execute('data.gisProject', { action: 'list' });
      const pid = s.meta && s.meta.gisProject && s.meta.gisProject.id;
      const op = await window.IntMapOS.execute('data.gisProject', { action: 'open', id: pid });
      const rm = await window.IntMapOS.execute('data.gisProject', { action: 'remove', id: pid });
      const m = (x) => (x && x.meta && x.meta.gisProject) || {};
      out.project = {
        saved: m(s).ok === true && !!pid,
        rebuilt: (m(rr).rebuilt || []).length,
        listed: (m(ls).projects || []).some((p) => p.id === pid),
        restored: m(op).restored || 0,
        removed: m(rm).ok === true,
      };
      return out;
    });

    expect(r.kinds['layer:earthquakes'], 'a features row is listed as features whether or not it is drawn').toBe('features');
    expect(r.kinds['layer:temp']).toBe('grid');
    expect(r.temp, 'the window is answered').toMatchObject({ ok: true, count: 256 });
    expect(asked.length, 'one request per block of positions, not one per pixel').toBeLessThanOrEqual(3);
    expect(Math.max(...asked), 'positions travel together').toBeGreaterThan(1);
    expect(r.eq.param, 'an undrawn features row is not refused for lacking a grid width').not.toBe('width');
    expect(r.eq.ok).toBe(false);
    expect(r.chain).toMatchObject({ acquired: true, buffered: true, dissolved: true, polygons: 1 });
    expect(r.project).toMatchObject({ saved: true, listed: true, removed: true });
    expect(r.project.rebuilt, 'changing the buffer re-computes it and the dissolve downstream').toBeGreaterThanOrEqual(2);
    expect(r.project.restored).toBeGreaterThan(0);
  } finally {
    await page.unroute(/https:\/\/api\.open-meteo\.com\/v1\/forecast\?.*/);
  }
});

/* ── the population of an area (js/population-grid.js) ─────────────────────────────────────────
   Measured 2026-11-16: `layer:` held no population grid with values, while Atlas's own guide promised
   「…その範囲の人口を集計」. The fixture is a REAL 8×8 answer of WorldPop's image service (central
   Tokyo, 2020) and its own service description, so what is checked is this app reading WorldPop's
   bytes — the stub only removes the network. */
test('the population of an area: WorldPop counts become a density and integrate back to people', async ({ app }) => {
  const page = app.page;
  const fs = await import('node:fs');
  /* one JSON file, because *.tif is ignored repository-wide: the bytes are WorldPop's own, base64 */
  const rec = JSON.parse(fs.readFileSync(new URL('./fixtures/worldpop-service.json', import.meta.url), 'utf8'));
  const tif = Buffer.from(rec.exportImage8x8Tokyo2020, 'base64');
  const svc = JSON.stringify(rec.service);
  const asked = [];
  const RE = /https:\/\/worldpop\.arcgis\.com\/.*/;
  await page.route(RE, (route) => {
    const u = new URL(route.request().url());
    asked.push(u.pathname.endsWith('/exportImage') ? (u.searchParams.get('size') + '@' + u.searchParams.get('time')) : 'meta');
    if (u.searchParams.get('f') === 'json') return route.fulfill({ status: 200, contentType: 'application/json', body: svc });
    return route.fulfill({ status: 200, contentType: 'image/tiff', body: tif });
  });
  try {
    const r = await page.evaluate(async () => {
      await window.IntMapLazy.need('gisCore');
      const A = window.IntMapGis.atlas;
      const cat = await A.catalogue();
      const row = cat.layers.find((x) => x.ref === 'layer:population');
      const zones = window.IntMapGis.data.add({ title: 'box', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon',
        coordinates: [[[139.56, 35.52], [139.92, 35.52], [139.92, 35.82], [139.56, 35.82], [139.56, 35.52]]] } }] });
      const zid = zones.id || (zones.dataset && zones.dataset.id);
      const win = { bounds: [139.56, 35.52, 139.92, 35.82], width: 8, height: 8, time: '2020' };
      const z = await A.run({ op: 'zonal', inputs: [zid, 'layer:population'], params: { stat: 'sum', total: 'areaIntegral', outName: 'pop' }, acquire: win });
      const props = z.ok ? window.IntMapGis.data.get(z.dataset.id).features()[0].properties : null;
      const plain = await A.run({ op: 'zonal', inputs: [zid, 'layer:population'], params: { stat: 'sum', outName: 'p2' }, acquire: win });
      const early = await A.run({ inputs: ['layer:population'], acquire: Object.assign({}, win, { time: '1990' }) });
      return { row: row && { payload: row.quantity.payload, licence: row.rights && row.rights.licence },
        zonal: { ok: z.ok, why: z.why || null, pop: props && props.pop, rule: props && props._totalRule, from: props && props._quantityFrom },
        plain: { ok: plain.ok, why: plain.detail && plain.detail.why }, early: { ok: early.ok, why: early.why } };
    });
    expect(r.row).toEqual({ payload: 'grid', licence: 'CC BY 4.0' });
    expect(r.zonal, 'the zones get a population').toMatchObject({ ok: true, rule: 'areaIntegral', from: 'band' });
    /* MEASURED 2026-11-16 against the live service at 240×168 (≈0.6 km pixels) over the same box:
       12,947,591 people, and 12,925,966 at 60×42 — the density integrates to one answer at any pixel
       size. This 8×8 window (≈4 km pixels, one native cell sampled per pixel) has to land within 10 %
       of it. Summing the raw counts of the 64 sampled cells instead gives 522,902 (25× too few), and a
       wrong cell area would be off by the same factor — so the band is what is being tested. */
    expect(r.zonal.pop).toBeGreaterThan(12947591 * 0.9);
    expect(r.zonal.pop).toBeLessThan(12947591 * 1.1);
    expect(r.plain, 'a density is never summed as if it were people').toEqual({ ok: false, why: 'summing-a-density' });
    expect(r.early, 'a year the service does not cover is refused by name').toEqual({ ok: false, why: 'time-not-covered' });
    expect(asked.filter((a) => a !== 'meta').every((a) => /^8,8@\d+$/.test(a))).toBe(true);
  } finally {
    await page.unroute(RE);
  }
});

test('atlas-population-coverage: the Atlas kernel paints and reports the same WorldPop footprint', async ({ app }) => {
  const { page } = app;
  const url = 'https://api.worldpop.org/v3/population';
  const posted = [];
  await page.route(url, route => {
    const { geojson, year } = route.request().postDataJSON();
    posted.push(geojson);
    return route.fulfill({ json: { total_population: 50, data_year: year, data_source: 'WorldPop test fixture' } });
  });
  try {
    const r = await page.evaluate(async () => {
      const host = window.IntMapKnowledgeHost();
      window._radiusFromPoint(144.5, 43);
      host.radiusItems[0].radiusKm = 8;
      host.measurePoints = [[142, 43], [142.125, 43], [142, 43.125]];
      const ask = () => window.IntMapOS.execute('data.populationIn', { target: 'radius', year: 2024 }, { source: 'atlas' });
      const first = await ask();
      const repeat = await ask();
      const result = first.observed?.exec?.population;
      const ids = result?.areas.map(area => area.objectId) || [];
      const painted = window.IntMapGeoEngine.layers.sourceData('nlq-poly-src')?.features || [];
      const item = window._imHlPolys.list().find(p => p.id === ids[0]);
      const matches = painted.filter(f => JSON.stringify(f.geometry) === JSON.stringify(item?.geo));
      return {
        status: first.status, repeat: repeat.status, objectIds: ids,
        repeatIds: repeat.observed?.exec?.population?.areas.map(area => area.objectId),
        result, geometry: item?.geo, sourceShape: matches[0]?.geometry, matchingShapes: matches.length,
      };
    });
    expect(r.status).toBe('completed');
    expect(r.repeat).toBe('completed');
    expect(r.repeatIds).toEqual(r.objectIds);
    expect(r.objectIds).toHaveLength(1);
    expect(r.result.requestedTarget).toBe('radius');
    expect(r.result.highlighted).toBe(true);
    expect(r.matchingShapes).toBe(1);
    expect(r.sourceShape).toEqual(r.geometry);
    expect(r.result.areaKm2).toBeCloseTo(area(r.sourceShape) / 1e6, 8);
    expect(posted).toHaveLength(r.result.areas[0].tiles);
    expect(r.result.areas[0].bounds[0]).toBeGreaterThan(144);
  } finally {
    await page.unroute(url);
    await page.evaluate(() => {
      window._imHlPolys?.clear();
      window.clearAllRadius();
      window.IntMapKnowledgeHost().measurePoints = [];
    });
  }
});

test('a deferred GIS import is inspectable and becomes visible only when requested', async ({ app }) => {
  const page = app.page;
  const result = await page.evaluate(async () => {
    await window.IntMapLazy.need('gisCore');
    const upload = window.GeoJSONUpload;
    const A = window.IntMapGis.atlas;
    const source = 'https://example.test/observations.geojson';
    const features = Array.from({ length: 1000 }, (_, id) => ({
      type: 'Feature', properties: { id, value: id % 2 ? 8 : 3 },
      geometry: { type: 'Point', coordinates: id % 2 ? [-177, 16] : [178, 11] },
    }));
    const fc = { type: 'FeatureCollection', features };
    const file = new File([JSON.stringify(fc)], 'observations.geojson', { type: 'application/geo+json' });
    const before = upload._items.length;
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()));
    const sourceSha256 = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
    const [imported] = await upload.handle([file], { draw: false, inspect: true, source, sourceSha256 });
    const derived = await A.run({ op: 'filter', inputs: [imported.datasetId], params: { where: [{ field: 'value', op: '>', value: 5 }] } });
    const origin = window.IntMapData.lineage(derived.dataset?.id)[0]?.provenance;
    const afterImport = upload._items.length;
    const nearby = await A.remote({ action: 'search', origins: ['held'], bounds: [179, 10, -179, 12] });
    const distant = await A.remote({ action: 'search', origins: ['held'], bounds: [30, 10, 35, 17] });
    const held = nearby.entries.find((e) => e.id === imported.datasetId);
    const read = await A.run({ inputs: [held.ref] });
    const drawn = await window.IntMapOS.execute('map.drawDataset', { dataset: imported.datasetId });
    return {
      imported: imported.description, before, afterImport, held, analysed: read.dataset?.id, origin, sourceSha256,
      distant: distant.entries.some((e) => e.id === imported.datasetId),
      drawn: drawn.status, afterDraw: upload._items.length,
    };
  });
  expect(result.imported).toMatchObject({ source: 'https://example.test/observations.geojson', format: 'geojson', bounds: [178, 11, -177, 16] });
  expect(result.origin).toMatchObject({ url: 'https://example.test/observations.geojson', sha256: result.sourceSha256 });
  expect(result.afterImport).toBe(result.before);
  expect(result.held.match.spatial).toBe('overlaps');
  expect(result.held.overlapBounds).toEqual([[179, 11, 180, 12], [-180, 11, -179, 12]]);
  expect(result.distant).toBe(false);
  expect(result.analysed).toBe(result.imported.id);
  expect(result.drawn).toBe('completed');
  expect(result.afterDraw).toBe(result.before + 1);
  await page.evaluate((id) => {
    const reads = window.tableReads = { all: 0, ranges: [], geometry: [], located: [] };
    const locate = window.GeoJSONUpload.fit;
    window.GeoJSONUpload.fit = (g) => { reads.located.push(g.coordinates); locate(g); };
    const ds = window.IntMapData.get(id);
    const attrs = ds.attributeRows, geom = ds.geometryAt;
    const all = ds.features;
    ds.features = () => { reads.all++; return all(); };
    ds.attributeRows = (from, n) => { reads.ranges.push([from, n]); return attrs(from, n); };
    ds.geometryAt = (i) => { reads.geometry.push(i); return geom(i); };
    window.IntMapGisPanel.open();
    window.restoreTableReads = () => {
      ds.features = all; ds.attributeRows = attrs; ds.geometryAt = geom;
      window.GeoJSONUpload.fit = locate; window.IntMapGisPanel.close();
      delete window.tableReads; delete window.restoreTableReads;
    };
  }, result.imported.id);
  try {
    await page.locator('.gis-ds-row').getByText('observations.geojson', { exact: true }).click();
    const table = page.locator('.gis-fields').last();
    await expect(table.getByRole('cell', { name: '199', exact: true })).toHaveCount(1);
    const reads = () => page.evaluate(() => {
      const { all, ranges, geometry, located } = window.tableReads;
      return { all, ranges: [...new Set(ranges.map((r) => r.join(',')))], geometry, located };
    });
    expect(await reads()).toEqual({ all: 0, ranges: ['0,200'], geometry: [], located: [] });
    await table.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    const last = table.getByRole('row').filter({ has: page.getByRole('cell', { name: '999', exact: true }) });
    await last.getByRole('button').click();
    expect(await reads()).toEqual({ all: 0, ranges: ['0,200', '800,200'], geometry: [999], located: [[-177, 16]] });
    const cell = last.getByRole('cell', { name: '999', exact: true });
    await cell.focus();
    await cell.press('Enter');
    const input = table.locator('.gis-cell-input');
    await expect(input).toBeFocused();
    await input.fill('cancelled');
    await input.press('Escape');
    await expect(cell).toHaveText('999');
    await cell.click();
    await input.fill('changed');
    await input.press('Enter');
    await expect(table.getByRole('cell', { name: 'changed', exact: true })).toBeVisible();
  } finally { await page.evaluate(() => window.restoreTableReads()); }
});

test('a deferred GeoTIFF import measures raster quality without mounting a layer', async ({ app }) => {
  const fixture = JSON.parse(readFileSync(new URL('./fixtures/worldpop-service.json', import.meta.url), 'utf8'));
  const source = 'https://example.test/population-grid.tif';
  const encoded = fixture.exportImage8x8Tokyo2020;
  const sourceSha256 = createHash('sha256').update(Buffer.from(encoded, 'base64')).digest('hex');
  const result = await app.page.evaluate(async ({ encoded, source, sourceSha256 }) => {
    const upload = window.GeoJSONUpload;
    const before = upload._items.length;
    const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
    const [receipt] = await upload.handle([new File([bytes], 'population-grid.tif')], { draw: false, inspect: true, source, sourceSha256 });
    const provenance = window.IntMapData.describe(receipt.datasetId)?.provenance;
    return { before, after: upload._items.length, receipt, provenance };
  }, { encoded, source, sourceSha256 });
  expect(result.provenance).toMatchObject({ url: source, sha256: sourceSha256 });
  expect(result.after).toBe(result.before);
  expect(result.receipt).toMatchObject({
    ok: true, grid: true, format: 'geotiff',
    description: { kind: 'raster', boundsBasis: 'measured', quality: { inspected: true } },
  });
  const { description } = result.receipt;
  expect(description.resolution.min).toBeGreaterThan(0);
  const band = description.quality.inspection.bands[0];
  expect(band.count).toBeGreaterThan(0);
  expect(band.count + band.nodataCount).toBe(description.count);
});

test('a stopped job opens all 51 saved rows and draws the same sourced points', async ({ page }) => {
  const jobId = '00000000-0000-4000-8000-000000000051';
  const taskId = 'selection';
  const outputId = 'job:' + jobId + '/' + taskId;
  const source = 'https://example.org/points.geojson';
  const features = Array.from({ length: 51 }, (_, i) => ({ type: 'Feature', properties: { row: i }, geometry: { type: 'Point', coordinates: [139 + i / 1000, 35] } }));
  const collection = { type: 'FeatureCollection', features };
  const output = { ...dataManifest(outputId, collection, { taskId, path: ['result'], sources: [{ url: source }] }),
    columns: ['row'], stored: 'inline' };
  const task = { task_id: taskId, status: 'refused', code: 'cost_cap', contract: { goal: 'Selected places' },
    result: { intermediate: true, sources: [{ url: source }], data: { output, result: collection } } };
  const job = { id: jobId, status: 'failed', tasks_total: 1, tasks_done: 1 };
  await page.addInitScript(() => {
    const id = '00000000-0000-4000-8000-0000000005e1';
    localStorage.setItem('sb-vpekfwdpurzejrrmacac-auth-token', JSON.stringify({
      access_token: 'hermetic.test.token', refresh_token: 'hermetic-test-refresh', token_type: 'bearer',
      expires_at: Math.floor(Date.now() / 1000) + 86400,
      user: { id, aud: 'authenticated', role: 'authenticated', email: 'gis-reader@example.invalid', app_metadata: {} },
    }));
  });
  const reads = [];
  await page.route(/\/rest\/v1\/atlas_job(?:s|_tasks)\?/, route => {
    const url = new URL(route.request().url());
    const jobRow = url.pathname.endsWith('/atlas_jobs');
    const taskRow = url.searchParams.get('task_id') === 'eq.' + taskId;
    if (url.searchParams.get(jobRow ? 'id' : 'job_id') !== 'eq.' + jobId) return route.fallback();
    reads.push(jobRow ? 'job' : taskRow ? 'output' : 'tasks');
    return route.fulfill({ json: jobRow ? [job] : [task], headers: { 'access-control-allow-origin': '*' } });
  });
  await bootPage(page);
  await page.waitForSelector('#btn-account .acct-av', { state: 'attached' });
  const status = await page.evaluate(async id => {
    await window.IntMapLazy.need('atlasConsole');
    const receipt = await window.IntMapOS.execute('jobs.status', { id });
    if (receipt.html) {
      const host = document.createElement('div');
      host.style.cssText = 'position:fixed;top:10px;left:10px;z-index:2147483647;background:white;color:black';
      host.innerHTML = receipt.html;
      document.body.append(host);
    }
    return { status: receipt.status, code: receipt.code };
  }, jobId);
  expect(status.status, JSON.stringify(status)).toBe('completed');
  expect(reads).toEqual(expect.arrayContaining(['job', 'tasks']));
  await page.getByRole('button', { name: 'Open table' }).click();
  const rows = page.locator('#gis-panel [data-ds] table tbody tr');
  await expect(rows).toHaveCount(51);
  await expect(rows.last()).toContainText('50');
  expect(reads).toContain('output');
  await page.getByRole('button', { name: 'Show on map' }).click();
  await expect.poll(() => page.evaluate(outputId => {
    const datasets = window.IntMapData.list().filter(ds => ds.provenance.output === outputId);
    const drawn = datasets.length === 1 && window.GeoJSONUpload.find(datasets[0].id);
    const data = drawn && window.__imap.getSource(drawn.sid)?.serialize().data;
    return data ? { count: data.features.length, last: data.features.at(-1).properties.row, url: datasets[0].provenance.file } : null;
  }, outputId)).toEqual({ count: 51, last: 50, url: source });
});
