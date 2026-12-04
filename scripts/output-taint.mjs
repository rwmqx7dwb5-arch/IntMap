/* ============================================================================
 *  IntMap · WHAT FLOWS INTO AN HTML SINK — measured, not counted by the copies   (output-taint-gate)
 * ----------------------------------------------------------------------------
 *  scripts/safe-output.mjs keeps the ENCODER single: it counts local escapers, live-document text
 *  parses and href/src values by their shape. It never asks the question an XSS is made of — «is the
 *  value that reaches this sink one that cannot carry markup?». MEASURED 2026-09-30 (AST, js/):
 *  562 innerHTML / outerHTML assignments and insertAdjacentHTML calls, 469 with an expression in them,
 *  300 mixing in a call or identifier that is no escaper — and among them OpenFreeMap/OSM country names
 *  (js/map-extras.js), the ADS-B callsign / registration / type / squawk of every aircraft tooltip
 *  (js/data-layers.js; the SHIP half of the same function escaped its fields) and the Natural Earth
 *  name + capital of the country card (js/countries-ui.js), all written into markup raw.
 *
 *  This reads every value that reaches an HTML sink and splits it into its LEAVES — the parts of the
 *  expression written AT THE SINK that decide what text lands there — and judges each leaf:
 *
 *    SAFE     a literal; a number (arithmetic, Math.*, Number(), parseInt/Float, .toFixed, a Date's
 *             formatting, ++/--, a comparison, typeof, `!`); `.length`; a serialisation of the DOM
 *             (`x.innerHTML` / `x.outerHTML` READ); the return of IntMapSafe.html / esc / url / text;
 *             encodeURIComponent / encodeURI (they encode < > " — see ⚠ below);
 *             a translation from a TRUSTED entry below with authored arguments;
 *             `a && b` when b is safe (a falsy left side is '', 0, NaN, false, null or undefined);
 *             a ternary / `||` / `??` / template / `+` whose parts are safe;
 *             a local variable every one of whose assignments (`=`, `+=`, `.push`, `x[k] =`) is safe;
 *             a member of a local object/array literal every value of which is safe;
 *             `arr.map(fn).join(sep)` when fn returns only safe values (whatever it is given);
 *             a call to a function DEFINED IN THE SAME FILE whose every return is safe (an escaper, an
 *             icon builder, a row builder) — or, if it only passes its parameters through, whose
 *             arguments at THIS call are safe;
 *             a name received from another file (a destructured factory dependency) when EVERY function
 *             of that name defined anywhere in js/ is judged safe by the rules above — the name means
 *             one thing across the repository (escapeHtml, esc); a file that only RE-OFFERS a received
 *             name (`const esc = K.esc; f({ esc })`) adds no definition of it, and a module offers only
 *             what it exports or hands out (never a helper it calls itself, nor a callback given to map) —
 *             and when every one of them only passes some of its parameters through, by THOSE arguments at
 *             the call (`annotate(text, opts)` places `text`; the options object is only read) — needs();
 *             `s.replace(re, fn)` when s is safe and fn returns safe values or the parts of s it is handed;
 *             a parameter of a function every reference to which in its file is a direct call, when every
 *             call passes a safe value (`const put = (h) => { S.push(h); … }`) — paramFromCalls();
 *             a part of LOCAL DATA named by a path (`ROWS[i].id`, `[k, label]` of `CATS.map(([k, label]) …)`,
 *             `R.sw` of `for (const R of ROWS)`, `u(km).m` of a local function returning a literal) when
 *             every value that part can hold is safe — and the table is not written into by a path
 *             (`ROWS[0].id = v`, `Object.assign(T, v)`) — see valueAt();
 *             a CHANNEL another file writes (`window.Compass.point`, `import { glyph }`, an alias of either,
 *             `CD()` returning one) when every writer of it in js/ and the pages is judged safe there — a
 *             bare global VALUE (`window.name`) never, the browser keeps it — see channelOf();
 *             a function parameter called inside a helper used only in its file, by the functions its
 *             callers hand it; a rest parameter, as its arguments;
 *             a Date's own formatting methods and an Intl date/number formatter's output;
 *    UNJUDGED everything else: a property of a record (`p.name`, `s.capital`), a parameter, a call into
 *             another module (`HOST.fmtMoney(…)`), `await`, `JSON.stringify`, `.textContent`.
 *
 *  ⚠ UNJUDGED IS NOT «UNSAFE». Most unjudged leaves are our own numbers and labels reached through a
 *  path the analysis does not follow. That is exactly why they are held by a LEDGER and not refused:
 *  tests/output-taint-baseline.json holds, per file, how many unjudged leaves remain. More → a new raw
 *  value was written into markup: pass it through IntMapSafe.html (or a local delegate). Fewer → lower
 *  the ledger (`node scripts/output-taint.mjs --update`) so it cannot drift back up unobserved.
 *
 *  ⚠ THE ONE THING THIS DOES DECLARE — calls into another module that are translations. Following
 *  `IntMapLang.t` into js/lang-registry.js would need cross-file flow the rest of the rule does not
 *  have, so each is written down in TRUSTED with the file and function that implement it and a reason
 *  in a sentence. The gate refuses an entry whose function no longer exists in that file, one without
 *  a reason, and one nothing calls — a declaration is a claim about code, and it is checked like one.
 *  ⚠ encodeURIComponent leaves `'` unencoded: it is safe in text and in a "double-quoted" attribute, not
 *  inside a 'single-quoted' one. It is counted SAFE because every call site in js/ measured
 *  2026-09-30 builds a URL for a double-quoted href or a query; a single-quoted use would be a defect.
 *
 *  Sinks:  X.innerHTML = / += v   X.outerHTML = / += v   X.insertAdjacentHTML(pos, v)
 *          X.setHTML(v)  (MapLibre Popup — parses its argument as HTML, 30 call sites in js/)
 *          IntMapSafe.trusted(v)  (not a sink: the one door through which markup no template made
 *          enters a template — judged where it is written, safe-dom-template)
 *          f(…, v, …)  where f writes that parameter into one of the above and is published on window/globalThis or
 *          exported — DISCOVERED in js/ and the pages (sinkParams; js/map-tooltip.js setMapTooltipHTML(el, html) is
 *          one), never listed; `--wrappers` prints them
 *  Where:  js/**.js, and the inline scripts of every TRACKED *.html (admin.html builds its tables there).
 *
 *  ⚠ THE MARKUP TAG (js/safe-html.js IntMapSafe.markup, aliased `html`) escapes every value for where it
 *  lands unless it is markup a template made, so a tagged template is SAFE whatever it interpolates —
 *  that is what lets a file reach zero here without reasoning about each value. The tag also REFUSES some
 *  templates (a value in a tag name, unquoted, in an on* handler…); its plan is a pure function of the
 *  static text, so this runs the same plan on every tagged template and reports the ones it would refuse.
 *
 *      node scripts/output-taint.mjs            report every unjudged leaf, per file
 *      node scripts/output-taint.mjs --check    compare with the ledger (exit 1 on any difference)
 *      node scripts/output-taint.mjs --update   rewrite the ledger from the tree
 *  scripts/static-checks.mjs (§20) runs the comparison as its `output-taint` rule.
 * ==========================================================================*/
import { readFileSync, readdirSync, statSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname, relative, resolve, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { parseSource } from '../tests/helpers/ast.mjs';
import { inlineScripts } from './safe-output.mjs';
import '../js/safe-html.js';   /* publishes globalThis.IntMapSafe — the markup tag's plan is read from it */

const ROOT = resolve(join(dirname(fileURLToPath(import.meta.url)), '..'));
export const LEDGER = join(ROOT, 'tests', 'output-taint-baseline.json');
const MIN_WHY = 40;

/* ── the declared translations (see the ⚠ in the header) ─────────────────────────────────────────
   callee  — the trailing member path of the call (`window.IntMapLang.t` and `IntMapLang.t` both match)
   file/fn — where it is implemented; the gate refuses the entry if that function is gone
   args    — 'from:N': safe when every argument from index N on is safe (it returns one of them or an
             authored translation of the first); 'none': safe whatever it is given
   factory — the call RETURNS such a function (a name bound to its result is judged by `args`) */
export const TRUSTED = [
  { callee: 'IntMapLang.t', file: 'js/lang-registry.js', fn: 't', args: 'from:1',
    why: 'returns one of its own arguments after the language (the translation the author wrote at the call site), or the inline table entry keyed by the English argument, never anything else' },
  { callee: 'IntMapLang.pick', file: 'js/lang-registry.js', fn: 'pick', factory: true, args: 'from:0', members: ['arr'],
    why: 'returns a picker that answers one of the authored strings it is called with (positional for the first five languages, the inline table for the rest), never its caller\'s data; its .arr(tuple) is the same picker applied to an array of them' },
  { callee: 'HOST.t', file: 'js/app-body.js', fn: 't', args: 'none',
    why: 'looks the key up in the authored i18n tables of the current and the English locale and returns that entry or undefined; a key that is not in the tables is never echoed back' },
  /* (icon-system) the one icon set. Not a translation, but the same kind of claim: a call into another module whose
     result is markup this repository wrote. */
  { callee: 'icon', file: 'js/icons.js', fn: 'icon', args: 'none',
    why: 'returns an <svg> built by the IntMapSafe.markup tag from its own path table; the name selects a row (an unknown name throws) and the size, class and label are placed as escaped attribute values, so nothing the caller passes reaches the output as markup' },
  { callee: 'withIcons', file: 'js/icons.js', fn: 'withIcons', args: 'from:0',
    why: 'returns its argument with each {icon:name} token naming a row of the icon table replaced by that icon\'s markup; everything else in the argument is passed through unchanged, so the result is as safe as the text it is given' },
];

const FN = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);
const SCOPE = (n) => FN.has(n.type) || n.type === 'Program';
/* `flag` is an encoder too: it returns escaped text, or the one inline-SVG image the flag builders make,
   rebuilt from its parsed data: URI (js/safe-html.js) — nothing the caller passes reaches the output as markup */
const ESCAPER_PATH = /(?:^|\.)IntMapSafe\.(?:html|esc|url|text|flag|markup)$/;
/* the template tag (js/safe-html.js `markup`, aliased `html` where it is used) escapes every value it is
   not handed as a markup object, so a tagged template is safe whatever is interpolated into it. A markup
   object that is NOT the tag's own output comes from `IntMapSafe.trusted(x)`, and every call of it is
   judged where it is written — as a sink of its own (kind 'trusted'), by what x is. A reference to it
   that is not a call (an alias, a callback) hides what it will be given, so the reference is the leaf. */
const MARKUP_PATH = /(?:^|\.)IntMapSafe\.markup$/;
const TRUSTED_PATH = /(?:^|\.)IntMapSafe\.trusted$/;
/* methods whose result is a number or a boolean, whatever the receiver */
const NUM_METHODS = new Set(['toFixed', 'toPrecision', 'toExponential', 'indexOf', 'lastIndexOf', 'findIndex', 'findLastIndex',
  'search', 'charCodeAt', 'codePointAt', 'localeCompare', 'getTime', 'includes', 'some', 'every', 'startsWith', 'endsWith',
  'test', 'has', 'isArray', 'isFinite', 'isInteger', 'isNaN']);
/* methods only a Date has (a string or a number has none of them, so the call throws rather than echo its receiver):
   their result is the date written out by the engine */
const DATE_METHODS = new Set(['toLocaleTimeString', 'toLocaleDateString', 'toISOString', 'toUTCString', 'toDateString', 'toTimeString', 'toJSON']);
/* Intl formatters whose output is the engine's rendering of a number or a date — never the text of what they are given
   (ListFormat joins its strings and DisplayNames can answer the code it was asked about, so neither is one) */
const INTL_FORMATTERS = /^(?:Intl.)?(?:DateTimeFormat|NumberFormat|RelativeTimeFormat|PluralRules)$/;
/* array methods whose callback receives (element, index, array) of the receiver */
const ITER = new Set(['map', 'forEach', 'filter', 'flatMap', 'some', 'every', 'find', 'findLast', 'findIndex', 'findLastIndex']);
const STR_THROUGH = new Set(['trim', 'trimStart', 'trimEnd', 'toUpperCase', 'toLowerCase', 'toLocaleUpperCase',
  'toLocaleLowerCase', 'slice', 'substring', 'substr', 'charAt', 'padStart', 'padEnd', 'repeat', 'concat',
  'replace', 'replaceAll', 'normalize', 'toString', 'toLocaleString', 'at']);
const ARR_THROUGH = new Set(['filter', 'slice', 'sort', 'reverse', 'concat', 'flat', 'toSorted', 'toReversed']);
const GLOBAL_SAFE = new Set(['Number', 'parseInt', 'parseFloat', 'isNaN', 'isFinite', 'Boolean', 'encodeURIComponent', 'encodeURI']);
const GLOBAL_THROUGH = new Set(['String']);
const SAFE_GLOBAL_NAMES = new Set(['undefined', 'NaN', 'Infinity']);
const SAFE_NS = new Set(['Math', 'Date', 'Number']);

/* the dotted text of a member chain (`window.IntMapLang.t`), or '' when any part is computed */
function pathOf(n) {
  if (!n) return '';
  if (n.type === 'Identifier') return n.name;
  if (n.type === 'ThisExpression') return 'this';
  if (n.type === 'MemberExpression' && !n.computed && n.property.type === 'Identifier') {
    const o = pathOf(n.object);
    return o ? o + '.' + n.property.name : '';
  }
  if (n.type === 'ChainExpression') return pathOf(n.expression);
  return '';
}
const endsWithPath = (p, tail) => p === tail || p.endsWith('.' + tail);
const propName = (m) => (m && m.type === 'MemberExpression'
  ? (m.computed ? (m.property.type === 'Literal' ? String(m.property.value) : null) : m.property.name) : null);

/* every node with its parent and its enclosing scope (the nearest function, or the program), in source order */
function linked(ast) {
  const parent = new Map(); const scope = new Map(); const all = [];
  (function go(n, p, sc) {
    if (!n || typeof n.type !== 'string') return;
    parent.set(n, p); scope.set(n, sc); all.push(n);
    const inner = SCOPE(n) ? n : sc;
    for (const k in n) {
      if (k === 'loc' || k === 'start' || k === 'end' || k === 'type') continue;
      const v = n[k];
      if (Array.isArray(v)) { for (const c of v) if (c && typeof c.type === 'string') go(c, n, inner); }
      else if (v && typeof v.type === 'string') go(v, n, inner);
    }
  })(ast, null, null);
  return { parent, scope, all };
}

function patternNames(p, out = []) {
  if (!p) return out;
  if (p.type === 'Identifier') out.push(p.name);
  else if (p.type === 'AssignmentPattern') patternNames(p.left, out);
  else if (p.type === 'RestElement') patternNames(p.argument, out);
  else if (p.type === 'ArrayPattern') p.elements.forEach((e) => patternNames(e, out));
  else if (p.type === 'ObjectPattern') p.properties.forEach((q) => patternNames(q.type === 'RestElement' ? q.argument : q.value, out));
  return out;
}

function returnsOf(fn) {
  if (fn.body.type !== 'BlockStatement') return [fn.body];
  const rs = [];
  (function go(x) {
    if (!x || typeof x.type !== 'string') return;
    if (x !== fn && FN.has(x.type)) return;
    if (x.type === 'ReturnStatement') { if (x.argument) rs.push(x.argument); return; }
    for (const k in x) {
      if (k === 'loc') continue; const v = x[k];
      if (Array.isArray(v)) v.forEach(go); else if (v && typeof v.type === 'string') go(v);
    }
  })(fn.body);
  return rs;
}

/* ══ one file: scopes, bindings, and the judge ═══════════════════════════════════════════════════ */
export function analyse(src, { file = '', names: namesIn = null } = {}) {
  let names = namesIn;
  let published = null;   /* channel → { fn, val } over every file, or null where nothing publishes it (scan()) */
  const ast = parseSource(src);
  const { parent, scope, all } = linked(ast);
  const text = (n) => src.slice(n.start, n.end);
  const scopeOf = (n) => { if (scope.has(n)) return scope.get(n) || ast; let p = parent.get(n); while (p && !SCOPE(p)) p = parent.get(p); return p || ast; };

  /* scope → name → { param: bool, opaque: bool, defs: [expr|fn], mut: [expr], plusDefs: [expr] }
     src — for a name bound by DESTRUCTURING or as a loop / iteration element, where its value is read from:
           { expr, path } (path steps: a property name, an index, or '*' for «any element / any value»);
     srcUnknown — some binding of the name reads from a place no path describes (a catch, an import, a parameter
           pattern of a function called by anyone) */
  const decls = new Map();
  const entry = (scope, name) => {
    let m = decls.get(scope); if (!m) decls.set(scope, (m = new Map()));
    let e = m.get(name); if (!e) m.set(name, (e = { param: false, opaque: false, defs: [], mut: [], fns: [], props: new Map(), src: [], srcUnknown: false, nestedMut: false }));
    return e;
  };
  const unknownSrc = (sc, p) => { for (const nm of patternNames(p)) { const e = entry(sc, nm); e.opaque = true; e.srcUnknown = true; } };
  /* a pattern read from `expr` at `path`: every name it binds gets the path to its own part */
  function patternSrc(sc, p, expr, path) {
    if (!p) return;
    if (p.type === 'Identifier') { const e = entry(sc, p.name); e.opaque = true; e.src.push({ expr, path }); return; }
    if (p.type === 'AssignmentPattern') {   /* the default is the other value it may hold */
      patternSrc(sc, p.left, expr, path);
      if (p.left.type === 'Identifier') entry(sc, p.left.name).src.push({ expr: p.right, path: [] }); else unknownSrc(sc, p.left);
      return;
    }
    if (p.type === 'ArrayPattern') { p.elements.forEach((el, i) => { if (!el) return; if (el.type === 'RestElement') unknownSrc(sc, el.argument); else patternSrc(sc, el, expr, [...path, String(i)]); }); return; }
    if (p.type === 'ObjectPattern') {
      for (const q of p.properties) {
        if (q.type === 'RestElement' || q.computed) { unknownSrc(sc, q.type === 'RestElement' ? q.argument : q.value); continue; }
        patternSrc(sc, q.value, expr, [...path, q.key.type === 'Identifier' ? q.key.name : String(q.key.value)]);
      }
      return;
    }
    unknownSrc(sc, p);
  }
  /* the call that hands a callback the elements of an array (`arr.map(fn)`), or null */
  const iterCall = (fn) => {
    const call = parent.get(fn);
    return (call && call.type === 'CallExpression' && call.arguments[0] === fn && call.callee.type === 'MemberExpression' && ITER.has(propName(call.callee))) ? call : null;
  };
  const globals = new Map();
  for (const n of all) {
    if (FN.has(n.type)) {
      n.params.forEach((p) => {
        if (p.type === 'Identifier') entry(n, p.name).param = true;
        else if (p.type === 'AssignmentPattern' && p.left.type === 'Identifier') { const e = entry(n, p.left.name); e.param = true; e.defs.push(p.right); }
        /* `(...a) => t(lang, ...a)`: the rest array holds exactly the arguments, so under «the arguments are safe» its
           elements are — it is a parameter like any other (a function with one depends on ALL its arguments: needs()) */
        else if (p.type === 'RestElement' && p.argument.type === 'Identifier') entry(n, p.argument.name).param = true;
        else {
          /* a destructured ELEMENT of an iterated array (`rows.map(([k, label]) => …)`) reads that array's elements */
          const call = iterCall(n); const i = n.params.indexOf(p);
          if (call && i === 0) patternSrc(n, p, call.callee.object, ['*']);
          else if (call && i === 2) patternSrc(n, p, call.callee.object, []);
          else unknownSrc(n, p);
        }
      });
      if (n.type === 'FunctionDeclaration' && n.id) { const e = entry(scopeOf(n), n.id.name); e.fns.push(n); }
    } else if (n.type === 'VariableDeclarator') {
      const sc = scopeOf(n);
      const decl = parent.get(n); const loop = decl && parent.get(decl);
      const inLoopHead = loop && (loop.type === 'ForOfStatement' || loop.type === 'ForInStatement') && loop.left === decl;
      if (n.id.type === 'Identifier' && !inLoopHead) {
        const e = entry(sc, n.id.name);
        if (n.init) { if (FN.has(n.init.type)) e.fns.push(n.init); else e.defs.push(n.init); }
      } else if (inLoopHead && loop.type === 'ForOfStatement') patternSrc(sc, n.id, loop.right, ['*']);   /* for (const [k, v] of ROWS) */
      else if (inLoopHead && n.id.type === 'Identifier') { const e = entry(sc, n.id.name); e.opaque = true; e.src.push({ expr: loop.right, path: ['#key'] }); }   /* for (const k in OBJ) */
      else if (!inLoopHead && n.init) patternSrc(sc, n.id, n.init, []);   /* const { a, b } = obj */
      else unknownSrc(sc, n.id);
    } else if (n.type === 'CatchClause' && n.param) {
      unknownSrc(scopeOf(n), n.param);
    } else if (n.type === 'ClassDeclaration' && n.id) { const e = entry(scopeOf(n), n.id.name); e.opaque = true; e.srcUnknown = true; }
    else if (n.type === 'ImportSpecifier' || n.type === 'ImportDefaultSpecifier' || n.type === 'ImportNamespaceSpecifier') { const e = entry(ast, n.local.name); e.opaque = true; e.srcUnknown = true; }
  }
  const ownerOf = (idNode) => {
    const name = idNode.name;
    let s = scopeOf(idNode);
    while (s) {
      const m = decls.get(s);
      if (m && m.has(name)) return s;
      if (s === ast) return null;
      s = scopeOf(s);
    }
    return null;
  };
  const bindingOf = (idNode) => {
    const s = ownerOf(idNode);
    if (s) return { scope: s, e: decls.get(s).get(idNode.name) };
    const g = globals.get(idNode.name);
    return g ? { scope: null, e: g } : null;
  };
  /* assignments and mutations, attached to the binding they write */
  for (const n of all) {
    if (n.type === 'AssignmentExpression') {
      const L = n.left;
      if (L.type === 'Identifier') {
        const s = ownerOf(L);
        const e = s ? decls.get(s).get(L.name) : (globals.get(L.name) || globals.set(L.name, { param: false, opaque: false, defs: [], mut: [], fns: [], props: new Map(), src: [], srcUnknown: false, nestedMut: false }).get(L.name));
        if (n.operator === '=' || n.operator === '+=' || n.operator === '||=' || n.operator === '??=' || n.operator === '&&=') {
          if (FN.has(n.right.type)) e.fns.push(n.right); else e.defs.push(n.right);
        } /* any other compound operator yields a number */
      } else if (L.type === 'MemberExpression' && L.object.type === 'Identifier') {
        const b = bindingOf(L.object);
        if (b) {
          b.e.mut.push(n.right);
          const k = propName(L); if (k != null) { if (!b.e.props.has(k)) b.e.props.set(k, []); b.e.props.get(k).push(n.right); }
        }
      } else if (L.type === 'MemberExpression') {
        /* `ROWS[0].label = v` / `a.b.c = v` writes INTO what the root names — no path from the root is read as before */
        let r = L; while (r.type === 'MemberExpression') r = r.object;
        if (r.type === 'Identifier') { const b = bindingOf(r); if (b) b.e.nestedMut = true; }
      } else if (L.type === 'ArrayPattern' || L.type === 'ObjectPattern') {
        for (const nm of patternNames(L)) { const id = { name: nm, type: 'Identifier' }; parent.set(id, n); const b = bindingOf(id); if (b) { b.e.opaque = true; b.e.srcUnknown = true; } }
      }
    } else if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression' && n.callee.object.type === 'Identifier'
      && ['push', 'unshift', 'splice', 'fill'].includes(propName(n.callee))) {
      const b = bindingOf(n.callee.object);
      if (b) for (const a of (propName(n.callee) === 'splice' ? n.arguments.slice(2) : n.arguments)) b.e.mut.push(a.type === 'SpreadElement' ? { __spread: a.argument } : a);
    } else if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression'
      && (['push', 'unshift', 'splice', 'fill', 'set'].includes(propName(n.callee)) || pathOf(n.callee) === 'Object.assign')) {
      /* `ROWS[0].list.push(v)` / `Object.assign(T, v)` writes into what the root names */
      let r = pathOf(n.callee) === 'Object.assign' ? n.arguments[0] : n.callee.object; while (r && r.type === 'MemberExpression') r = r.object;
      if (r && r.type === 'Identifier') { const b = bindingOf(r); if (b) b.e.nestedMut = true; }
    } else if ((n.type === 'ForOfStatement' || n.type === 'ForInStatement') && n.left.type === 'Identifier') {
      const b = bindingOf(n.left); if (b) { b.e.opaque = true; b.e.srcUnknown = true; }
    }
  }

  /* ══ WHAT A PATH INTO LOCAL DATA HOLDS ══════════════════════════════════════════════════════════════
     `ROWS[i].id`, `[k, label]` of `CATS.map(([k, label]) => …)`, `R.sw` of `for (const R of ROWS)`: the value is a part
     of a literal table written in this file. valueAt(expr, path) answers the expressions that part can be — or null
     when any of them is read from somewhere no path describes (a parameter, a record from a feed, a call into
     another module, a table written into after it was made). A path step is a property name, an index, '*'
     («any element / any value») or '#key' («any key», of for…in / Object.keys). Every alternative is kept: the
     caller judges ALL of them, so a table with one raw row is not safe. */
  const union = (xs) => (xs.some((x) => x === null) ? null : xs.flat());
  const KEY_LIT = { type: 'Literal', value: '' };   /* a key of a literal table: an identifier the author wrote */
  const stepOf = (m) => (m.computed ? (m.property.type === 'Literal' ? String(m.property.value) : '*') : m.property.name);
  /* what a name is bound to, through aliases (`const NF = new Intl.NumberFormat()`) — null when anything else writes it */
  const boundValues = (n, depth = 0) => {
    if (n.type !== 'Identifier') return [n];
    const b = bindingOf(n); if (!b || depth > 8) return null;
    const e = b.e; if (e.param || e.opaque || e.fns.length || e.mut.length || e.nestedMut || !e.defs.length) return null;
    const out = e.defs.map((d) => boundValues(d, depth + 1)); return out.every(Boolean) ? out.flat() : null;
  };
  /* every expression a value can be, when they can all be named — null otherwise */
  const partsOf = (n) => (n.type === 'MemberExpression' ? valueAt(n.object, [stepOf(n)]) : valueAt(n, []));
  /* it reads only this file's syntax, never a verdict — so it is the same in every round of scan() and is kept */
  const valueMemo = new Map(); const valueBusy = new Set(); let valueHits = 0;
  function valueAt(n, path, depth = 0) {
    if (!n) return null;
    if (depth > 16) { valueHits++; return null; }
    if (n === KEY_LIT) return path.length ? null : [n];
    const key = idOf(n) + '|' + path.join('\u0001');
    if (valueMemo.has(key)) return valueMemo.get(key);
    if (valueBusy.has(key)) { valueHits++; return null; }   /* a value read back from itself names nothing it can be */
    valueBusy.add(key); const h0 = valueHits;
    let r; try { r = valueAtNow(n, path, depth); } finally { valueBusy.delete(key); }
    /* kept only when no cycle and no depth bound was met on the way — then it is the same from any starting point */
    if (valueHits === h0) valueMemo.set(key, r);
    return r;
  }
  function valueAtNow(n, path, depth) {
    const go = (x, p) => valueAt(x, p, depth + 1);
    if (!path.length) {
      /* a whole value: judged by the caller as it stands — except a destructured / iterated name, which IS a part */
      if (n.type === 'Identifier') { const b = bindingOf(n); if (b && b.e.opaque && !b.e.param) return (b.e.srcUnknown || !b.e.src.length || b.e.defs.length || b.e.fns.length || b.e.mut.length || b.e.nestedMut) ? null : union(b.e.src.map((x) => go(x.expr, x.path))); }
      return [n];
    }
    const [st, ...rest] = path;
    switch (n.type) {
      case 'ParenthesizedExpression': case 'ChainExpression': return go(n.expression, path);
      /* a member of a literal is one of its characters, a length, or undefined — nothing a feed wrote */
      case 'Literal': case 'TemplateLiteral': return (n.type === 'Literal' || !n.expressions.length) ? [KEY_LIT] : null;
      case 'ObjectExpression': {
        if (n.properties.some((q) => q.type !== 'Property' || q.kind !== 'init')) return null;
        if (st === '#key') return n.properties.every((q) => !q.computed) ? [KEY_LIT] : null;
        if (st === '*') return union(n.properties.map((q) => go(q.value, rest)));
        if (n.properties.some((q) => q.computed)) return null;
        const q = n.properties.find((x) => (x.key.type === 'Identifier' ? x.key.name : String(x.key.value)) === st);
        return q ? go(q.value, rest) : [];   /* an absent member is undefined */
      }
      case 'ArrayExpression': {
        if (st === '#key') return [KEY_LIT];
        const els = n.elements;
        if (st === '*' || (/^\d+$/.test(st) && els.slice(0, +st + 1).some((e) => e && e.type === 'SpreadElement'))) {
          return union(els.map((e) => (!e ? [] : e.type === 'SpreadElement' ? go(e.argument, ['*', ...rest]) : go(e, rest))));
        }
        if (/^\d+$/.test(st)) { const e = els[+st]; return e ? go(e, rest) : []; }
        return null;
      }
      case 'Identifier': {
        const b = bindingOf(n); if (!b) return null;
        const e = b.e;
        if (e.fns.length || e.nestedMut) return null;
        let base;
        if (e.param) {
          const fn = b.scope; const call = fn && FN.has(fn.type) ? iterCall(fn) : null;
          const i = fn && FN.has(fn.type) ? fn.params.findIndex((q) => q.type === 'Identifier' && q.name === n.name) : -1;
          if (!call || e.defs.length || (i !== 0 && i !== 2)) return null;
          base = [go(call.callee.object, i === 0 ? ['*', ...path] : path)];
        } else if (e.opaque) {
          if (e.srcUnknown || !e.src.length || e.defs.length) return null;
          base = e.src.map((x) => go(x.expr, [...x.path, ...path]));
        } else {
          if (!e.defs.length) return null;
          base = e.defs.map((d) => go(d, path));
        }
        /* what was written into it afterwards: members assigned and elements pushed */
        /* a named step reads the writes of that member (`T.k = v`) and every write that names none (`T[x] = v`, push) */
        const namedW = new Set([...e.props.values()].flat());
        const ws = (st !== '*' && st !== '#key') ? [...(e.props.get(st) || []), ...e.mut.filter((m) => !namedW.has(m))] : e.mut;
        const writes = ws.map((m) => (m.__spread ? go(m.__spread, ['*', ...rest]) : go(m, rest)));
        return union([...base, ...writes]);
      }
      case 'MemberExpression': return go(n.object, [stepOf(n), ...path]);
      case 'ConditionalExpression': return union([go(n.consequent, path), go(n.alternate, path)]);
      case 'LogicalExpression': return union([go(n.left, path), go(n.right, path)]);
      case 'SequenceExpression': return go(n.expressions[n.expressions.length - 1], path);
      case 'CallExpression': {
        const c = n.callee; const cp = pathOf(c);
        if (cp === 'Object.keys') return (st === '*' || /^\d+$/.test(st)) ? (rest.length ? null : (go(n.arguments[0], ['#key']) ? [KEY_LIT] : null)) : null;
        if (cp === 'Object.values') return (st === '*' || /^\d+$/.test(st)) ? go(n.arguments[0], ['*', ...rest]) : null;
        if (cp === 'Object.entries') {
          if (!(st === '*' || /^\d+$/.test(st))) return null;
          if (!rest.length) return null;   /* the pair itself, printed whole */
          if (rest[0] === '0') return rest.length === 1 && go(n.arguments[0], ['#key']) ? [KEY_LIT] : null;
          if (rest[0] === '1') return go(n.arguments[0], ['*', ...rest.slice(1)]);
          return null;
        }
        if (c.type === 'MemberExpression' && ARR_THROUGH.has(propName(c)) && (st === '*' || /^\d+$/.test(st))) {
          return union([go(c.object, ['*', ...rest]), ...(propName(c) === 'concat' ? n.arguments.map((a) => (a.type === 'ArrayExpression' || a.type === 'Identifier' ? go(a, ['*', ...rest]) : null)) : [])]);
        }
        /* what a function of this file returns (an IIFE, or a name bound only to functions) */
        let fns = null;
        if (FN.has(c.type)) fns = [c];
        else if (c.type === 'Identifier') { const b = bindingOf(c); if (b && !b.e.param && !b.e.opaque && !b.e.defs.length && b.e.fns.length) fns = b.e.fns; }
        if (!fns) return null;
        return union(fns.map((fn) => union(returnsOf(fn).map((r) => go(r, path)))));
      }
      default: return null;
    }
  }

  /* ── the judge ─────────────────────────────────────────────────────────────────────────────── */
  let fid = 0; const fids = new WeakMap();
  const idOf = (f) => (fids.has(f) ? fids.get(f) : (fids.set(f, ++fid), fid));
  /* a context is the set of functions whose parameters are assumed safe, plus 'x:<fid>:<name>' for a
     parameter held OUT of that assumption (to ask which parameters a builder's output depends on) */
  const ctxKey = (ctx) => [...ctx].map((c) => (typeof c === 'string' ? c : idOf(c))).sort().join(',');
  const paramAssumed = (fn, name, ctx) => ctx.has(fn) && !ctx.has('x:' + idOf(fn) + ':' + name);
  /* busy: key → its depth on the stack. A verdict that met a cycle is kept only by the frame the cycle closes at
     (the HEAD — what it would be if asked first), never by a frame inside the cycle: the lowest frame a cycle
     reached back to (`low`) says which. Keeping the head bounds the work a web of mutually calling functions
     costs (`WC.pct` → `WC.num` → … asked again from every member) without changing any answer. */
  const memo = new Map(); const busy = new Map(); let low = Infinity;
  function remember(kind, node, ctx, compute) {
    const k = kind + ':' + idOf(node) + '|' + ctxKey(ctx);
    if (memo.has(k)) return memo.get(k);
    if (busy.has(k)) { low = Math.min(low, busy.get(k)); return (kind === 'sum' || kind === 'pfn' || kind === 'fnm') ? 'unconditional' : true; }   /* a cycle adds no value of its own */
    const depth = busy.size; busy.set(k, depth); const outer = low; low = Infinity;
    let r; try { r = compute(); } finally { busy.delete(k); }
    if (low >= depth) memo.set(k, r);
    low = Math.min(outer, low >= depth ? Infinity : low);
    return r;
  }
  const ok = (n, ctx) => leaves(n, ctx).length === 0;

  /* what a function returns: 'unconditional' (safe whatever it is given), 'transparent' (safe when its
     arguments are), or null */
  /* which arguments of a 'transparent' function its output actually depends on: `row(k, v)` that escapes
     v itself needs only k to be safe. null = all of them (it reads `arguments`, or a parameter is a pattern) */
  function needs(fn, ctx) {
    return remember('needs', fn, ctx, () => {
      if (fn.params.some((p) => p.type !== 'Identifier') || /\barguments\b/.test(text(fn.body))) return null;
      const inner = new Set(ctx); inner.add(fn);
      const rs = returnsOf(fn);
      const out = [];
      fn.params.forEach((p, i) => {
        const probe = new Set(inner); probe.add('x:' + idOf(fn) + ':' + p.name);
        if (!rs.every((r) => ok(r, probe))) out.push(i);
      });
      return out;
    });
  }
  function summary(fn, ctx) {
    return remember('sum', fn, ctx, () => {
      const rs = returnsOf(fn);
      if (rs.every((r) => ok(r, ctx))) return 'unconditional';
      const inner = new Set(ctx); inner.add(fn);
      if (rs.every((r) => ok(r, inner))) return 'transparent';
      return null;
    });
  }
  const rank = { unconditional: 2, transparent: 1 };
  const weakest = (xs) => (xs.length && xs.every(Boolean) ? xs.reduce((a, b) => (rank[a] <= rank[b] ? a : b)) : null);
  function trustedFor(path) { return TRUSTED.find((t) => endsWithPath(path, t.callee)); }
  /* a TRUSTED entry is also the verdict on its own implementation, in its own file (app-body's `t` is HOST.t) */
  const verdictOf = (t) => (t.factory ? null : (t.args === 'none' ? 'unconditional' : 'transparent'));
  /* the declared implementation itself: the outermost function of that name in the declared file. A call
     is judged by the entry only when its name RESOLVES to that binding (app-body also binds `t` to a
     touch point inside a handler, which is not the translation function). */
  const depthOf = (n) => { let d = 0, p = scopeOf(n); while (p && p !== ast) { d++; p = scopeOf(p); } return d; };
  const declaredFn = new Map();
  for (const t of TRUSTED) {
    if (t.file !== file || t.factory) continue;
    let best = null;
    for (const n of all) {
      const f = (n.type === 'FunctionDeclaration' && n.id && n.id.name === t.fn) ? n
        : (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && n.id.name === t.fn && n.init && FN.has(n.init.type)) ? n.init : null;
      if (f && (!best || depthOf(f) < depthOf(best))) best = f;
    }
    if (best) declaredFn.set(t, best);
  }
  const ownTrusted = (name, idNode) => TRUSTED.find((t) => {
    const f = declaredFn.get(t); if (!f || t.fn !== name) return false;
    if (!idNode) return true;
    const b = bindingOf(idNode); return !!b && b.e.fns.includes(f);
  });
  /* a receiver that is a factory's parameter or a destructured dependency (HOST, CTX, deps) — its members
     are the repository's shared functions, judged through the name index */
  /* `deps = deps || {}` / `(deps = {})` — a fallback to an EMPTY object literal adds no member of its own, so the
     members are still only what the caller hands in */
  const emptyFallback = (d, name) => (d.type === 'ObjectExpression' && d.properties.length === 0)
    || (d.type === 'LogicalExpression' && (d.operator === '||' || d.operator === '??') && d.left.type === 'Identifier' && d.left.name === name && emptyFallback(d.right, name));
  const hostReceiver = (o) => {
    if (!o || o.type !== 'Identifier') return false;
    const b = bindingOf(o);
    return !!b && (b.e.param || b.e.opaque) && !b.e.fns.length && b.e.defs.every((d) => emptyFallback(d, o.name));
  };
  /* the repository-wide verdict of a name. While the index judges what one of ITS OWN entries offers under that name
     (ctx holds 'self:<name>'), a reference back to the same name is the name itself — `const esc = K.esc; f({ esc })`
     re-offers whatever `esc` already is and adds no definition of its own. It is assumed to be what the name is
     (the cycle rule of remember()); scan() accepts that only when every entry agrees and one of them is grounded. */
  const nameOf = (nm, ctx) => (ctx && ctx.has('self:' + nm) ? 'unconditional' : ctx && ctx.has('selfT:' + nm) ? 'transparent' : (names ? names(nm) : null));
  /* the arguments a call through the name index is judged by (scan: names.needs), or null for all of them */
  const nameNeeds = (nm, ctx) => (ctx && (ctx.has('self:' + nm) || ctx.has('selfT:' + nm)) ? null : (names && names.needs ? names.needs(nm) : null));
  const argsAt = (call, idx, ctx) => (idx ? idx.flatMap((i) => (call.arguments[i] ? leaves(call.arguments[i].type === 'SpreadElement' ? call.arguments[i].argument : call.arguments[i], ctx) : []))
    : argsOk(call, null, ctx));
  /* ══ WHERE ANOTHER FILE PUBLISHED IT ═══════════════════════════════════════════════════════════════
     `window.IntMapCompass.point(…)`, `import { glyph } from './g.js'`, `const P = window.IntMapWxPlayer; P.b(…)`,
     `CD().glyph(…)` with `CD = () => window.IntMapRouteCards`: the expression names ONE place — a CHANNEL — that some
     file writes (`window.IntMapCompass = (function(){ … return { point }; })()`, `export function glyph`). The channel
     is the same text sinkParams() uses ('global:N' / 'module:<file>#N'), extended by member names ('global:N.point').
     What every writer of that channel put there is judged in the writer's own file (publications()), and the
     reader takes the weakest of them; a channel nobody is seen writing falls back to the name index, as before. */
  const isGlobalRoot = (n) => n.type === 'Identifier' && /^(?:window|globalThis|self)$/.test(n.name) && !bindingOf(n);
  const joinCh = (o, k) => (o.endsWith(':') || o.endsWith('#') ? o + k : o + '.' + k);
  function channelOf(n, loose = false, depth = 0) {
    if (!n || depth > 8) return null;
    if (n.type === 'ParenthesizedExpression' || n.type === 'ChainExpression') return channelOf(n.expression, loose, depth + 1);
    if (n.type === 'Identifier') {
      if (isGlobalRoot(n)) return 'global:';
      const im = importOf(n); if (im) return 'module:' + im.mod + '#' + (im.name === '*' ? '' : im.name);
      const b = bindingOf(n);
      if (!b) return SAFE_GLOBAL_NAMES.has(n.name) ? null : 'global:' + n.name;
      const e = b.e;
      /* an alias `const P = window.X` — read through only while nothing writes into it here (loose: the writer's view) */
      if (e.param || e.opaque || e.fns.length || e.defs.length !== 1 || (!loose && (e.mut.length || e.nestedMut))) return null;
      return channelOf(e.defs[0], loose, depth + 1);
    }
    if (n.type === 'MemberExpression') {
      if (n.computed && n.property.type !== 'Literal') return null;
      const o = channelOf(n.object, loose, depth + 1);
      return o == null ? null : joinCh(o, stepOf(n));
    }
    if (n.type === 'CallExpression') {
      /* `mapTooltip()` / `window.X.make(…)`: what a published function RETURNS is its channel + '()' — its writers are
         the function's returns (publish), so a member of it is read the way a member of any channel is */
      const cc = n.callee.type === 'Identifier' || n.callee.type === 'MemberExpression' ? channelOf(n.callee, loose, depth + 1) : null;
      if (cc && cc !== 'global:' && !cc.endsWith('#') && !(n.callee.type === 'Identifier' && bindingOf(n.callee) && !importOf(n.callee))) return cc + '()';
    }
    if (n.type === 'CallExpression' && !n.arguments.length && n.callee.type === 'Identifier') {
      /* `CD()` where CD only ever returns one channel: `const CD = () => window.IntMapRouteCards` */
      const b = bindingOf(n.callee);
      if (!b || b.e.param || b.e.opaque || b.e.defs.length || b.e.fns.length !== 1) return null;
      const rs = returnsOf(b.e.fns[0]); if (!rs.length) return null;
      const chs = rs.map((r) => channelOf(r, loose, depth + 1));
      return chs.every((c) => c && c === chs[0]) ? chs[0] : null;
    }
    return null;
  }
  /* a VALUE is read from a channel only below a published object (`window.X.k`): a bare global value (`window.name`)
     is one the browser keeps and a page it navigated from may have set, whatever this repository writes into it */
  const pubOf = (n, asValue = false) => {
    if (!published) return null;
    const ch = channelOf(n);
    if (!ch || ch === 'global:' || ch.endsWith('#')) return null;
    if (asValue && ch.startsWith('global:') && !ch.slice(7).includes('.')) return null;
    return published(ch);
  };
  /* the value of a name/expression AS A FUNCTION */
  function fnValue(n, ctx) {
    if (!n) return null;
    if (FN.has(n.type)) return summary(n, ctx);
    const p = pathOf(n);
    if (p && ESCAPER_PATH.test(p)) return 'unconditional';
    if (n.type === 'Identifier') {
      const own = ownTrusted(n.name, n); if (own) return verdictOf(own);
      const b = bindingOf(n);
      if (!b || importOf(n)) { const pb = pubOf(n); if (pb) return pb.fn; }
      if (!b) return nameOf(n.name, ctx);
      const e = b.e;
      /* a parameter CALLED inside a helper used only in this file (`ensQ('deaths', fmt)` calls f(q.p50)): it is
         one of the functions its callers hand it, judged at each call — the same step lift() takes for a value */
      if (e.param && !e.opaque && !e.defs.length && !e.mut.length && b.scope && FN.has(b.scope.type)) {
        const i = b.scope.params.findIndex((q) => q.type === 'Identifier' && q.name === n.name);
        const calls = i >= 0 ? localCallers(b.scope) : null;
        if (!calls || !calls.length) return null;
        return remember('pfn', e, EMPTY, () => weakest(calls.map((c) => (c.arguments[i] && c.arguments[i].type !== 'SpreadElement' ? fnValue(c.arguments[i], EMPTY) : null))));
      }
      if (e.opaque || e.param) return (e.opaque && !e.param) ? nameOf(n.name, ctx) : null;
      return remember('fnv', e, ctx, () => weakest([...e.fns.map((f) => summary(f, ctx)), ...e.defs.map((d) => fnValue(d, ctx))]));
    }
    if (n.type === 'LogicalExpression') return weakest([fnValue(n.left, ctx), fnValue(n.right, ctx)]);
    if (n.type === 'ConditionalExpression') return weakest([fnValue(n.consequent, ctx), fnValue(n.alternate, ctx)]);
    if (n.type === 'CallExpression') {
      if (propName(n.callee) === 'bind') return fnValue(n.callee.object, ctx);
      const t = trustedFor(pathOf(n.callee));
      if (t && t.factory) return t.args === 'none' ? 'unconditional' : 'transparent';
    }
    if (n.type === 'MemberExpression') return remember('fnm', n, ctx, () => memberFnValue(n, p, ctx));
    return null;
  }
  function memberFnValue(n, p, ctx) {
    {
      const t = trustedFor(p);
      if (t && !t.factory) return t.args === 'none' ? 'unconditional' : 'transparent';
      const f = objMember(n, ctx, true); if (f) return f;
      const pb = pubOf(n); if (pb) return pb.fn;
      /* a function stored in local data under a NAME: `CMP_LAYERS.map(L => L.n())` — every function that part can be.
         (A computed key, `HANDLERS[k](…)`, selects every member of a dispatch table at once; not followed.) */
      const parts = n.computed ? null : partsOf(n); if (parts && parts.length) return weakest(parts.map((x) => fnValue(x, EMPTY)));   /* judged on its own: no caller's assumption reaches a function read out of data */
      const k = propName(n);
      if (k != null && n.object.type === 'Identifier') {
        /* obj.k = <function or factory result>, assigned in this file (a memoised picker: `_L._p = pick(…)`) */
        const b = bindingOf(n.object);
        if (b && b.e.props.has(k)) { const v = weakest(b.e.props.get(k).map((x) => fnValue(x, ctx))); if (v) return v; }
        if (hostReceiver(n.object) || (/^(?:window|globalThis|self)$/.test(n.object.name) && !b)) return nameOf(k, ctx);
        /* a member of a TRUSTED factory's result that the declaration names (`L.arr([...])`) */
        if (b && !b.e.opaque && !b.e.param && b.e.defs.length && b.e.defs.every((d) => d.type === 'CallExpression' && ((trustedFor(pathOf(d.callee)) || {}).members || []).includes(k))) return 'transparent';
      }
    }
    return null;
  }
  /* obj.k where obj is a local object literal: the member's value (as a function when asFn) */
  function objMember(n, ctx, asFn) {
    if (n.object.type !== 'Identifier') return null;
    const b = bindingOf(n.object); if (!b || b.e.opaque || b.e.param || b.e.mut.length || b.e.nestedMut) return null;
    const k = propName(n); if (k == null) return null;
    const out = [];
    for (const d of b.e.defs) {
      if (d.type !== 'ObjectExpression') return null;
      const pr = d.properties.find((q) => q.type === 'Property' && !q.computed && ((q.key.name ?? String(q.key.value)) === k));
      if (!pr) return null;
      out.push(asFn ? fnValue(pr.value, ctx) : (ok(pr.value, ctx) ? 'unconditional' : null));
    }
    return weakest(out);
  }
  function argsOk(call, t, ctx) {
    const from = t && t.args && t.args.startsWith('from:') ? +t.args.slice(5) : 0;
    return call.arguments.slice(from).flatMap((a) => leaves(a.type === 'SpreadElement' ? a.argument : a, ctx));
  }
  /* is the value an array all of whose elements are safe? */
  function arrayOk(n, ctx) {
    if (!n) return false;
    return remember('arr', n, ctx, () => {
      if (n.type === 'ArrayExpression') return n.elements.every((e) => !e || (e.type === 'SpreadElement' ? arrayOk(e.argument, ctx) : ok(e, ctx)));
      if (n.type === 'Identifier') {
        const b = bindingOf(n); if (!b || b.e.opaque || b.e.param || b.e.nestedMut) return false;
        return b.e.defs.length > 0 && b.e.defs.every((d) => arrayOk(d, ctx))
          && b.e.mut.every((m) => (m.__spread ? arrayOk(m.__spread, ctx) : ok(m, ctx)));
      }
      if (n.type === 'CallExpression' && n.callee.type === 'MemberExpression') {
        const m = propName(n.callee);
        if (m === 'map' || m === 'flatMap') { const f = fnValue(n.arguments[0], ctx); return f === 'unconditional' || (f === 'transparent' && arrayOk(n.callee.object, ctx)); }
        if (ARR_THROUGH.has(m)) return arrayOk(n.callee.object, ctx) && (m !== 'concat' || n.arguments.every((a) => arrayOk(a, ctx) || ok(a, ctx)));
        /* the keys of a local literal table are the author's identifiers; its values are judged as a table */
        if (pathOf(n.callee) === 'Object.keys') return keysOk(n.arguments[0]);
        if (pathOf(n.callee) === 'Object.values') return tableOk(n.arguments[0], ctx);
        if (pathOf(n.callee) === 'Array.from') return n.arguments[1] ? fnValue(n.arguments[1], ctx) === 'unconditional' : arrayOk(n.arguments[0], ctx);
        if (m === 'split') return ok(n.callee.object, ctx);
      }
      if (n.type === 'LogicalExpression') return arrayOk(n.right, ctx) && (n.operator === '&&' || arrayOk(n.left, ctx));
      if (n.type === 'ConditionalExpression') return arrayOk(n.consequent, ctx) && arrayOk(n.alternate, ctx);
      return false;
    });
  }
  const isDate = (n) => {
    if (!n) return false;
    if (n.type === 'NewExpression' && n.callee.type === 'Identifier' && n.callee.name === 'Date') return true;
    if (n.type === 'Identifier') { const b = bindingOf(n); return !!b && !b.e.opaque && !b.e.param && b.e.defs.length > 0 && b.e.defs.every(isDate); }
    return false;
  };

  /* the unjudged leaves of an expression — nodes AT THE SINK SITE (composites are split, atoms are judged whole) */
  function leaves(n, ctx) {
    if (!n) return [];
    switch (n.type) {
      case 'Literal': return [];
      case 'TemplateLiteral': return n.expressions.flatMap((e) => leaves(e, ctx));
      case 'BinaryExpression': return n.operator === '+' ? [...leaves(n.left, ctx), ...leaves(n.right, ctx)] : [];
      case 'UnaryExpression': case 'UpdateExpression': return [];
      case 'LogicalExpression': return n.operator === '&&' ? leaves(n.right, ctx) : [...leaves(n.left, ctx), ...leaves(n.right, ctx)];
      case 'ConditionalExpression': return [...leaves(n.consequent, ctx), ...leaves(n.alternate, ctx)];
      case 'SequenceExpression': return leaves(n.expressions[n.expressions.length - 1], ctx);
      case 'AssignmentExpression': return n.operator === '=' ? leaves(n.right, ctx) : (n.operator === '+=' ? [...leaves(n.left, ctx), ...leaves(n.right, ctx)] : []);
      case 'ChainExpression': return leaves(n.expression, ctx);
      case 'ParenthesizedExpression': return leaves(n.expression, ctx);
      case 'Identifier': return (identOk(n, ctx) || isAuthored(n)) ? [] : [n];
      case 'MemberExpression': return (memberOk(n, ctx) || isAuthored(n)) ? [] : [n];
      case 'CallExpression': { const r = callLeaves(n, ctx); return (r.length && isAuthored(n)) ? [] : r; }
      case 'NewExpression': return (n.callee.type === 'Identifier' && n.callee.name === 'Date') ? [] : [n];
      case 'TaggedTemplateExpression': return fnValue(n.tag, ctx) === 'unconditional' ? [] : [n];
      case 'ArrayExpression': return n.elements.flatMap((e) => (!e ? [] : e.type === 'SpreadElement' ? (arrayOk(e.argument, ctx) ? [] : [e]) : leaves(e, ctx)));
      default: return [n];
    }
  }
  /* the element / index / array a callback of arr.map / forEach / filter … is handed: as safe as arr */
  function iterParamOk(fn, name, ctx) {
    if (!fn || !FN.has(fn.type)) return false;
    const call = parent.get(fn);
    if (!call || call.type !== 'CallExpression' || call.arguments[0] !== fn || call.callee.type !== 'MemberExpression' || !ITER.has(propName(call.callee))) return false;
    const i = fn.params.findIndex((p) => p.type === 'Identifier' && p.name === name);
    if (i === 1) return true;
    if (i === 0 || i === 2) return arrayOk(call.callee.object, ctx);
    return false;
  }
  function identOk(n, ctx) {
    if (n.name === 'arguments') return false;
    const b = bindingOf(n);
    if (!b) return SAFE_GLOBAL_NAMES.has(n.name);
    return remember('id', b.e, ctx, () => {
      const e = b.e;
      /* a destructured / iterated name: the parts of local data it is read from (valueAt) */
      if (e.opaque) { const vs = partsOf(n); return !!vs && vs.every((v) => ok(v, ctx)); }
      if (e.param && !(b.scope && paramAssumed(b.scope, n.name, ctx)) && !iterParamOk(b.scope, n.name, ctx)) return paramFromCalls(b, n.name);
      if (e.fns.length) return false;                   /* a function's source text is not a value to print */
      return e.defs.every((d) => ok(d, ctx)) && e.mut.length === 0;
    });
  }
  /* (output-taint-zero) a parameter of a function every reference to which in this file is a direct call (localCallers —
     not exported, not stored, not handed on) holds only what those calls pass: it is safe when every one of them passes a
     safe value — judged with no assumption — the step lift() takes at a sink, taken here for a value that is pushed or
     stored on its way to one (`const put = (h) => { S.push(h); … }`). A reassigned parameter, or one with no call, is not. */
  function paramFromCalls(b, name) {
    const e = b.e, fn = b.scope;
    if (!fn || !FN.has(fn.type) || e.opaque || e.mut.length || e.nestedMut || e.fns.length) return false;
    const i = fn.params.findIndex((q) => (q.type === 'Identifier' && q.name === name) || (q.type === 'AssignmentPattern' && q.left.type === 'Identifier' && q.left.name === name));
    if (i < 0) return false;
    const calls = localCallers(fn); if (!calls || !calls.length) return false;
    return e.defs.every((d) => ok(d, EMPTY)) && calls.every((c) => {
      const a = c.arguments[i];
      if (!a) return true;   /* not passed: undefined, or the default judged above */
      return a.type !== 'SpreadElement' && c.arguments.slice(0, i).every((x) => x.type !== 'SpreadElement') && ok(a, EMPTY);
    });
  }
  function memberOk(n, ctx) {
    const k = propName(n);
    if (k === 'length' || k === 'size' || (!n.computed && (k === 'innerHTML' || k === 'outerHTML'))) return true;
    if (n.object.type === 'Identifier' && n.object.name === 'arguments') {
      const s = scopeOf(n); return ctx.has(s);
    }
    if (n.object.type === 'Identifier' && SAFE_NS.has(n.object.name) && !bindingOf(n.object)) return true;   /* Math.PI */
    const t = trustedFor(pathOf(n)); if (t) return false;   /* a function, not a string */
    { const pb = pubOf(n, true); if (pb) return pb.val === 'unconditional'; }   /* a value another file published (B.IC.pause) */
    /* a member of a local literal table (ICONS[k], LABELS.x), or the part of local data the path names (ROWS[i].id) */
    return remember('mem', n, ctx, () => { const vs = partsOf(n); return vs ? vs.every((v) => ok(v, ctx)) : tableOk(n.object, ctx); });
  }
  function keysOk(o) {
    if (!o) return false;
    if (o.type === 'ObjectExpression') return o.properties.every((q) => q.type === 'Property' && !q.computed);
    if (o.type === 'Identifier') {
      const b = bindingOf(o); if (!b || b.e.opaque || b.e.param || b.e.fns.length || b.e.mut.length || b.e.nestedMut) return false;
      return b.e.defs.length > 0 && b.e.defs.every(keysOk);
    }
    return false;
  }
  function tableOk(o, ctx) {
    if (!o) return false;
    if (o.type === 'ObjectExpression') return o.properties.every((q) => q.type === 'Property' && !FN.has(q.value.type) && (ok(q.value, ctx) || tableOk(q.value, ctx)));
    if (o.type === 'ArrayExpression') return o.elements.every((e) => !e || (e.type !== 'SpreadElement' && (ok(e, ctx) || tableOk(e, ctx))));
    if (o.type === 'MemberExpression') return tableOk(o.object, ctx);
    if (o.type === 'ConditionalExpression') return tableOk(o.consequent, ctx) && tableOk(o.alternate, ctx);   /* jp ? [...] : [...] */
    if (o.type === 'LogicalExpression') return tableOk(o.right, ctx) && (o.operator === '&&' || tableOk(o.left, ctx));
    if (o.type === 'Identifier') {
      const b = bindingOf(o); if (!b || b.e.opaque || b.e.param || b.e.fns.length || b.e.nestedMut) return false;   /* (a table written into through a deeper path, or by Object.assign, is not the literal) */
      return b.e.defs.length > 0 && b.e.defs.every((d) => tableOk(d, ctx)) && b.e.mut.every((m) => !m.__spread && ok(m, ctx));
    }
    return false;
  }
  /* a .replace chain that rewrites both `&` and `<` into something safe is an encoder whatever it is given
     (the shape scripts/safe-output.mjs counts as a local escaper — still to be routed to IntMapSafe, but
     what it outputs cannot open a tag) */
  function encodesMarkup(n, ctx) {
    const seen = new Set();
    let x = n;
    while (x && x.type === 'CallExpression' && x.callee.type === 'MemberExpression' && ['replace', 'replaceAll'].includes(propName(x.callee))) {
      const re = x.arguments[0], rep = x.arguments[1];
      /* only a GLOBAL match of ONE character (`/</g`, `/[&<>"']/g`) replaces every occurrence — `/<b>/g`
         leaves `<i>` standing, and a decoder (`/&lt;/g` → '<') puts the character back */
      const global = propName(x.callee) === 'replaceAll' || (re && re.regex && re.regex.flags.includes('g'));
      const src = re && re.regex ? re.regex.pattern : (re && typeof re.value === 'string' ? re.value : null);
      if (src == null || !rep || !global) return false;
      const oneChar = /^\[[^\]]+\]$/.test(src) || /^\\?[^\\]$/.test(src);
      const repStr = typeof rep.value === 'string' ? rep.value : null;
      const repOk = repStr != null ? !/[<]/.test(repStr)
        : (FN.has(rep.type) ? summary(rep, ctx) === 'unconditional' : fnValue(rep, ctx) === 'unconditional');
      if (!repOk) return false;
      if (oneChar) for (const ch of ['&', '<']) if (src.includes(ch)) seen.add(ch);
      x = x.callee.object;
    }
    return seen.has('&') && seen.has('<');
  }
  function callLeaves(n, ctx) {
    const c = n.callee;
    /* an immediately invoked function: what it returns */
    if (FN.has(c.type)) { const f = summary(c, ctx); return f === 'unconditional' ? [] : f === 'transparent' ? n.arguments.flatMap((a) => leaves(a, ctx)) : [n]; }
    const p = pathOf(c);
    if (p && ESCAPER_PATH.test(p)) return [];
    if (p && TRUSTED_PATH.test(p)) return [];   /* judged at its own site — sinks(), kind 'trusted' */
    const t = trustedFor(p);
    if (t && !t.factory) return t.args === 'none' ? [] : argsOk(n, t, ctx);
    if (c.type === 'Identifier') {
      const own = ownTrusted(c.name, c);
      if (own) return own.args === 'none' ? [] : argsOk(n, own, ctx);
      const b = bindingOf(c);
      if (!b) {
        if (GLOBAL_SAFE.has(c.name)) return [];
        if (GLOBAL_THROUGH.has(c.name)) return n.arguments.flatMap((a) => leaves(a, ctx));
        const pb = pubOf(c);
        if (pb) return pb.fn === 'unconditional' ? [] : pb.fn === 'transparent' ? argsOk(n, null, ctx) : [n];
        const f = nameOf(c.name, ctx);
        if (f === 'unconditional') return [];
        if (f === 'transparent') return argsAt(n, nameNeeds(c.name, ctx), ctx);
        return [n];
      }
      const f = fnValue(c, ctx);
      if (f === 'unconditional') return [];
      if (f === 'transparent') {
        const fac = b.e.defs.map((d) => (d.type === 'CallExpression' ? trustedFor(pathOf(d.callee)) : null)).find(Boolean);
        if (!fac && b.e.fns.length === 1 && !b.e.defs.length) {
          const idx = needs(b.e.fns[0], ctx);
          if (Array.isArray(idx)) return idx.flatMap((i) => (n.arguments[i] ? leaves(n.arguments[i].type === 'SpreadElement' ? n.arguments[i].argument : n.arguments[i], ctx) : []));
        }
        /* a destructured dependency (`const { annotate } = makeX()`) is judged through the name index — and by its arguments */
        if (!fac && b.e.opaque && !b.e.param && !b.e.fns.length && !importOf(c)) return argsAt(n, nameNeeds(c.name, ctx), ctx);
        return argsOk(n, fac && fac.factory ? fac : null, ctx);
      }
      return [n];
    }
    if (c.type === 'MemberExpression') {
      const m = propName(c);
      const recv = c.object;
      if (recv.type === 'Identifier' && SAFE_NS.has(recv.name) && !bindingOf(recv)) return [];   /* Math.round, Date.now, Number.parseFloat */
      if (NUM_METHODS.has(m)) return [];
      if (DATE_METHODS.has(m) && !(m === 'toJSON' && !isDate(recv))) return [];
      /* new Intl.DateTimeFormat(…).format(d) — directly, or through a name bound only to such a formatter */
      if ((m === 'format' || m === 'select') && (() => { const vs = boundValues(recv); return !!vs && vs.length > 0 && vs.every((v) => v.type === 'NewExpression' && INTL_FORMATTERS.test(pathOf(v.callee))); })()) return [];
      if (isDate(recv)) return [];
      if (m === 'apply' || m === 'call') {
        /* f.apply(this, arguments) / f.call(this, a, b) — the call of f with those arguments */
        const f = fnValue(recv, ctx);
        if (f === 'unconditional') return [];
        if (f === 'transparent') {
          if (m === 'call') return n.arguments.slice(1).flatMap((a) => leaves(a, ctx));
          const a1 = n.arguments[1];
          if (a1 && a1.type === 'Identifier' && a1.name === 'arguments' && ctx.has(scopeOf(n))) return [];
          return (a1 && arrayOk(a1, ctx)) ? [] : [n];
        }
        return [n];
      }
      if (m === 'join') return (arrayOk(recv, ctx) && n.arguments.every((a) => ok(a, ctx))) ? [] : [n];
      if ((m === 'replace' || m === 'replaceAll') && encodesMarkup(n, ctx)) return [];
      if (STR_THROUGH.has(m)) {
        /* (output-taint-zero) a REPLACER FUNCTION is handed only parts of the receiver (the match, its groups, its offset, the
           receiver itself), so what it returns from them is the receiver's text again: the result is as safe as the receiver
           when the function is safe or passes its arguments through ('transparent'). A replacer that returns anything else
           (a record's field, a parameter of the enclosing function) is null here and the call stays a leaf. */
        const rep = n.arguments[1];
        const argsFine = (m === 'replace' || m === 'replaceAll') ? (rep && (FN.has(rep.type) || rep.type === 'Identifier') && fnValue(rep, ctx) ? true : ok(rep, ctx))
          : (['padStart', 'padEnd', 'concat'].includes(m) ? n.arguments.slice(m === 'concat' ? 0 : 1).every((a) => ok(a, ctx)) : true);
        return (ok(recv, ctx) && argsFine) ? [] : [n];
      }
      const f = fnValue(c, ctx);
      if (f === 'unconditional') return [];
      if (f === 'transparent') return argsOk(n, null, ctx);
      return [n];
    }
    return [n];
  }

  /* ── the sinks ──────────────────────────────────────────────────────────────────────────────── */
  const EMPTY = new Set();
  /* the function a parameter belongs to, when EVERY use of that function's name in this file is a direct
     call — then what reaches the sink through the parameter is what the callers pass, and the leaf is
     judged at each call site instead (a local `bubble(who, html){ d.innerHTML = html }` is exactly as safe
     as its callers). A function that is passed around, stored or exported has callers this file cannot see,
     so its parameter stays a leaf. */
  const refsByBinding = new Map();
  for (const n of all) {
    if (n.type !== 'Identifier') continue;
    const p = parent.get(n);
    if (p && ((p.type === 'MemberExpression' && p.property === n && !p.computed) || (p.type === 'Property' && p.key === n && !p.shorthand)
      || (FN.has(p.type) && p.id === n) || (p.type === 'VariableDeclarator' && p.id === n))) continue;
    if (p && FN.has(p.type) && p.params.includes(n)) continue;
    const s = ownerOf(n); if (!s) continue;
    const e = decls.get(s).get(n.name);
    if (!refsByBinding.has(e)) refsByBinding.set(e, []);
    refsByBinding.get(e).push(n);
  }
  function localCallers(fn) {
    let e = null;
    if (fn.type === 'FunctionDeclaration' && fn.id) e = decls.get(scopeOf(fn)).get(fn.id.name);
    else { const p = parent.get(fn); if (p && p.type === 'VariableDeclarator' && p.id.type === 'Identifier') e = decls.get(scopeOf(p)).get(p.id.name); }
    if (!e || e.fns.length !== 1 || e.defs.length || e.opaque || e.param) return null;
    /* (security-audit) an EXPORTED function has callers in other files: with no call in this one, its callers used
       to be the empty list — and a parameter it writes into a sink vanished as judged (`export function paint(el, h)
       { el.innerHTML = h }` counted nothing). Its parameter stays a leaf; its importers are judged by sinkParams. */
    const decl = fn.type === 'FunctionDeclaration' ? parent.get(fn) : parent.get(parent.get(parent.get(fn)) || fn);
    if (decl && (decl.type === 'ExportNamedDeclaration' || decl.type === 'ExportDefaultDeclaration')) return null;
    const refs = refsByBinding.get(e) || [];
    const calls = [];
    for (const r of refs) { const p = parent.get(r); if (!(p && p.type === 'CallExpression' && p.callee === r)) return null; calls.push(p); }
    return calls;
  }
  function lift(leaf, depth, seen) {
    if (leaf.type !== 'Identifier' || depth > 6) return [leaf];
    const b = bindingOf(leaf);
    if (!b || !b.e.param || b.e.opaque || b.e.defs.length || b.e.mut.length || !b.scope || b.scope === ast) return [leaf];
    const fn = b.scope;
    const i = fn.params.findIndex((p) => p.type === 'Identifier' && p.name === leaf.name);
    if (i < 0 || seen.has(fn)) return [leaf];
    const calls = localCallers(fn); if (!calls) return [leaf];
    const next = new Set(seen); next.add(fn);
    return calls.flatMap((c) => {
      const a = c.arguments[i];
      if (!a) return [];
      if (a.type === 'SpreadElement') return [a];
      return leaves(a, EMPTY).flatMap((l) => lift(l, depth + 1, next));
    });
  }
  /* an element made by a document with no browsing context (document.implementation.createHTMLDocument —
     IntMapSafe.text's parse) fetches and runs nothing: writing markup into it is not a sink */
  function inertElement(o) {
    if (!o || o.type !== 'Identifier') return false;
    const b = bindingOf(o); if (!b || b.e.opaque || b.e.param || b.e.defs.length !== 1) return false;
    const d = b.e.defs[0];
    if (d.type !== 'CallExpression' || propName(d.callee) !== 'createElement' || d.callee.object.type !== 'Identifier') return false;
    const db = bindingOf(d.callee.object);
    return !!db && !db.e.opaque && !db.e.param && db.e.defs.length > 0
      && db.e.defs.every((x) => /\.implementation\.createHTMLDocument\(/.test(text(x)));
  }
  /* ══ (security-audit) A FUNCTION THAT WRITES ITS PARAMETER INTO A SINK IS A SINK FOR ITS CALLERS ═════════════════
     js/map-tooltip.js `setMapTooltipHTML(el, html)` assigns `el.innerHTML = html`; the leaf it leaves here is its
     own parameter, and the calls in other files — one of which wrote an RSS title raw (js/news-ui.js) — were never
     judged, because a call is not an assignment. lift() already follows a parameter to the callers of a function
     used only in its own file; this is the same step across files. A parameter that reaches a sink of this file
     unjudged, of a function lift could not follow, is reported with the CHANNELS that function is published on —
     the two by which another file can name THIS function and no other:
       global  `window.N = f` / `globalThis.N = f` / `self.N = f`  → a call `window.N(…)` / `globalThis.N(…)`, or a
               bare `N(…)` that no binding of the calling file answers;
       module  `export function f` / `export const f` / `export { f as N }`  → a call through an import of that file
               (`import { N }` / `import * as M` then `M.N(…)`).
     scan() collects them from every file and judges each such call as a sink (a fixpoint: a wrapper of a wrapper is
     found in the next round). DISCOVERED, NOT LISTED (.agents/rules/no-ad-hoc-hardcoding.md §2.4).
     ⚠ NOT BY NAME ALONE. Measured 2026-10-23: matching every `x.N(…)` by the property name found 27 «wrappers» and
     turned `window.open`, `.read`, `.show`, `.row` … into sinks (+597 leaves, most of them not HTML at all) — a name
     like `open` is 143 different functions in js/. A call through an object handed in (`HOST.N`, `K.N`) cannot be
     resolved to one function here, so such a wrapper keeps the leaf at its definition, as before: what this rule
     cannot follow stays owed where it is written. */
  const GLOBAL_OBJ = /^(?:window|globalThis|self)\.([A-Za-z_$][\w$]*)$/;
  const globalName = (m) => { const r = GLOBAL_OBJ.exec(pathOf(m)); return r ? r[1] : null; };
  const modOf = (spec) => (typeof spec === 'string' && /^\.\.?\//.test(spec) ? posix.normalize(posix.join(posix.dirname(file), spec)) : null);
  /* local name → { mod, name } for every import of a relative module (a namespace import has name '*') */
  const imports = new Map();
  for (const n of all) {
    if (n.type !== 'ImportDeclaration') continue;
    const mod = modOf(n.source.value); if (!mod) continue;
    for (const sp of n.specifiers) {
      if (sp.type === 'ImportSpecifier') imports.set(sp.local.name, { mod, name: sp.imported.name != null ? sp.imported.name : String(sp.imported.value) });
      else if (sp.type === 'ImportDefaultSpecifier') imports.set(sp.local.name, { mod, name: 'default' });
      else if (sp.type === 'ImportNamespaceSpecifier') imports.set(sp.local.name, { mod, name: '*' });
    }
  }
  const importOf = (id) => { const s = ownerOf(id); return (s === ast && imports.has(id.name)) ? imports.get(id.name) : null; };
  /* the channel keys a call reaches its function by — '' when it reaches none this rule can name */
  function callKey(c) {
    { const ch = channelOf(c); if (ch && ch !== 'global:' && !ch.endsWith('#') && !ch.endsWith('()') && (ch.startsWith('global:') || ch.startsWith('module:'))
        && !(c.type === 'Identifier' && bindingOf(c) && !importOf(c))) return ch; }
    if (c.type === 'Identifier') {
      const im = importOf(c); if (im) return im.name === '*' ? '' : 'module:' + im.mod + '#' + im.name;
      return bindingOf(c) ? '' : 'global:' + c.name;
    }
    if (c.type === 'MemberExpression') {
      const g = globalName(c); if (g) return 'global:' + g;
      if (!c.computed && c.object.type === 'Identifier') { const im = importOf(c.object); if (im && im.name === '*') return 'module:' + im.mod + '#' + c.property.name; }
    }
    return '';
  }
  /* every sink with the NODES of its unjudged leaves. `via` — channel key → argument indices (sinkParams, over the
     whole repository): a call reaching one is a sink for those arguments, judged here at the call like any other. */
  function rawSinks(via) {
    const out = [];
    for (const n of all) {
      const found = [];
      if (n.type === 'AssignmentExpression' && (n.operator === '=' || n.operator === '+=') && n.left.type === 'MemberExpression') {
        const k = propName(n.left);
        if ((k === 'innerHTML' || k === 'outerHTML') && !(k === 'innerHTML' && inertElement(n.left.object))) found.push([k, n.right]);
      } else if (n.type === 'CallExpression') {
        if (n.callee.type === 'MemberExpression') {
          const k = propName(n.callee);
          if (k === 'insertAdjacentHTML') found.push([k, n.arguments[1]]);
          else if (k === 'setHTML') found.push([k, n.arguments[0]]);
          else if (TRUSTED_PATH.test(pathOf(n.callee))) found.push(['trusted', n.arguments[0]]);
        }
        /* a call through a channel a wrapper is published on, or through a METHOD NAME every definition of which in js/
           is such a wrapper (validated in scan(): 'method:addPopup') — the same argument is judged once */
        for (const key of via && via.size ? [callKey(n.callee), methodKey(n.callee)] : []) {
          const ix = key && via.get(key);
          if (ix) for (const i of [...ix].sort()) if (n.arguments[i] && n.arguments[i].type !== 'SpreadElement' && !found.some(([, v]) => v === n.arguments[i])) found.push(['via ' + key, n.arguments[i]]);
        }
      } else if (n.type === 'MemberExpression' && TRUSTED_PATH.test(pathOf(n))) {
        const p = parent.get(n);
        if (!(p && ((p.type === 'CallExpression' && p.callee === n) || (p.type === 'MemberExpression' && p.object === n)))) {
          out.push({ line: n.loc.start.line, kind: 'trusted', bad: [n], verbatim: true });
        }
        continue;
      }
      for (const [kind, value] of found) {
        const bad = value ? [...new Set(leaves(value, EMPTY).flatMap((l) => lift(l, 0, new Set())).flatMap(uncover))] : [];
        out.push({ line: n.loc.start.line, kind, bad });
      }
    }
    return out;
  }
  /* a leaf that is the parameter of a covered wrapper → the arguments of its direct calls here (the rest are judged at theirs) */
  function uncover(x) {
    if (x.type !== 'Identifier' || !covered.size) return [x];
    const b = bindingOf(x); if (!b || !b.e.param || !b.scope || !covered.has(b.scope)) return [x];
    const c = covered.get(b.scope); const i = b.scope.params.findIndex((q) => q.type === 'Identifier' && q.name === x.name);
    if (i < 0 || !c.indices.has(i)) return [x];
    return c.localCalls.flatMap((call) => (call.arguments[i] ? (call.arguments[i].type === 'SpreadElement' ? [call.arguments[i]] : leaves(call.arguments[i], EMPTY)) : []));
  }
  function sinks(via) {
    return rawSinks(via).map((s) => ({ line: s.line, kind: s.kind, leaves: s.bad.map((x) => (s.verbatim
      ? { line: x.loc.start.line, text: text(x), why: () => [{ line: x.loc.start.line, text: text(x) }] }
      : { line: x.loc.start.line, text: text(x).replace(/\s+/g, ' ').slice(0, 80), why: () => explain(x) })) }));
  }
  /* ══ METHOD NAMES — a wrapper reached as `x.addPopup(o, ll, html)` on an object no channel names ══════════════════
     The receiver cannot be resolved (an engine handed in), so the call is matched by NAME — which alone is wrong
     (`open` is 143 functions in js/; matching it turned `window.open` into a sink). A name is used only when EVERY
     function this repository defines under it is a wrapper of the same argument, and no read of `.name` anywhere
     is anything but a call: then whatever function `x.name(…)` reaches writes that argument into a sink. */
  const methodKey = (c) => (c && c.type === 'MemberExpression' && (!c.computed || (c.property.type === 'Literal' && typeof c.property.value === 'string')) ? 'method:' + stepOf(c) : '');
  function methodNamesOf(fn) {
    const p = parent.get(fn); const out = [];
    if (p && p.type === 'Property' && p.value === fn && !p.computed && p.kind === 'init') out.push(p.key.type === 'Identifier' ? p.key.name : String(p.key.value));
    if (p && p.type === 'AssignmentExpression' && p.right === fn && p.left.type === 'MemberExpression' && !p.left.computed) out.push(p.left.property.name);
    return out;
  }
  /* every definition (a function under the name) and every other use of each method name in this file */
  function methodUses() {
    const defs = new Map(), escapes = new Map();
    const bump = (k) => escapes.set(k, (escapes.get(k) || 0) + 1);
    for (const n of all) {
      if (FN.has(n.type)) { for (const k of methodNamesOf(n)) { if (!defs.has(k)) defs.set(k, []); defs.get(k).push(n); } continue; }
      if (n.type === 'MemberExpression') {
        const k = methodKey(n); if (!k) continue;
        const p = parent.get(n);
        if (p && p.type === 'CallExpression' && p.callee === n) continue;
        if (p && p.type === 'AssignmentExpression' && p.left === n && FN.has(p.right.type)) continue;   /* a definition */
        if (p && p.type === 'UnaryExpression' && p.operator === 'typeof') continue;
        if (p && p.type === 'LogicalExpression' && p.left === n && p.operator === '&&') continue;
        if (p && p.type === 'ChainExpression') { const q = parent.get(p); if (q && q.type === 'CallExpression' && q.callee === p) continue; }
        bump(k.slice(7));
      } else if (n.type === 'Property' && !n.computed && (parent.get(n) || {}).type === 'ObjectPattern') bump(n.key.type === 'Identifier' ? n.key.name : String(n.key.value));
      else if (n.type === 'Property' && !n.computed && !FN.has(n.value.type) && (parent.get(n) || {}).type === 'ObjectExpression') bump(n.key.type === 'Identifier' ? n.key.name : String(n.key.value));
    }
    return { defs, escapes };
  }
  /* ══ THE BODY OF A WRAPPER — the same value is not counted twice ══════════════════════════════════════════
     `setMapTooltipHTML(el, html){ el.innerHTML = html }` leaves `html` unjudged here, and every call of it is judged
     where it is written (via). Counting `html` too is the value counted twice — but only when EVERY way of reaching
     the function is one of those judged calls: each reference to it here is a direct call (its argument is judged
     here, as lift() does) or a publication on channels that are all judged sinks and that nothing anywhere uses
     except to call them; and an object it is published in goes nowhere else. Anything else — a wrapper no channel
     names, a channel handed away, the object returned from an unpublished function — and `html` stays a leaf. */
  let covered = new Map();   /* fn → Set(index) whose callers are all judged */
  const setCovered = (m) => { covered = m; };
  function coverageCandidates(via) {
    const out = [];
    for (const w of sinkParams(via)) {
      const fn = w.fn; const keys = channelsOf(fn);
      if (!keys.length || !keys.every((k) => via.has(k) && via.get(k).has(w.index))) continue;
      /* every reference to the function here: a direct call, or a publication whose object goes nowhere else */
      let e = null; const p = parent.get(fn);
      if (fn.type === 'FunctionDeclaration' && fn.id) e = decls.get(scopeOf(fn)).get(fn.id.name);
      else if (p && p.type === 'VariableDeclarator' && p.id.type === 'Identifier') e = decls.get(scopeOf(p)).get(p.id.name);
      const refs = e ? (refsByBinding.get(e) || []) : [];
      /* an object literal holding the function under \`key\`: handed only to channels, or read here for other members */
      const objOk = (o, key) => {
        if (publishedRoots.has(o)) return true;
        const q = parent.get(o);
        if (!(q && q.type === 'VariableDeclarator' && q.init === o && q.id.type === 'Identifier')) return false;
        const be = decls.get(scopeOf(q)).get(q.id.name);
        return (refsByBinding.get(be) || []).every((r) => {
          if (publishedRoots.has(r)) return true;
          const pr = parent.get(r);
          return !!pr && pr.type === 'MemberExpression' && pr.object === r && stepOf(pr) !== key;
        });
      };
      const keyOf = (q) => (q.key.type === 'Identifier' ? q.key.name : String(q.key.value));
      const holderOk = (node) => {
        const q = parent.get(node);
        if (q && q.type === 'Property' && (q.value === node || (q.shorthand && q.key === node))) return !q.computed && objOk(parent.get(q), keyOf(q));   /* (a shorthand `{ f }` is reached by its key node too) */
        return publishedRoots.has(node) || (q && q.type === 'AssignmentExpression' && q.right === node);
      };
      /* reached by a validated METHOD NAME, every `.name(…)` in js/ is a judged call whatever object it hangs on — where
         the object goes no longer matters (what is not read here: a member reached reflectively, `o[k]` / Object.values) */
      const byName = keys.some((k) => k.startsWith('method:'));
      let ok = byName || fn.type === 'FunctionDeclaration' || (p && p.type === 'VariableDeclarator') || holderOk(fn);
      for (const r of refs) {
        const q = parent.get(r);
        if (q && q.type === 'CallExpression' && q.callee === r) continue;
        if (q && q.type === 'ExportSpecifier') continue;
        if (!holderOk(r)) { ok = false; break; }
      }
      if (ok) out.push({ fn, index: w.index, keys, localCalls: refs.map((r) => parent.get(r)).filter((q) => q && q.type === 'CallExpression') });
    }
    return out;
  }

  /* the channels `fn` is published on (see above) */
  function channelsOf(fn) {
    const out = new Set();
    const p = parent.get(fn);
    let e = null, top = null;
    if (fn.type === 'FunctionDeclaration' && fn.id) { e = decls.get(scopeOf(fn)).get(fn.id.name); top = p; if (p && p.type === 'ExportNamedDeclaration') out.add('module:' + file + '#' + fn.id.name); if (p && p.type === 'ExportDefaultDeclaration') out.add('module:' + file + '#default'); }
    else if (p && p.type === 'VariableDeclarator' && p.id.type === 'Identifier' && p.init === fn) {
      e = decls.get(scopeOf(p)).get(p.id.name); const d = parent.get(p); top = d && parent.get(d);
      if (top && top.type === 'ExportNamedDeclaration') out.add('module:' + file + '#' + p.id.name);
    } else if (p && p.type === 'AssignmentExpression' && p.right === fn && p.left.type === 'MemberExpression') { const g = globalName(p.left); if (g) out.add('global:' + g); }
    else if (p && p.type === 'ExportDefaultDeclaration') out.add('module:' + file + '#default');
    for (const k of methodNamesOf(fn)) out.add('method:' + k);
    for (const x of pubList) if (x.node === fn || (e && x.node && x.node.type === 'Identifier' && (refsByBinding.get(e) || []).includes(x.node))) if (!x.key.endsWith('()')) out.add(x.key);
    if (e && e.fns.length === 1 && !e.defs.length) for (const r of refsByBinding.get(e) || []) {
      const q = parent.get(r);
      if (q && q.type === 'AssignmentExpression' && q.right === r && q.left.type === 'MemberExpression') { const g = globalName(q.left); if (g) out.add('global:' + g); }
      else if (q && q.type === 'ExportSpecifier' && q.local === r) out.add('module:' + file + '#' + (q.exported.name != null ? q.exported.name : String(q.exported.value)));
    }
    return [...out];
  }
  function sinkParams(via) {
    const out = [];
    for (const s of rawSinks(via)) for (const x of s.bad) {
      if (x.type !== 'Identifier') continue;
      const b = bindingOf(x);
      if (!b || !b.e.param || b.e.opaque || b.e.defs.length || b.e.mut.length || !b.scope || b.scope === ast) continue;
      const i = b.scope.params.findIndex((q) => q.type === 'Identifier' && q.name === x.name);
      if (i < 0) continue;
      for (const key of channelsOf(b.scope)) out.push({ key, index: i, line: b.scope.loc.start.line, fn: b.scope });
    }
    return out;
  }
  /* --why: follow a leaf into the local definitions and the returns of the local functions that make it
     unjudged, down to the reads that actually decide it (a record's field, a parameter, another module) */
  function explain(x, depth = 0, seen = new Set()) {
    if (depth > 5 || seen.has(x)) return [];
    seen.add(x);
    const here = (n) => ({ line: n.loc.start.line, text: text(n).replace(/\s+/g, ' ').slice(0, 90) });
    const ofBinding = (id) => { const b = bindingOf(id); return (b && !b.e.opaque && !b.e.param) ? [...b.e.defs, ...b.e.mut.map((m) => m.__spread || m)].flatMap((d) => leaves(d, EMPTY)) : []; };
    let inner = [];
    if (x.type === 'Identifier') inner = ofBinding(x);
    else if (x.type === 'CallExpression') {
      const c = x.callee;
      if (c.type === 'Identifier') { const b = bindingOf(c); if (b) inner = b.e.fns.flatMap((f) => returnsOf(f).flatMap((r) => leaves(r, EMPTY))); }
      else if (c.type === 'MemberExpression' && ['join', 'map'].includes(propName(c))) {
        let o = c.object; if (o.type === 'CallExpression' && propName(o.callee) === 'map') o = o.arguments[0];
        if (o && FN.has(o.type)) inner = returnsOf(o).flatMap((r) => leaves(r, EMPTY));
        else if (o && o.type === 'Identifier') inner = ofBinding(o);
      }
    }
    if (!inner.length) return [here(x)];
    return inner.flatMap((y) => explain(y, depth + 1, seen));
  }

  /* functions this file OFFERS by name — the repository-wide name index. A helper only ever called
     directly inside its own function (a CSV quoter called `esc` inside an export routine) cannot be what
     another file receives as `esc`, so it is not offered; a function at the top of the file, stored in an
     object, passed or returned is. */
  /* A reference offers the function under its name unless it is a direct call — or the callback of an array
     iteration (`rows.map(esc)`), which the array method calls with its elements and never stores under any name. */
  const CALLBACK_ONLY = new Set([...ITER, 'reduce', 'reduceRight', 'sort', 'toSorted']);
  const offered = (e) => (refsByBinding.get(e) || []).some((r) => {
    const p = parent.get(r);
    if (p && p.type === 'CallExpression' && p.callee === r) return false;
    if (p && p.type === 'CallExpression' && p.arguments[0] === r && p.callee.type === 'MemberExpression' && CALLBACK_ONLY.has(propName(p.callee))) return false;
    return true;
  });
  /* the top of a CLASSIC script is the global scope every other script shares; the top of an ES MODULE is not — a
     module offers what it exports (or hands out by reference), never a helper it only calls itself */
  const isModule = ast.body.some((s) => s.type === 'ImportDeclaration' || s.type === 'ExportNamedDeclaration' || s.type === 'ExportDefaultDeclaration' || s.type === 'ExportAllDeclaration');
  const exportedDecl = (n) => { const p = parent.get(n); const q = p && p.type === 'VariableDeclaration' ? parent.get(p) : p; return !!q && (q.type === 'ExportNamedDeclaration' || q.type === 'ExportDefaultDeclaration'); };
  const atTop = (sc, n) => sc === ast && (!isModule || exportedDecl(n));
  const named = new Map();
  const note = (name, f) => { if (!named.has(name)) named.set(name, []); named.get(name).push(f); };
  for (const n of all) {
    if (n.type === 'FunctionDeclaration' && n.id) {
      const sc = scopeOf(n);
      if (atTop(sc, n) || offered(decls.get(sc).get(n.id.name))) note(n.id.name, n);
    } else if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && n.init
      && (FN.has(n.init.type) || ESCAPER_PATH.test(pathOf(n.init)) || (n.init.type === 'CallExpression' && (trustedFor(pathOf(n.init.callee)) || {}).factory))) {
      const sc = scopeOf(n);
      if (atTop(sc, n) || offered(decls.get(sc).get(n.id.name))) note(n.id.name, n.init);
    } else if (n.type === 'Property' && !n.computed && n.key.type === 'Identifier' && FN.has(n.value.type) && n.kind !== 'set') {
      /* a getter (`get escapeHtml(){ return escapeHtml; }` — js/app-body.js IM_HOST) offers what it RETURNS */
      note(n.key.name, n.kind === 'get' ? { getter: n.value } : n.value);
    } else if (n.type === 'AssignmentExpression' && n.operator === '=' && n.left.type === 'MemberExpression' && !n.left.computed && FN.has(n.right.type)) {
      note(n.left.property.name, n.right);   /* window.fmtTemp = function(…){…} / HOST.x = (…) => … */
    } else if (n.type === 'Property' && !n.computed && n.key.type === 'Identifier' && n.value.type === 'Identifier' && n.kind === 'init' && parent.get(n).type === 'ObjectExpression') {
      note(n.key.name, n.value);       /* { escapeHtml } / { esc: escapeHtml } — what the name is bound to */
    }
  }
  /* does the syntax of \`node\` say the name \`k\` (an identifier, or a member \`.k\`)? */
  const namesItself = (node, k) => {
    let hit = false;
    (function go(x) {
      if (hit || !x || typeof x.type !== 'string') return;
      if (x.type === 'Identifier' && x.name === k) { hit = true; return; }
      for (const key in x) { if (key === 'loc') continue; const v = x[key]; if (Array.isArray(v)) v.forEach(go); else if (v && typeof v.type === 'string') go(v); }
    })(node);
    return hit;
  };
  const verdictAsFunction = (f, ctx) => (f.getter ? weakest(returnsOf(f.getter).map((r) => fnValue(r, ctx)))
    : (FN.has(f.type) ? summary(f, ctx) : fnValue(f, ctx)));
  /* per entry: `u` / `t` — the verdict with a reference back to the same name taken as 'unconditional' / 'transparent';
     `grounded` — the verdict with no such assumption (an entry that only re-offers the name is null here) */
  /* (output-taint-zero) WHICH ARGUMENTS a transparent entry's output depends on (needs()), so a call through the name index
     is judged by those and not by every argument — `annotate(text, opts)` places only `text`. An entry that is not a
     function of this file (a re-offer of a name received from elsewhere, a getter) says nothing here: null = all of them. */
  const entryNeeds = (f) => {
    let nd = null;
    if (FN.has(f.type)) nd = needs(f, EMPTY);
    else if (f.type === 'Identifier') { const b = bindingOf(f); if (b && !b.e.param && !b.e.opaque && !b.e.defs.length && b.e.fns.length === 1) nd = needs(b.e.fns[0], EMPTY); }
    return Array.isArray(nd) ? nd : null;   /* (a cycle answers true, not a list: all of them) */
  };
  const definedFunctions = () => new Map([...named].map(([k, fs]) => [k, fs.map((f) => {
    const t = [...declaredFn].find(([, d]) => d === f);
    if (t) { const v = verdictOf(t[0]); return { u: v, t: v, grounded: v, n: null }; }
    const grounded = verdictAsFunction(f, EMPTY);
    const n = grounded === 'transparent' ? entryNeeds(f) : null;
    /* an entry that does not name its own name gives the same verdict under any assumption — judged once (the
       assumption is for the re-offer `{ esc }` / `esc = K.esc`, whose own text says the name) */
    if (grounded === 'unconditional' || !namesItself(f.getter || f, k)) return { u: grounded, t: grounded, grounded, n };
    return { u: verdictAsFunction(f, new Set(['self:' + k])), t: verdictAsFunction(f, new Set(['selfT:' + k])), grounded, n };
  })]));
  /* ── what THIS file writes into a channel (see channelOf) ── every writer is a publication; an object written
     there publishes each of its members one level down, and a value whose members cannot all be named here poisons
     '<channel>.*' so no member of it is read as known. Found from the syntax alone (the same in every round); each
     round judges them again under the index of the round before (publicationVerdicts). */
  const pubList = [];
  const publishedRoots = new Set();   /* the values handed to a channel as a whole (`window.X = API`, `return API` of a published function) */
  {
    const addPub = (key, node) => pubList.push({ key, node });
    const objectsOf = (v, depth = 0) => {
      if (!v || depth > 6) return null;
      if (v.type === 'ObjectExpression') return [v];
      if (v.type === 'ParenthesizedExpression') return objectsOf(v.expression, depth + 1);
      if (v.type === 'ConditionalExpression' || v.type === 'LogicalExpression') {
        const a = objectsOf(v.type === 'ConditionalExpression' ? v.consequent : v.left, depth + 1), b = objectsOf(v.type === 'ConditionalExpression' ? v.alternate : v.right, depth + 1);
        return a && b ? [...a, ...b] : null;
      }
      if (v.type === 'CallExpression' && pathOf(v.callee) === 'Object.freeze') return objectsOf(v.arguments[0], depth + 1);
      if (v.type === 'CallExpression' && FN.has(v.callee.type)) { const rs = returnsOf(v.callee); const os = rs.map((r) => objectsOf(r, depth + 1)); return rs.length && os.every(Boolean) ? os.flat() : null; }
      if (v.type === 'Identifier') {
        const b = bindingOf(v);
        if (!b || b.e.param || b.e.opaque || b.e.fns.length || !b.e.defs.length) return null;
        const os = b.e.defs.map((d) => objectsOf(d, depth + 1)); return os.every(Boolean) ? os.flat() : null;
      }
      return null;
    };
    const publish = (key, v, depth = 0) => {
      if (!v || depth > 3) return;
      if (depth === 0) publishedRoots.add(v);
      /* members written into a local name after it was made: `api.point = f` before `window.X = api` */
      const extraProps = (x) => { if (x.type !== 'Identifier') return; const b = bindingOf(x); if (!b) return;
        for (const [k, vs] of b.e.props) for (const w of vs) publish(key + '.' + k, w, depth + 1);
        if (b.e.nestedMut || b.e.mut.length > [...b.e.props.values()].reduce((a, q) => a + q.length, 0)) addPub(key + '.*', null); };
      const objs = objectsOf(v);
      if (objs) {
        for (const o of objs) for (const q of o.properties) {
          if (q.type !== 'Property' || q.computed || q.kind !== 'init') { addPub(key + '.*', null); continue; }
          publish(key + '.' + (q.key.type === 'Identifier' ? q.key.name : String(q.key.value)), q.value, depth + 1);
        }
        extraProps(v);
        return;
      }
      addPub(key, v);
      const isFn = FN.has(v.type) || (v.type === 'Identifier' && (() => { const b = bindingOf(v); return !!b && !b.e.param && !b.e.opaque && b.e.fns.length > 0 && !b.e.defs.length; })());
      if (isFn) extraProps(v); else addPub(key + '.*', null);   /* a value this file cannot open: none of its members is known */
      /* what a published function returns is published too, one call deeper (`mapTooltip()` → its API object) */
      if (isFn && !key.endsWith('()')) {
        const fnsOf = FN.has(v.type) ? [v] : bindingOf(v).e.fns;
        for (const fn of fnsOf) for (const r of returnsOf(fn)) { publishedRoots.add(r); publish(key + '()', r, depth + 1); }
        if (fnsOf.some((fn) => fn.body.type !== 'BlockStatement' ? false : !returnsOf(fn).length)) addPub(key + '()', null);
      }
    };
    const writable = (ch) => ch && ch !== 'global:' && !ch.endsWith('#');
    for (const n of all) {
      if (n.type === 'AssignmentExpression' && n.left.type === 'MemberExpression' && ['=', '+=', '||=', '??=', '&&='].includes(n.operator)) {
        const ch = channelOf(n.left, true);
        if (writable(ch)) publish(ch, n.right);
      } else if (n.type === 'CallExpression' && /^Object.(?:assign|defineProperty|defineProperties|setPrototypeOf)$/.test(pathOf(n.callee))) {
        /* Object.assign(window.X, { k }) writes members; the property-descriptor forms write what no path names */
        const ch = channelOf(n.arguments[0], true);
        if (writable(ch)) {
          if (pathOf(n.callee) === 'Object.assign') for (const a of n.arguments.slice(1)) { if (a.type === 'ObjectExpression') publish(ch, a); else addPub(ch + '.*', null); }
          else addPub(ch + '.*', null);
        }
      } else if (n.type === 'ExportNamedDeclaration' && n.declaration) {
        const d = n.declaration;
        if (d.type === 'FunctionDeclaration' && d.id) publish('module:' + file + '#' + d.id.name, d);
        else if (d.type === 'VariableDeclaration') for (const v of d.declarations) if (v.id.type === 'Identifier') publish('module:' + file + '#' + v.id.name, v.init ? (FN.has(v.init.type) ? v.init : v.id) : null);
        else if (d.type === 'ClassDeclaration' && d.id) addPub('module:' + file + '#' + d.id.name + '.*', null);
      } else if (n.type === 'ExportNamedDeclaration' && !n.source) {
        for (const sp of n.specifiers) publish('module:' + file + '#' + (sp.exported.name != null ? sp.exported.name : String(sp.exported.value)), sp.local);
      } else if (n.type === 'ExportNamedDeclaration' && n.source) {
        /* a re-export: its channel is the other file's, which this file does not judge */
        for (const sp of n.specifiers) { const k = 'module:' + file + '#' + (sp.exported.name != null ? sp.exported.name : String(sp.exported.value)); addPub(k, null); addPub(k + '.*', null); }
      } else if (n.type === 'ExportAllDeclaration') addPub('module:' + file + '#*', null);
      else if (n.type === 'ExportDefaultDeclaration') publish('module:' + file + '#default', n.declaration);
      else if (!isModule && scopeOf(n) === ast && (n.type === 'FunctionDeclaration' && n.id)) publish('global:' + n.id.name, n);   /* a classic script's top level is the shared global scope */
      else if (!isModule && n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && scopeOf(n) === ast && n.init) publish('global:' + n.id.name, FN.has(n.init.type) ? n.init : n.id);
    }
  }
  /* each publication judged: as a function, and as a value */
  /* ══ AN AUTHORED STORE — markup this repository wrote, verified at every door it comes in by ═══════════════
     A local name S that starts empty (`Object.create(null)` / `{}` / `[]`) and is written ONLY as `S[k] = p`, where p
     is a parameter of a function D, holds exactly what D's callers hand it. D is reached only through a channel
     (`window.X = { define }` → 'global:X.define') or a direct call here. If EVERY call of that channel in js/ and the
     pages — and every local call — passes a PURE LITERAL there (strings, numbers, nested object / array literals,
     `+` of literals; no name, no call, no template with an expression, no spread, no computed key, no method), then
     everything read out of S is text a file of this repository spells out, with whatever markup it chose to write
     (`<b>`, `<a href>`, `&amp;`): AUTHORED, and safe to parse. One call with anything else, one use of the
     channel that is not a call (handed away, `.call`, `[k]`), one other use of S (passed, returned whole, written
     another way) — and nothing read from S is authored.
     This is rule ③ (a parameter is what its callers pass) and rule ④ (a channel is every one of its writers) run
     across files in the other direction: from a channel to the calls INTO it. What it does not see: a writer
     outside js/ and the pages; the CONTENTS of S changed after they are stored by a file holding a reference to
     them (the store's owner may freeze them — that is a guarantee at run time, not one read here). */
  const pureLiteral = (n) => {
    if (!n) return false;
    switch (n.type) {
      case 'Literal': return true;
      case 'TemplateLiteral': return n.expressions.length === 0;
      case 'ParenthesizedExpression': return pureLiteral(n.expression);
      case 'UnaryExpression': return (n.operator === '-' || n.operator === '+' || n.operator === '!') && pureLiteral(n.argument);
      case 'BinaryExpression': return n.operator === '+' && pureLiteral(n.left) && pureLiteral(n.right);
      case 'ArrayExpression': return n.elements.every((e) => e === null || (e.type !== 'SpreadElement' && pureLiteral(e)));
      case 'ObjectExpression': return n.properties.every((q) => q.type === 'Property' && q.kind === 'init' && !q.computed && !q.method && !q.shorthand && pureLiteral(q.value));
      default: return false;
    }
  };
  const emptyStart = (d) => (d.type === 'ObjectExpression' && !d.properties.length) || (d.type === 'ArrayExpression' && !d.elements.length)
    || (d.type === 'CallExpression' && pathOf(d.callee) === 'Object.create' && d.arguments.length === 1 && d.arguments[0].type === 'Literal' && d.arguments[0].value === null);
  /* the stores of this file and the channels their writer is reached by — from the syntax alone */
  let storeList = null;
  function authoredStores() {
    if (storeList) return storeList;
    storeList = [];
    for (const [, m] of decls) for (const [, e] of m) {
      if (e.param || e.opaque || e.fns.length || e.nestedMut || !e.defs.length || !e.defs.every(emptyStart) || !e.mut.length) continue;
      const refs = refsByBinding.get(e) || [];
      let writer = null, index = -1, bad = false;
      for (const r of refs) {
        const p = parent.get(r);
        if (!(p && p.type === 'MemberExpression' && p.object === r)) { bad = true; break; }   /* S itself handed on, returned or aliased */
        const q = parent.get(p);
        if (q && q.type === 'AssignmentExpression' && q.left === p) {
          if (q.operator !== '=' || q.right.type !== 'Identifier') { bad = true; break; }
          const pb = bindingOf(q.right);
          if (!pb || !pb.e.param || pb.e.opaque || pb.e.defs.length || pb.e.mut.length || !pb.scope || !FN.has(pb.scope.type)) { bad = true; break; }
          const i = pb.scope.params.findIndex((x) => x.type === 'Identifier' && x.name === q.right.name);
          if (i < 0 || (writer && (writer !== pb.scope || index !== i))) { bad = true; break; }
          writer = pb.scope; index = i;
        } else if (q && ((q.type === 'UpdateExpression' && q.argument === p) || (q.type === 'UnaryExpression' && q.operator === 'delete'))) { bad = true; break; }
        else if (q && q.type === 'CallExpression' && q.callee === p) { bad = true; break; }   /* S.method(…) may write */
      }
      if (bad || !writer || e.mut.length !== refs.filter((r) => { const q = parent.get(parent.get(r)); return q && q.type === 'AssignmentExpression' && q.left === parent.get(r); }).length) continue;
      /* how the writer is reached: each reference is a direct call here, or the value of a published member */
      const fnE = (() => { const p = parent.get(writer);
        if (writer.type === 'FunctionDeclaration' && writer.id) return decls.get(scopeOf(writer)).get(writer.id.name);
        if (p && p.type === 'VariableDeclarator' && p.id.type === 'Identifier') return decls.get(scopeOf(p)).get(p.id.name);
        return null; })();
      if (!fnE || fnE.fns.length !== 1 || fnE.defs.length || fnE.mut.length) continue;
      const keys = new Set(); const localArgs = []; let reachable = true;
      for (const r of refsByBinding.get(fnE) || []) {
        const p = parent.get(r);
        if (p && p.type === 'CallExpression' && p.callee === r) { localArgs.push(p.arguments[index] || null); continue; }
        const pubs = pubList.filter((x) => x.node === r);
        if (p && p.type === 'Property' && p.value === r && pubs.length) { for (const x of pubs) keys.add(x.key); continue; }
        reachable = false; break;
      }
      if (!reachable) continue;
      for (const x of pubList) if (x.node === writer) keys.add(x.key);
      storeList.push({ e, keys: [...keys], index, localOk: localArgs.every((a) => a === null || pureLiteral(a)) });
    }
    return storeList;
  }
  /* every use, in THIS file, of the given channels: calls (is argument i a pure literal?) and escapes */
  function channelUses(wanted) {
    const out = new Map();
    const note = (key) => { if (!out.has(key)) out.set(key, { calls: [], escapes: 0 }); return out.get(key); };
    const prefixOf = (ch) => [...wanted.keys()].filter((k) => k !== ch && k.startsWith(ch) && /[.#]/.test(k.charAt(ch.length)));
    for (const n of all) {
      if (n.type !== 'Identifier' && n.type !== 'MemberExpression') continue;
      const p = parent.get(n);
      if (n.type === 'Identifier' && p && ((p.type === 'MemberExpression' && p.property === n && !p.computed) || (p.type === 'Property' && p.key === n)
        || (p.type === 'VariableDeclarator' && p.id === n) || (FN.has(p.type) && (p.id === n || p.params.includes(n)))
        || /^(?:Import|Export)(?:Default|Namespace)?Specifier$/.test(p.type))) continue;   /* (the name an import binds is not a use) */
      const ch = channelOf(n, true);
      if (!ch || ch === 'global:' || ch.endsWith('#')) continue;
      if (wanted.has(ch)) {
        const u = note(ch);
        if (p && p.type === 'CallExpression' && p.callee === n) { const a = p.arguments[wanted.get(ch)]; u.calls.push(!a || pureLiteral(a)); }
        else if (!(p && p.type === 'AssignmentExpression' && p.left === n)) u.escapes++;   /* handed on, .call/.apply, aliased */
        continue;
      }
      const pre = prefixOf(ch); if (!pre.length) continue;
      /* the object the channel hangs on: harmless as the base of a NAMED member, an alias read back through
         channelOf, a truth test, or the `X = X || {…}` default; anything else may reach the member unseen */
      const harmless = p && (
        (p.type === 'MemberExpression' && p.object === n && (!p.computed || p.property.type === 'Literal'))
        || (p.type === 'VariableDeclarator' && p.init === n && p.id.type === 'Identifier' && channelOf(p.id, true) === ch)
        || (p.type === 'LogicalExpression' && p.left === n && (p.operator === '&&' || (parent.get(p) && parent.get(p).type === 'AssignmentExpression' && channelOf(parent.get(p).left, true) === ch)))
        || (p.type === 'UnaryExpression' && (p.operator === '!' || p.operator === 'typeof'))
        || ((p.type === 'IfStatement' || p.type === 'ConditionalExpression' || p.type === 'WhileStatement') && p.test === n)
        || (p.type === 'AssignmentExpression' && p.left === n)
        || (p.type === 'BinaryExpression' && /^[!=]==?$/.test(p.operator)));
      if (!harmless) for (const k of pre) note(k).escapes++;
    }
    return out;
  }
  let verified = new Set();
  const setVerifiedStores = (es) => { verified = new Set(es); authoredMemo.clear(); };
  /* is the value of n made only of what verified stores hold, literals and numbers? (context-free: a parameter is
     what every caller here passes; an element is its array) — a cycle assumes «yes» and only its head is kept */
  const authoredMemo = new Map(); const authoredBusy = new Map(); let aLow = Infinity;
  const isAuthored = (n) => verified.size > 0 && authored(n);
  const aos = (n) => !n || authored(n) || ok(n, EMPTY);
  function authored(n) {
    if (!n) return true;
    if (authoredMemo.has(n)) return authoredMemo.get(n);
    if (authoredBusy.has(n)) { aLow = Math.min(aLow, authoredBusy.get(n)); return true; }
    const depth = authoredBusy.size; authoredBusy.set(n, depth); const outer = aLow; aLow = Infinity;
    let r; try { r = authoredNow(n); } finally { authoredBusy.delete(n); }
    if (aLow >= depth) authoredMemo.set(n, r);
    aLow = Math.min(outer, aLow >= depth ? Infinity : aLow);
    return r;
  }
  function authoredNow(n) {
    switch (n.type) {
      case 'Literal': return true;
      case 'TemplateLiteral': return n.expressions.every(aos);
      case 'BinaryExpression': return n.operator !== '+' || (aos(n.left) && aos(n.right));
      case 'UnaryExpression': case 'UpdateExpression': return true;
      case 'LogicalExpression': return (n.operator === '&&' || aos(n.left)) && aos(n.right);
      case 'ConditionalExpression': return aos(n.consequent) && aos(n.alternate);
      case 'SequenceExpression': return aos(n.expressions[n.expressions.length - 1]);
      case 'AssignmentExpression': return aos(n.right);
      case 'ParenthesizedExpression': case 'ChainExpression': return aos(n.expression);
      case 'ArrayExpression': return n.elements.every((e) => !e || aos(e.type === 'SpreadElement' ? e.argument : e));
      case 'ObjectExpression': return n.properties.every((q) => q.type === 'Property' ? (q.kind === 'init' && aos(q.value)) : aos(q.argument));
      case 'MemberExpression': return propName(n) === 'length' || authored(n.object);
      case 'Identifier': {
        const b = bindingOf(n); if (!b) return SAFE_GLOBAL_NAMES.has(n.name);
        const e = b.e;
        if (verified.has(e)) return true;
        if (e.fns.length || e.nestedMut) return false;
        if (e.param) {
          const fn = b.scope; if (!fn || !FN.has(fn.type)) return false;
          const i = fn.params.findIndex((q) => (q.type === 'Identifier' ? q : q.type === 'AssignmentPattern' ? q.left : null)?.name === n.name);
          if (i < 0) return false;
          const call = iterCall(fn);
          let from;
          if (call) from = i === 1 ? true : (i === 0 || i === 2) ? authored(call.callee.object) : false;
          else { const calls = localCallers(fn); from = !!calls && calls.every((c) => { const a = c.arguments[i]; return !a || (a.type !== 'SpreadElement' && aos(a)); }); }
          return from && e.defs.every(aos) && e.mut.every((m) => !m.__spread && aos(m));
        }
        if (e.opaque) return !e.srcUnknown && e.src.length > 0 && e.src.every((x) => aos(x.expr)) && e.mut.every((m) => !m.__spread && aos(m));
        return e.defs.length > 0 && e.defs.every(aos) && e.mut.every((m) => (m.__spread ? aos(m.__spread) : aos(m)));
      }
      case 'CallExpression': {
        const c = n.callee;
        let fns = null;
        if (FN.has(c.type)) fns = [c];
        else if (c.type === 'Identifier') { const b = bindingOf(c); if (b && !b.e.param && !b.e.opaque && !b.e.defs.length && b.e.fns.length) fns = b.e.fns; }
        if (fns) return fns.every((fn) => returnsOf(fn).every(aos));
        if (c.type === 'MemberExpression') {
          const m = propName(c), cp = pathOf(c);
          if (cp === 'Object.keys' || cp === 'Object.values' || cp === 'Object.entries') return authored(n.arguments[0]);
          if (cp === 'Object.create') return n.arguments.length === 1 && n.arguments[0].type === 'Literal' && n.arguments[0].value === null;
          if ((m === 'map' || m === 'flatMap') && n.arguments[0] && FN.has(n.arguments[0].type)) return authored(c.object) && returnsOf(n.arguments[0]).every(aos);
          if (STR_THROUGH.has(m) || ARR_THROUGH.has(m) || m === 'join') return authored(c.object) && n.arguments.every((a) => a.type !== 'SpreadElement' && aos(a));
        }
        return false;
      }
      default: return false;
    }
  }
  const publicationVerdicts = () => pubList.map(({ key, node }) => ({ key, fn: node ? fnValue(node, EMPTY) : null, val: node && ok(node, EMPTY) ? 'unconditional' : null }));
  const calledPaths = new Set();
  for (const n of all) if (n.type === 'CallExpression') { const p = pathOf(n.callee); if (p) calledPaths.add(p); }
  /* the index changes between rounds of scan(); every verdict computed under the old one is dropped */
  const setNames = (fnOrNull, pubOrNull = null) => { names = fnOrNull; published = pubOrNull; memo.clear(); authoredMemo.clear(); };
  /* the unjudged leaves of what a named function RETURNS — for markup that is built in one place and
     written into a sink somewhere else (a tooltip builder handed to a shared tooltip) */
  function functionLeaves(name) {
    const fns = all.filter((n) => (n.type === 'FunctionDeclaration' && n.id && n.id.name === name)
      || (FN.has(n.type) && parent.get(n) && parent.get(n).type === 'VariableDeclarator' && parent.get(n).id.name === name));
    return fns.flatMap((f) => returnsOf(f).flatMap((r) => leaves(r, EMPTY)))
      .map((x) => ({ line: x.loc.start.line, text: text(x).replace(/\s+/g, ' ').slice(0, 80) }));
  }
  /* the tag's plan, run on the static text of every template it tags: a template the tag would refuse at
     run time (a value in a tag name, an unquoted value, an on* handler, inside <script>) is refused here,
     before anyone opens the panel that builds it. The plan is the tag's own (js/safe-html.js), not a copy. */
  const isMarkupTag = (t, depth = 0) => {
    if (!t || depth > 4) return false;
    if (MARKUP_PATH.test(pathOf(t))) return true;
    if (t.type !== 'Identifier') return false;
    const b = bindingOf(t);
    return !!b && !b.e.opaque && !b.e.param && !b.e.fns.length && !b.e.mut.length && b.e.defs.length > 0
      && b.e.defs.every((d) => isMarkupTag(d, depth + 1));
  };
  function templateProblems() {
    const plan = globalThis.IntMapSafe && globalThis.IntMapSafe.markup && globalThis.IntMapSafe.markup.plan;
    const out = [];
    for (const n of all) {
      if (n.type !== 'TaggedTemplateExpression' || !isMarkupTag(n.tag)) continue;
      if (!plan) { out.push({ line: n.loc.start.line, msg: 'js/safe-html.js published no IntMapSafe.markup.plan to read this template with' }); continue; }
      try { plan(n.quasi.quasis.map((q) => (q.value.cooked != null ? q.value.cooked : q.value.raw))); }
      catch (e) { out.push({ line: n.loc.start.line, msg: e.message }); }
    }
    return out;
  }
  return { sinks, sinkParams, definedFunctions, publicationVerdicts, authoredStores, channelUses, setVerifiedStores, methodUses, coverageCandidates, setCovered, calledPaths, file, setNames, functionLeaves, templateProblems };
}

/* ══ the repository ══════════════════════════════════════════════════════════════════════════════ */
function walkJs(dir, acc = []) {
  for (const name of readdirSync(dir).sort()) {
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) walkJs(abs, acc);
    else if (name.endsWith('.js')) acc.push(abs);
  }
  return acc;
}

/* parsing and binding a file is most of the cost; an unchanged (file, text) is analysed once per process —
   the regression test re-runs the gate on mutated copies of the tree. Every verdict is dropped by
   setNames() before it is reused, so nothing computed under another tree's index survives. */
const ANALYSED = new Map();

/* ── the pages ────────────────────────────────────────────────────────────────────────────────────
   admin.html writes ~30 sinks from its own inline script and was outside this rule until the markup
   tag came (safe-dom-template). The universe is every TRACKED *.html — discovered from git, not
   listed — and a page's code is what scripts/safe-output.mjs reads as its code (inlineScripts): each
   block is analysed on its own, padded with the lines before it so a sink is reported at its line in
   the page. A page that cannot be listed is a failure of the gate, never an empty universe. */
export function discoverPages(root = ROOT) {
  const out = execFileSync('git', ['ls-files', '-z', '--', '*.html'], { cwd: root, encoding: 'utf8' });
  /* tracked AND present: a page deleted in the work tree (a generator withdrew it, not yet committed) is no
     longer a page anybody is served, and reading it failed the gate on a file that does not exist */
  const rels = out.split('\0').filter(Boolean).filter((r) => existsSync(join(root, r))).sort();
  if (!rels.length) throw new Error('git ls-files found no *.html in ' + root);
  return Object.fromEntries(rels.map((r) => [r, readFileSync(join(root, r), 'utf8')]));
}
const pageUnits = (rel, html) => inlineScripts(html).map(({ code, lineOffset }) => ({ rel, key: rel + '@' + (lineOffset + 1), src: '\n'.repeat(lineOffset) + code }));

/** Scan js/ (or the given { rel: source } map) and the pages (every tracked *.html when js/ is read
    from the tree; none unless given when a map is — a map is a small program or a mutated js/ tree). */
export function scan(root = ROOT, sources = null, pages = sources ? {} : discoverPages(root)) {
  const srcs = sources || Object.fromEntries(walkJs(join(root, 'js')).map((a) => [relative(root, a).replace(/\\/g, '/'), readFileSync(a, 'utf8')]));
  const units = [];
  for (const [rel, src] of Object.entries(srcs)) {
    if (rel.endsWith('.html')) units.push(...pageUnits(rel, src)); else units.push({ rel, key: rel, src });
  }
  for (const [rel, html] of Object.entries(pages || {})) units.push(...pageUnits(rel, html));
  const unparsed = []; const A = {}; const fileOf = {};
  for (const { rel, key: k, src } of units) {
    const key = k + ' ' + src;
    try { A[k] = ANALYSED.get(key) || ANALYSED.set(key, analyse(src, { file: rel })).get(key); fileOf[k] = rel; } catch (e) { unparsed.push(rel + ' — ' + e.message); }
  }
  /* the name index is a fixpoint: `esc = (x) => HOST.escapeHtml(x)` is an escaper only once escapeHtml is
     known to be one. Each round can only turn «unjudged» into «safe» (a name is safe when every offered
     definition is), so it settles after a handful of rounds; the bound is a guard, not a budget. */
  let index = new Map(), sig = '', pubIndex = null;
  const agree = (vs) => {
    if (!vs.length) return null;
    if (vs.every((v) => v === 'unconditional')) return 'unconditional';
    return vs.every((v) => v === 'unconditional' || v === 'transparent') ? 'transparent' : null;
  };
  /* an entry that re-offers the name was judged under an assumption of what the name is; the assumption holds only if
     EVERY entry agrees with it under it and at least one entry is so without it (a name made only of re-offers has no
     definition). 'unconditional' is tried first, then 'transparent'; failing both, each entry is what it is alone. */
  const names = (nm) => {
    const es = index.get(nm); if (!es || !es.length) return null;
    if (agree(es.map((e) => e.u)) === 'unconditional' && es.some((e) => e.grounded === 'unconditional')) return 'unconditional';
    if (agree(es.map((e) => e.t)) && es.some((e) => e.grounded)) return 'transparent';
    return agree(es.map((e) => e.grounded));
  };
  /* the arguments a transparent NAME depends on: the union over its entries; an entry that is unconditional adds none, and
     one that cannot say (n null) — or a verdict reached only under the re-offer assumption — makes it every argument */
  names.needs = (nm) => {
    if (names(nm) !== 'transparent') return null;
    const out = new Set();
    for (const e of index.get(nm)) {
      if (e.grounded === 'unconditional') continue;
      if (e.grounded !== 'transparent' || !e.n) return null;
      for (const i of e.n) out.add(i);
    }
    return [...out].sort((a, b) => a - b);
  };
  /* authored stores (see analyse): a store is verified when every call into its writer's channels, in every file,
     passes a pure literal, and nothing uses those channels any other way. Syntax only — decided once. */
  {
    const stores = Object.values(A).flatMap((a) => a.authoredStores().map((st) => ({ a, st })));
    const wanted = new Map(); for (const { st } of stores) for (const k of st.keys) wanted.set(k, st.index);
    const uses = new Map();
    if (wanted.size) for (const a of Object.values(A)) for (const [k, u] of a.channelUses(wanted)) {
      if (!uses.has(k)) uses.set(k, { calls: [], escapes: 0 });
      const t = uses.get(k); t.calls.push(...u.calls); t.escapes += u.escapes;
    }
    const byA = new Map();
    for (const { a, st } of stores) {
      const good = st.localOk && st.keys.every((k) => { const u = uses.get(k); return !u || (u.escapes === 0 && u.calls.every(Boolean)); });
      if (good) { if (!byA.has(a)) byA.set(a, []); byA.get(a).push(st.e); }
    }
    for (const a of Object.values(A)) a.setVerifiedStores(byA.get(a) || []);
  }
  /* the channels (see channelOf in analyse): what every file writes into each, judged in the round before */
  const POISONED = { fn: null, val: null };
  const published = (key) => {
    const mod = key.startsWith('module:');
    if (mod && pubIndex.has(key.slice(0, key.indexOf('#') + 1) + '*')) return POISONED;   /* export * from … */
    for (let i = key.indexOf('.', mod ? key.indexOf('#') : 7); i !== -1; i = key.indexOf('.', i + 1)) if (pubIndex.has(key.slice(0, i) + '.*')) return POISONED;
    const es = pubIndex.get(key); if (!es) return null;
    return { fn: agree(es.map((e) => e.fn)), val: es.every((e) => e.val === 'unconditional') ? 'unconditional' : null };
  };
  for (let round = 0; round < 12; round++) {
    const next = new Map(); const nextPub = new Map();
    for (const a of Object.values(A)) {
      a.setNames(round ? names : null, round ? published : null);
      for (const [k, vs] of a.definedFunctions()) { if (!next.has(k)) next.set(k, []); next.get(k).push(...vs); }
      for (const p of a.publicationVerdicts()) { if (!nextPub.has(p.key)) nextPub.set(p.key, []); nextPub.get(p.key).push(p); }
    }
    const s = JSON.stringify([[...next].sort(), [...nextPub].sort()]);
    index = next; pubIndex = nextPub;
    if (s === sig) break;
    sig = s;
  }
  for (const a of Object.values(A)) a.setNames(names, published);
  /* (security-audit) the functions that write a parameter into a sink, found in every file — and then the ones that
     hand a parameter to one of those, until nothing new is found (each round can only add a name; the bound is a guard) */
  let via = new Map(), vsig = '';
  const wrappers = [];
  /* an analyser is reused across scans of the same text: nothing a previous scan concluded about its wrappers stands */
  for (const a of Object.values(A)) a.setCovered(new Map());
  /* method names (see methodKey in analyse): every definition and every non-call use, over the whole repository */
  const mDefs = new Map(), mEsc = new Map();
  for (const a of Object.values(A)) { const u = a.methodUses();
    for (const [k, fs] of u.defs) { if (!mDefs.has(k)) mDefs.set(k, []); mDefs.get(k).push(...fs); }
    for (const [k, c] of u.escapes) mEsc.set(k, (mEsc.get(k) || 0) + c); }
  const pass = (v) => {
    const next = new Map(); const found = [];
    for (const [k, a] of Object.entries(A)) for (const w of a.sinkParams(v)) {
      if (w.key.startsWith('method:') && (mEsc.get(w.key.slice(7)) || 0) > 0) continue;   /* a name used other than by calling it */
      if (!next.has(w.key)) next.set(w.key, new Set());
      next.get(w.key).add(w.index); found.push({ file: fileOf[k], ...w });
    }
    return { next, found };
  };
  const sigOf = (m) => JSON.stringify([...m].map(([n, ix]) => [n, [...ix].sort()]).sort());
  /* ① discovery, taking every method name as a sink until shown otherwise (a wrapper of a wrapper is found next round) */
  let found = [];
  for (let round = 0; round < 8; round++) {
    const r = pass(via); found = r.found;
    const sig = sigOf(r.next); via = r.next;
    if (sig === vsig) break;
    vsig = sig;
  }
  /* ② a method name is a sink only for an argument EVERY definition under that name writes — drop the rest, and what
     only they made a wrapper, until nothing more falls */
  for (let round = 0; round < 16; round++) {
    let fell = false;
    for (const [key, ix] of [...via]) {
      if (!key.startsWith('method:')) continue;
      for (const i of [...ix]) if (!(mDefs.get(key.slice(7)) || []).every((fn) => found.some((w) => w.fn === fn && w.key === key && w.index === i))) { ix.delete(i); fell = true; }
      if (!ix.size) via.delete(key);
    }
    if (!fell) break;
    const r = pass(via);
    for (const [key, ix] of [...r.next]) if (key.startsWith('method:')) { const keep = via.get(key); for (const i of [...ix]) if (!keep || !keep.has(i)) ix.delete(i); if (!ix.size) r.next.delete(key); }
    via = r.next; found = r.found.filter((w) => via.has(w.key) && via.get(w.key).has(w.index));
  }
  wrappers.length = 0; wrappers.push(...found);
  /* a wrapper whose every caller is judged at its call: its own parameter is not counted again in its body. A global
     or module channel must be used by nobody except to call it (channelUses); a method name is validated above. */
  {
    const cands = Object.values(A).map((a) => ({ a, cs: a.coverageCandidates(via) }));
    const wanted = new Map();
    for (const { cs } of cands) for (const c of cs) for (const k of c.keys) if (!k.startsWith('method:')) wanted.set(k, c.index);
    const esc = new Map();
    if (wanted.size) for (const a of Object.values(A)) for (const [k, u] of a.channelUses(wanted)) esc.set(k, (esc.get(k) || 0) + u.escapes);
    for (const { a, cs } of cands) {
      const m = new Map();
      for (const c of cs) {
        if (!c.keys.every((k) => k.startsWith('method:') || !esc.get(k))) continue;
        if (!m.has(c.fn)) m.set(c.fn, { indices: new Set(), localCalls: c.localCalls });
        m.get(c.fn).indices.add(c.index);
      }
      a.setCovered(m);
    }
  }
  const files = {}; const called = new Set(); const templates = [];
  for (const [k, a] of Object.entries(A)) {
    const rel = fileOf[k];
    const ss = a.sinks(via);
    if (ss.length) (files[rel] ||= []).push(...ss);
    for (const p of a.calledPaths) called.add(p);
    for (const t of a.templateProblems()) templates.push(`${rel}:${t.line} ${t.msg}`);
  }
  return { files, unparsed, called, srcs, analyzers: A, templates, via, wrappers };
}

export const unjudged = (sinks) => (sinks || []).reduce((a, s) => a + s.leaves.length, 0);

/** Problems with the TRUSTED declarations themselves. */
export function trustedProblems({ called, srcs }, trusted = TRUSTED) {
  const out = [];
  for (const t of trusted) {
    if (!t.why || String(t.why).trim().length < MIN_WHY) out.push(`TRUSTED ${t.callee}: needs a reason — a sentence saying why what it returns cannot carry the caller's data`);
    const src = srcs[t.file];
    if (src == null) { out.push(`TRUSTED ${t.callee}: ${t.file} does not exist`); continue; }
    let found = false;
    try {
      const { all } = linked(parseSource(src));
      found = all.some((n) => (n.type === 'FunctionDeclaration' && n.id && n.id.name === t.fn)
        || (n.type === 'VariableDeclarator' && n.id.type === 'Identifier' && n.id.name === t.fn && n.init && FN.has(n.init.type))
        || (n.type === 'Property' && !n.computed && n.key.type === 'Identifier' && n.key.name === t.fn && FN.has(n.value.type)));
    } catch (_) { /* reported as unparsed */ }
    if (!found) out.push(`TRUSTED ${t.callee}: ${t.file} no longer defines a function ${t.fn} — the declaration describes code that is gone`);
    if (![...called].some((p) => endsWithPath(p, t.callee))) out.push(`TRUSTED ${t.callee}: nothing in js/ calls it — remove the declaration`);
  }
  return out;
}

export function measure(root = ROOT, sources = null, pages = sources ? {} : discoverPages(root)) {
  const r = scan(root, sources, pages);
  const counts = {};
  for (const [f, sinks] of Object.entries(r.files)) { const n = unjudged(sinks); if (n) counts[f] = n; }
  return { counts, ...r };
}
const total = (m) => Object.values(m).reduce((a, b) => a + b, 0);

/* the ledger is about the whole tree, so the pages are always read with it — a mutated js/ map is
   compared together with the pages as they are (or as given) */
export function check(root = ROOT, ledgerPath = LEDGER, sources = null, pages = discoverPages(root)) {
  const lines = [];
  if (!existsSync(ledgerPath)) return { ok: false, lines: [`no ledger at ${ledgerPath} — run: node scripts/output-taint.mjs --update`] };
  const was = JSON.parse(readFileSync(ledgerPath, 'utf8')).files || {};
  const m = measure(root, sources, pages);
  for (const u of m.unparsed) lines.push(`${u} — could not be parsed, so what flows into its HTML sinks is not measured`);
  for (const t of m.templates) lines.push(`${t} — the markup tag refuses this template (js/safe-html.js)`);
  lines.push(...trustedProblems(m));
  for (const f of [...new Set([...Object.keys(was), ...Object.keys(m.counts)])].sort()) {
    const a = was[f] || 0, b = m.counts[f] || 0;
    if (b > a) {
      const where = (m.files[f] || []).flatMap((s) => s.leaves.map((l) => `${l.line} ${l.text}`)).join('; ');
      lines.push(`${f}: ${b} unjudged value(s) reach an HTML sink, the ledger allows ${a} — pass the new one through window.IntMapSafe.html (or the file's esc delegate): ${where}`);
    } else if (b < a) lines.push(`${f}: ${b} unjudged value(s) reach an HTML sink, the ledger still says ${a} — lower it: node scripts/output-taint.mjs --update`);
  }
  return { ok: lines.length === 0, lines, counts: m.counts, total: total(m.counts), ledgerTotal: total(was) };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = process.argv[2] || '';
  if (arg === '--update') {
    const m = measure();
    const sinks = Object.values(m.files).reduce((a, s) => a + s.length, 0);
    writeFileSync(LEDGER, JSON.stringify({
      '//': 'written by scripts/output-taint.mjs --update — values reaching an HTML sink (innerHTML/outerHTML/insertAdjacentHTML/setHTML, and the argument of a function found to write it into one) that the analysis cannot show to be markup-free, per file; ratcheted both ways by check:static',
      sinks, total: total(m.counts), files: Object.fromEntries(Object.entries(m.counts).sort()),
    }, null, 1) + '\n');
    console.log(`output-taint: ledger written — ${total(m.counts)} unjudged values in ${Object.keys(m.counts).length} files (${sinks} sinks)`);
  } else if (arg === '--check') {
    const r = check();
    r.lines.forEach((l) => console.log('  · ' + l));
    console.log(r.ok ? `output-taint: ${r.total} unjudged values, as the ledger says` : 'output-taint: FAILED');
    process.exit(r.ok ? 0 : 1);
  } else {
    const m = measure();
    let s = 0, withExpr = 0, t = 0;
    for (const [f, sinks] of Object.entries(m.files)) for (const k of sinks) {
      s++; if (k.leaves.length) withExpr++;
      for (const l of k.leaves) {
        t++; console.log(`${f}:${l.line}  [${k.kind}@${k.line}]  ${l.text}`);
        if (process.argv.includes('--why')) for (const w of l.why()) if (w.text !== l.text) console.log(`      <- ${w.line}  ${w.text}`);
      }
    }
    console.log(`\nsinks ${s} · with an unjudged value ${withExpr} · unjudged values ${t}`);
    if (process.argv.includes('--wrappers')) for (const w of m.wrappers) console.log(`  sink by proxy: ${w.key} (arg ${w.index})  — ${w.file}:${w.line}`);
    for (const p of trustedProblems(m)) console.log('✗ ' + p);
  }
}
