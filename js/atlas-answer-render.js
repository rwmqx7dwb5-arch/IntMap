/* ============================================================================
 *  IntMap · ATLAS — DRAWING A STRUCTURED ANSWER  (#R350)
 * ----------------------------------------------------------------------------
 *  ⚠ EVERY LINK ON THE SCREEN IS BUILT HERE, FROM THE REGISTRY, AND FROM NOWHERE ELSE.
 *
 *  The old path rendered the model's prose through `mdMini()`, which linkifies markdown links AND
 *  bare URLs — so a URL the model invented became a real, clickable anchor in the reader's answer.
 *  This renderer takes the same prose and NEUTRALISES every URL-shaped run in it before the markdown
 *  pass (`stripModelUrls`), then attaches the citations itself from the evidence records the claims
 *  name. A model-written URL therefore cannot be a link even if the audit somehow let it through:
 *  there are two independent stops, and this is the second one.
 *
 *  ⚠ THE HEADING 「Web検証済みソース」 IS A CLAIM ABOUT PROVENANCE. Only records whose origin is
 *  `hosted_web` reach it — and js/atlas-evidence.js only admits those when the hosted search actually
 *  ran for THIS call and the annotation is stamped with this call's id. Everything IntMap fetched
 *  itself is filed under the ordinary 「Sources」 heading, because that is what it is.
 *
 *  It renders; it does not judge — and as of #R472 nothing else does either. The banner
 *  「裏付けを確認できなかった記述は、この回答から取り除きました」 used to stand here because code had
 *  just deleted those statements; it is gone with the deleting (js/atlas-answer-pipeline.js). The
 *  audit's findings go to Atlas instead. What still protects the reader from an invented URL is
 *  right here and unchanged: `stripModelUrls()` on every rendered field, and citation pills built
 *  ONLY from records the registry holds.
 * ==========================================================================*/

import { makeAtlasEvidence } from './atlas-evidence.js';
import { makeAtlasAnswerContract } from './atlas-answer-contract.js';
/* (safe-output-single-module) the ONE output encoder — js/safe-html.js publishes globalThis.IntMapSafe
   (window.IntMapSafe in the browser) when imported, in Node as in the app. */
import './safe-html.js';

export function makeAtlasAnswerRender() {
  return (function () {
  const { renderedTexts } = makeAtlasAnswerContract();


  /* Neutralise anything URL-shaped so the markdown pass cannot turn it into an anchor. A markdown
     link keeps its LABEL (the readable half); a bare URL is reduced to its host in plain text. */
  function stripModelUrls(text) {
    return String(text == null ? '' : text)
      .replace(/\[([^\]\n]{1,160})\]\(\s*https?:\/\/[^)\s]{1,400}\s*\)/gi, '$1')
      .replace(/<\s*(https?:\/\/[^>\s]{1,400})\s*>/gi, (m, u) => hostOf(u))
      .replace(/https?:\/\/[^\s<)"'）】]{2,400}/gi, (u) => hostOf(u))
      .replace(/(^|[^\w@/])www\.([a-z0-9-]+\.[a-z]{2,})(\/[^\s<)"']*)?/gi, (m, pre, h) => pre + h);
  }
  function hostOf(u) { try { return new URL(String(u)).hostname.replace(/^www\./, ''); } catch (_) { return ''; } }

  /* ── (#R802) A HEADING IS A FIELD, AND A FIELD IS ITS OWN ONLY SOURCE OF TRUTH ─────────────────
     Observed in production (build 2026-09-18-R783, 「南極大陸の1人あたりGDP」): every heading of the
     answer was drawn TWICE — 「条約上の位置 / 条約上の位置」, in all three sections — because the
     section's heading reached the reader by two routes at once. `section.heading` is a field of the
     answer contract, and the prose FORMAT rules the same call carries (js/atlas-console.js) tell the
     model «EACH section started by a "## " heading on its OWN line»; so the model wrote the heading
     into the field AND as the first line of the section's first block, and this renderer drew both.

     ⚠ THE DE-DUPLICATION IS HERE, NOT IN THE PROMPT. Softening the instruction would fix this one
     answer and nothing else: the next model that restates its heading anyway — or the same one on a
     turn where the prose rules matter more — would put the reader back in front of two identical
     lines. The side that does not depend on the model having obeyed is this one.

     ⚠ IT DROPS AN EXACT RESTATEMENT AND NOTHING ELSE. The block's first line must itself BE a
     heading (an ATX `## ` run, or a whole line of bold, which the markdown pass also draws as a
     heading — js/atlas-markdown.js RE_LEAD), and its text must EQUAL the field's once the heading
     marks, the surrounding space and a trailing colon are off. A DIFFERENT heading in that position
     is a sub-heading of the section, not a duplicate, and both survive. A field-less section whose
     block carries the only heading keeps it, because there is nothing there to be a duplicate OF. */
  const RE_ATX_LINE  = /^[ \t]{0,3}#{1,6}[ \t]+\S/;
  const RE_BOLD_LINE = /^[ \t]{0,3}\*\*[^*\n]+\*\*[ \t]*[:：]?[ \t]*$/;

  /** A heading reduced to the words in it: heading marks, space (`.trim()` covers U+3000) and a
      trailing colon are typography, not identity. Two headings are the same heading when these match. */
  function headingKey(text) {
    let s = String(text == null ? '' : text).trim();
    s = s.replace(/^#{1,6}[ \t]+/, '').replace(/[ \t]*#+$/, '');
    const b = /^\*\*([\s\S]*?)\*\*$/.exec(s);
    if (b && b[1].indexOf('**') < 0) s = b[1];
    return s.replace(/\s*[:：]+$/, '').trim();
  }

  /** `body` with its opening line removed iff that line is a heading restating `heading`. */
  function dropRestatedHeading(body, heading) {
    const key = headingKey(heading);
    if (!key) return body;
    const lines = String(body == null ? '' : body).split(/\r?\n/);
    let i = 0;
    while (i < lines.length && !lines[i].trim()) i++;
    if (i >= lines.length) return body;
    const line = lines[i];
    if (!RE_ATX_LINE.test(line) && !RE_BOLD_LINE.test(line)) return body;
    if (headingKey(line) !== key) return body;
    lines.splice(i, 1);
    return lines.join('\n');
  }

  /* ⚠ (#R802) EMPHASIS OVER THE WHOLE OF A FIELD EMPHASISES NOTHING, AND IS READ AS A HEADING.
     Same production answer: the direct answer — a 50-character declarative sentence — was drawn as
     `<h4 class="atl-h atl-h4 atl-hb">`. `atl-hb` is only reachable through js/atlas-markdown.js's
     RE_LEAD, which reads a line that is nothing but a bold run as an author-written section lead;
     the model had wrapped the entire sentence in `**…**` because the format rules ask it to bold
     «the pivotal term or figure». Bold marks one part of a text against the rest, so a wrapper
     around ALL of a single-statement field marks nothing — and `directAnswer.text` is a statement by
     contract, never a label. Unwrapping it restores the sentence; every other emphasis, including a
     bold line inside a multi-line block, is untouched and still becomes a lead where it belongs. */
  function unwrapWholeEmphasis(text) {
    const t = String(text == null ? '' : text).trim();
    const m = /^\*\*([\s\S]+?)\*\*[ \t]*[:：]?$/.exec(t);
    if (!m || m[1].indexOf('**') >= 0) return text;
    return m[1];
  }

  /** The whole answer as plain text — what the prose↔map reconciliation and the tests read. */
  function answerPlainText(env) {
    return renderedTexts(env).map((t) => t.text).join('\n\n');
  }

  /**
   * renderAnswer(env, registry, ui) -> HTML string
   * ui = { L, esc, mdMini, linkCards }  — the same four the rest of the Atlas reply pipeline uses.
   */
  function renderAnswer(env, registry, ui) {
    const L = ui.L, esc = ui.esc, mdMini = ui.mdMini, linkCards = ui.linkCards;
    if (!env || !env.answer) return '';
    /* js/atlas-reply.js mdMini takes the prose transform as its second argument and says so (`withProseTransform` is itself); a renderer that does not is handed the transformed text */
    const drawMarkdown = (text) => mdMini.withProseTransform ? mdMini(text, stripModelUrls) : mdMini(stripModelUrls(text));

    /* ── citation numbering: first reference order, so [1] is the first source the reader meets ── */
    const num = new Map();
    const order = [];
    const addSource = (r) => {
      if (!num.has(r.id)) { num.set(r.id, order.length + 1); order.push(r); }
      return num.get(r.id);
    };
    const cite = (block, index, range) => {
      const bindings = env.audit?.citationQuality?.bindings;
      const binding = bindings?.[index];
      const admitted = bindings ? new Set(binding?.text === block.text ? range?.ids ?? binding.evidenceIds : []) : null;
      const marks = [];
      (block.claimIds || []).forEach((cid) => {
        const c = (env.claims || []).find((x) => x.id === cid);
        if (!c) return;
        (c.evidenceIds || []).forEach((eid) => {
          const r = registry.get(eid);
          if (!r) return;
          const n = addSource(r);
          if ((!admitted || admitted.has(r.id)) && marks.indexOf(n) < 0) marks.push(n);
        });
      });
      if (!marks.length) return '';
      /* ⚠ (#R494) [1][2][3] IS THREE PILLS OF NOISE FOR ONE ACT OF CITING. A sentence backed by three
         records rendered three separate rounded chips with a gap between each, and a paragraph with
         two such sentences read as a scatter of numbers. They are ONE pill now — one background, one
         outline, hairlines between the numbers — which is a citation cluster in the typographic sense
         and costs nothing: every number is still its own anchor to its own source, so nothing that was
         reachable before became unreachable. A single mark keeps the plain pill it always had. */
      const pills = marks.sort((a, b) => a - b).map((n) => {
        const r = order[n - 1];
        const evidenceText = range?.text ?? (binding?.text === block.text
          ? [...new Set(binding.occurrences?.filter((part) => part.evidenceId === r.id).map((part) => part.text))].join('\n')
          : '');
        const label = esc([r.publisher || r.host || r.title, evidenceText].filter(Boolean).join('\n'));
        /* ⚠ (atlas-gpt6-models) THE PILL SAYS WHO, NOT A NUMBER. The source cards under the answer carry no
           numbers, so 「1」 pointed at nothing the reader could see — an answer resting on one record printed
           a row of bare 「1」s after every paragraph (reported 2026-11-16, an answer about Czech public-media
           funding). The pill now shows the publisher's short name; the full name stays in the tooltip and
           the number stays on the element, so every pill is still its own anchor to its own source. */
        const short = esc(citeName(r));
        /* ⚠ A RECORD WITH NO URL IS STILL A CITATION. IntMap's own measured data (country statistics,
           a displayed layer's live value, a computed figure) has no page to open, and rendering it as
           nothing would make a figure look unsourced precisely when its source is the most solid one
           available. It gets the same number, as a pill that does not pretend to be a link. */
        /* ⚠ (#R801) THE SAME SCHEME GUARD EVERY OTHER href IN THE APP GOES THROUGH — IntMapSafe.url
           (js/safe-html.js), http(s)/mailto/tel only. `finalUrl` is already http(s) at intake
           (js/atlas-evidence.js canonicalizeUrl refuses any other scheme), so the guard here is the
           sink's own copy of that fact rather than a new judgment. (safe-output-single-module) The guard
           is imported now, so it runs in the node checks too — it used to be skipped where there was no window. */
        const safeHref = r.finalUrl ? globalThis.IntMapSafe.url(r.finalUrl) : '';
        return safeHref
          ? '<a class="atl-cite" href="' + esc(safeHref) + '" target="_blank" rel="noopener" title="' + label + '" data-n="' + Number(n) + '">' + short + '</a>'
          : '<span class="atl-cite atl-cite-data" title="' + label + '" data-n="' + Number(n) + '">' + short + '</span>';
      }).join('');
      return marks.length > 1 ? '<span class="atl-cites">' + pills + '</span>' : pills;
    };
    const drawCited = (block, index, markdown) => {
      const binding = env.audit?.citationQuality?.bindings?.[index];
      const occurrences = binding?.text === block.text ? binding.occurrences || [] : [];
      if (!occurrences.some(({ text }) => text !== block.text)) return drawMarkdown(markdown) + cite(block, index);
      const at = new Map();
      const fallback = new Set(binding.evidenceIds);
      for (const { start, end, text, evidenceId } of occurrences) {
        const locate = markdown === block.text && markdown.slice(start, end) === text ? start : markdown.indexOf(text);
        if (locate < 0 || markdown !== block.text && markdown.indexOf(text, locate + 1) >= 0) continue;
        const cursor = locate + text.length;
        const entry = at.get(cursor) || { text, ids: new Set() };
        entry.ids.add(evidenceId);
        at.set(cursor, entry);
        fallback.delete(evidenceId);
      }
      let token = 'INTMAPCITATIONPLACE';
      while (markdown.includes(token)) token += 'X';
      const markers = [];
      let marked = '', cursor = 0;
      for (const [end, range] of [...at.entries()].sort((a, b) => a[0] - b[0])) {
        const marker = token + markers.length + 'END';
        marked += markdown.slice(cursor, end) + ' ' + marker;
        cursor = end;
        markers.push({ marker, html: cite(block, index, range), ids: range.ids });
      }
      /* mdMini hands back a markup object, and the pills are placed into its text — read it as the string it is (calling
         .includes on the object threw, so every answer whose citations bind to a clause failed to render) */
      let rendered = String(drawMarkdown(marked + markdown.slice(cursor)));
      for (const m of markers) {
        if (rendered.includes(m.marker)) rendered = rendered.replace(m.marker, () => m.html);
        else for (const id of m.ids) fallback.add(id);
      }
      return rendered + (fallback.size ? cite(block, index, { ids: fallback }) : '');
    };

    let html = '';

    const da = env.answer.directAnswer || { text: '', claimIds: [] };
    if (String(da.text || '').trim()) {
      html += '<div class="atl-lead">' + drawCited(da, 0, unwrapWholeEmphasis(da.text)) + '</div>';
    }

    let partIndex = 0;
    (env.answer.sections || []).forEach((s) => {
      const headText = s.heading ? stripModelUrls(s.heading) : '';
      if (s.heading) html += mdMini('## ' + headText);
      let firstBlock = true;
      (s.blocks || []).forEach((b) => {
        partIndex++;
        let body = b.text || '';
        if (!body.trim()) return;
        if (firstBlock) { body = dropRestatedHeading(body, headText); firstBlock = false; }
        if (!body.trim()) return;
        /* a bullet list keeps its own nesting: indentation and a wrapped continuation line survive, and
           only a line with no marker at all (a bare list of items) is given one */
        const ls = body.split(/\r?\n/).filter((l) => l.trim());
        const marked = ls.some((l) => /^\s*(?:[-*•]\s+|・)/.test(l));
        const md = (b.type === 'bullet_list')
          ? ls.map((l) => {
            const m = /^(\s*)(?:[-*•]\s+|・\s*)(.*)$/.exec(l);
            if (m) return m[1] + '- ' + m[2];
            return (marked && /^\s+\S/.test(l)) ? l : '- ' + l.trim();
          }).join('\n')
          : body;
        html += '<div class="atl-blk">' + drawCited(b, partIndex, md) + '</div>';
      });
    });

    const lim = (env.answer.limitations || []).filter(Boolean);
    if (lim.length) {
      html += '<div class="atl-lim"><div class="atl-lim-h">' + esc(L(
        'Limitations', '限界', 'Grenzen', 'Ограничения', 'Limitaciones')) + '</div>'
        + drawMarkdown(lim.map((t) => '- ' + t).join('\n')) + '</div>';
    }

    /* ── the source cards, built from the registry — never from the prose ─────────────────────── */
    const used = order.slice();
    const web = used.filter((r) => r.origin === 'hosted_web' && r.finalUrl);
    const own = used.filter((r) => r.origin !== 'hosted_web' && r.finalUrl);
    const card = (r) => ({ url: r.finalUrl, title: r.title || r.publisher || r.host, src: r.publisher || '' });
    if (web.length) {
      const c = linkCards(web.map(card));
      if (c) html += '<div class="atl-src-h">' + esc(L(
        'Web-verified sources', 'Web検証済みソース', 'Web-verifizierte Quellen',
        'Проверенные в интернете источники', 'Fuentes verificadas en la web')) + '</div>' + c;
    }
    if (own.length) {
      const c = linkCards(own.map(card));
      if (c) html += '<div class="atl-src-h">' + esc(L('Sources', 'ソース', 'Quellen', 'Источники', 'Fuentes')) + '</div>' + c;
    }
    for (const finding of (env.audit?.errors || []).filter((e) => e.code === 'evidence.current_without_time')) {
      const claim = env.claims.find((c) => c.id === finding.claimId);
      if (!claim) continue;
      const observed = (claim.evidenceIds || []).flatMap((id) => {
        const r = registry.get(id);
        const periods = (r?.supportFacts || []).filter((f) => f.seriesId && f.seriesId === claim.metric?.seriesId && f.value === claim.metric?.value).map((f) => f.period);
        return [r?.validTime, ...periods].filter(Boolean);
      });
      const message = L('Current status unconfirmed', '現在の状態は未確認') + ' · ' + claim.text +
        (observed.length ? ' · ' + L('Source effective date', '資料の対象時点') + ' ' + [...new Set(observed)].join(', ') : '');
      html += '<div class="atl-lim">' + esc(message) + '</div>';
    }
    const pairs = env.audit?.citationQuality?.pairs || [];
    for (const p of pairs.filter((pair) => pair.paragraph)) {
      const source = registry.get(p.evidenceId);
      const claim = env.claims.find((c) => c.id === p.claimId);
      html += '<details class="atl-src-context"><summary>' + esc(L('Source paragraph', '根拠段落') + ' · ' + (claim?.text || '') + ' · ' +
        (source?.title || p.evidenceId) + (p.sourceVersion ? ' · ' + p.sourceVersion : '')) + '</summary><blockquote>' +
        esc(p.paragraph) + '</blockquote></details>';
    }
    if (!ui.recoverable) return html;
    const evidence = citedRecords(env, registry);
    // A saved rendering keeps the exact response and its cited source metadata.
    // Support facts stay in the registry except for the current-status date display.
    const current = new Set((env.audit?.errors || []).filter((e) => e.code === 'evidence.current_without_time').map((e) => e.claimId));
    const dateEvidence = new Set((env.claims || []).filter((c) => current.has(c.id)).flatMap((c) => c.evidenceIds || []));
    const records = evidence.map(({ supportFacts, ...record }) => dateEvidence.has(record.id) ? { ...record, supportFacts } : record);
    const snapshot = { env, records };
    return '<div class="atl-md" data-atl-structured="' + esc(JSON.stringify(snapshot)) + '">' + html + '</div>';
  }

  function renderAnswerSnapshot(snapshot, ui) {
    if (!snapshot?.env?.answer || !Array.isArray(snapshot.records)) return '';
    const records = new Map(snapshot.records.map((record) => [record.id, record]));
    return renderAnswer(snapshot.env, { get: (id) => records.get(id) }, { ...ui, recoverable: true });
  }

  /* The short name a citation pill shows: the publisher the record names, else its host without
     `www.`, else its title — cut at 24 characters, because the pill sits inside a sentence. */
  function citeName(r) {
    const raw = String((r && (r.publisher || (r.host || '').replace(/^www./, '') || r.title)) || '').trim();
    return raw.length > 24 ? raw.slice(0, 23) + '…' : raw;
  }

  /** The stylesheet for the pieces this file introduces. Appended to the Atlas panel CSS. */
  const answerCSS = `
  .atl-lead{font-size:1.06em;line-height:1.62;margin:0 0 .5em;}
  .atl-blk{margin:0 0 .1em;}
  .atl-cite{display:inline-block;min-width:1.4em;height:1.55em;line-height:1.55em;text-align:center;margin:0 .12em;padding:0 .5em;white-space:nowrap;
    border-radius:.6em;background:var(--input-bg,rgba(128,128,128,.16));color:var(--text-muted);font-size:.78em;font-weight:600;
    text-decoration:none;vertical-align:.12em;transition:background .15s,color .15s;}
  .atl-cite:hover{background:var(--primary-fill);color:#fff;}
  .atl-cite-data{cursor:default;}
  .atl-cite-data:hover{background:var(--input-bg,rgba(128,128,128,.16));color:var(--text-muted);}
  /* (#R494) the citation CLUSTER: several marks for one statement share one pill instead of scattering
     several. Each number is still its own anchor — only the chrome around them is merged. */
  .atl-cites{display:inline-flex;vertical-align:.12em;margin:0 .12em;border-radius:.6em;overflow:hidden;
    background:var(--input-bg,rgba(128,128,128,.16));}
  .atl-cites .atl-cite{margin:0;border-radius:0;background:none;vertical-align:baseline;}
  .atl-cites .atl-cite+.atl-cite{border-left:1px solid rgba(128,128,128,.3);}
  .atl-lim{margin-top:.9em;padding:.55em .75em;border-radius:10px;background:var(--input-bg,rgba(128,128,128,.09));}
  .atl-lim-h{font-size:.82em;font-weight:600;color:var(--text-muted);margin-bottom:.15em;letter-spacing:.02em;}
  .atl-aux{margin-top:.7em;font-size:.82em;line-height:1.5;color:var(--text-muted);}
  `;

  /* ── (#R589) A LINK IS A CLAIM THAT SOMETHING WAS FETCHED ───────────────────────────────────────
     「これなに」 over 名古屋 came back citing 「(mapion.co.jp)」 — a live, clickable anchor to a page no
     part of the turn had ever requested. `stripModelUrls` above could not stop it, because the model
     did not write a bare URL: it wrote a markdown link, and js/atlas-markdown.js turns `[text](url)`
     into a real anchor exactly as it is supposed to. The structured path never showed it because that
     path builds every anchor from the registry; the CONVERSATIONAL path renders the prose as written,
     and that is the whole difference between the two.

     ⚠⚠⚠ THIS DOES NOT DELETE A SENTENCE AND MUST NEVER START TO. The words stay, the reader keeps the
     answer, and Atlas keeps every capability it had — cf. the standing rule that Atlas gets no new
     limits. What it removes is the FALSE PART: the assertion, carried by the anchor rather than by the
     prose, that IntMap went and looked. An unfetched document degrades to plain text.

     The fetched address retains its exact path and query. A fragment selects a location inside it. */
  const { canonicalizeUrl } = makeAtlasEvidence();
  function demoteUnfetchedLinks(html, allowed) {
    const key = (u) => canonicalizeUrl(String(u || '').replace(/&amp;/g, '&')).url?.split('#')[0];
    const ok = new Set((allowed || []).map(key).filter(Boolean));
    const markup = globalThis.IntMapSafe.markup;
    const source = globalThis.IntMapSafe.isMarkup(html) ? html : String(html ?? '');
    let tags;
    return source.replace(
      /<a\s+((?:[^"'<>]|"[^"]*"|'[^']*')+)>([\s\S]*?)<\/a>/gi,
      (match, attrs, label, offset) => {
        const end = offset + match.length;
        const closing = end - '</a>'.length;
        const original = () => source.slice(offset, end);
        if (!tags) {
          tags = new Set(); let cursor = 0;
          markup.parts(source).forEach((part, i) => { if (i % 2) tags.add(cursor); cursor += part.length; });
        }
        if (!tags.has(offset) || !tags.has(closing)) return original();
        const href = /(?:^|\s)href="([^"]+)"/i.exec(attrs)?.[1];
        /* citation pills are built from the registry, never from prose — they are not this rule's business */
        if (/atl-cite/.test(attrs)) return original();
        const h = hostOf(href);
        if (!h || ok.has(key(href))) return original();
        return source.slice(closing - label.length, closing);
      });
  }

  /* demoteProseLinks(html, planCites, records) -> html
     The whole rule in one call, so js/atlas-console.js needs a line rather than a block: that file is
     shrink-only (tests/atlas-turn-checks.test.mjs #R419 ⑨d / r511 ⑨) and «the kernel shrinks by moving» is the standing answer.
     `planCites` are the planner call's own citations and `records` the compose records this reply drew
     — together, every document THIS TURN actually retrieved, and nothing else. */
  function demoteProseLinks(html, planCites, records) {
    const pages = (planCites || []).map((c) => c?.url)
      .concat((records || []).map((r) => r?.finalUrl || r?.url));
    return demoteUnfetchedLinks(html, pages);
  }

  /**
   * citedRecords(env, registry) -> records the RENDERED answer rests on, in first-citation order.
   *
   * ⚠ (#732) THIS IS WHAT 「使用データ」 SAYS NOW. It used to be the labels of every data block the
   * caller had put in the prompt, so an answer about a lake's area listed 「地震」 (measured on
   * production 2026-09-18). The model already states what each claim rests on (`evidenceIds`, and
   * `basedOn` for an inference that rests on other claims); this reads that statement from the
   * text the reader actually sees — the direct answer and every non-empty block — and nothing else.
   * A record nobody cites is not in the answer, however much of the prompt it filled.
   */
  function citedRecords(env, registry) {
    const out = [];
    if (!env || !env.answer || !registry) return out;
    const byId = new Map(); (env.claims || []).forEach((c) => byId.set(c.id, c));
    const seen = new Set(), visited = new Set();
    const visit = (cid) => {
      if (visited.has(cid)) return; visited.add(cid);
      const c = byId.get(cid); if (!c) return;
      (c.evidenceIds || []).forEach((eid) => { const r = registry.get(eid); if (r && !seen.has(r.id)) { seen.add(r.id); out.push(r); } });
      (c.basedOn || []).forEach(visit);
    };
    const da = env.answer.directAnswer;
    if (da && String(da.text || '').trim()) (da.claimIds || []).forEach(visit);
    (env.answer.sections || []).forEach((s) => (s.blocks || []).forEach((b) => { if (String(b.text || '').trim()) (b.claimIds || []).forEach(visit); }));
    return out;
  }

    const API = { answerCSS, answerPlainText, citedRecords, renderAnswer, renderAnswerSnapshot, stripModelUrls, demoteUnfetchedLinks, demoteProseLinks };
    return API;
  })();
}
