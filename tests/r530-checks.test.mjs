/* ============================================================================
 *  R530 — the SUBDIVISIONS travel in time too
 * ----------------------------------------------------------------------------
 *  「国境線だけでなく地方区分の境界もChronosに完全対応させるように。完全対応。」
 *
 *  ⚠ WHAT THESE CHECKS EXIST TO CATCH, AND WHY NOTHING CAUGHT IT BEFORE.
 *  `ref-admin1` — the violet dashed province line, default ON — read no clock at
 *  all: it was not in `window._applyBorders`, so a reader on 1900 got the CShapes
 *  1900 countries with the 2026 provinces still drawn over them. Measured before
 *  this round, `git grep ref-admin1 tests/` returned ZERO lines: the layer had no
 *  check of any kind, which is exactly why five years of green gates never said a
 *  word about it. Every check below is written against the LAYER's behaviour, not
 *  against a spelling, so a future refactor that keeps the words and loses the
 *  rule fails here ([[intmap-r488-lessons]]).
 * ==========================================================================*/
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { codeOnly } from '../scripts/code-only.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');

const TA = read('js/time-admin1.js');
const APP = read('js/app-body.js');
const PL = read('js/place-labels.js');
const DL = read('js/data-layers.js');
const MAIN = read('src/main.js');

/* the bundle, evaluated for real — a check that reads the literal as TEXT would pass
   on a file that cannot be parsed (#R505's lesson in its smallest form). */
let DATA = null;
test('① data/hist-admin1.js evaluates and carries the shape js/time-admin1.js reads', () => {
  const src = read('data/hist-admin1.js');
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(src, ctx, { filename: 'data/hist-admin1.js' });
  DATA = ctx.window.__HISTADM1;
  assert.ok(DATA, 'window.__HISTADM1 must be defined');
  assert.equal(DATA.v, 1);
  assert.match(DATA.src, /OpenHistoricalMap/, 'the bundle names its source');
  assert.ok(Array.isArray(DATA.rings) && DATA.rings.length > 1000, 'ring pool');
  assert.ok(Array.isArray(DATA.feats) && DATA.feats.length > 2000, 'features');
  for (const f of DATA.feats) {
    /* (#R669) THE ROW GREW A COLUMN AND THIS ASSERTION PINNED ITS LENGTH. Column 10 is the
       OpenHistoricalMap relation id, which is what lets a click re-fetch the unit at upstream's own
       resolution instead of drawing the simplified ring. A check that fixes the arity fails on every
       column anyone ever adds, which teaches «edit the number» rather than «is the row well formed» —
       so it asks about the columns it actually depends on. What column 10 must be is asserted where
       it is used (tests/r669-checks.test.mjs ⑨). */
    assert.ok(f.length >= 10, 'feat = [name,lvl,sy,sm,sd,ey,em,ed,polys,names,…]');
    assert.equal(typeof f[0], 'string');
    assert.ok(f[1] === 3 || f[1] === 4, 'admin_level is 3 or 4');
    for (let i = 2; i <= 7; i++) assert.equal(typeof f[i], 'number', 'date parts are numbers');
    assert.ok(f[3] >= 1 && f[3] <= 12 && f[6] >= 1 && f[6] <= 12, 'months in range');
    assert.ok(f[4] >= 1 && f[4] <= 31 && f[7] >= 1 && f[7] <= 31, 'days in range');
    assert.ok(Array.isArray(f[8]) && f[8].length, 'at least one polygon');
    for (const poly of f[8]) for (const ri of poly) assert.ok(DATA.rings[ri], 'every ring index resolves');
    assert.equal(typeof f[9], 'object');
  }
});

test('② the record is DAY-exact, not year-rounded — the whole point of #R421 applied here', () => {
  const key = f => f[2] * 10000 + f[3] * 100 + f[4];
  const days = new Set(DATA.feats.map(key));
  const years = new Set(DATA.feats.map(f => f[2]));
  /* If every start date were January 1 of its year the two sets would be the same size,
     which is precisely the shape #R421 removed from the country side. */
  assert.ok(days.size > years.size * 1.5,
    `start dates must be finer than years — ${days.size} distinct days over ${years.size} distinct years`);
  const withMonthDay = DATA.feats.filter(f => !(f[3] === 1 && f[4] === 1)).length;
  assert.ok(withMonthDay > 200, `expected many month/day-exact starts, got ${withMonthDay}`);
});

test('③ the subdivisions actually CHANGE across the clock, and are not empty at any decade', () => {
  const alive = (y, m, d) => {
    const t = y * 10000 + m * 100 + d;
    return DATA.feats.filter(f => (f[2] * 10000 + f[3] * 100 + f[4]) <= t && (f[5] * 10000 + f[6] * 100 + f[7]) >= t).length;
  };
  const counts = [1850, 1870, 1900, 1914, 1938, 1950, 1990, 2020].map(y => alive(y, 6, 15));
  for (const c of counts) assert.ok(c > 300, `every sampled decade must draw something — got ${counts.join(',')}`);
  /* …and they must not be the SAME set every year, which is what a layer that ignores the
     clock would look like from here. */
  assert.ok(new Set(counts).size >= 5, `the count must move with the clock — ${counts.join(',')}`);
});

test('④ the era layer is created, and it is NOT a second copy of the province style', () => {
  /* Travelling must change WHERE a boundary runs, not what it looks like (#R212). The era
     line reads js/border-style.js through window.IntMapBorderStyle rather than re-typing
     the violet — and the literal fallback must BE the same violet, or the two drift the
     moment the module fails to evaluate. */
  assert.match(TA, /window\.IntMapBorderStyle/, 'the era line reads the shared border style');
  const BS = read('js/border-style.js');
  const canon = /ADMIN1_COLOR\s*=\s*'([^']+)'/.exec(BS);
  assert.ok(canon, 'js/border-style.js still declares ADMIN1_COLOR');
  assert.ok(TA.includes(canon[1]), `the fallback literal must equal ADMIN1_COLOR (${canon[1]})`);
  /* ⚠ (#R564) ASKED OF THE VALUE, NOT OF THE SPELLING. #R564 gave the era line a second, DEEPER tier
     drawn at a lower weight, so the dash became `cfg.deep ? [2,2] : [3,2]` and a check pinned to the
     literal failed on a file that still drew the first tier exactly as before. The claim was never
     about a literal: it is that the era FIRST-LEVEL line looks like the present-day one. So the paint
     block is evaluated for the first tier, and compared with what js/app-body.js gives ref-admin1. */
  /* ⚠ (#R604) AND AGAIN, FOR THE SAME REASON. This walked to «the next `paint: {` after
     `id: cfg.line`», and #R604 gave the era line TWO layers from ONE paint object (`const PAINT = {…}`
     — the bundle fallback and the OpenHistoricalMap tile layer must be indistinguishable on screen,
     so they share it literally). The walk then sailed past both line layers and evaluated the LABEL
     layer's paint, which has no dash at all. The claim is still «the era first-level line looks like
     the present-day one», so the block is found by the name the layers actually read. */
  const paint = (deep) => {
    const at = TA.indexOf('const PAINT = {');
    assert.ok(at >= 0, 'the era line layers no longer share one named paint object — this check reads it by name');
    const usedBy = (TA.match(/paint: PAINT(?![A-Za-z0-9_])/g) || []).length;
    assert.ok(usedBy >= 2, `both era line layers must draw with the SAME paint — found ${usedBy} users`);
    const pAt = TA.indexOf('{', at);
    let depth = 0, k = pAt;
    const src = TA;
    for (; k < src.length; k++) { const c = src[k]; if (c === '{') depth++; else if (c === '}') { depth--; if (!depth) break; } }
    const box = { cfg: { deep }, COL: '#cba6f7', W: ['modern-width-ladder'], DEEP_Z: 6, out: null };
    vm.createContext(box);
    vm.runInContext('out = ' + src.slice(pAt, k + 1) + ';', box);
    return JSON.parse(JSON.stringify(box.out));
  };
  const modernDash = /'line-dasharray':\s*(\[[^\]]*\])/.exec(/ref-admin1'[\s\S]{0,900}/.exec(APP)[0]);
  assert.ok(modernDash, 'js/app-body.js no longer declares ref-admin1 with a dash to compare against');
  assert.deepEqual(paint(false)['line-dasharray'], JSON.parse(modernDash[1]),
    'the era first-level line no longer keeps the dash the modern province line uses');
  assert.deepEqual(paint(false)['line-width'], ['modern-width-ladder'],
    'the era first-level line no longer uses the shared width ladder');
  assert.notDeepEqual(paint(true)['line-dasharray'], paint(false)['line-dasharray'],
    'the deeper tier is drawn identically to the first level — a county reads as a state');
  for (const id of ['imta-src', 'imta-line', 'imta-lbl']) assert.ok(TA.includes(id), `${id} is defined`);
});

/* ⚠ THE SWITCHBOARD LIVES IN js/time-admin1.js, NOT IN THE SHELL, AND THAT IS LOAD-BEARING.
   Written first inside js/app-body.js, it put the six app-shell files FIFTY lines over the 8,050
   the budget allows — and the shell had exactly ONE line of headroom (tests/r168 #8, with copies
   of the same number in r350 ⑨c and r479 ⑧). It also belongs here on the merits: the module that
   draws the era units is the right owner of the rule deciding which set is on screen. */
const SWITCHBOARD = () => {
  const m = /window\._applyAdmin1 = function \(\) \{[\s\S]*?\n    \};/.exec(TA);
  assert.ok(m, 'window._applyAdmin1 is defined in js/time-admin1.js');
  return m[0];
};

/* ⚠ (#R564) RUN, NOT READ. The switchboard used to name each layer on its own line, so a regex could
   pin the gate beside the id. It now walks the tier list, and both ids live in the tier configuration
   two hundred lines away — a spelling check would have to be loosened to something that no longer says
   anything. Evaluating it says MORE than the old one did: it asserts the visibility every layer
   actually receives in every combination of the two boxes and the clock. */
function runSwitchboard({ traveling, on = true, namesOn = true, vtState = 'live', presentNames = [], present = false }) {
  const seen = {};
  const box = {
    active: traveling, ensureModernDeep() {}, note: () => 'coverage sentence',
    /* ⚠ (#R604) THE TIER IS ASKED WHICH SUPPLY ANSWERED. The era line comes from OpenHistoricalMap's
       tiles (`imta-vt-line`); the bundle's `imta-line` is what stands in when they never arrive, and
       the switchboard reads `t.vtState()` to decide. A stub without it made `_applyAdmin1` throw into
       its own catch, so `imta-*` was never set at all and every assertion here read `undefined` —
       green-looking source, silent switchboard. `vtState` is a parameter of the scenario now. */
    /* (hist-admin-continuity) …and whether today's supply is drawing this date (`presentOn`): while it is, the tile
       ways come through the tier's own clipped source and the native layer keeps the tiles loaded */
    TIERS: [{ cfg: { line: 'imta-line', vtLine: 'imta-vt-line', lbl: 'imta-lbl', now: { nowLine: 'imta-now-line', vtoLine: 'imta-vto-line' } },
              vtState: () => vtState, presentOn: () => present },
            { cfg: { line: 'imta2-line', vtLine: 'imta2-vt-line', lbl: 'imta2-lbl' }, vtState: () => vtState }],
    /* (hist-modern-admin) the switchboard also narrows `ofm-admin1` to today's names where a past date's units are today's */
    T1: { presentNames: () => presentNames }, _a1Filter: undefined,
    GE: () => ({ hasRenderer: () => true, layers: { has: () => true, setLayout: (id, k, v) => { seen[id] = v; }, getFilter: () => ['has', 'name'], setFilter: (id, f) => { seen[id + ':filter'] = f; } } }),
    document: { getElementById: (id) => ({ checked: id === 'cb-admin1' ? on : namesOn, closest: () => null }) },
    window: {},
  };
  vm.createContext(box);
  vm.runInContext(SWITCHBOARD() + '\nwindow._applyAdmin1();', box);
  return seen;
}

/* ⚠ (hist-admin-continuity) #R530's defect was today's provinces drawn UNCLIPPED over a past date. The rule now
   (利用者 2026-12-02 and rule (C)): today's line is drawn where a tracking source covers the ground and no record says it
   changed — but through the tier's own source (`imta-now-line`), clipped by that evidence (js/admin-continuity.js),
   never as the raw `ref-admin1`. So the raw layer still steps aside the moment the clock leaves Now. */
test('⑤ ⚠ while travelling, today\'s line is the CLIPPED one — the raw modern layer steps aside', () => {
  const body = SWITCHBOARD();
  assert.ok(!/window\._applyAdmin1\s*=/.test(APP), 'and it is NOT in the app shell — see the note above');
  const past = runSwitchboard({ traveling: true }), now = runSwitchboard({ traveling: false });
  assert.equal(now['ref-admin1'], 'visible', "today's province line must be drawn at Now");
  assert.equal(past['ref-admin1'], 'none', "the unclipped modern layer must not draw over a past date — #R530's defect");
  const present = runSwitchboard({ traveling: true, present: true });
  assert.equal(present['imta-now-line'], 'visible', "today's line, clipped by the evidence, draws the past date");
  assert.equal(present['imta-vto-line'], 'visible', 'the ended tile ways come through the clipped source');
  assert.equal(present['imta-vt-line'], 'visible', 'the renderer needs a visible layer to keep loading OHM tiles');
  assert.equal(runSwitchboard({ traveling: false, present: true })['imta-now-line'], 'none', 'at Now the raw layer is back');
  assert.equal(past['imta-vt-line'], 'visible', 'the era province line must draw while travelling');
  assert.equal(now['imta-vt-line'], 'none', 'the era province line must not survive the return to Now');
  /* ⚠ (#R604) TWO SUPPLIES, ONE LINE ON SCREEN. While the tiles are painting, the bundle's coarse
     line must NOT be drawn beside them — the same boundary struck twice at two resolutions. It
     appears only once the tiles have been given a grace period and produced nothing ('absent'). */
  assert.equal(past['imta-line'], 'none', "the bundle's fallback line is painting beside the tiles");
  const noTiles = runSwitchboard({ traveling: true, vtState: 'absent' });
  assert.equal(noTiles['imta-line'], 'visible', 'a reader the tiles never reach must keep a line');
  assert.equal(runSwitchboard({ traveling: true, vtState: 'unknown' })['imta-line'], 'none',
    'the fallback must not be shown before the tiles have had a chance — that is a second map, not a fallback');
  /* one feature, one switch, in BOTH directions (#R94g without #R94l's carve-out) */
  const off = runSwitchboard({ traveling: true, on: false });
  assert.equal(off['imta-vt-line'], 'none', 'unchecking the province row must switch the era line off too');
  assert.equal(runSwitchboard({ traveling: true, on: false, vtState: 'absent' })['imta-line'], 'none',
    '…and the fallback too — one feature, one switch');
  /* and `traveling` is this module's own state — never the COUNTRY time machine's. */
  assert.match(body, /const traveling = active;/, "traveling is the admin-1 module's own `active`");
  assert.ok(!/IntMapTimeBorders/.test(body), 'it must not ask the COUNTRY time machine about provinces');
});

test('⑥ the province checkbox hands its decision to the switchboard, in every retry path', () => {
  /* `_wireRef` re-fires on the box, on 4 timers and on every `sourcedata` — each of those
     sets visibility directly, so without this hand-back any one of them re-shows today's
     provinces over a past year a fraction of a second later. */
  const wire = /function _wireRef\(cbId,layerId\)\{[\s\S]*?_wireRef\('cb-admin1','ref-admin1'\)/.exec(APP);
  assert.ok(wire, '_wireRef is still the province row wiring');
  assert.match(wire[0], /layerId==='ref-admin1'[\s\S]{0,120}_applyAdmin1/,
    'the province branch must call window._applyAdmin1 after setting visibility');
});

test('⑦ one feature, one switch — and the NAMES follow the switch the modern names follow', () => {
  const body = SWITCHBOARD();
  assert.match(body, /cb-admin1/, 'the line follows cb-admin1');
  assert.match(body, /cb-names/, 'the era names follow cb-names, as ofm-admin1 does (#R198)');
  const past = runSwitchboard({ traveling: true }), noNames = runSwitchboard({ traveling: true, namesOn: false });
  assert.equal(past['imta-lbl'], 'visible', 'era province names must draw while travelling');
  assert.equal(noNames['imta-lbl'], 'none', 'era province names must follow cb-names');
  /* ⚠ …and TODAY'S province name is driven from here too, or it returns to Now seconds after the
     boundary it belongs to — measured 0.8-2.9 s late while `applyLabelLang` owned that half alone. */
  assert.equal(runSwitchboard({ traveling: false })['ofm-admin1'], 'visible', "today's province names are on the same switchboard");
  assert.equal(past['ofm-admin1'], 'none', "today's province names must go with today's province line");
  /* (hist-modern-admin) …except where the date's units ARE today's: there today's names stand in, narrowed to those ids */
  const same = runSwitchboard({ traveling: true, presentNames: [11, 12] });
  assert.equal(same['ofm-admin1'], 'visible', "a past date whose prefectures are today's names them as Now does");
  assert.match(JSON.stringify(same['ofm-admin1:filter']), /["id"\],["literal",[11,12]]/, 'and only those names');
  assert.deepEqual(runSwitchboard({ traveling: false })['ofm-admin1:filter'], ['has', 'name'], "Now gets the layer's own filter back");
  /* ⚠ (#R564) the LINE follows cb-admin1 and the NAME follows cb-names — unchecking the names must
     not take the boundaries with it. */
  assert.equal(noNames['imta-vt-line'], 'visible', 'unchecking place names took the era boundaries with it');
  assert.equal(runSwitchboard({ traveling: true, namesOn: false, vtState: 'absent' })['imta-line'], 'visible',
    '…and the same for a reader on the fallback line');
});

test('⑧ ⚠ the two time machines are asked SEPARATELY for the two label tiers', () => {
  /* One flag would print today's prefecture name beside the era's on the same point for
     every year the country side has already returned to modern borders (2020-2025). */
  assert.match(PL, /IntMapTimeAdmin1[\s\S]{0,80}active\(\)/, 'place-labels asks the admin-1 time machine');
  const line = PL.split('\n').find(l => l.includes("id==='ofm-admin1'") && l.includes('_showThis'));
  assert.ok(line, 'the per-layer visibility decision still names ofm-admin1');
  assert.ok(/ofm-country'&&_travelingLbl/.test(line), 'ofm-country hides on the COUNTRY time machine');
  assert.ok(/ofm-admin1'&&_travelingAdm/.test(line), 'ofm-admin1 hides on the ADMIN-1 time machine');
});

test('⑨ the layer audit knows the row paints one of TWO layers', () => {
  /* `painted()` asks "is ANY of these visible". With only the modern id listed, a correctly
     travelling map reads as «checked but blank» and the audit pulses the box off→on. */
  /* (#R564) the row now paints FOUR layers (a deeper tier on each side of the clock), so the claim is
     that the audit knows about both sides — not that the list has exactly two entries. Which four is
     derived from the module itself in tests/r564-checks ⑥. */
  const listed = (/'cb-admin1':\[([^\]]*)\]/.exec(DL) || [])[1] || '';
  for (const id of ['ref-admin1', 'imta-line']) {
    assert.ok(listed.includes("'" + id + "'"), 'the audit table does not list ' + id);
  }
});

test('⑩ the module is imported, registered, and instantiated exactly once', () => {
  /* ⚠ (#R604) READ THE CODE, NOT THE FILE. This measured `indexOf('js/time-admin1.js')`, which a
     COMMENT naming the file can satisfy — and #R604 added one above the imports, so the "twin is
     imported first" claim below started reading a sentence instead of a statement. `codeOnly()` is
     what the rest of this suite uses for exactly this. */
  /* (module-graph) the factory registry and MODULE_FACTORIES are gone: the eager shell (js/app-body.js)
     imports the exported factory by name, so a missing file is a LINK error at boot rather than a
     registry miss — and src/main.js no longer lists a file with no top-level side effects */
  const APPC = codeOnly(APP);
  assert.match(APPC, /^import \{ timeAdmin1 \} from '\.\/time-admin1\.js';/m, 'the eager shell imports it, so a missing file fails at boot');
  assert.match(TA, /^export function timeAdmin1\(HOST\)/m, 'it exports the factory');
  const inst = APPC.match(/window\.IntMapTimeAdmin1\s*=\s*timeAdmin1\(/g) || [];
  assert.equal(inst.length, 1, 'instantiated exactly once');
  /* the country twin comes first, because app-body instantiates them in that order — (module-graph) with
     no registration at import time, the order that matters is the order of the two instantiations */
  const twin = APPC.search(/window\.IntMapTimeBorders\s*=\s*timeBorders\(IM_HOST\)/);
  assert.ok(twin >= 0 && twin < APPC.search(/window\.IntMapTimeAdmin1\s*=\s*timeAdmin1\(/), 'after its twin');
});

test('⑪ the clock is read as an INSTANT, and the debounce is the country side\'s number', () => {
  assert.match(TA, /^import \{ IntMapTime \} from '\.\/chronos\.js';/m, 'it imports Chronos (module-graph)');
  assert.match(TA, /\bIntMapTime\.on\(/, 'it subscribes to Chronos');
  assert.ok(!/e\.iso/.test(TA), "must not read e.iso — that is UTC and shifts the reader's day (#R421)");
  assert.match(TA, /go\(w\)[\s\S]{0,40}\},\s*45\)/, 'the 45 ms coalescing #R122 measured');
  assert.match(TA, /e\.when/, 'the whole instant, not e.year');
});

test('⑫ the first-tier bundle stays off the boot path and phones do not prefetch it', () => {
  /* the same rule and the same reasons as data/cshapes.js (#R192/#R201). (2026-09-29) The warm-up
     starts at the reader's intent (js/chronos.js `onIntent`) and the Data Saver / 2G / phone rule is
     answered by its one owner (js/mem-budget.js `maySpeculate`); the run-it proof of both is
     tests/history-prefetch-on-demand-checks.test.mjs. */
  assert.match(TA, /requestIdleCallback/, 'warmed at idle');
  assert.match(TA, /IntMapTime\.onIntent\(/, 'and only once the reader heads for the past');
  assert.match(TA, /IntMapMemBudget\.maySpeculate\(HOST\.isMobile\)/, 'skipped on Data Saver / 2G / a phone');
  /* ⚠ NAMING IT IN A COMMENT IS NOT IMPORTING IT. The claim is that no module graph pulls the
     6.5 MB literal into a chunk — so the test is for an import STATEMENT, not for the string. */
  const importsIt = src => /\bimport\s*\(?\s*['"][^'"]*hist-admin1/.test(src) || /\bfrom\s*['"][^'"]*hist-admin1/.test(src);
  assert.ok(!importsIt(MAIN), 'the data file is never imported into the bundle');
  assert.ok(!importsIt(TA), '…and its own module does not import it either');
  /* The first tier selects this record. hist-bundles-off-main-checks ⑦ runs the actual
     tier with no bundle on window and compares what it draws through the loader to
     the full record. The local variable used to reach the loader is immaterial. */
  assert.match(TA, /file: 'data\/hist-admin1\.js', global: '__HISTADM1'/, 'the first tier no longer names the bundle it reads');
  const bytes = fs.statSync(path.join(ROOT, 'data/hist-admin1.js')).size;
  /* ⚠ (#R604) THE CEILING MOVED, 9 -> 11 MB, BY THE MEASURED AMOUNT AND FOR A STATED REASON.
     The bundle was rebuilt with the all-eras flag because the clock now reaches year 1: building it
     from 1850 dropped every unit that ENDED before that floor, so no century before 1850 had a single name on
     it. Measured — 3,049 units -> 4,679 (+53%), 6,858,109 B -> 9,588,712 B (+40%).
     ⚠ AND ITS JOB IS SMALLER NOW, WHICH IS WHY THE GROWTH IS ACCEPTABLE: it no longer supplies the
     drawn boundary (OpenHistoricalMap tiles do), so what these bytes buy is the nine-language label,
     the answer to a click and the coverage count. It is still fetched at idle, still skipped on a
     phone and on Data Saver, and still never imported into a chunk — the three properties above,
     which are what «not on the boot path» actually means, are unchanged and still measured here.
     ⚠ The headroom is deliberate and small: at 11 MB a further era-widening would have to come back
     here and say why, rather than drifting. */
  /* R710: 0.004° / four digits costs 41.45 MB for the same 4,839 units.
     Source deviation on Izu fell from 1,896 m to 416 m; do not force the
     geometry back to the old 2.2 km simplification to satisfy a byte ceiling. */
  assert.ok(bytes < 42 * 1024 * 1024, `the measured precision bundle exceeded its budget — ${bytes} B`);
});

test('⑬ nine languages, in the order IntMapLang actually uses', () => {
  /* ⚠ fr and ko are positions 7 and 8; the two Chinese scripts are 5 and 6. A tuple written
     in the natural en/ja/de/ru/es/fr/ko/zh/zh order hands French to a zh-Hant reader (#R502). */
  /* (hist-coverage) asked of note()'s OWN body — the file now has other two-language LA(…) calls (the
     hatch's legend, the coverage clause) above it, and a lazy match from the first `_LT.arr(LA(` in the
     file ran from one of those to note()'s closing line and counted four «slots». The nine-string tuple
     is the one note() returns the subdivision count with (`const base =`). */
  const noteAt = TA.indexOf('function note()');
  assert.ok(noteAt >= 0, 'js/time-admin1.js still has note()');
  const call = /const base = _LT\.arr\(LA\(([\s\S]*?)\n      \)\);/.exec(TA.slice(noteAt));
  assert.ok(call, 'note() builds its tuple with LA(…) so the i18n instruments can see it');
  const args = call[1];
  /* ⚠ (#R669) THIS PINNED THE WORDING, AND THE WORDING IS NOT THE FACT. The nine regular expressions
     here were nine phrases out of the sentence note() happened to say in 2026-09; the round that
     corrected the sentence (the layer stopped dropping undated records, so «dated subdivisions» became
     false) turned all nine red at once while check:i18n stayed green — the #R488 shape, a check that
     fixes a spelling and therefore reports a rewrite as a defect. What this test exists to catch is the
     ORDER (#R502: fr and ko are positions 7 and 8, the two Chinese scripts 5 and 6), so it asks each
     slot for something only that language can satisfy — its own script, or its own function words. */
  /* ⚠ AND IT IS ASKED OF EACH SLOT, NOT OF THE WHOLE LIST. `args.search(re)` finds the FIRST place a
     pattern occurs anywhere in the nine, which only tells you the order while every pattern happens to
     be unique to its own language — «the first CJK character» is in the Japanese slot, not the
     zh-Hant one. So the argument list is split at its top-level commas and each slot is asked whether
     it is written in the script that slot is for. */
  const slots = (() => {
    const out = []; let depth = 0, q = null, cur = '';
    for (let i = 0; i < args.length; i++) {
      const ch = args[i], prev = args[i - 1];
      if (q) { cur += ch; if (ch === q && prev !== '\\') q = null; continue; }
      if (ch === "'" || ch === '"' || ch === '`') { q = ch; cur += ch; continue; }
      if (ch === '(' || ch === '[' || ch === '{') depth++;
      if (ch === ')' || ch === ']' || ch === '}') depth--;
      if (ch === ',' && depth === 0) { out.push(cur); cur = ''; continue; }
      cur += ch;
    }
    if (cur.trim()) out.push(cur);
    return out.map((x) => x.trim()).filter(Boolean);
  })();
  assert.equal(slots.length, 9, 'note() must hand LA() exactly nine strings — ' + slots.length + ' found');
  const order = [
    [/[A-Za-z]/, 'en'],
    [/[\u3040-\u309f]/, 'jp'],
    [/[äöüß]|Verwaltungseinheiten|Quelle|Untergliederungen/, 'de'],
    [/[\u0400-\u04ff]/, 'ru'],
    [/\b(?:est[aá]n?|una|fuente|zona)\b/, 'es'],
    [/[\u4e00-\u9fff]/, 'zh-Hant'],
    [/[\u4e00-\u9fff]/, 'zh-Hans'],
    [/\b(?:sont|une|zone|source|apparaissent)\b/, 'fr'],
    [/[\uac00-\ud7af]/, 'ko']
  ];
  order.forEach(([re, code], i) => {
    assert.match(slots[i], re, `slot ${i} must be the ${code} string — the registry's order, not the alphabet`);
  });
  /* the two Chinese slots are the same script, so they are told apart by not being each other */
  assert.notEqual(slots[5], slots[6], 'zh-Hant and zh-Hans must be two sentences, not one written twice');
  /* and it must RESOLVE, not hand the caller the array pickArgs() returns unchanged. */
  assert.match(TA, /const _LT\s*=\s*IntMapLang\.pick\(\(\)\s*=>\s*HOST\.lang\)/,
    'the chooser is pick(getLang) with a LIVE accessor, not a captured value');
});

test('⑭ the coverage is REPORTED rather than filled in', () => {
  assert.match(TA, /function coverage\(/, 'coverage() exists');
  assert.match(TA, /units:\s*fc\.features\.length/, 'it counts what is actually drawn, not a denominator');
  const body = SWITCHBOARD();
  assert.match(body, /traveling \? note\(\) : ''/, 'the province row carries the sentence while travelling');
  assert.match(body, /removeAttribute\('title'\)/, 'and drops it at Now, so it never states a stale date');
  /* ⚠ and nothing anywhere clips a present-day unit to an era country, or draws one under a
     past date — the two forbidden "fixes" (CONSTITUTION: 偽物・ハリボテ禁止). */
  /* (hist-admin-continuity) the present-day index IS read now — but only to know which of today's units a tracking
     source covers at the date (js/admin-continuity.js `trackedGround`), never as a line or a polygon on the map: today's
     line is still OpenFreeMap's, and ground no source covers gets no present-day unit */
  assert.equal((TA.match(/['"]data\/admin1-world\.json\.gz['"]/g) || []).length, 1, 'the present-day index is read in one place');
  assert.match(TA, /loadData\('data\/admin1-world\.json\.gz'\)/);
  assert.match(TA, /AC\.trackedGround\(L\.ledger, L\.today, t\)/,'and handed only to the tracking ledger');
  assert.ok(!/setSourceData\([^)]*\.tracked/.test(TA), 'tracked ground is never drawn as a source');
});

test('⑮ ⚠ the era province name answers a tap, because the modern one does', () => {
  /* #R201 put `ofm-admin1` into every list in js/map-ui.js after 「クリック可能ではない！ほかの地名
     ラベルと違う挙動にするな！」. Replacing it with `imta-lbl` for every past date and NOT doing the
     same would re-create that report for the years the time machine is on.
     ⚠ And it must be wired THERE, not here: a second click owner in js/time-admin1.js is the same
     defect wearing a different name. The first draft of this round had one, and it could not have
     worked — `GE().events.on` takes (event, cb), so the layer id would have been the callback. */
  const UI = read('js/map-ui.js');
  assert.match(UI, /const PLACE_LBL=\[[^\]]*'imta-lbl'/, 'the era province label is a place label');
  assert.match(UI, /onLayer\('click','imta-lbl',onLabel\(false\)\)/, 'and it gets the same handler ofm-admin1 gets');
  assert.ok(!/events\.on\('click',\s*'/.test(TA), 'js/time-admin1.js must not own a click of its own');
});

test('⑯ the source is declared where every other bundled set is declared', () => {
  const RD = read('js/reference-data.js');
  assert.match(RD, /OpenHistoricalMap/, 'js/reference-data.js names it');
  const dir = path.join(ROOT, 'js/locales');
  const pages = fs.readdirSync(dir).filter(f => /^pages\..+\.js$/.test(f));
  assert.ok(pages.length >= 9, `expected the nine page locales, found ${pages.length}`);
  for (const p of pages) {
    assert.ok(read('js/locales/' + p).includes('OpenHistoricalMap'),
      `${p} must describe the source too — one language at a time is how the other eight fall to English (#R502)`);
  }
});
