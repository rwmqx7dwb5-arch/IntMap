import assert from 'node:assert/strict';
import test from 'node:test';
import { makeGisCrs } from '../js/gis-crs.js';
import { classifyOutput, mapRegistration, matchMapLandmarks } from '../js/gis-map-registration.js';
import { sourceLegendRecord } from '../js/gis-map-source.js';

const view = { width:120, height:90 };
const source = { kind:'page', url:'https://survey.example.test/key' };
const rows = [
  {id:'1',label:'Birch'}, {id:'2',label:'Fir'}, {id:'3a',label:'Alder'},
  {id:'3b',label:'Ash'}, {id:'4',label:'Willow'},
];

test('numbered legend pages retain later groups and disclose truncated inventories', () => {
  const classes = rows.slice(0,2);
  const text = 'Name of this survey\n1. Birch\n2. Fir\n   \n\n3a. Alder\n3b. Ash\n4. Willow';
  const verified = sourceLegendRecord({ classes }, { ...source, text }, classes);
  assert.equal(verified.inventory,'numbered-source-list');
  assert.deepEqual(verified.classes,rows);
  assert.equal(sourceLegendRecord({ classes }, { ...source, text, truncated:true }, classes).inventory,'transcribed-labels');
  assert.equal(sourceLegendRecord({ classes }, { ...source, text:text.replace(/3[ab]\. .+\n/g,'') }, classes).inventory,'transcribed-labels');
});

test('a figure legend includes each subgroup and binds the inventory to its source page and map version', () => {
  const text = ['Survey notes', '1. Introduction', 'Fig. B', 'Highlands', '1. Birch', '2. Fir',
    'Lowlands', '3a. Alder', '3b. Ash', '4. Willow', 'Tables', '1. Bibliography'].join('\n');
  const classes = rows.slice(0,2);
  const record = { ...source, text, id:'ev12' };
  const region = { heading:'Fig. B', endHeading:'Tables' };
  const result = sourceLegendRecord({ classes, region }, record, classes, { sha256:'abc', page:3 });
  assert.equal(result.inventory, 'numbered-source-list');
  assert.deepEqual(result.classes, rows);
  assert.deepEqual(result.region, { documentId:'ev12', sourceSha256:'abc', page:3, ...region,
    firstLine:3, lastLine:10, classLines: rows.map(({id},i) => ({ id, line:[5,6,8,9,10][i] })),
    headings:[{line:3,text:'Fig. B'}, {line:4,text:'Highlands'}, {line:7,text:'Lowlands'}] });
  assert.equal(sourceLegendRecord({ classes }, record, classes).inventory, 'transcribed-labels');
  const partialRegion = { heading:'Fig. B', endHeading:'Lowlands' };
  assert.equal(sourceLegendRecord({classes, region:partialRegion}, record, classes).inventory,'transcribed-labels');
  assert.equal(sourceLegendRecord({ classes, region:{heading:'Missing'} },record,classes).ok,false);
  assert.equal(sourceLegendRecord({ classes, region },{ ...record, text:text+'\nFig. B' },classes).ok,false);
  const page = { ...source, text:text.split('\n').slice(2,10).join('\n') };
  assert.deepEqual(sourceLegendRecord({ classes },page,classes).classes,rows);
  assert.equal(sourceLegendRecord({ classes },{ ...page, truncated:true },classes).inventory,'transcribed-labels');
});

test('classification separates the source inventory from represented classes and retained pixels', () => {
  const legend = rows.slice(0,2), shapes = [{classIndex:0},{classIndex:0},{classIndex:1}];
  const features = [{properties:{classId:'1',sourcePixels:23}}];
  const result = classifyOutput(legend, shapes, features,
    { method:'raster_digitization', classes:[{pixels:40},{pixels:15}] }, rows);
  assert.equal(result.identifiedClassCount,5);
  assert.equal(result.extractedClassCount,1);
  assert.deepEqual(result.requestedClassIds,['1','2']);
  assert.deepEqual(result.missingRequestedClassIds,['2']);
  assert.deepEqual(result.missingClassIds,['2','3a','3b','4']);
  assert.deepEqual(result.classes[0].distribution,{ classifiedPixels:40, registeredPixels:23, reference:null });
  assert.deepEqual(result.classes[1].distribution,{ classifiedPixels:15, registeredPixels:0, reference:null });
  assert.equal(result.classes[2].distribution.classifiedPixels,null);
});

test('source-space checks detect localized deformation and disclose unsampled regions', () => {
  const points = [[0,0],[120,0],[120,90],[0,90],[60,4],[114,48],[58,86],[8,49],
    [60,44],[58,45],[61,45],[8,7]];
  const shift = ([x,y]) => [18+x/100+(x===8&&y===7?0.04:0), 34-y/100];
  const candidate = points.map((pixel,i) => ({ name:'Tie '+(i+1), ground:shift(pixel), pixel }));
  const exercise = ordering => matchMapLandmarks(ordering, candidate, view, {});
  const matched = exercise(candidate);
  assert.deepEqual(matched.check, exercise(candidate.slice().reverse()).check);
  assert.ok(matched.check.some(row => row.pixel[0] === 8 && row.pixel[1] === 7));
  const rejected = mapRegistration(makeGisCrs(),view,{...matched,maxErrorM:100});
  assert.equal(rejected.why,'map-positional-tolerance-exceeded');
  const { spatialCoverage } = rejected.detail;
  assert.ok(spatialCoverage.checked.find(row=>row.region==='northwest').maxM>3000);
  assert.ok(spatialCoverage.checked.some(row=>row.region==='center'));
  assert.ok(spatialCoverage.unchecked.includes('southwest'));
});

test('automatic model choice is isolated from the final checks and their error threshold', () => {
  const controlPixels = [[5,5],[115,5],[115,85],[5,85],[60,5],[5,45],[100,50],[60,80]];
  const transform = ([x,y]) => [19+x/200+y*y/46000, 35-y/200+x*y/76000];
  const control = controlPixels.map(pixel => ({ pixel, ground:transform(pixel) }));
  const check = [[30,21],[75,61]].map(pixel => ({ pixel, ground:transform(pixel) }));
  const good = mapRegistration(makeGisCrs(),view,{ control, check, transformModel:'auto', maxErrorM:1 });
  assert.equal(good.transform.model,'quadratic');
  const displaced = check.map(({pixel,ground:[x,y]}) => ({pixel,ground:[x-0.09,y]}));
  const bad = mapRegistration(makeGisCrs(),view,{ control, check:displaced, transformModel:'auto', maxErrorM:1 });
  assert.equal(bad.why,'map-positional-tolerance-exceeded');
  assert.deepEqual(bad.detail.modelSelection,good.quality.modelSelection);
});
