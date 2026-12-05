/* The two country rings and the stroke share a dated replacement of one source
 * course. The review ledger supplies the geometry, sides and temporal reach. */
import { clipLines } from './admin-present.js';
import { ptInPoly } from './routing-ops.js';

const same = (a,b) => a[0]===b[0] && a[1]===b[1];
const line = (coordinates, properties={}) => ({type:'Feature',properties,geometry:{type:'LineString',coordinates}});
const inBox = ([w,s,e,n], x,y) => w<=x && x<=e && s<=y && y<=n;
const distance2 = (a,b) => (a[0]-b[0])**2+(a[1]-b[1])**2;
const polygons = g => g.type==='Polygon' ? [g.coordinates] : g.coordinates;
const polygon = coordinates => ({type:'Polygon',coordinates});
const contains = (g,x,y) => ptInPoly([x,y],g);

function windowBounds(box) {
  const holds=(x,y)=>inBox(box,x,y);
  function breaks(a,b) {
    if(Math.max(a[0],b[0])<box[0] || Math.min(a[0],b[0])>box[2] ||
       Math.max(a[1],b[1])<box[1] || Math.min(a[1],b[1])>box[3]) return;
    return box.map((v,i)=>(v-a[i%2])/(b[i%2]-a[i%2])).filter(t=>t>0&&t<1);
  }
  return {holds,breaks};
}

function outlinePart(feature, window) {
  const matches=[];
  for(const [p,polygon] of polygons(feature.geometry).entries()) {
    for(const [r,ring] of polygon.entries()) {
      const start=ring.findIndex(([x,y])=>!window.holds(x,y));
      if(start<0) return null;
      const path=start===0 ? ring : [...ring.slice(start,-1),...ring.slice(0,start+1)];
      const inside=clipLines([line(path)],window.holds,window.breaks);
      if(!inside.length) continue;
      const outside=clipLines([line(path)],(x,y)=>!window.holds(x,y),window.breaks);
      if(inside.length!==1 || outside.length!==2) return null;
      matches.push({p,r,path:inside[0].geometry.coordinates,outside:outside.map(f=>f.geometry.coordinates)});
    }
  }
  return matches.length===1 ? matches[0] : null;
}

// The other side can split the same straight segments at extra vertices.
function onPath(point,path) {
  return path.some((b,i)=>{
    if(i===0) return false;
    const a=path[i-1], dx=b[0]-a[0], dy=b[1]-a[1];
    const f=Math.min(1,Math.max(0,((point[0]-a[0])*dx+(point[1]-a[1])*dy)/(dx*dx+dy*dy||1)));
    return distance2(point,[a[0]+f*dx,a[1]+f*dy])<1e-18;
  });
}
function replaceRing(geometry, {p,r,outside}, path) {
  const polys=polygons(geometry).slice();
  const poly=polys[p].slice();
  poly[r]=outside[0].concat(path.slice(1,-1),outside[1]);
  polys[p]=poly;
  return {...geometry,coordinates:geometry.type==='Polygon'?polys[0]:polys};
}

// A subordinate outline can use the independently surveyed country course.
// The two existing cuts remain joined to their own unsurveyed continuation.
export function surveyedOutline(geometry, bbox, path, anchorTolerance) {
  const part = outlinePart({geometry}, windowBounds(bbox));
  if (!part) return null;
  const first = part.path[0], last = part.path.at(-1);
  const distance = course => Math.max(distance2(first, course[0]), distance2(last, course.at(-1)));
  const reversed = path.slice().reverse();
  const oriented = distance(path) <= distance(reversed) ? path : reversed;
  if (distance(oriented) > anchorTolerance ** 2) return null;
  const joined = [first, ...oriented, last].filter((p, i, line) => i === 0 || !same(p,line[i - 1]));
  return replaceRing(geometry, part, joined);
}

function winding(ring,outer) {
  const [x,y]=ring[0];
  const area=ring.slice(1).reduce((s,[u,v],i)=>s+(ring[i][0]-x)*(v-y)-(ring[i][1]-y)*(u-x),0);
  return (area>0)===outer ? ring : ring.slice().reverse();
}

function enclaves(c) {
  const outer=c.faces.find(f=>f.parent==null);
  const territory=polygon([outer.ring]);
  const faces=c.faces.map(f=>({...f,geometry:polygon([winding(f.ring,true),
    ...c.faces.filter(child=>child.parent===f.id).map(child=>winding(child.ring,false))])}));
  return {...c,outer,faces,holds:(x,y)=>inBox(c.bbox,x,y)&&(contains(territory,x,y)||onPath([x,y],outer.ring))};
}

// The builder verifies this footprint against every underlying CShapes row it uses. The
// ring modifies the host's one covering polygon, never a coastline or an arbitrary extent.
function applyEnclaves(c,features,owners,phase,remember) {
  const host=owners[c.sides.indexOf(c.host)], outline=polygons(host.geometry);
  const part=outline.findIndex(poly=>{
    const g=polygon(poly);
    return c.outer.ring.every(([x,y])=>contains(g,x,y));
  });
  if(part<0) return null;
  if(phase==='after') return features;
  const patch=new Map();
  for(const f of owners) {
    const gw=f.properties._gw, all=polygons(f.geometry).slice();
    if(f===host) all[part]=[...all[part],winding(c.outer.ring,false)];
    for(const face of c.faces) if(face.owner===gw) all.push(face.geometry.coordinates);
    const geometry=all.length===1?polygon(all[0]):{type:'MultiPolygon',coordinates:all};
    remember?.(f.geometry,geometry);
    patch.set(f,{...f,geometry});
  }
  return features.map(f=>patch.get(f)||f);
}

function inlandArea(course, geometry) {
  const {id,source,url,licence,localId,since,until,observationBasis,observations,observedThrough,ownerName,owner}=course;
  const feature={type:'Feature',geometry,properties:{NAME:ownerName,name:ownerName,_gw:owner}};
  const evidence={kind:'interior-continuity',source,survey:url,licence,localId,since,until,observedThrough,
    owner:ownerName,basis:observationBasis,observationDates:observations.map(o=>o.day),review:{id,url,source}};
  return {feature,evidence,holds:(x,y)=>contains(geometry,x,y)};
}

export function countryCourses(courses) {
  const records=courses.filter(c=>!c.interior&&!c.interiorFile&&!c.authority).map(c=>({...c,...(c.faces?enclaves(c):null),window:windowBounds(c.bbox)}));
  const interiors=courses.filter(c=>c.interior).map(c=>inlandArea(c,c.interior));
  const regions=courses.filter(c=>c.interiorFile);
  const governingAreas=courses.filter(c=>c.authority).flatMap(c=>{
    const {id,source,url,dateSource,geometrySource,basis,effective,observedThrough}=c;
    const {area,before,after}=c.authority;
    const feature={type:'Feature',geometry:area,properties:{}};
    const holds=(x,y)=>contains(area,x,y);
    const entry=(who,since,until)=>({feature,holds,evidence:{...who,id,since,until,effective,source,url,dateSource,geometrySource,basis,...(since===effective&&observedThrough!=null&&{observedThrough})}});
    return [entry(before,c.since,effective),entry(after,effective,c.until)];
  });
  const authoritiesAt=day=>governingAreas.filter(({evidence})=>evidence.since<=day&&(evidence.until==null||day<evidence.until));
  const edges=[...new Set([...records.flatMap(c=>[c.since,c.effective,c.until]),
    ...governingAreas.flatMap(({evidence})=>[evidence.since,evidence.until])].filter(Number.isInteger))].sort((a,b)=>a-b);
  function intersectingChanges(after, by) {
    const occurred=day=>after<day&&day<=by;
    return [
      ...records.filter(c=>!c.continuationOf&&occurred(c.effective)).map(c=>{
        const [w,s,e,n]=c.bbox;
        return {holds:c.holds||c.window.holds,geometry:c.faces?polygon([c.outer.ring]):polygon([[[w,s],[e,s],[e,n],[w,n],[w,s]]]),day:c.effective};
      }),
      ...governingAreas.filter(a=>a.evidence.since===a.evidence.effective&&occurred(a.evidence.effective))
        .map(a=>({holds:a.holds,geometry:a.feature.geometry,day:a.evidence.effective})),
    ];
  }

  async function regionalInteriors(points,{load,today,nextDay}) {
    const selected=regions.filter(c=>points.some(([x,y])=>inBox(c.bbox,x,y)));
    const answers=await Promise.all(selected.map(async course=>{
      const file=course.interiorFile, source={id:course.id,file,kind:'evidence'};
      try {
        const edition=await load(file);
        if(edition?.v!==1||edition.id!==course.id||!edition.interior||!edition.modernSource) throw Object.assign(new Error('Invalid regional boundary edition'),{reason:'parse'});
        const {observedThrough}=course, unobservedFrom=nextDay(observedThrough);
        const direct=inlandArea({...course,until:unobservedFrom},edition.interior);
        const variation=edition.variation?{holds:(x,y)=>contains(edition.variation,x,y),
          evidence:{...direct.evidence,kind:'edition-variation',temporalCoverage:'edition-footprints-differ',until:null}}:null;
        const modern=edition.modernMatchesInterior?edition.interior:edition.modern;
        const windows=[direct];
        if(modern&&today>=unobservedFrom){
          const recent=inlandArea({...course,since:unobservedFrom,until:nextDay(today)},modern);
          const modernHolds=recent.holds;
          recent.holds=(x,y)=>modernHolds(x,y)&&direct.holds(x,y);
          recent.evidence.temporalCoverage='inferred-to-present';
          recent.evidence.modernSource=edition.modernSource;
          recent.evidence.inferredThrough=today;
          const exclusions=intersectingChanges(observedThrough,today);
          if(exclusions.length) recent.exclusions=exclusions;
          windows.push(recent);
        }
        return {windows,variation,status:{...source,status:'read'}};
      } catch (error) {
        const reason=String(error?.reason||'failed');
        return {error:{tier:'dated-interior',file,reason},status:{...source,status:'unavailable',reason}};
      }
    }));
    return {windows:[...interiors,...answers.flatMap(a=>a.windows||[])],
      variation:answers.flatMap(a=>a.variation?[a.variation]:[]), sources:answers.map(a=>a.status), missing:answers.flatMap(a=>a.error?[a.error]:[])};
  }

  function interiorAt(entry, day) {
    const {evidence}=entry;
    if(day<evidence.since||day>=evidence.until) return null;
    const excluded=(entry.exclusions||[]).filter(c=>c.day<=day);
    const holds=(x,y)=>entry.holds(x,y)&&!excluded.some(c=>c.holds(x,y));
    return {...entry,holds,excluded:excluded.map(c=>c.geometry),
      evidence:{...evidence,temporalCoverage:evidence.temporalCoverage||
        (evidence.observationDates.includes(day)?'observed-edition':'between-observations')}};
  }

  const phase=(c,day)=>day<c.since || (c.until!=null && day>=c.until)?null:c.stable?'stable':day<c.effective?'before':'after';
  const mask=(x,y,sides,day)=>records.find(c=>!c.faces&&c.window.holds(x,y)&&
    (c.until==null||day<c.until)&&(!c.stable||phase(c,day))&&sides?.length===2&&c.sides.every(id=>sides.includes(id)));
  const spans=(c,top)=>c.stable?[[c.since,Math.min(c.until??top,top)]]:
    [[c.since,c.effective],[c.effective,Math.min(c.until??top,top)]];
  const evidence=(c,day,precision)=>({
    kind:c.continuationOf?'continuous':'era',precision:precision||c[phase(c,day)+'Precision']||'approximate',
    since:['before','stable'].includes(phase(c,day))?c.since:phase(c,day)==='after'?c.effective:undefined,
    until:phase(c,day)==='before'?c.effective:c.until, effective:c.effective,
    sides:c.sides, source:c.source, survey:c.annex, dateSource:c.dateSource,
    review:{id:c.id,url:c.url,source:c.source,effective:c.effective},
    ...(c.stable&&{supply:'reviewed',continuationBasis:c.continuationBasis,positionAccuracy:c.positionAccuracy,
      geometryArchive:c.geometryArchive,licence:c.licence}),
    ...(c.faces&&{topology:'closed',phase:phase(c,day),positionAccuracy:c.positionAccuracy,geometrySource:c.geometrySource}),
  });
  function apply(features,day,remember) {
    const applied=[];
    for(const c of records) {
      const v=phase(c,day);
      if(!v) continue;
      const sides=c.sides.map(gw=>features.filter(f=>f.properties?._gw===gw&&!f.properties._coastSnap));
      if(sides.some(ret=>ret.length!==1)) continue;
      const owners=sides.map(ret=>ret[0]);
      if(c.faces){
        const patched=applyEnclaves(c,features,owners,v,remember);
        if(!patched) continue;
        features=patched;
        const proof=evidence(c,day);
        const strokes=v==='after'?[]:c.faces.map(f=>line(f.ring,
          {course:c.id,way:f.id,BORDERPRECISION:1,precision:proof.precision}));
        applied.push({c,strokes,proof});
        continue;
      }
      const parts=owners.map(f=>outlinePart(f,c.window));
      if(parts.some(p=>!p)) continue;
      const [a,b]=parts.map(p=>p.path);
      if(!a.every(x=>onPath(x,b))||!b.every(x=>onPath(x,a))) continue;
      const course=c[v], forward=distance2(a[0],course[0])+distance2(a.at(-1),course.at(-1)) <=
        distance2(a[0],course.at(-1))+distance2(a.at(-1),course[0]);
      const anchored=forward?[a[0],...course,a.at(-1)]:[a.at(-1),...course,a[0]];
      const modified=owners.map((f,i)=>{
        const p=parts[i], start=p.path[0];
        let path=anchored;
        if(distance2(start,path[0])>distance2(start,path.at(-1))) path=path.slice().reverse();
        // Keep each ring's own exact seam positions after orienting the shared course.
        path=[start,...path.slice(1,-1),p.path.at(-1)];
        const geometry=replaceRing(f.geometry,p,path);
        remember?.(f.geometry,geometry);
        return {...f,geometry};
      });
      features=features.map(f=>f===owners[0]?modified[0]:f===owners[1]?modified[1]:f);
      const proof=evidence(c,day);
      const strokes=[
        line(anchored.slice(0,2),{course:c.id,BORDERPRECISION:1,precision:'approximate'}),
        line(course,{course:c.id,BORDERPRECISION:v==='before'||proof.precision==='approximate'?1:0,precision:proof.precision}),
        line(anchored.slice(-2),{course:c.id,BORDERPRECISION:1,precision:'approximate'}),
      ].filter(({geometry:{coordinates:p}})=>!same(p[0],p.at(-1)));
      applied.push({c,strokes,proof});
    }
    return {features,applied};
  }
  function draw(features,applied) {
    for(const {c,strokes} of applied) {
      if(!c.faces) features=features.flatMap(f=>c.sides.includes(f.properties?._gw)?
        clipLines([f],(x,y)=>!c.window.holds(x,y),c.window.breaks):[f]);
      features.push(...strokes);
    }
    return features;
  }
  return {edges,records,regionalInteriors,interiorAt,governingAreas,authoritiesAt,phase,spans,mask,evidence,apply,draw};
}
