import {spawnSync} from 'node:child_process';
import {writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
const dir=process.env.RUSSIA_EVIDENCE_DIR;
mkdirSync(dir,{recursive:true});
const url='https://rwmqx7dwb5-arch.github.io/IntMap/';
const expected='48fe2708ff396ca80deaa81420b7320bdcc22940';
const readBuild=async()=>await (await fetch(new URL('build-info.json?live-render='+Date.now(),url),{signal:AbortSignal.timeout(15000)})).json();
const before=await readBuild();
if(before.sha!==expected)throw Error('Requested release '+expected+' is no longer the public build ('+before.sha+')');
const result={before,checks:{}};
const env={...process.env,TEMP:dir,INTMAP_SAKHALIN_SITE:url,INTMAP_SAKHALIN_VERIFICATION:'published',INTMAP_RUSSIA_WEB:url,INTMAP_RUSSIA_SAMPLE:'after',INTMAP_RUSSIA_PUBLISHED_SHA:expected};
for(const name of ['sakhalin','regions','sources']){
 const child=spawnSync(process.execPath,[new URL('./'+name+'.mjs',import.meta.url).pathname],{env,encoding:'utf8',timeout:600000,maxBuffer:1024*1024});
 console.log(name,child.status,child.error?.message||'');
 if(child.stderr)console.error(child.stderr.slice(-4000));
 writeFileSync(join(dir,name+'.jsonl'),child.stdout||'');
 writeFileSync(join(dir,name+'.stderr.txt'),child.stderr||'');
 result.checks[name]={status:child.status,error:child.error?.message||null};
}
result.after=await readBuild();
writeFileSync(join(dir,'verification.json'),JSON.stringify(result,null,2));
if(result.after.sha!==expected||Object.values(result.checks).some(r=>r.status!==0))process.exitCode=1;
