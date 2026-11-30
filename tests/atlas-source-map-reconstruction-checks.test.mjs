import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sourceLegendRecord } from '../js/gis-map-source.js';
import { legendPixels, mapPixelExtent, mapRegistration, placeMapShapes, symbolShapes, traceMapPixels } from '../js/gis-map-registration.js';
import { rasterMapLines } from '../js/gis-map-raster-linework.js';
import { makeGisCrs } from '../js/gis-crs.js';
import { makeGisGeometry } from '../js/gis-geometry.js';
import { makeGisRaster } from '../js/gis-raster.js';

const legend = [{ id: 'fault', label: 'Fault', color: '#cc3154' }];

function pixels(width, height, ink) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const x = i % width, y = Math.floor(i / width);
    data.set(ink(x,y) ? [204,49,84,255] : [255,255,255,255], i * 4);
  }
  return { width, height, data };
}

test('masking an internal legend leaves both sides and confers no evidence under the frame', () => {
  const image = pixels(20, 12, (x,y) => x < 4 && y < 4 || x >= 16 && y >= 8 || x >= 8 && x < 12 && y < 6);
  const exclude = [[8,0,12,6]];
  const mask = legendPixels(image, legend, undefined, exclude);
  assert.deepEqual(mask.counts, { classes: [{ label: 'Fault', pixels: 32 }], unmatched: 184, ambiguous: 0, transparent: 0, excludedPixels: 24 });
  assert.equal(mask.values[2*20+2], 1);
  assert.equal(mask.values[9*20+17], 1);
  assert.equal(mask.values[2*20+9], 0);
  const extent = mapPixelExtent(image, undefined, exclude);
  assert.equal(extent.visible(9,2), false);
  assert.equal(symbolShapes(image, legend, [{classId:'fault',pixel:[9,2]}], undefined, exclude).ok, false);
  const marks = symbolShapes(image, legend, [{classId:'fault',pixel:[17,9]},{classId:'fault',pixel:[9,2]}], undefined, exclude);
  assert.equal(marks.shapes.length, 1);
  assert.equal(marks.rejected[0].reason, 'outside-observed-extent');
  assert.equal(mapPixelExtent(image, undefined, [[0,-1,3,3]]).why, 'map-invalid-crop');
});

test('parent and lettered child classes are both retained; a frame ending before a child is incomplete', () => {
  const rows = [{id:'1',label:'Parent'}, {id:'1a',label:'Coast'}, {id:'1b',label:'Upland'}, {id:'2',label:'Valley'}];
  const address = 'https://example.org/map.jpg';
  const doc = { kind:'page', url:'https://example.org/guide', text:'Key\n1. Parent\nInset\n1a. Coast\n1b. Upland\n2. Valley',
    figureLinks: [{ href: address, text:'Key' }] };
  const full = sourceLegendRecord({ classes:rows, region:{heading:'Key'} }, doc, rows, {addresses:[address]});
  assert.equal(full.inventory, 'numbered-source-list');
  assert.equal(full.coverage.fullFigure, 'verified');
  assert.deepEqual(full.classes, rows);
  const short = sourceLegendRecord({ classes:rows.slice(0,1), region:{heading:'Key',endHeading:'Inset'} },
    doc, rows.slice(0,1), {addresses:[address]});
  assert.equal(short.inventory, 'transcribed-labels');
  assert.equal(short.coverage.fullFigure, 'unconfirmed');
});

test('raster centreline keeps observed pieces, rejects a fill, and attributes each explicit bridge', async () => {
  const image = pixels(49, 33, (x,y) => y === 9 && (x >= 4 && x <= 13 || x >= 20 && x <= 27)
    || x >= 31 && x < 43 && y >= 18 && y < 29);
  const makeMask = () => legendPixels(image, legend, undefined, []);
  const read = await rasterMapLines(makeMask(), {maxWidthPx:3,minLengthPx:4});
  assert.equal(read.wide, 132);
  assert.equal(read.shapes.length, 2);
  assert.ok(read.shapes.every(shape => shape.sourceTrace.kind === 'observed' && shape.coordinates.every(([x,y]) => y === 9.5 && (x < 14 || x > 20))));
  const bridge = {classId:'fault',from:[13.5,9.5],to:[20.5,9.5],reason:'The mapped dash pattern continues along this section.'};
  const connected = await rasterMapLines(makeMask(), {maxWidthPx:3,bridges:[bridge]});
  assert.equal(connected.interpolated, 1);
  assert.deepEqual(connected.shapes.at(-1), { classIndex:0, type:'LineString',
    coordinates:[bridge.from,bridge.to], sourceTrace:{kind:'interpolated',reason:bridge.reason} });
  const falseBridge = {...bridge,from:[14.5,9.5]};
  const invalid = await rasterMapLines(makeMask(), {maxWidthPx:3,bridges:[falseBridge]});
  assert.equal(invalid.shapes.length, 2);
  assert.equal(invalid.rejectedBridges[0].reason, 'map-linework-bridge-unverified');
});

test('the inverse used by the source overlay reopens the identical pixel in a quadratic fit', () => {
  const crs = makeGisCrs();
  const size = {width:200,height:100};
  const ground = ([x,y]) => [12+x/100+0.000006*y*y, 58-y/80+0.000002*x*y];
  const tie = pixel => ({pixel,ground:ground(pixel)});
  const control = [[0,0],[200,0],[200,100],[0,100],[100,0],[100,100],[0,50],[200,50]].map(tie);
  const check = [[73,42],[178,69]].map(tie);
  const fit = mapRegistration(crs,size,{control,check,transformModel:'quadratic',maxErrorM:0.01});
  assert.equal(fit.ok,true);
  const pixel = [71,28];
  assert.ok(fit.unlocate(fit.locate(pixel)).every((v,i) => Math.abs(v-pixel[i]) < 1e-5));
});

test('touching raster holes preserve exactly the original class cells after placement', async () => {
  const geometry = makeGisGeometry();
  await geometry.ready();
  const cols = ['1111','1011','1101','1111'];
  const image = pixels(4,4,(x,y) => cols[y][x] === '1');
  const mask = legendPixels(image,legend);
  const traced = await traceMapPixels(makeGisRaster(),mask);
  assert.equal(traced.shapes.length,1);
  const ground = ([x,y]) => [10+x/100,36-y/100];
  const control = [[0,0],[4,0],[0,4],[4,4]].map(pixel => ({pixel,ground:ground(pixel)}));
  const fit = mapRegistration(makeGisCrs(),image,{control});
  const placed = placeMapShapes(geometry,fit,traced.shapes,legend);
  assert.equal(placed.validation.partitioned,1);
  assert.equal(placed.validation.invalid,0);
  assert.equal(placed.features.reduce((n,f) => n+f.properties.sourcePixels,0),14);
  for (let y=0; y<4; y++) for (let x=0; x<4; x++) {
    const point = {type:'Point',coordinates:ground([x+0.5,y+0.5])};
    assert.equal(placed.features.filter(f => geometry.attempt.intersects(f.geometry,point).value).length,Number(cols[y][x]));
  }
});

test('the offline catalogue finds source reconstruction and parcel history for unseen wording', async () => {
  globalThis.window ??= globalThis;
  const { makeAtlasCapabilities } = await import('../js/atlas-capabilities.js');
  const { makeAtlasCatalogText } = await import('../js/atlas-catalog-text.js');
  const caps = makeAtlasCapabilities({});
  caps.bindRuntime({ docs: makeAtlasCatalogText({}, {}) });
  const search = query => caps.search(query, {want:6,min:1}).ranked.map(row => row.id);
  for (const query of [
    '古い地質図を低い不透明度で現代の道路と重ねて、井戸のマークを地物にして',
    '論文のスキャンから破線だけ拾って地図上にトレースしたい',
    'Align a scanned forest survey to modern coordinates and trace the dashed stands',
  ]) assert.equal(search(query)[0], 'web.fetchFile', query);
  assert.ok(search('Which country governed this parcel on the eve of the enclave exchange?')
    .slice(0,2).includes('time.placeHistory'));
});
