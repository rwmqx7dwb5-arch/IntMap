import test from 'node:test';
import assert from 'node:assert/strict';
import contains from '@turf/boolean-point-in-polygon';
import { refineMarineReference, marineExteriors } from '../scripts/build-historical-marine-reference.mjs';
import { unknownGround } from '../js/hist-knowledge-hatch.js';

const rect = (left,bottom,right,top) => [[left,bottom],[right,bottom],[right,top],[left,top],[left,bottom]];
const source = attribution => ({attribution});
const target = [{nm:'Test',polys:[[rect(0,0,3,2)]]}];
const dry = [[rect(0,0,3,2)]];
const coverage = [{polys:[[rect(0,0,1,2)]]}];
const hits = (result,point) => result.areas.features.some(feature => contains(point,feature));

test('the reference identifies marine water, keeps enclosed water for dated evidence, and preserves unmatched islands', () => {
  const outer = rect(0,0,2,2);
  const pond = rect(.5,.5,1.5,1.5);
  const hulls = marineExteriors([{p:[outer,pond],b:[0,0,2,2]}]).map(({p}) => p);
  const geometry = {type:'MultiPolygon',coordinates:refineMarineReference(dry[0],hulls)};
  assert.ok(!contains([2.5,1],geometry));
  assert.ok(contains([1,1],geometry));
  assert.deepEqual(refineMarineReference([rect(4,0,5,1)],hulls),[[rect(4,0,5,1)]]);
});

test('the physical reference excludes offshore hatch and dated evidence can restore past land', () => {
  const land = refineMarineReference(dry[0],[[rect(0,0,2,2)]]);
  const marineReference = {source:source('Marine reference')};
  const result = unknownGround(target,coverage,{ land,marineReference,res:.25 });
  assert.equal(result.measure.pct,50);
  assert.ok(hits(result,[1.5,1]));
  assert.ok(!hits(result,[2.5,1]));
  assert.equal(result.referenceSurfaceSources[0].source.attribution,'Marine reference');
  const oldLand = {type:'Feature',properties:{surface:'land'},geometry:{type:'Polygon',coordinates:[rect(2,0,2.75,2)]}};
  const evidence = [{priority:3,source:source('Dated survey'),features:[oldLand]}];
  const dated = unknownGround(target,coverage,{ land,marineReference,evidence,res:.25 });
  assert.equal(dated.measure.pct,50);
  assert.ok(dated.datedMeasure.pct < dated.measure.pct);
  assert.ok(hits(dated,[2.5,1]));
  assert.ok(!hits(dated,[2.9,1]));
});
