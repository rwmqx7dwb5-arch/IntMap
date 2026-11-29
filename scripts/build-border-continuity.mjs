import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { CSHAPES_SOURCE } from './build-cshapes.mjs';

const OUTPUT = 'data/cshapes-continuity.json';
export const GOVERNANCE = {
  [OUTPUT]: {
    ...CSHAPES_SOURCE,
    builtBy:'scripts/build-border-continuity.mjs',
    retrievedAt:'2026-11-30',
    generatedAt:'2026-11-30',
    asOf:'2019-12-31',
    period:{start:'1886-01-01', end:'2019-12-31'},
    cadence:'static',
    cadenceBasis:{kind:'derived', observed:'Computed from the committed CShapes edition and the dated shared-course instruments in scripts/cshapes/review.json.',
      expires:'Rebuild and measure again if the reviewed CShapes rows, coordinates or cited instruments change.', canon:'scripts/build-border-continuity.mjs'},
    extent:'Worldwide, restricted to boundaries held by two polities on opposite sides in the final CShapes snapshot.',
    resolution:'One edge between consecutive stored CShapes vertices and one calendar day. Adjacent edges with identical evidence share a run.',
    method:'Intersect dated occupancy on both sides of each undirected edge. Gaps, holder changes and later local instruments shorten the uninterrupted span.',
    completeness:'Includes exact shared edges through the final CShapes date. Edges without matching vertices or bilateral occupancy have no inferred continuity.',
    accuracy:'Exact equality of the source coordinates. CShapes omits territorial changes under 10,000 square kilometres. The index supplies no surveyed coordinates or independent positional accuracy.',
    schema:'Ring IDs mapped to ordered, disjoint [first edge, last edge, inclusive start YYYYMMDD, polity ID, polity ID, optional review index] runs.',
    quality:{rows:3048, missing:0, outOfRange:0, duplicates:0},
    upstreams:[
      {publisher:CSHAPES_SOURCE.publisher,url:CSHAPES_SOURCE.url,licence:CSHAPES_SOURCE.licence,
        licenceUrl:CSHAPES_SOURCE.licenceUrl,attribution:true,paidBy:CSHAPES_SOURCE.paidBy,cite:CSHAPES_SOURCE.cite,
        retrievedAt:CSHAPES_SOURCE.retrievedAt},
      {publisher:'OpenHistoricalMap',url:'https://www.openhistoricalmap.org/',licence:'CC0 1.0',
        licenceUrl:'https://creativecommons.org/publicdomain/zero/1.0/',attribution:false,fields:'Geometry used by the reviewed cuts in the local CShapes input.'},
      {publisher:'United States Statutes at Large',url:'https://www.govinfo.gov/content/pkg/STATUTE-44/pdf/STATUTE-44-Pg2102.pdf',
        licence:'Published treaty facts (no text or charts reproduced)',attribution:false,fields:'Legal course and effective date of the reviewed local instrument.'},
      {publisher:'International Boundary Commission',url:'https://internationalboundarycommission.org/en/maps-coordinates/maps/section-e.php',
        licence:'Published geographic facts (no survey maps or listings reproduced)',attribution:false,fields:'The geographical reach of the reviewed instrument.'}
    ],
    priority:{rank:['Dated local instrument','Shared coordinates in the reviewed CShapes bundle'],
      over:'The latest applicable instrument limits how far back the detailed line can be used even when CShapes carries its coordinates farther back.'},
  }
};

const ymd = (r, i) => r[i] * 10000 + r[i + 1] * 100 + r[i + 2];
function nextDay(t) {
  const d = new Date(Date.UTC(Math.floor(t / 10000), Math.floor(t / 100) % 100 - 1, t % 100 + 1));
  return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
}
function edge(a, b) {
  const p = a.join(','), q = b.join(',');
  return p < q ? p + '|' + q : q + '|' + p;
}

// Direction of the polygon's land relative to a canonically oriented segment. Reversing
// a stored ring or tracing a hole must not exchange the two actual holders.
function winding(ring) {
  let area=0;
  for(let i=1;i<ring.length;i++){
    const a=ring[i-1],b=ring[i];
    let dx=b[0]-a[0];
    if(dx>180) dx-=360;
    if(dx < -180) dx+=360;
    area-=dx*(a[1]+b[1]);
  }
  return Math.sign(area);
}
const direction=(a,b)=>a[0]<b[0]||a[0]===b[0]&&a[1]<b[1]?1:-1;

/** An edge's two holders must persist without a single intervening missing day, altered
 * course or third holder. Either direction of travel through a ring describes the same edge.
 * Ring and row identity may change without changing a segment. No coordinates are duplicated. */
export function deriveContinuity(d, reviews = []) {
  const through = d.feats.reduce((last,row)=>Math.max(last,ymd(row,5)),0);
  reviews=[...reviews].sort((a,b)=>b.effective-a.effective || a.id.localeCompare(b.id));
  const windings=d.rings.map(winding);
  const holders = new Map(), ringRows = new Map();
  for (const r of d.feats) {
    for(const poly of r[8]) for(let h=0;h<poly.length;h++) {
      const ri=poly[h], side=windings[ri]*(h===0?1:-1);
      const span=[r[1],ymd(r,2),ymd(r,5),side];
      if (!ringRows.has(ri)) ringRows.set(ri, []);
      ringRows.get(ri).push(span);
      if (span[2] !== through) continue;
      const ring = d.rings[ri];
      for (let j = 1; j < ring.length; j++) {
        const k = edge(ring[j-1], ring[j]);
        if (!holders.has(k)) holders.set(k,new Map());
        const byOwner=holders.get(k), sign=direction(ring[j-1],ring[j])*side;
        byOwner.set(r[1],byOwner.has(r[1]) && byOwner.get(r[1])!==sign ? 0 : sign);
      }
    }
  }
  const shared = new Map();
  for (const [k, owners] of holders) {
    if(owners.size!==2) continue;
    const [a,b]=owners.values();
    if(a*b===-1) shared.set(k,{pair:[...owners.keys()].sort((a,b)=>a-b), owners, rows:new Set(), conflictEnd:0});
  }
  const uses = new Map();
  for (const [ri, rows] of ringRows) {
    const ring = d.rings[ri], matches = [];
    for (let j = 1; j < ring.length; j++) {
      const hit = shared.get(edge(ring[j-1], ring[j]));
      if (!hit) continue;
      const sign=direction(ring[j-1],ring[j]);
      for(const r of rows){
        if(hit.owners.get(r[0])===sign*r[3]) hit.rows.add(r);
        else hit.conflictEnd=Math.max(hit.conflictEnd,r[2]);
      }
      matches.push([j, hit]);
    }
    if (matches.length) uses.set(ri, matches);
  }
  for (const hit of shared.values()) {
    let from = -Infinity;
    for (const id of hit.pair) {
      let first = through;
      for (const [, s, e] of [...hit.rows].filter(r=>r[0]===id).sort((a,b)=>b[2]-a[2])) {
        if (nextDay(e) < first) break;
        first = Math.min(first, s);
      }
      from = Math.max(from, first);
    }
    if(hit.conflictEnd) from=Math.max(from,nextDay(hit.conflictEnd));
    hit.from = from;
  }
  const rings = {};
  for (const [ri, matches] of uses) {
    const runs = [];
    for (const [j, hit] of matches) {
      const [left,right] = hit.pair;
      const [a,b] = d.rings[ri].slice(j-1,j+1);
      const review = reviews.findIndex(r => r.sides.includes(left) && r.sides.includes(right) &&
        Math.max(a[0],b[0]) >= r.within[0] && Math.min(a[0],b[0]) <= r.within[2] &&
        Math.max(a[1],b[1]) >= r.within[1] && Math.min(a[1],b[1]) <= r.within[3]);
      const from = review < 0 ? hit.from : Math.max(hit.from,reviews[review].effective);
      const last = runs.at(-1);
      if (last && last[1] === j-1 && last[2] === from && last[3] === left && last[4] === right && (last[5] ?? -1) === review) last[1] = j;
      else runs.push(review < 0 ? [j,j,from,left,right] : [j,j,from,left,right,review]);
    }
    rings[ri] = runs;
  }
  return { source:d.src, through, reviews:reviews.map(({source,url,effective})=>({source,url,effective})), rings };
}

// Keep the static declaration in agreement with a measurement of every published run.
export function publishedContinuity(data,reviews) {
  const index=deriveContinuity(data,reviews);
  const meta=GOVERNANCE[OUTPUT];
  const measured={rows:0,missing:0,outOfRange:0,duplicates:0};
  const owners=new Set(data.feats.map(row=>row[1]));
  for (const [ri,runs] of Object.entries(index.rings)) {
    const length=data.rings[ri]?.length;
    let previous=0;
    for(const run of runs){
      measured.rows++;
      if(run.length<5||run.some(value=>!Number.isInteger(value))) measured.missing++;
      const [start,end,from,a,b,review]=run;
      if(!length||start<1||end<start||end>=length||from>index.through||
         a===b||!owners.has(a)||!owners.has(b)||(review!=null&&!index.reviews[review])) measured.outOfRange++;
      if(start<=previous) measured.duplicates++;
      previous=end;
    }
  }
  if(Object.keys(measured).some(key=>meta.quality[key]!==measured[key])){
    throw new Error('The derived continuity index differs from the release measurement: '+JSON.stringify(measured));
  }
  return {...meta,...index,quality:measured};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const s = readFileSync(new URL('../data/cshapes.js', import.meta.url), 'utf8');
  const data = JSON.parse(s.slice(s.indexOf('=')+1).trim().replace(/;$/, ''));
  const reviews = JSON.parse(readFileSync(new URL('./cshapes/review.json', import.meta.url),'utf8'));
  const body = JSON.stringify(publishedContinuity(data,reviews.sharedCourses))+'\n';
  const file = new URL('../data/cshapes-continuity.json', import.meta.url);
  if (process.argv.includes('--check')) {
    if (readFileSync(file,'utf8').trim() !== body.trim()) throw new Error('Regenerate data/cshapes-continuity.json with node scripts/build-border-continuity.mjs');
  } else writeFileSync(file, body);
  console.log('CShapes continuous shared edges: '+Buffer.byteLength(body)+' bytes');
}
