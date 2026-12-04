/* AUTO-GENERATED MIRROR — DO NOT EDIT.
   Source of truth: js/atlas-evidence.js.  Regenerate with:  node scripts/sync-atlas-job-core.mjs
   (scripts/static-checks.mjs fails the build if this copy drifts.) */
/* ============================================================================
 *  IntMap · ATLAS — THE EVIDENCE REGISTRY: the one place a source may come from  (#R350)
 * ----------------------------------------------------------------------------
 *  Up to #R333 an analysis answer carried its own sources: the model wrote a `SOURCES:` line and
 *  the client peeled it off with a regex, `mdMini()` linkified any bare URL left in the prose, and
 *  the source cards were assembled from three different lists that nothing reconciled. Two defects
 *  follow from that shape and both were REPORTED:
 *
 *    · a URL the model INVENTED reaches the reader. `stats.gov.stats.gov.cn` is not a typo — it is
 *      what a language model produces when it concatenates two host names it has seen. Nothing in
 *      the pipeline asked whether a URL in the prose was a URL IntMap had ever fetched.
 *    · «Web-verified sources» was a HEADING, not a fact. It was printed whenever the provider
 *      returned any `url_citation`, regardless of whether the hosted search ran for THIS call.
 *
 *  The registry inverts the direction. Code puts records in — from the articles IntMap actually
 *  fetched, from the provider's citation annotations for THIS call, from app data, from a
 *  calculation — and the model may only REFERENCE them by `evidenceId`. A model that writes a URL
 *  is writing something the renderer will never turn into a link, and something the audit will
 *  fail (js/atlas-answer-audit.js, code `url.raw_in_prose`).
 *
 *  ⚠ THE REGISTRY IS PER CALL, NOT PER PAGE. `callId` is bound at construction and
 *  `addProviderCitations` REFUSES a citation stamped with a different call. That is the whole of
 *  the concurrency fix: two analyses running at once cannot swap citations, because neither of them
 *  reads a global (the old path read `window._aiLastCitations`, which is whichever call answered
 *  last).
 *
 *  ⚠ CANONICALISATION IS ONE FUNCTION, USED BY EVERY ENTRY POINT. `canonicalizeUrl()` below is the
 *  only judge of whether a URL may be shown, and it keeps `originalUrl`, `canonicalUrl` and
 *  `finalUrl` apart rather than overwriting one with another — «where the model said it came from»,
 *  «what we compare for identity» and «where a redirect actually landed» are three different facts.
 *
 *  Pure over its inputs and free of the DOM, so tests/news-cluster-checks.test.mjs (#R334) can hand it a registry
 *  that is wrong on purpose and watch it say so.
 * ==========================================================================*/

const quantityText = (value) => String(value ?? '').normalize('NFKC').trim().replace(/\s+/gu, ' ');
export function compareQuantity(claim, fact, matchesValue = (a, b) => Number.isFinite(a) && Number.isFinite(b) && a === b) {
  const mismatch = [], unknown = [];
  if (!matchesValue(claim.value, fact.value)) mismatch.push('value');
  for (const field of ['concept', 'unit', 'period', 'geography', 'seriesId', 'basis', 'adjustment', 'operator',
    'definition', 'scope', 'modality', 'relation', 'version', 'comparisonSet']) {
    const expected = quantityText(claim[field]);
    if (!expected) continue;
    const actual = quantityText(fact[field]);
    if (!actual) unknown.push(field);
    else if ((field === 'unit' ? actual : actual.toLowerCase()) !== (field === 'unit' ? expected : expected.toLowerCase())) mismatch.push(field);
  }
  return { matches: !mismatch.length && !unknown.length, mismatch, unknown };
}

/* Compact numeric expressions used to compare reported values. Keep signs, ranges,
   comparison operators, and suffixes. Unicode minus and full-width forms are spelling variants. */
export function numericMentions(text) {
  const normalized = quantityText(text).replace(/[−﹣]/gu, '-');
  const pattern = /(?:([<>]=?|[≤≥≈~])\s*)?([+\-±]?\s*(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?:e[+\-]?\d+)?)(?:[ \t]*([%‰°][CF]?|[\p{L}µμ]+(?:[²³]|\d+)?(?:\/[\p{L}]+)?))?/giu;
  return Array.from(normalized.matchAll(pattern), (match) => {
    const [raw, operator = '', number, unit = ''] = match;
    return { raw, index: match.index, operator, value: Number(number.replace(/[,\s±]/gu, '')), unit, qualified: !!operator || number.startsWith('±') };
  });
}

/* Text matching locates the claim. An explicit non-observation governs the
   passage it introduces, including its table. Preserve the wording for Atlas. */
export function claimQualification(text) {
  const t = String(text ?? '').normalize('NFKC').replace(/\s+/gu, ' ').trim();
  if (/\b(?:hypothetic(?:al|ally)|counterfactual|(?:illustrative|simulated|synthetic|fictional|example|assumed)\s+(?:data|case|scenario|values?|observations?|measurements?)|for illustration|not (?:an?|the|actual|field|direct|observed|based on)\s+(?:observations?|measurements?|recordings?|results?|data|fieldwork)|not observed|(?:assume|suppose|imagine)\b|if\s+.+\b(?:would|could|were)\b)\b|仮定|架空|仮想|例示(?:用|の)|観測結果では(?:ない|ありません)|実測(?:ではない|値ではない|ではありません)/iu.test(t)) return 'hypothetical';
  if (/\b(?:forecast(?:s|ed)?|projections?|projected|predictions?|predicted)\b|予測|将来推計|見通し/u.test(t.toLowerCase())) return 'forecast';
  if (/^\s*(?:[>“"「『]|blockquote\b)|\b(?:unverified|unconfirmed|alleged|incorrect|false)\b|未確認|未検証|誤り/u.test(t.toLowerCase())) return 'attributed-or-unconfirmed';
  return '';
}

/** The text reader emits one block per nonempty line, including tabular rows. Preserve body offsets. */
export function* documentBlocks(held) {
  const body = typeof held === 'string' ? held : held.text;
  const structure = new Map((held?.structure || []).map((block) => [block.paragraph, block]));
  let paragraph = 0, previousEnd = 0;
  for (const m of body.matchAll(/[^\r\n]+/gu)) {
    if (held?.range?.complete === false && m.index + m[0].length === body.length) break;
    const text = m[0].trim();
    if (!text) continue;
    const start = m.index + m[0].indexOf(text);
    const marker = structure.get(++paragraph);
    yield { paragraph, text, start, separator: body.slice(previousEnd, m.index), kind: marker?.kind, table: marker?.table };
    previousEnd = m.index + m[0].length;
  }
}

/** This receipt locates a quotation in the retrieved edition. It says nothing about claim support. */
export function observeDocumentExcerpt(held, excerpt, surrounding) {
  const body = typeof held === 'string' ? held : held?.text;
  if (typeof body !== 'string' || !body.trim()) return null;
  const range = held?.range;
  const receipt = { source: held?.url, version: held?.sourceVersion, ...(range && { range }) };
  const wordsOf = (text) => typeof text === 'string' ? text.normalize('NFC').trim().split(/\s+/u).filter(Boolean) : [];
  const words = wordsOf(excerpt);
  if (!words.length) return { ...receipt, matched: false };
  const escape = (word) => word.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const matching = (terms) => new RegExp('(?=(' + terms.map(escape).join('\\s+') + '))', 'gu');
  const pattern = matching(words);
  const contextWords = wordsOf(surrounding);
  const contextPattern = contextWords.join(' ') !== words.join(' ') && contextWords.length ? matching(contextWords) : null;
  let location;
  for (const block of documentBlocks(held)) {
    const content = block.text.normalize('NFC');
    const contexts = contextPattern ? [...content.matchAll(contextPattern)] : [];
    let offsets;
    for (const match of content.matchAll(pattern)) {
      const from = match.index, to = from + match[1].length;
      if (contextPattern && !contexts.some(context => context.index <= from && context.index + context[1].length >= to)) continue;
      if (location) return { ...receipt, matched: true, ambiguous: true };
      // Decomposed and composed glyphs can occupy different numbers of code units.
      if (content !== block.text) {
        offsets ??= [];
        let normalized = 0;
        for (const { segment, index } of new Intl.Segmenter().segment(block.text)) {
          normalized += segment.normalize('NFC').length;
          offsets.push({ normalized, start: index, end: index + segment.length });
        }
      }
      location = { paragraph: block.paragraph,
        start: block.start + (offsets ? offsets.find(row => row.normalized > from).start : from),
        end: block.start + (offsets ? offsets.find(row => row.normalized >= to).end : to),
        context: block.text.slice(0, 2000) };
    }
  }
  return { ...receipt, matched: !!location, ...location };
}

// Open-Meteo's requested unixtime is UTC seconds, including when timezone=auto.
export function modelConditions(current, text) {
  const ms = Number.isFinite(current?.time) ? current.time * 1000 : NaN;
  const date = new Date(ms);
  const validTime = Number.isFinite(date.getTime()) ? date.toISOString() : null;
  return { text, validTime, publisher: 'Open-Meteo', dateType: 'valid_time' };
}

export function makeAtlasEvidence() {
  return (function () {

  /* Query parameters that identify a CAMPAIGN, not a document. Stripped for the identity key only —
     the URL that is actually opened keeps whatever the publisher put there. */
  const TRACKING_PARAMS = [
    'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'utm_id', 'utm_name',
    'gclid', 'dclid', 'fbclid', 'msclkid', 'yclid', 'igshid', 'mc_cid', 'mc_eid',
    'ref', 'ref_src', 'referrer', 'spm', 'cmpid', 'CMP', 'ncid', 'partner', '_ga', '_gl',
  ];

  /* Hosts that are never a public source. Rejected BEFORE any network use, so a "check reachability"
     step added later cannot be pointed at the loopback interface or a cloud metadata endpoint. */
  const PRIVATE_HOST_RE = /^(localhost|127\.[0-9.]+|0\.0\.0\.0|\[::1\]|::1|169\.254\.[0-9.]+|10\.[0-9.]+|192\.168\.[0-9.]+|172\.(1[6-9]|2[0-9]|3[01])\.[0-9.]+|metadata\.google\.internal)$/i;
  const PRIVATE_SUFFIX_RE = /\.(local|internal|localdomain|home\.arpa)$/i;

  /* The four places a record may come from. Nothing else may be added — see `add()`. */
  const ORIGINS = ['hosted_web', 'client_source', 'app_data', 'calculation'];
  const SOURCE_TYPES = ['official', 'primary_reporting', 'secondary', 'dataset', 'encyclopedia', 'other'];
  const DATE_TYPES = ['publication_date', 'event_date', 'valid_time', 'retrieval_time', 'other'];

  /* Bounds. A registry is serialised into a prompt, so it has a size, and the size is a cost. */
  const MAX_PROMPT_RECORDS = 40;
  const MAX_TITLE = 180;
  const MAX_FACTS_PER_RECORD = 12; // prompt preview

  /* ── ⚠ THE DOUBLED HOST ─────────────────────────────────────────────────────────────────────────
     `stats.gov.stats.gov.cn`. A model that has seen `stats.gov.cn` and `www.stats.gov.cn` emits the
     join of the two, and it parses as a perfectly valid host name. What marks it is that a RUN of two
     or more labels repeats inside the same name — real host names do not do that. A single repeated
     label (`news.news.example.com`) is left alone; two in a row is the signature. */
  function looksDoubledHost(host) {
    const labels = String(host || '').toLowerCase().split('.').filter(Boolean);
    if (labels.length < 4) return false;
    for (let len = 2; len <= Math.floor(labels.length / 2); len++) {
      for (let i = 0; i + len * 2 <= labels.length; i++) {
        let same = true;
        for (let k = 0; k < len; k++) { if (labels[i + k] !== labels[i + len + k]) { same = false; break; } }
        if (same) return true;
      }
    }
    return false;
  }

  /**
   * canonicalizeUrl(raw) — the ONE judge of whether a URL may be stored, compared or shown.
   * @returns {{ok:true, url:string, key:string, host:string} | {ok:false, reason:string}}
   *   `url` is safe to open (tracking parameters intact, fragment intact);
   *   `key` is the identity used for de-duplication (lower-case host, no fragment, no tracking).
   */
  function canonicalizeUrl(raw) {
    const s = String(raw == null ? '' : raw).trim();
    if (!s) return { ok: false, reason: 'empty' };
    if (s.length > 700) return { ok: false, reason: 'too_long' };
    /* ⚠ CONTROL CHARACTERS AND WHITESPACE ARE SPELLED OUT AS ESCAPES. A newline inside a URL is how
       a header injection is smuggled and a URL with a space in it was never a URL — but the class must
       not also swallow the hyphen that every real host name contains, which is what a careless
       [ -\s] range does.  */
    if (/[\u0000-\u0020\u007f]/.test(s)) return { ok: false, reason: 'control_char' };
    if (!/^https?:\/\//i.test(s)) return { ok: false, reason: 'scheme' };
    let u;
    try { u = new URL(s); } catch (_) { return { ok: false, reason: 'unparseable' }; }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return { ok: false, reason: 'scheme' };
    if (u.username || u.password) return { ok: false, reason: 'credentials' };
    const host = u.hostname.toLowerCase().replace(/\.$/, '');
    if (!host) return { ok: false, reason: 'no_host' };
    if (u.port && !(+u.port > 0 && +u.port <= 65535)) return { ok: false, reason: 'bad_port' };
    if (PRIVATE_HOST_RE.test(host) || PRIVATE_SUFFIX_RE.test(host)) return { ok: false, reason: 'private_host' };
    if (host.indexOf('.') < 0) return { ok: false, reason: 'no_tld' };
    if (looksDoubledHost(host)) return { ok: false, reason: 'doubled_host' };
    /* the identity key: lower-case host, no fragment, no campaign parameters, no trailing slash */
    let key = '';
    try {
      const k = new URL(u.href);
      k.hash = '';
      k.hostname = host;
      TRACKING_PARAMS.forEach((p) => { try { k.searchParams.delete(p); } catch (_) { /* older URL */ } });
      key = k.href.replace(/\/$/, '');
    } catch (_) { key = u.href.replace(/#.*$/, '').replace(/\/$/, ''); }
    return { ok: true, url: u.href, key, host };
  }

  function clampText(s, n) { return String(s == null ? '' : s).slice(0, n); }

  /* A single measured fact a record actually carries. This is what makes a NUMBER in the answer
     checkable rather than merely attributed: the audit matches the figure in a claim against these,
     and a figure that matches nothing here has no evidence no matter which id it names. */
  function normFact(f) {
    if (!f || typeof f !== 'object') return null;
    const value = f.value;
    return {
      ...Object.fromEntries(['seriesId', 'concept', 'adjustment', 'unit', 'basis', 'geography', 'period', 'definition',
        'scope', 'modality', 'operator', 'relation', 'version', 'sourceVersion', 'comparisonSet', 'publisher',
        'dataset', 'row', 'column', 'subjectId', 'objectId']
        .filter((field) => f[field] != null).map((field) => [field, String(f[field])])),
      value: Number.isFinite(value) || ['string', 'boolean'].includes(typeof value) ? value : null,
      ...(f.datasetScope ? { datasetScope: true } : {}),
      ...Object.fromEntries(['geographyLabels', 'conceptLabels'].filter((field) => Array.isArray(f[field]))
        .map((field) => [field, f[field].filter((label) => typeof label === 'string' && label.trim())])),
      ...(f.sourceUrl && canonicalizeUrl(f.sourceUrl).ok ? { sourceUrl: f.sourceUrl } : {}),
    };
  }
  const factsOf = (rec) => (Array.isArray(rec.supportFacts) ? rec.supportFacts : []).map(normFact).filter(Boolean);

  /**
   * makeEvidenceRegistry({callId, turnId, retrievedAt}) — a registry bound to ONE model call.
   */
  function makeEvidenceRegistry(opts) {
    opts = opts || {};
    const callId = String(opts.callId || '');
    const turnId = String(opts.turnId || '');
    const retrievedAt = String(opts.retrievedAt || '');
    const byId = new Map();
    const byKey = new Map();
    const byVersion = new Map();
    const byProviderPage = new Map();
    const rejected = [];
    let seq = 0, dseq = 0;

    function add(rec) {
      rec = rec || {};
      const origin = ORIGINS.indexOf(rec.origin) >= 0 ? rec.origin : 'client_source';
      const needsUrl = (origin === 'hosted_web' || origin === 'client_source');
      let canon = null, versionKey = null;
      const sourceVersion = String(rec.sourceVersion || '');
      if (rec.originalUrl || needsUrl) {
        canon = canonicalizeUrl(rec.originalUrl);
        if (!canon.ok) {
          rejected.push({ originalUrl: String(rec.originalUrl || ''), reason: canon.reason });
          return null;
        }
        if (sourceVersion) versionKey = JSON.stringify([canon.key, sourceVersion]);
        const previous = byKey.get(canon.key);
        const providerPage = origin === 'hosted_web' && !sourceVersion;
        const dup = versionKey ? byVersion.get(versionKey) : providerPage
          ? byProviderPage.get(canon.url.split('#')[0]) || (previous?.sourceVersion ? null : previous)
          : previous;
        if (dup) {
          const extra = factsOf(rec);
          if (extra.length) dup.supportFacts = [...new Map(dup.supportFacts.concat(extra).map((fact) => [JSON.stringify(fact), fact])).values()];
          return dup;
        }
      }
      const block = rec.dataBlock === true;
      const id = block ? ('d' + (++dseq)) : ('e' + (++seq));
      const out = {
        id,
        origin,
        /* (#732) what the reader calls this kind of evidence — the words of the 「使用データ」 line */
        label: clampText(rec.label || '', 60),
        sourceType: SOURCE_TYPES.indexOf(rec.sourceType) >= 0 ? rec.sourceType : 'other',
        originalUrl: rec.originalUrl ? String(rec.originalUrl) : null,
        canonicalUrl: canon ? canon.key : null,
        finalUrl: canon ? canon.url : null,
        ...(sourceVersion ? { sourceVersion } : {}),
        host: canon ? canon.host : '',
        title: String(rec.title || canon?.host || ''),
        publisher: clampText(rec.publisher || (canon ? canon.host : ''), 90),
        publishedAt: rec.publishedAt ? clampText(rec.publishedAt, 32) : null,
        validTime: rec.validTime ? clampText(rec.validTime, 56) : null,
        validUntil: rec.validUntil ? clampText(rec.validUntil, 56) : null,
        retrievedAt: clampText(rec.retrievedAt || retrievedAt, 32),
        dateType: DATE_TYPES.indexOf(rec.dateType) >= 0 ? rec.dateType : 'other',
        supportFacts: factsOf(rec),
        status: rec.status === 'unreachable' ? 'unreachable' : (origin === 'hosted_web' ? 'verified' : 'provisional'),
        providerCitation: rec.providerCitation || null,
        primarySource: canonicalizeUrl(rec.primarySource)?.key || null,
        /* (evidence-graph) the node a GIS/derived result carries in the lineage graph (js/evidence-graph.js) — an id code minted, never model text */
        graphRef: rec.graphRef ? clampText(rec.graphRef, 400) : null,
        ...(rec.graphVersion ? { graphVersion: clampText(rec.graphVersion, 120) } : {}),
        callId: rec.callId || callId,
      };
      byId.set(id, out);
      if (canon && !byKey.has(canon.key)) byKey.set(canon.key, out);
      if (versionKey) byVersion.set(versionKey, out);
      if (origin === 'hosted_web') byProviderPage.set(canon.url.split('#')[0], out);
      return out;
    }

    /* ⚠ THE «WEB-VERIFIED» GATE, AND IT IS HERE RATHER THAN IN THE RENDERER. A provider citation is
       admitted only when the hosted search ACTUALLY ran for this call (`webUsed`) and the annotation
       is stamped with THIS call's id. Everything downstream can then trust the label, because a
       record with origin 'hosted_web' cannot exist unless both were true. */
    /* ⚠ A REPAIR IS A SECOND CALL AND IT BELONGS TO THE SAME ANSWER. The bounded repair pass
       (js/atlas-answer-pipeline.js) mints its own callId, so the registry is told about it EXPLICITLY
       rather than the check being loosened to "same turn" — a citation from an unrelated call still
       has nowhere to land. */
    const ownCalls = new Set([callId]);
    function allowCall(id) { if (id) ownCalls.add(String(id)); }
    function ownsCall(id) { return ownCalls.has(String(id || '')); }

    function addProviderCitations(citations, meta) {
      meta = meta || {};
      const out = [];
      if (!meta.webUsed) return out;
      if (meta.callId && callId && !ownCalls.has(String(meta.callId))) return out;
      (Array.isArray(citations) ? citations : []).forEach((c) => {
        if (!c || !c.url) return;
        const r = add({
          origin: 'hosted_web',
          sourceType: 'secondary',
          originalUrl: c.url,
          title: c.title || '',
          retrievedAt: retrievedAt,
          dateType: 'retrieval_time',
          providerCitation: (typeof c.startIndex === 'number' || typeof c.endIndex === 'number')
            ? { startIndex: (typeof c.startIndex === 'number' ? c.startIndex : null), endIndex: (typeof c.endIndex === 'number' ? c.endIndex : null) }
            : null,
          callId: String(meta.callId || callId),
        });
        if (r) out.push(r);
      });
      return out;
    }

    /* The articles IntMap itself fetched (loaded feed, GDELT, Google News). They are REAL — they were
       retrieved over the network by this app — but they are not «web-verified by the model», so they
       enter as `client_source` and the renderer never files them under that heading. */
    function addClientSources(list) {
      const out = [];
      (Array.isArray(list) ? list : []).forEach((s) => {
        if (!s || !s.url) return;
        const r = add({
          origin: 'client_source',
          sourceType: s.sourceType || 'primary_reporting',
          originalUrl: s.url,
          title: s.title || '',
          publisher: s.src || '',
          label: s.label || '',
          publishedAt: s.date || null, validTime: s.validTime, validUntil: s.validUntil,
          sourceVersion: s.sourceVersion,
          retrievedAt: s.retrievedAt || retrievedAt,
          dateType: s.dateType === 'gdelt_seen_date' ? 'retrieval_time' : (s.dateType || 'publication_date'),
          supportFacts: s.supportFacts || [],
          primarySource: s.primarySource,
        });
        if (r) out.push(r);
      });
      return out;
    }

    /* Values IntMap holds itself — country statistics, the live value of a displayed layer, a figure
       a simulator computed. They have no URL and they are still evidence; what they must carry is
       WHEN they were true, which is why `validTime` is separate from `retrievedAt`. */
    function addAppData(rec) {
      return add(Object.assign({ origin: 'app_data', sourceType: 'dataset', dateType: 'valid_time' }, rec || {}));
    }

    /* ══ ⚠⚠⚠ (#732) A DATA BLOCK IntMap PUT IN THE PROMPT IS EVIDENCE THE ANSWER CAN NAME ══════════
       js/atlas-console.js `analyze` writes its gathered data into the prompt as labelled blocks —
       [EARTHQUAKES (USGS, last 24 h)], [CURRENT WEATHER], [COUNTRY STATISTICS] … — and the reader's
       「使用データ」 line was the list of those LABELS: what was put in front of the model, not what
       the answer rested on. MEASURED on production (2026-09-18, build R783): a question about a
       lake's area and one about a typhoon both ended 「使用データ: ニュース, 地震, ライブWeb検証」.
       The answer contract already has the one mechanism by which the MODEL states what a sentence
       rests on — a claim's `evidenceIds` — and the blocks had no id to be named by. Each block now
       gets one: the line becomes the records the rendered claims actually cite.
       DATA blocks are numbered apart (`d1`, `d2` …), and their text already appears in the prompt. */
    function addDataBlock(rec) {
      return add(Object.assign({ origin: 'app_data', sourceType: 'dataset', dateType: 'retrieval_time' }, rec || {},
        { dataBlock: true, publisher: (rec && (rec.publisher || rec.label)) || 'IntMap' }));
    }

    function get(id) { return byId.get(String(id || '')) || null; }
    /* (atlas-find-semantic) THE ID THIS REGISTRY GAVE A DOCUMENT — the only numbering a citation is resolved
       against, so any other text that lists the same articles must be numbered from here. null = not a
       record (rejected, over the cap, or never added): such a line cannot be cited, and says so. */
    function idOf(url) {
      const c = canonicalizeUrl(url);
      const r = c.ok ? byKey.get(c.key) : null;
      return r ? r.id : null;
    }
    function all() { return Array.from(byId.values()); }
    function hosts() { const h = new Set(); byId.forEach((r) => { if (r.host) h.add(r.host); }); return h; }

    function promptRecords(question) {
      const words = new Set(quantityText(question).toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || []);
      const relevance = (r) => {
        const terms = quantityText([r.title, r.publisher, r.label].join(' ')).toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || [];
        return new Set(terms.filter((term) => words.has(term))).size;
      };
      return all().filter((r) => !r.id.startsWith('d')).map((record) => ({
        record, relevance: relevance(record), measured: Number(record.supportFacts.length > 0),
      })).sort((a, b) => b.measured - a.measured || b.relevance - a.relevance)
        .slice(0, MAX_PROMPT_RECORDS).map(({ record }) => record);
    }

    /* Preview limits bound model input. all()/get() keep the original records and facts. */
    function promptBlock(records = promptRecords()) {
      const rows = records.map((r) => {
        const bits = ['[' + r.id + ']', 'source: ' + (r.publisher || r.host || r.origin)];
        if (r.title) bits.push('title: ' + clampText(r.title, MAX_TITLE));
        if (r.publishedAt) bits.push('date: ' + r.publishedAt + ' (' + r.dateType + ')');
        if (r.validTime) bits.push('valid_time: ' + r.validTime + (r.validUntil ? ' through ' + r.validUntil : ''));
        if (r.retrievedAt) bits.push('retrieved: ' + r.retrievedAt);
        if (r.sourceVersion) bits.push('session evidence: ' + r.sourceVersion);
        bits.push('origin: ' + r.origin);
        r.supportFacts.slice(0, MAX_FACTS_PER_RECORD).forEach((f) => {
          bits.push('fact: ' + Object.entries(f).filter(([key, value]) => key !== 'sourceUrl' && value != null && value !== '')
            .map(([key, value]) => key + '=' + clampText(value, 180)).join(' | '));
        });
        return bits.join(' · ');
      });
      return rows.join('\n');
    }

    return {
      callId, turnId, retrievedAt,
      add, addProviderCitations, addClientSources, addAppData, addDataBlock, allowCall, ownsCall,
      get, idOf, all, hosts, promptRecords, promptBlock,
      rejected: () => rejected.slice(),
      size: () => byId.size,
    };
  }

    const API = { DATE_TYPES, MAX_FACTS_PER_RECORD, MAX_PROMPT_RECORDS, MAX_TITLE, ORIGINS, SOURCE_TYPES, TRACKING_PARAMS, canonicalizeUrl, looksDoubledHost, makeEvidenceRegistry };
    return API;
  })();
}
