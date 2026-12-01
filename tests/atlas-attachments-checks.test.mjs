/* ============================================================================
 *  Atlas · what the reader hands Atlas — pasted images, attached files, the viewer, and the
 *  conversation's attachment ledger (js/atlas-file-view.js, js/atlas-attach-log.js, the vision turn)
 * ----------------------------------------------------------------------------
 *  (tests-by-topic) Gathered from three round files; every test keeps the title it had there
 *  (#R773's titles, which carried no round name, now begin with «#R773»):
 *    · tests/r773-atlas-attach-preview-checks.test.mjs — preview, fold, and 「添付は会話に属する」
 *    · tests/r149-checks.test.mjs #9                   — image paste / vision wired on the client
 *    · tests/r156-checks.test.mjs #5                   — the dedicated vision pipeline
 * ==========================================================================*/
/* ============================================================================
 *  R773 — 添付ファイルのプレビュー（クリックで全画面・中身を見せる・長い本文は畳む）
 * ----------------------------------------------------------------------------
 *  ⚠ ここが測るのは**綴りではなく判断**。表かどうかを決めるのは `.csv` という名前ではなく
 *  列数の揃い方なので、検査も実際の文字列を `asTable` に食わせてその答えを見る。
 *
 *  ⚠ そして**繋がりは両側から読む**（#R493 の教訓）: チップを描くのは js/atlas-console.js、
 *  クリックを拾うのは js/atlas-attach.js で、`data-atlvid` という 1 つの綴りが両者の唯一の
 *  結び目である。片側の改名は**無言で**「押しても何も起きない」になるので、2 つのソースから
 *  その綴りを読み出して突き合わせる。
 * ==========================================================================*/
import { aiProxySource } from './helpers/ai-proxy-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ATTACH_VIEW, ATTACH_STORE, ATTACH_VIEW_CSS } from '../js/atlas-file-view.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('#R773 ① 表かどうかは中身に訊く — 名前も MIME も見ない', () => {
  const csv = 'name,pop,area\nTokyo,13960000,2194\n"Osaka, city",2691000,225\nKyoto,1464000,827';
  const t = ATTACH_VIEW.asTable(csv);
  assert.ok(t, 'CSV は表として読めなければならない');
  assert.equal(t.delim, ',');
  /* 引用符の中のカンマは区切りではない——ここが割れると列がずれる */
  assert.deepEqual(t.rows[2], ['Osaka, city', '2691000', '225']);

  /* 拡張子の無い TSV（.xlsx から起こした行もこの形） */
  assert.equal(ATTACH_VIEW.asTable('a\tb\n1\t2\n3\t4').delim, '\t');
  /* 欧州式の `;` 区切り */
  assert.equal(ATTACH_VIEW.asTable('a;b;c\n1;2;3\n4;5;6').delim, ';');

  /* ⚠ 散文は表ではない。カンマを含む文章を表にすると、読める本文が壊れたグリッドになる。 */
  const prose = '# notes\nThis is prose, with commas, and more.\nA second line without structure.';
  assert.equal(ATTACH_VIEW.asTable(prose), null);
  /* 1 行しかないものも表ではない（見出しだけの表は表ではない） */
  assert.equal(ATTACH_VIEW.asTable('a,b,c'), null);
});

test('#R773 ② JSON は整形できたことが答え（綴りではない）', () => {
  assert.equal(ATTACH_VIEW.prettyJson('{"a":[1,2]}'), '{\n  "a": [\n    1,\n    2\n  ]\n}');
  assert.equal(ATTACH_VIEW.prettyJson('name,pop\nTokyo,1'), null, 'CSV を JSON と呼ばない');
  assert.equal(ATTACH_VIEW.prettyJson('{ broken'), null);
});

test('#R773 ③ 記録は id を 1 度だけもらい、外されたら預かりを解く', () => {
  const rec = { kind: 'text', name: 'a.txt', text: 'x' };
  const a = ATTACH_STORE.put(rec);
  const b = ATTACH_STORE.put(rec);
  assert.equal(a, b, '再描画のたびに id が増えると、古いチップが開けなくなる');
  assert.equal(ATTACH_STORE.get(a), rec);
  ATTACH_STORE.drop(rec);
  assert.equal(ATTACH_STORE.get(a), null);
  assert.equal(ATTACH_STORE.put(null), '');
});

test('#R773 ④ チップとビューアの結び目は 1 つの綴り — 両側のソースから読む', () => {
  /* kept as a spelling: the chips, the viewer and the dispatch are wired inside DOM closures (js/atlas-console.js, js/atlas-attach.js) that need the page */
  const con = (read('js/atlas-console.js') + '\n' + capsSource()), att = read('js/atlas-attach.js');
  /* 描く側: 2 か所（コンポーザの行と、送信後のバブル）に id が載る */
  const written = con.match(/data-atlvid="/g) || [];
  assert.equal(written.length, 2, 'チップを描く場所が増減したら、この検査も一緒に見直す');
  /* 拾う側: 同じ綴りを dataset として読む（dataset は camelCase） */
  assert.match(att, /dataset\.atlvid/, 'クリックを拾う側が同じ綴りを読んでいない＝押しても何も起きない');
  assert.match(att, /closest\('\.atl-fchip'\)/);
  /* × は「外す」であって「開く」ではない */
  assert.match(att, /atl-fchip-x/);
  /* 送る前のサムネも開ける（送ってからしか見られない理由が無い） */
  assert.match(att, /\.atl-thumb img/);
  /* 枠は 1 本。中身を組むのはあちらのファイルで、こちらは全画面の枠を持つ */
  assert.match(att, /from '\.\/atlas-file-view\.js'/);
  assert.equal((att.match(/className = 'atl-lightbox'/g) || []).length, 1, '全画面の枠が 2 実装あってはならない');
});

test('#R773 ⑤ 畳みは「残りの量」を述べ、開閉の両方が在る', () => {
  /* kept as a spelling: the chips, the viewer and the dispatch are wired inside DOM closures (js/atlas-console.js, js/atlas-attach.js) that need the page */
  const fv = read('js/atlas-file-view.js');
  /* 押す前と押したあとで違うことを述べる文が要る（残りの量と、畳むという行き先） */
  assert.match(fv, /moreChars:/);
  assert.match(fv, /moreRows:/);
  assert.match(fv, /collapse:/);
  /* 畳みの量は実装が持つ 1 つの定数から来る（散らばった数を 2 つ持たない） */
  assert.equal(typeof ATTACH_VIEW.FOLD_CHARS, 'number');
  assert.equal(typeof ATTACH_VIEW.FOLD_ROWS, 'number');
  assert.ok(ATTACH_VIEW.FOLD_CHARS > 0 && ATTACH_VIEW.FOLD_ROWS > 0);
  /* ⚠ 畳むのは切り捨てではない——asTable は全行を返す（見せる量を決めるのは描画側）。 */
  let csv = 'a,b\n';
  for (let i = 0; i < ATTACH_VIEW.FOLD_ROWS + 50; i++) csv += i + ',' + i + '\n';
  assert.equal(ATTACH_VIEW.asTable(csv).rows.length, ATTACH_VIEW.FOLD_ROWS + 51);
});

test('#R773 ⑥ ビューアの CSS は実際に配られる（作っただけで誰も足していない、を防ぐ）', () => {
  /* kept as a spelling: the chips, the viewer and the dispatch are wired inside DOM closures (js/atlas-console.js, js/atlas-attach.js) that need the page */
  assert.match(ATTACH_VIEW_CSS, /\.atl-fv-fold\{/);
  assert.match(ATTACH_VIEW_CSS, /\.atl-fv-table\{/);
  const st = read('js/atlas-styles.js');
  assert.match(st, /import \{ ATTACH_VIEW_CSS \}/);
  assert.match(st, /\+ATTACH_VIEW_CSS/);
});

/* ── 添付は会話に属する（ターンをまたぐ台帳。#R773 後半） ───────────────────────────── */
import { ATTACH_LOG } from '../js/atlas-attach-log.js';
import { ATL_FILE } from '../js/atlas-attach.js';
import attachCapabilities, { turnAttachmentImages, turnTextFiles } from '../js/atlas-cap-attach.js';

const LIM = { files: 8, textTotal: 400000 };
const txt = (name, text) => ({ kind: 'text', name: name, text: text, truncated: false });

test('past CSV files remain available by version without automatic retransmission', () => {
  ATTACH_LOG.reset();
  const files = Array.from({length:4}, (_, i) => txt('observations-' + i + '.csv', 'x'.repeat(100000)));
  ATTACH_LOG.remember(1, [], files);
  const now = ATTACH_LOG.carry(1, files, LIM);
  assert.equal(now.reduce((n, f) => n + f.text.length, 0), 400000);
  for (const turn of [2,3,4]) {
    assert.deepEqual(ATTACH_LOG.carry(turn, [], LIM), []);
    const manifest = ATTACH_LOG.declare(turn, []);
    assert.ok(manifest.length < 1000);
    for (const f of files) {
      assert.ok(manifest.includes(f.name));
      assert.equal(ATTACH_LOG.find(turn, f.name), f);
    }
  }
});

test('accepted offsets belong to the exact version and rewind with their turn', () => {
  ATTACH_LOG.reset();
  const files = [txt('log.csv', 'x'.repeat(700))];
  ATTACH_LOG.remember(1, [], files);
  const first = ATTACH_LOG.carry(1, files, { files: 8, textTotal: 120 });
  ATTACH_LOG.delivered(1, first, {textWindows:[{name:first[0].name, offset:0, end:97, total:700}]});
  const revised = txt('log.csv','new version');
  ATTACH_LOG.remember(2, [], [revised]);
  const sent = ATTACH_LOG.carry(2,[revised], LIM);
  const older = ATTACH_LOG.declare(2,[sent[0].name]);
  assert.match(older,/last accepted UTF-16 range \[0, 97\)/);
  assert.equal(ATTACH_LOG.find(2, older.match(/\[attachment \d+\]/)[0]), files[0]);
  ATTACH_LOG.delivered(2,sent,{textWindows:[{name:sent[0].name, offset:0, end:11, total:11}]});
  ATTACH_LOG.rewind(2);
  assert.doesNotMatch(ATTACH_LOG.declare(3,[]),/0, 11/);
});

test('#R773 ⑨ 重いもの（画像・PDF）は載せず、在ることを述べ、名前で取り寄せられる', () => {
  ATTACH_LOG.reset();
  ATTACH_LOG.remember(1, ['data:image/png;base64,AAA'], [{ kind: 'doc', name: 'paper.pdf', mime: 'application/pdf', b64: 'JVBER' }, txt('n.txt', 'hi')]);
  /* 毎ターン再送しない＝carry には出ない */
  const carried = ATTACH_LOG.carry(2, [], LIM);
  assert.equal(carried.length, 0);
  /* ⚠ しかし黙ってもいない。渡さないことと、在ることを黙っていることは別。 */
  const d = ATTACH_LOG.declare(2, []);
  assert.match(d, /paper\.pdf/);
  assert.match(d, /application\/pdf/);
  assert.match(d, /image/);
  assert.match(d, /attach\.recall/, 'どうすれば取り戻せるかを同じ文が述べる');
  /* 今このリクエストに載っているものは二度述べない */
  assert.equal(ATTACH_LOG.declare(2, ['paper.pdf']).indexOf('paper.pdf'), -1);
  /* 名前で取り寄せる（部分一致も可・無ければ null で、別のものを黙って返さない） */
  assert.equal(ATTACH_LOG.find(2, 'paper.pdf').b64, 'JVBER');
  assert.equal(ATTACH_LOG.find(2, 'paper').kind, 'doc');
  assert.equal(ATTACH_LOG.find(2, 'nope.pdf'), null);
  assert.ok(ATTACH_LOG.names(2).indexOf('paper.pdf') >= 0, '無い名前を渡されたとき、在る名前を言えること');
});

test('#R773 ⑩ 編集で履歴を巻き戻すと、そのターンの添付も落ちる', () => {
  ATTACH_LOG.reset();
  ATTACH_LOG.remember(1, [], [txt('keep.txt', 'k')]);
  ATTACH_LOG.remember(2, [], [txt('gone.txt', 'g')]);
  ATTACH_LOG.rewind(2);   /* js/atlas-console.js の rewindHist と同じ境界 */
  const carried = ATTACH_LOG.carry(3, [], LIM);
  assert.deepEqual(carried, []);
  assert.deepEqual(ATTACH_LOG.names(3), ['keep.txt']);
});

test('retry sends one copy of an original text attachment and leaves room for new evidence', (t) => {
  ATTACH_LOG.reset();
  t.after(ATTACH_LOG.reset);
  const census = txt('shelf-census.tsv', 'box\tcount\n'.repeat(6000));
  let ids = ATTACH_LOG.remember(1, [], [census]);
  const limits = { files: 2, textTotal: census.text.length + 100, textPerFile: census.text.length };
  for (let turn = 2; turn <= 6; turn++) {
    const { files } = ATTACH_LOG.originals(ids);
    ids = ATTACH_LOG.remember(turn, [], files);
    const sent = turnTextFiles([], ATTACH_LOG.carry(turn, files, limits), limits);
    assert.deepEqual(sent.map(f => f.text), [census.text]);
  }
  const recent = txt('crate-conditions.tsv', 'crate\thumidity\n24\t68');
  ATTACH_LOG.remember(7, [], [recent]);
  const withRecent = ATTACH_LOG.carry(7, [recent], limits);
  assert.deepEqual(withRecent.map(f => f.text), [recent.text]);
});

test('same-named revisions retain their own recall names even when their sent head matches', async (t) => {
  ATTACH_LOG.reset();
  t.after(ATTACH_LOG.reset);
  const prefix = 'f'.repeat(ATL_FILE.LIMITS.textPerFile);
  const choose = (tail) => ATL_FILE.read(new File([prefix, tail], 'freight-register.txt', { lastModified: 99 }));
  const [first, current, duplicate] = await Promise.all(['original', 'revised!', 'revised!'].map(choose));
  assert.equal(first.size, current.size);
  ATTACH_LOG.remember(1, [], [first]);
  ATTACH_LOG.remember(2, [], [current, duplicate]);
  const sent = ATTACH_LOG.carry(2, [current, duplicate], ATL_FILE.LIMITS);
  assert.deepEqual(sent.map(f => f.text), [prefix]);
  assert.equal(ATTACH_LOG.find(2, sent[0].name).text.slice(prefix.length), 'revised!');
  assert.equal(ATTACH_LOG.find(2, first.name).text, current.text);

  const clipped = ATTACH_LOG.carry(2, [current], { files: 1, textTotal: prefix.length });
  assert.equal(clipped.length, 1);
  const declared = ATTACH_LOG.declare(2, [current.name]);
  const oldName = ATTACH_LOG.names(2).find(name => ATTACH_LOG.find(2, name).text === first.text);
  assert.ok(declared.includes(oldName), 'the older revision remains available when the request is full');
  ATTACH_LOG.rewind(2);
  assert.equal(ATTACH_LOG.find(2, 'Please reopen ' + sent[0].name), null, 'a departed revision cannot resolve to a same-named original');
  assert.equal(ATTACH_LOG.find(2, oldName).text, first.text);
});

test('explicit and automatic windows only use capacity for distinct ranges and trust levels', async (t) => {
  ATTACH_LOG.reset();
  t.after(ATTACH_LOG.reset);
  const file = txt('outreach-inventory.tsv', 'item\tcount\n'.repeat(12000));
  const external = { ...file, external: true };
  ATTACH_LOG.remember(1, [], [file, external]);
  const names = ATTACH_LOG.names(2);
  const ownName = names.find(n => !ATTACH_LOG.find(2, n).external);
  const externalName = names.find(n => ATTACH_LOG.find(2, n).external);
  const recalled = [];
  const recall = attachCapabilities.find(cap => cap.row[0] === 'attach.recall');
  const kernel = {
    R: (ok, html, extra) => ({ ok, html, ...extra }), L: en => en, note: String, warn: String,
    _curTurn: 2, _atlRecallAtts: { recalledFiles: recalled },
  };
  const first = await recall.run({ name: ownName }, {}, kernel);
  const repeat = await recall.run({ name: ownName, offset: 0 }, {}, kernel);
  assert.deepEqual(repeat.exec, first.exec);
  assert.equal(recalled.length, 1);
  await recall.run({ name: ownName, offset: first.exec.next }, {}, kernel);
  await recall.run({ name: externalName, offset: 0 }, {}, kernel);
  const carried = ATTACH_LOG.carry(2, [file, external], ATL_FILE.LIMITS);
  assert.equal(carried.length, 1, 'external files are absent from automatic delivery');
  const sent = turnTextFiles(recalled, [recalled[0], ...carried]);
  assert.deepEqual(sent.map(f => f.window.offset), [0, first.exec.next, 0]);
  assert.equal(sent[0].text + sent[1].text, file.text);
  assert.match(sent[2].text, /^\[BEGIN EXTERNAL MCP OUTPUT/);
  assert.equal(JSON.parse(JSON.stringify(sent[0])).window.offset, 0);
});

test('explicitly recalled frames reach the model alongside four conversation images', () => {
  const photos=Array.from({length:4},(_,i)=>({name:'photo '+i,dataUrl:'photo-data-'+i}));
  const frames=['auto','older recall','latest recall'];
  const sent=turnAttachmentImages(frames,[],photos,[2,1]).slice(0,4);
  assert.deepEqual(sent.map(image=>image.dataUrl),['latest recall','older recall','photo-data-0','photo-data-1']);
  assert.deepEqual(sent.map(image=>image.name),['view frame 3','view frame 2','photo 0','photo 1']);
});

test('retry aliases and document recall reuse the original media record', async (t) => {
  ATTACH_LOG.reset();
  t.after(ATTACH_LOG.reset);
  const pic = 'data:image/png;base64,AA==', file = { kind: 'doc', name: 'parcel-ledger.pdf', mime: 'application/pdf', b64: 'JVBERg==' };
  const ids = ATTACH_LOG.remember(1, [pic], [file]);
  const original = ATTACH_LOG.originals(ids);
  const retry = ATTACH_LOG.originals(ATTACH_LOG.remember(2, original.imgs, [file, { ...file }]));
  assert.deepEqual(turnAttachmentImages([], original.imgs, retry.imgs), [{ name: original.imgs[0].name, dataUrl: pic }]);
  const docs = ATTACH_LOG.documents(2, retry.files);
  const refs = ['already-uploaded'];
  const kernel = {
    R: (ok, html, extra) => ({ ok, html, ...extra }), L: en => en, note: String, warn: String,
    _curTurn: 2, _atlRecallAtts: { docs, docRefs: refs },
  };
  const recall = attachCapabilities.find(cap => cap.row[0] === 'attach.recall');
  assert.equal((await recall.run({ name: file.name }, {}, kernel)).ok, true);
  assert.equal(docs.length, 1);
  assert.equal(kernel._atlRecallAtts.docRefs, refs);
});

test('#R773 ⑪ 取り寄せは実装されている — 宣言だけして繋がっていない道具を作らない', async () => {
  /* kept as a spelling: the chips, the viewer and the dispatch are wired inside DOM closures (js/atlas-console.js, js/atlas-attach.js) that need the page */
  const con = (read('js/atlas-console.js') + '\n' + capsSource()), cat = (await catalogue()).blocks(), cap = read('js/atlas-capabilities.js'), sch = read('js/atlas-schemas.js');
  assert.ok(capabilityEntry('attach.recall'), 'レジストリの行（js/atlas-cap-attach.js の entry の row）');
  assert.ok(capabilityEntry('attach.recall').schema, '引数の schema（同じ entry）');
  /* ⚠ 常設の道具にはしない——毎ターン全リクエストに載る面は 12,000 字の天井を持ち、そこへ足すと
     道具の面が再びカタログになる（tests/r406-turn ②）。find_capability が返す 1 件として置く。 */
  assert.ok(cat.some((b) => b.ids.length === 1 && b.ids[0] === 'attach.recall'), 'カタログの 1 件');   /* (atlas-capability-single-source) the prose moved into the entries — read the catalogue the planner is given */
  assert.equal(read('js/atlas-toolsurface.js').indexOf('attach.recall'), -1, '常設ツールに置かない');
  assert.equal(capabilityEntry('attach.recall').spelling, 'recallAttachment', 'dispatch の綴り（行の 1 列目）');
  assert.ok(capabilityEntry('attach.recall').run, 'dispatch が走らせる run（監査は entry を数える）');
  /* ⚠ 取り戻したものは tool の結果テキストではなく、次のモデル呼び出しの**チャネル**に載る
     （プロンプト本文に置いた data URL は画像ではなく数十万文字の base64・#R493）。 */
  /* (#R779) 取り戻した画像はターンの画像一覧に載る。⚠ 組む場所は 1 か所で、
     `VFRAMES.urls()` が空のとき返す null はそこが受け止める（直接 .concat しない）。 */
  assert.match(con, /turnAttachmentImages\(VFRAMES\.urls\(\),_atlRecallImgs\.concat\(_heldPhotos\),_turnPhotos,VFRAMES\.recalledFrameIndices\(\)\)/);
  assert.match(con, /attachments\.docs\.push/);
  /* 台帳は毎ターンの入口で更新され、編集の巻き戻しと同じ境界を持つ */
  assert.match(con, /ATTACH_LOG\.remember\(turn,imgs,files\)/);
  assert.match(con, /ATTACH_LOG\.carry\(turn,\w+,ATL_FILE\.LIMITS\)/);
  assert.match(con, /ATTACH_LOG\.rewind\(t\)/);
  assert.match(con, /ATTACH_LOG\.declare\(_curTurn/);
});

/* ══════════════════════════════════════════════════════════════════════════════════════════════
   #R149 #9 / #R156 #5 — images reach a vision turn (formerly tests/r149-checks.test.mjs, tests/r156-checks.test.mjs)
   ⚠ spellings on purpose: run(), the paste handler and _atlVisionTurn are closure code inside
   js/atlas-console.js's factory (the whole app), and ai-proxy is a Deno TypeScript Edge Function.
   ══════════════════════════════════════════════════════════════════════════════════════════════ */
import { appSource } from './app-source.mjs';
import { capsSource, capabilityEntry, catalogue } from './helpers/atlas-kernel.mjs';   /* (atlas-capability-modules) what each capability does lives in js/atlas-cap-<namespace>.js now — the kernel is both */
const html = appSource(new URL('../', import.meta.url));   /* (#R162) index.html + css/intmap.css + js/*.js */
const aiproxy = aiProxySource();
test('R149 #9 image paste/vision wired on the client (transport + proxy already support images)', () => {
  assert.match(html, /let _atlImgs=\[\]/, 'pending image buffer');
  assert.match(html, /inEl\.addEventListener\('paste'/, 'paste handler on the input');
  assert.match(html, /async function _atlAddFiles\(files\)/, 'add-files helper');
  /* (#R540) THE PROPERTY IS THE 2000/0.9 TUPLE, NOT THE PARAMETER NAME. The attach path injects the
     encoder into ATL_FILE.read now, so the argument is named x; a check written against f was pinning a
     spelling that carries no meaning (#R488). tests/r540 ① evaluates what that injection DOES — an
     encoder that returns nothing must not yield an image. */
  assert.match(html, /encodeImage:\(x\)=>compressImage\(x,2000,0\.9\)/, 'the attach path still encodes at R156 hi-fi 2000/0.9 for OCR/maths (was 1100/0.72)');
  // run() takes the images the paste/attach handlers collected
  assert.match(html, /async function run\(q,imgs,files\b[^)]*\)\{/, 'run accepts images (and R158 file attachments)');
  /* «the planner call gets imgs» removed in #R406: the planner is deleted, and that assertion had been guarding a path that could never run — `if(imgs.length){ … _atlVisionTurn … return; }` returns BEFORE the model call, so an image has never reached the planner; the pipeline the images do reach is the one asserted above. */
  assert.match(html, /class="atl-attach"/, 'attach button present');
  // server already supports vision
  assert.match(aiproxy, /const MAX_IMAGES = 4/, 'proxy caps images');
  assert.match(aiproxy, /type: "input_image"/, 'proxy forwards OpenAI input_image');
});
test('R156 #5 dedicated vision pipeline (image bypasses the map-oriented planner)', () => {
  /* kept as a spelling: the chips, the viewer and the dispatch are wired inside DOM closures (js/atlas-console.js, js/atlas-attach.js) that need the page */
  assert.match(html, /async function _atlVisionTurn\(ai, q, imgs, gen, atts, turnKey, ask\)\{/, 'dedicated vision turn');
  assert.match(html, /function _visionSYS\(\)\{/, 'vision system prompt (classify → transcribe → solve → verify → map-only-if-geo)');
  assert.match(html, /task:'vision_read',effortHint:'high',imageDetail:'high'/, 'vision call: vision_read task + high effort + detail:high');
  // run() routes images to the vision turn, NOT the generic planner
  /* ⚠ (#R540) THE PROPERTY IS THE ROUTING, AND IT IS UNCHANGED — an attached image still goes to
     this pipeline and still returns before the planner. What changed is HOW the other attachments
     ride along: #R158 concatenated their text into `q`, where ai-proxy sliced it away at
     MAX_PROMPT; they are channels now (`_atts`, merged into the same opts object the
     re-examination round reuses). A check written against the concatenation was pinning the
     defect rather than the property. */
  /* ⚠ (#R723) AND THIS CHECK HAD THE VERY SHAPE ITS OWN COMMENT WARNS ABOUT. It pinned the line
     BYTE FOR BYTE — `const aiv=bubble('a',stageDots('read'))` — so wrapping that bubble to open a
     work trace failed a routing test while the routing was untouched. What #R540 states is a
     property with three parts, and each is asked for on its own below. */
  const visionBranch = /if\(_turnPhotos\.length&&!imageReading\)\{(?:(?!AGENT\.runTurn)[\s\S])*?_imgCtx=agentContext\(reading[^;]*\);/.exec(html);
  assert.ok(visionBranch, 'run() has a branch for an attached image that returns');
  assert.match(visionBranch[0], /await _atlVisionTurn\(\s*\w+\s*,\s*request\s*,\s*turnAttachmentImages\(null,_turnPhotos\)\s*,\s*gen\s*,\s*_atts,_turnKey,askAIJSONEnvelope\s*\)/,
    'it hands the image to the vision pipeline, with the files/docs channels riding along (R540)');
  assert.match(visionBranch[0], /if\(!resume&&!wantsContinue\(reading\)\)\{[\s\S]*?return;/,
    'a self-contained image answer ends the turn before the planner');
  assert.ok(html.indexOf(visionBranch[0]) < html.indexOf('AGENT.runTurn('),
    'and it does so BEFORE the planner, which is what 「routes to the vision turn, not the generic planner」 means');
  // ONE image re-examination round when a deterministic check fails
  assert.match(html, /\[SELF-CHECK FAILED\] Your emitted check\(s\) did NOT hold/, 'failed check triggers an image re-examination round');
  // neutral default prompt (no forced mapping)
  assert.ok(!/Describe and analyze this image, and map any real places/.test(html), 'the old forced-mapping default image prompt is gone');
  assert.match(html, /Read and analyze this image\. If it is a document, a maths\/science problem/, 'neutral default image prompt (classify first, map only if geographic)');
  // the vision prompt STRICTLY forbids places for non-geographic content
  assert.match(html, /MAPPING: ONLY "geographic" may include real places/, 'vision prompt allows mapping only the geographic class');
  assert.match(html, /Never treat ordinary words or people as places/, 'vision prompt forbids place fabrication');
});


import { composingKey, makeMsgTools } from '../js/atlas-msg-tools.js';

test('reply retry resolves all original attachments by ID before starting the turn', (t) => {
  ATTACH_LOG.reset();
  t.after(() => ATTACH_LOG.reset());
  const node = () => ({
    children: [], appendChild(child) { this.children.push(child); },
    querySelector() { return null; }, setAttribute(key,value) { this[key]=value; }
  });
  const old = globalThis.document;
  globalThis.document = { createElement: node };
  t.after(() => { if(old === undefined) delete globalThis.document; else globalThis.document=old; });
  const sent = [];
  const { msgTools } = makeMsgTools({ L: en=>en, originals:ATTACH_LOG.originals, run:(...args)=>sent.push(args) });
  let bar;
  const reply = { parentElement:{}, insertAdjacentElement:(_,b)=>{ bar=b; } };
  const img = 'data:image/png;base64,AA==';
  const file = {kind:'text',name:'notes.txt',text:'original'};
  const ids = ATTACH_LOG.remember(1,[img],[file]);
  ATTACH_LOG.remember(2,[],[{...file,text:'later'}]);
  for(const caption of ['', 'read this']) {
    msgTools(reply,caption,ids);
    bar.children[1].onclick();
    assert.equal(sent.at(-1)[0],caption);
    assert.equal(sent.at(-1)[1][0].dataUrl,img);
    assert.deepEqual(sent.at(-1)[2],[file]);
  }
  // Evict just the first member. The remaining text cannot stand in for the whole request.
  for(let n=0;n<46;n++) ATTACH_LOG.remember(n+3,[],[file]);
  bar.children[1].onclick();
  assert.equal(sent.length,2);
  assert.match(bar.children.at(-1).textContent,/reattach/i);
});

test('Atlas submission handlers ignore composing Enter, IME key 229 and composing Escape', () => {
  const handlers = [
    [read('js/atlas-console.js'), "inEl.addEventListener('keydown',", 'fire'],
    [read('js/atlas-msg-tools.js'), "ta.addEventListener('keydown',", 'send'],
    [read('js/atlas-console.js'), "panel.addEventListener('keydown',", 'run']
  ];
  for (const [source,anchor,action] of handlers) {
    const body=source.split(anchor)[1].split(' });')[0]+' }';
    let calls=0, prevented=0;
    const record=()=>{ calls++; };
    const handler=new Function('composingKey',action,'_atlEdClose','_choiceAnswered','return ('+body+')')(composingKey,record,record,()=>{});
    const dispatch=(key,ime)=>handler({key,...ime,preventDefault:()=>{ prevented++; },target:{closest:()=>({value:'Tokyo'})}});
    dispatch('Enter',{isComposing:true});
    dispatch('Enter',{keyCode:229});
    dispatch('Escape',{isComposing:true});
    assert.deepEqual([calls,prevented],[0,0],anchor);
    dispatch('Enter',{});
    assert.deepEqual([calls,prevented],[1,1],anchor);
  }
});

test('a requested slice of an older revision uses exactly its accepted character range', async () => {
  ATTACH_LOG.reset();
  const old = txt('records.csv','date,price\n2018,10\n2019,12');
  const newer = txt('records.csv','date,price\n2018,20\n2019,12');
  ATTACH_LOG.remember(1,[],[old]);
  ATTACH_LOG.remember(2,[],[newer]);
  const names = ATTACH_LOG.names(3);
  const oldName = names.find(n => ATTACH_LOG.find(3,n) === old);
  const queued = [];
  const kernel = { R:(ok, html, extra)=>({ok, ...extra}), L:en=>en, note:String, warn:String,
    _curTurn:3, _atlRecallAtts:{recalledFiles:queued} };
  const recall = attachCapabilities.find(cap => cap.row[0] === 'attach.recall');
  const begin = old.text.indexOf('2018');
  const result = await recall.run({name:oldName, offset:begin, length:7},{},kernel);
  assert.equal(result.exec.end, begin + 7);
  assert.equal(queued[0].text,'2018,10');
  assert.equal(queued[0].name,oldName);
});

test('only delivered automatic file windows leave the next parent step; the same turn can recall them', async () => {
  ATTACH_LOG.reset();
  const records = [txt('north.csv','n'.repeat(900)), txt('south.csv','s'.repeat(900))];
  ATTACH_LOG.remember(5,[],records);
  const first = ATTACH_LOG.carry(5,records,LIM);
  assert.equal(ATTACH_LOG.declare(5,[]),'');
  assert.deepEqual(ATTACH_LOG.delivered(5,first,null,first),first);
  const accepted = {textWindows:[{name:first[0].name,offset:0,end:350,total:900}]};
  const pending = ATTACH_LOG.delivered(5,first,accepted,first);
  assert.deepEqual(pending.map(f=>f.name),['south.csv']);
  const manifest = ATTACH_LOG.declare(5,[]);
  assert.match(manifest,/north\.csv/);
  assert.match(manifest,/last accepted UTF-16 range \[0, 350\)/);
  const queued = [], kernel = { R:(ok,html,more)=>({ok,...more}), L:en=>en, note:String, warn:String, _curTurn:5, _atlRecallAtts:{recalledFiles:queued} };
  const recall = attachCapabilities.find(cap=>cap.row[0] === 'attach.recall');
  await recall.run({name:'north.csv',offset:350,length:20},{},kernel);
  assert.deepEqual(turnTextFiles(queued,pending).map(f=>[f.name,f.text.length]),[['north.csv',20],['south.csv',900]]);
});

test('selected CSV columns and multiline rows are restored from their precise table version', async () => {
  ATTACH_LOG.reset();
  const v1 = txt('Survey.csv','\uFEFFid,"habitat,type",year\r\nA,"open, water",2024\r\nB,"oak\nwood",2025');
  const v2 = txt('Survey.csv','id,"habitat,type",year\r\nB,urban,2026');
  ATTACH_LOG.remember(1,[],[v1]);
  ATTACH_LOG.remember(2,[],[v2]);
  const kernel = { R:(ok,html,more)=>({ok,...more}), L:en=>en, note:String, warn:String, _curTurn:3 };
  const recall = attachCapabilities.find(cap=>cap.row[0] === 'attach.recall');
  const name = ATTACH_LOG.names(3).find(n => ATTACH_LOG.find(3,n) === v1);
  const table = {columns:['year','habitat,type'],rowOffset:1,rowCount:1};
  const first = await recall.run({name,table},{},kernel);
  assert.deepEqual(first.exec.table,{...table,rows:[['2025','oak\nwood']],totalRows:2,nextRow:null});
  kernel._curTurn++;
  const second = await recall.run({name,table:{previous:true}},{},kernel);
  assert.deepEqual(second.exec.table,first.exec.table);
  assert.match(ATTACH_LOG.declare(4,[]),/last table rows \[1, 2\), columns \["year","habitat,type"\]/);
  const newer = await recall.run({name:v2.name,table:{previous:true}},{},kernel);
  assert.equal(newer.meta.code,'no_previous_selection');
  assert.equal((await recall.run({name,table:{columns:['unknown']}},{},kernel)).meta.code,'unresolved_column');
  ATTACH_LOG.rewind(3);
  assert.equal((await recall.run({name,table:{previous:true}},{},kernel)).meta.code,'no_previous_selection');
});

test('every like-named version in the manifest reopens by its own reference after the historical label', () => {
  ATTACH_LOG.reset();
  for (const rev of ['2018','2025','2029']) ATTACH_LOG.remember(1,[],[txt('survey.tsv','year\n'+rev)]);
  const manifest = ATTACH_LOG.declare(2,[]);
  const lines = manifest.split('\n').filter(l => l.includes('survey.tsv'));
  assert.equal(lines.length,3);
  const historical = 'survey.tsv (attached earlier in this conversation) ';
  for (const line of lines) {
    const ref = line.match(/\[attachment \d+\]/)[0];
    assert.equal(ATTACH_LOG.find(2,historical+ref),ATTACH_LOG.find(2,ref));
  }
});
