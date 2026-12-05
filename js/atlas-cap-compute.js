/* ============================================================================
 *  IntMap · Atlas capabilities — the `compute.*` namespace   (js/atlas-cap-compute.js)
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
import { IntMapSafe } from './safe-html-module.js';
import { str, num, list, one } from './atlas-caps.js';
import { R, warn } from './atlas-legacy-result.js';   /* (atlas-result-module) the capability reply and its two sentences, imported rather than handed in as K.R / K.note / K.warn */

/* A preview keeps roughly one panel of rows and a bounded number of cells.
   Registered datasets remain available through the scrollable GIS table. */
const TABLE_PREVIEW_ROWS = 20;
const TABLE_PREVIEW_COLUMNS = 12;
const TABLE_CELL_PREVIEW = 160;
const markup = IntMapSafe.markup;

function tableHtml(title, fields, rows, total, dataset, nonFinite, { L }) {
  const columns = fields.slice(0, TABLE_PREVIEW_COLUMNS);
  const cell = (row, column) => {
    const v = Object.hasOwn(row, column) ? row[column] : null;
    const text = v == null ? '' : (typeof v === 'object' ? JSON.stringify(v) : String(v));
    const shown = text.length > TABLE_CELL_PREVIEW ? text.slice(0, TABLE_CELL_PREVIEW) + ' …' : text;
    return markup`<td class="atl-c-wrap">${shown}</td>`;
  };
  const heading = markup`<b>${title}</b> · ${total} ${L('rows', '行')}`;
  const omitted = [];
  if (rows.length < total) omitted.push(L('Showing the first {n} rows', '先頭 {n} 行を表示').replace('{n}', rows.length));
  if (columns.length < fields.length) omitted.push(L('Showing {n} of {total} columns', '{total} 列中 {n} 列を表示')
    .replace('{n}', columns.length).replace('{total}', fields.length));
  const preview = omitted.length ? markup`<div>${omitted.join(' · ')}</div>` : '';
  const nullNote = nonFinite ? markup`<div>${L('{n} non-finite values became null', '{n} 個の非有限値を null にしました').replace('{n}', nonFinite)}</div>` : '';
  const heads = columns.map((column) => markup`<th scope="col">${column}</th>`);
  const tableRows = rows.map((row) => markup`<tr>${columns.map((column) => cell(row, column))}</tr>`);
  const table = columns.length
    ? markup`<div class="atl-tablewrap"><table class="atl-md-table"><caption style="text-align:left;padding:5px 10px;">${heading}</caption><thead><tr>${heads}</tr></thead><tbody>${tableRows}</tbody></table></div>`
    : markup`<div>${heading}</div>`;
  const open = dataset ? markup`<button type="button" class="atl-chip atl-compute-dataset" data-dataset="${dataset.id}" data-version="${dataset.version}">${L('Open table in GIS', 'GIS で表を開く')}</button>` : '';
  return markup`<div class="atlas-gis-result">${table}${preview}${nullNote}${open}</div>`;
}

function deliveredTables(a, result, compute, K) {
  const supplied = typeof a.title === 'string' ? a.title.trim() : '';
  const datasets = result.datasets || [];
  const values = Object.entries(result.values || {});
  const title = (name, columns) => {
    if (!supplied) return columns.slice(0, 2).join(' / ') || K.L('Calculated table', '計算結果の表');
    return supplied + (datasets.length + values.length > 1 ? ' · ' + name : '');
  };
  const blocks = [];
  for (const d of datasets) {
    if (d.withGeometry !== 0 || compute.readRecord?.(d.id, true)?.version !== d.version) continue;
    const data = compute.readDataset?.(d.id);
    if (!Array.isArray(data?.features)) continue;
    /* Compute outputs are registered vector arrays. readDataset returns the existing rows;
       slice the preview while their full dataset stays available to the GIS panel. */
    const rows = data.features.slice(0, TABLE_PREVIEW_ROWS).map((feature) => feature.properties);
    const columns = d.fields.map((f) => f.name);
    blocks.push(tableHtml(title(d.name, columns), columns, rows, d.count, d, d.nonFinite, K));
  }
  for (const [name, { value, nonFinite }] of values) {
    if (!Array.isArray(value) || !value.length || !value.every((row) => row && typeof row === 'object' && !Array.isArray(row))) continue;
    const keys = new Set();
    value.forEach((row) => Object.keys(row).forEach((key) => keys.add(key)));
    const columns = [...keys];
    blocks.push(tableHtml(title(name, columns), columns, value.slice(0, TABLE_PREVIEW_ROWS), value.length, null, nonFinite, K));
  }
  return blocks.length ? markup`${blocks}` : '';
}

export default [
  /* ⚠⚠ (compute-sandbox) THE ONE ROW THAT RUNS CODE NOBODY IN THIS REPOSITORY WROTE. Its dispatch spelling is
     'python', not 'compute': `compute` is already the name of a GIS op (js/gis-expr.js expressions, inside
     {"type":"gis"}), and two meanings of one word in one catalogue block is a wrong call waiting to
     happen. The registry is still closed — this is one row, and what it runs is Python inside the Worker js/compute-sandbox.js
     builds, never on the page's thread (the sandbox's header says what is closed and how it is checked).
     The columns, each for a reason:
       writes 'gis.dataset'  every output that is a table or GeoJSON becomes a NEW dataset in the session's
                             registry. A state-granted program gives up that key while its interpreter is active,
                             then rechecks the input versions before publishing its own outputs.
       risk 'session'        nothing outside this tab changes: the datasets live in memory until the reader
                             saves a project, and removing one undoes it. The only network is the pinned
                             Pyodide distribution, by exact file and hash.
       confirm 'none'        the repository's own rule (tests/atlas-capabilities-checks R801 ②) is that a row which only reads or only
                             changes what the reader can undo never asks: a button in front of code the reader cannot judge
                             is a blind approval, worse than none. What guards this row is the sandbox, not a press — the code
                             cannot reach the origin, a network, a storage area or the page (js/compute-sandbox.js).
       ingests ''            the result is IntMap's own observation of what the code returned; inputs are
                             datasets already in the session, exactly as `data.gis` reads them.
       observer 'none'       nothing on the map moves. A run that could not be SEEN to finish (timeout, the
                             interpreter never started, the thread died) states meta.unobserved, which the
                             observer turns into 「観測できなかった」 rather than 「失敗した」. */
  {
    row: ['compute.run',                'python',         'runPython,pythonRun,computePython',                            'data',    'none',    'gis.dataset',            'explanation',         'session', 'none', '',         'gisCore'],
    ui: { none: '2026-11-19' },
    doc: [
      { in: 'spatial-analysis', at: 60, text: '{"type":"python","code":str,"inputs"?:[ID,…],"outputs"?:[NAME,…],"reuse"?:"auto"|"pure"|"previous"|"fresh","title"?:str,"timeoutSec"?:num,"grants"?:["read"|"state"]} = Python で計算する（回帰・相関・クラスタ分け・統計の集計・自前の解析）/ RUN PYTHON ON THE DATASETS — 「この CSV で回帰して」「相関を計算して」「クラスタに分けて」「Python で集計して」, "fit a regression", "correlation matrix", "run this in Python". Use it when the analysis is NOT one of the GIS ops — a regression, a correlation matrix, a clustering, a time-series decomposition, a custom index, reshaping a table — and only then: an op that exists is checked against what the numbers mean, Python is not. Use reuse=previous to redisplay the last matching result, fresh to take a new sample or execute independently, and pure only when the program has no inputs beyond its code and explicit datasets. The default auto executes arbitrary Python. The code runs in Pyodide (CPython 3.14) inside an isolated worker: NO network, NO page, NO storage, no other datasets than the ones you name. `inputs` are dataset ids or titles; inside the code, `rows(i)` is the rows of input i as a list of dicts, `features(i)` its GeoJSON features, `INPUTS[i]` the whole record (a grid carries width, height, grid and bands[k].values); `i` may be the index, the id or the title. Import numpy, pandas, scipy, statsmodels, scikit-learn, shapely … as usual — a package of the Pyodide distribution is loaded on import; nothing can be pip-installed. RETURN BY ASSIGNING the variable `result` (or every name in `outputs`): a GeoJSON FeatureCollection, a list of Features, a list of dicts or a pandas DataFrame becomes a NEW DATASET whose id comes back (coordinates must be [longitude, latitude] degrees or the output is refused); anything else (a number, a dict of coefficients) comes back as a VALUE. NaN/inf become null and are COUNTED (nonFinite). print() output comes back too. FAILURES ARE FACTS: python-exception carries the traceback — fix the code and run a DIFFERENT version; `timeout` (default 60 s, up to 300 with timeoutSec) and `runtime-unavailable` mean the result was NOT OBSERVED, not that the code was wrong — do not resend the same call. Give the run a reader-facing title in the request language when showing a table or reporting progress. The datasets keep the code as their recipe: a saved project restores them, and when an input upstream is recomputed they are re-run. Make or fetch the inputs first with a GIS step, and hand the new id on — to a GIS step, to gisDraw to draw it, or to a chart with "source":"compute.run → <dataset id>". NOTE: A LOOP OF MANY CAPABILITY CALLS IS ONE python RUN, NOT MANY MODEL STEPS (「500 都市それぞれについて…」「全部の国について…」): pass "grants":["read"] (add "state" only when the program itself must draw or change the session) and the code calls the capabilities of IntMap ITSELF, with top-level await — `r = await cap_call("data.gis", {...})` returns {ok, observed, result:{ok,status,text,…}} (a REFUSAL is an answer, not an exception: read r["ok"] and r.get("refused"): not-granted | invalid-arguments | unknown-capability | call-limit | deadline | cancelled); `await cap_call_many([("data.gis", {...}), …], concurrency=4)` runs a list in order, at most `concurrency` at a time; `await cap_list("data")` lists the capabilities, `await cap_describe("data.gis")` gives the argument schema of one (use it before looping — a wrong argument is refused 500 times, each a recorded refusal); `await cap_rows(dataset_id)` / `await cap_dataset(dataset_id)` read a session dataset, including one a call just made (the id is in r["result"]["text"]). The same capability with the same arguments is NOT run twice (the answer comes back with alreadyDone: true) — make it different. The intermediate answers stay in the program; only `result` and a SUMMARY OF EVERY CALL (counts, refusals, which capabilities) come back to you, and the datasets of the run keep the grants and that summary as part of their recipe. Not callable from the program: python itself. Outside content (the text of a web page) read by a call taints the rest of the run: a capability that then asks the reader to confirm answers needs_confirm and the program must hand that back as its result — it can never confirm for the reader. SHAPE: `rows = await cap_rows(CITIES_ID); out = []; for batch in chunks(rows, 25): rs = await cap_call_many([("data.gis", {"op": "nearest", …}) for c in batch]); …; result = out` and then draw the new dataset with gisDraw. ' },
      { in: 'spatial-analysis', at: 61, text: 'For semantic GIS workflows, use cap_call("data.classify", args) with a state grant. Read r["result"]["details"]["classification"], check complete and covered, then pass its dataset to data.gis/filter, aggregate, or map.drawDataset in the same Python run. With data.decide, use the existing source and candidate IDs. If a classification is partial and can proceed, supply the returned continuation as resume after any indicated wait. 分類結果のデータセットを同じ Python 実行内の絞り込み・集計・地図表示へ渡せます。 ' },
    ],
    schema: () => ({
      type: 'object', required: ['code'],
      properties: {
        /* The media type is a local display annotation. Native provider schemas keep their existing dialect. */
        code: Object.defineProperty(str(), 'contentMediaType', { value: 'text/x-python' }),
        inputs: list(str()), outputs: list(str()), reuse: one('auto', 'pure', 'previous', 'fresh'), title: str(), timeoutSec: num(1, 300), grants: list(one('read', 'state')),
      },
    }),
    async run(a, dctx, K) { const L = K.L, esc = K.esc;
      await window.IntMapLazy.need('gisCore');
      const C = window.IntMapCompute;
      if (!C) return R(false, warn(esc(L('The Python sandbox could not be loaded.', 'Python の実行環境を読み込めませんでした。'))));
      /* (cap-bridge) a run that was GRANTED something gets a port to the capability table; one that was not gets none and
         `cap_call` says so. The grant is the reader-visible fact: it is on the card, in the history and on every output. */
      const asked = Array.isArray(a.grants) ? a.grants.filter((g) => g === 'read' || g === 'state') : [];
      /* (worker-reach) A DELEGATED WORKER (js/atlas-console.js runReadCapability, source 'atlas-worker') runs this for its RESULT. The run itself
         touches only the session's datasets, but 'state' would let the program draw and change the session, and a program's calls are only as
         private as the lane they came from — so a worker's program keeps 'read' and may call only what the worker itself may (K.classifyCapability:
         that rule, not a copy). The dropped grant is said in the result. */
      const worker = !!dctx && dctx.source === 'atlas-worker';
      const grants = worker ? asked.filter((g) => g === 'read') : asked;
      const workerForbid = (cap) => (worker && typeof K.classifyCapability === 'function' && K.classifyCapability(cap && cap.id) !== 'read') ? "a worker's program calls only what the worker may run (it changes nothing the reader sees)" : null;
      let h = null;
      /* (atlas-completion-verdict) a dataset the program asks for through the bridge mid-run is a read of THIS call — the closure is
         per call, so the record cannot be another call's. Whether it was handed over is what readDataset answered. */
      const bridgeReads = [];
      if (grants.length) {
        if (typeof K.programBridge !== 'function') return R(false, warn(esc(L('The capability bridge is not available here.', '能力ブリッジはここでは使えません。'))));
        const readDataset = async (id) => { const p = await C.readDataset(id); bridgeReads.push({ id: id, handed: p != null }); return p; };
        h = K.programBridge({ turn: dctx || {}, grants: grants, readDataset: readDataset,
          forbid: (cap) => (cap && cap.id === 'compute.run') ? 'a program does not start another program (one interpreter per run)' : workerForbid(cap) });
      }
      let r;
      try {
        r = await C.run(a, { bridge: h, signal: dctx?.signal,
          runWithoutWriteLock: grants.includes('state') ? dctx?.runWithoutWriteLock : undefined });
      }
      finally { if (h) { try { h.bridge.cancel('the run ended'); } catch (_) { } try { h.close(); } catch (_) { } } }
      const pre = (label, text, cut) => text ? markup`<details class="atlas-gis-detail"><summary>${label}${cut ? ' (' + L('first ' + cut + ' characters omitted', '先頭 ' + cut + ' 文字を省略') + ')' : ''}</summary><pre>${text}</pre></details>` : '';
      /* THE HISTORY OF THE RUN'S CALLS, as text the reader and Atlas both read (the program's own answers stayed in the program) */
      const bsum = r.bridge && r.bridge.summary ? r.bridge.summary : null;
      const bridgeLine = bsum
        ? markup`<div class="atlas-gis-detail"><b>${L('Capability calls', '能力の呼び出し')}</b> · ${L('granted ', '許可 ')}${(r.bridge.grants || []).join('+')} · ${bsum.executed} ${L('executed', '実行')}${bsum.repeats ? ' · ' + bsum.repeats + ' ' + L('repeats answered, not re-run', '重複は再実行せず回答') : ''}${Object.keys(bsum.refused || {}).length ? ' · ' + L('refused', '拒否') + ' ' + JSON.stringify(bsum.refused) : ''}${bsum.unobserved ? ' · ' + bsum.unobserved + ' ' + L('not observed', '観測できず') : ''}${Object.keys(bsum.byCapability || {}).length ? ' — ' + Object.keys(bsum.byCapability).map((k) => k + '×' + bsum.byCapability[k]).join(', ') : ''}${r.bridge.logOmitted ? ' · ' + L(r.bridge.logOmitted + ' calls not logged', r.bridge.logOmitted + ' 件は履歴に書かれていません') : ''}</div>` : '';
      const streams = [bridgeLine, pre('stdout', r.stdout, r.stdoutCut), pre('stderr', r.stderr, r.stderrCut)];
      const meta = { compute: { ok: r.ok, why: r.why || null, observed: r.observed, detail: r.detail || null, datasets: r.datasets || [], values: r.values || {},
        packages: r.packages || [], runtime: r.runtime, python: r.python || null, timings: r.timings || null, elapsedMs: r.elapsedMs, codeSha256: r.codeSha256 || null,
        bridge: r.bridge || null, reused: r.reused === true } };
      if (worker && asked.length !== grants.length) meta.compute.grantsDropped = asked.filter((g) => grants.indexOf(g) < 0);
      /* (atlas-completion-verdict) what the run read: its inputs (js/compute-sandbox.js run) and what the bridge handed over, in the registry's
         one shape. Absent when the sandbox stated nothing — «not observed», which js/atlas-held-data.js keeps apart from «read nothing». */
      if (Array.isArray(r.datasetsRead)) {
        const viaBridge = typeof C.readRecord === 'function' ? bridgeReads.map((b) => C.readRecord(b.id, b.handed && !!r.ok, b.handed ? (r.ok ? null : r.why) : 'not-handed-over')).filter(Boolean) : [];
        meta.datasetsRead = r.datasetsRead.concat(viaBridge);
      }
      if (!r.ok) {
        const detail = r.detail == null ? '' : (typeof r.detail === 'string' ? r.detail : JSON.stringify(r.detail));
        const head = r.why === 'previous-result-unavailable'
          ? L('No matching result is available from a previous run', '前回の計算結果に一致するものがありません')
          : r.observed === false
          ? L('The result could not be observed', '結果を観測できませんでした')
          : L('The Python run did not produce a result', 'Python の実行は結果を返しませんでした');
        const detailHtml = detail ? markup`<div class="atlas-gis-detail"><pre>${detail.slice(-4000)}</pre></div>` : '';
        const html = markup`<div class="atlas-gis-refused"><b>${head}</b> — <code>${r.why}</code>${detailHtml}${streams}</div>`;
        /* (one-pass-or-a-reason §5) a run nobody could see finish is 「観測できなかった」 — the observer reads this */
        if (r.observed === false) meta.unobserved = r.why;
        meta.code = r.why;
        return R(false, html, { meta: meta });
      }
      /* TWO READERS, TWO STRUCTURES (atlas-reader-record). The card is what the READER is shown: what was made, how big, what it
         holds. The record is what the NEXT CALL needs and the reader does not — the dataset ids, the interpreter, the packages, what to do
         with the ids — as plain text in `meta.record`, which js/atlas-toolsurface.js hands to the model before the card's text. */
      const ds = r.datasets || [];
      if (!r.reused && ds.length) meta.datasetsCreated = ds.map(({ id, version }) => ({ id, version }));
      const pk = r.packages && r.packages.length ? r.packages.join(', ') : '';
      const rec = [L('Python run on ' + r.runtime + (pk ? ' with ' + pk : '') + '.', r.runtime + (pk ? '（' + pk + '）' : '') + ' で Python を実行しました。')]
        .concat(ds.map((d) => L('Dataset "' + d.name + '" has id ' + d.id + '.', 'データセット「' + d.name + '」の id は ' + d.id + ' です。')));
      if (ds.length) rec.push(L('Use these ids as the inputs of the next step.', 'これらの id を次の処理の入力に使えます。'));
      meta.record = rec.join(' ');
      const nonFiniteNote = (n) => n ? ' · ' + L(n + ' non-finite values became null', n + ' 個の非有限値を null にしました') : '';
      const parts = ds.map((d) => markup`<div><b>${d.title}</b> · ${d.count} ${L('rows', '行')}${nonFiniteNote(d.nonFinite)} — ${d.fields.map((f) => f.name + ':' + f.type).join(', ')}</div>`);
      Object.keys(r.values || {}).forEach((n) => {
        const v = r.values[n];
        let text = ''; try { text = JSON.stringify(v.value); } catch (_) { text = String(v.value); }
        /* THE VALUE IS NOT THE READER'S TO READ AS JSON. The model holds it whole as `meta.compute.values` (js/atlas-toolsurface.js `details`), so the card says what
           was made — its name, its shape, its size — and keeps the JSON one click away, closed. It used to print it open: «result = {…}» under every
           answer that ran code, which the reader saw as a log dump beneath the answer Atlas had just written. */
        const shape = Array.isArray(v.value) ? L(v.value.length + ' items', v.value.length + ' 件')
          : (v.value && typeof v.value === 'object') ? L(Object.keys(v.value).length + ' fields', Object.keys(v.value).length + ' 項目') : typeof v.value;
        parts.push(markup`<details class="atlas-gis-detail"><summary><b>${n}</b> · ${shape}${nonFiniteNote(v.nonFinite)}</summary><code>${text.length > 1500 ? text.slice(0, 1500) + ' …' : text}</code></details>`);
      });
      if (!parts.length) parts.push(markup`<div>${L('The code ran and bound no `result`.', 'コードは実行されましたが、`result` は作られませんでした。')}</div>`);
      const status = r.reused ? L('Same code on the same data — answered from the earlier run (nothing was recomputed)', '同じコードと同じデータのため、前回の結果を返しました（再計算していません）') : L('Calculation finished', '計算が完了しました');
      const html = markup`<div class="atlas-gis-result"><b>${status}</b>${parts}${streams}</div>`;
      /* (exec-platform) the run's program and the history of its capability calls are filed in the OPEN work, if there is one (js/atlas-job-products.js) */
      /* (worker-reach) not for a worker's run: the open work is the reader's, and what a worker made reaches it through the parent that delegated */
      let filed = [];
      if (!worker) try { const WS = await import('./atlas-work-store.js'); if (WS.WORK_STATE.current) { const W = await import('./atlas-cap-work.js'); const P = await import('./atlas-job-products.js'); const fr = await P.fileRunToWork(r, a, W.workStore(), WS.WORK_STATE.current); filed = fr.ok ? fr.saved : []; } } catch (_) { filed = []; }
      if (filed.length) meta.compute.filed = filed;
      /* A run stays in the work trace by default. When Atlas adopts a table, the finished answer
         uses the dataset's columns and row count without publishing the program's own log. */
      meta.working = true;
      const deliveryHtml = deliveredTables(a, r, C, K);
      if (deliveryHtml) meta.deliveryHtml = deliveryHtml;
      return R(true, html, { meta: meta });
    },
  },
];
