import { readFile, readdir } from 'node:fs/promises';
import { expect } from '@playwright/test';

export async function mapLibreFixtureModules(modules) {
  const dist = new URL('./', import.meta.resolve('maplibre-gl'));
  for (const name of (await readdir(dist)).filter(file => file.endsWith('.mjs') && !file.endsWith('-dev.mjs')))
    modules.set('/' + name, await readFile(new URL(name, dist), 'utf8'));
}

// A 4K frame proves even the last pixel, while a covered change does not
// contribute and a local change can only certify its own feature.
async function check4kPixels(page) {
  const out = await page.evaluate(async () => {
    const { makeRenderWitness } = await import('./render-witness.js');
    const w = 3840, h = 2160, source = 'survey';
    const canvas = document.createElement('canvas');
    Object.assign(canvas, { width: w, height: h });
    Object.assign(canvas.style, { width: w / 2 + 'px', height: h / 2 + 'px' });
    document.body.append(canvas);
    const ctx = canvas.getContext('2d');
    const stats = { sizes: [], redraws: 0 };
    const witness = makeRenderWitness({
      makeCanvas(width, height) {
        stats.sizes.push([width, height]);
        return Object.assign(document.createElement('canvas'), { width, height });
      },
    });
    const drawn = { observable: true, surfaces: { [source]: { state: 'drawn' } } };
    const paint = new Map();
    const anchor = (id, x, y) => ({ id, geometry: { type: 'Point', coordinates: [x, y] } });
    const features = [anchor('gauge', 300, 180), anchor('marker', 756, 478)];
    let mode;
    const adapter = {
      getStyle: () => ({ layers: [{ id: source, source, type: mode === 'features' ? 'circle' : 'raster' }] }),
      isVisible: () => true,
      getZoom: () => 5,
      getCanvas: () => canvas,
      project: ([x, y]) => ({ x, y }),
      getPaint: (_id, key) => paint.get(key),
      setPaint: (_id, key, value) => paint.set(key, value),
      queryRenderedFeatures: () => mode === 'features' ? features : [],
      sourceData: () => null,
      redraw() { stats.redraws++; draw(); },
    };
    function draw() {
      ctx.fillStyle = 'white';
      ctx.fillRect(0, 0, w, h);
      if (paint.get(mode === 'features' ? 'circle-opacity' : 'raster-opacity') === 0) return;
      ctx.fillStyle = 'coral';
      if (mode === 'features') ctx.fillRect(595, 355, 10, 10);
      else ctx.fillRect(w - 1, h - 1, 1, 1);
    }
    async function observe(nextMode, q = {}) {
      mode = nextMode;
      Object.assign(stats, { sizes: [], redraws: 0 });
      draw();
      const result = await witness.look(adapter, drawn, q, null, fn => fn(true));
      return { ...stats, result: result.surfaces[source] };
    }
    const rect = canvas.getBoundingClientRect();
    const measurements = {
      broad: await observe('image'),
      covered: await observe('image', {
        occluder: () => ({ left: rect.right - 20, right: rect.right, top: rect.bottom - 20, bottom: rect.bottom }),
      }),
      local: await observe('features', { objectIds: { [source]: ['gauge', 'marker'] } }),
    };
    canvas.width = 0;
    canvas.remove();
    return measurements;
  });
  expect(out.broad.result).toMatchObject({ verdict: 'seen', pixels: { changed: 1, looked: 3840 * 2160 } });
  expect(out.covered.result).toMatchObject({ verdict: 'unconfirmed', reason: 'no_pixel_change', pixels: { changed: 0 } });
  for (const measurement of [out.broad, out.covered]) {
    expect(measurement.redraws).toBe(2);
    expect(measurement.sizes.filter(([width, height]) => width === 3840 && height === 2160)).toHaveLength(1);
    expect(measurement.sizes.reduce((sum, [width, height]) => sum + width * height, 0)).toBeLessThanOrEqual(3840 * 2160 + 524288);
    expect(measurement.result.pixels.peakReadBytes).toBeLessThanOrEqual(4 * 1024 * 1024);
  }
  expect(out.local.result).toMatchObject({
    verdict: 'unconfirmed', reason: 'requested_features_unconfirmed',
    objects: { seen: ['gauge'], unconfirmed: ['marker'] }, pixels: { changed: 100 },
  });
  expect(out.local.sizes.every(([width, height]) => width <= 256 && height <= 256)).toBe(true);
}

// Compare an entirely offscreen line to an offscreen centreline whose stroke
// reaches the viewport. MapLibre loads its local worker and draws both itself.
async function checkMapLibrePixels(page) {
  const out = await page.evaluate(async () => {
    const { Map } = await import('./maplibre-gl.mjs');
    const { hasWitnessObjectIds, mapLibreWitnessObjects, OBJECT_WITNESS_HIDDEN, witnessLayer } = await import('./maplibre-object-witness.js');
    const { makeRenderWitness } = await import('./render-witness.js');
    const node = document.createElement('div');
    Object.assign(node.style, { width: '600px', height: '400px' });
    document.body.append(node);
    const features = {
      far: { type: 'Feature', properties: { id: 'far' }, geometry: { type: 'LineString', coordinates: [[120, 12], [121, 13]] } },
      edge: { type: 'Feature', properties: { id: 'edge' }, geometry: { type: 'LineString', coordinates: [] } },
    };
    const data = feature => ({ type: 'FeatureCollection', features: [feature].flat() });
    const map = new Map({
      container: node, center: [0, 0], zoom: 5, attributionControl: false,
      style: { version: 8, sources: {}, layers: [{ id: 'base', type: 'background', paint: { 'background-color': 'white' } }] },
    });
    await map.once('load');
    features.edge.geometry.coordinates = [100, 300].map(y => map.unproject([map.getCanvas().clientWidth + 3, y]).toArray());
    for (const [id, feature] of Object.entries(features)) {
      map.addSource(id, { type: 'geojson', data: data(feature) });
      map.addLayer({ id, source: id, type: 'line', paint: { 'line-color': 'coral', 'line-width': 18 } });
    }
    const lngLat = point => map.unproject(point).toArray();
    const station = (id, point) => ({
      type: 'Feature', properties: { id }, geometry: { type: 'Point', coordinates: lngLat(point) },
    });
    features.corridor = [station('origin', [80, 140]), station('destination', [520, 260]), {
      type: 'Feature', properties: { id: 'route' },
      geometry: { type: 'LineString', coordinates: [[80, 140], [520, 260]].map(lngLat) },
    }];
    map.addSource('corridor', { type: 'geojson', data: data(features.corridor) });
    map.addLayer({ id: 'route', type: 'line', source: 'corridor', layout: { visibility: 'none' },
      filter: ['==', ['geometry-type'], 'LineString'],
      paint: { 'line-color': 'purple', 'line-width': 4 } });
    map.addLayer({ id: 'stations', type: 'circle', source: 'corridor',
      filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-color': 'chartreuse' } });
    await map.once('idle');
    let copies = 0, redraws = 0;
    const witness = makeRenderWitness({
      makeCanvas(width, height) {
        copies++;
        return Object.assign(document.createElement('canvas'), { width, height });
      },
    });
    const adapter = {
      id: 'maplibre',
      witnessObjects(source, readers, ids) {
        if (!hasWitnessObjectIds(map.getSource(source))) return null;
        return mapLibreWitnessObjects(readers, ids, (layer, prop) => map.getPaintProperty(layer, prop), id => {
          const feature = { source, id };
          map.setFeatureState(feature, { [OBJECT_WITNESS_HIDDEN]: true });
          return () => map.removeFeatureState(feature, OBJECT_WITNESS_HIDDEN);
        });
      },
      isVisible: id => map.getLayoutProperty(id, 'visibility') !== 'none',
      sourceData: id => data(features[id]),
      getPaint(id, property) {
        try { return map.getPaintProperty(id, property); } catch (_) { return undefined; }
      },
      setPaint: (id, property, value) => map.setPaintProperty(id, property, value),
      redraw() { redraws++; map.redraw(); },
    };
    for (const name of ['getStyle', 'getZoom', 'getPitch', 'getProjection', 'getTerrain', 'getLayoutProperty',
      'getBounds', 'getCanvas', 'unproject', 'project', 'queryRenderedFeatures']) adapter[name] = map[name].bind(map);
    adapter.getLayout = adapter.getLayoutProperty;
    async function observe(id, objectIds) {
      copies = redraws = 0;
      const result = await witness.look(adapter, { observable: true, surfaces: { [id]: { state: 'drawn' } } },
        { objectIds }, null, callback => {
          map.once('render', () => callback(true));
          map.redraw();
        });
      return { copies, redraws, result: result.surfaces[id] };
    }
    const far = await observe('far');
    const requestedFar = await observe('far', { far: ['far'] });
    const edge = await observe('edge');
    const requestedEdge = await observe('edge', { edge: ['edge'] });
    const selection = { corridor: ['origin', 'destination', 'route'] };
    const partial = await observe('corridor', selection);
    map.setLayoutProperty('route', 'visibility', 'visible');
    await map.once('idle');
    const complete = await observe('corridor', selection);
    features.overlap = [
      { ...station('gauge', [240, 96]), properties: { id: 'gauge', radius: 4, group: 0 } },
      { ...station('cap', [258, 96]), properties: { id: 'cap', radius: 58, group: 1 } },
      { ...station('reference', [490, 95]), properties: { id: 'reference', radius: 7, group: 0 } },
    ];
    map.addSource('overlap', { type: 'geojson', data: data(features.overlap), promoteId: 'id' });
    map.addLayer(witnessLayer({ id: 'overlap', source: 'overlap', type: 'circle', layout: { 'circle-sort-key': ['get', 'group'] },
      paint: { 'circle-radius': ['get', 'radius'], 'circle-color': ['case', ['==', ['get', 'group'], 0], 'red', 'navy'] } }));
    await map.once('idle');
    const overlapping = await observe('overlap', { overlap: ['gauge', 'reference'] });
    map.remove();
    node.remove();
    return { far, requestedFar, edge, requestedEdge, partial, complete, overlapping };
  });
  expect(out.far).toMatchObject({ copies: 0, redraws: 0, result: { verdict: 'not_seen', reason: 'viewport', pixels: null } });
  expect(out.requestedFar).toMatchObject({
    copies: 0, redraws: 0,
    result: { verdict: 'not_seen', reason: 'viewport', objects: { outside: ['far'] } },
  });
  expect(out.edge.result).toMatchObject({ verdict: 'seen', reason: 'pixels_changed' });
  expect(out.requestedEdge.result).toMatchObject({ verdict: 'seen', objects: { seen: ['edge'], unconfirmed: [] } });
  expect(out.partial.result).toMatchObject({
    verdict: 'unconfirmed', reason: 'requested_features_unconfirmed',
    objects: { seen: ['origin', 'destination'], unconfirmed: ['route'] },
  });
  expect(out.overlapping.result.objects).toMatchObject({ seen: ['reference'], unconfirmed: ['gauge'] });
  expect(out.complete.result).toMatchObject({
    verdict: 'seen', reason: 'pixels_changed',
    objects: { seen: ['origin', 'destination', 'route'], unconfirmed: [] },
  });
}

export async function checkMapPixelWitness(page) {
  await check4kPixels(page);
  await checkMapLibrePixels(page);
}
