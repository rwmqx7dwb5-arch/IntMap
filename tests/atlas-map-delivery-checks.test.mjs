import test from 'node:test';
import assert from 'node:assert/strict';
import { adoptedDrawings, answerForTarget, mapDeliveryOutcome, mapTargets } from '../js/atlas-map-delivery.js';
import { makeAtlasTurnResults } from '../js/atlas-turn-results.js';

const results=makeAtlasTurnResults();
const L=text=>text;
const draw=(id,objects)=>({act:{type:id,__deliveryId:id},ok:true,drew:[{surfaces:['shared'],objects:{shared:objects}}],meta:{produced:['map']}});

test('an explicit selection retains only adopted results, including a valid ID beside a missing ID',()=>{
  const exploratory=draw('explore',['delta']);
  const shipped=draw('coast',['sandbar']);
  for(const selection of [[],['unknown']]){
    const answer=results.delivery([exploratory,shipped],selection).answer;
    assert.deepEqual(answer,[]);
    const out=mapDeliveryOutcome({answerMode:'map',completion:'complete',mapDrawn:true,deliverables:selection},null,L,answer);
    assert.equal(out.mapDrawn,false);
    assert.equal(out.completion,'partial');
    assert.equal(out.unmet[0].mode,'map');
  }
  assert.deepEqual(results.delivery([exploratory,shipped],['unknown','coast']).answer,[shipped]);
});

test('all selected IDs on a shared source are observed after successors and removals',()=>{
  const first=draw('stations',['old-line','arch','junction']);
  const later=draw('line',['arch','new-line','harbor']);
  later.meta.compose={links:[{id:'new-line',replaces:'old-line'}]};
  const removal={act:{type:'object',__deliveryId:'remove'},ok:true,removedObjects:['junction']};
  const working=draw('explore',['unverified-line']);
  const answer=results.delivery([first,later,working,removal],['stations','line','remove']).answer;
  assert.deepEqual(mapTargets(adoptedDrawings(answer)),{sources:['shared'],objectIds:{shared:['arch','new-line','harbor']}});
  const witness={visible:[],bad:[],unconfirmed:[{name:'Harbour approach',objects:{seen:['arch','harbor'],unconfirmed:['new-line']}}]};
  const outcome=mapDeliveryOutcome({completion:'complete',answerMode:'map'},witness,L,answer);
  assert.equal(outcome.completion,'partial');
  assert.equal(outcome.unmet[0].state,'unobserved');
  assert.match(outcome.unmet[0].need,/new-line/);
});

test('the existing output failure names the requested map once in the answer',()=>{
  const gap={kind:'output',id:'output:map',mode:'map',code:'map_not_drawn'};
  const outcome=mapDeliveryOutcome({completion:'partial',answerMode:'map',deliverables:[],unmet:[gap]},null,L,[]);
  assert.deepEqual(outcome.unmet,[{...gap,state:'failed',need:'Requested map'}]);
});

test('the named answer and selected stable ID resolve independently of the most recent turn',()=>{
  const reply=(turn,owner,ids)=>({dataset:{turn:String(turn)},__atlCheckpoint:{owner,mapObjectIds:ids,attempt:turn}});
  const older=reply(2,'reader',['river:13']), newest=reply(3,'reader',['river:28']), another=reply(4,'other',['river:13']);
  const replies=[older,newest,another];
  assert.equal(answerForTarget(replies,'reader',{turn:'2'}),older.__atlCheckpoint);
  assert.equal(answerForTarget(replies,'reader',{ids:['river:13']}),older.__atlCheckpoint);
  assert.equal(answerForTarget(replies,'reader',{ids:['river:99']}),null);
});
