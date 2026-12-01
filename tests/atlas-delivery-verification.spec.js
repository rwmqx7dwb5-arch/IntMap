import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

test.use({
  launchOptions: {
    args: ['--enable-webgl', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  },
});

test('a Cesium frame verifies painted feature IDs missed by box picking', async ({ page }) => {
  const fixture = 'https://cesium-fixture.test';
  const assets = new URL('../node_modules/cesium/Build/Cesium/', import.meta.url);
  const scripts = new Map(['cesium-style.js', 'cesium-layers.js', 'render-witness.js']
    .map(name => ['/' + name, new URL('../js/' + name, import.meta.url)]));
  const types = new Map([['.js', 'text/javascript'], ['.json', 'application/json'],
    ['.png', 'image/png'], ['.jpg', 'image/jpeg']]);

  await page.route(fixture + '/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/') {
      return route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><div id="map" style="width:480px;height:320px"></div>',
      });
    }
    const file = scripts.get(path) ?? (path.startsWith('/assets/') ? new URL(path.slice(8), assets) : null);
    const body = file && await readFile(file).catch(() => null);
    return body
      ? route.fulfill({ contentType: types.get(extname(path)), body })
      : route.fulfill({ status: 404 });
  });
  await page.goto(fixture);
  await page.evaluate(() => { window.CESIUM_BASE_URL = '/assets/'; });
  for (const path of ['/assets/Cesium.js', '/cesium-style.js', '/cesium-layers.js']) {
    await page.addScriptTag({ url: fixture + path });
  }

  const observed = await page.evaluate(async () => {
    const { makeRenderWitness } = await import('/render-witness.js');
    const { Cesium, IntMapCesiumLayers } = window;
    const widget = new Cesium.CesiumWidget(document.getElementById('map'), {
      baseLayer: false, useDefaultRenderLoop: false, requestRenderMode: true,
      maximumRenderTimeChange: Infinity, skyBox: false, skyAtmosphere: false,
    });
    const { scene, canvas } = widget;
    const collection = new Cesium.DataSourceCollection();
    const display = new Cesium.DataSourceDisplay({ scene, dataSourceCollection: collection });
    try {
      scene.fog.enabled = false;
      scene.camera.setView({
        destination: Cesium.Cartesian3.fromDegrees(0, 0, 1e6),
        orientation: { heading: 0, pitch: -Math.PI / 2, roll: 0 },
      });
      const layer = { id: 'sites', source: 'survey', type: 'circle', paint: { 'circle-color': '#d71930', 'circle-radius': 10 } };
      const features = [
        { id: 'west', geometry: { type: 'Point', coordinates: [-3, 1, 15_000] } },
        { id: 'east', geometry: { type: 'Point', coordinates: [2, -2, 15_000] } },
      ];
      const vector = IntMapCesiumLayers.makeVectorRenderer(Cesium);
      const dataSource = vector.build(layer, features, { zoom: 5, maxFeatures: 10 });
      await collection.add(dataSource);
      scene.preRender.addEventListener(() => display.update(Cesium.JulianDate.now()));
      const repaint = () => scene.requestRender();
      const redraw = () => { repaint(); widget.resize(); widget.render(); };
      // Build the visual primitives and give Cesium a frame to apply them.
      for (let frame = 0; frame < 3; frame++) {
        redraw();
        await new Promise(resolve => requestAnimationFrame(resolve));
      }
      const adapter = {
        id: 'cesium', getStyle: () => ({ layers: [layer] }), isVisible: () => true,
        getCanvas: () => canvas, getZoom: () => 5, getPaint: () => undefined,
        witnessObjects: (_source, _layers, ids) => vector.witnessObjects([dataSource], ids, repaint),
        queryRenderedFeatures([[left, top], [right, bottom]]) {
          const xs = [left, (left + right) / 2, right];
          const ys = [top, (top + bottom) / 2, bottom];
          return xs.flatMap(x => ys.flatMap(y => scene.drillPick(new Cesium.Cartesian2(x, y), 8)))
            .filter(hit => hit.id?.__fid != null).map(hit => ({ id: hit.id.__fid }));
        },
        triggerRepaint: repaint,
        redraw,
      };
      const witness = makeRenderWitness({
        makeCanvas: (width, height) => Object.assign(document.createElement('canvas'), { width, height }),
      });
      const result = await witness.look(adapter, { observable: true, surfaces: { survey: { state: 'drawn' } } },
        { objectIds: { survey: features.map(feature => feature.id) } }, null, inspect => {
          const remove = scene.postRender.addEventListener(() => { remove(); inspect(true); });
          redraw();
        });
      return result.surfaces.survey;
    } finally {
      display.destroy();
      widget.destroy();
    }
  });

  expect(observed).toMatchObject({
    rendered: 0, verdict: 'seen', reason: 'pixels_changed',
    objects: { seen: ['west', 'east'], unconfirmed: [] },
  });
  expect(observed.pixels.changed).toBeGreaterThan(0);
});
