/* ============================================================================
 *  IntMap · Atlas capabilities — the `work.*` namespace   (js/atlas-cap-work.js)
 * ----------------------------------------------------------------------------
 *  ONE ROW, because a job is one thing with several verbs (js/atlas-cap-data.js `gisProject` is the same shape).
 *  The data and the rules are js/atlas-work-store.js; this file is the DOOR, and every action CALLS an existing part:
 *    dataset out  → js/gis-export.js write()+save()   (the one dataset writer; a dataset is snapshotted with it)
 *    dataset back → the GIS registry's add()          (window.IntMapData — what compute.run's outputs also use)
 *    chart        → js/atlas-chart.js render()        (the same renderer chart.compose draws with; the spec is kept too, so it re-renders)
 *    attachments  → ATTACH_LOG.find()                 (the conversation's own files; a PDF stays an attachment — it is read by the model)
 *    Python       → compute.run                       (its code and result are filed as a `code` product; this file never runs code)
 *    persistence  → the notebook's store technique    (makeNotebookStore with the work normalizer — see the store's header)
 *  The investigation notebook stays hidden (NOTEBOOK_SHOWN is not touched and not read): a work is not a notebook turn.
 * ==========================================================================*/
import { str, num, list, one, obj } from './atlas-caps.js';
import { ATTACH_LOG } from './atlas-attach-log.js';
import { PRODUCT_KINDS, productKinds, WORKSPACES, chooseWorkspace, newWorkId, normalizeWork, withProduct, currentProducts, findProduct,
  compareProducts, fileOf, workToMarkdown, workToFile, workFromFile, deviceWorkStore, WORK_STATE } from './atlas-work-store.js';
import { R, note, warn } from './atlas-legacy-result.js';   /* (atlas-result-module) the capability reply and its two sentences, imported rather than handed in as K.R / K.note / K.warn */


export function workStore() { return WORK_STATE.store || (WORK_STATE.store = deviceWorkStore(typeof indexedDB !== 'undefined' ? indexedDB : null)); }

/* Called directly by the file picker, including when the device is offline. */
async function importWorkFile(file) {
  let raw;
  try { raw = await file.text(); } catch (cause) { throw new Error('file-unreadable', { cause }); }
  let bundle;
  try { bundle = JSON.parse(raw); } catch (cause) { throw new Error('invalid-json', { cause }); }
  const { works, issues } = workFromFile(bundle);
  const saved = [];
  for (const work of works) {
    try { await workStore().put(work); saved.push({ id: work.id, title: work.title }); }
    catch (e) { issues.push({ id: work.followOf, code: e?.name === 'QuotaExceededError' ? 'storage-full' : 'storage-failed' }); }
  }
  return { works: saved, rejected: issues.map((issue) => issue.id), issues };
}

function importIssue(code, L) {
  switch (code) {
    case 'invalid-json': return L('The file contains invalid JSON.', 'JSONの形式が正しくありません。');
    case 'not-a-work-file': return L('This file is not an Atlas research work bundle.', 'Atlasの研究成果ファイルとして読み込めない形式です。');
    case 'digest-mismatch': return L('The contents do not match the checksum saved at export.', 'ファイルの内容が書き出し時のチェックサムと一致しません。');
    case 'invalid-work-or-product': return L('The work or one of its products contains invalid data.', '作業または成果物に無効なデータがあります。');
    case 'storage-full': return L('There is not enough storage on this device.', 'この端末の保存容量が不足しています。');
    case 'storage-failed': return L('The work could not be saved on this device.', 'この端末に作業を保存できませんでした。');
    default: return L('The file could not be read.', 'ファイルを読み込めませんでした。');
  }
}

export async function showImportedWork(file, L, notify) {
  try {
    const { works, issues } = await importWorkFile(file);
    const details = works.map((w) => w.title + ' (' + w.id + ')');
    for (const { id, code } of issues) details.push(id + ' · ' + importIssue(code, L));
    notify(L('Research work import', '研究成果の取り込み') + ' · ' + details.join(' · '));
  } catch (e) {
    notify(L('Could not import research work', '研究成果を取り込めませんでした') + ' · ' + importIssue(e?.message, L));
  }
}

function referenceLabel(content, L) {
  return content.ref ? content.count + ' ' + L('features · server copy · sign-in required · normally kept for 30 days after the job ends',
    '地物 · 本体はサーバー保管 · 要ログイン · 通常はジョブ終了後30日間保持') : '';
}

async function readDatasetProduct(p) {
  const c = p.content;
  if (!c.ref) return { ok: true, content: c };
  const { pageJobsClient } = await import('./atlas-jobs-client.js');
  const client = pageJobsClient();
  if (!client) return { ok: false, code: 'no_session' };
  try {
    const got = await client.output(c.ref.job, c.ref.task);
    if (!got.ok) return got;
    if (!c.ref.version || got.output?.version !== c.ref.version) return { ok: false, code: 'version_changed' };
    if (!Array.isArray(got.features) || got.features.length !== c.count) return { ok: false, code: 'output_incomplete' };
    const { ref, ...content } = c;
    return { ok: true, content: { ...content, features: got.features } };
  } catch (_) { return { ok: false, code: 'task_unavailable' }; }
}

function datasetFeatures(c) {
  return c.format === 'geojson' ? c.features : c.rows.map((r) => ({ type: 'Feature', geometry: null,
    properties: Object.fromEntries(c.columns.map((n, i) => [n, r[i]])) }));
}

async function target(a) {
  const S = workStore();
  const id = String(a.id || a.work || '').trim() || WORK_STATE.current;
  if (id) { const w = await S.get(id); if (w) return { w }; if (a.id || a.work) return { w: null, why: 'not-found', q: id }; }
  const q = String(a.query || '').trim();
  const hits = await S.list(q);
  if (q) return hits.length ? { w: hits[0], also: hits.slice(1, 6) } : { w: null, why: 'not-found', q };
  const open = hits.find((w) => w.status === 'open');
  return open ? { w: open } : { w: null, why: 'no-work' };
}

const when = (ms) => { try { return new Date(ms).toISOString().replace('T', ' ').slice(0, 16) + ' UTC'; } catch (_) { return ''; } };
function describe(w, esc, L) {
  const ps = currentProducts(w);
  return '<div><b>' + esc(w.title) + '</b> · <code>' + esc(w.id) + '</code> · ' + esc(w.status) + ' · ' + esc(when(w.updatedAt)) + '</div>'
    + (w.workspace && w.workspace.id ? '<div>' + esc(L('Workspace', 'ワークスペース')) + ': ' + esc(w.workspace.id) + '</div>' : '')
    + (ps.length ? '<ul style="margin:3px 0 3px 18px;padding:0;">' + ps.map((p) => '<li><b>' + esc(p.name) + '</b> · ' + esc(p.kind) + (p.version > 1 ? ' v' + p.version : '') + ' · <code>' + esc(p.id) + '</code>' + (p.content.ref ? ' · ' + esc(referenceLabel(p.content, L)) : '') + (p.note ? ' — ' + esc(p.note.slice(0, 100)) : '') + '</li>').join('') + '</ul>'
      : '<div>' + esc(L('No products yet.', 'まだ成果物はありません。')) + '</div>');
}

/* what the page can measure about the workspaces (the store cannot probe a window) */
function availability() {
  const w = typeof window !== 'undefined' ? window : {}, out = {};
  WORKSPACES.forEach((x) => { if (x.probe) out[x.id] = !!w[x.probe] || (w.IntMapLazy ? true : false); });   /* a lazy chunk not loaded yet is still obtainable */
  return out;
}

async function workspaceFor(needs, signal) {
  const available = availability();
  const local = chooseWorkspace(needs, available);
  if (local.choice || typeof window === 'undefined') return local;
  const { pageJobsClient } = await import('./atlas-jobs-client.js');
  const client = pageJobsClient();
  if (!client) return local;
  const deadline = AbortSignal.timeout(5000);
  const catalogue = await client.catalogue({ signal: signal ? AbortSignal.any([signal, deadline]) : deadline });
  const placement = catalogue.capabilities?.find(cap => cap.id === 'compute.run')?.placement;
  available['server-files'] = catalogue.ok ? { provides: placement?.workspace,
    status: catalogue.compute?.status === 'unreachable' ? 'unreachable' : 'not-configured' }
    : { status: catalogue.code === 'auth' ? 'sign-in-required' : catalogue.code === 'disabled' ? 'disabled' : 'unreachable' };
  return chooseWorkspace(needs, available);
}

/* the content of a product from what the call carried — `from` names an existing part to read it out of */
async function gather(a, K) {
  const kind = String(a.kind || '');
  const from = obj_(a.from);
  if (kind === 'dataset') {
    const ref = String(from.dataset || a.dataset || '').trim();
    if (!ref) return { problem: 'needs-source', detail: 'from.dataset' };
    await window.IntMapLazy.need('gisCore');
    const D = window.IntMapData, ds = D && typeof D.get === 'function' ? D.get(ref) : null;
    if (!ds) return { problem: 'no-such-dataset', detail: ref };
    const feats = typeof ds.features === 'function' ? ds.features() : (ds.features || []);
    const geo = ds.withGeometry > 0 || ds.kind === 'raster';
    if (ds.kind === 'raster') return { problem: 'raster-not-kept-inline', detail: 'export it as a file with gisExport (GeoTIFF)' };
    const licence = ds.provenance && (ds.provenance.licence || ds.provenance.license);
    const fields = (ds.fields || []).map((f) => ({ name: f.name, type: f.type }));
    const metadata = { crs: ds.crs, sourceCrs: ds.sourceCrs, geometryType: ds.geometryType, provenance: ds.provenance };
    if (geo) return { content: { format: 'geojson', features: feats, fields, licence, metadata }, from: { dataset: ds.id, title: ds.title } };
    const cols = fields.map((f) => f.name);
    return { content: { format: 'table', columns: cols, keyColumns: a.keyColumns, rows: feats.map((f) => cols.map((c) => (f.properties || {})[c])), fields, licence, metadata }, from: { dataset: ds.id, title: ds.title } };
  }
  if (kind === 'chart' && obj_(a.spec).kind) {
    await window.IntMapLazy.need('atlasChart');
    const C = window.IntMapAtlasChart, r = C && C.render ? C.render(a.spec) : null;
    if (!r || !r.ok) return { problem: 'chart-refused', detail: r ? r.reason + (r.detail ? ' ' + r.detail : '') : 'renderer-unavailable' };
    const m = /<svg[\s\S]*<\/svg>/.exec(r.html || '');
    return { content: { spec: a.spec, svg: m ? m[0] : undefined }, from: { chart: a.spec.kind } };
  }
  if (from.attachment && (kind === 'image' ? a.dataUrl == null && a.svg == null : kind === 'document' && a.text == null)) {
    const rec = await ATTACH_LOG.openNamed(K._curTurn, from.attachment);
    if (!rec) return { problem: 'no-such-attachment', detail: ATTACH_LOG.names(K._curTurn).join(', ') };
    if (kind === 'image' && rec.kind === 'image') return { content: { dataUrl: rec.dataUrl }, from: { attachment: rec.name } };
    if (kind === 'document' && rec.kind === 'text') return { content: { text: rec.text, format: 'text' }, from: { attachment: rec.name } };
    return { problem: 'attachment-kind-mismatch', detail: rec.kind + ' → ' + kind + ' (a PDF is read by the model, then filed as a document or table it wrote)' };
  }
  const c = {};
  ['text', 'language', 'columns', 'keyColumns', 'rows', 'format', 'svg', 'spec', 'dataUrl', 'mime', 'projectId', 'recipe', 'result', 'features', 'fields'].forEach((k) => { if (a[k] != null) c[k] = a[k]; });
  if (kind === 'table' && !c.columns && Array.isArray(a.rows) && a.rows[0] && !Array.isArray(a.rows[0])) { c.columns = Object.keys(a.rows[0]); }
  return { content: c, from: a.from ? from : null };
}
const obj_ = (x) => (x && typeof x === 'object' && !Array.isArray(x)) ? x : {};

export default [
  /* column 7 'persist' — a job is written to this device's IndexedDB and `export` hands a file to the reader; column 8 'none':
     nothing here reaches outside the device or runs code, and a button in front of a save is a blind approval (as for gisProject). */
  {
    row: ['work.job',                   'work',           'workProduct,workProducts,saveWork,myWork,deliverable,deliverables,continueWork',  'research','none',    '',                       'explanation',         'persist', 'none',   '',         ''],
    ui: { none: '2026-11-20' },
    doc: [
      { in: 'work.job', text: '{"type":"work","action":"start"|"add"|"list"|"open"|"get"|"restore"|"compare"|"export"|"workspace"|"finish"|"remove","id"?:str,"product"?:str,"goal"?:str,"title"?:str,"kind"?:"dataset"|"table"|"code"|"image"|"document"|"chart"|"analysis"|"answer","name"?:str,"from"?:{"dataset"?:ID,"attachment"?:str},"text"?:str,"columns"?:[str],"rows"?:[[…]],"language"?:str,"spec"?:obj,"svg"?:str,"summary"?:str,"needs"?:{"language"?:"none"|"python"|"gis","binaryFiles"?:bool,"network"?:bool,"geometry"?:bool,"persistFiles"?:bool,"packages"?:[str]},"as"?:"md"|"json"|"file"} = 作業成果物 / 調査の継続 / KEEP WHAT A JOB LEAVES, TOGETHER, AND PICK IT UP AGAIN. A JOB is more than one reply — "compare these PDFs in a table", "make a briefing with charts from open data", "write code, compute, explain", "carry on tomorrow" — and it leaves DIFFERENT things that belong together. `start` opens a job with its goal (give `id` to carry on an earlier one; the newest open job is the default for every other action); `add` files a PRODUCT into it: kind "table" ({columns,rows} — e.g. the comparison you built from the attached PDFs, with from.attachment naming a source), "dataset" (from.dataset = a dataset id of this session, snapshotted with the file writer; restorable), "code" ({language,text,result?} — the Python you ran with compute.run and what it answered), "chart" ({spec} as for the chart step — it is drawn and kept), "image" (from.attachment or dataUrl/svg), "document"/"answer" ({text}), "analysis" ({projectId} of a saved gisProject). Use the same operationId to retry one addition. The same name+kind filed again is the NEXT VERSION — the earlier stays and `compare` shows what changed BY CODE (rows by keyColumns (one or more identity columns), with ambiguous rows reported separately, text by lines). `list`/`open` find jobs (by words or id), `get` returns one product\'s content, `restore` accepts the work id and product id, puts a dataset product back into the session with its stored geometry, and returns a dataset id that gisDraw accepts, `export` hands the reader a file (as "md" a write-up of the whole job, "json" the bundle another device can import, "file" one product as its own file — a dataset product is written by the dataset writer with the format you name). `finish` records the summary and marks it done. A product is refused BY NAME when it cannot be kept whole (too-large: export it as a file instead) — nothing is truncated. WHERE CODE RUNS is a choice from what the job NEEDS: `workspace` with `needs` returns the workspaces that satisfy it and the reason each other one does not — "reading" (you read the attachments yourself; no code), "gis", "pyodide" (compute.run), and "server-files" (NOT IN THIS BUILD: code that must parse PDF/Excel bytes or write files that outlive the tab cannot be run — say so and do the reading yourself, never pretend). ' },
    ],
    /* the reader's own words for it (scored as spellings — js/atlas-capabilities.js scoreParts): the Japanese phrases, then the English ones */
    phrases: () => ['作業成果物', '成果物', '調査の継続', '仕事の続き'].concat(['work product', 'deliverable', 'carry on the job']),
    schema: () => ({ type: 'object', required: ['action'], properties: {
      action: one('start', 'add', 'list', 'open', 'get', 'restore', 'compare', 'export', 'workspace', 'finish', 'remove'),
      id: str(), operationId: str(), work: str(), query: str(), goal: str(), title: str(), summary: str(), status: one('open', 'done', 'blocked'),
      kind: one.apply(null, productKinds()), name: str(), product: str(), versions: list(num(1), 2, 2), note: str(),
      from: obj(), text: str(), language: str(), format: str(), columns: list(str()), keyColumns: list(str()), rows: list({}), svg: str(), spec: obj(), dataUrl: str(), mime: str(), projectId: str(), result: obj(),
      needs: obj(), as: one('md', 'json', 'file'), dataset: str(), limit: num(1, 200) } }),
    async run(a, dctx, K) { const L = K.L, esc = K.esc;
      const S = workStore(), act = String(a.action || '');
      const refuse = (code, text, extra) => {
        let message;
        if (code === 'invalid-key-columns') message = L('Choose one or more column names from this table for the row key. Use each name once.', '行を識別するキーには、この表の列名を1つ以上指定してください。同じ列名は1回だけ指定できます。');
        else if (code === 'key-column-missing') message = L('The row key must use columns present in both versions. Check which columns were saved in each version.', '行を比較するには、キーに使う列が両方の版に必要です。それぞれの版に保存された列を確認してください。');
        else message = text + ' (' + code + ')';
        return R(false, warn(esc(message)), { meta: { work: Object.assign({ action: act, code }, extra || {}) } });
      };
      const say = (html, meta, record) => R(true, html, { meta: { work: Object.assign({ action: act }, meta || {}), ...(record ? { record } : null) } });
      const needWork = async () => { const t = await target(a); if (t.w) return t;
        return { refusal: refuse(t.why === 'not-found' ? 'not_found' : 'needs_input', t.why === 'not-found' ? L('No job matches', '一致する作業はありません') + ' «' + String(t.q) + '»' : L('There is no job yet — start one with action "start" and its goal.', '作業がまだありません。action "start" と goal で始めてください。')) }; };

      if (act === 'workspace') {
        const r = await workspaceFor(obj_(a.needs), dctx?.signal);
        const lines = r.considered.map((c) => '<li><b>' + esc(c.id) + '</b> — ' + (c.ok ? esc(L('satisfies the needs', '要件を満たす')) : esc(L('does not', '満たさない')) + ': <code>' + esc(c.unmet.join(', ')) + '</code>') + '<div style="color:var(--text-muted);font-size:11.5px;">' + esc(c.detail) + '</div></li>').join('');
        let kept = '';
        if (r.choice && (a.id || WORK_STATE.current)) { const t = await target(a); if (t.w) { await S.update(t.w.id, { workspace: { id: r.choice, needs: r.needs, reason: 'chosen from the job\'s declared needs' } }); kept = ' ' + L('(recorded on the job)', '（作業に記録しました）'); } }
        return r.choice ? say('<div><b>' + esc(L('Workspace', 'ワークスペース')) + ': ' + esc(r.choice) + '</b>' + esc(kept) + '</div><ul style="margin:3px 0 3px 18px;padding:0;">' + lines + '</ul>', { workspace: r.choice, considered: r.considered.map((c) => ({ id: c.id, ok: c.ok, unmet: c.unmet })) })
          : R(false, warn(esc(L('No workspace in this build satisfies these needs — do not pretend: say what cannot be done.', 'このビルドにはこの要件を満たす作業場がありません。できないことをそのまま述べてください。'))) + '<ul style="margin:3px 0 3px 18px;padding:0;">' + lines + '</ul>',
            { meta: { work: { action: act, code: 'no_workspace', considered: r.considered.map((c) => ({ id: c.id, ok: c.ok, unmet: c.unmet })) } } });
      }

      if (act === 'start') {
        if (a.id) { const t = await target({ id: a.id }); if (!t.w) return refuse('not_found', L('No job matches', '一致する作業はありません') + ' «' + a.id + '»');
          WORK_STATE.current = t.w.id; return say(note(esc(L('Carrying on:', '続きから:'))) + describe(t.w, esc, L), { id: t.w.id, resumed: true, products: currentProducts(t.w).length }); }
        const goal = String(a.goal || a.title || '').trim();
        if (!goal) return refuse('needs_input', L('Say what the job is (goal).', '作業の目的（goal）を指定してください。'));
        const now = Date.now(), ws = a.needs ? await workspaceFor(obj_(a.needs), dctx?.signal) : null;
        const w = normalizeWork({ id: newWorkId(now), at: now, updatedAt: now, goal, title: a.title, status: 'open',
          workspace: ws && ws.choice ? { id: ws.choice, needs: ws.needs, reason: 'chosen from the job\'s declared needs' } : null, turns: [], products: [] });
        try { await S.put(w); } catch (e) { return refuse('not_saved', L('The job could not be saved on this device', 'この端末に作業を保存できませんでした') + ': ' + String((e && e.message) || e)); }
        WORK_STATE.current = w.id;
        return say('<div><b>' + esc(L('Started', '作業を開始')) + '</b> · <code>' + esc(w.id) + '</code> — ' + esc(w.title) + '</div>' + (w.workspace ? note(esc(L('Workspace', 'ワークスペース') + ': ' + w.workspace.id)) : ''), { id: w.id, workspace: w.workspace && w.workspace.id });
      }

      if (act === 'list') {
        const all = await S.list(String(a.query || '').trim()), n = Math.max(1, Math.min(200, +a.limit || 20));
        if (!all.length) return say(note(esc(a.query ? L('No job matches', '一致する作業はありません') + ' «' + a.query + '»' : L('No jobs kept on this device.', 'この端末に保存された作業はありません。'))), { count: 0 });
        return say('<div style="font-weight:600;">' + esc(L('Jobs', '作業')) + ' · ' + all.length + '</div><ul style="margin:3px 0 3px 18px;padding:0;">' + all.slice(0, n).map((w) => '<li><b>' + esc(w.title) + '</b> · <code>' + esc(w.id) + '</code> · ' + esc(w.status) + ' · ' + currentProducts(w).length + ' ' + esc(L('products', '件')) + ' · ' + esc(when(w.updatedAt)) + '</li>').join('') + '</ul>', { count: all.length, ids: all.slice(0, n).map((w) => w.id) });
      }

      const t = await needWork(); if (t.refusal) return t.refusal;
      const w = t.w;

      if (act === 'open') { WORK_STATE.current = w.id;
        return say(describe(w, esc, L) + (w.summary ? '<div style="font-size:12px;margin-top:4px;white-space:pre-wrap;">' + esc(w.summary.slice(0, 1500)) + '</div>' : '') + '<div>' + esc(L('Goal', '目的')) + ': ' + esc(w.goal) + '</div>'
          + note(esc(L('Read a product with action "get"; put a dataset back with "restore".', '成果物は "get"、データセットは "restore" で取り出せます。'))), { id: w.id, products: currentProducts(w).map((p) => ({ id: p.id, name: p.name, kind: p.kind, version: p.version })) }); }

      if (act === 'add') {
        if (!PRODUCT_KINDS[a.kind]) return refuse('needs_input', L('Name the kind of product', '成果物の種類（kind）を指定してください') + ': ' + productKinds().join(', '));
        const g = await gather(a, K); if (g.problem) return refuse(g.problem, L('The product could not be filed', '成果物を保存できませんでした') + ': ' + g.problem + (g.detail ? ' — ' + g.detail : ''));
        let r;
        try {
          await S.mutate(w.id, (current) => {
            r = withProduct(current, { kind: a.kind, operationId: a.operationId, name: a.name || (g.from && (g.from.title || g.from.attachment)) || a.title, content: g.content, note: a.note, from: g.from }, Date.now());
            return r.work;
          });
        } catch (e) { return refuse('not_saved', L('Not saved on this device', 'この端末に保存できませんでした') + ': ' + String((e && e.message) || e)); }
        if (r.problem) return refuse(r.problem, L('The product could not be filed', '成果物を保存できませんでした') + ': ' + r.problem + (r.maxBytes ? ' (' + Math.round(r.maxBytes / 1024) + ' KB)' : ''));
        WORK_STATE.current = w.id;
        const p = r.product;
        return say('<div><b>' + esc(L('Filed', '保存しました')) + '</b>: ' + esc(p.name) + ' · ' + esc(p.kind) + ' v' + p.version + ' · <code>' + esc(p.id) + '</code> → ' + esc(w.title) + ' <code>' + esc(w.id) + '</code></div>'
          + (p.supersedes ? note(esc(L('This is the next version; the earlier one is kept (compare).', '次の版として保存しました。前の版も残っています（compare）。'))) : ''), { id: w.id, product: p.id, name: p.name, kind: p.kind, version: p.version });
      }

      if (act === 'get' || act === 'restore' || act === 'compare' || (act === 'export' && a.as === 'file')) {
        const ref = a.product || a.name;
        if (act === 'compare') {
          const name = String(ref || '').replace(/@\d+$/, ''), vs = (w.products || []).filter((p) => p.name === name).sort((x, y) => x.version - y.version);
          const pick = Array.isArray(a.versions) && a.versions.length === 2 ? a.versions : (vs.length >= 2 ? [vs[vs.length - 2].version, vs[vs.length - 1].version] : null);
          if (!pick) return refuse('needs_two_versions', L('Compare needs a product filed at least twice (name it).', '比較には 2 回以上保存した成果物（name）が要ります。') + (vs.length ? '' : ' ' + (ref ? '' : '')));
          const r = compareProducts(vs.find((p) => p.version === pick[0]), vs.find((p) => p.version === pick[1]));
          if (!r.ok) return refuse(r.why, L('Cannot compare', '比較できません') + ': ' + r.why + (r.detail ? ' ' + r.detail : ''));
          let h;
          if (r.by === 'rows') h = '<div><b>' + esc(name) + '</b> v' + r.from + ' → v' + r.to + ' · ' + esc(L('rows matched by', '行の突き合わせキー')) + ' <code>' + esc(r.key) + '</code></div>'
            + '<div>' + esc(L('newly added', '追加')) + ' ' + r.added.length + ' · ' + esc(L('removed', '削除')) + ' ' + r.removed.length + ' · ' + esc(L('changed', '変更')) + ' ' + r.changed.length + ' · ' + esc(L('unchanged', '変化なし')) + ' ' + r.unchanged + '</div>'
            + (r.added.length ? '<div>+ ' + esc(r.added.slice(0, 40).join(', ')) + '</div>' : '') + (r.removed.length ? '<div>− ' + esc(r.removed.slice(0, 40).join(', ')) + '</div>' : '')
            + (r.changed.length ? '<ul style="margin:3px 0 3px 18px;padding:0;">' + r.changed.slice(0, 40).map((c) => '<li>' + esc(c.id) + ': ' + esc(c.diffs.map((d) => d.column + ' ' + d.then + ' → ' + d.now).join('; ')) + '</li>').join('') + '</ul>' : '')
            + (r.keyUnique === false ? warn(esc(L('Rows without a unique key (earlier / later)', 'キーで識別できない行（旧版 / 新版）')) + ': ' + r.ambiguousThen + ' / ' + r.ambiguousNow) : '');
          else if (r.by === 'lines') h = '<div><b>' + esc(name) + '</b> v' + r.from + ' → v' + r.to + ' · ' + (r.identical ? esc(L('identical', '同一')) : '+' + r.added + ' / −' + r.removed + ' ' + esc(L('lines', '行'))) + ' (' + r.linesThen + ' → ' + r.linesNow + ')</div>';
          else h = '<div><b>' + esc(name) + '</b> v' + r.from + ' → v' + r.to + ' · ' + (r.identical ? esc(L('identical', '同一')) : esc(L('differs', '異なる'))) + '</div>' + note(esc(r.note));
          return say(h, { id: w.id, compared: name, by: r.by,
            ...(r.by === 'rows' ? { keyColumns: r.keyColumns, keyUnique: r.keyUnique, comparedRows: r.comparedRows, ambiguousThen: r.ambiguousThen, ambiguousNow: r.ambiguousNow } : {}), added: r.added && r.added.length != null ? r.added.length : r.added, removed: r.removed && r.removed.length != null ? r.removed.length : r.removed, changed: r.changed ? r.changed.length : null, identical: r.identical });
        }
        const p = findProduct(w, ref);
        if (!p) return refuse('not_found', L('No product matches', '一致する成果物はありません') + ' «' + String(ref || '') + '» — ' + currentProducts(w).map((x) => x.name).join(', '));
        if (act === 'get') {
          const body = JSON.stringify(p.content); const cut = body.length > 20000;
          return say('<div><b>' + esc(p.name) + '</b> · ' + esc(p.kind) + ' v' + p.version + (p.content.ref ? ' · ' + esc(referenceLabel(p.content, L)) : '') + '</div><pre style="white-space:pre-wrap;word-break:break-word;font-size:11.5px;">' + esc(cut ? body.slice(0, 20000) : body) + '</pre>' + (cut ? note(esc(L('Cut at 20,000 characters of ' + body.length + '.', body.length + ' 文字のうち先頭 20,000 文字です。'))) : ''), { id: w.id, product: p.id, kind: p.kind, version: p.version, bytes: body.length, cut });
        }
        const read = p.kind === 'dataset' ? await readDatasetProduct(p) : null;
        if (read && !read.ok) return refuse(read.code, p.name + ' · ' + referenceLabel(p.content, L));
        if (act === 'restore') {
          if (p.kind !== 'dataset') return refuse('not_a_dataset', L('Only a dataset product can be put back into the session; read this one with "get".', 'セッションに戻せるのはデータセットだけです。これは "get" で読んでください。'));
          await window.IntMapLazy.need('gisCore');
          const D = window.IntMapData; if (!D || typeof D.add !== 'function') return refuse('registry_missing', L('The dataset registry could not be loaded.', 'データセットの登録先を読み込めませんでした。'));
          const c = read.content;
          const feats = datasetFeatures(c);
          const ds = D.add({ title: p.name + (p.version > 1 ? ' (v' + p.version + ')' : ''), features: feats, provenance: { kind: 'work-product', work: w.id, product: p.id, licence: c.licence || undefined, file: (p.from && (p.from.url || p.from.dataset)) || undefined, from: p.from || undefined } });
          const record = ds.withGeometry ? 'Dataset drawing (stored geometry): ' + JSON.stringify({ type: 'gisDraw', dataset: ds.id }) : '';
          return say('<div><b>' + esc(L('Put back as a new dataset', '新しいデータセットとして戻しました')) + '</b>: <code>' + esc(ds.id) + '</code> · ' + ds.count + ' ' + esc(L('rows', '行')) + '</div>' + note(esc(L('Use this id as the input of the next step.', 'この id を次の処理の入力に使えます。'))), { id: w.id, product: p.id, dataset: ds.id, count: ds.count, withGeometry: ds.withGeometry, geometryType: ds.geometryType }, record);
        }
        /* export as one file */
        const X = (await import('./gis-export.js')).makeGisExport();
        let res;
        if (p.kind === 'dataset') {
          const c = read.content;
          const record = { ...c.metadata, id: p.id, title: p.name, fields: c.fields, features: datasetFeatures(c),
            provenance: c.metadata?.provenance || { ...p.from, license: c.licence } };
          res = X.write(record, { format: String(a.format || (c.format === 'geojson' ? 'geojson' : 'csv')) });
          if (!res || res.ok === false) return refuse((res && res.why) || 'export-serialise-failed', L('The dataset could not be written', 'データセットを書き出せませんでした'));
        } else {
          const f = fileOf(p); if (!f) return refuse('no_file_form', L('This kind has no file of its own — export the job as "json".', 'この種類には単体のファイルがありません。"json" で書き出してください。'));
          const bytes = f.base64 ? Uint8Array.from(atob(f.base64), (ch) => ch.charCodeAt(0)) : new TextEncoder().encode(f.text);
          res = { ok: true, filename: f.filename, bytes, mediaType: f.mime, format: f.filename.split('.').pop() };
        }
        if (!X.save(res)) return refuse('export_not_saved', L('This environment has no way to save a file.', 'この環境にはファイルを保存する手段がありません。'));
        return say('<div><b>' + esc(L('Saved as a file', 'ファイルに書き出しました')) + '</b>: ' + esc(res.filename) + ' · ' + res.bytes.length + ' B</div>', { id: w.id, product: p.id, filename: res.filename, bytes: res.bytes.length });
      }

      if (act === 'export') {
        const asJson = a.as === 'json', X = (await import('./gis-export.js')).makeGisExport();
        const products = [];
        if (asJson) for (const p of w.products) {
          if (!p.content.ref) { products.push(p); continue; }
          const got = await readDatasetProduct(p);
          if (!got.ok) return refuse(got.code, p.name + ' · ' + referenceLabel(p.content, L));
          products.push({ ...p, content: got.content });
        }
        const text = asJson ? JSON.stringify(workToFile({ ...w, products })) : workToMarkdown(w);
        const slug = (w.title.replace(/[^\w぀-ヿ一-鿿]+/g, '-').replace(/^-+|-+$/g, '') || 'work').slice(0, 50);
        const res = { ok: true, filename: slug + (asJson ? '.intmap-work.json' : '.md'), bytes: new TextEncoder().encode(text), mediaType: asJson ? 'application/json' : 'text/markdown;charset=utf-8' };
        if (!X.save(res)) return refuse('export_not_saved', L('This environment has no way to save a file.', 'この環境にはファイルを保存する手段がありません。'));
        return say('<div><b>' + esc(L('Saved as a file', 'ファイルに書き出しました')) + '</b>: ' + esc(res.filename) + ' · ' + res.bytes.length + ' B · ' + currentProducts(w).length + ' ' + esc(L('products', '件')) + '</div>', { id: w.id, filename: res.filename, bytes: res.bytes.length, products: currentProducts(w).length });
      }

      if (act === 'finish') {
        const n = await S.update(w.id, { summary: a.summary != null ? String(a.summary) : w.summary, status: a.status || 'done' });
        return say('<div><b>' + esc(n.status) + '</b> · ' + esc(n.title) + '</div>', { id: n.id, status: n.status });
      }

      if (act === 'remove') {
        if (!a.id) return refuse('needs_input', L('Name the job to remove (id).', '削除する作業（id）を指定してください。'));
        await S.remove(w.id); if (WORK_STATE.current === w.id) WORK_STATE.current = null;
        return say(note(esc(L('Removed the job and its products from this device.', '作業と成果物をこの端末から削除しました。'))), { id: w.id });
      }
      return refuse('unknown_action', L('Unknown action: ', '不明な操作: ') + act);
    },
  },
];
