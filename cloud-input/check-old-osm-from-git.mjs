import {loadRows,bbox,Land,RowGrid,snapRow,clipPolys,COASTS,OSM_LAND,TIERS,clockFloor,sheetReach} from '../scripts/histclio/coast-snap.mjs';
import {water,inlandKmFor} from '../scripts/build-border-coast.mjs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';

const L=[17,40,21,45], meet=(a,b)=>a[0]<=b[2]&&a[2]>=b[0]&&a[1]<=b[3]&&a[3]>=b[1];
const basis='40dd66e9b7cfcf417f8de0deaea6d206e08d36a9';
const names=new Set(TIERS.map(o=>o.file));
const h=v=>createHash('sha256').update(v).digest('hex'), shaByPath=new Map();
const ymd=(y,m,d)=>y*10000+m*100+d;
const dayAfter=(y,m,d)=>{const dt=new Date(Date.UTC(y,m-1,d+1));return ymd(dt.getUTCFullYear(),dt.getUTCMonth()+1,dt.getUTCDate());};
function gitBundle(path,name) {
 const raw=execFileSync('git',['show',basis+':'+path],{encoding:'utf8',maxBuffer:120e6});
 shaByPath.set(path,h(raw));
 const mark='window.'+name+'=';
 const at=raw.indexOf(mark);if(at<0)throw Error('missing bundle envelope '+path);
 return JSON.parse(raw.slice(at+mark.length,raw.lastIndexOf(';')));
}
const oldLoader=new Function('TIERS','existsSync','join','ROOT','evalBundle','sha','ymd','dayAfter','bbox','clockFloor','sheetReach','inlandKmFor','return ('+loadRows.toString()+')();');
const all=oldLoader(TIERS,f=>names.has(f),(...a)=>a.at(-1),'',gitBundle,f=>shaByPath.get(f),ymd,dayAfter,bbox,clockFloor,sheetReach,inlandKmFor);
const S=20060603,E=20060612;
const r=all.rows.find(o=>o.t==='clio'&&o.i===12836);
if(!r||r.name!=='Montenegro'||r.s!==S||r.e!==E)throw Error('old baseline mismatch: '+JSON.stringify(r&&{i:r.i,s:r.s,e:r.e,name:r.name}));
const countryRows=all.rows.filter(o=>o.t==='clio'&&o.i>=12834&&o.i<=12836);
const old=all.rows.filter(o=>o.s<E&&o.e>S&&meet(o.bb,L));
delete all.rows;delete all.bundles;
global.gc?.();
const nearby=old.map(o=>({key:o.t+(o.sy==null?'':':'+o.sy)+':'+o.i,name:o.name,s:o.s,e:o.e}));
import {createReadStream} from 'node:fs';
async function* readPinnedPolygons() {
  const digest=createHash('sha256');
  let partial='',depth=0,target=0,parts=null,mode='',count=0;
  const header=/"type":"(MultiPolygon|Polygon)","coordinates":\[/;
  for await(const raw of createReadStream(OSM_LAND.file,{highWaterMark:262144})){
    digest.update(raw);
    const s=partial+raw.toString('latin1');
    partial='';
    let at=0,start=parts?0:-1;
    while(at<s.length){
      if(!mode){
        const m=header.exec(s.slice(at));
        if(!m){partial=s.slice(Math.max(at,s.length-90));break;}
        at+=m.index+m[0].length; mode=m[1];depth=1;
        if(mode==='Polygon'){parts=['['];start=at;target=0;}
      }else{
        const b=s.charCodeAt(at);
        if(b===91){
          if(mode==='MultiPolygon'&&depth===1){parts=[];start=at;target=1;}
          depth++;
        }else if(b===93){
          depth--;
          if(parts&&depth===target){
            parts.push(s.slice(start,at+1));
            count++;
            yield JSON.parse(parts.length===1?parts[0]:parts.join(''));
            parts=null;start=-1;
          }
          if(depth===0)mode='';
        }
        at++;
      }
    }
    if(parts)parts.push(s.slice(start));
  }
  const sha=digest.digest('hex');
  if(mode||parts||count!==77858||sha!==OSM_LAND.sha256)throw Error('incomplete or unpinned OSM source: '+sha+' polygons='+count);
  console.error('verified original OSM sha256 '+sha+' polygons='+count);
}
const tiles=new Map(), seg=new Map(), c=.05;
const put=(m,k,x)=>{if(!m.has(k))m.set(k,[]);m.get(k).push(x);};
function divide(p,b){if(!meet(L,b))return;const [lx,ly]=[Math.floor(b[0]),Math.floor(b[1])],[hx,hy]=[Math.ceil(b[2])-1,Math.ceil(b[3])-1];
 if(hx<=lx&&hy<=ly){put(tiles,lx*1000+ly,p);return;}
 let a=b.slice(),z=b.slice();if(hx-lx>=hy-ly){a[2]=z[0]=Math.floor((lx+hx+1)/2);}else a[3]=z[1]=Math.floor((ly+hy+1)/2);
 for(const k of [a,z])if(meet(L,k))for(const q of clipPolys([p],k))divide(q,bbox([q]));
}
for await(const poly of readPinnedPolygons()){const q={p:poly,b:bbox([poly])};if(!meet(q.b,L))continue;divide(q.p,q.b);for(const ring of q.p)for(let i=0;i<ring.length;i++){const a=ring[i],b=ring[(i+1)%ring.length],bb=[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1])];if(!meet(bb,L)||(a[0]===b[0]&&a[1]===b[1]))continue;
 for(let x=Math.floor(bb[0]/c);x<=Math.floor(bb[2]/c);x++)for(let y=Math.floor(bb[1]/c);y<=Math.floor(bb[3]/c);y++)put(seg,x*100003+y,[...a,...b]);}}
const on=(x,y,tol)=>{const i=Math.floor(x/c),j=Math.floor(y/c);for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(const k of seg.get((i+a)*100003+j+b)||[]){const ax=k[0]-x,ay=k[1]-y,ex=k[2]-k[0],ey=k[3]-k[1],len=ex*ex+ey*ey,t=len?Math.max(0,Math.min(1,-(ax*ex+ay*ey)/len)):0;if((ax+ex*t)**2+(ay+ey*t)**2<=tol**2)return true;}return false;};
const ne=new Land('ne'),osm=Object.assign(Object.create(Land.prototype),{id:'osm',agreementKm:COASTS.osm.agreementKm,split:tiles,_coast:{on},coastLat:[-89.9,89.9],cells:new Map(),tileBoxes:new WeakMap(),_borders:ne.borders});

const ocean=water();
const result=snapRow(r,old,new RowGrid(old),osm,ocean);
const dry=Object.assign(Object.create(Land.prototype),{id:'osm',agreementKm:.626,coastLat:[-89.9,89.9],_coast:{},cell(){throw Error('candidate cell survives water cut');}});
const otherRows=countryRows.filter(o=>o!==r).map(o=>{const f={i:o.i,name:o.name,s:o.s,e:o.e,bb:o.bb};try{const c=snapRow(o,[o],new RowGrid([o]),dry,ocean);return {...f,why:c.why,out:c.out.length,candidateCells:0};}catch(e){return {...f,error:e.message};}});
const record={basis,osmSourceSha256:OSM_LAND.sha256,roi:L,tileCount:tiles.size,parent:{t:r.t,i:r.i,name:r.name,from:r.s,to:r.e,geometrySha256:h(JSON.stringify(r.polys))},sourceSha256:Object.fromEntries(shaByPath),old:{why:result.why,outputCount:result.out.length},deltaFromRemoved:Object.fromEntries(Object.entries(result.why).map(([k,v])=>[k,-v])),neighbors:nearby,otherRows};
const body=JSON.stringify(record);
console.log(body);
