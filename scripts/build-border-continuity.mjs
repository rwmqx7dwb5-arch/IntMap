import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import clipping from 'polygon-clipping';
import { CSHAPES_SOURCE } from './build-cshapes.mjs';

const OUTPUT = 'data/cshapes-continuity.json';
export const GOVERNANCE = {
  [OUTPUT]: {
    ...CSHAPES_SOURCE,
    builtBy:'scripts/build-border-continuity.mjs',
    retrievedAt:'2026-11-30',
    generatedAt:'2026-11-30',
    asOf:'2026-11-30',
    period:{start:'1886-01-01', end:'2026-11-30'},
    cadence:'static',
    cadenceBasis:{kind:'derived', observed:'Computed from the committed CShapes edition and the dated shared-course instruments in scripts/cshapes/review.json.',
      expires:'Rebuild and measure again if the reviewed CShapes rows, coordinates or cited instruments change.', canon:'scripts/build-border-continuity.mjs'},
    extent:'Shared edges in the final worldwide CShapes snapshot, sourced local boundary areas and an index of regional interior editions.',
    resolution:'Shared intervals between successive vertices from either side on an exactly collinear CShapes line, dated to one calendar day.',
    method:'Partition each integer-grid line at vertices from all dated outlines and intersect the occupancy of both sides on each interval. Gaps, holder changes and later local instruments shorten its uninterrupted span.',
    completeness:'Worldwide shared-edge evidence ends in 2019. Each reviewed local course, partition and area states its dates and footprint; there is no worldwide extension.',
    accuracy:'Exact equality of the CShapes coordinates, without independent positional accuracy. Dated local courses carry their own geometry and positional evidence.',
    schema:'rings maps ring IDs to whole-edge runs [first edge, last edge, inclusive start YYYYMMDD, polity ID, polity ID, optional review index]. parts maps ring and edge IDs to the same evidence with integer start/end offsets from the directed edge origin on its longitude axis (latitude for vertical edges). scale gives grid units per degree. nodes lists [edge start, edge end, ...interior source vertices] on collinear overlaps for drawing any source year, in ascending axis order. reviews lists each dated instrument (source, url, effective day) and, where the instrument states it, displacement: the largest distance in metres between the course it replaced and the new one, within a box.',
    quality:{rows:2973, missing:0, outOfRange:0, duplicates:0},
    upstreams:[
      {publisher:CSHAPES_SOURCE.publisher,url:CSHAPES_SOURCE.url,licence:CSHAPES_SOURCE.licence,
        licenceUrl:CSHAPES_SOURCE.licenceUrl,attribution:true,paidBy:CSHAPES_SOURCE.paidBy,cite:CSHAPES_SOURCE.cite,
        retrievedAt:CSHAPES_SOURCE.retrievedAt},
      {publisher:'F. P. Moreno · Annales de géographie',url:'https://www.persee.fr/doc/geo_0003-4010_1903_num_12_61_6000',licence:'Public domain',
        attribution:false,paidBy:'Lucien Gallois — Carte comparative de la frontière argentino-chilienne',fields:'Plate I, the red-cross course of the November 1902 award before the survey.'},
      {publisher:'OpenHistoricalMap',url:'https://www.openhistoricalmap.org/',licence:'CC0 1.0',
        licenceUrl:'https://creativecommons.org/publicdomain/zero/1.0/',attribution:false,fields:'Geometry used by the reviewed cuts in the local CShapes input.'},
      {publisher:'United States Statutes at Large',url:'https://www.govinfo.gov/content/pkg/STATUTE-44/pdf/STATUTE-44-Pg2102.pdf',
        licence:'Published treaty facts (no text or charts reproduced)',attribution:false,fields:'Legal course and effective date of the reviewed local instrument.'},
      {publisher:'International Boundary Commission',url:'https://internationalboundarycommission.org/en/maps-coordinates/maps/section-e.php',
        licence:'Published geographic facts (no survey maps or listings reproduced)',attribution:false,fields:'The geographical reach of the reviewed instrument.'},
      {publisher:'International Boundary Commission',url:'https://www.internationalboundarycommission.org/en/maps-coordinates/coordinates.php',
        licence:'Open Government Licence – Canada',licenceUrl:'https://open.canada.ca/en/open-government-licence-canada',attribution:true,
        fields:'Version 1.3 cartographic international boundary course, derived from NAD83 monuments and turning points.'},
      {publisher:'Kingdoms of Belgium and the Netherlands',url:'https://zoek.officielebekendmakingen.nl/trb-2016-196-n1.html',
        licence:'Published treaty facts and derived geographic coordinates (no annex image reproduced)',attribution:true,
        fields:'Articles 2–3, the ETRS89 coordinates and a digitization of the former boundary from the 1:5,000 annex.'},
      {publisher:'United States Department of State',url:'https://purl.stanford.edu/jd523yw3613',
        licence:'Public domain',attribution:false,fields:'2012 LSIB enclave geometry retained by OpenHistoricalMap.'},
      {publisher:'Ministry of External Affairs, Government of India',url:'https://sansad.in/getFile/loksabhaquestions/annex/13/AU901.pdf?source=pqals',
        licence:'Published transfer facts (no text or maps reproduced)',attribution:false,fields:'Date and parties of the India–Bangladesh enclave exchange.'},
      {publisher:'Ministry of Land, Infrastructure, Transport and Tourism (Japan)',url:'https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N03-2026.html',
        licence:'CC BY 4.0',licenceUrl:'https://creativecommons.org/licenses/by/4.0/',attribution:true,
        fields:'Dated administrative observations used to delimit inland continuity after the last CShapes date.'},
      {publisher:'Natural Earth',url:'https://www.naturalearthdata.com/',licence:'public domain',
        licenceUrl:'https://www.naturalearthdata.com/about/terms-of-use/',attribution:false,
        fields:'The published reference edition used to cross-check regional interior membership.'},
      {publisher:'Constitutional and Mainland Affairs Bureau, Hong Kong',url:'https://www.cmab.gov.hk/en/issues/jd2.htm',
        licence:'Published treaty facts (no text or maps reproduced)',attribution:false,fields:'Dates and roles before and after the handover.'},
      {publisher:'Government of the Hong Kong Special Administrative Region',url:'https://www.basiclaw.gov.hk/en/basiclaw/preamble.html',
        licence:'Published legal facts (no text or maps reproduced)',attribution:false,fields:'Sovereignty and establishment of the Hong Kong SAR.'}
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
// Canonical line on the bundle's integer coordinate grid. The CShapes writer records
// its precision. No distance tolerance, approximate slope or rounding of off-grid
// coordinates can turn two nearby frontiers into the same line.
function projectedEdge(a, b, scale) {
  if (Math.abs(a[0] - b[0]) > 180) return null;
  const x = Math.round(a[0] * scale), y = Math.round(a[1] * scale);
  const u = Math.round(b[0] * scale), v = Math.round(b[1] * scale);
  if (x / scale !== a[0] || y / scale !== a[1] || u / scale !== b[0] || v / scale !== b[1]) return null;
  let dx = u - x, dy = v - y;
  if (!dx && !dy) return null;
  const start = dx ? x : y, end = dx ? u : v;
  let n = Math.abs(dx), m = Math.abs(dy);
  while (m) [n,m] = [m,n % m];
  const divisor = start < end ? n : -n;
  dx /= divisor;
  dy /= divisor;
  const xy = x * dy, yx = y * dx;
  const intercept = Number.isSafeInteger(xy) && Number.isSafeInteger(yx) && Number.isSafeInteger(xy-yx) ?
    xy-yx : BigInt(x)*BigInt(dy)-BigInt(y)*BigInt(dx);
  return {key:dx+','+dy+','+intercept, start, end};
}

// An exact edge hash also needs the opposite ring's intermediate vertices when
// no detailed tiles are available. Index all source years: this describes the
// geometry for drawing and makes no claim about bilateral continuity.
function strokeNodes(d,scale){
  const lines=new Map();
  for(const ring of d.rings) for(let j=1;j<ring.length;j++){
    let a=ring[j-1], b=ring[j];
    const edge=projectedEdge(a,b,scale);
    if(!edge) continue;
    if(edge.start>edge.end) [a,b]=[b,a];
    const first=lines.get(edge.key);
    if(!first){ lines.set(edge.key,{a,b}); continue; }
    if(first.a[0]===a[0] && first.a[1]===a[1] && first.b[0]===b[0] && first.b[1]===b[1]) continue;
    // On a fixed supporting line one monotone coordinate identifies the vertex.
    const axis=a[0]===b[0]?1:0;
    (first.others??=new Map()).set(a[axis]+','+b[axis],[a,b]);
  }
  const nodes=[];
  for(const {a,b,others} of lines.values()){
    if(!others) continue;
    const axis=a[0]===b[0]?1:0;
    const points=new Map([[a[axis],a],[b[axis],b]]);
    for(const [u,v] of others.values()){ points.set(u[axis],u); points.set(v[axis],v); }
    const ordered=[...points.keys()].sort((x,y)=>x-y);
    const offsets=new Map(ordered.map((value,i)=>[value,i]));
    function record(u,v){
      const i=offsets.get(u[axis])+1, end=offsets.get(v[axis]);
      if(i<end) nodes.push([u,v,...ordered.slice(i,end).map(value=>points.get(value))]);
    }
    record(a,b);
    for(const [u,v] of others.values()) record(u,v);
  }
  return nodes;
}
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

// Each atom of a line must have two distinct holders on opposite sides at the closing
// date. Follow both holders back across consecutive days. A conflicting holder, a
// gap or a reversal of the occupied side ends the proof, even on the identical line.
function uninterrupted(active, through) {
  const owners = new Map();
  for (const edge of active) for (const [id,,end,land] of edge.rows) {
    if (end !== through) continue;
    const side = edge.sign * land;
    owners.set(id,owners.has(id) && owners.get(id)!==side ? 0 : side);
  }
  if (owners.size !== 2) return null;
  const [a,b] = [...owners.keys()].sort((i,j)=>i-j);
  if (owners.get(a)*owners.get(b)!==-1) return null;
  const left = [], right = [];
  let conflictEnd=0;
  for (const edge of active) for (const row of edge.rows) {
    const [id,,end,land] = row;
    if (owners.get(id)!==edge.sign*land) conflictEnd=Math.max(conflictEnd,end);
    else (id===a?left:right).push(row);
  }
  function firstDay(rows) {
    let first=through;
    for (const [,start,end] of rows.sort((r,s)=>s[2]-r[2])) {
      if (nextDay(end)<first) break;
      first=Math.min(first,start);
    }
    return first;
  }
  return [Math.max(firstDay(left),firstDay(right),conflictEnd ? nextDay(conflictEnd) : -Infinity),a,b];
}

function sameEvidence(a,b) {
  return a[2]===b[2] && a[3]===b[3] && a[4]===b[4] && a[5]===b[5];
}

export function deriveContinuity(d,reviews=[]) {
  const through=d.feats.reduce((last,row)=>Math.max(last,ymd(row,5)),0);
  const scale=10**(d.precision?.decimals??5);
  reviews=[...reviews].sort((a,b)=>b.effective-a.effective || a.id.localeCompare(b.id));
  const windings=d.rings.map(winding), rows=d.rings.map(()=>[]);
  for (const row of d.feats) for (const poly of row[8]) for (let h=0;h<poly.length;h++) {
    const ri=poly[h];
    rows[ri].push([row[1],ymd(row,2),ymd(row,5),windings[ri]*(h===0?1:-1)]);
  }
  // Most lines belong only to one country's coastline. Do not allocate historical
  // edge lists for them. A line is a candidate if two closing owners touch it
  // anywhere; the sweep below still demands overlap on that particular interval.
  const closingLines=new Map(), lines=new Map();
  for (let ri=0;ri<rows.length;ri++) {
    const ids=new Set(rows[ri].filter(r=>r[2]===through).map(r=>r[0]));
    if (!ids.size) continue;
    const ring=d.rings[ri];
    for (let j=1;j<ring.length;j++) {
      const edge=projectedEdge(ring[j-1],ring[j],scale);
      if (!edge || lines.has(edge.key)) continue;
      for (const id of ids) {
        if (!closingLines.has(edge.key)) closingLines.set(edge.key,id);
        else if (closingLines.get(edge.key)!==id) {
          lines.set(edge.key,[]);
          break;
        }
      }
    }
  }
  closingLines.clear();
  const matches=d.rings.map(()=>[]);
  for (let ri=0;ri<rows.length;ri++) {
    if (!rows[ri].length) continue;
    const ring=d.rings[ri];
    for (let j=1;j<ring.length;j++) {
      const e=projectedEdge(ring[j-1],ring[j],scale), list=e&&lines.get(e.key);
      if (list) list.push({ri,j,start:e.start,end:e.end,sign:Math.sign(e.end-e.start),rows:rows[ri]});
    }
  }
  for (const edges of lines.values()) {
    // On one supporting line, endpoints are integers on a monotone axis (longitude,
    // or latitude for a vertical line). Sweep every endpoint, including historical
    // ones: one side can have moved on only half of today's longer edge.
    const events=[];
    for (const edge of edges) {
      events.push([Math.min(edge.start,edge.end),true,edge],[Math.max(edge.start,edge.end),false,edge]);
    }
    events.sort((a,b)=>a[0]-b[0]);
    const active=new Set();
    for (let i=0;i<events.length;) {
      const lo=events[i][0];
      while (i<events.length && events[i][0]===lo) {
        const [,begin,edge]=events[i++];
        if (begin) active.add(edge); else active.delete(edge);
      }
      if (i===events.length || active.size<2) continue;
      const hi=events[i][0], evidence=uninterrupted(active,through);
      if (!evidence) continue;
      const [first,left,right]=evidence;
      const edge=active.values().next().value, ring=d.rings[edge.ri], a=ring[edge.j-1], b=ring[edge.j];
      const point=k=>a.map((v,c)=>v+(b[c]-v)*(k-edge.start)/(edge.end-edge.start));
      const u=point(lo), v=point(hi);
      const review=reviews.findIndex(r=>r.sides.includes(left)&&r.sides.includes(right)&&
        Math.max(u[0],v[0])>=r.within[0] && Math.min(u[0],v[0])<=r.within[2] &&
        Math.max(u[1],v[1])>=r.within[1] && Math.min(u[1],v[1])<=r.within[3]);
      const from=review<0?first:Math.max(first,reviews[review].effective);
      for (const e of active) {
        const spans=matches[e.ri][e.j]??=[];
        const start=Math.min(Math.abs(lo-e.start),Math.abs(hi-e.start));
        const end=start+hi-lo, span=[start,end,from,left,right];
        if (review>=0) span.push(review);
        const prev=spans.at(-1);
        if (prev && sameEvidence(prev,span) && (prev[1]===start||prev[0]===end)) {
          prev[0]=Math.min(prev[0],start); prev[1]=Math.max(prev[1],end);
        } else spans.push(span);
      }
    }
  }
  const rings={}, parts={};
  for (let ri=0;ri<matches.length;ri++) {
    const ring=d.rings[ri], runs=[];
    matches[ri].forEach((spans,j)=>{
      const axis=ring[j][0]===ring[j-1][0]?1:0;
      const length=Math.abs(Math.round(ring[j][axis]*scale)-Math.round(ring[j-1][axis]*scale));
      const [span]=spans;
      if (spans.length!==1 || span[0]!==0 || span[1]!==length) {
        (parts[ri]??={})[j]=spans.sort((a,b)=>a[0]-b[0]);
        return;
      }
      const last=runs.at(-1);
      if (last&&last[1]===j-1&&sameEvidence(last,span)) last[1]=j;
      else runs.push([j,j,...span.slice(2)]);
    });
    if (runs.length) rings[ri]=runs;
  }
  return {source:d.src,through,reviews:reviews.map(({source,url,effective,displacement})=>({source,url,effective,
    ...(displacement?{displacement:{metres:displacement.metres,within:displacement.within}}:{})})),scale,parts,rings,nodes:strokeNodes(d,scale)};
}

function validDay(day) {
  if (!Number.isInteger(day)) return false;
  const year = Math.floor(day / 10000), month = Math.floor(day / 100) % 100, dayOfMonth = day % 100;
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, dayOfMonth);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === dayOfMonth;
}

const digest = data => createHash('sha256').update(data).digest('hex');
const sha256 = /^[0-9a-f]{64}$/;
const neDir = new URL('../data/ne-countries/', import.meta.url);
function regionalInputs() {
  const {gov} = JSON.parse(readFileSync(new URL('index.json', neDir), 'utf8'));
  return {
    cshapes: digest(readFileSync(new URL('../data/cshapes.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n')),
    modern: digest(readFileSync(new URL('ne_10m_admin_0_countries.json.gz', neDir))),
    modernSource: {source: gov.publisher, url: gov.url, asOf: gov.asOf},
  };
}

function validArea(geometry, bounds) {
  const components = geometry?.type === 'Polygon' ? [geometry.coordinates] :
    geometry?.type === 'MultiPolygon' ? geometry.coordinates : [];
  return Array.isArray(components) && components.length > 0 && components.every(polygon =>
    Array.isArray(polygon) && polygon.length > 0 && polygon.every(ring => {
    if (!Array.isArray(ring) || ring.length < 4 || !ring.every(point => Array.isArray(point) && point.length === 2 &&
      point.every(Number.isFinite) && bounds[0] <= point[0] && point[0] <= bounds[2] &&
      bounds[1] <= point[1] && point[1] <= bounds[3])) return false;
    const [x0, y0] = ring[0];
    return ring.at(-1)[0] === x0 && ring.at(-1)[1] === y0 &&
      ring.slice(1).some(([x, y], i) => (ring[i][0] - x0) * (y - y0) !== (ring[i][1] - y0) * (x - x0));
  }));
}

function publishedRegion(course, data, through, inputs) {
  const {owner, observations, interiorFile, since, modernId} = course;
  const row = data.feats.find(row => row[1] === owner && ymd(row, 5) === through);
  const invalid = what => { throw new Error('Invalid regional interior for ' + course.id + ': ' + what); };
  if (!/^data\/cshapes-continuity\.[a-z0-9-]+\.json\.gz$/.test(interiorFile) ||
      !row || !course.source || !course.url || !course.licence || !course.observationBasis ||
      !course.localId || !validDay(since) || since !== nextDay(through) || !modernId ||
      !Array.isArray(observations) || observations.length < 2 || observations[0].day > through ||
      observations.at(-1).day < since ||
      !observations.every((o, i) => validDay(o.day) && /^https:\/\//.test(o.url) &&
        sha256.test(o.sha256) && (!i || o.day > observations[i - 1].day))) invalid('review');
  const bytes = readFileSync(new URL('../' + interiorFile, import.meta.url));
  const doc = JSON.parse(gunzipSync(bytes));
  const {bbox, interior, modern, modernMatchesInterior, modernSource, variation} = doc;
  const observedThrough = observations.at(-1).day;
  if (doc.v !== 1 || doc.id !== course.id || !(bbox?.length === 4 && bbox.every(Number.isFinite)) ||
      bbox[0] < -180 || bbox[1] < -90 || bbox[2] > 180 || bbox[3] > 90 ||
      !(bbox[0] < bbox[2] && bbox[1] < bbox[3]) || doc.projection !== course.projection ||
      JSON.stringify(observations) !== JSON.stringify(doc.observations) ||
      doc.gov?.method !== course.observationBasis || doc.gov?.url !== course.url ||
      doc.gov?.publisher !== course.source || doc.gov?.quality?.rows !== observations.length) invalid('bundle metadata');
  if (doc.inputs?.cshapes?.through !== through || doc.inputs.cshapes.sha256 !== inputs.cshapes ||
      doc.inputs?.modern?.sha256 !== inputs.modern || doc.inputs.modern.id !== modernId ||
      !modernSource || Object.keys(inputs.modernSource).some(k => inputs.modernSource[k] !== modernSource[k]))
    invalid('national reference editions changed. Regenerate with scripts/build-border-interiors.py');
  if (!validArea(interior, bbox) || typeof modernMatchesInterior !== 'boolean' ||
      (modernMatchesInterior && modern !== null) || (modern !== null && !validArea(modern, bbox)) ||
      (variation !== null && !validArea(variation, bbox))) invalid('polygon geometry');
  return {...course, ownerName: row[0], observedThrough, bbox, interiorSha256: digest(bytes)};
}

// Keep the static declaration in agreement with a measurement of every published run.
export function publishedContinuity(data,reviews,localCourses=[]) {
  const index=deriveContinuity(data,reviews);
  const meta=GOVERNANCE[OUTPUT];
  const measured={rows:0,missing:0,outOfRange:0,duplicates:0};
  const owners=new Set(data.feats.map(row=>row[1]));
  function measure(runs,min,max,partial) {
    let previous=-1;
    for(const run of runs){
      measured.rows++;
      if(run.length<5||run.some(value=>!Number.isInteger(value))) measured.missing++;
      const [start,end,from,a,b,review]=run;
      if(!Number.isFinite(max)||start<min||end>max||(partial?end<=start:end<start)||from>index.through||
         a===b||!owners.has(a)||!owners.has(b)||(review!=null&&!index.reviews[review])) measured.outOfRange++;
      if(partial?start<previous:start<=previous) measured.duplicates++;
      previous=end;
    }
  }
  for(const [ri,runs] of Object.entries(index.rings)) measure(runs,1,data.rings[ri]?.length-1,false);
  for(const [ri,edges] of Object.entries(index.parts)) for(const [j,runs] of Object.entries(edges)){
    const ring=data.rings[ri], a=ring?.[j-1], b=ring?.[j];
    const axis=a&&b&&a[0]===b[0]?1:0;
    const max=a&&b?Math.abs(Math.round(b[axis]*index.scale)-Math.round(a[axis]*index.scale)):NaN;
    measure(runs,0,max,true);
    if(index.rings[ri]?.some(run=>run[0]<=j&&j<=run[1])) measured.duplicates++;
  }
  if(Object.keys(measured).some(key=>meta.quality[key]!==measured[key])){
    throw new Error('The derived continuity index differs from the release measurement: '+JSON.stringify(measured));
  }
  let inputs;
  const local=localCourses.map(({trace,...course})=>{
    const {bbox, sides, since, effective, until, before, after, faces}=course;
    if(course.authority){
      const {area,before,after}=course.authority, geometry=course.geometrySource;
      const parts=area.type==='Polygon'?[area.coordinates]:area.type==='MultiPolygon'?area.coordinates:[];
      const name=labels=>typeof labels?.en==='string'&&typeof labels.jp==='string';
      if(!validDay(since)||!validDay(effective)||since>=effective||
         (until!=null&&(!validDay(until)||effective>=until))||
         (course.observedThrough!=null&&(!validDay(course.observedThrough)||course.observedThrough<effective))||
         !course.source||!course.url||!course.dateSource||!course.basis||!geometry?.licence||!Number.isInteger(geometry.beforeRelation)||
         !geometry.afterBundle||!geometry.afterRelations?.length||!geometry.afterRelations.every(Number.isInteger)||
         ![before,after].every(p=>name(p?.state)&&name(p?.areaName)&&['administration','sovereignty'].includes(p.role))||
         !parts.length||!clipping.union(parts).length)
        throw new Error('Invalid dated governing authority: '+course.id);
      return course;
    }
    if (course.interiorFile) return publishedRegion(course, data, index.through, inputs ||= regionalInputs());
    const boxOK=bbox?.length===4&&bbox.every(Number.isFinite)&&bbox[0]<bbox[2]&&bbox[1]<bbox[3];
    const inBox=([x,y])=>bbox[0]<x&&x<bbox[2]&&bbox[1]<y&&y<bbox[3];
    if(course.stable){
      const source=course.geometryArchive;
      if(!boxOK||course.stable.length<2||!course.stable.every(inBox)||!source?.publisher||!source.crs||!/^https:\/\//.test(source.url)||
         !/^[0-9a-f]{64}$/.test(source.sha256)||!course.positionAccuracy||!course.stablePrecision||!course.licence||!course.annex)
        throw new Error('Invalid stable country boundary course: '+course.id);
      if(!course.continuationOf){
        if(sides?.length!==2||sides[0]===sides[1]||sides.some(gw=>!owners.has(gw))||
           !validDay(since)||!validDay(until)||since>=until||!course.url||!course.dateSource||!course.source||!course.continuationBasis)
          throw new Error('Invalid bounded country boundary course: '+course.id);
        return {...course,effective:since};
      }
      const reviewed=reviews.find(r=>r.id===course.continuationOf);
      if(!reviewed||!bbox.every((v,i)=>i<2?v>=reviewed.within[i]:v<=reviewed.within[i]))
        throw new Error('Invalid country boundary continuation: '+course.id);
      return {...course,sides:reviewed.sides,since:reviewed.effective,until:nextDay(index.through),
        source:source.publisher+' · '+reviewed.source,continuationBasis:reviewed.basis,url:reviewed.url,dateSource:reviewed.url};
    }
    if(sides.length!==2 || sides[0]===sides[1] || sides.some(gw=>!owners.has(gw)) ||
       !validDay(since) || !validDay(effective) || since>=effective || (until!=null&&(!validDay(until)||effective>=until)) ||
       !course.url || !course.annex || !course.dateSource || !course.beforePrecision || !course.afterPrecision ||
       !boxOK) {
      throw new Error('Invalid local country boundary course: '+course.id);
    }
    if(faces) validateClosedFaces(data,course,inBox);
    else if(![before,after].every(path=>path?.length>=2 && path.every(inBox)) ||
        [0,1].some(i=>before[0][i]!==after[0][i]||before.at(-1)[i]!==after.at(-1)[i]))
      throw new Error('Invalid local country boundary path: '+course.id);
    return course;
  });
  const scope={kind:'territorial-change-coding',minimumAreaKm2:10000,
    url:'https://beta.icr.ethz.ch/data/cshapes/CShapes-2.0_Codebook.pdf'};
  return {...meta,...index,scope,localCourses:local,quality:measured};
}

function validateClosedFaces(data,course,inBox) {
  const {faces,sides,host,since,until,geometrySource,positionAccuracy}=course;
  const invalid=()=>{throw new Error('Invalid closed country partition: '+course.id);};
  const roots=faces.filter(face=>face.parent==null);
  const ids=new Map(faces.map(face=>[face.id,face]));
  if(roots.length!==1 || !sides.includes(host) || roots[0].owner===host || ids.size!==faces.length || !geometrySource || !positionAccuracy) invalid();
  for(const f of faces){
    const parent=ids.get(f.parent), ring=f.ring;
    const closed=ring?.length>=4 && ring.at(-1).every((v,i)=>v===ring[0][i]);
    if(!Number.isInteger(f.id)||!sides.includes(f.owner)||!closed||!ring.every(inBox)||!clipping.union([ring]).length) invalid();
    if(f.parent!=null&&(!parent||parent.owner===f.owner||clipping.difference([ring],[parent.ring]).length)) invalid();
    for(const sibling of faces){
      if(f.id>=sibling.id||f.parent!==sibling.parent) continue;
      if(clipping.intersection([ring],[sibling.ring]).length) invalid();
    }
    // Every parent chain must reach the single root, including identical-ring cycles.
    const seen=new Set();
    for(let at=f;at;at=ids.get(at.parent)){
      if(seen.has(at.id)) invalid();
      seen.add(at.id);
    }
    if(!seen.has(roots[0].id)) invalid();
  }
  const area=[roots[0].ring];
  const nearby=data.feats.filter(row=>ymd(row,5)>=since&&(until==null||ymd(row,2)<until));
  for(const row of nearby){
    const polys=row[8].map(poly=>poly.map(i=>data.rings[i]));
    if(row[1]===host){
      if(clipping.difference(area,polys).length) invalid();
    } else if(polys.some(poly=>poly[0].length&&clipping.intersection(area,poly).length)) invalid();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const s = readFileSync(new URL('../data/cshapes.js', import.meta.url), 'utf8');
  const data = JSON.parse(s.slice(s.indexOf('=')+1).trim().replace(/;$/, ''));
  const reviews = JSON.parse(readFileSync(new URL('./cshapes/review.json', import.meta.url),'utf8'));
  const body = JSON.stringify(publishedContinuity(data,reviews.sharedCourses,reviews.localCourses))+'\n';
  const file = new URL('../data/cshapes-continuity.json', import.meta.url);
  if (process.argv.includes('--check')) {
    if (readFileSync(file,'utf8').trim() !== body.trim()) throw new Error('Regenerate data/cshapes-continuity.json with node scripts/build-border-continuity.mjs');
  } else writeFileSync(file, body);
  console.log('CShapes continuous shared edges: '+Buffer.byteLength(body)+' bytes');
}
