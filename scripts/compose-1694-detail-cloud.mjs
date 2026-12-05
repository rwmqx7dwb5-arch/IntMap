import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {existsSync,linkSync,lstatSync,mkdtempSync,readFileSync,readdirSync,renameSync,unlinkSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';

import {pull,readManifest,storeEntry} from './data-assets.mjs';
import {IntMapBorderCoast} from '../js/border-coast.js';
import {check} from './build-border-detail.mjs';

const [oldRef,mainRef,scratch]=process.argv.slice(2);
assert.match(oldRef,/^[\da-f]{40}$/u);
assert.match(mainRef,/^[\da-f]{40}$/u);
assert.ok(scratch);
const previous=mkdtempSync(join(resolve(scratch),'previous-'));
const topFile='data/hist-admin-recon.js', id='border-detail', top='__HISTADMRECON';
const indexName='index-hist-admin-recon.json';
const isChunk=name=>/^hist-admin-recon-[\da-f]{16}\.json$/u.test(name);
const readJson=file=>JSON.parse(readFileSync(file,'utf8'));
const parse=bytes=>JSON.parse(bytes.slice(bytes.indexOf('=')+1,bytes.lastIndexOf(';')));
const git=(ref,file)=>execFileSync('git',['show',ref+':'+file],{encoding:'utf8',maxBuffer:128*1024*1024});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const shape=(bundle,row)=>IntMapBorderCoast.geometryKey(row[8].map(polygon=>polygon.map(i=>bundle.rings[i])));
const identity=(row,h)=>JSON.stringify([row.slice(0,8),row.slice(9),h]);
const manifest='data-assets.json';
const priorManifest=git(oldRef,manifest);
const mainManifest=git(mainRef,manifest);
assert.deepEqual(readManifest(),JSON.parse(mainManifest));
writeFileSync(join(previous,manifest),priorManifest);
assert.deepEqual(await pull(previous,{only:id}),[]);
const dst=resolve('data',id);
assert.ok(lstatSync(dst).isSymbolicLink(),'The worktree must hold the verified current pack link');
const otherDir=storeEntry(id,readManifest().sets[id].sha256);
const ownDir=storeEntry(id,JSON.parse(priorManifest).sets[id].sha256);
assert.ok(existsSync(join(ownDir,indexName)) && existsSync(join(otherDir,indexName)));
const before=parse(git(oldRef,topFile)), upstream=parse(git(mainRef,topFile)), after=parse(readFileSync(topFile,'utf8'));
const sourceIndex=[ownDir,otherDir].map(root=>readJson(join(root,indexName)));
function sourceOffers(root,index,bundle){
  const records=new Map();
  for(const [i,row] of bundle.feats.entries()){
    const h=shape(bundle,row), key=identity(row,h);
    assert.ok(!records.has(key),'Ambiguous detailed row '+key);
    const entry=index.sets[top][i];
    if(entry) assert.equal(entry[0],h,key);
    records.set(key,{root,entry});
  }
  return records;
}
const own=sourceOffers(ownDir,sourceIndex[0],before), other=sourceOffers(otherDir,sourceIndex[1],upstream);
const wanted=new Map(), entries={}, selected=new Map();
const candidates=new Map();
let byMain=0, byOwn=0;
for(const [i,row] of after.feats.entries()){
  const h=shape(after,row), key=identity(row,h);
  const fromOwn=own.get(key), fromMain=other.get(key);
  assert.ok(fromOwn||fromMain,'Output row has no exact input twin: '+key);
  const record=fromOwn?.entry?fromOwn:fromMain??fromOwn;
  if(!record.entry) continue;
  if(record.root===ownDir) byOwn++; else byMain++;
  entries[i]=record.entry;
  const mapped=selected.get(h)??new Set();
  mapped.add(JSON.stringify([row[10],row[11]]));
  selected.set(h,mapped);
  for(const [name] of record.entry[1]){
    assert.ok(isChunk(name));
    if(!wanted.has(name))wanted.set(name,new Set());
    wanted.get(name).add(h);
    const roots=candidates.get(name)??new Set();
    roots.add(record.root);
    candidates.set(name,roots);
  }
}
const staged=mkdtempSync(join(resolve('data'),'.detail-'));
const metadata=readJson(join(otherDir,'index.json'));
assert.equal(metadata.external[top],indexName);
for(const name of readdirSync(otherDir)){
 if(name!==indexName && !isChunk(name))linkSync(join(otherDir,name),join(staged,name));
}
const statsByChunk=new Map(), names=new Map();
for(const [file,demand] of wanted){
 const roots=[...candidates.get(file)];
 const raw=readFileSync(join(roots[0],file),'utf8');
 for(const root of roots.slice(1))assert.equal(readFileSync(join(root,file),'utf8'),raw,file);
 const body=JSON.parse(raw);
 for(const h of demand){
  assert.ok(Array.isArray(body.lines[h]),file+' lacks '+h);
  assert.ok(selected.get(h)?.has(JSON.stringify(body.records[h])),file+' has stale source '+h);
 }
 const keep=Object.keys(body.lines).length===demand.size;
 const content=keep?raw:JSON.stringify({...body,
   lines:Object.fromEntries(Object.entries(body.lines).filter(([h])=>demand.has(h))),
   records:Object.fromEntries(Object.entries(body.records).filter(([h])=>demand.has(h)))})+'\n';
 const name=keep?file:'hist-admin-recon-'+hash(content.trimEnd()).slice(0,16)+'.json';
 const target=join(staged,name);
 if(existsSync(target))assert.equal(readFileSync(target,'utf8'),content);
 else if(keep)linkSync(join(roots[0],file),target);
 else writeFileSync(target,content);
 names.set(file,name);
 statsByChunk.set(name,{bytes:Buffer.byteLength(content),vertices:[...demand].reduce((n,h)=>n+body.lines[h].reduce((total,line)=>total+line.length,0),0)});
}
for(const [i,[h,fragments]] of Object.entries(entries)){
 entries[i]=[h,fragments.map(([name,bounds])=>[names.get(name),bounds])];
}
const refined=Object.keys(entries).length;
assert.ok(refined>=0.9*after.feats.length,'The established detail coverage fell below its floor');
const stats={records:after.feats.length,refined,retained:after.feats.length-refined,vertices:0,bytes:0,chunks:statsByChunk.size};
for(const value of statsByChunk.values()){stats.vertices+=value.vertices;stats.bytes+=value.bytes;}
const sources=Object.fromEntries(Object.entries(after.sources).map(([key,value])=>[key,{publisher:value.publisher,licence:value.licence}]));
writeFileSync(join(staged,indexName),JSON.stringify({...sourceIndex[0],sources,sets:{[top]:entries},stats:{[top]:stats}})+'\n');
unlinkSync(dst);
renameSync(staged,dst);
check();
console.log(JSON.stringify({byOwn,byMain,stat:stats,mainRef,oldRef}));
