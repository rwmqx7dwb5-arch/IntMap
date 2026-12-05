/* ============================================================================
 *  IntMap · ATLAS — THE SESSION'S WEB EVIDENCE STORE   (js/atlas-web-evidence.js)        (atlas-search-evidence-store)
 * ----------------------------------------------------------------------------
 *  WHAT IT IS. One store, per page session, that every reader of the web in Atlas writes to and asks first: a page the light reader
 *  opened, a page the real browser rendered, a web search that ran, a source a hosted search cited. The parent turn and every
 *  delegated child run in the same page, so they share this ONE instance (`webEvidence`, bottom of file) — a page the parent
 *  read is not read again by a child, two children asking for the same address share one request, and a search that was run
 *  is not run again while its answer is fresh.
 *
 *  WHY. Measured on production (public.ai_delegation_journal, 2026-11-18 → 25): of 479 parent calls 56% carried a web search, a call
 *  that searched took 8–36 s and one that did not took 2–3 s, and the hosted search runs one query after another INSIDE the
 *  provider's call (38 / 18 / 26 / 46 s in a single reply — js/atlas-toolsurface.js). Nothing in the page remembered a result:
 *  the same country's population was searched four times, the same portal page opened again by the next worker.
 *
 *  WHAT IT IS NOT.
 *   · Not the answer's source registry. js/atlas-evidence.js is per CALL and decides which source an ANSWER may cite; this is per
 *     SESSION and decides whether a FETCH has to happen. A record here is not a citation until it reaches that registry.
 *   · Not a refusal. A repeat is answered from the store with where and when the first came from (`reused`), never refused
 *     (one-pass-or-a-reason.md §1 — the shape js/atlas-turn-results.js callKey already has). `refresh:true` fetches again.
 *   · Not a cap. Nothing here limits how many pages or searches Atlas may make; MAX_ENTRIES only bounds memory, and
 *     drops the entry least recently used.
 *
 *  FRESHNESS. A record is reused only inside its time to live. The numbers are the page's own choice of how stale a read may be
 *  and each is stated where it is used (TTL below); a record past it is fetched again; an expired one is never served as current
 *  (list() leaves it out unless asked, find()/acquire() do not see it).
 *
 *  WHO FETCHED IT AND WHO USED IT ARE TWO FACTS (atlas-completion-verdict). A record keeps the turn that fetched it (`fetchedTurn`, with
 *  `fetchedAt`) apart from every turn that was handed it (`usedBy`): a search run in turn 1 and asked again in turn 2 is answered from
 *  here, and turn 2's answer cites it, because turnSources() lists what a turn USED, not only what it fetched. A turn is named by its
 *  caller (opts / ctx `turn`); a caller that names none adds no use.
 *  WHEN THE TURN USED IT. `evidence_used` (js/atlas-turn-metrics.js markTurn, first time only) is the moment a record is handed to the
 *  turn's OWN reader: an operation Atlas ran (fetched, joined, answered from here, re-read with web.evidence) or the turn's answer
 *  call taking the turn's sources (turnSources(turn, { use:true })). A delegated worker's read (ctx `worker:true`) is the worker's use,
 *  not the parent's: it is recorded in usedBy, and the parent's moment is marked when the parent itself takes the record.
 *
 *  IDENTITY. An address is compared by the ONE canonicaliser the answer registry already owns (js/atlas-evidence.js canonicalizeUrl:
 *  lower-case host, no fragment, no campaign parameters, no trailing slash). A query is compared by its words, not its spelling
 *  (case, width, spacing, edge punctuation).
 * ==========================================================================*/
import { makeAtlasEvidence } from './atlas-evidence.js';
import { markTurn } from './atlas-turn-metrics.js';   /* the moment a fetched source reaches the page (`evidence_arrived`) and the moment the turn itself first takes one in hand (`evidence_used`): acquire() and use() below */

/* Time to live, per kind — an OBSERVATION-FREE CHOICE, not a measured number: a portal page and a rendered page do not change inside
   ten minutes of one conversation, while a search's answer can (news) and so lives shorter. Expires: when the journal's per-call
   timings (web_searches, latency_ms) show a repeat inside these windows that the reader needed fresh — then the kind that was wrong
   is changed here, the one place. */
const TTL = Object.freeze({ page: 10 * 60e3, render: 10 * 60e3, search: 5 * 60e3, cited: 60 * 60e3 });
const MAX_ENTRIES = 300;   /* memory only (a record holds one page snapshot, a few KB to ~30 KB); least recently used goes first */
const MAX_TEXT_CHARS = 24000;   /* what read() may hand back at most — web.browse's own textChars ceiling (js/atlas-cap-web.js) */

/** a query's identity: its words (Unicode-folded, lower-cased, whitespace collapsed, edge punctuation off) */
/** Keep the search reference and the citation spans actually exposed by the provider. */
export function hostedSearchRecord(item, now) {
  const block = item?.type === 'provider_block' ? item.block : null;
  const id = item?.type === 'item_reference' ? item.id : block?.type === 'web_search_tool_result' ? block.tool_use_id : null;
  if (typeof id !== 'string' || !id) return null;
  return { id: 'search:' + id, name: 'hosted_search', ingests: 'external',
    ok: !block || Array.isArray(block.content), providerRef: id,
    retrievedAt: now == null ? undefined : new Date(now).toISOString(),
    ...(block ? { provider: item.provider, providerResult: block } : { evidence: Array.isArray(item.evidence) ? item.evidence : [], searchReceipt: item.searchReceipt }) };
}

export function queryKey(q, lang) {
  let s = String(q == null ? '' : q);
  try { s = s.normalize('NFKC'); } catch (_) { /* old engine */ }
  const words = s.toLowerCase().replace(/\s+/g, ' ').replace(/^[\s"'“”‘’.,;:!?、。！？]+|[\s"'“”‘’.,;:!?、。！？]+$/g, '');
  return JSON.stringify([words, String(lang || '').trim().toLowerCase()]);
}

export function makeWebEvidence(opt) {
  const o = opt || {};
  const now = typeof o.now === 'function' ? o.now : () => Date.now();
  const ttl = Object.assign({}, TTL, o.ttl || {});
  const canon = makeAtlasEvidence().canonicalizeUrl;
  const byId = new Map();       /* id → entry */
  const byKey = new Map();      /* kind + ':' + key → id */
  const inflight = new Map();   /* kind + ':' + key → current fetch and any wider request queued behind it */
  const usesByTurn = new Map(); /* lightweight source and reader-window snapshots survive body eviction */
  const editionScope = crypto.randomUUID();
  let seq = 0, requestSeq = 0;

  const urlKey = (u) => { const c = canon(u); return c && c.ok ? c.key : ''; };
  const slot = (kind, key) => kind + ':' + key;
  const age = (e) => Math.max(0, now() - e.fetchedAt);
  const fresh = (e) => now() < e.expiresAt;
  const isDocument = (e) => e.kind === 'page' || e.kind === 'render';
  const readerOf = (ctx) => String(ctx?.reader || (!ctx?.worker && ctx?.turn) || '');
  const canRead = (e, ctx) => !e.owner || (e.owner.turn === ctx?.turn && e.owner.reader === readerOf(ctx));
  function totalChars(e) {
    const truncated = e.textTruncated ?? e.value?.r?.page?.textTruncated;
    if (!truncated) return e.text.length;
    return Number.isInteger(truncated) && truncated >= e.text.length ? truncated : null;
  }
  function receipt(e, requested) {
    const total = totalChars(e);
    const end = Math.min(e.text.length, requested);
    return { requested: { start: 0, end: requested }, received: { start: 0, end },
      totalChars: total, sourceVersion: e.id, complete: total === end };
  }
  const copyReceipt = (r) => ({ ...r, requested: { ...r.requested }, received: { ...r.received } });
  function turnUse(turn) {
    let used = usesByTurn.get(turn);
    if (!used) {
      used = { sources: new Map(), windows: new Map(), aliases: new Map() };
      usesByTurn.set(turn, used);
      if (usesByTurn.size > MAX_ENTRIES) usesByTurn.delete(usesByTurn.keys().next().value);
    }
    return used;
  }
  function touch(e) { e.usedAt = now(); e.hits += 1; }
  /* use(e, ctx) — the turn ctx.turn was handed this record. Recorded once per turn; the parent's first use of any record marks evidence_used. */
  function use(e, ctx, range) {
    const c = ctx || {};
    const turn = String(c.turn || '');
    if (!e || !turn) return;
    const used = turnUse(turn);
    const document = isDocument(e);
    if (!e.usedBy.includes(turn)) e.usedBy.push(turn);
    const cited = e.owner ? [] : (e.kind === 'search' ? e.sources : [{ url: e.url, title: e.title }, ...e.sources]);
    for (const s of cited) {
      const key = urlKey(s.url);
      if (!key) continue;
      const sourceKey = document ? JSON.stringify([key, e.id]) : key;
      if (!used.sources.has(sourceKey)) used.sources.set(sourceKey, {
        url: s.url, title: s.title || '', publisher: '', retrievedAt: new Date(e.fetchedAt).toISOString(),
        ...(document ? { sourceVersion: e.id } : {}),
      });
    }
    const reader = readerOf(c);
    if (document && reader && range !== false) {
      if (!used.windows.has(reader)) used.windows.set(reader, new Map());
      const windows = used.windows.get(reader);
      const next = range || receipt(e, e.text.length);
      const prior = windows.get(e.id)?.range;
      if (!prior || next.received.end > prior.received.end ||
        (next.received.end === prior.received.end && next.requested.end > prior.requested.end)) {
        windows.set(e.id, { key: urlKey(e.url), range: copyReceipt(next) });
      }
    }
    if (!c.worker) markTurn('evidence_used', turn);
  }
  function evict() {
    while (byId.size > MAX_ENTRIES) {
      let oldest = null;
      byId.forEach((e) => { if (!oldest || e.usedAt < oldest.usedAt) oldest = e; });
      if (!oldest) break;
      byId.delete(oldest.id);
      if (byKey.get(slot(oldest.kind, oldest.key)) === oldest.id) byKey.delete(slot(oldest.kind, oldest.key));
    }
  }
  const requestOrder = (e) => e?.requestOrder || e?.version || 0;
  function put(kind, key, fields, ttlMs, ordered = ++requestSeq) {
    const t = now();
    /* Re-fetching moves only the cache pointer. Earlier ids and the turns that read them still describe their original fetch. */
    const version = ++seq;
    const shortId = 'ev' + version;
    const e = Object.assign({ id: shortId + '-' + editionScope, shortId, version, requestOrder: ordered, kind, key, fetchedAt: t, expiresAt: t + (ttlMs == null ? ttl[kind] : ttlMs), usedAt: t, hits: 0, fetchedTurn: '', usedBy: [] }, fields);
    byId.set(e.id, e);
    const k = slot(kind, key);
    if (!e.owner && requestOrder(byId.get(byKey.get(k))) < ordered) byKey.set(k, e.id);
    evict();
    return e;
  }

  /** the freshest record for (kind, key), or null */
  function find(kind, key) {
    const e = byId.get(byKey.get(slot(kind, key)));
    return e && fresh(e) ? e : null;
  }

  /* A document fetch covers its held prefix, or the whole document if complete. Do not repeat
     an upstream request that already asked for this much and still received less. */
  function covers(e, chars) {
    return e.text.length >= chars || totalChars(e) === e.text.length || e.value?.chars >= chars;
  }

  /* The current fetch is shared. A waiter needing more can join one follow-up sized for the
     largest outstanding read. Separate upstream responses remain distinct document versions. */
  async function acquire(kind, key, fetcher, opts) {
    const p = opts || {};
    const k = slot(kind, key);
    const request = { fetcher, opts: p };
    const fits = (e) => p.chars ? covers(e, p.chars) : typeof p.fits !== 'function' || p.fits(e);
    function answer(entry, how, result) {
      const range = entry && p.chars ? receipt(entry, p.chars) : undefined;
      use(entry, { ...p, turn: p.turn || (how === 'fetched' && entry?.fetchedTurn) }, range);
      return { entry, how, result, range };
    }
    function start(owner) {
      const { opts: a } = owner;
      const ordered = ++requestSeq;
      const flight = { owner };
      flight.promise = (async () => {
        const result = await owner.fetcher(a.chars);
        if (!result?.ok) return { entry: null, result };
        const turn = String(a.turn || result.turn || '');
        const entry = put(kind, key, { url: result.url || '', title: result.title || '', query: result.query || '',
          lang: result.lang || '', fetchedTurn: turn, text: result.text || '', structure: result.value?.r?.page?.structure, value: result.value,
          sources: normSources(result.sources) }, a.ttlMs, ordered);
        markTurn('evidence_arrived', turn);
        return { entry, result };
      })().finally(() => {
        if (inflight.get(k) === flight) inflight.delete(k);
      });
      inflight.set(k, flight);
      return flight;
    }

    let flight;
    if (!p.refresh) {
      const hit = find(kind, key);
      if (hit && fits(hit)) {
        touch(hit);
        return answer(hit, 'stored', null);
      }
      flight = inflight.get(k);
    }
    flight ||= start(request);
    for (;;) {
      if (p.chars > (flight.owner.opts.chars || 0) && p.chars > (flight.wider?.opts.chars || 0)) flight.wider = request;
      const { entry, result } = await flight.promise;
      if (!entry || !p.chars || fits(entry)) return answer(entry, flight.owner === request ? 'fetched' : 'joined', result);
      flight = flight.next ||= inflight.get(k) || start(flight.wider || request);
    }
  }

  /* Navigation that depends on one browser position earns a receipt for its reader.
     Keep the page text locally by id without indexing it as a reusable public fetch. */
  function rememberDocument(kind, { url, title, text, textTruncated, structure }, ctx) {
    const turn = String(ctx?.turn || ''), reader = readerOf(ctx);
    if (!url || !turn || !reader) return null;
    const entry = put(kind, '', { url, title, text, textTruncated, structure, fetchedTurn: turn, sources: [], owner: { turn, reader } });
    const range = receipt(entry, ctx.chars);
    markTurn('evidence_arrived', turn);
    use(entry, ctx, range);
    return { entry, how: 'fetched', range };
  }

  function normSources(list) {
    const out = [], seen = new Set();
    (Array.isArray(list) ? list : []).forEach((x) => {
      const u = x && x.url ? String(x.url) : '';
      const k = urlKey(u);
      if (!k || seen.has(k)) return;
      seen.add(k);
      out.push({ url: u.slice(0, 500), title: String((x && x.title) || '').slice(0, 200) });
    });
    return out;
  }

  /** note(list, {via, query, turn?, worker?}) — sources a hosted search CITED. No page body: they say "this address was found, by this search",
      so the next asker can open it (and the open will be recorded as a page) instead of searching for it again. Titles and
      addresses are kept exactly as cited; a source seen twice keeps its first title and gains the later query. */
  function note(list, ctx) {
    const c = ctx || {};
    let added = 0;
    normSources(list).forEach((s) => {
      const key = urlKey(s.url);
      const have = byId.get(byKey.get(slot('cited', key)));
      if (have) { if (c.query && !have.queries.includes(c.query)) have.queries.push(String(c.query).slice(0, 200)); have.expiresAt = now() + ttl.cited; use(have, c); return; }
      use(put('cited', key, { url: s.url, title: s.title, via: String(c.via || 'search').slice(0, 40), queries: c.query ? [String(c.query).slice(0, 200)] : [], text: '', value: null, sources: [], fetchedTurn: String(c.turn || '') }), c);
      added += 1;
    });
    return added;
  }

  const brief = (e) => ({ id: e.id, shortId: e.shortId, kind: e.kind, url: e.url || undefined, title: e.title || undefined, query: e.query || undefined, lang: e.lang || undefined, fetchedAt: new Date(e.fetchedAt).toISOString(), fetchedTurn: e.fetchedTurn || undefined, usedBy: e.usedBy.length ? e.usedBy.slice() : undefined, ageSec: Math.round(age(e) / 1000), fresh: fresh(e), sources: e.sources.length || undefined,
    ...(isDocument(e) && { sourceRef: { kind: 'web', id: e.id, version: e.id } }) });

  const resolveId = (ref, turn) => usesByTurn.get(String(turn || ''))?.aliases.get(ref) ?? ref;

  /** lookup by reference id, address or query words */
  function lookup(ref, ctx) {
    const s = String(ref == null ? '' : ref).trim();
    if (!s) return null;
    const byRef = byId.get(resolveId(s, ctx?.turn));
    if (byRef) return canRead(byRef, ctx) ? byRef : null;
    const uk = /^https?:\/\//i.test(s) ? urlKey(s) : '';
    if (uk) { for (const kind of ['page', 'render', 'cited']) { const id = byKey.get(slot(kind, uk)); if (id) return byId.get(id); } return null; }
    const id = byKey.get(slot('search', queryKey(s)));
    return id ? byId.get(id) : null;
  }

  // A decision reads an exact edition and reports its own (possibly non-prefix) range.
  function decisionDocument(id, ctx) {
    const e = byId.get(id);
    if (!e || !isDocument(e) || !canRead(e, ctx)) return null;
    const current = () => byId.get(id) === e && canRead(e, ctx);
    return { text: e.text, url: e.url, title: e.title, external: true,
      upstreamIncomplete: totalChars(e) !== e.text.length, current,
      used: () => { if (current()) { touch(e); use(e, ctx, false); } } };
  }

  /** read(ref, chars, ctx?) — what the record holds, as the model may re-read it; the sources are never dropped. ctx {turn, worker}: that turn re-read it, so used it */
  function read(ref, chars, ctx) {
    const e = lookup(ref, ctx);
    if (!e) return null;
    touch(e);
    const n = Math.max(200, Math.min(MAX_TEXT_CHARS, Math.floor(Number(chars) || 6000)));
    const body = String(e.text || '');
    const range = isDocument(e) ? receipt(e, n) : undefined;
    use(e, ctx, range);
    return Object.assign(brief(e), {
      sourceList: e.sources.length ? e.sources.map((s) => ({ ...s })) : undefined,   /* BEFORE the text: a reader that cuts the front of this record keeps the addresses */
      text: body.slice(0, n), textChars: body.length,
      truncated: (range ? !range.complete : body.length > n) || undefined,
      ...(range && { range, structure: e.structure?.filter((block) => block.end <= range.received.end) }),
      ...(ctx?.includeFigureLinks && { figureLinks: ['links', 'files', 'assets'].flatMap(key => e.value?.r?.page?.[key] || [])
        .filter(link => link.href).map(({ href, text, title, label, name }) => ({ href, text: text || title || label || name || '' })) }),
      cited: e.kind === 'cited' ? { via: e.via, queries: e.queries } : undefined,
    });
  }

  /** turnSources(turn, opts?) — the pages and cited sources THIS turn's readers USED (fetched, joined, were answered from the store, re-read),
      in the shape the answer call takes as `webSources` (js/atlas-answer-pipeline.js), so a page opened or a search run through here has an id
      in the answer that follows — as one run through research.brief already did. `retrievedAt` is when the record was FETCHED (an earlier
      turn's fetch keeps its own time). opts.use: the caller hands these to the turn's answer, which is the turn using them (evidence_used). */
  function turnSources(turn, opts) {
    const sources = usesByTurn.get(String(turn || ''))?.sources;
    const out = sources ? Array.from(sources.values(), (source) => ({ ...source })) : [];
    if (out.length && opts && opts.use) markTurn('evidence_used', turn);
    return out;
  }

  function documentForTurn(ref, turn) {
    const direct = byId.get(resolveId(String(ref || ''), turn));
    if (direct && !direct.owner && isDocument(direct)) return direct;
    const key = urlKey(ref);
    if (!key) return null;
    const versions = new Set(turnSources(turn).filter((entry) => entry.sourceVersion && urlKey(entry.url) === key)
      .map((entry) => entry.sourceVersion));
    return versions.size === 1 ? byId.get(versions.values().next().value) || null : null;
  }

  /** Find the immutable edition and only the prefix handed to this reader. */
  function documentForReader(ref, ctx) {
    const turn = String(ctx?.turn || '');
    const windows = usesByTurn.get(turn)?.windows.get(readerOf(ctx));
    if (!windows) return null;
    const direct = resolveId(String(ref || ''), turn);
    const key = urlKey(ref);
    const candidates = windows.has(direct) ? [direct] : [...windows]
      .filter(([, seen]) => key && seen.key === key).map(([id]) => id);
    if (candidates.length !== 1) return null;
    const e = byId.get(candidates[0]);
    if (!e) return null;
    const range = windows.get(e.id).range;
    return { id: e.id, legacyId: direct === e.id && ref !== e.id ? ref : undefined, sourceVersion: e.id, url: e.url, title: e.title, fetchedAt: e.fetchedAt,
      text: e.text.slice(0, range.received.end), structure: e.structure?.filter((block) => block.end <= range.received.end),
      range: copyReceipt(range) };
  }

  function list(o2) {
    const q = o2 || {};
    const out = [];
    byId.forEach((e) => { if (!e.owner && (!q.kind || e.kind === q.kind) && (q.stale || fresh(e))) out.push(e); });
    out.sort((a, b) => b.usedAt - a.usedAt);
    return out.slice(0, q.limit > 0 ? q.limit : 60).map(brief);
  }

  /** a few lines naming what is already held and fresh — for a prompt that would otherwise search for it again */
  function promptBlock(limit) {
    const rows = list({ limit: limit > 0 ? limit : 12 });
    if (!rows.length) return '';
    return rows.map((r) => r.id + ' · ' + r.kind + ' · ' + (r.title || r.query || r.url || '') + (r.url && (r.title || r.query) ? ' · ' + r.url : '') + ' · ' + r.ageSec + ' s old').join('\n');
  }

  /* (atlas-early-results) which answers an earlier call of THIS turn has already carried to the model — the set a "wait":"any" search consults
     to wait for the next arrival rather than for one an earlier answer already satisfied. One turn at a time: a new turn starts empty. */
  let shownTurn = null, shownKeys = new Set();
  function shown(turn) { if (shownTurn !== turn) { shownTurn = turn; shownKeys = new Set(); } return shownKeys; }
  const files=new Map();
  let fileSeq=0, continuationTurn;
  const resumedFiles=new Set();
  const fileId=()=> 'file'+(++fileSeq);
  const address=value=>{
    try { const url=new URL(value); url.hash=''; return url.href; }
    catch (_) { return ''; }
  };
  function rememberFile(held) {
    if (files.has(held.fileId)) return;
    const row={id:held.fileId,meta:held.meta,requestedUrl:held.requestedUrl,file:held.file};
    files.set(held.fileId,row);
    void keepFile(row);
  }
  function keepFile(row) {
    if (row.ref) return row.ref;
    return row.pending ||= import('./session-recovery.js').then(m=>m.writeRecoveryAsset(row.file)).catch(()=>null).then(ref=>{
      if (ref) { row.ref=ref; delete row.file; }
      return ref;
    }).finally(()=>{ delete row.pending; });
  }
  function continuedFile(url,turn) {
    const key=address(url);
    if (!key || !turn || turn!==continuationTurn) return;
    return [...resumedFiles].reverse().find(id=>{
      const row=files.get(id);
      return row && (address(row.requestedUrl)===key || address(row.meta.url)===key);
    });
  }
  async function fileCheckpoint(ids) {
    const rows=[];
    for (const id of new Set(ids)) {
      const entry=files.get(id);
      if (!entry) continue;
      const ref=await keepFile(entry);
      if (ref) rows.push({id,meta:entry.meta,requestedUrl:entry.requestedUrl,ref});
    }
    return rows;
  }
  function restoreFileAssets(rows) {
    const restored=[];
    for (const row of rows || []) {
      if (!row?.id || !row?.meta?.sha256 || !row.ref?.id) continue;
      fileSeq=Math.max(fileSeq,Number(row.id.slice(4)) || 0);
      files.set(row.id,row);
      restored.push(row.id);
    }
    return restored;
  }
  function restoreFileCheckpoint(rows,turn) {
    continuationTurn=turn;
    resumedFiles.clear();
    for (const id of restoreFileAssets(rows)) resumedFiles.add(id);
  }
  async function readFile(id) {
    const row=files.get(id);
    if (!row) return null;
    if (row.file) return {ok:true,reused:true,fileId:id,meta:row.meta,file:row.file};
    const ref=row.ref || await row.pending;
    if (!ref) return null;
    const {readRecoveryAsset}=await import('./session-recovery.js');
    const blob=await readRecoveryAsset(ref,row.meta.type);
    return blob ? {ok:true,reused:true,fileId:id,meta:row.meta,file:new File([blob],row.meta.name,{type:blob.type})} : null;
  }

  function checkpoint(turn) {
    const use = usesByTurn.get(String(turn));
    return [...byId.values()].filter(e=>!e.owner && e.usedBy.includes(turn)).map((e) => ({ ...e,
      checkpointTurn: turn,
      checkpointWindows: [...(use?.windows || [])].flatMap(([reader, windows]) =>
        windows.has(e.id) ? [[reader, copyReceipt(windows.get(e.id).range)]] : []),
      legacyId: [...(use?.aliases || [])].find(([, id]) => id === e.id)?.[0],
    }));
  }
  function restore(rows, turn) {
    for (const row of rows || []) {
      if (!row?.id || !row.key || row.owner) continue;
      const savedTurn = row.checkpointTurn || (row.usedBy?.length === 1 && row.usedBy[0]) || '';
      const scope = String(turn || savedTurn);
      const legacy = row.legacyId || (/^ev\d+$/u.test(row.id) ? row.id : undefined);
      if (legacy && !scope) continue;
      const useForTurn = scope ? turnUse(scope) : null;
      const alias = useForTurn?.aliases.get(legacy);
      const id = row.id === legacy ? alias || legacy + '-' + crypto.randomUUID() : row.id;
      if (legacy && !alias) useForTurn.aliases.set(legacy, id);
      const { checkpointTurn, checkpointWindows, legacyId, ...entry } = row;
      const e = byId.get(id) || { ...entry, id, shortId: row.shortId || legacy, usedBy: [] };
      requestSeq = Math.max(requestSeq, requestOrder(e));
      byId.set(id, e);
      const k = slot(e.kind, e.key), prior = byId.get(byKey.get(k));
      if (!prior || prior.fetchedAt < e.fetchedAt) byKey.set(k, id);
      if (!scope) continue;
      if (!isDocument(e)) use(e, { turn: scope });
      for (const [savedReader, range] of checkpointWindows || []) {
        if (!(savedReader === savedTurn || savedReader.startsWith(savedTurn + '~')) || range?.sourceVersion !== row.id ||
          range.received?.start !== 0 || range.received.end > e.text.length) continue;
        const reader = scope + savedReader.slice(savedTurn.length);
        use(e, { turn: scope, reader, worker: reader !== scope }, { ...range, sourceVersion: id });
      }
    }
    evict();
  }
  return { shown, acquire, find, rememberDocument, checkpoint, restore, fileId, rememberFile, continuedFile, fileCheckpoint, restoreFileAssets, restoreFileCheckpoint, readFile,
    forgetFile:id=>files.delete(id), clearFiles:()=>files.clear(), note, lookup, read, decisionDocument, list, turnSources, documentForTurn, documentForReader, promptBlock, brief, size: () => byId.size, clear() { byId.clear(); byKey.clear(); inflight.clear(); usesByTurn.clear(); } };
}

/** the page's ONE store (the parent turn and every delegated child run in this page) */
export const webEvidence = makeWebEvidence();
