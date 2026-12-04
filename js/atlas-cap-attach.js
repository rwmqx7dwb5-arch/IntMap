/* ============================================================================
 *  IntMap · Atlas capabilities — the `attach.*` namespace   (js/atlas-cap-attach.js)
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
import { str, int, list, bool } from './atlas-caps.js';
import { ATTACH_LOG } from './atlas-file-view.js';
import { ATL_FILE } from './atlas-attach.js';
import { R, note, warn } from './atlas-legacy-result.js';   /* (atlas-result-module) the capability reply and its two sentences, imported rather than handed in as K.R / K.note / K.warn */

const requestedLength = Symbol('requested UTF-16 length');

function recallTextWindow(rec, name, offset, queued, length, limits = ATL_FILE.LIMITS) {
  const start = ATTACH_LOG.page(rec, offset, 1).offset;
  const ref = ATTACH_LOG.mark(rec, { text: '' }, start);
  const wanted = Math.min(length > 0 ? length : limits.textPerFile, limits.textPerFile, rec.text.length - start);
  const alreadyQueued = queued.find(f => f.window.offset === start && (f[requestedLength] === wanted || f.window.length >= wanted) && ATTACH_LOG.sameOrigin(f, ref));
  if (alreadyQueued) {
    const { offset, length, total } = alreadyQueued.window;
    const next = offset + length;
    return { offset, next, total, more: next < total, queued: true };
  }
  const remaining = limits.textTotal - queued.reduce((n, f) => n + f.text.length, 0);
  const max = Math.min(limits.textPerFile, remaining);
  const wrapper = ATTACH_LOG.wrap(rec, '');
  const prefix = wrapper ? wrapper.indexOf('\n') + 1 : 0;
  const page = ATTACH_LOG.page(rec, start, Math.max(1, Math.min(wanted, max - wrapper.length)));
  if (!page.text || queued.length >= limits.files || max <= wrapper.length) {
    return { offset: page.offset, next: page.offset, total: page.total, more: page.offset < page.total };
  }
  queued.push(ATTACH_LOG.mark(rec, {
    [requestedLength]: wanted, name, text: ATTACH_LOG.wrap(rec, page.text), truncated: page.more || !!rec.truncated,
    window: { offset: page.offset, length: page.text.length, total: page.total, prefix },
  }, page.offset));
  return { offset: page.offset, next: page.next, total: page.total, more: page.more, queued: true };
}

// A projected table travels as a structured tool result. Its source offsets are data rows
// (excluding the header); UTF-16 offsets on raw attachment windows never describe a projection.
async function readTableWindow(rec, selection) {
  const { GEO_IMPORT } = await import('./geo-import.js');
  const delimiter = GEO_IMPORT.pickDelimiter(rec.text)?.delim
    || (/\.tsv$/i.test(rec.name) ? '\t' : /\.csv$/i.test(rec.name) ? ',' : null);
  if (!delimiter) return { error:'not_delimited' };
  const rowOffset = selection.rowOffset ?? 0, requested = selection.rowCount ?? Infinity;
  let header, indices, columns, error, totalRows = 0, chars = 0, full = false;
  const rows = [];
  GEO_IMPORT.parseDelimited(rec.text.replace(/^\uFEFF/, ''), delimiter, row => {
    if (!header) {
      header = row;
      columns = selection.columns?.length ? selection.columns : header;
      if (selection.columns?.length) {
        indices = columns.map(col => header.indexOf(col));
        if (indices.some((i, n) => i < 0 || header.lastIndexOf(columns[n]) !== i)) error = 'unresolved_column';
      } else indices = header.map((_, i) => i);
      chars = JSON.stringify(columns).length;
      return;
    }
    const i = totalRows++;
    if (error || full || i < rowOffset || rows.length >= requested) return;
    const values = indices.map(index => row[index] ?? null);
    chars += JSON.stringify(values).length + 1;
    if (chars > ATL_FILE.LIMITS.textPerFile) { full = true; return; }
    rows.push(values);
  });
  if (!header || error || (full && !rows.length)) return {error:error || (full ? 'row_too_large' : 'empty_table')};
  const end = rowOffset + rows.length;
  return { columns, rows, rowOffset, rowCount:rows.length, totalRows, nextRow:end < totalRows ? end : null };
}

export function turnTextFiles(recalled, automatic, limits = ATL_FILE.LIMITS) {
  const files = [];
  let used = 0;
  for (const f of recalled.concat(automatic)) {
    if (files.length >= limits.files || used >= limits.textTotal) break;
    const text = f.text.slice(0, Math.min(limits.textPerFile, limits.textTotal - used));
    // A queued recall carries its exact requested range and may be wrapped as external data.
    // A fresh upload may still use the remaining room as a smaller first window.
    if (!text || (f.window && f[requestedLength] !== undefined && text.length < f.text.length)) continue;
    const window = f.window && { ...f.window, length: Math.min(f.window.length, text.length - f.window.prefix) };
    const file = { ...f, text, ...(window && {window}), truncated: f.truncated || text.length < f.text.length };
    if (files.some(existing => ATTACH_LOG.covers(existing, file, text.length))) continue;
    files.push(file);
    used += text.length;
  }
  return files;
}

export function turnAttachmentImages(frames, recalled, current = [], priorityFrameIndices = []) {
  const namedFrames = (frames || []).map((dataUrl, index) => ({ dataUrl, name: 'view frame ' + (index + 1) }));
  const photos = new Map();
  for (const photo of [...(recalled || []), ...current]) photos.set(photo.name, { dataUrl: photo.dataUrl, name: photo.name });
  const priority = new Set(priorityFrameIndices.map(index => namedFrames[index]).filter(Boolean));
  const images = [...priority, ...photos.values(), ...namedFrames.filter(frame => !priority.has(frame))];
  return images.length ? images : null;
}

export default [
  /* ⚠ (#R773) 添付は会話に属する。読者が前のターンで付けた画像や PDF は、費用（1 件 8 MB）の
     ため毎ターンは載せない——在ることだけを述べ、要ると Atlas が決めたときにこれが**次の一手の
     目の前へ戻す**。地図も設定も触らないので observer は 'none'、writes は空、risk は 'read'。 */
  /* ⚠⚠ (#R783) COLUMN 9 IS EMPTY, AND IT HAS TO BE. It said 'text', and `hasTarget('text')`
     accepts query/text/question/value/place/term — this capability's only argument is `name`
     (js/atlas-schemas.js), so the one call its own schema declares sufficient could not satisfy
     its own target: every `run_capability{id:'attach.recall',args:{name:'paper.pdf'}}` answered
     `needs_input` 「使用する値を教えてください」 and the recall #R773 implemented never once
     reached the dispatch. ⚠ THE FIX IS NOT A WIDER `hasTarget` — adding `name` to the text list
     would loosen what «the reader gave me something to work on» means for every other capability
     that targets text. What refuses an argument-less call is `required:['name']` in
     js/atlas-schemas.js, enforced on what Atlas sends by js/atlas-toolsurface.js, exactly as for
     data.coverage above (#R760). tests/atlas-capabilities-checks.test.mjs #R783 ①/② measure
     both halves of that for all 145 rows rather than for these two. */
  /* ⚠ (#R801) WHAT LEAVES, TO WHOM: a file the reader attached in an EARLIER turn, back into
     the MODEL's next input — column 8 'none' (it only reaches the model that already holds the conversation) (js/atlas-executor.js 4b). */
  {
    row: ['attach.recall',              'recallAttachment','recall_attachment,recallFile,reopenAttachment',               'dialog',  'none',    '',                       'explanation',         'read',    'none'    ,'',        '', 'external'],
    ui: { none: '2026-11-16' },
    /* (#R773) 取り寄せるものは名前で指す。名前は [ATTACHED EARLIER…] が述べたもので、無ければ
       その一覧が返る（存在しない名前に対して黙って別のものを返さない）。
       (#R790) `offset` は任意——長いテキストの続きを読むときだけ、前回の応答が返した
       `next` をそのまま渡す。省略すれば先頭の窓（画像・PDF は無関係、この欄は無視される）。 */
    doc: [
      { in: 'attach.recall', text: 'BRING BACK A FILE THE READER ATTACHED EARLIER IN THIS CONVERSATION, OR READ FURTHER INTO A LONG TEXT ATTACHMENT: {"type":"recallAttachment","name":str,"offset"?:int,"length"?:int,"table"?:{columns?:string[],rowOffset?:int,rowCount?:int,previous?:boolean}}. For a delimited table (CSV/TSV), table returns the selected columns and zero-based data rows directly; table.previous restores the last selection of this exact version. The [ATTACHED EARLIER IN THIS CONVERSATION] block in your prompt lists what is there, by name and kind; pass that name. For text, offset and optional length select a particular UTF-16 range of that version. The file is put in front of you on your NEXT step — an image through the same channel your own captures use, a PDF as a document, text through the attachment channel. A TEXT ATTACHMENT LONGER THAN WHAT IS SENT AUTOMATICALLY IS NOT LOST, IT IS WINDOWED: the tool result tells you `total` (the file\'s full length in characters), `offset`/`next` (what you now have), and `more` (whether anything follows). The next model input includes an ATTACHMENT RECEIPT from the server naming the accepted range and its actual `next`; use that cursor when present. If `more` is true, call this again with the SAME name and `offset` set to the `next` you were given, and repeat until `more` is false — that is how you read the rest of a file too long for one turn. Images and PDFs are held back entirely until recalled (no windowing — they arrive whole), because re-sending megabytes every turn would charge the reader for a file they attached once. NEVER TELL THE READER YOU CANNOT SEE A FILE, OR THE REST OF ONE, THAT THIS BLOCK OR A PRIOR WINDOW NAMES — recall the next window and then answer. A name that matches nothing is REFUSED with the list of what is actually there.\n' },
    ],
    catalogueSilent: '2026-09-18',   /* ㉓'s ledger (#R802, measured that day): its `doc` does not yet name its own subject in both en and jp — delete this line when it does */
    schema: () => ({ type: 'object', properties: { name: str(), offset: int(0), length: int(1),
      table: { type:'object', properties:{ columns:list(str(),1), rowOffset:int(0), rowCount:int(1), previous:bool() } } }, required: ['name'] }),
    async run(a, dctx, K) { const L = K.L;
      const rec = await ATTACH_LOG.openNamed(K._curTurn, a && a.name);
      if (!rec) {
        const names = ATTACH_LOG.names(K._curTurn);
        return R(false, warn(IntMapSafe.html(L('No attachment called that. In this conversation: ' + (names.join(', ') || 'none'), 'その名前の添付はありません。この会話にあるのは: ' + (names.join('、') || 'なし'), 'Kein Anhang mit diesem Namen. In diesem Gespräch: ' + (names.join(', ') || 'keine'), 'Вложения с таким именем нет. В этом разговоре: ' + (names.join(', ') || 'нет'), 'No hay ningún adjunto con ese nombre. En esta conversación: ' + (names.join(', ') || 'ninguno')))));
      }
      const attachments = K._atlRecallAtts;
      const name = ATTACH_LOG.label(rec, K._curTurn);
      const exec = { recalled: name, kind: rec.kind };
      if (a.table) {
        const previous = a.table.previous && ATTACH_LOG.lastSelection(K._curTurn, rec);
        const selection = { ...previous, ...a.table };
        if (previous?.allColumns && !a.table.columns) delete selection.columns;
        const table = rec.kind !== 'text' ? {error:'not_text'} : a.table.previous && !previous
          ? {error:'no_previous_selection'} : await readTableWindow(rec, selection);
        if (table.error) return R(false, warn(L('This table selection could not be read.', '指定した表の範囲を読み取れませんでした。')),
          { exec, meta:{code:table.error} });
        ATTACH_LOG.noteSelection(K._curTurn, rec, {columns:table.columns,allColumns:!selection.columns,rowOffset:table.rowOffset,rowCount:table.rowCount});
        return R(true, note(L('Table selection read: ', '表から指定範囲を読み取りました: ') + IntMapSafe.html(name)), { exec:{...exec,table} });
      }
      if (rec.kind === 'image') {
        if (!K._atlRecallImgs.some((img) => img.name === rec.name)) K._atlRecallImgs.push(rec);
      } else if (!attachments) {
        return R(false, warn(L('Attachment delivery is unavailable.', '添付を送信できません。')), { meta: { code: 'attachment_unavailable' } });
      } else if (rec.kind === 'doc') {
        const [doc] = ATTACH_LOG.documents(K._curTurn, [rec]);
        if (!attachments.docs.some(d => ATTACH_LOG.sameOrigin(d, doc))) {
          attachments.docs.push(doc);
          delete attachments.docRefs;
        }
      } else {
        const pg = recallTextWindow(rec, name, a && a.offset, attachments.recalledFiles, a && a.length);
        Object.assign(exec, { offset: pg.offset, end: pg.next, next: pg.more ? pg.next : null, total: pg.total, more: pg.more });
        if (!pg.queued && pg.more) return R(false, warn(L('This step has no room for another text window.', 'この手順には追加のテキスト区間を送る枠がありません。')), { exec, meta: { code: 'attachment_window_full' } });
      }
      return R(true, note(IntMapSafe.html(L('Attachment requested: ' + name, '添付を取り寄せました: ' + name, name + ' wurde zurückgeholt — beim nächsten Schritt liegt es vor dir.', 'Вложение ' + name + ' возвращено — оно перед вами на следующем шаге.', 'Se recuperó ' + name + ' — lo tendrás delante en el siguiente paso.'))), { exec });
    },
  },
];
