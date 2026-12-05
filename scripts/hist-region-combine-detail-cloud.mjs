import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFileSync, readFileSync, readdirSync, unlinkSync } from 'node:fs';
import { resolve, join } from 'node:path';

const [root, regional, brazil] = process.argv.slice(2).map(path=>resolve(path));
assert.ok(root && regional && brazil, 'Pass the materialized detail directory and both checked outputs');
const initial = new Set(readdirSync(root,{withFileTypes:true}).filter(entry=>entry.isFile()).map(entry=>entry.name));
const removed = new Set(), incoming = new Map();
const safe = /^[a-z][a-z0-9-]+\.json$/;
const within = [
  /^(?:index-hist-admin-(?:recon|fill|surveys)|hist-admin-(?:recon|fill|surveys)-[0-9a-f]{16})\.json$/,
  /^(?:index|hist-admin1-[0-9a-f]{16})\.json$/,
];
for (const [i, dir] of [regional,brazil].entries()) {
  const listed = new Set(readFileSync(join(dir,'detail-files.txt'),'utf8').trimEnd().split(/\r?\n/));
  const changed = readFileSync(join(dir,'detail-sha256.txt'),'utf8').trimEnd().split(/\r?\n/);
  const selected = new Set();
  for (const row of changed) {
    const [,digest,name]=/^([0-9a-f]{64})  detail\/([^/]+)$/.exec(row)||[];
    assert.ok(name&&safe.test(name)&&within[i].test(name)&&listed.has(name),'Invalid scoped file: '+row);
    assert.ok(!selected.has(name),'Duplicate scoped file: '+name);
    selected.add(name);
    const path=join(dir,'detail',name), bytes=readFileSync(path);
    assert.equal(createHash('sha256').update(bytes).digest('hex'),digest,path);
    if (incoming.has(name)) assert.equal(incoming.get(name).digest,digest,'The published scopes supply different '+name);
    incoming.set(name,{path,digest});
  }
  for (const name of listed) assert.ok(initial.has(name)||selected.has(name),'Scoped manifest omitted new file '+name);
  for (const name of initial) {
    if (listed.has(name)) continue;
    assert.ok(safe.test(name)&&within[i].test(name),'Scope attempted to remove other data: '+name);
    removed.add(name);
  }
}

for (const name of removed) assert.ok(!incoming.has(name),'One scope removes another scope’s replacement '+name);
const expected = [...[...initial].filter(name=>!removed.has(name)),...[...incoming.keys()].filter(name=>!initial.has(name))].sort();
for (const name of removed) unlinkSync(join(root,name));
for (const [name, item] of incoming) copyFileSync(item.path,join(root,name));
assert.deepEqual(readdirSync(root,{withFileTypes:true}).filter(entry=>entry.isFile()).map(entry=>entry.name).sort(),expected);
console.log(JSON.stringify({before:initial.size,after:expected.length,removed:removed.size,verifiedScopeFiles:incoming.size}));
