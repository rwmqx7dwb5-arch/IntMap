/* ============================================================================
 *  work-products — a job's different results are kept together, found again and compared
 * ----------------------------------------------------------------------------
 *  What Node can hold: the store's rules (kinds, versions, refusals by name, comparison by code, the workspace
 *  choice), the persistence through the NOTEBOOK's store technique, the capability's actions driven through a
 *  stand-in page (dataset registry, chart renderer, attachment log, file save), and the invariants that make this
 *  an addition and not a second implementation (no second store, notebook still hidden).
 * ==========================================================================*/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { codeOnly } from '../scripts/code-only.mjs';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const R = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
if (typeof globalThis.window === 'undefined') globalThis.window = globalThis;

const S = await import('../js/atlas-work-store.js');
const NB = await import('../js/atlas-notebook-store.js');

const mk = (goal) => S.normalizeWork({ id: S.newWorkId(1000), at: 1000, goal });

test('① every kind is filed whole, or refused BY NAME — nothing is truncated', () => {
  let w = mk('compare three PDFs');
  const ok = (kind, content, name) => { const r = S.withProduct(w, { kind, name: name || kind, content }, 2000); assert.ok(r.product, kind + ' ' + JSON.stringify(r)); w = r.work; return r.product; };
  ok('table', { columns: ['country', 'gdp'], rows: [['JP', 1], ['FR', 2]] });
  ok('dataset', { format: 'geojson', features: [{ type: 'Feature', geometry: null, properties: { a: 1 } }] });
  ok('code', { language: 'python', text: 'result = 1', result: { values: { r: 1 } } });
  ok('image', { dataUrl: 'data:image/png;base64,iVBORw0KGgo=' });
  ok('document', { text: '# memo' });
  ok('chart', { spec: { kind: 'bar', source: 's' }, svg: '<svg></svg>' });
  ok('analysis', { projectId: 'p-1' });
  ok('answer', { text: 'yes' });
  assert.equal(S.currentProducts(w).length, 8);
  assert.equal(S.withProduct(w, { kind: 'poem', name: 'x', content: {} }).problem, 'unknown-kind');
  assert.equal(S.withProduct(w, { kind: 'table', name: 't', content: { columns: [], rows: [] } }).problem, 'no-columns');
  assert.equal(S.withProduct(w, { kind: 'image', name: 'i', content: { dataUrl: 'data:text/html;base64,AA==' } }).problem, 'image-type-not-kept');
  const big = S.withProduct(w, { kind: 'code', name: 'big', content: { text: 'x'.repeat((1 << 20) + 1) } });
  assert.equal(big.problem, 'too-large');
  assert.equal(big.maxBytes, 1 << 20);
});

test('② the same name+kind is the NEXT VERSION; the earlier one stays and is comparable', () => {
  let w = mk('quarterly numbers');
  const f = (rows) => { const r = S.withProduct(w, { kind: 'table', name: 'gdp', content: { columns: ['country', 'gdp', 'pop'], rows } }, 2000); w = r.work; return r.product; };
  const v1 = f([['JP', 5, 125], ['FR', 3, 68], ['DE', 4, 84]]);
  const v2 = f([['DE', 4, 84], ['JP', 6, 125], ['IT', 2, 59]]);   /* re-sorted, JP changed, FR gone, IT new */
  assert.equal(v1.version, 1); assert.equal(v2.version, 2); assert.equal(v2.supersedes, v1.id);
  assert.equal(w.products.length, 2);
  assert.equal(S.currentProducts(w).length, 1);
  assert.equal(S.findProduct(w, 'gdp').version, 2);
  assert.equal(S.findProduct(w, 'gdp@1').id, v1.id);
  const d = S.compareProducts(v1, v2);
  assert.equal(d.by, 'rows'); assert.equal(d.key, 'country');
  assert.deepEqual(d.added, ['IT']); assert.deepEqual(d.removed, ['FR']);
  assert.equal(d.changed.length, 1); assert.equal(d.changed[0].id, 'JP');
  assert.deepEqual(d.changed[0].diffs, [{ column: 'gdp', then: 5, now: 6 }]);
  assert.equal(d.unchanged, 1, 'DE moved position but did not change — a re-sorted table is not everything changed');
  assert.equal(d.keyUnique, true);
  const dup = S.compareProducts({ kind: 'table', content: { columns: ['k', 'v'], rows: [['a', 1], ['a', 2]] }, version: 1 }, { kind: 'table', content: { columns: ['k', 'v'], rows: [['a', 1]] }, version: 2 });
  assert.equal(dup.keyUnique, false, 'a repeated key is stated, not hidden');
});

test('③ text kinds compare by line; kinds with no structure say so; mismatched kinds are refused', () => {
  const c = (text, v) => ({ kind: 'code', version: v, content: { language: 'python', text } });
  const d = S.compareProducts(c('a\nb\nc', 1), c('a\nB\nc\nd', 2));
  assert.equal(d.by, 'lines'); assert.equal(d.added, 2); assert.equal(d.removed, 1);
  assert.equal(S.compareProducts(c('x', 1), c('x', 2)).identical, true);
  assert.equal(S.compareProducts({ kind: 'analysis', version: 1, content: { projectId: 'a' } }, { kind: 'analysis', version: 2, content: { projectId: 'b' } }).by, 'identity');
  assert.equal(S.compareProducts(c('x', 1), { kind: 'answer', version: 1, content: { text: 'x' } }).why, 'kinds-differ');
  assert.equal(S.compareProducts(null, c('x', 1)).why, 'needs-two-versions');
});

test('④ the workspace is chosen from the job\'s DECLARED NEEDS; what cannot be done is said by name', () => {
  const ids = S.WORKSPACES.map((x) => x.id);
  assert.deepEqual(ids, ['reading', 'gis', 'pyodide', 'server-files']);
  assert.equal(S.chooseWorkspace({}).choice, 'reading', 'no code → the cheapest: the model reads');
  assert.equal(S.chooseWorkspace({ language: 'gis', geometry: true }).choice, 'gis');
  assert.equal(S.chooseWorkspace({ language: 'python', packages: ['pandas'] }).choice, 'pyodide');
  const bin = S.chooseWorkspace({ language: 'python', binaryFiles: true });
  assert.equal(bin.choice, null, 'code that must parse PDF/Excel bytes has no workspace in this build');
  const server = bin.considered.find((c) => c.id === 'server-files');
  assert.ok(server.unmet.includes('not-in-this-build'), 'the absent workspace is REFUSED with its reason, not left out');
  assert.ok(bin.considered.find((c) => c.id === 'pyodide').unmet.includes('binaryFiles'));
  assert.equal(S.chooseWorkspace({ language: 'python', network: true }).choice, null, 'the sandbox has no network and says so');
  assert.equal(S.chooseWorkspace({ language: 'python' }, { pyodide: false }).choice, null, 'a workspace the page could not load is not offered');
  assert.ok(S.chooseWorkspace({ language: 'python' }, { pyodide: false }).considered.find((c) => c.id === 'pyodide').unmet.includes('not-loaded'));
});

test('⑤ persistence is the NOTEBOOK\'s store technique with its own normalizer — one device copy, no second implementation', async () => {
  const backend = S.memoryBackend(), st = S.makeWorkStore(backend);
  let w = mk('persist me'); const r = S.withProduct(w, { kind: 'answer', name: 'a', content: { text: 'hello' } }, 3000);
  const written = await st.put(r.work);
  written.products[0].content.text = 'changed after put';
  (await st.list())[0].products[0].content.text = 'changed after list';
  const updated = await st.update(w.id, { summary: 'checked' });
  updated.products[0].content.text = 'changed after update';
  assert.equal((await st.get(w.id)).products[0].content.text, 'hello');
  const st2 = S.makeWorkStore(backend);   /* "a reload": a new store over the same backend */
  const back = await st2.get(w.id);
  assert.equal(back.products.length, 1); assert.equal(back.products[0].content.text, 'hello');
  assert.equal((await st2.list('persist')).length, 1, 'found by the words of the goal');
  assert.equal((await st2.list('nothing like it')).length, 0);
  await assert.rejects(() => st2.put({ id: 'nb-abcd1234', question: 'a notebook turn' }), /invalid-entry/, 'a notebook entry is not a work');
  const nb = NB.makeNotebookStore(S.memoryBackend());
  await nb.put({ id: NB.newId(1), at: 1, question: 'q', answer: 'a' });
  assert.equal((await nb.list('')).length, 1, 'the notebook store still takes notebook entries by default');
  assert.equal(R('js/atlas-work-store.js').includes('indexedDB.open'), false, 'no IndexedDB code of its own: it calls the notebook\'s idbBackend');
  assert.match(R('js/atlas-work-store.js'), /makeNotebookStore\(backend \|\| memoryBackend\(\), normalizeWork\)/);
});

test('⑥ a work file round-trips and an imported work is a COPY under a new id', () => {
  let w = mk('ship it'); w = S.withProduct(w, { kind: 'document', name: 'memo', content: { text: '# a' } }, 3000).work;
  const file = JSON.parse(JSON.stringify(S.workToFile(w)));
  const got = S.workFromFile(file);
  assert.equal(got.works.length, 1); assert.notEqual(got.works[0].id, w.id); assert.equal(got.works[0].followOf, w.id);
  assert.equal(got.works[0].products[0].content.text, '# a');
  assert.throws(() => S.workFromFile({ format: 'nope' }), /not-a-work-file/);
  const md = S.workToMarkdown(w); assert.match(md, /## memo/); assert.match(md, /# a/);
});

test('⑦ a table leaves as RFC 4180 CSV (quotes doubled, newlines kept); code leaves under its language\'s extension', () => {
  let w = mk('files');
  let r = S.withProduct(w, { kind: 'table', name: 'my table', content: { columns: ['a', 'b'], rows: [['x,y', 'say "hi"\nthere'], [null, 2]] } }, 1); w = r.work;
  const f = S.fileOf(r.product);
  assert.equal(f.filename, 'my_table.csv');
  assert.equal(f.text, 'a,b\r\n"x,y","say ""hi""\nthere"\r\n,2\r\n');
  const c = S.fileOf(S.withProduct(w, { kind: 'code', name: 'fit', content: { language: 'python', text: 'x=1' } }, 1).product);
  assert.equal(c.filename, 'fit.py');
  assert.equal(S.fileOf(S.withProduct(w, { kind: 'dataset', name: 'd', content: { format: 'table', columns: ['a'], rows: [[1]] } }, 1).product), null, 'a dataset is written by js/gis-export.js, never here');
});

/* ── the capability, through a stand-in page ─────────────────────────────────────────────────────── */
function page() {
  const saved = [], datasets = new Map();
  datasets.set('ds-1', { id: 'ds-1', title: 'Cities', kind: 'vector', count: 2, withGeometry: 0, fields: [{ name: 'city', type: 'text' }, { name: 'pop', type: 'number' }],
    features: () => [{ type: 'Feature', geometry: null, properties: { city: 'A', pop: 1 } }, { type: 'Feature', geometry: null, properties: { city: 'B', pop: 2 } }], provenance: { licence: 'CC0' } });
  let n = 1;
  window.IntMapLazy = { need: async () => true };
  window.IntMapData = { get: (id) => datasets.get(id) || null, add: (s) => { const id = 'ds-' + (++n); const d = { id, title: s.title, count: s.features.length, features: () => s.features, provenance: s.provenance }; datasets.set(id, d); return d; } };
  window.IntMapAtlasChart = { render: (spec) => spec.source ? { ok: true, html: '<figure><svg viewBox="0 0 1 1"><rect/></svg></figure>' } : { ok: false, reason: 'no_source' } };
  const anchors = [];
  window.document = { body: { appendChild() {} }, createElement: () => { const a = { click() { saved.push({ name: a.download, href: a.href }); }, remove() {}, style: {} }; return a; } };
  window.URL.createObjectURL = () => 'blob:x'; window.URL.revokeObjectURL = () => {};
  return { saved, datasets, anchors };
}
const K = (turn) => ({ R: (ok, html, o) => ({ ok, html, meta: (o && o.meta) || null }), warn: (x) => '<warn>' + x + '</warn>', L: (e) => e, esc: (x) => String(x), note: (x) => x, _curTurn: turn || 0 });
const cap = (await import('../js/atlas-cap-work.js'));
const run = async (a, k) => (await cap.default[0].run(a, {}, k || K()));

test('⑧ job → add table / dataset / code / chart → carry on after a "reload" → compare → restore → export', async () => {
  const p = page(); S.WORK_STATE.store = S.makeWorkStore(S.memoryBackend()); S.WORK_STATE.current = null;
  let r = await run({ action: 'start', goal: 'Compare 3 PDFs of tariffs', needs: { language: 'python' } });
  assert.ok(r.ok); const id = r.meta.work.id; assert.equal(r.meta.work.workspace, 'pyodide');
  r = await run({ action: 'add', kind: 'table', name: 'tariffs', columns: ['country', 'rate'], rows: [['JP', 1], ['FR', 2]], from: { attachment: 'a.pdf' } });
  assert.ok(r.ok, r.html); assert.equal(r.meta.work.version, 1);
  r = await run({ action: 'add', kind: 'table', name: 'tariffs', columns: ['country', 'rate'], rows: [['JP', 3], ['FR', 2], ['IT', 9]] });
  assert.equal(r.meta.work.version, 2);
  r = await run({ action: 'add', kind: 'dataset', name: 'cities', from: { dataset: 'ds-1' } });
  assert.ok(r.ok, r.html);
  r = await run({ action: 'add', kind: 'code', name: 'fit', language: 'python', text: 'result = 1', result: { values: { r: 1 } } });
  assert.ok(r.ok);
  r = await run({ action: 'add', kind: 'chart', name: 'rates', spec: { kind: 'bar', source: 'a.pdf', series: [] } });
  assert.ok(r.ok, r.html);
  r = await run({ action: 'add', kind: 'chart', name: 'bad', spec: { kind: 'bar' } });
  assert.equal(r.ok, false); assert.equal(r.meta.work.code, 'chart-refused', 'a chart with no source is refused by the renderer, and the refusal travels back');
  r = await run({ action: 'add', kind: 'document', name: 'raw', from: { attachment: 'missing.pdf' } });
  assert.equal(r.meta.work.code, 'no-such-attachment');
  assert.equal(r.ok, false);

  /* "tomorrow": the module forgets which job it was on; the store still has it */
  S.WORK_STATE.store = cap.workStore(); S.WORK_STATE.current = null;
  r = await run({ action: 'list', query: 'tariffs' }); assert.equal(r.meta.work.count, 1);
  r = await run({ action: 'start', id }); assert.equal(r.meta.work.resumed, true); assert.equal(r.meta.work.products, 4);
  assert.match(String(r.html), /<ul[^>]*><li><b>/, 'the product list is rendered when resuming a job');
  r = await run({ action: 'compare', product: 'tariffs' });
  assert.equal(r.meta.work.by, 'rows'); assert.equal(r.meta.work.added, 1); assert.equal(r.meta.work.changed, 1);
  r = await run({ action: 'restore', product: 'cities' });
  assert.ok(r.ok, r.html); assert.match(r.meta.work.dataset, /^ds-\d+$/); assert.equal(r.meta.work.count, 2);
  r = await run({ action: 'get', product: 'fit' });
  assert.ok(String(r.html).includes('result = 1'));
  r = await run({ action: 'export', as: 'md' });
  assert.ok(r.ok, r.html); assert.match(p.saved.at(-1).name, /\.md$/);
  r = await run({ action: 'export', as: 'file', product: 'tariffs' });
  assert.ok(r.ok, r.html); assert.equal(p.saved.at(-1).name, 'tariffs-v2.csv');
  r = await run({ action: 'finish', summary: 'Research & review <draft>' }); assert.equal(r.meta.work.status, 'done');
  r = await run({ action: 'open', id });
  assert.match(String(r.html), /<ul[^>]*><li><b>/, 'the product list is rendered when opening a job');
  assert.match(String(r.html), />Research &amp; review &lt;draft&gt;<\/div>/, 'the saved summary is escaped once');
});

test('⑨ refusals are named and a missing job is not invented', async () => {
  page(); S.WORK_STATE.store = S.makeWorkStore(S.memoryBackend()); S.WORK_STATE.current = null;
  let r = await run({ action: 'add', kind: 'answer', name: 'x', text: 'y' });
  assert.equal(r.ok, false); assert.equal(r.meta.work.code, 'needs_input', 'no job yet → say so, do not create one silently');
  r = await run({ action: 'open', id: 'wk-zzzz9999' }); assert.equal(r.meta.work.code, 'not_found');
  r = await run({ action: 'start' }); assert.equal(r.meta.work.code, 'needs_input');
  r = await run({ action: 'workspace', needs: { language: 'python', binaryFiles: true } });
  assert.equal(r.ok, false); assert.equal(r.meta.work.code, 'no_workspace');
  assert.ok(String(r.html).includes('not-in-this-build'));
  await run({ action: 'start', goal: 'g' });
  r = await run({ action: 'add', kind: 'code', name: 'big', text: 'x'.repeat((1 << 20) + 5) });
  assert.equal(r.meta.work.code, 'too-large');
  r = await run({ action: 'restore', product: 'nothing' }); assert.equal(r.meta.work.code, 'not_found');
});

test('⑩ the notebook stays hidden and untouched; the capability is one registered row that nothing else duplicates', () => {
  assert.equal(NB.NOTEBOOK_SHOWN, false);
  const src = R('js/atlas-cap-work.js');
  assert.equal(/NOTEBOOK_SHOWN/.test(codeOnly(src)), false, 'the work door neither reads nor flips the notebook switch');
  assert.match(R('js/atlas-capabilities.js'), /\["work\.job","work"/);
  assert.match(R('js/atlas-caps-modules.js'), /"work": caps_work/);
  for (const k of ['gis-export.js', 'atlas-chart', 'ATTACH_LOG', 'IntMapData']) assert.ok(src.includes(k), 'reuses ' + k);
  assert.equal(/new Blob|createObjectURL/.test(src), false, 'no download code of its own — js/gis-export.js save() is the one');
});


test('a saved edition exports its original observation after a registry edit and a reload', async () => {
  const { datasets } = page();
  let blob;
  window.URL.createObjectURL = (value) => { blob = value; return 'blob:work'; };
  const features = [{ type: 'Feature', geometry: { type: 'Point', coordinates: [8, 5] }, properties: { level: 100 } }];
  datasets.set('sample', { id: 'sample', title: 'survey', count: 1, withGeometry: 1, features });
  const backend = S.memoryBackend();
  S.WORK_STATE.store = S.makeWorkStore(backend);
  const { meta: { work: { id } } } = await run({ action: 'start', goal: 'measure the flood' });
  const filed = await run({ action: 'add', id, kind: 'dataset', from: { dataset: 'sample' } });
  features[0].properties.level = 900;
  const product = filed.meta.work.product;
  assert.equal((await S.WORK_STATE.store.get(id)).products[0].content.features[0].properties.level, 100);
  S.WORK_STATE.store = S.makeWorkStore(backend);
  assert.ok((await run({ action: 'export', id, as: 'file', product })).ok);
  const { GEO_IMPORT } = await import('../js/geo-import.js');
  const reopened = await GEO_IMPORT.readGeoFile(new File([blob], 'survey.geojson'));
  assert.ok(reopened.ok, reopened.why);
  assert.equal(reopened.fc.features[0].properties.level, 100);
  assert.equal(datasets.size, 2);
});

test('reference exports read every part, refuse same-count corruption and import a large bundle offline', async () => {
  const { fakeDb } = await import('./helpers/atlas-job-runner-db.mjs');
  const { dataManifest } = await import('../js/atlas-job-core.js');
  page();
  let blob;
  window.URL.createObjectURL = (value) => { blob = value; return 'blob:work'; };
  const db = fakeDb([{ id: 'survey' }]);
  const features = Array.from({ length: 260 }, (_, i) => ({ type: 'Feature', geometry: null, properties: { i, notes: 'x'.repeat(16500) } }));
  const output = { ...dataManifest('survey', { type: 'FeatureCollection', features }), parts: features.length, first: 12, stored: 'artifact' };
  const job = db.st.job.id, task = 'survey';
  db.st.tasks.get(task).result = { data: { output } };
  db.st.artifacts = features.map((feature, i) => ({ job_id: job, task_id: task, part: output.first + i, body: { version: output.version, features: [feature] } }));
  const from = db.from;
  let pages = 0;
  db.from = (table) => {
    const query = from(table);
    if (table === 'atlas_job_artifacts') {
      const read = query.then;
      query.then = (resolve, reject) => read(({ data, error }) => {
        pages++;
        resolve({ data: data.slice(0, 90), error });  // PostgREST may return fewer rows than requested.
      }, reject);
    }
    return query;
  };
  window.sb = db; window.SUPABASE_URL = 'https://example.invalid';
  S.WORK_STATE.store = S.makeWorkStore(S.memoryBackend());
  const first = S.withProduct(mk('survey bundle'), { name: 'survey', kind: 'dataset', content: { format: 'geojson', count: features.length, ref: { job, task, version: output.version } } });
  const next = S.withProduct(first.work, { name: 'survey', kind: 'dataset', content: { format: 'geojson', features: [] } });
  const id = next.work.id, product = first.product.id;
  await S.WORK_STATE.store.put(next.work);
  assert.match(String((await run({ action: 'get', id, product })).html), /260 features.*30 days/);
  assert.match(S.workToMarkdown(first.work), /260 features.*server reference/);
  assert.ok((await run({ action: 'export', as: 'file', id, product })).ok);
  assert.deepEqual(JSON.parse(await blob.text()).features.at(-1), features.at(-1));
  assert.equal(pages, Math.ceil(features.length / 90));
  db.st.artifacts.at(-1).body.features[0].properties.i = -15;
  for (const action of [{ action: 'restore' }, { action: 'export', as: 'file' }, { action: 'export', as: 'json' }]) {
    assert.equal((await run({ ...action, id, product })).meta.work.code, 'output_incomplete');
  }
  db.st.artifacts.at(-1).body.features[0].properties.i = features.length - 1;
  assert.ok((await run({ action: 'export', as: 'json', id })).ok);
  const file = new File([blob], 'edition.intmap-work.json');
  delete window.sb;
  const backend = S.memoryBackend();
  S.WORK_STATE.store = S.makeWorkStore(backend);
  let notice;
  await cap.showImportedWork(file, (en) => en, (message) => { notice = message; });
  const copies = await S.WORK_STATE.store.list();
  assert.equal(copies.length, 1);
  const copyId = copies[0].id;
  assert.ok(notice.includes(copyId));
  S.WORK_STATE.store = S.makeWorkStore(backend);
  const copy = await S.WORK_STATE.store.get(copyId);
  assert.equal(copy.products.length, 2);
  assert.deepEqual(copy.products[0].content.features, features);
  assert.equal(copy.products[0].content.ref, undefined);
  const restored = await run({ action: 'restore', id: copyId, product });
  assert.equal(restored.meta.work.count, features.length);
  const invalid = JSON.parse(await file.text());
  invalid.works[0].products[0].content.features[0].properties.i++;
  assert.equal(S.workFromFile(invalid).issues[0].code, 'digest-mismatch');
  invalid.v = 1;
  invalid.works[0].products[1].kind = 'invalid';
  assert.equal(S.workFromFile(invalid).works.length, 0);
});


test('file import names the reason in the language selected on the page', async () => {
  const bundle = S.workToFile(mk('survey'));
  const cases = [
    ['{', /invalid JSON/, /JSONの形式が正しくありません/],
    ['{}', /not an Atlas research work bundle/, /研究成果ファイルとして読み込めない形式/],
    [JSON.stringify({ ...bundle, digests: [] }), /checksum/, /書き出し時のチェックサムと一致しません/],
    [JSON.stringify({ ...bundle, v: 1, works: [{}] }), /invalid data/, /無効なデータ/],
  ];
  for (const [text, en, jp] of cases) {
    const file = new File([text], 'survey.intmap-work.json');
    for (const [language, expected] of [[0, en], [1, jp]]) {
      let message;
      await cap.showImportedWork(file, (...labels) => labels[language], (value) => { message = value; });
      assert.match(message, expected);
      assert.doesNotMatch(message, /not-a-work-file|digest-mismatch|invalid-work-or-product|SyntaxError/);
    }
  }
});

test('parallel work.job additions survive reload and operation replay returns the original version', async () => {
  page();
  const backend = S.memoryBackend();
  S.WORK_STATE.store = S.makeWorkStore(backend);
  const { meta: { work: { id } } } = await run({ action: 'start', goal: 'collect sources' });
  const reader = S.makeWorkStore(backend);
  assert.deepEqual((await reader.get(id)).products, []);
  const add = (operationId) => run({ action: 'add', id, kind: 'document', name: 'notes', text: operationId, operationId });
  const replies = await Promise.all(['first', 'second', 'first'].map(add));
  assert.ok(replies.every((r) => r.ok));
  S.WORK_STATE.store = S.makeWorkStore(backend);
  const products = (await S.WORK_STATE.store.get(id)).products;
  assert.deepEqual(products.map((p) => p.version), [1, 2]);
  assert.deepEqual((await reader.get(id)).products, products);
  assert.equal(replies[0].meta.work.product, replies[2].meta.work.product);
});

test('compare keeps compound row identities across reordering and reports ambiguous coverage', async () => {
  page(); S.WORK_STATE.store = S.makeWorkStore(S.memoryBackend());
  const {meta: {work: {id}}} = await run({action:'start', goal:'compare surveys'});
  const add = (rows) => run({action:'add', id, kind:'table', name:'survey', columns:['station','year','count'], rows});
  await add([['A',2025,5], ['A',2026,8]]);
  await add([['A',2026,8], ['A',2025,9]]);
  const compare = async () => (await run({action:'compare', id, name:'survey'})).meta.work;
  assert.equal((await compare()).changed, 1);
  await add([['A',2026,8], ['A',2026,9], ['A',2025,9]]);
  const partial = await compare();
  assert.equal(partial.keyUnique, false);
  assert.ok(partial.ambiguousNow > 0);
});

test('invalid table keys explain how to correct them in both languages while preserving the reason code', async () => {
  page(); S.WORK_STATE.store = S.makeWorkStore(S.memoryBackend());
  const { meta: { work: { id } } } = await run({ action: 'start', goal: 'compare surveys' });
  const save = (columns, keyColumns) => ({ action: 'add', id, kind: 'table', name: 'survey', columns, keyColumns, rows: [[1, 2]] });
  const badKey = save(['site', 'level'], ['unknown']);
  assert.ok((await run(save(['site', 'level'], ['site']))).ok);
  assert.ok((await run(save(['site', 'season'], ['season']))).ok);
  const compare = { action: 'compare', id, name: 'survey' };
  for (const [lang, invalid, missing] of [['en', /column names/, /both versions/], ['jp', /列名/, /両方の版/]]) {
    const k = { ...K(), L: (en, jp) => lang === 'jp' ? jp : en };
    for (const [args, code, message] of [[badKey, 'invalid-key-columns', invalid], [compare, 'key-column-missing', missing]]) {
      const result = await run(args, k);
      assert.equal(result.meta.work.code, code);
      assert.match(String(result.html), message);
      assert.ok(!String(result.html).includes(code));
    }
  }
});
