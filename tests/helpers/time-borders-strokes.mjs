import {readFileSync} from 'node:fs';
import {clipLines, detailedLineCoverage, makeRegion, ownPieces, segmentEvidence, PRESENT_EPS_KM} from '../../js/admin-present.js';
import {samePlace, SAME_PLACE_RECORDS, statedOtherwise} from '../../js/border-same-place.js';
import {liftFunction} from './lift-function.mjs';

const source=readFileSync(new URL('../../js/time-borders.js',import.meta.url),'utf8');
const strokeStart=source.indexOf('    const _strokeFor=(fc,t)=>');
const region=source.slice(source.indexOf('    function _prRegion(fc)'),strokeStart);
const painter=source.slice(strokeStart,source.indexOf('    const _presentSoon='));
const frontier=source.slice(source.indexOf('    const frontierObservers='),source.indexOf('    function _receipt('));

// Run the same worker-tile hand-over and source writes as the page. Tests can supply
// an already evaluated region to isolate clipping, or let the page derive it.
export function borderStrokePainter(day, bindings){
  const when=new Date(Math.floor(day/10000),Math.floor(day/100)%100-1,day%100);
  const deps={clipLines,detailedLineCoverage,makeRegion,ownPieces,segmentEvidence,PRESENT_EPS_KM,
    samePlace,SAME_PLACE_RECORDS,statedOtherwise,continuity:null,
    _tOf:new WeakMap([[bindings.shownFC,day]]),_drawnWhen:when,...bindings};
  const body=[
    'let active=true,_prTiles=null,_pr={},_localOf=new WeakMap(),localCourses=null;',
    liftFunction(source,'_whenYmd'),frontier,bindings._prRegion?'':region,painter,
    'return {paint:_presentNow,strokesAt:frontierStrokesAt};',
  ].join('\n');
  return new Function(...Object.keys(deps),body)(...Object.values(deps));
}
