/* ============================================================================
 *  output-taint-gate — what flows INTO an HTML sink is measured; the cache and the CSP admit only
 *  what the app uses; a control that writes says so
 * ----------------------------------------------------------------------------
 *  ① scripts/output-taint.mjs judges every value that reaches innerHTML / outerHTML /
 *     insertAdjacentHTML / setHTML by its leaves — fed small programs that hold the defect and the
 *     fix side by side (a raw record field; the same field through IntMapSafe.html, a local delegate,
 *     a destructured escaper, a map/join, a translation, a local builder, an encoder-shaped replace
 *     chain), in both directions. The rules that make it say «safe» are each shown refusing their
 *     near-miss (a decoder is not an encoder; a picker that reads `arguments` depends on all of them;
 *     a CSV quoter named `esc` spoils the name for everyone who receives an `esc`).
 *  ② the TRUSTED declarations are checked like claims: a missing reason, a function that is gone
 *     and an entry nothing calls are each refused.
 *  ③ the ledger (tests/output-taint-baseline.json) agrees with the tree and goes red when the fixed
 *     sinks are reverted (in memory — no file in the working tree is written), when a new raw value
 *     is added, and when one is escaped without lowering the ledger.
 *  ④ the three reported sinks stay escaped: OpenFreeMap names (js/map-extras.js), the ADS-B and AIS
 *     strings of the traffic tooltip (js/data-layers.js — built in one place, written elsewhere, so
 *     the RETURN of the builder is judged), the country card (js/countries-ui.js).
 *  ⑤ sw.js caches a DEM tile only for one host + one path prefix: every DEM URL template in js/ is
 *     admitted, and a foreign bucket on the same path-style endpoint is not.
 *  ⑥ index.html's CSP admits the ECMWF SDK by its full path, and that path is exactly the one
 *     js/wx-ecmwf.js builds from SDK_VER — a version bump without a CSP change is red here.
 *  ⑦ scripts/data-effects.mjs: the ledger agrees; a new undeclared writing control is red, declaring it
 *     is green; a call through a parameter is not followed by name.
 *  ⑧ both are rules of check:static.
 * ==========================================================================*/
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSource, walk } from './helpers/ast.mjs';
import { codeOnly } from '../scripts/code-only.mjs';
import { measure, check, scan, trustedProblems, TRUSTED, LEDGER } from '../scripts/output-taint.mjs';
import * as DE from '../scripts/data-effects.mjs';
import { standalonePages } from '../scripts/js-reachability.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

/* the real js/ tree as a { rel: source } map — mutated copies of it are what the gate is run on */
function jsTree() {
  const out = {};
  (function go(dir) {
    for (const n of readdirSync(dir).sort()) {
      const a = join(dir, n);
      if (statSync(a).isDirectory()) go(a); else if (n.endsWith('.js')) out[relative(ROOT, a).replace(/\\/g, '/')] = readFileSync(a, 'utf8');
    }
  })(join(ROOT, 'js'));
  return out;
}
const TREE = jsTree();
const withFile = (rel, fn) => { const t = { ...TREE }; const was = t[rel]; t[rel] = fn(was); assert.notEqual(t[rel], was, 'the mutation must change ' + rel); return t; };

/* a small program → its unjudged leaves (texts) */
const leavesOf = (files) => {
  const m = measure(ROOT, typeof files === 'string' ? { 'js/x.js': files } : files);
  return Object.values(m.files).flat().flatMap((s) => s.leaves.map((l) => l.text));
};

/* ══ ① the judge ═════════════════════════════════════════════════════════════════════════════════ */

test('①a a record field written raw is unjudged; through IntMapSafe.html, a local delegate or a copy-shaped encoder it is not', () => {
  assert.deepEqual(leavesOf(`function f(p){ el.innerHTML = '<b>' + p.name + '</b>'; }`), ['p.name']);
  assert.deepEqual(leavesOf(`function f(p){ el.innerHTML = '<b>' + window.IntMapSafe.html(p.name) + '</b>'; }`), []);
  assert.deepEqual(leavesOf(`const esc = (s) => window.IntMapSafe.html(s); function f(p){ el.innerHTML = \`<b>\${esc(p.name)}</b>\`; }`), []);
  assert.deepEqual(leavesOf(`function f(p){ el.innerHTML = String(p.n).replace(/&/g,'&amp;').replace(/</g,'&lt;'); }`), [],
    'a global one-character replace of & and < is an encoder whatever its name');
  assert.deepEqual(leavesOf(`function f(p){ el.innerHTML = String(p.n).replace(/&lt;/g,'<').replace(/&amp;/g,'&'); }`).length, 1,
    'a DECODER has the same characters in it and is not an encoder');
  assert.deepEqual(leavesOf(`function f(p){ el.innerHTML = String(p.n).replace(/<b>/g,'').replace(/&/g,'&amp;'); }`).length, 1,
    'removing one tag leaves every other tag standing');
});

test('①b numbers, dates, a falsy left side, ternaries and literal tables are safe; `.textContent` and JSON are not', () => {
  assert.deepEqual(leavesOf(`function f(p){ el.innerHTML = Math.round(p.v) + ' / ' + p.v.toFixed(1) + (p.a - p.b) + new Date(p.t).toISOString() + (p.ok && '<i>ok</i>') + (p.x ? 'a' : 'b'); }`), []);
  assert.deepEqual(leavesOf(`const ICON = { a: '<svg/>', b: '<i/>' }; function f(k){ el.innerHTML = ICON[k]; }`), []);
  assert.deepEqual(leavesOf(`function f(p){ el.innerHTML = p.ok && p.name; }`), ['p.name'], 'the right side of && is what is written');
  assert.equal(leavesOf(`function f(a){ el.innerHTML = a.textContent + JSON.stringify(a); }`).length, 2);
});

test('①c map/join is judged by what the callback returns and what it is handed', () => {
  assert.deepEqual(leavesOf(`const esc=(s)=>window.IntMapSafe.html(s); function f(xs){ el.innerHTML = xs.map((x) => '<li>' + esc(x.n) + '</li>').join(''); }`), []);
  assert.equal(leavesOf(`function f(xs){ el.innerHTML = xs.map((x) => '<li>' + x.n + '</li>').join(''); }`).length, 1);
  assert.deepEqual(leavesOf(`const YEARS=[1990,2000]; function f(){ el.innerHTML = YEARS.map((y) => '<option>' + y + '</option>').join(''); }`), [],
    'a callback handed the elements of a literal array is handed literals');
  assert.equal(leavesOf(`function f(){ const rows=[]; rows.push('<b>ok</b>'); rows.push(location.hash); el.innerHTML = rows.join(''); }`).length, 1,
    'a pushed value is part of the array');
});

test('①d translations: a declared picker with authored arguments is safe, with a variable it is not; a picker reading `arguments` needs ALL of them', () => {
  assert.deepEqual(leavesOf(`function f(){ el.innerHTML = window.IntMapLang.t(HOST.lang, 'Close', '閉じる'); }`), []);
  assert.equal(leavesOf(`function f(p){ el.innerHTML = window.IntMapLang.t(HOST.lang, p.name, '閉じる'); }`).length, 1);
  const picker = `function L(){ if(!L._p) L._p = window.IntMapLang.pick(() => HOST.lang); return L._p.apply(null, arguments); }`;
  assert.deepEqual(leavesOf(picker + `function f(){ el.innerHTML = L('Close', '閉じる'); }`), []);
  assert.equal(leavesOf(picker + `function f(p){ el.innerHTML = L(p.title, '閉じる'); }`).length, 1,
    'a function with no named parameter that forwards `arguments` depends on every argument');
});

test('①e a local builder is judged per parameter, and a local helper\'s parameter is judged at its callers', () => {
  const row = `const esc=(s)=>window.IntMapSafe.html(s); const row=(k,v)=>'<div><span>'+k+'</span>'+esc(v)+'</div>';`;
  assert.deepEqual(leavesOf(row + `function f(p){ el.innerHTML = row('Name', p.name); }`), [], 'v is escaped inside row');
  assert.deepEqual(leavesOf(row + `function f(p){ el.innerHTML = row(p.label, 'x'); }`), ['p.label'], 'k is not');
  const bubble = `function bubble(h){ box.innerHTML = h; }`;
  assert.deepEqual(leavesOf(bubble + `bubble('<b>ok</b>'); bubble(location.hash);`), ['location.hash'], 'what the callers pass');
  assert.deepEqual(leavesOf(bubble + `bubble('<b>ok</b>'); register(bubble);`), ['h'], 'a helper handed out has callers no file shows');
  /* published on window, its callers ARE every call of window.b, judged where they are written (①r) */
  assert.deepEqual(leavesOf({ 'js/x.js': bubble + `bubble('<b>ok</b>'); window.b = bubble;`, 'js/y.js': `window.b(location.hash);` }), ['location.hash']);
});

test('①f a destructured escaper is judged by every function offered under that name in js/', () => {
  const offer = { 'js/a.js': `const esc=(s)=>window.IntMapSafe.html(s); window.makeB({ esc });` };
  const use = { 'js/b.js': `window.makeB=function({ esc }){ return (p) => { el.innerHTML = esc(p.name); }; };` };
  assert.deepEqual(leavesOf({ ...offer, ...use }), []);
  const csv = { 'js/c.js': `const esc=(s)=>/[",]/.test(s)?'"'+s+'"':s; window.csv({ esc });` };
  assert.deepEqual(leavesOf({ ...offer, ...use, ...csv }), ['p.name'],
    'a CSV quoter offered as `esc` passes its argument through, so `esc` is no longer an encoder and what it is given is judged');
  assert.deepEqual(leavesOf({ ...offer, ...use, 'js/d.js': `function exp(rows){ const esc=(s)=>'"'+s+'"'; return rows.map((r) => esc(r)).join(','); }` }), [],
    'a helper only ever called inside its own function is not offered');
});

test('①g every kind of sink is read; an element of an inert document is not a sink', () => {
  assert.equal(leavesOf(`function f(p){ a.outerHTML = p.x; b.insertAdjacentHTML('beforeend', p.y); popup.setHTML(p.z); c.innerHTML += p.w; }`).length, 4);
  assert.deepEqual(leavesOf(`function t(s){ const doc = document.implementation.createHTMLDocument(''); const d = doc.createElement('div'); d.innerHTML = s; return d.textContent; } t(location.hash);`), []);
  assert.deepEqual(leavesOf(`function t(s){ const d = document.createElement('div'); d.innerHTML = s; return d.textContent; } t(location.hash);`), ['location.hash'],
    'an element of the LIVE document fetches what it parses');
});

/* (security-audit) a function that writes its parameter into a sink, published on window or exported, is a sink for
   its callers in every other file — discovered, never listed; a same-named method of some other object is not it */
test('①h a sink by proxy: the published wrapper\'s callers in other files are judged at the call', () => {
  const tip = { 'js/tip.js': `(function(){ function setTip(el, html){ el.innerHTML = html; } window.setTip = setTip; })();` };
  /* (the wrapper's own parameter is not counted again in its body once every way to it is a judged call — ①r) */
  assert.deepEqual(leavesOf({ ...tip, 'js/u.js': `function f(p){ window.setTip(el, '<b>' + p.title + '</b>'); }` }), ['p.title'],
    'the caller\'s raw field is judged at the call');
  assert.deepEqual(leavesOf({ ...tip, 'js/u.js': `function f(p){ window.setTip(el, '<b>' + window.IntMapSafe.html(p.title) + '</b>'); setTip(el, 'x'); }` }), []);
  assert.deepEqual(leavesOf({ ...tip, 'js/u.js': `function f(p){ other.setTip(el, p.title); }` }), [],
    'a method of another object that happens to share the name is not the published function');
  const mod = { 'js/m.js': `export function paint(el, h){ el.innerHTML = h; }` };
  assert.deepEqual(leavesOf({ ...mod, 'js/u.js': `import { paint as P } from './m.js'; function f(p){ P(el, p.name); }` }), ['p.name'], 'reached through an import');
  assert.deepEqual(leavesOf({ ...mod, 'js/u.js': `import * as M from './m.js'; function f(p){ M.paint(el, p.name); }` }), ['p.name'], 'and through a namespace import');
  assert.deepEqual(leavesOf({ ...tip, 'js/w.js': `function outer(el, s){ window.setTip(el, s); } window.outer = outer;`, 'js/u.js': `function f(p){ window.outer(el, p.x); }` }).sort(), ['p.x'],
    'a wrapper of a wrapper is found in the next round');
  /* the real tree: js/map-tooltip.js setMapTooltipHTML is found, and un-escaping a country name in its caller is red */
  assert.ok(scan().wrappers.some((w) => w.key === 'global:setMapTooltipHTML' && w.file === 'js/map-tooltip.js'), 'setMapTooltipHTML is discovered');
  const raw = check(ROOT, LEDGER, withFile('js/wb-layers.js', (s) => s.replace("'+IntMapSafe.html(p.nm||'')+'", "'+(p.nm||'')+'")));
  assert.ok(raw.lines.some((l) => l.startsWith('js/wb-layers.js:') && /p\.nm/.test(l)), raw.lines.join('\n'));
});

/* (exempting-ledgers) the instrument follows what it used to only count: each rule that now says «safe» is shown
   beside the near-miss it must still refuse — a false «safe» is a missed XSS, so every rule carries its defect */
test('①i a rest-parameter translation helper is as safe as its arguments', () => {
  const L = `const L = (...a) => window.IntMapLang.t(HOST.lang, ...a);`;
  assert.deepEqual(leavesOf(L + `function f(){ el.innerHTML = '<span>' + L('Copy', 'コピー') + '</span>'; }`), []);
  assert.deepEqual(leavesOf(L + `function f(p){ el.innerHTML = L(p.name, 'x'); }`), ['p.name'], 'a record handed to it is still the record');
});

test('①j re-offering a received name is not a definition of it: the name is what its real definitions are', () => {
  const offer = { 'js/a.js': `const esc=(s)=>window.IntMapSafe.html(s); window.makeB({ esc });` };
  const reoffer = { 'js/b.js': `window.makeB=function(K){ const esc = K.esc; window.makeC({ esc }); return (p) => { el.innerHTML = esc(p.name); }; };` };
  assert.deepEqual(leavesOf({ ...offer, ...reoffer }), [], 'the alias hands on the escaper');
  assert.deepEqual(leavesOf(reoffer), ['esc(p.name)'], 'a name made only of re-offers has no definition — nothing says it escapes');
  const csv = { 'js/c.js': `const esc=(s)=>/[",]/.test(s)?'"'+s+'"':s; window.csv({ esc });` };
  assert.deepEqual(leavesOf({ ...offer, ...reoffer, ...csv }), ['p.name'], 'a pass-through offered under the same name still spoils it');
  const deps = { 'js/d.js': `export function mk(deps){ deps = deps || {}; const esc = (typeof deps.esc === 'function') ? deps.esc : ((s) => window.IntMapSafe.html(s)); window.makeC({ esc }); return (p) => { el.innerHTML = esc(p.name); }; }` };
  assert.deepEqual(leavesOf({ ...offer, ...reoffer, ...deps }), [], 'a fallback to an empty object adds no member: deps.esc is still the shared name');
});

test('①k a module offers what it exports, and a callback handed to map is offered to nobody', () => {
  const offer = { 'js/a.js': `const esc=(s)=>window.IntMapSafe.html(s); window.makeB({ esc });`, 'js/b.js': `window.makeB=function({ esc }){ return (p) => { el.innerHTML = esc(p.name); }; };` };
  const regexEsc = `const esc = (s) => String(s).replace(/[.*+?]/g, '\\\\$&'); export function re(w){ return new RegExp(esc(w)); }`;
  assert.deepEqual(leavesOf({ ...offer, 'js/m.js': `import { x } from './x.js'; ` + regexEsc }), [], 'a module-private helper is no one else\'s esc');
  assert.deepEqual(leavesOf({ ...offer, 'js/m.js': `import { x } from './x.js'; export ` + regexEsc }), ['p.name'], 'exported, it is');
  assert.deepEqual(leavesOf({ ...offer, 'js/m.js': regexEsc.replace('export ', '') }), ['p.name'], 'the top of a classic script is the global scope');
  assert.deepEqual(leavesOf({ ...offer, 'js/c.js': `function csv(rows){ const esc=(s)=>'"'+s+'"'; return rows.map(esc).join(','); }` }), []);
  assert.deepEqual(leavesOf({ ...offer, 'js/c.js': `function csv(rows){ const esc=(s)=>'"'+s+'"'; window.q = { esc }; return rows.map(esc).join(','); }` }), ['p.name']);
});

test('①l parts of local literal tables: destructured, iterated, returned — and a table written into is not literal', () => {
  assert.deepEqual(leavesOf(`const CATS=[['a','Alpha'],['b','Beta']]; function f(){ el.innerHTML = CATS.map(([k, l]) => '<option value="' + k + '">' + l + '</option>').join(''); }`), []);
  assert.equal(leavesOf(`const CATS=[['a','Alpha'],['b', location.hash]]; function f(){ el.innerHTML = CATS.map(([k, l]) => '<option value="' + k + '">' + l + '</option>').join(''); }`).length, 1,
    'one raw row makes the column raw');
  const rows = `const ROWS=[{ id: 'a', sw: '#fff', on: () => 1 }, { id: 'b', sw: '#000', on: () => 2 }];`;
  assert.deepEqual(leavesOf(rows + `function f(){ for (const R of ROWS) el.innerHTML = '<i id="' + R.id + '" style="background:' + R.sw + '"></i>'; }`), []);
  assert.deepEqual(leavesOf(rows + `function f(){ ROWS.forEach(({ id }) => { el.innerHTML = id; }); }`), []);
  assert.equal(leavesOf(rows + `function g(p){ ROWS[0].id = p.name; } function f(){ for (const R of ROWS) el.innerHTML = R.id; }`).length, 1,
    'a member written INTO the table afterwards is part of it');
  assert.equal(leavesOf(rows + `function g(p){ ROWS.push({ id: p.name }); } function f(){ for (const R of ROWS) el.innerHTML = R.id; }`).length, 1, 'and so is a pushed row');
  assert.deepEqual(leavesOf(`const u=(km)=>({ m: km.toFixed(1) + ' km', i: (km*0.62).toFixed(1) + ' mi' }); function f(x){ const v = u(x); el.innerHTML = v.m + ' (' + v.i + ')'; }`), []);
  assert.deepEqual(leavesOf(`const u=(p)=>({ m: p.name }); function f(x){ el.innerHTML = u(x).m; }`), ['u(x).m'], 'a member of a returned record is the record');
  assert.equal(leavesOf(`function f(xs){ for (const R of xs) el.innerHTML = R.id; }`).length, 1, 'a parameter\'s elements are not a table');
  assert.equal(leavesOf(`const OPTS = { a: 1 }; function f(o){ Object.assign(OPTS, o); el.innerHTML = OPTS.a; }`).length, 1, 'Object.assign writes into it');
});

test('①m a function parameter called inside a local helper is the functions its callers hand it', () => {
  const q = `function q(f, v){ return '<b>' + f(v.p50) + '</b>'; }`;
  assert.deepEqual(leavesOf(q + `function g(s){ el.innerHTML = q((x) => Math.round(x), s); }`), []);
  assert.ok(leavesOf(q + `function g(s){ el.innerHTML = q((x) => Math.round(x), s) + q((x) => location.hash, s); }`).includes('q((x) => location.hash, s)'),
    'one raw callback makes the helper raw (the parameter is every function its callers hand it)');
  assert.equal(leavesOf(q + `window.q = q; function g(s){ el.innerHTML = q((x) => Math.round(x), s); }`).length, 1, 'handed out, its callers are not all here');
});

test('①n what another file publishes on window or exports is judged where it is written', () => {
  const compass = { 'js/compass.js': `window.Compass = (function(){ const N = ['N','E','S','W']; function point(d){ return N[Math.round(d / 90) % 4]; } return { point }; })();` };
  assert.deepEqual(leavesOf({ ...compass, 'js/u.js': `function f(h){ el.innerHTML = window.Compass.point(h); }` }), []);
  assert.deepEqual(leavesOf({ ...compass, 'js/u.js': `function f(h){ const C = window.Compass; el.innerHTML = C.point(h); }` }), [], 'through an alias');
  assert.deepEqual(leavesOf({ ...compass, 'js/u.js': `const CD = () => window.Compass; function f(h){ el.innerHTML = CD().point(h); }` }), [], 'through a getter function');
  assert.equal(leavesOf({ ...compass, 'js/p.js': `window.Compass.point = (s) => s;`, 'js/u.js': `function f(p){ el.innerHTML = window.Compass.point(p.name); }` }).length, 1,
    'every writer of the channel counts — a pass-through written over it makes the record raw');
  assert.equal(leavesOf({ ...compass, 'js/p.js': `Object.assign(window.Compass, { point: (s) => s });`, 'js/u.js': `function f(p){ el.innerHTML = window.Compass.point(p.name); }` }).length, 1,
    'and so does Object.assign');
  const mod = { 'js/g.js': `export function glyph(k){ return '<svg class="g-' + k + '"></svg>'; } export const ICONS = { play: '<svg/>' };` };
  assert.deepEqual(leavesOf({ ...mod, 'js/u.js': `import { glyph, ICONS } from './g.js'; function f(){ el.innerHTML = glyph('pin') + ICONS.play; }` }), []);
  assert.deepEqual(leavesOf({ ...mod, 'js/u.js': `import * as G from './g.js'; function f(){ el.innerHTML = G.glyph('pin'); }` }), [], 'through a namespace import');
  assert.deepEqual(leavesOf({ ...mod, 'js/u.js': `import { glyph } from './g.js'; function f(p){ el.innerHTML = glyph(p.kind); }` }), ['p.kind'], 'a builder of its argument is as safe as what it is given');
  assert.deepEqual(leavesOf({ 'js/b.js': `window.B = { IC: { play: '<svg/>' } };`, 'js/u.js': `function f(){ el.innerHTML = window.B.IC.play; }` }), []);
  assert.equal(leavesOf({ 'js/b.js': `window.B = { IC: { play: '<svg/>' } }; window.B.IC.play = location.hash;`, 'js/u.js': `function f(){ el.innerHTML = window.B.IC.play; }` }).length, 1);
  assert.equal(leavesOf({ 'js/b.js': `window.name = 'x';`, 'js/u.js': `function f(){ el.innerHTML = window.name; }` }).length, 1,
    'a bare global value is the browser\'s, whatever this repository writes into it');
  assert.equal(leavesOf({ 'js/b.js': `window.B = makeB();`, 'js/u.js': `function f(){ el.innerHTML = window.B.IC.play; }` }).length, 1,
    'a value whose members this file cannot open publishes none of them');
});

test('①o a date or a number written out by the engine is not its input; a formatter that echoes strings is', () => {
  assert.deepEqual(leavesOf(`function f(d){ el.innerHTML = d.toLocaleTimeString('en-GB', { hour: '2-digit' }) + ' ' + d.toISOString(); }`), []);
  assert.deepEqual(leavesOf(`const hm = (d) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit' }).format(d); function f(p){ el.innerHTML = hm(p.when); }`), []);
  assert.deepEqual(leavesOf(`const NF = new Intl.NumberFormat('en'); function f(p){ el.innerHTML = NF.format(p.n); }`), []);
  assert.equal(leavesOf(`function f(p){ el.innerHTML = new Intl.ListFormat('en').format(p.names); }`).length, 1, 'a list formatter joins the strings it is given');
  assert.equal(leavesOf(`function f(p){ el.innerHTML = p.name.toLocaleString(); }`).length, 1, 'toLocaleString of a string is the string');
  assert.equal(leavesOf(`function f(p){ el.innerHTML = p.rec.toJSON(); }`).length, 1, 'toJSON of a record is whatever the record says');
});

/* an authored store: what a published `define(code, doc)` keeps is safe to parse only when EVERY call into it,
   in every file, hands it a pure literal — the markup in it is then markup a file of this repository spells out */
test('①p a store filled only through literal-only calls is authored markup; one non-literal call, or one unseen use, and it is not', () => {
  const reg = `window.Pages = (function () {
    var docs = Object.create(null);
    function define(code, doc) { if (code && doc) docs[code] = doc; }
    function at(d, path) { var v = d; for (var i = 0; i < path.length && v != null; i++) v = v[path[i]]; return v; }
    function pick(k) { var v = at(docs.en || {}, ['p', k]); return v == null ? '' : v; }
    function el(h) { var e = document.createElement('p'); e.innerHTML = h; return e; }
    function render(root) { root.appendChild(el(pick('title'))); (at(docs.en || {}, ['p', 'blocks']) || []).forEach(function (b) { root.appendChild(el(b[1])); }); }
    return { define: define, render: render };
  })();`;
  const lit = `window.Pages.define('en', { p: { title: 'Data <b>sources</b> &amp; more', blocks: [['p', 'See <a href="./science.html">how</a>.'], ['p', 'a' + 'b']] } });`;
  assert.deepEqual(leavesOf({ 'js/reg.js': reg, 'js/locales/en.js': lit }), [], 'literal-only define calls: authored');
  assert.deepEqual(leavesOf({ 'js/reg.js': reg, 'js/locales/en.js': lit, 'js/locales/de.js': `const P = window.Pages; P.define('de', { p: { title: 'Titel' } });` }), [],
    'through an alias it is the same channel');
  for (const [why, extra] of [
    ['a name', `window.Pages.define('fr', { p: { title: location.hash } });`],
    ['a call', `window.Pages.define('fr', { p: { title: String(location.hash) } });`],
    ['a template with an expression', 'window.Pages.define(\'fr\', { p: { title: `x${location.hash}` } });'],
    ['a whole document that is a name', `window.Pages.define('fr', JSON.parse(location.hash.slice(1)));`],
    ['a spread', `window.Pages.define('fr', { p: { ...window.x } });`],
    ['the channel handed away', `register(window.Pages.define);`],
    ['the channel applied', `window.Pages.define.apply(null, args);`],
    ['the object holding it handed away', `register(window.Pages);`],
  ]) {
    assert.ok(leavesOf({ 'js/reg.js': reg, 'js/locales/en.js': lit, 'js/locales/fr.js': extra }).length > 0, why + ' in one call makes the store unjudged');
  }
  const leaky = reg.replace('return { define: define, render: render };', 'return { define: define, render: render, docs: docs };');
  assert.ok(leavesOf({ 'js/reg.js': leaky, 'js/locales/en.js': lit }).length > 0, 'the store itself handed out can be written by anyone');
  const second = reg.replace('function define(code, doc) {', 'function put(k, v) { docs[k] = v; } window.put = put; function define(code, doc) {');
  assert.ok(leavesOf({ 'js/reg.js': second, 'js/locales/en.js': lit }).length > 0, 'a second writer is a second door');
});

test('①q the reading pages\' documents are verified as authored — and one non-literal value in a locale file undoes it', () => {
  assert.equal((measure(ROOT, TREE).counts['js/page-i18n.js'] || 0), 0, 'every js/locales/pages.*.js hands define a literal');
  const f = Object.keys(TREE).find((k) => /^js\/locales\/pages\.fr\.js$/.test(k));
  const bad = withFile(f, (s) => s.replace(/(\btitle:\s*)(['"])/, '$1location.hash + $2'));
  assert.ok((measure(ROOT, bad).counts['js/page-i18n.js'] || 0) > 0, 'a name in one locale document makes every value read from the store unjudged');
});

test('①r a wrapper\'s own parameter is not counted again only when every way to the wrapper is a judged call', () => {
  const tip = `(function(){ function setTip(el, html){ el.innerHTML = html; } window.setTip = setTip; })();`;
  const call = { 'js/u.js': `function f(){ window.setTip(el, '<b>x</b>'); }` };
  assert.deepEqual(leavesOf({ 'js/tip.js': tip, ...call }), [], 'published, and only ever called: the body adds nothing');
  assert.deepEqual(leavesOf({ 'js/tip.js': tip, ...call, 'js/v.js': `register(window.setTip);` }), ['html'], 'handed away: a caller no rule sees');
  assert.deepEqual(leavesOf({ 'js/tip.js': tip, ...call, 'js/v.js': `const T = window.setTip; T.call(null, el, location.hash);` }), ['html'], 'applied through .call');
  assert.deepEqual(leavesOf({ 'js/tip.js': `function setTip(el, html){ el.innerHTML = html; } window.setTip = setTip; setTip(el, location.hash);`, ...call }), ['location.hash'],
    'a direct call in its own file is judged at that call');
  assert.deepEqual(leavesOf({ 'js/tip.js': `function mk(){ function setTip(el, html){ el.innerHTML = html; } return { setTip }; } window.mk = mk;`, 'js/u.js': `const T = window.mk(); T.setTip(el, '<b>x</b>');` }), [],
    'returned from a published function: its channel is the call\'s result, and that is judged too');
  assert.deepEqual(leavesOf({ 'js/tip.js': `function mk(){ function setTip(el, html){ el.innerHTML = html; } return { setTip }; } window.mk = mk;`, 'js/u.js': `const T = window.mk(); keep(T);` }), ['html'],
    'the returned object handed away');
  assert.deepEqual(leavesOf({ 'js/tip.js': `function setTip(el, html){ el.innerHTML = html; } export function g(){ return 1; } setTip(el, '<b>x</b>'); later(setTip);` }), ['html'],
    'never published and handed on: nothing finds its callers');
  /* by METHOD NAME: every definition under the name is a wrapper of the argument, and the name is only ever called */
  const eng = { 'js/e1.js': `window.E1 = { addPopup(o, ll, html){ const p = new Popup(o); p.setHTML(html); return p; } };`,
    'js/e2.js': `function make(){ return { addPopup: (o, ll, html) => { const p = mk(o); p.setHTML(html); return p; } }; } keep(make());` };
  assert.deepEqual(leavesOf({ ...eng, 'js/u.js': `function f(G){ G.addPopup({}, [0, 0], '<b>x</b>'); }` }), []);
  assert.deepEqual(leavesOf({ ...eng, 'js/u.js': `function f(G, p){ G.addPopup({}, [0, 0], p.name); }` }), ['p.name'], 'the call through any receiver is judged');
  assert.deepEqual(leavesOf({ ...eng, 'js/u.js': `function f(G){ const a = G.addPopup; a({}, [0, 0], location.hash); }` }).sort(), ['html', 'html'],
    'the name read without calling it: calls by name are no longer all the calls');
  assert.deepEqual(leavesOf({ ...eng, 'js/e3.js': `window.E3 = { addPopup(o, ll, html){ return html.length; } };`, 'js/u.js': `function f(G, p){ G.addPopup({}, [0, 0], p.name); }` }).sort(), ['html', 'html'],
    'one definition under the name that is not a wrapper: the name is not a sink, and the bodies keep their leaves');
});

/* (output-taint-zero) the three steps the last unjudged values needed — each in both directions */
test('①s a replacer function is handed only parts of the receiver: safe when it returns those (or anything safe), not when it returns something else', () => {
  const esc = `const esc=(s)=>window.IntMapSafe.html(s);`;
  assert.deepEqual(leavesOf(esc + `function f(p){ el.innerHTML = esc(p.t).replace(/x(\\d)/g, (m, d) => '<b>' + d + '</b>' + m); }`), []);
  assert.deepEqual(leavesOf(esc + `const T=['<i>a</i>']; function f(p){ el.innerHTML = esc(p.t).replace(/X(\\d)/g, (m, i) => T[+i] || ''); }`), []);
  assert.equal(leavesOf(esc + `function f(p){ el.innerHTML = esc(p.t).replace(/x/g, () => p.raw); }`).length, 1,
    'a replacer that returns a record\'s field writes it in');
  assert.equal(leavesOf(`function f(p){ el.innerHTML = String(p.t).replace(/x/g, (m) => '<b>' + m + '</b>'); }`).length, 1,
    'the parts of an unjudged receiver are unjudged');
});

test('①t a local helper\'s parameter, pushed on its way to a sink, holds what its callers pass', () => {
  const put = `const esc=(s)=>window.IntMapSafe.html(s); function f(p){ const S=[]; const put=(h)=>{ S.push(h); return S.length; };`;
  assert.deepEqual(leavesOf(put + ` put('<b>a</b>'); put(esc(p.x)); el.innerHTML = S.join(''); }`), []);
  assert.equal(leavesOf(put + ` put('<b>a</b>'); put(p.raw); el.innerHTML = S.join(''); }`).length, 1, 'one call passes a record\'s field');
  assert.equal(leavesOf(put + ` put('<b>a</b>'); register(put); el.innerHTML = S.join(''); }`).length, 1, 'a helper handed out has callers no file shows');
});

test('①u a name judged through the index is judged by the arguments its output depends on, not by all of them', () => {
  const offer = { 'js/a.js': `function annotate(text, opts){ return text.replace(/\\d+/g, (m) => opts.seen ? m : '<i>' + m + '</i>'); } window.mkA = () => ({ annotate });` };
  assert.deepEqual(leavesOf({ ...offer, 'js/b.js': `const { annotate } = window.mkA(); function f(p){ el.innerHTML = annotate('<b>1</b>', p.opts); }` }), [],
    'the options object is read, never written out');
  assert.deepEqual(leavesOf({ ...offer, 'js/b.js': `const { annotate } = window.mkA(); function f(p){ el.innerHTML = annotate(p.text, {}); }` }), ['p.text'],
    'the text is written out');
  const two = { ...offer, 'js/c.js': `function annotate(text, suffix){ return text + suffix; } window.mkC = () => ({ annotate });` };
  assert.deepEqual(leavesOf({ ...two, 'js/b.js': `const { annotate } = window.mkA(); function f(p){ el.innerHTML = annotate('<b>1</b>', p.opts); }` }), ['p.opts'],
    'another function offered under the name writes its second argument out: the union of what they depend on');
});

/* ══ ② the declarations ══════════════════════════════════════════════════════════════════════════ */

test('② a TRUSTED entry needs a reason, a function that exists where it says, and a caller', () => {
  const r = scan();
  assert.deepEqual(trustedProblems(r), [], 'the shipped table is sound');
  const t0 = TRUSTED[0];
  assert.ok(trustedProblems(r, [{ ...t0, why: 'safe' }]).some((p) => /needs a reason/.test(p)));
  assert.ok(trustedProblems(r, [{ ...t0, fn: 'noSuchFunction' }]).some((p) => /no longer defines a function noSuchFunction/.test(p)));
  assert.ok(trustedProblems(r, [{ ...t0, callee: 'Nobody.calls' }]).some((p) => /nothing in js\/ calls it/.test(p)));
});

/* ══ ③ the ledger ═════════════════════════════════════════════════════════════════════════════════ */

test('③ the ledger agrees with the tree, and moves only when the tree does', () => {
  const now = check(ROOT, LEDGER, TREE);
  assert.ok(now.ok, now.lines.join('\n'));
  const ledger = JSON.parse(read('tests/output-taint-baseline.json'));
  assert.equal(ledger.total, now.total);
  /* a new raw value in a real file */
  const added = check(ROOT, LEDGER, withFile('js/cameras.js', (s) => s + `\nfunction __probe(p){ document.body.innerHTML = '<b>' + p.name + '</b>'; }\n`));
  assert.ok(added.lines.some((l) => l.startsWith('js/cameras.js:') && /p\.name/.test(l)), added.lines.join('\n'));
  /* an unjudged value fixed without lowering the ledger: a ledger that still counts one more than the tree
     holds (whichever file it is — the files left change as they are fixed) */
  const f = Object.keys(ledger.files)[0];
  const stale = join(mkdtempSync(join(tmpdir(), 'taint-ledger-')), 'ledger.json');
  writeFileSync(stale, JSON.stringify({ ...ledger, files: { ...ledger.files, [f]: ledger.files[f] + 1 } }));
  const lowered = check(ROOT, stale, TREE);
  assert.ok(lowered.lines.some((l) => l.startsWith(f + ':') && /lower it/.test(l)), lowered.lines.join('\n'));
});

/* ══ ④ the three reported sinks ═══════════════════════════════════════════════════════════════════ */

test('④a the OpenFreeMap country name and the country card are escaped — and reverting either turns the ledger red', () => {
  const ofm = check(ROOT, LEDGER, withFile('js/map-extras.js', (s) => s.replace(/\(HOST\.lang==='jp'\?\(nmH\+/, "(HOST.lang==='jp'?(name+")));
  assert.ok(ofm.lines.some((l) => l.startsWith('js/map-extras.js:')), ofm.lines.join('\n'));
  const card = check(ROOT, LEDGER, withFile('js/countries-ui.js', (s) => s.replace("<b>${s&&s.capital?escC(s.capital):HOST.t('dataNA')}</b>", "<b>${s&&s.capital?s.capital:HOST.t('dataNA')}</b>")));
  assert.ok(card.lines.some((l) => l.startsWith('js/countries-ui.js:') && /s\.capital/.test(l)), card.lines.join('\n'));
});

test('④b no field of the ADS-B / AIS record reaches the tooltip markup unescaped', () => {
  const feedField = (l) => /^(?:p\.|p\[|acName$|nm$)/.test(l.text);
  const now = scan(ROOT, TREE).analyzers['js/data-layers.js'].functionLeaves('trafficTooltipHTML');
  /* (security-audit) the builder reaches window.setMapTooltipHTML, a sink the gate now follows, so its last
     unjudged values were made text and it may hold none — that it is FOUND is proved by the raw copy below */
  assert.ok(now.length < 8, 'the builder is judged: ' + JSON.stringify(now));
  assert.deepEqual(now.filter(feedField), [], JSON.stringify(now));
  /* the defect as it was: the callsign, registration and squawk raw */
  const raw = withFile('js/data-layers.js', (s) => s.replace("escapeHtml(p.callsign||p.reg||p.icao24||'—')", "p.callsign||p.reg||p.icao24||'—'")
    .replace("escapeHtml(p.squawk||'')", 'p.squawk'));
  const was = scan(ROOT, raw).analyzers['js/data-layers.js'].functionLeaves('trafficTooltipHTML');
  assert.ok(was.filter(feedField).length >= 4, 'the raw callsign / reg / icao24 / squawk are seen: ' + JSON.stringify(was));
});

/* ══ ⑤ the service worker ════════════════════════════════════════════════════════════════════════ */

const SW = read('sw.js');
const isTile = new Function(SW.slice(SW.indexOf('const TILE_HOSTS'), SW.indexOf("self.addEventListener('install'")) + '\nreturn isTileRequest;')();

test('⑤ the DEM is cached for one host + one path prefix: every DEM URL the app builds is admitted, a foreign bucket is not', () => {
  /* discovered, not listed: every terrarium template written anywhere in js/ */
  const urls = new Set();
  for (const src of Object.values(TREE)) for (const m of src.matchAll(/https:\/\/[a-z0-9.-]+\.amazonaws\.com\/[A-Za-z0-9_\-/]*terrarium\/\{z\}\/\{x\}\/\{y\}\.png/g)) urls.add(m[0]);
  assert.ok(urls.size >= 5, 'the five js/dem-source.js aliases are found: ' + [...urls].join(' '));
  for (const u of urls) assert.equal(isTile(u.replace('{z}', '12').replace('{x}', '3639').replace('{y}', '1612')), true, u);
  for (const bad of [
    'https://s3.amazonaws.com/any-bucket/terrarium/1/1/1.png',                       /* path-style: another bucket */
    'https://s3.dualstack.us-east-1.amazonaws.com/x/elevation-tiles-prod/terrarium/1.png',
    'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/../../evil/terrarium/x.png',   /* normalised away */
    'https://elevation-tiles-prod.s3.amazonaws.com/other/terrarium/1.png',           /* the bucket, another prefix */
    'https://anything.example/terrarium/1.png',
    'http://s3.amazonaws.com/elevation-tiles-prod/terrarium/1/1/1.png',              /* plaintext */
  ]) assert.equal(isTile(bad), false, bad);
  assert.equal(isTile('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/3/2/1'), true, 'host rules are unchanged');
});

/* ══ ⑥ the CSP ═══════════════════════════════════════════════════════════════════════════════════ */

/* CSP Level 3 §6.7.2.9 (source expression matching), for the https host-sources in this policy */
function sourceMatches(source, url) {
  const m = /^(https?:\/\/)?(\*\.)?([^/:]+)(\/[^\s]*)?$/.exec(source); if (!m) return false;
  const u = new URL(url);
  if (m[1] && u.protocol !== m[1].slice(0, -2)) return false;
  if (m[2] ? !(u.hostname.endsWith('.' + m[3])) : u.hostname !== m[3]) return false;
  if (!m[4]) return true;
  const path = decodeURIComponent(u.pathname);
  return m[4].endsWith('/') ? path.startsWith(m[4]) : path === m[4];
}
function sdkUrls() {
  /* SDK_URLS in js/wx-ecmwf.js, with SDK_VER substituted — evaluated from the AST, not copied */
  const ast = parseSource(TREE['js/wx-ecmwf.js']);
  let ver = null; const srcs = [];
  walk.full(ast, (n) => {
    if (n.type === 'VariableDeclarator' && n.id.name === 'SDK_VER' && n.init && n.init.type === 'Literal') ver = n.init.value;
    if (n.type === 'Property' && n.key && n.key.name === 'src' && n.value.type === 'BinaryExpression') srcs.push(n.value);
  });
  const val = (e) => (e.type === 'Literal' ? e.value : e.type === 'Identifier' && e.name === 'SDK_VER' ? ver : e.type === 'BinaryExpression' ? val(e.left) + val(e.right) : null);
  return srcs.map(val);
}

test('⑥ the CSP admits the ECMWF SDK by its exact path — the one js/wx-ecmwf.js loads — and no longer every script on unpkg', () => {
  const csp = /<meta[^>]+http-equiv="Content-Security-Policy"[^>]*content="([^"]*)"/.exec(read('index.html'))[1];
  const scriptSrc = csp.split(';').map((s) => s.trim()).find((s) => s.startsWith('script-src ')).split(/\s+/).slice(1);
  const unpkg = scriptSrc.filter((s) => /unpkg\.com/.test(s));
  assert.equal(unpkg.length, 1);
  assert.ok(new URL(unpkg[0]).pathname.length > 1, 'the unpkg source carries a path, not the whole host: ' + unpkg[0]);
  const urls = sdkUrls();
  const sdk = urls.find((u) => /^https:\/\/unpkg\.com\//.test(u));
  assert.ok(sdk, 'js/wx-ecmwf.js still loads the SDK from unpkg: ' + urls.join(' '));
  assert.ok(scriptSrc.some((s) => sourceMatches(s, sdk)), `script-src must admit ${sdk} — bump SDK_VER and the CSP path together`);
  assert.ok(!scriptSrc.some((s) => sourceMatches(s, 'https://unpkg.com/some-other-package@1.0.0/dist/index.js')), 'another package on unpkg is refused');
  assert.ok(!scriptSrc.some((s) => sourceMatches(s, sdk.replace('@0.', '@9.'))), 'another version of the same package is refused');
  assert.ok(/'unsafe-eval'/.test(csp), "Cesium's 'unsafe-eval' is not this change's to remove");
});

/* ══ ⑦ data-effect ═══════════════════════════════════════════════════════════════════════════════ */

test('⑦ writing controls: the ledger agrees; an undeclared new one is red, declaring it is green; a parameter is not followed by name', () => {
  const tree = DE.readTree(ROOT);
  const now = DE.check(tree);
  assert.ok(now.ok, now.lines.join('\n'));
  assert.ok(now.found.some((x) => x.selector === '#fb-send' && x.declared), 'the feedback send button is found and declared');
  assert.ok(now.found.some((x) => x.file === 'js/app-body.js' && x.selector === '#setting-lang' && x.declared),
    'the language picker reaches the preferences upsert through window._syncPrefsUp, and is found — and declared private (the header pills it replaced went in desktop-one-entry)');
  assert.ok(now.found.some((x) => x.file === 'js/map-ui.js' && x.selector === '[data-del]' && x.declared),
    'a selector is answered from its own file first: [data-del] in js/map-ui.js is the preset delete, not the waypoint in js/drone-nav.js');
  /* the probe's markup is the tree's own pages (index.html and every standalone page — DE.readTree reads the same
     discovery) plus the probe: a control declared in contact.html must still count while the probe is added */
  const pages = ['index.html', ...standalonePages(ROOT)].map((n) => ({ path: n, src: read(n) }));
  const add = (markup, js) => ({ files: tree.files.concat([{ path: 'js/__probe.js', src: js }]), markup: DE.corpus(tree.files.concat([{ path: 'x', src: markup }], pages)) });
  const js = `(function(){ document.getElementById('probe-send').onclick = async () => { await HOST.DB.from('t').insert({ a: 1 }); }; })();`;
  const bare = DE.check(add('<button id="probe-send">Send</button>', js));
  assert.ok(bare.lines.some((l) => l.startsWith('js/__probe.js:') && /#probe-send/.test(l)), bare.lines.join('\n'));
  assert.ok(DE.check(add('<button id="probe-send" data-effect="outward">Send</button>', js)).ok);
  const viaInvoke = DE.check(add('<button id="probe-inv">Go</button>', `document.getElementById('probe-inv').onclick = () => sb.functions.invoke('x', { body: {} });`));
  assert.ok(viaInvoke.lines.some((l) => /functions\.invoke/.test(l)), 'functions.invoke is a write');
  const viaParam = DE.measure(add('<button id="probe-p">Go</button>', `function wire(fn){ document.getElementById('probe-p').onclick = () => fn(); }`));
  assert.ok(!viaParam.found.some((x) => x.file === 'js/__probe.js'), 'fn() is whatever was passed, not every function called fn');
});

/* ══ ⑧ wiring ════════════════════════════════════════════════════════════════════════════════════ */

test('⑧ both ledgers are rules of check:static', () => {
  const s = codeOnly(read('scripts/static-checks.mjs'));
  assert.match(s, /import\('\.\/output-taint\.mjs'\)[\s\S]{0,200}err\('output-taint'/);
  assert.match(s, /import\('\.\/data-effects\.mjs'\)[\s\S]{0,200}err\('data-effect'/);
});
