/* ============================================================================
 *  IntMap · Atlas capabilities — the `ui.*` namespace   (js/atlas-cap-ui.js)
 * ----------------------------------------------------------------------------
 *  One entry per capability, and everything about it in the one place:
 *    row     its registry row (its columns are documented at «THE TABLE» in js/atlas-capabilities.js) — the id, the dispatch
 *            spelling, the aliases, the observer, the effects that are also its conflict keys …
 *    schema  its argument schema, built fresh on every call (the builders are in js/atlas-caps.js)
 *    run     what the dispatch runs for it: `run(a, dctx, K)` — the action, the execution context, and
 *            K, the Atlas kernel's internals it needs (js/atlas-console.js builds K; a `let` there is
 *            read and written as `K.name`, so the value is always the live one).
 *  The registry rows (copied into js/atlas-capabilities.js), the dispatch and the schema table are
 *  DERIVED from these entries — `node scripts/atlas-caps.mjs --write` rewrites what is generated after
 *  an entry is added or removed, and `npm run check:capabilities` fails while they disagree.
 *  (atlas-capability-single-source) An entry also holds `doc` — its fragment of each catalogue block the planner
 *  reads (js/atlas-catalog-text.js keeps only the blocks' order and headings) — and, where it has them, `phrases`,
 *  `policy`, `goal`, `chips` and `catalogueSilent`. js/atlas-caps.js says what each one is; nothing outside the
 *  entry names them.
 * ==========================================================================*/
import { list, obj, counted } from './atlas-caps.js';
import { checkView, viewSchema, SWITCH, blockShapes, BLOCKS, LIMITS, boardHtml } from './atlas-ui-spec.js';   /* (declarative-workspace) the view's kinds, schema and check */
import { plainText } from './atlas-turn-results.js';
import { controlRows, datasetRefs, viewBlockHtml } from './atlas-ui-render.js';
import { proseMark, R, warn } from './atlas-legacy-result.js';   /* (atlas-result-module) the capability reply and its two sentences, imported rather than handed in as K.R / K.note / K.warn */

/* the reasons a view was not drawn, as the reader and the model both read them: one line per problem, its path first */
function refusal(problems, K) {
  const esc = K.esc, L = K.L;
  return warn(esc(L('The view was not drawn — fix these and send it again:', 'ビューは描いていません——次を直してもう一度送ってください:')))
    + proseMark('<ul class="atl-ui-why">' + problems.map((p) => '<li><code>' + esc(p.at || L('(the view)', '（ビュー）')) + '</code> ' + esc(p.why) + '</li>').join('') + '</ul>');
}

export default [
  {
    row: ['ui.inlineControls',          'controls',       '',                                                            'ui',      'none',    '',                       'panel',               'session', 'none',   '',         ''],
    ui: { none: '2026-11-16' },
    doc: [
      { in: 'ui.inlineControls', text: 'INLINE CONTROLS: {"type":"controls","items":[{"kind":"layerToggle","layer":EXACT_LAYER_NAME}|{"kind":"opacity","layer":EXACT_LAYER_NAME}|{"kind":"button","label":str,"run":str}|{"kind":"tabs"|"steps","label"?:str,"selected"?:int,"options":[{"label":str,"calls":[{"type":CAPABILITY_SPELLING,...its arguments}]}]}]} renders WORKING switches/sliders/buttons inside your chat reply ("run" = the Atlas command the button fires). "tabs" (segments) and "steps" (a slider over named stops) are SWITCHES YOU INVENT: each option is the capability calls (2-6 options, up to 4 calls each: a camera move, a time change, a layer toggle, a dataset drawn ... the same ones you would make yourself, session-reversible only) that run the moment the reader presses it, with no further model call. Use them whenever the answer is the SAME question seen in several states the reader will want to flip between (then and now, one theme and another, before and after) instead of describing each state in words or drawing all of them at once; first leave the map in the state of option "selected" (default 0). Append it when the user would plausibly want to adjust what you just did (e.g. after enabling layers, offer their toggles + opacity sliders; after a comparison, offer "add Korea" buttons). Max 8 items.\n' },
    ],
    /* (§14) a FALLBACK: reachable, but not a user-facing feature — kept out of the search's front rank so it cannot crowd out a real capability */
    policy: { fallback: true },
    catalogueSilent: '2026-09-18',   /* ㉓'s ledger (#R802, measured that day): its `doc` does not yet name its own subject in both en and jp — delete this line when it does */
    schema: () => ({ type: 'object', properties: { items: list(obj(), 1) }, required: ['items'] }), /* `controls` */
    async run(a, dctx, K) { 
      { /* (#R72) interactive UI inside the reply ("Atlasの返答内からもボタンやスライダーを配置") — the rows are drawn by controlRows above */
          const itemCut=counted(a.items,8), items=itemCut.kept, cutMeta={ received: itemCut.received, used: itemCut.used, dropped: itemCut.dropped };
          if(!items.length) return R(false, warn(''));
          const c=controlRows(items, K);
          if (!c.html && c.problems.length) return R(false, refusal(c.problems, K), { meta: { code: 'invalid_controls', drawn: [], problems: c.problems.map((p) => ({ at: p.at, code: p.code })) } });
          const cutW=itemCut.dropped?warn(K.L('Only the first '+itemCut.used+' of '+itemCut.received+' controls were drawn; '+itemCut.dropped+' were left out.','コントロール '+itemCut.received+' 件のうち先頭 '+itemCut.used+' 件だけを描きました。残り '+itemCut.dropped+' 件は描いていません。')):'';
          /* (atlas-controls-receipts) meta.drawn is what is on the page; meta.problems what was asked and is not */
          const meta = Object.assign({ drawn: c.drawn }, itemCut.dropped ? { counted: cutMeta, userGoalSatisfied: false } : {}, c.problems.length ? { problems: c.problems.map((p) => ({ at: p.at, code: p.code })) } : {});
          return R(!!c.html, globalThis.IntMapSafe.markup`${c.html||warn('')}${cutW}`, { meta }); }
    },
  },
  /* ⚠⚠ (declarative-workspace) A VIEW — the third thing an answer may BE, after the map (map.compose) and the chart
     (chart.compose): Atlas declares a titled arrangement of figures, a table, prose, a chart, controls and places as
     JSON, and it is drawn ONLY with IntMap's own parts (js/atlas-ui-spec.js says which, checks the whole spec first and
     names every problem). Nothing is executed and no markup from the spec reaches the page. A "chart" block runs
     chart.compose and a "controls" block draws ui.inlineControls' rows — one renderer each, not a second copy.
     `risk` 'session' and `writes` '' as ui.inlineControls: it changes nothing the reader must undo, and a notebook
     replay draws it again (js/atlas-notebook-store.js replayable). */
  {
    row: ['ui.compose',                 'dashboard',      'uiCompose',                                                   'ui',      'none',    '',                       'panel,explanation',   'session', 'none',   '',         ''],
    ui: { none: '2026-11-20' },
    doc: [
      { in: 'ui.inlineControls', at: 10, text: () => '{"type":"dashboard","title"?:str,"blocks":[BLOCK,…]} = A VIEW IN YOUR REPLY (ダッシュボード・ビュー — 結果を1つの画面に組む), where BLOCK is one of: ' + blockShapes()
        + '. Every block may carry "title". Use it when the answer is SEVERAL THINGS the reader will want to look at together and come back to — headline figures with the table behind them, a chart with the switches that change the map under it, the places it is about — 「ダッシュボードにして」「一覧で見せて」「まとめて表示」「比較表とグラフを並べて」, "make a dashboard", "put it in one view". It is drawn into the reply with IntMap\'s own parts and executes nothing; a "chart" block is drawn by `chart` and a "controls" block by `controls`, under their own rules (a chart still needs its source). "source" IS REQUIRED on "metrics" and "table" blocks, as on a chart: name where the numbers came from. NEVER INVENT A VALUE TO FILL A TILE OR A CELL. NO LINKS AND NO HTML anywhere in the spec — a string carrying a URL or a tag is refused (cite sources in your answer). The whole spec is checked before anything is drawn; when it is refused, the result lists EVERY problem with its path (e.g. blocks[2].rows[4]) and the reason — fix them all and send it once. Limits: '
        + LIMITS.blocks + ' blocks, ' + LIMITS.metrics + ' tiles, ' + LIMITS.columns + ' columns, ' + LIMITS.rows + ' rows, ' + LIMITS.places + ' places, ' + LIMITS.specChars + ' characters of JSON.\n' },
    ],
    schema: () => viewSchema(),
    async run(a, dctx, K) { const L = K.L, esc = K.esc, CAPS = K.CAPS;
      const chk = checkView(a, L);
      if (!chk.ok) return R(false, refusal(chk.problems, K), { meta: { code: 'invalid_view', problems: chk.problems.map((p) => ({ at: p.at, code: p.code })) } });
      const X = { L };
      const problems = [], parts = [], drawnCtl = [];
      /* a delegated block is the capability's own arguments; the executor's `__` stamps are its bookkeeping, never the spec's */
      const own = (o) => { const c = {}; Object.keys(o || {}).forEach((k) => { if (k.slice(0, 2) !== '__') c[k] = o[k]; }); return c; };
      for (let i = 0; i < a.blocks.length; i++) {
        const b = a.blocks[i], at = 'blocks[' + i + ']', via = BLOCKS[b.kind].via;
        if (via && !(CAPS && CAPS.ofSpelling(via))) { problems.push({ at: at + '.kind', code: 'unavailable', why: L('the capability that draws this block is not in this build', 'このブロックを描く能力がこのビルドにありません') }); continue; }
        let h = viewBlockHtml(b, K);
        if (b.kind === 'board') {
          const checked = (await import('./board-spec.js')).normalise(own(b.board), null);
          if (!checked.ok) { problems.push({ at: at + '.board', code: 'board_refused', why: L('the board spec needs valid data and widgets', 'ボードには有効なデータとウィジェットが必要です') }); continue; }
          const spec = checked.spec, key = 'reply-' + crypto.randomUUID();
          const ids = new Set([spec.data.dataset, ...spec.widgets.map((w) => w.dataset)].filter(Boolean));
          const refs = datasetRefs([...ids]);
          if (refs.length < ids.size) { problems.push({ at: at + '.board', code: 'board_dataset_missing', why: L('the board names a dataset version that is unavailable', 'ボードが指定したデータセットの版を利用できません') }); continue; }
          h = boardHtml({ key, spec, refs }, X);
        }
        else if (b.kind === 'controls') { const c = controlRows(b.items, K); c.problems.forEach((p) => problems.push({ at: at + '.items' + p.at, code: p.code, why: p.why })); h = c.html; c.drawn.forEach((d) => drawnCtl.push(Object.assign({}, d, { at: at + '.items' + d.at }))); }
        else if (b.kind === 'chart') {
          const r = await K.dispatch(Object.assign(own(b.chart), { type: via }), dctx);
          if (!r || r.ok === false) { problems.push({ at: at + '.chart', code: (r && r.meta && r.meta.code) || 'not_drawn', why: plainText((r && r.html) || '') || L('the chart was not drawn', 'グラフを描けませんでした') }); continue; }
          h = r.html;
        }
        const heading = b.title ? globalThis.IntMapSafe.markup`<div class="atl-ui-bt">${b.title}</div>` : '';
        parts.push(globalThis.IntMapSafe.markup`<div class="atl-ui-b" data-kind="${b.kind}">${heading}${h}</div>`);
      }
      if (problems.length) return R(false, refusal(problems, K), { meta: { code: 'invalid_view', problems: problems.map((p) => ({ at: p.at, code: p.code })) } });
      const title = a.title ? String(a.title) : '';
      const heading = title ? globalThis.IntMapSafe.markup`<div class="atl-ui-t">${title}</div>` : '';
      const section = title ? globalThis.IntMapSafe.markup`<section class="atl-ui" aria-label="${title}">${heading}${parts}</section>`
        : globalThis.IntMapSafe.markup`<section class="atl-ui">${parts}</section>`;
      return R(true, section,
        { meta: { view: { blocks: a.blocks.length, kinds: a.blocks.map((b) => b.kind) }, drawn: drawnCtl } });
    },
  },
];
