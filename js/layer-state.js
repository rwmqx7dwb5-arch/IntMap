/* ============================================================================
 *  IntMap · js/layer-state.js — WHAT HAPPENED TO A LAYER'S REQUEST, KEPT  (layer-failure-state)
 * ----------------------------------------------------------------------------
 *  MEASURED (2026-09-30 audit of the tree this was written against):
 *    · js/layer-rows.js `inFlight().track` cleared its entry the same way whether the request a row
 *      started was fulfilled or rejected (`p.then(clear, clear)`) — so the moment a request failed,
 *      the only record that it had existed was gone, and the row looked exactly like a row that had
 *      drawn;
 *    · the self-heal (js/data-layers.js IntMapLayerAudit) re-fired a blank box off→on and wrote one
 *      line into a private ring — nothing a reader or Atlas could see said «this layer was repaired»
 *      or «this layer could not be drawn»;
 *    · the rows that do notice a failure said so in a toast that vanished after 4.4 s and was not
 *      announced (no live region, js/notify.js has the measurement), then unticked the box — which
 *      afterwards could not be told apart from a box the reader had switched off.
 *
 *  THIS FILE IS THE ONE OWNER OF THAT FACT. Per box id it holds one of four states:
 *      loading     — a request is in flight (the row handed it to layerInflight.track)
 *      ok          — the request settled and nobody reported a failure
 *      failed      — an ANSWER arrived and it was no: a refusal, a status, a body that is not the
 *                    data, a renderer that would not take it. OBSERVED.
 *      unobserved  — nothing arrived that could be read: the host's clock ran out
 *                    (js/fetch-deadline.js `isUnobserved`). «Could not confirm» is NOT «failed»
 *                    (.agents/rules/one-pass-or-a-reason.md §5), and the row says which.
 *      nodata      — (restored-layers-under-load) the layer HAS its data and it has nothing to state for the
 *                    moment the clock is at: each live-satellite element set speaks for days around its
 *                    epoch, and with the clock in 1914 no source states a position. Not a failure (nothing
 *                    went wrong, so no toast) and not «ok» (nothing is drawn): a neutral mark on the row,
 *                    `message` says why, and Atlas reads it here like the other three.
 *  …plus `reason` (the vocabulary js/fetch-deadline.js and js/data-door.js already speak: 'timeout',
 *  'network', 'http' with `status`, 'parse', 'unsupported', 'worker'), the message the reader was
 *  given, and when. A caller's own Stop ('aborted') is neither — the record is dropped.
 *
 *  HOW FAILURES ARRIVE — through the shared paths, not one row at a time:
 *    ① a row's request that REJECTS: every row of js/data-layers.js hands its request to
 *       js/layer-rows.js `layerInflight.track`, which hands it here (`request`). The shared readers
 *       (fetch-deadline, data-door, proxy-fetch) put `reason` on what they throw, so a rejection is
 *       classified here without the row saying anything;
 *    ② a row that CATCHES its own failure and gives up (the arms that untick the box) reports it with
 *       `report(id, err, { told })` — `told` when that arm has already put a sentence in the toast, so
 *       the reader is told once, not twice;
 *    ③ any layer module may report directly: window.IntMapLayerState.report(id, 'failed', {reason}).
 *  HOW IT LEAVES: the box's next `change` (a fresh attempt, or the reader switching it off) drops the
 *  record — nothing else does; a failed row stays marked «could not load» until someone acts on it.
 *
 *  WHO READS IT — one record, three readers:
 *    · the row: a short status after the layer's name (en + jp), and `data-im-state` on the box;
 *    · the reader who cannot see the row: ONE announcement per transition into failed / unobserved,
 *      through js/notify.js's live region — unless the row already said it (`told`);
 *    · Atlas: window.IntMapLayerState.snapshot() / get(id) / heals() — plain data, no DOM.
 *  The self-heal's repairs are recorded here too (`healed`), so «repaired» is a fact someone can read.
 * ==========================================================================*/
import { isUnobserved } from './fetch-deadline.js';
import { notify } from './notify.js';
import { IntMapLang } from './lang-registry.js';
import * as bus from './bus.js';

/* how many repairs `heals()` keeps — the same bound IntMapLayerAudit.log() uses (js/data-layers.js, 60) */
const HEAL_MAX = 60;

/** classify(err) → { state, reason, status? } | null (the caller's own Stop — no state at all) */
export function classify(err) {
  if (err == null) return { state: 'failed', reason: 'unknown' };
  if (typeof err === 'string') return { state: 'failed', reason: err };
  if (err.reason === 'aborted' || (!err.reason && err.name === 'AbortError')) return null;
  if (isUnobserved(err)) return Object.assign({ state: 'unobserved', reason: 'timeout', retries: err.retries }, (typeof err.url === 'string' && err.url) ? { url: err.url } : {});
  const out = { state: 'failed', reason: String(err.reason || 'error') };
  if (err.status != null) out.status = err.status;
  if (typeof err.url === 'string' && err.url) out.url = err.url;
  return out;
}

/* the states that have something to SAY — a pill on the row, and a sentence in the record. «ok» and «loading»
   say nothing: «ok» carrying «The layer could not be drawn» (the fallback sentence below) was read on production
   by Atlas and by a verifier as a contradiction — state ok, detail «could not be drawn» (layer-state-ok-says-nothing). */
export const SPEAKS = (st) => st === 'failed' || st === 'unobserved' || st === 'nodata';

/* the words. IntMap's own text: en + jp (CONSTITUTION.md §7) through IntMapLang.t, which falls back to English. */
function words(lang) {
  return {
    badge: (st) => (st === 'failed' ? IntMapLang.t(lang, "Couldn't load", '読み込めません')
      : st === 'nodata' ? IntMapLang.t(lang, 'No data for this date', 'この日時のデータなし')
        : IntMapLang.t(lang, 'No reply', '応答なし')),
    detail: (rec) => {
      if (rec.message) return rec.message;
      switch (rec.reason) {
        case 'timeout': return IntMapLang.t(lang, 'The source did not answer in time', 'データ元の応答が時間内にありませんでした');
        case 'http': return IntMapLang.t(lang, 'The source refused the request', 'データ元が要求を拒否しました') + (rec.status ? ' (HTTP ' + rec.status + ')' : '');
        case 'network': return IntMapLang.t(lang, 'The source could not be reached', 'データ元に接続できませんでした');
        case 'parse': return IntMapLang.t(lang, 'The source sent data that could not be read', 'データ元から読み取れないデータが届きました');
        default: return IntMapLang.t(lang, 'The layer could not be drawn', 'レイヤーを描画できませんでした');
      }
    },
  };
}

// A pointer, keyboard or inline Atlas control can dispatch the checkbox change itself.
// Treat changes nested in that reader event as input, even when the forwarded event is synthetic.
export function watchLayerChanges(change, watchOpacity) {
  let readerEvent=false, reset;
  const begin=e=>{ if(e.isTrusted){ readerEvent=true; clearTimeout(reset); reset=setTimeout(()=>{ readerEvent=false; },0); } };
  const listener=e=>{ if(e.target?.matches?.('#layer-dropdown input[type="checkbox"][id]')) change(e,e.isTrusted||readerEvent); };
  const events=['pointerdown','click','input','keydown'];
  events.forEach(type=>document.addEventListener(type,begin,true));
  document.addEventListener('change',listener,true);
  const off=watchOpacity?.(()=>readerEvent);
  return ()=>{ clearTimeout(reset); events.forEach(type=>document.removeEventListener(type,begin,true)); document.removeEventListener('change',listener,true); off?.(); };
}

/** A checked row stays checked for its reader or for a final map. Only rows first
 * opened for inspection are switched off when the last inspecting turn finishes. */
export function researchLayerUses() {
  const uses = new Map(), committed = new Set();
  function keepForSession(box, use) {
    if (use.kept) return;
    use.kept = true;
    if (use.releaseOnLast && box.checked) for (const fn of committed) fn(box);
  }
  function forget(box) {
    const use = uses.get(box);
    if (!use) return;
    uses.delete(box);
    box.removeEventListener('change', use.changed);
  }
  function release(box, turn) {
    const use = uses.get(box);
    if (!use || !use.turns.delete(turn)) return;
    use.promoting.delete(turn);
    if (use.turns.size) return;
    forget(box);
    if (use.releaseOnLast && !use.kept && box.checked) {
      box.checked = false;
      box.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }
  return {
    sessionOn(box) {
      const use = uses.get(box);
      return box.checked && !(use?.releaseOnLast && !use.kept);
    },
    onCommit(fn) { committed.add(fn); return () => committed.delete(fn); },
    hold(box, turn, already) {
      let use = uses.get(box);
      if (!use) {
        use = { turns: new Set(), releaseOnLast: !already, kept: false, promoting: new Set(), changed: () => { if (!box.checked) forget(box); } };
        uses.set(box, use);
        box.addEventListener('change', use.changed);
      }
      use.turns.add(turn);
    },
    keep(box, turn) {
      const use = uses.get(box);
      if (!use) return;
      if (turn == null) keepForSession(box, use);
      else { use.turns.add(turn); use.promoting.add(turn); }
    },
    adopt(turn, selected) {
      for (const [box, use] of uses) {
        use.promoting.delete(turn);
        if (selected.has(box.id)) keepForSession(box, use);
      }
    },
    deferRelease(box, turn) {
      const use = uses.get(box);
      if (!use) return false;
      if (use.kept) return true;
      if (use.turns.size === (use.turns.has(turn) ? 1 : 0)) return false;
      // Delivery would switch this row off. Its remaining reader performs that release.
      use.releaseOnLast = true;
      return true;
    },
    release,
    finish(turn) {
      for (const [box, use] of uses) {
        // Older or interrupted turns have no deliverable selection; keep requested final layers.
        if (use.promoting.delete(turn)) keepForSession(box, use);
        release(box, turn);
      }
    },
  };
}

export const researchLayers = researchLayerUses();

/** makeLayerState({ doc, notify, lang, name }) — one owner. `lang()` the current language, `name(id)`
    the layer's display name (defaults to the row's own label). Headless (`doc` null) it only records. */
export function makeLayerState(opts) {
  const o = opts || {};
  const doc = o.doc || null;
  const say = o.notify || null;
  let lang = typeof o.lang === 'function' ? o.lang : () => {
    try { return IntMapLang.normalise(doc.documentElement.lang || 'en'); } catch (_) { return 'en'; }
  };
  const recs = new Map();
  const heals = [];
  const subs = new Set();

  const box = (id) => { try { return doc ? doc.getElementById(id) : null; } catch (_) { return null; } };
  const labelOf = (id) => {
    if (typeof o.name === 'function') { try { const n = o.name(id); if (n) return String(n); } catch (_) { /* fall through */ } }
    const cb = box(id);
    const row = cb && cb.closest ? (cb.closest('label') || cb.closest('.lyr-row')) : null;
    if (!row) return id;
    const sp = row.querySelector('span[data-i18n], span.ec-lbl, span[id$="-lbl"], .geo-label');
    const s = String((sp ? sp.textContent : '') || '').replace(/\s+/g, ' ').trim();
    return s || id;
  };

  /* ══ THE MARK GOES WHERE THE READER SWITCHES THE LAYER ═══════════════════════════════════════════════
     A box has up to three faces: the classic row (<label class="layer-option"> in #layer-dropdown), and the
     tile — or tile-row — js/map-ui.js builds for it in the desktop sidebar and in the phone's «Map & layers»
     sheet (`.lst-tile[data-lid="<box id>"]`, one per mounted host). On the desktop sidebar and in the phone's
     tile mode the classic row is hidden and the tile is the only face the reader sees, so a mark written on
     the row alone would be a mark nobody reads. Each face gets the same pill (`.lyr-state`) and the same
     `data-im-state`; the words are the same. */
  function faces(id, cb) {
    const out = [];
    const row = cb && cb.closest ? (cb.closest('label') || cb.parentElement) : null;
    if (row) out.push(row);
    try {
      if (doc && typeof doc.querySelectorAll === 'function') {
        const q = (typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(id) : String(id).replace(/["\\]/g, '\\$&');
        doc.querySelectorAll('.lst-tile[data-lid="' + q + '"]').forEach((t) => out.push(t));
      }
    } catch (_) { /* no tiles */ }
    return out;
  }
  function markFace(host, rec) {
    const st = rec ? rec.state : '';
    try { if (host.classList && host.classList.contains('lst-tile')) { if (st) host.dataset.imState = st; else delete host.dataset.imState; } } catch (_) { /* not an element */ }
    let m = host.querySelector(':scope > .lyr-state');
    if (!SPEAKS(st)) { if (m) m.remove(); return; }
    if (!m) { m = doc.createElement('span'); m.className = 'lyr-state'; host.appendChild(m); }
    const W = words(lang());
    m.dataset.state = st;
    m.textContent = W.badge(st);
    /* (shell-experience) …and what last night's check said about the supplier this request went to */
    const said = W.detail(rec) + (rec.upstreamWords ? ' ' + rec.upstreamWords(lang()) : '');
    m.title = said;
    m.setAttribute('aria-label', W.badge(st) + ' — ' + said);
  }
  function paint(id) {
    const cb = box(id);
    const rec = recs.get(id);
    if (cb) { try { if (rec) cb.dataset.imState = rec.state; else delete cb.dataset.imState; } catch (_) { /* not an element */ } }
    for (const f of faces(id, cb)) { try { markFace(f, rec || null); } catch (_) { /* one face does not stop the others */ } }
    watchTiles();
  }
  /* The tiles are REBUILT (a search, a language change, a host mounted later), and a rebuilt tile is born
     without its mark. So while — and only while — some box carries a failure, newly added tiles are
     watched and marked; with none, nothing is observed at all. */
  let tileMo = null;
  function watchTiles() {
    let need = false;
    for (const r of recs.values()) if (SPEAKS(r.state)) { need = true; break; }
    if (!need) { if (tileMo) { tileMo.disconnect(); tileMo = null; } return; }
    if (tileMo || !doc || !doc.body || typeof MutationObserver === 'undefined') return;
    tileMo = new MutationObserver((ms) => {
      const hit = new Set();
      for (const m of ms) for (const n of m.addedNodes) {
        if (!n || n.nodeType !== 1) continue;
        const cls = String(n.className || '');
        if (cls.indexOf('lst-tile') >= 0 && n.dataset && n.dataset.lid) hit.add(n.dataset.lid);
        else if (/\bls[tr]-/.test(cls)) n.querySelectorAll('.lst-tile[data-lid]').forEach((t) => hit.add(t.dataset.lid));
      }
      for (const id of hit) if (recs.has(id)) { const cb = box(id); for (const f of faces(id, cb)) { if (f.classList && f.classList.contains('lst-tile')) { try { markFace(f, recs.get(id)); } catch (_) { /* next */ } } } }
    });
    tileMo.observe(doc.body, { childList: true, subtree: true });
  }

  function emit(id) {
    const rec = recs.get(id) || null;
    for (const f of Array.from(subs)) { try { f(id, rec ? Object.assign({}, rec) : null); } catch (_) { /* a reader does not decide the state */ } }
  }

  /** set(id, state, info) — the one writer. info: { reason, status, message, told, retries } */
  function set(id, state, info) {
    if (!id) return null;
    const i = info || {};
    const was = recs.get(id);
    if (!state) { if (!was) return null; recs.delete(id); paint(id); emit(id); return null; }
    const rec = { id, state, reason: i.reason || null, status: i.status != null ? i.status : null,
      message: i.message || null, retries: i.retries != null ? i.retries : null,
      url: i.url || null, upstream: null, upstreamWords: null,
      since: (was && was.state === state) ? was.since : Date.now(), req: was ? was.req : null,
      healed: was ? was.healed : null };
    recs.set(id, rec);
    paint(id);
    const entered = !was || was.state !== state || was.reason !== rec.reason;
    if (entered && rec.url && (state === 'failed' || state === 'unobserved')) lookUpstream(id, rec);
    if (entered) {
      emit(id);
      if ((state === 'failed' || state === 'unobserved') && !i.told && say) {
        try { say.show(labelOf(id) + ' — ' + words(lang()).detail(rec)); } catch (_) { /* the record stands without the toast */ }
      }
    }
    return rec;
  }

  /* ══ (shell-experience) A FAILED REQUEST IS JOINED TO LAST NIGHT'S CHECK OF ITS SUPPLIER ══════════════
     Measured 2026-10-02: six suppliers were down for a day and the rows behind them said only
     「読み込めません」. The request's own URL names the host it asked (js/fetch-deadline.js puts it on
     the error); js/service-status.js — fetched only now, on the first failure, so a session where
     nothing fails never loads it — reads the nightly measurement and answers with a sentence and a row.
     The sentence joins the pill; the row joins the record Atlas reads. Nothing is said when the
     measurement does not list the host. The record may have moved on by the time the answer comes:
     it is written only if this same record is still the one held for the box. */
  function lookUpstream(id, rec) {
    import('./service-status.js').then((m) => Promise.all([m.upstreamRow(rec.url), m]))
      .then(([row, m]) => {
        if (!row || recs.get(id) !== rec) return;
        rec.upstream = row;
        rec.upstreamWords = (lg) => { try { return m.upstreamSentence(Object.assign({}, row), lg, row.measuredAt); } catch (_) { return ''; } };
        paint(id); emit(id);
      }).catch(() => { /* no measurement: the pill keeps its own words */ });
  }

  /** report(id, what, info) — `what` is a state name, or an error to classify (shared-reader errors carry `reason`) */
  function report(id, what, info) {
    if (typeof what === 'string' && (what === 'ok' || what === 'loading' || what === 'failed' || what === 'unobserved' || what === 'nodata')) return set(id, what, info);
    const c = classify(what);
    if (!c) return set(id, null);
    return set(id, c.state, Object.assign({}, c, info || {}));
  }

  /** request(id, p) — js/layer-rows.js hands every tracked request here. The newest request for a box is
      the one whose outcome counts (an older one settling late does not overwrite it). */
  function request(id, p) {
    if (!id) return;
    if (!p || typeof p.then !== 'function') {
      /* answered at once — whatever was in flight is superseded; a report made during the call stands */
      const r = recs.get(id);
      if (r && r.state === 'loading') set(id, null);
      return;
    }
    const rec = set(id, 'loading');
    rec.req = p;
    const mine = () => { const r = recs.get(id); return !!(r && r.req === p); };
    p.then(() => { if (mine() && recs.get(id).state === 'loading') { const r = set(id, 'ok'); if (r) r.req = p; } },
      (e) => { if (!mine()) return;
        /* (world-at-time) a request that settles after its box was held for the instant (js/layer-time-kernel.js
           sent the module its «off») no longer describes the box — the row says why it is not drawn, and a
           late refusal from the abandoned request must not overwrite that. MEASURED: the aircraft row read
           «couldn't load» on a 1960 map, its feed's last request rejecting after the hold. */
        if (recs.get(id).state === 'nodata') return;
        const r = report(id, e); if (r) r.req = p; });
  }

  /** healed(id, fix) — the self-heal repaired (or tried to repair) this box; kept and readable */
  function healed(id, fix) {
    const e = { id, fix: String(fix || ''), t: Date.now() };
    heals.push(e); if (heals.length > HEAL_MAX) heals.shift();
    const r = recs.get(id); if (r) r.healed = e;
    return e;
  }

  const pub = (r) => ({ id: r.id, state: r.state, reason: r.reason, status: r.status, message: r.message,
    retries: r.retries, since: r.since, label: labelOf(r.id), healed: r.healed ? Object.assign({}, r.healed) : null,
    /* (shell-experience) the words the row shows, and last night's check of the supplier asked (or null) */
    detail: SPEAKS(r.state) ? words(lang()).detail(r) + (r.upstreamWords ? ' ' + r.upstreamWords(lang()) : '') : null,
    url: r.url || null, upstream: r.upstream ? Object.assign({}, r.upstream) : null });

  return {
    set, report, request, healed, classify,
    get: (id) => { const r = recs.get(id); return r ? pub(r) : null; },
    /* every box with a state, for a reader with no DOM (Atlas) */
    snapshot: () => Array.from(recs.values()).map(pub),
    heals: () => heals.map((e) => Object.assign({}, e)),
    on: (f) => { subs.add(f); return () => subs.delete(f); },
    /* the current language, injected by the module that knows it (js/data-layers.js has HOST.lang) */
    useLang: (f) => { if (typeof f === 'function') { lang = f; for (const id of recs.keys()) paint(id); } },
    repaint: () => { for (const id of recs.keys()) paint(id); },
    /* the box's next change is a new attempt or the reader switching it off — either way the old
       outcome no longer describes it. Installed once on the app's document (below). */
    listen: (d) => {
      const on = (e) => {
        const cb = e.target;
        if (!cb || cb.type !== 'checkbox' || !cb.id || !recs.has(cb.id)) return;
        try { if (!(cb.closest && cb.closest('#layer-dropdown'))) return; } catch (_) { return; }
        set(cb.id, null);
      };
      d.addEventListener('change', on, true);
      return on;
    },
  };
}

/* the app's one instance */
export const layerState = makeLayerState({ doc: typeof document !== 'undefined' ? document : null, notify });

/* ══ (shell-experience) 「IntMap のいま」— THE STATUS PAGE'S HANDLE, KEPT HERE SO IT COSTS NOTHING ═════════
   The page (js/service-status.js) reads this file's records, last night's measurement and the browser's
   own state, and is fetched the first time anyone opens it. This module is already on the boot path and
   already the owner of 「what went wrong with a layer」, so the handle lives here rather than adding a
   module to every start-up (npm run check:perf). The records are HANDED to the page (`layers`), not read
   back through window.IntMapLayerState — js/service-status.js is also loaded raw by sources.html, which
   has no layers and must not import this file's dependencies.
   Readers: Settings ▸ IntMap, now (index.html #btn-status-page — one document listener below), Atlas
   (js/atlas-cap-system.js imports this for `diagnose`; system.module discovers window.IntMapStatus). */
const statusPageModule = () => import('./service-status.js');
const statusCtx = () => ({ layers: layerState.snapshot });
export const statusPage = {
  open: () => statusPageModule().then((m) => m.open(statusCtx())),
  close: () => statusPageModule().then((m) => m.close()),
  toggle: () => statusPageModule().then((m) => (m.shown() ? m.close() : m.open(statusCtx()))),
  describe: () => statusPageModule().then((m) => m.describe(statusCtx())),
};
/* ══ (ops-next) 「新着」— THE WHAT'S-NEW PAGE'S HANDLE, BESIDE THE STATUS PAGE'S AND FOR THE SAME REASON ══════
   js/whats-new.js is fetched the first time the page is opened or its button is first on screen; this file is
   already on the boot path and already holds the one listener for the status page's button, so the second
   page of the same kind (what IntMap says about itself) costs no module at start-up either.
   Readers: Settings ▸ 「新着」 (index.html #btn-whats-new), Atlas (`system.whatsNew` in js/atlas-cap-system.js,
   and system.module discovers window.IntMapWhatsNew). */
const whatsNewModule = () => import('./whats-new.js');
export const whatsNew = {
  open: () => whatsNewModule().then((m) => m.open()),
  close: () => whatsNewModule().then((m) => m.close()),
  toggle: () => whatsNewModule().then((m) => (m.shown() ? m.close() : m.open())),
  describe: (o) => whatsNewModule().then((m) => m.describe(o)),
};
/* the unread mark: counted the first time the button is on screen — never at start-up */
function watchWhatsNewButton(doc) {
  const btn = doc.getElementById('btn-whats-new');
  if (!btn || typeof IntersectionObserver !== 'function') return;
  const io = new IntersectionObserver((seen) => {
    if (!seen.some((e) => e.isIntersecting)) return;
    io.disconnect();
    whatsNewModule().then((m) => m.paintMark(btn)).catch(() => { /* no list: no mark */ });
  });
  io.observe(btn);
}
try {
  if (typeof document !== 'undefined') {
    layerState.listen(document);
    if (typeof window !== 'undefined') {
      bus.on('intmap-lang', () => layerState.repaint());
      window.IntMapLayerState = {
        get: layerState.get, snapshot: layerState.snapshot, heals: layerState.heals,
        report: layerState.report, on: layerState.on,
      };
      window.IntMapStatus = statusPage;   /* the name system.module discovers (window.IntMap*) */
      window.IntMapWhatsNew = whatsNew;   /* (ops-next) likewise */
      document.addEventListener('click', (e) => {
        const b = e.target && e.target.closest ? e.target.closest('#btn-status-page, #btn-whats-new') : null;
        if (!b) return;
        try { const sm = document.getElementById('settings-modal'); if (sm) sm.style.display = 'none'; } catch (_) { /* no settings */ }
        if (b.id === 'btn-whats-new') whatsNew.open(); else statusPage.open();
      });
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => watchWhatsNewButton(document), { once: true });
      else watchWhatsNewButton(document);
    }
  }
} catch (_) { /* headless */ }
