/* ============================================================================
 *  Atlas charts (js/atlas-chart.js) and restoring the view an answer was drawn in (js/atlas-answer-view.js)
 * ----------------------------------------------------------------------------
 *  主題単位の回帰検査。元はラウンド単位のファイルに散っていたものを、守っている主題ごとに
 *  まとめ直した（守っている事実は 1 つも減らしていない）。
 *    · 各 test の題名は元のまま。先頭の「#R<N>」はその検査が生まれたラウンドの札。
 *    · 1 つの { } ブロックが元のファイル 1 本分。ブロックの中の補助関数は元のファイルのもので、
 *      ブロックの外（このファイルの先頭）には複数のブロックが共有する補助だけを置く。
 *    · ブロックの冒頭コメントはそのラウンドの経緯（実測・理由）で、書き換えていない。
 *  統合元: tests/r543-checks.test.mjs
 * ==========================================================================*/
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { LAZY_REGISTRY } from '../js/lazy-modules.js';
import { codeOnly } from '../scripts/code-only.mjs';
import { capsSource, capabilityEntry } from './helpers/atlas-kernel.mjs';   /* (atlas-capability-modules) what each capability does lives in js/atlas-cap-<namespace>.js now — the kernel is both */

/* shared by the blocks below: the repository root, and one of its files as text */
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

/* ══════════ from tests/r543-checks.test.mjs — 19 of its 19 test(s) ══════════ */
{
/* 綴りのまま残した検査の理由: 「ゲートは 1 か所」「locale 無しの toLocaleString が無い」は不在と個数というコードの性質で、js/atlas-console.js・js/atlas-msg-tools.js は DOM に閉じていて node では組み立てられない */
/* ============================================================================
 *  R543 — THE CHART AS AN OUTPUT MODALITY: one gate over a SET, and a renderer that refuses
 * ----------------------------------------------------------------------------
 *  #R511 made the map something an answer can BE rather than a side effect of one. The numbers
 *  stayed prose: every capability that ranks, compares, relates or queries produced values, and the
 *  only way any of them reached the reader as a picture was if one of three panels happened to be
 *  the thing opened. This round adds `chart.compose` and — the part that matters more — generalises
 *  #R511's single-purpose gate instead of putting a second one beside it (CONSTITUTION.md §5).
 *
 *  ⚠ THESE DRIVE THE SHIPPED MODULES, AND THEY EVALUATE THEM (#R505). The renderer is reached
 *  through its own export — the door the app's lazy loader uses (module-graph) — so a module that
 *  parses but throws on evaluation fails here rather than in production. What is asserted is what it
 *  RETURNS and what its HTML CONTAINS, never how either is spelled in the source.
 * ==========================================================================*/

if (typeof globalThis.window === 'undefined') globalThis.window = globalThis;
/* (module-graph) these two EXPORT their factories now, and js/lazy-modules.js's mount calls the export off
   the namespace its own import() resolved to — so the test takes them off the namespace the same import
   resolves to. Importing the module (not reading it) is still what proves it evaluates rather than merely
   parses (#R505). */
const { atlasChart: makeAtlasChart } = await import('../js/atlas-chart.js');
const { atlasAnswerView: makeAtlasAnswerView } = await import('../js/atlas-answer-view.js');
const { makeAtlasAgent } = await import('../js/atlas-agent.js');
const { makeAtlasCapabilities } = await import('../js/atlas-capabilities.js');
const { makeAtlasSchemas } = await import('../js/atlas-schemas.js');
const { makeAtlasCatalogText } = await import('../js/atlas-catalog-text.js');
const { makeAtlasToolSurface } = await import('../js/atlas-toolsurface.js');
const R = read;

const AGENT = makeAtlasAgent();
const CAPS = makeAtlasCapabilities({});
const SCHEMAS = makeAtlasSchemas();
const DOCS = makeAtlasCatalogText({}, {});

/* the renderer, built the way the console builds it: its own L and esc */
/* render() hands its figure on as a MARKUP OBJECT (js/safe-html.js); these tests read the markup it carries */
const asText = (C) => ({ ...C, render: (s) => { const r = C.render(s); return r && r.html != null ? { ...r, html: String(r.html) } : r; } });
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CH = asText(makeAtlasChart({ lang: 'en' }, { L: (en) => en, esc }));
const marks = (html) => (html.match(/data-mark="1"/g) || []).length;

const LINE = { kind: 'line', title: 'GDP', source: 'World Bank WDI', x: { type: 'year' },
  series: [{ label: 'Japan', points: [{ x: 2000, y: 4.9 }, { x: 2010, y: 5.7 }, { x: 2020, y: 5.0 }] }] };
const BARS = { kind: 'bar', title: 'Emitters', source: 'EDGAR 2024',
  series: [{ points: [{ label: 'China', y: 12.7 }, { label: 'USA', y: 5.0 }, { label: 'India', y: 2.9 }] }] };
const TIME = { kind: 'timeline', title: 'Korean War', source: 'IntMap war layers',
  events: [{ t: '1950-06-25', label: 'Invasion' }, { t: '1950-09-15', label: 'Inchon' }, { t: '1953-07-27', label: 'Armistice' }] };

/* ══ ① THE REFUSALS. The renderer's job is not to judge whether the numbers are right; it is to
      refuse to draw ones that arrive with no grounds (.agents/rules/no-ad-hoc-hardcoding.md §2.2). ══ */
test('R543 ①: a chart with no stated source is drawn and says so; one thinner than its kind allows is refused', () => {
  const pts = { series: [{ points: [{ label: 'a', y: 1 }, { label: 'b', y: 2 }] }] };
  for (const source of [undefined, '', '   ']) {
    const noSrc = CH.render({ kind: 'bar', source, ...pts });
    assert.equal(noSrc.ok, true, 'numbers in hand are drawn even when no source was given');
    assert.match(noSrc.html, /<figcaption class="atl-ch-c">(source not stated|出典の記載なし)/, 'and the caption says plainly that no source was stated');
  }
  const withSrc = CH.render({ kind: 'bar', source: 'World Bank', ...pts });
  assert.match(withSrc.html, /<figcaption class="atl-ch-c">World Bank/, 'a given source is still shown verbatim');
  assert.equal(CH.render({ kind: 'bar', series: [{ points: [{ label: 'a', y: 'x' }, { label: 'b', y: 'y' }] }] }).ok, false, 'broken numbers are still refused');

  /* the §2.6 minimum js/widget-render.js already enforces, applied from the same reasoning:
     a sparkline from one value is decoration shaped like evidence */
  const thin = CH.render({ kind: 'line', source: 'S', series: [{ label: 'a', points: [{ x: 1, y: 1 }, { x: 2, y: 2 }] }] });
  assert.equal(thin.ok, false);
  assert.equal(thin.reason, 'too_few_points');
  assert.match(thin.detail, /3/, 'the refusal says what was needed, so Atlas can answer in words instead');

  const oneBar = CH.render({ kind: 'bar', source: 'S', series: [{ points: [{ label: 'only', y: 1 }] }] });
  assert.equal(oneBar.reason, 'too_few_categories', 'one bar is not a comparison');

  const oneEvent = CH.render({ kind: 'timeline', source: 'S', events: [{ t: '1950-01-01', label: 'x' }] });
  assert.equal(oneEvent.reason, 'too_few_events');

  assert.equal(CH.render({ kind: 'pie', source: 'S' }).reason, 'unknown_kind');

  /* ⚠ and padding to reach the minimum is not available either: an undated event is dropped, so
     three events of which two lack dates is still a refusal, not a two-point timeline drawn thin */
  const padded = CH.render({ kind: 'timeline', source: 'S', events: [{ t: '1950-01-01', label: 'a' }, { label: 'b' }, { t: 'soon', label: 'c' }] });
  assert.equal(padded.ok, false, 'rows that carry no date cannot make up the count');
});

/* ══ ② WHAT IT DRAWS IS WHAT IT SAYS IT DREW — the fact the observer verifies ═════════════════ */
test('R543 ②: every plotted mark is stamped, and the reported count equals the marks in the HTML', () => {
  for (const spec of [LINE, BARS, TIME, { ...LINE, kind: 'scatter' }]) {
    const r = CH.render(spec);
    assert.equal(r.ok, true, spec.kind + ' renders');
    assert.ok(r.plotted > 0, spec.kind + ' reports what it plotted');
    assert.equal(marks(r.html), r.plotted, spec.kind + ': the artefact carries exactly the marks the renderer claims');
  }
  /* two series are two colours AND two names — colour is never the only carrier */
  const two = CH.render({ kind: 'line', source: 'S', series: [
    { label: 'Alpha', points: [{ x: 1, y: 1 }, { x: 2, y: 4 }, { x: 3, y: 9 }] },
    { label: 'Beta', points: [{ x: 1, y: 2 }, { x: 2, y: 2 }, { x: 3, y: 2 }] }] });
  assert.match(two.html, /Alpha/); assert.match(two.html, /Beta/);
});

/* ══ ③ DROPPED ROWS ARE COUNTED OUT LOUD ═════════════════════════════════════════════════════ */
test('R543 ③: a value that is not a number is dropped, and the caption says how many', () => {
  const r = CH.render({ kind: 'bar', source: 'S', series: [{ points: [
    { label: 'a', y: 1 }, { label: 'b', y: NaN }, { label: 'c', y: 3 }, { label: 'd', y: null }] }] });
  assert.equal(r.ok, true);
  assert.equal(r.plotted, 2, 'only the real rows are drawn');
  const cap = /<figcaption[^>]*>([\s\S]*?)<\/figcaption>/.exec(r.html);
  assert.ok(cap, 'there is a caption');
  assert.match(cap[1], /2/, 'and it states the two rows that were not drawable');
  assert.match(cap[1], /S/, '…alongside the source');
});

/* ══ ④ THE TICK GENERATOR — js/ had none before this round ════════════════════════════════════ */
test('R543 ④: nice-number ticks are finite, ordered, and span the data', () => {
  for (const [lo, hi] of [[0, 100], [0, 7], [-5, 5], [1000, 1e6], [0, 1], [3, 3], [-0.004, 0.004]]) {
    const s = CH.niceScale(lo, hi, 4);
    assert.ok(s && isFinite(s.lo) && isFinite(s.hi) && s.step > 0, `${lo}..${hi} produces a scale`);
    assert.ok(s.lo <= lo && s.hi >= hi, `${lo}..${hi}: the scale contains the data`);
    assert.ok(s.ticks.length >= 2 && s.ticks.length <= 12, `${lo}..${hi}: ${s.ticks.length} ticks is a readable number`);
    assert.ok(s.ticks.every((t) => isFinite(t)), 'no NaN tick');
    for (let i = 1; i < s.ticks.length; i++) assert.ok(s.ticks[i] > s.ticks[i - 1], 'ticks ascend');
  }
});

/* ══ ⑤ COLOUR IS A TOKEN, AND NUMBERS GO THROUGH Intl (#R492) ════════════════════════════════ */
test('R543 ⑤: the renderer writes no colour of its own and rolls no number table of its own', () => {
  const html = [LINE, BARS, TIME].map((s) => CH.render(s).html).join('');
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(html), 'no hex colour reaches the reply — css/ owns every hue');
  assert.match(html, /var\(--chart-cat-1\)/, 'series colour comes from the token');
  const src = R('js/atlas-chart.js');
  assert.ok(!/toLocaleString\(\)/.test(src), 'a locale-less toLocaleString is the #R492 defect');
  /* ⚠ the claim is "no hand-rolled magnitude table", NOT "the letter M never appears" — an SVG path
     command IS 'M'. So assert the shape such a table actually has: a division by a power of ten
     concatenated to a unit letter, which is exactly what the four existing charts do and what
     #R492 recorded as the defect. */
  const code = codeOnly(src);
  assert.ok(!/1e(3|6|9|12)\)/.test(code), 'no /1e9 magnitude division');
  assert.ok(!/\+\s*'(k|M|B|T)'/.test(code), "no unit letter concatenated onto a scaled number");
  assert.match(code, /Intl\.NumberFormat|IntMapWidgetCore/, '…and the formatting it does use is Intl in the app locale');
  /* the palette it names is the one the stylesheet defines, all ten of them */
  const css = R('js/atlas-styles.js');
  for (let i = 1; i <= 10; i++) assert.ok(css.includes('--chart-cat-' + i + ':'), '--chart-cat-' + i + ' is defined');
  assert.match(css, /\[data-theme="dark"\][^']*--chart-cat-1:/, 'and redefined for dark mode');
});

/* ══ ⑥ THE OBSERVER READS THE ARTEFACT, NOT THE CLAIM ════════════════════════════════════════ */
test('R543 ⑥: the chart observer counts the marks that shipped; an empty figure is not_rendered', () => {
  const cap = CAPS.resolve('chart.compose');
  const O = CAPS.OBSERVERS.chart;
  assert.ok(cap, 'chart.compose is in the registry');
  assert.equal(cap.observerKind, 'chart', 'and it is watched by the chart observer');
  assert.deepEqual(cap.produces, ['chart', 'explanation'], 'it declares the output the gate holds it to');
  assert.deepEqual(cap.lazyModules, ['atlasChart'], 'and the module that has to arrive first');
  assert.ok(O, 'the chart observer exists');

  const drawn = CH.render(BARS);
  {
    const good = O.verify({}, {}, null, null, { ok: true, html: drawn.html, meta: { chart: { kind: 'bar', plotted: drawn.plotted } } });
    assert.equal(good.status, 'completed');
    /* ⚠ ok around an empty figure is NOT a completed chart — the same verdict `paint` gives a draw
       that painted nothing. This is the check that stops a broken renderer reporting success. */
    const empty = O.verify({}, {}, null, null, { ok: true, html: '<figure></figure>', meta: { chart: { kind: 'bar', plotted: 3 } } });
    assert.equal(empty.status, 'partial');
    assert.equal(empty.code, 'not_rendered');
    /* and a disagreement between the claim and the artefact is caught too */
    const lying = O.verify({}, {}, null, null, { ok: true, html: drawn.html, meta: { chart: { kind: 'bar', plotted: 99 } } });
    assert.equal(lying.status, 'partial');
    const failed = O.verify({}, {}, null, null, { ok: false, html: '' });
    assert.equal(failed.status, 'failed');
  }
});

/* ══ ⑦ THE GATE IS ONE GATE OVER A SET ═══════════════════════════════════════════════════════ */
function scripted(replies) {
  let i = 0;
  const fn = async () => { const r = replies[Math.min(i, replies.length - 1)]; i++; return r; };
  fn.count = () => i;
  return fn;
}
const TOOLS = { zzz: { name: 'zzz', description: 'makes', parameters: { type: 'object', required: ['x'], properties: { x: { type: 'string', minLength: 1 } } } } };

test('R543 ⑦: a "chart" final with nothing produced is bounced as chart_not_drawn; a produced chart passes', async () => {
  const notes = [];
  const model = scripted([
    { text: 'Here is the trend.', toolCalls: [], answerMode: 'chart' },
    { text: '', toolCalls: [{ id: 'a', name: 'zzz', arguments: { x: 'go' } }], answerMode: 'chart' },
    { text: 'Here is the trend.', toolCalls: [], answerMode: 'chart' },
  ]);
  const out = await AGENT.runTurn({ model, tools: TOOLS,
    execute: async () => ({ ok: true, status: 'completed', producedModes: ['chart', 'explanation'] }),
    messages: [{ role: 'user', content: 'chart it' }] });
  (out.trace.steps || []).forEach((s) => { if (s.bounced) notes.push(s.bounced); });
  assert.deepEqual(notes, ['chart_not_drawn'], 'bounced once, under its own name');
  assert.equal(out.trace.outputGate, 1);
  assert.equal(out.answerMode, 'chart');
  assert.ok(out.produced.includes('chart'), 'the record says a chart was produced');
  assert.equal(out.mapDrawn, false, '…and that no map was');
});

test('R543 ⑧: "mixed" is satisfied by EITHER output — a widening, so nothing #R511 accepted is refused now', async () => {
  const byChart = await AGENT.runTurn({ model: scripted([{ text: 'both', toolCalls: [{ id: 'a', name: 'zzz', arguments: { x: 'g' } }], answerMode: 'mixed' }, { text: 'both', toolCalls: [], answerMode: 'mixed' }]),
    tools: TOOLS, execute: async () => ({ ok: true, status: 'completed', producedModes: ['chart'] }), messages: [{ role: 'user', content: 'x' }] });
  assert.equal(byChart.trace.outputGate, 0, 'a chart satisfies "mixed"');

  /* ⚠ #R511's own signal still satisfies it: a caller driving runTurn with its own execute sets
     `changedMap` and nothing else, and demoting that would break the contract they were given. */
  const byMap = await AGENT.runTurn({ model: scripted([{ text: 'both', toolCalls: [{ id: 'a', name: 'zzz', arguments: { x: 'g' } }], answerMode: 'mixed' }, { text: 'both', toolCalls: [], answerMode: 'mixed' }]),
    tools: TOOLS, execute: async () => ({ ok: true, changedMap: true }), messages: [{ role: 'user', content: 'x' }] });
  assert.equal(byMap.trace.outputGate, 0, 'and so does a map');
  assert.equal(byMap.mapDrawn, true);
});

test('R543 ⑨: the vocabulary widened and the gate stayed ONE gate', () => {
  assert.deepEqual(AGENT.ANSWER_MODES, ['text', 'map', 'chart', 'mixed']);
  assert.deepEqual(AGENT.FINAL_SCHEMA.properties.answer_mode.enum, AGENT.ANSWER_MODES, 'the schema reads the same list');
  assert.deepEqual(AGENT.FINAL_SCHEMA.required, ['final_text'], 'declaring a mode is still not required');
  const agent = R('js/atlas-agent.js');
  /* the whole point of the round: adding a modality did not add a second bounce beside the first */
  assert.equal((agent.match(/gateBounces\+\+/g) || []).length, 1, 'there is exactly one place a final is handed back');
  assert.equal((agent.match(/trace\.outputGate\+\+/g) || []).length, 1);
  assert.ok(!/wantsMap|wantsChart/.test(agent), 'no per-modality branch survived the generalisation');
  /* and the tool surface stops discarding the rest of the produces column */
  assert.match(R('js/atlas-toolsurface.js'), /out\.producedModes = out\.produced\.slice\(\)/);
});

/* ══ ⑩ THE CAPABILITY IS REGISTERED, SCHEMA'D, CATALOGUED, TOOLED AND DISPATCHED ═════════════ */
test('R543 ⑩: chart.compose is reachable by every route Atlas actually has', () => {
  const sch = SCHEMAS.schemaFor('chart.compose');
  assert.ok(sch && sch.properties && Object.keys(sch.properties).length, 'it declares its arguments');
  assert.ok(sch.properties.source && !(sch.required || []).includes('source'), '`source` is declared (Atlas is asked for it) but not required: no stated source must not block the figure');

  assert.ok(DOCS.idsCovered().includes('chart.compose'), 'the planner is told it exists');
  /* check:catalog matches the double-quoted spelling inside the block, so assert the real thing */
  assert.match(DOCS.text(['chart.compose']), /"type":"chart"/);

  /* (consolidation) EVALUATED: the shipped tool surface is asked which CORE tool carries the capability */
  const core = makeAtlasToolSurface({ capabilities: CAPS, schemas: SCHEMAS, runAction: async () => ({ ok: true }) }).CORE;
  assert.equal((core.find((c) => c.name === 'chart') || {}).cap, 'chart.compose', 'it is a CORE tool, not something only find_capability can reach');

  const con = (R('js/atlas-console.js') + '\n' + capsSource());
  assert.ok(capabilityEntry('chart') && capabilityEntry('chart').run,
    'the dispatch door is an entry with a run — scripts/atlas-catalog.mjs reads the entries');
  for (const sp of ['chartCompose', 'plot', 'graph']) assert.equal(CAPS.dispatchName(sp), 'chart', `every spelling the row declares reaches that door (atlas-one-declaration): ${sp}`);
  assert.match(con, /IntMapLazy\.need\('atlasChart'\)/, 'and it is lazy');
  /* the renderer must NOT be in the boot graph: check:perf fails on even one more eager module (tests/perf-baseline.json) */
  assert.ok(!/^import .*atlas-chart\.js/m.test(con), 'no static import of the renderer');
  const lazy = R('js/lazy-modules.js');
  assert.equal(LAZY_REGISTRY["atlasChart"].publishes, 'IntMapAtlasChart', 'the published global is declared');   /* (#R798) */
  assert.equal((String(LAZY_REGISTRY["atlasChart"] && LAZY_REGISTRY["atlasChart"].load).match(/import\('([^']+)'\)/) || [])[1], './atlas-chart.js', 'the loader knows the file');
  assert.match(String(LAZY_REGISTRY["atlasChart"].mount), /window\.IntMapAtlasChart=/, 'and the mounter publishes it');
  assert.ok(lazy.length > 0);
});

/* ══ ⑪ THE CATALOGUE ARRAY HAS NO HOLES ══════════════════════════════════════════════════════
   Found while adding a block: `js/atlas-catalog-text.js` carried `},,` between the gloss block and
   the compose block. `length` said 46 and forty-five existed; Architecture.md had copied the 46
   down. The check whose job was "no block is empty" iterated with forEach, which SKIPS a hole —
   so it could not see the one empty block in the file. This asserts the structure, not the count. */
test('R543 ⑪: every catalogue block exists — a stray comma makes a hole that forEach cannot see', () => {
  const blocks = DOCS.blocks();
  const missing = [];
  for (let i = 0; i < blocks.length; i++) if (!(i in blocks)) missing.push(i);
  assert.deepEqual(missing, [], 'the array literal has no elided element');
  assert.equal(Object.keys(blocks).length, blocks.length, 'length and population agree');
  blocks.forEach((b) => assert.ok(b.bytes > 0, 'and no block is empty'));
});

/* ══ ⑫ THE VIEW AN ANSWER WAS DRAWN IN ════════════════════════════════════════════════════════
   The overlay snapshot and its chip have repainted an answer's SHAPES since #R118. What no
   snapshot carried was the view — the camera, and for this app above all THE CLOCK. A reply about
   1950 whose shapes are repainted over a 2026 basemap is not that reply's map. ⚠ The assertion
   that matters most here is the negative one: layers the reader turned on afterwards stay on. */
function mkDoc(layers) {
  const els = {};
  Object.keys(layers).forEach((id) => { els[id] = { id, checked: layers[id], click() { els[id].checked = true; } }; });
  return { getElementById: (id) => els[id] || null, querySelectorAll: () => Object.keys(layers).map((id) => els[id]), _els: els };
}
const SNAP = {
  camera: { lat: 37.5, lng: 127.0, zoom: 6.2, bearing: 10, pitch: 30, base: 'satellite', projection: 'flat' },
  time: { live: false, travelDate: '1950-06-25', instant: '1950-06-25T00:00:00.000Z' },
  activeLayers: [{ id: 'dl-wars' }, { id: 'dl-borders' }],
};

test('R543 ⑫: the view is restored exactly — and a layer the reader added afterwards is LEFT ON and reported', async () => {
  const host = { mapType: 'map', proj: 'globe', terrain3D: false }, execs = [], times = [];
  const doc = mkDoc({ 'dl-wars': true, 'dl-borders': false, 'dl-quakes': true });
  let current = { center: [0, 0], zoom: 2, bearing: 0, pitch: 0 }, time = null;
  const AV = makeAtlasAnswerView(host, {
    GE: () => ({ camera: {
      getCenter: () => ({ lng: current.center[0], lat: current.center[1] }), getZoom: () => current.zoom,
      getBearing: () => current.bearing, getPitch: () => current.pitch, jumpTo: (next) => { current = next; },
    } }),
    time: { isLive: () => time == null, get: () => time, set: (d, o) => { time = d; times.push([d.toISOString(), o.source]); } },
    os: { exec: (cap, a) => {
      execs.push([cap, a.params?.id]);
      if (cap === 'view.base.sat') host.mapType = 'sat';
      if (cap === 'view.proj.flat') host.proj = 'flat';
      if (cap === 'layer.on') doc._els[a.params.id].checked = true;
    } },
    doc,
  });
  const r = await AV.apply(SNAP, { duration: 0 });

  assert.equal(r.ok, true);
  assert.deepEqual(r.skipped, [], 'nothing was skipped when everything was present');
  assert.deepEqual(host, { mapType: 'sat', proj: 'flat', terrain3D: false });
  assert.deepEqual(times, [['1950-06-25T00:00:00.000Z', 'restore']], 'the clock goes back to the instant the answer was written at');
  assert.deepEqual(current, { center: [127, 37.5], zoom: 6.2, bearing: 10, pitch: 30 });

  /* ⚠⚠ the negative assertions — this is the behaviour the header commits to */
  assert.deepEqual(execs, [['view.base.sat', undefined], ['view.proj.flat', undefined], ['layer.on', 'dl-borders']], 'only the layer that was missing is switched on');
  assert.equal(doc._els['dl-quakes'].checked, true, 'a layer the reader enabled AFTER this answer is not switched off');
  assert.deepEqual(r.extraLayers, ['dl-quakes'], '…and the caller is told, so it can say so instead of claiming an identical view');
});

test('R543 ⑬: what it could not do is reported, never claimed — and an empty snapshot is not a success', async () => {
  /* a page with none of the controls on it, no renderer, no clock and no kernel */
  const bare = { getElementById: () => null, querySelectorAll: () => [] };
  const AV = makeAtlasAnswerView({}, { GE: () => null, time: null, os: null, doc: bare });
  /* (module-graph) the module falls back to `window.IntMapTime` / `IntMapOS` when the context has none, and
     this process's import graph now evaluates js/chronos.js, which publishes the real clock on the global.
     The premise is a page with NO clock, so the window it reads is a bare one for the length of the call. */
  const pageWindow = globalThis.window;
  let r;
  globalThis.window = {};
  try { r = await AV.apply(SNAP, { duration: 0 }); } finally { globalThis.window = pageWindow; }
  assert.equal(r.ok, false, 'nothing could be applied, so it does not report success');
  assert.ok(r.skipped.some((s) => s.startsWith('time')), 'a missing clock is skipped with a reason');
  assert.ok(r.skipped.some((s) => s.startsWith('camera')), 'so is a missing renderer');
  assert.ok(r.skipped.some((s) => s.startsWith('basemap')), '…and a control that is not on the page');
  assert.deepEqual(r.applied, [], 'nothing is claimed');

  const nothing = await AV.apply(null);
  assert.equal(nothing.ok, false);

  /* the module is reachable the same way the renderer is */
  const lazy = R('js/lazy-modules.js');
  assert.equal(LAZY_REGISTRY["atlasAnswerView"].publishes, 'IntMapAnswerView');   /* (#R798) */
  assert.equal((String(LAZY_REGISTRY["atlasAnswerView"] && LAZY_REGISTRY["atlasAnswerView"].load).match(/import\('([^']+)'\)/) || [])[1], './atlas-answer-view.js');
  assert.match(String(LAZY_REGISTRY["atlasAnswerView"].mount), /window\.IntMapAnswerView=/);
  /* the capture rides on the snapshot the bubble already carried, not a second mechanism */
  assert.match((R('js/atlas-console.js') + '\n' + capsSource()), /ai\.__viewSnap=ASTATE\.snapshot\(\{only:\['camera','time','activeLayers'\]\}\)/);
  /* and the button is a SIBLING of the bubble, because _atlCompose rebuilds the bubble (#R492) */
  const mt = R('js/atlas-msg-tools.js');
  assert.match(mt, /aiEl\.__viewSnap/);
  assert.match(mt, /IntMapLazy\.need\('atlasAnswerView'\)/);
  assert.match(mt, /insertAdjacentElement\('afterend',bar\)/);
});

/* ══ ⑭ THE PICTURE IS TRUE TO THE NUMBERS ═════════════════════════════════════════════════════
   Everything above proves the renderer runs, refuses well and reports honestly. None of it proves
   the drawing is CORRECT — a chart that renders beautifully and puts the bars in the wrong
   proportion is worse than no chart, because it is a confident wrong answer. These read the
   geometry back out of the emitted SVG and check it against the arithmetic. */
test('R543 ⑭: bar length is proportional to the value, and zero is where zero is', () => {
  const r = CH.render({ kind: 'bar', source: 'S', series: [{ points: [{ label: 'A', y: 40 }, { label: 'B', y: 10 }, { label: 'C', y: -20 }] }] });
  const bars = [...r.html.matchAll(/left:([\d.]+)%;width:([\d.]+)%/g)].map((m) => ({ left: +m[1], width: +m[2] }));
  assert.equal(bars.length, 3);
  /* the domain is min(0,-20) .. max(0,40) = 60 wide, so zero sits a third of the way across */
  const zero = 20 / 60 * 100;
  assert.ok(Math.abs(bars[0].width - 40 / 60 * 100) < 0.05, '40 spans 40/60 of the track');
  assert.ok(Math.abs(bars[1].width - 10 / 60 * 100) < 0.05, '10 spans 10/60');
  assert.ok(Math.abs(bars[0].width / bars[1].width - 4) < 0.01, 'four times the value is four times the bar');
  assert.ok(Math.abs(bars[0].left - zero) < 0.05 && Math.abs(bars[1].left - zero) < 0.05, 'positives start at zero');
  assert.ok(Math.abs(bars[2].left) < 0.05, 'the negative one runs leftwards from zero, not rightwards');
  assert.ok(Math.abs(bars[2].left + bars[2].width - zero) < 0.05, '…and ends exactly at zero');
});

test('R543 ⑭b: the value axis is linear and its gridlines are where the values land', () => {
  const r = CH.render({ kind: 'line', source: 'S', series: [{ label: 'a', points: [{ x: 0, y: 0 }, { x: 1, y: 50 }, { x: 2, y: 100 }] }] });
  const d = /class="atl-ch-l"[^>]*d="([^"]+)"/.exec(r.html)[1];
  const xy = d.trim().split(/[ML]\s*/).filter(Boolean).map((p) => p.trim().split(/\s+/).map(Number));
  assert.equal(xy.length, 3);
  assert.ok(xy[0][1] > xy[1][1] && xy[1][1] > xy[2][1], 'a bigger value is higher on screen');
  assert.ok(Math.abs((xy[0][1] - xy[1][1]) - (xy[1][1] - xy[2][1])) < 0.15, 'equal value steps are equal pixel steps');
  assert.ok(xy[0][0] < xy[1][0] && xy[1][0] < xy[2][0], 'x advances left to right');
  const gridY = [...r.html.matchAll(/class="atl-ch-g"[^>]*y1="([\d.]+)"/g)].map((m) => +m[1]);
  assert.equal(gridY.length, CH.niceScale(0, 100, 4).ticks.length, 'one gridline per tick');
  assert.ok(Math.abs(Math.min(...gridY) - xy[2][1]) < 0.15, 'the top gridline is where the maximum sits');
  assert.ok(Math.abs(Math.max(...gridY) - xy[0][1]) < 0.15, 'and the bottom one where the minimum does');
});

test('R543 ⑭c: a timeline places events by TIME, not by their order in the list', () => {
  const evs = [{ t: '2000-01-01', label: 'a' }, { t: '2001-01-01', label: 'b' }, { t: '2010-01-01', label: 'c' }];
  const r = CH.render({ kind: 'timeline', source: 'S', events: evs });
  const cx = [...r.html.matchAll(/class="atl-ch-p"[^>]*cx="([\d.]+)"/g)].map((m) => +m[1]);
  assert.equal(cx.length, 3);
  const t = evs.map((e) => Date.parse(e.t));
  const want = (t[1] - t[0]) / (t[2] - t[0]);
  const got = (cx[1] - cx[0]) / (cx[2] - cx[0]);
  assert.ok(Math.abs(got - want) < 0.005, `the middle event sits at ${want.toFixed(4)} of the span, got ${got.toFixed(4)}`);
  /* ⚠ the whole point: one year then nine years must NOT look like two equal steps */
  assert.ok(got < 0.2, 'an index-based axis would have put it at 0.5; this is a time axis');
});

test('R543 ⑭d: a scatter draws no trend line it was not given', () => {
  const r = CH.render({ kind: 'scatter', source: 'S', series: [{ label: 'a', points: [{ x: 1, y: 9 }, { x: 5, y: 2 }, { x: 9, y: 7 }] }] });
  assert.ok(!/class="atl-ch-l"/.test(r.html), 'no path — the reader is not shown a relationship the data was not asked to support');
  assert.equal((r.html.match(/class="atl-ch-p"/g) || []).length, 3);
});

/* ══ ⑮ THE SPOKEN LABEL IS THE WHOLE CHART FOR A READER WHO CANNOT SEE IT ══════════════════════
   ⚠⚠ AND THIS TEST FILE COULD NOT SEE THE DEFECT UNTIL IT STOPPED TAKING THE FALLBACK. Under node
   there is no `window.IntMapWidgetCore`, so `num()` fell into its own catch and returned
   `String(v)` — every assertion above about formatting was measuring the fallback, not the path
   that ships. In the browser the real formatter applied the axis's COMPACT notation to the spoken
   sentence too, and 2000..2020 both became "2K": a stated range containing no range, for the one
   reader with nothing else to go on. #R505's rule, arriving through the accessibility door. */
test('R543 ⑮: with the real number formatter mounted, the aria range does not collapse', () => {
  const nf = {};
  const prev = globalThis.window.IntMapWidgetCore;
  globalThis.window.IntMapWidgetCore = {
    locale: () => 'en-GB',
    num: (v, o) => { const k = JSON.stringify(o || {}); if (!nf[k]) nf[k] = new Intl.NumberFormat('en-GB', o || {}); return nf[k].format(v); },
  };
  try {
    const C = asText(makeAtlasChart({ lang: 'en' }, { L: (en) => en, esc }));
    const aria = (spec) => /aria-label="([^"]*)"/.exec(C.render(spec).html)[1];

    const pts = [{ x: 2000, y: 1 }, { x: 2010, y: 2 }, { x: 2020, y: 3 }];
    const plain = aria({ kind: 'line', source: 'S', series: [{ label: 'a', points: pts }] });
    assert.ok(/2,?000/.test(plain) && /2,?020/.test(plain), `the spoken range names both ends: ${plain}`);
    assert.ok(!/2K.*2K/.test(plain), 'the two ends are not both "2K"');

    /* the AXIS keeps the compact form — it has millimetres, not a sentence. ⚠ asserted as a
       PROPERTY (the label is far shorter than the written-out number) rather than as a spelling:
       en-GB compacts a million to "1m", en-US to "1M", and pinning either would be a check that
       passes in one locale and fails in the next for no defect at all. */
    const svg = C.render({ kind: 'line', source: 'S', series: [{ label: 'a', points: [{ x: 0, y: 1000 }, { x: 1, y: 500000 }, { x: 2, y: 1000000 }] }] }).html;
    const ticks = [...svg.matchAll(/class="atl-ch-ax"[^>]*>([^<]*)</g)].map((m) => m[1]);
    const top = ticks.find((t) => /^[\d.]+\s*\D+$/.test(t) && t.length <= 4);
    assert.ok(top, `a million on the value axis is drawn compactly, not as 1,000,000 — got ${JSON.stringify(ticks)}`);
    assert.ok(!ticks.some((t) => t.includes('1,000,000')), 'the axis does not spell the whole number out');

    /* and a declared year axis reads as a year in both places, with no thousands separator */
    const yr = aria({ kind: 'line', source: 'S', x: { type: 'year' }, series: [{ label: 'a', points: pts }] });
    assert.ok(yr.includes('2000') && yr.includes('2020'), `a year axis speaks years: ${yr}`);
    assert.ok(!yr.includes('2,000'), 'a year is not a quantity, so it carries no group separator');
  } finally { globalThis.window.IntMapWidgetCore = prev; }
});

/* ══ ⑯ THE WHOLE PATH, NOT THE PIECES ═════════════════════════════════════════════════════════
   Everything above tests a part. This drives the SHIPPED tool surface over the REAL registry and
   the REAL schemas, so what is proved is that a `chart` tool call becomes the legacy action the
   dispatch speaks, and that the registry's `produces` column is what ends up satisfying the gate —
   no test-only wiring in between. ⚠ This is the assertion that would have caught the whole feature
   being reachable in theory and dead in practice (#R493's shape). */
test('R543 ⑯: `chart` is a CORE tool over chart.compose, and the surface stamps the chart from produces+status', async () => {
  const ran = [];
  const surface = makeAtlasToolSurface({ capabilities: CAPS, schemas: SCHEMAS, runAction: async (a) => {
    ran.push(a);
    if (a.type === 'chart') return { ok: true, html: '<figure data-mark="1"/>', meta: { status: 'completed', produced: ['chart', 'explanation'], chart: { kind: 'bar', plotted: 1 } } };
    return { ok: false, meta: { code: 'failed' }, error: 'no' };
  } });

  const core = surface.CORE.find((c) => c.name === 'chart');
  assert.ok(core, 'chart is in CORE — the output gate names it as the recovery, so the model must be able to see it');
  assert.equal(core.cap, 'chart.compose');

  const tools = surface.baseTools();
  assert.ok(tools.chart, 'present on every turn');
  assert.ok(!tools.chart.parameters.required.includes('source'), 'source is asked for but not required: an unsourced chart is still drawn');
  assert.deepEqual(tools.chart.parameters.properties.kind.enum, ['line', 'bar', 'scatter', 'timeline']);

  const exec = surface.makeExecute(tools, AGENT);
  const a = await exec({ name: 'chart', arguments: { kind: 'bar', source: 'EDGAR 2024', series: [{ points: [{ label: 'x', y: 1 }, { label: 'y', y: 2 }] }] } });
  assert.equal(a.ok, true);
  assert.equal(ran[0].type, 'chart', 'the tool call became the legacy action the dispatch speaks');
  assert.ok(Array.isArray(a.producedModes) && a.producedModes.includes('chart'),
    'the surface hands the loop the whole produces column, which is what makes answer_mode "chart" satisfiable');
  assert.notEqual(a.changedMap, true, 'and a chart is NOT a map — the two outputs stay distinguishable');

  /* ⚠ AND THE SCHEMA IS ENFORCED BY THE LOOP, NOT BY `makeExecute`. Measured: calling exec directly
     with `{}` (no `kind`) runs it — `reject()` is what stands between a model's call
     and the dispatch, and it is in js/atlas-agent.js. So the claim worth asserting is the one that
     is true in operation: a chart call missing a REQUIRED argument (`kind`) never reaches the renderer at all. `source`
     is deliberately not required any more — see ① — so a call without it is not rejected here. */
  ran.length = 0;
  const notes = [];
  const model = async (req) => {
    (req.messages || []).filter((m) => m.role === 'tool').forEach((m) => (m.content || []).forEach((c) => notes.push(c)));
    return notes.length ? { text: 'answered in words instead', toolCalls: [] }
      : { text: '', toolCalls: [{ id: 'a', name: 'chart', arguments: { title: 'no kind' } }] };
  };
  const out = await AGENT.runTurn({ model, tools, execute: exec, messages: [{ role: 'user', content: 'chart it' }] });
  assert.equal(out.trace.rejected, 1, 'the call was rejected');
  assert.equal(ran.length, 0, '…and never reached the dispatch');
  assert.ok(notes.some((n) => n && n.error === 'invalid_arguments'), 'Atlas is told WHY, so it can supply the missing argument and try again');
});
}

/* (output-taint) the figure is written into markup in other files (the file maker's raster, a restored reply) through a
   template, which takes a MARKUP OBJECT as it is and escapes anything else — so render() must hand one on */
test('a chart figure is a markup object that a template takes as it is, its labels still escaped', async () => {
  const { atlasChart } = await import('../js/atlas-chart.js');
  const esc = (x) => globalThis.IntMapSafe.html(x);
  const r = atlasChart({ lang: 'en' }, { L: (en) => en, esc }).render({ kind: 'bar', title: 'A <b> title', source: 'S', series: [{ points: [{ label: 'p', y: 1 }, { label: 'q', y: 2 }, { label: 'r', y: 3 }] }] });
  assert.ok(r.ok, 'drawn: ' + (r.reason || ''));
  const placed = String(globalThis.IntMapSafe.markup`${r.html}`);
  assert.equal(placed, String(r.html), 'a template places the figure unescaped');
  assert.ok(placed.startsWith('<figure ') && placed.includes('A &lt;b&gt; title'), 'and the title inside it was escaped by the renderer');
});
