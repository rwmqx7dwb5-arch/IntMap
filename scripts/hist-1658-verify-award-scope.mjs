import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { unitIds } from './build-hist-admin-fill.mjs';

const [prior,report] = process.argv.slice(2);
const read = f => {
  const text=fs.readFileSync(f,'utf8');
  return JSON.parse(text.slice(text.indexOf('=')+1,text.lastIndexOf(';')));
};
const rows = d => d.feats.map((f,i)=>({f:[...f.slice(0,8),f[8].map(p=>p.map(k=>d.rings[k])),...f.slice(9)],date:d.dates[i],source:d.sources[f[10]]}));
const before=rows(read(prior));
const after=rows(read('data/hist-admin-recon.js'));
const start = f => f[2]*10000+f[3]*100+f[4];
const time = r => r.f[11]==='ARG:NeuquenTerritory@1884' && start(r.f)===19021120;
const untouched = arr => arr.filter(r=>!time(r));
assert.equal(before.filter(time).length,1);
assert.equal(after.filter(time).length,1);
assert.deepEqual(untouched(before),untouched(after));
const rec=after.find(time);
assert.equal(rec.f[5]*10000+rec.f[6]*100+rec.f[7],19030203);
assert.equal(rec.date.line.certainty,'approximate');
const award = JSON.parse(fs.readFileSync('scripts/cshapes/review.json')).localCourses.find(c=>c.id==='hua-hum-1902-award');
assert.ok(award.stable.every(([x,y])=>rec.f[8].flat(2).some(([a,b])=>a===x&&b===y)));
assert.ok(Object.keys(JSON.parse(fs.readFileSync(report)).records).every(k=>k==='ARG'));

const fill=read('data/hist-admin-fill.js');
const ne=JSON.parse(zlib.gunzipSync(fs.readFileSync('data/admin1-world.json.gz')));
for (const country of ['ARG','CHL']) {
  const codes=ne.f.filter(f=>f.i===country).map(f=>unitIds(f.n).code).filter(Boolean);
  const refused = ['undated','no-set-floor'].includes(fill.refused[country]?.[0]);
  const formedLater = codes.some(code=>fill.inception[code]>=award.until&&!fill.lives[code]);
  assert.ok(refused||formedLater,country+' modern set cannot overlap the award');
  assert.ok(fill.feats.filter(f=>f[11]===country).every(f=>start(f)>=award.until));
}
console.log('Only the Neuquén award interval changed. The two historical footprints end before either modern fallback can be active.');
