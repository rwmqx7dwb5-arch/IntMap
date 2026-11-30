/* The two country rings and the stroke share a dated replacement of one source
 * course. The review ledger supplies the geometry, sides and temporal reach. */
import { clipLines } from './admin-present.js';

const same = (a,b) => a[0]===b[0] && a[1]===b[1];
const line = (coordinates, properties={}) => ({type:'Feature',properties,geometry:{type:'LineString',coordinates}});
const inBox = ([w,s,e,n], x,y) => w<=x && x<=e && s<=y && y<=n;
const distance2 = (a,b) => (a[0]-b[0])**2+(a[1]-b[1])**2;
const polygons = g => g.type==='Polygon' ? [g.coordinates] : g.coordinates;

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

export function countryCourses(courses) {
  const records=courses.map(c=>({...c,window:windowBounds(c.bbox)}));
  const edges=[...new Set(records.flatMap(c=>[c.since,c.effective,c.until]).filter(Number.isInteger))].sort((a,b)=>a-b);
  const phase=(c,day)=>day<c.since || (c.until!=null && day>=c.until)?null:day<c.effective?'before':'after';
  const mask=(x,y,sides,day)=>records.find(c=>c.window.holds(x,y)&&
    (c.until==null||day<c.until)&&sides?.length===2&&c.sides.every(id=>sides.includes(id)));
  const evidence=(c,day,precision)=>({
    kind:'era',precision:precision||c[phase(c,day)+'Precision']||'approximate',
    since:phase(c,day)==='before'?c.since:phase(c,day)==='after'?c.effective:undefined,
    until:phase(c,day)==='before'?c.effective:c.until, effective:c.effective,
    sides:c.sides, source:c.source, survey:c.annex, dateSource:c.dateSource,
    review:{id:c.id,url:c.url,source:c.source,effective:c.effective},
  });
  function apply(features,day,remember) {
    const applied=[];
    for(const c of records) {
      const v=phase(c,day);
      if(!v) continue;
      const sides=c.sides.map(gw=>features.filter(f=>f.properties?._gw===gw&&!f.properties._coastSnap));
      if(sides.some(ret=>ret.length!==1)) continue;
      const owners=sides.map(ret=>ret[0]), parts=owners.map(f=>outlinePart(f,c.window));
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
        line(course,{course:c.id,BORDERPRECISION:v==='before'?1:0,precision:proof.precision}),
        line(anchored.slice(-2),{course:c.id,BORDERPRECISION:1,precision:'approximate'}),
      ].filter(({geometry:{coordinates:p}})=>!same(p[0],p.at(-1)));
      applied.push({c,strokes,proof});
    }
    return {features,applied};
  }
  function draw(features,applied) {
    for(const {c,strokes} of applied) {
      features=features.flatMap(f=>c.sides.includes(f.properties?._gw)?
        clipLines([f],(x,y)=>!c.window.holds(x,y),c.window.breaks):[f]);
      features.push(...strokes);
    }
    return features;
  }
  return {edges,records,phase,mask,evidence,apply,draw};
}
