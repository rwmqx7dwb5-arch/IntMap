/* ============================================================================
 *  IntMap · OVERTURE MAPS, READ BY WINDOW — window.IntMapGisOverture   (js/gis-overture.js)
 * ----------------------------------------------------------------------------
 *  Overture Maps (Linux Foundation) publishes ~90 M places, ~2.5 G buildings, addresses, administrative
 *  areas, roads and base-map features as GeoParquet on a public bucket, one release a month. Nobody can
 *  load that, and nobody has to: a question about Tokyo Bay's ports needs the rows inside Tokyo Bay.
 *
 *      release()                       which release is the latest (the STAC catalogue says; never typed here)
 *      themes({release})               the themes and types that release holds
 *      plan({theme,type,bbox})         WHICH FILES a window touches — nothing of their rows is read
 *      query({theme,type,bbox,where})  the rows of a window, as GeoJSON features, with what was read
 *      acquire(...)                    query() registered as a dataset of the registry (window.IntMapData)
 *      worldNodes(result)              the same rows as world-graph nodes (`ids.gers`) + identifier-history rows
 *
 *  ══ HOW A WINDOW IS READ WITHOUT DOWNLOADING A PLANET (measured 2026-11-20) ═══════════════════════
 *   ① STAC (stac.overturemaps.org) states each file's extent         → files that cannot touch the window are dropped
 *   ② the Parquet footer states every row group's `bbox` min/max     → row groups that cannot touch it are dropped
 *   ③ pass 1 reads ONLY `bbox` + the columns of the conditions        → the matching row numbers
 *   ④ pass 2 reads the other columns for the row groups that matched  → the features
 *  Files are written spatially sorted, so ② prunes: a 1°×1° window over Tokyo opened 48 of 512 row groups.
 *
 *  ⚠ WHY NOT DuckDB-WASM (decided by measurement, not taste). It does the same range reads, but ships a
 *  ~30 MB WASM engine, needs `wasm-unsafe-eval` under a strict CSP, and pulls a full SQL planner for a job
 *  that is: prune by two statistics, read two columns, filter. hyparquet is 0.5 MB of JavaScript, loaded
 *  only when this module runs (a dynamic import → its own chunk). Measured on the Asia places file, 1°²
 *  over Tokyo (1.0 M rows scanned): objects-per-row 46 s → column chunks + 8 parallel reads 8.4 s.
 *  What it costs: one footer per touched file (≈3 MB, 3-6 s) — held in memory afterwards.
 *  ⚠ A SERVER-SIDE READER IS NOT NEEDED: both hosts answer `Access-Control-Allow-Origin: *` and Range
 *  (measured). A server would only add a copy of the same bytes, and a place to be paid for.
 *
 *  ══ ⚠⚠⚠ THREE CLAIMS A COUNT CANNOT TELL APART (the same three js/gis-remote.js separates) ══════════
 *    ① every row this RELEASE holds for the window was read       — `coverage` (js/gis-sources.js coverageOf)
 *    ② a row's bounding box meets the window                      — `windowTest:'bbox-intersects'`: for a
 *      polygon that is a SUPERSET of «the geometry meets the window»; a point is exact
 *    ③ this is everything that exists in the world                — `worldCompleteness:'unproven'`, ALWAYS
 *  And: a row that Overture drops next month is not «never existed» — see GERS below.
 *
 *  ══ ⚠⚠⚠ A RELEASE EXPIRES; AN IDENTIFIER DOES NOT STAY (GERS) ════════════════════════════════════
 *  The bucket keeps a release for 60 days (`x-amz-expiration` on every object, measured), so a URL typed
 *  into code is dead by January: the release is READ from the catalogue each time (`latest`). An
 *  identifier (GERS id) is Overture's name for a real-world object, and it CHANGES — Overture's own
 *  figure for 2026-11-18 is ~6.5 % churn. So what is stored about an object is never the id alone: it is
 *  the id AND the source records it was made from (`sources[].dataset/record_id`, STATED by Overture on
 *  the row) AND the release. Two ids of two releases that carry the same source record are the same
 *  object *by the source's statement*; nothing here guesses a successor from position or name.
 *
 *  ══ ⚠⚠⚠ A LICENCE IS A VALUE THAT THE ROW STATES ═════════════════════════════════════════════════
 *  Overture is not one licence: measured on 2026-11-20, places are CDLA-Permissive-2.0, buildings and roads
 *  ODbL-1.0 (from OSM, Google, Microsoft…), addresses CC-BY-4.0 per country. Every row says so in
 *  `sources[].license`. The dataset's licence is the verbatim SET of those values the answer contains —
 *  never a guess for «Overture», never a claim when no row states one. The record is written in the
 *  vocabulary of js/data-governance.js (publisher, licence, attribution, asOf, cadence, builtBy…), so the
 *  same account(), freshness() and attribution() that judge a shipped bundle judge this.
 *
 *  ⚠ NOTHING HERE FETCHES BY A FRIEND'S URL: every address passes publicUrl() (https, no credentials, no
 *  private host) — a catalogue's `href` is data, not an instruction. EVERYTHING IS INSIDE THE FACTORY and
 *  window.* is read at CALL time, so this imports in Node with no DOM; every collaborator can be passed in
 *  (`deps`) and the tests do exactly that.
 * ==========================================================================*/

import { validateRangeResponse } from './gis-http.js';

export function makeGisOverture(deps) {
  return (function () {
    const D = deps || {};
    const WIN = () => { try { return (typeof window !== 'undefined' && window) || null; } catch (_) { return null; } };
    const pick = (k, g) => (D[k] !== undefined ? D[k] : (WIN() && WIN()[g]) || null);
    const now = () => (typeof D.now === 'function' ? D.now() : Date.now());

    /* 観測 2026-11-20: https://stac.overturemaps.org/catalog.json answers 200 JSON with ACAO `*`, `latest`
       and one child per release. 失効条件: Overture moves its catalogue — this is then reported as
       `catalogue-unreachable`, and edited here, once. */
    const STAC = 'https://stac.overturemaps.org';
    /* 観測 2026-11-20: every item of the catalogue names its file at `assets.aws.href` on this host (an `azure` copy also exists and is not read).
       This is the host Privacy §4 names (scripts/outbound-hosts.json): a catalogue that points elsewhere is data that is NOT FETCHED — the
       disclosure is the contract, not the catalogue. 失効条件: Overture moves its bucket — `host-not-disclosed` says so, and it is edited here, once. */
    const DATA_HOSTS = ['overturemaps-us-west-2.s3.us-west-2.amazonaws.com'];
    /* Overture's own statement of its terms and credit; the page that says which theme is under which licence */
    const TERMS_URL = 'https://docs.overturemaps.org/attribution/';
    const PUBLISHER = 'Overture Maps Foundation';
    /* The DATA_SOURCES row (js/reference-data.js) that pays the attribution — matched by value */
    const CREDIT_ROW = 'Overture Maps Foundation (places, buildings, addresses, divisions, transportation, base — GeoParquet, monthly release)';
    /* 観測: Overture publishes monthly (2026-09-23 · 10-21 · 11-18). 失効条件: it announces another cadence. */
    const CADENCE = 'P1M';
    // Revalidate the monthly release pointer hourly so a long-lived tab can discover publication and hotfixes.
    const CATALOGUE_MAX_AGE = 60 * 60 * 1000;
    const ROOT_CATALOGUE = STAC + '/catalog.json';
    const READ_PARALLEL = 8;   /* 観測 2026-11-20: 1 → 46 s, 8 → 8.4 s for the same 98 reads; a browser holds 6 per host, the rest queue */
    /* the contact lists of a place: ~30 % of a row group's bytes and most of its decode time, and rarely what a window question is about — read when named in `columns` */
    const RUN_GAP = 1500;     /* 観測 2026-11-20: a page holds ~1-2 k rows of a column; a wider gap decodes a page the match does not need */
    const STREAM_ROWS = 1024; /* At most one decoded slice is offered to the sink before it acknowledges; one Parquet page can exceed this. */
    const CONTACT = ['websites', 'emails', 'socials', 'phones'];
    const FOOTER_KEEP = 4;     /* a footer parses to a few MB of statistics; the 4 most recent are kept */
    const RANGE_CACHE_BYTES = 32 * 1024 * 1024;
    const OVERTURE_COVERING = { xmin: ['bbox', 'xmin'], ymin: ['bbox', 'ymin'], xmax: ['bbox', 'xmax'], ymax: ['bbox', 'ymax'] };

    const REFUSALS = [
      'bad-param', 'url-not-public', 'catalogue-unreachable', 'release-unknown', 'theme-unknown', 'type-unknown',
      'column-unknown', 'op-unknown', 'host-not-disclosed', 'fetch-failed', 'http-status', 'not-json', 'reader-unavailable',
      'read-failed', 'cancelled', 'add-failed',
    ];
    const refuse = (why, detail) => (detail === undefined ? { ok: false, why: why } : { ok: false, why: why, detail: detail });

    /* the comparisons are js/gis-ops.js's CONDITION_OPS, spelled the same — one vocabulary for a `where` */
    const OPS = ['>=', '>', '<=', '<', '==', '!=', 'contains', 'in', 'between'];

    /* ── the wire ────────────────────────────────────────────────────────────────────────── */
    function publicUrl(raw) {
      const R = pick('remote', 'IntMapGisRemote');
      if (R && typeof R.publicUrl === 'function') return R.publicUrl(raw);
      let u;
      try { u = new URL(String(raw)); } catch (_) { return refuse('url-not-public', { url: String(raw), reason: 'unparseable' }); }
      if (u.protocol !== 'https:') return refuse('url-not-public', { url: String(raw), reason: 'not-https' });
      if (u.username || u.password) return refuse('url-not-public', { url: u.origin, reason: 'credentials-in-url' });
      const h = u.hostname.toLowerCase();
      if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.internal') || /^[\d.]+$/.test(h) || h.includes(':')) return refuse('url-not-public', { url: u.origin, reason: 'private-or-literal-host' });
      return { ok: true, url: u.href };
    }

    /* a host is fetched only when it is one the privacy statement names */
    const hostIn = (url, hosts) => { try { return hosts.indexOf(new URL(url).hostname) >= 0; } catch (_) { return false; } };
    const dataHosts = () => (Array.isArray(D.dataHosts) ? D.dataHosts : DATA_HOSTS);
    const stacHost = () => (D.stacHost ? [D.stacHost] : [new URL(STAC).hostname]);

    const jsonCache = new Map();
    async function fetchJson(url, signal, refresh = false) {
      const ok = publicUrl(url);
      if (!ok.ok) return ok;
      if (!hostIn(ok.url, stacHost())) return refuse('host-not-disclosed', { host: new URL(ok.url).hostname, disclosed: stacHost() });
      if (signal?.aborted) return refuse('cancelled');
      const mutable = ok.url === ROOT_CATALOGUE;
      const cached = jsonCache.get(ok.url);
      if (cached && (!mutable || (!refresh && now() - cached.fetchedAt < CATALOGUE_MAX_AGE))) return cached;
      const doFetch = (typeof D.fetch === 'function') ? D.fetch : ((typeof fetch === 'function') ? fetch : null);
      if (!doFetch) return refuse('fetch-failed', { url: ok.url, reason: 'no-fetch-in-this-runtime' });
      let res;
      try {
        res = await doFetch(ok.url, {
          signal: signal || undefined, headers: { Accept: 'application/json' },
          ...(mutable && { cache: 'no-cache' }),
        });
      }
      catch (e) { return (signal && signal.aborted) ? refuse('cancelled') : refuse('catalogue-unreachable', { url: ok.url, reason: String((e && e.message) || e) }); }
      if (!res || !res.ok) return refuse('http-status', { url: ok.url, status: res ? res.status : null });
      let json;
      try { json = await res.json(); } catch (_) { return refuse('not-json', { url: ok.url }); }
      if (signal?.aborted) return refuse('cancelled');
      const out = { ok: true, json: json, url: ok.url, fetchedAt: now() };
      jsonCache.set(ok.url, out);
      return out;
    }

    /* ── ① the catalogue: release → theme → type → files ──────────────────────────────────── */
    async function release(o) {
      const opt = o || {};
      const cached = jsonCache.get(ROOT_CATALOGUE);
      const r = await fetchJson(ROOT_CATALOGUE, opt.signal, opt.refresh === true);
      if (!r.ok) return r;
      const c = r.json || {};
      const kids = (Array.isArray(c.links) ? c.links : []).filter((l) => l && l.rel === 'child' && l.href);
      const releases = kids.map((l) => ({ version: relVersion(l.href), href: l.href, latest: l.latest === true }));
      const latest = (typeof c.latest === 'string' && c.latest) || (releases.find((x) => x.latest) || {}).version || null;
      const want = opt.version != null ? String(opt.version) : latest;
      const hit = releases.find((x) => x.version === want);
      if (!hit) {
        if (opt.version != null && r === cached && !opt.refresh) return release({ ...opt, refresh: true });
        return refuse('release-unknown', { asked: want, releases: releases.map((x) => x.version) });
      }
      return {
        ok: true, version: hit.version, latest: latest, releases: releases.map((x) => x.version), href: hit.href,
        /* the date of the release, said as a date: the version is «YYYY-MM-DD.n» */
        asOf: (/^\d{4}-\d{2}-\d{2}/.exec(hit.version) || [null])[0],
        registry: c.registry || null,
        retrievedAt: new Date(now()).toISOString().slice(0, 10),
      };
    }
    /* a release's own name is the last-but-one path segment of its catalogue address */
    function relVersion(href) { const p = String(href).split('/').filter(Boolean); return p.length >= 2 ? p[p.length - 2] : String(href); }

    async function themes(o, selected) {
      const rel = selected || await release(o);
      if (!rel.ok) return rel;
      const top = await fetchJson(rel.href, o && o.signal);
      if (!top.ok) return top;
      const tl = (Array.isArray(top.json.links) ? top.json.links : []).filter((l) => l && l.rel === 'child' && l.href);
      const out = [];
      const results = await pool(tl, READ_PARALLEL, (l) => fetchJson(l.href, o && o.signal));
      for (let i = 0; i < tl.length; i++) {
        if (!results[i].ok) return results[i];
        const name = (results[i].json && results[i].json.id) || relVersion(tl[i].href);
        const cols = (Array.isArray(results[i].json.links) ? results[i].json.links : []).filter((l) => l && l.rel === 'child' && l.href);
        out.push({ theme: String(name), catalogue: tl[i].href, pmtiles: ((results[i].json.links || []).find((l) => l.rel === 'pmtiles') || {}).href || null,
          types: cols.map((l) => ({ type: relVersion(l.href), collection: l.href })) });
      }
      return { ok: true, release: rel, themes: out };
    }

    /* the files of one type, with the extent STAC states for each — one request (collection.json) */
    async function collectionOf(theme, type, o, selected) {
      const t = await themes(o, selected);
      if (!t.ok) return t;
      const th = t.themes.find((x) => x.theme === String(theme));
      if (!th) return refuse('theme-unknown', { asked: theme, themes: t.themes.map((x) => x.theme) });
      const ty = th.types.find((x) => x.type === String(type));
      if (!ty) return refuse('type-unknown', { theme: theme, asked: type, types: th.types.map((x) => x.type) });
      const c = await fetchJson(ty.collection, o && o.signal);
      if (!c.ok) return c;
      const items = (Array.isArray(c.json.links) ? c.json.links : []).filter((l) => l && l.rel === 'item' && l.href);
      /* extent.bbox[0] is the union; [i+1] is item i's — verified against the item itself below */
      const ext = ((c.json.extent || {}).spatial || {}).bbox || [];
      return { ok: true, release: t.release, theme: th.theme, type: ty.type, collection: c.json, items: items, extents: ext.slice(1) };
    }

    const boxesOf = (b) => {
      if (!Array.isArray(b) || b.length !== 4 || b.some((x) => typeof x !== 'number' || !isFinite(x))) return null;
      const w = b[0], s = b[1], e = b[2], n = b[3];
      if (s > n || s < -90 || n > 90 || w < -180 || w > 180 || e < -180 || e > 180) return null;
      return w <= e ? [{ w: w, s: s, e: e, n: n }] : [{ w: w, s: s, e: 180, n: n }, { w: -180, s: s, e: e, n: n }];   /* a window across the antimeridian is two */
    };
    const meets = (bx, a) => boxesOf(a)?.some((x) =>
      bx.some((q) => x.w <= q.e && x.e >= q.w && x.s <= q.n && x.n >= q.s)) ?? false;

    /* the address of a file is DATA from a catalogue (⚠ not an instruction): it is public or it is refused, here, before anything opens it */
    function assetOf(it) {
      const a = (it.assets && (it.assets.aws || Object.values(it.assets).find((x) => x && /parquet/i.test(String(x.href))))) || null;
      if (!a || !a.href) return null;
      const ok = publicUrl(a.href);
      if (!ok.ok) return ok;
      if (!hostIn(ok.url, dataHosts())) return refuse('host-not-disclosed', { host: new URL(ok.url).hostname, disclosed: dataHosts() });
      return { ok: true, href: ok.url };
    }

    /* WHICH FILES — and nothing of their rows. */
    async function plan(o, selected) {
      const opt = o || {};
      const boxes = opt.bbox == null ? [{ w: -180, s: -90, e: 180, n: 90 }] : boxesOf(opt.bbox);
      if (!boxes) return refuse('bad-param', { param: 'bbox', expects: '[west,south,east,north] in degrees' });
      const c = await collectionOf(opt.theme, opt.type, opt, selected);
      if (!c.ok) return c;
      let cand = [];
      for (let i = 0; i < c.items.length; i++) { const e = c.extents[i]; if (opt.exact || !e || meets(boxes, e)) cand.push(i); }
      const got = await pool(cand, READ_PARALLEL, (i) => fetchJson(c.items[i].href, opt.signal));
      let mismatched = false;
      const files = [];
      for (let k = 0; k < cand.length; k++) {
        if (!got[k].ok) return got[k];
        const it = got[k].json, e = c.extents[cand[k]];
        if (e && Array.isArray(it.bbox) && it.bbox.some((v, j) => Math.abs(v - e[j]) > 1e-9)) mismatched = true;
        const asset = assetOf(it);
        if (asset && !asset.ok) return asset;
        if (it.bbox && asset && meets(boxes, it.bbox)) files.push({ index: cand[k], id: it.id, bbox: it.bbox, rows: (it.properties || {}).num_rows == null ? null : Number((it.properties || {}).num_rows), rowGroups: (it.properties || {}).num_row_groups == null ? null : Number((it.properties || {}).num_row_groups), url: asset.href });
      }
      /* the extents of collection.json did not line up with its items → read EVERY item, never guess which file a window meets */
      if (mismatched && cand.length !== c.items.length) {
        const all = await pool(c.items, READ_PARALLEL, (l) => fetchJson(l.href, opt.signal));
        files.length = 0;
        for (const g of all) {
          if (!g.ok) return g;
          const it = g.json, asset = assetOf(it);
          if (asset && !asset.ok) return asset;
          if (it.bbox && asset && meets(boxes, it.bbox)) files.push({ index: null, id: it.id, bbox: it.bbox, rows: (it.properties || {}).num_rows == null ? null : Number((it.properties || {}).num_rows), rowGroups: null, url: asset.href });
        }
      }
      return { ok: true, release: c.release, theme: c.theme, type: c.type, license: c.collection.license == null ? null : String(c.collection.license), bbox: boxes, files: files, filesTotal: c.items.length, extentsAligned: !mismatched };
    }

    /* ── the Parquet reader: hyparquet, loaded only now; a test passes `deps.parquet` ────────── */
    let readerP = null;
    function reader() {
      if (D.parquet) return Promise.resolve(D.parquet);
      if (readerP) return readerP;
      readerP = (async () => {
        const { openParquet, readParquet } = await import('./gis-geoparquet.js');
        const footers = new Map();
        const ranges = new Map(), pendingRanges = new Map();
        let cacheBytes = 0;
        const fetchData = D.fetch || globalThis.fetch;
        async function fetchRange(url, from, end, io, signal, expected) {
          const response = await fetchData(url, { headers: { Range: 'bytes=' + from + '-' + end }, cache: 'no-cache', redirect: 'error', signal });
          io.requests++;
          if (response.status !== 206) {
            await response.body?.cancel?.();
            throw new Error('Expected a partial response, received ' + response.status);
          }
          const span = end - from + 1;
          const header = validateRangeResponse(response, from, end, span, expected);
          if (!header.ok) {
            await response.body?.cancel?.();
            throw new Error(header.reason + ' for bytes ' + from + '-' + end);
          }
          const buffer = await response.arrayBuffer();
          signal?.throwIfAborted();
          io.bytes += buffer.byteLength;
          if (buffer.byteLength !== span) throw new Error('Unexpected Parquet byte range length');
          return { buffer, total: header.total, etag: header.etag };
        }
        function remember(key, buffer) {
          if (buffer.byteLength > RANGE_CACHE_BYTES) return;
          ranges.set(key, buffer);
          cacheBytes += buffer.byteLength;
          while (cacheBytes > RANGE_CACHE_BYTES) {
            const oldest = ranges.keys().next().value;
            cacheBytes -= ranges.get(oldest).byteLength;
            ranges.delete(oldest);
          }
        }

        async function range(url, key, a, b, io, signal, version) {
          signal?.throwIfAborted();
          if (a === b) return new ArrayBuffer(0);
          if (ranges.has(key)) {
            const hit = ranges.get(key);
            ranges.delete(key); ranges.set(key, hit);
            return hit;
          }
          let pending = pendingRanges.get(key);
          if (!pending) {
            const ctl = new AbortController();
            pending = { ctl, clients: 0 };
            const load = async () => {
              const { buffer: value } = await fetchRange(url, a, b - 1, io, ctl.signal, version);
              if (!ctl.signal.aborted) remember(key, value);
              return value;
            };
            pendingRanges.set(key, pending);
            pending.promise = load().finally(() => {
              if (pendingRanges.get(key) === pending) pendingRanges.delete(key);
            });
          }
          pending.clients++;
          return new Promise((resolve, reject) => {
            const cancel = () => {
              if (--pending.clients === 0) {
                if (pendingRanges.get(key) === pending) pendingRanges.delete(key);
                pending.ctl.abort();
              }
              reject(signal.reason);
            };
            signal?.addEventListener('abort', cancel, { once: true });
            const finish = (done) => (value) => {
              if (signal?.aborted) return;
              signal?.removeEventListener('abort', cancel);
              pending.clients--;
              done(value);
            };
            pending.promise.then(finish(resolve), finish(reject));
          });
        }
        return {
          /* → { rowGroups:[{start,rows,bbox:[w,s,e,n]|null}], columns:[{name,nested}], numRows, io } */
          async open(url, io, version, signal) {
            const { total: byteLength, etag } = await fetchRange(url, 0, 0, io, signal, { requireEtag: true });
            const identity = { total: byteLength, etag };
            const key = JSON.stringify([version, url, byteLength, etag]);
            if (footers.has(key)) {
              const f = footers.get(key); footers.delete(key); footers.set(key, f);
              return { ...f, file: f.forRead(io, signal) };
            }
            const forRead = (receipt, activeSignal) => ({ byteLength, slice: (a, b = byteLength) =>
              range(url, key + ':' + a + ':' + b, a, b, receipt, activeSignal, identity) });
            const file = forRead(io, signal);
            const { file: unusedFile, ...metadata } = await openParquet(file, { defaultCovering: OVERTURE_COVERING });
            const footer = { ...metadata, url, identity, forRead };
            footers.set(key, footer);
            while (footers.size > FOOTER_KEEP) footers.delete(footers.keys().next().value);
            return { ...footer, file };
          },
          /* → { get(column,row) } for rows [rowStart,rowEnd) of the named columns */
          read: readParquet,
        };
      })();
      readerP.catch(() => { readerP = null; });
      return readerP;
    }

    /* ── conditions: the same shape as every other `where` ({field, op, value}) ──────────────── */
    const dig = (v, path) => { let x = v; for (let i = 0; i < path.length; i++) { if (x == null) return null; x = x[path[i]]; } return x == null ? null : x; };
    const plain = (v) => {
      if (typeof v !== 'bigint') return v;
      const number = Number(v);
      return Number.isSafeInteger(number) ? number : String(v);
    };
    function holds(c, v) {
      // Keep Parquet integer comparisons on their original BigInt value; convert only when publishing a cell.
      const x = v;
      if (x == null) return false;   /* a missing value satisfies no comparison — it is not a 0 and not an «other» */
      switch (c.op) {
        case '==': return x === c.value || String(x) === String(c.value);
        case '!=': return !(x === c.value || String(x) === String(c.value));
        case '>': return x > c.value;
        case '>=': return x >= c.value;
        case '<': return x < c.value;
        case '<=': return x <= c.value;
        case 'in': return c.value.some((y) => y === x || String(y) === String(x));
        case 'between': return x >= c.value[0] && x <= c.value[1];
        case 'contains': return Array.isArray(x) ? x.some((y) => String(y).toLowerCase().includes(String(c.value).toLowerCase())) : String(x).toLowerCase().includes(String(c.value).toLowerCase());
        default: return false;
      }
    }
    function conditionsOf(where) {
      if (where == null) return { ok: true, list: [] };
      if (!Array.isArray(where)) return refuse('bad-param', { param: 'where', expects: '[{field, op, value}]' });
      const list = [];
      for (const w of where) {
        if (!w || typeof w.field !== 'string' || !w.field) return refuse('bad-param', { param: 'where', expects: '[{field, op, value}]' });
        const op = w.op == null ? '==' : String(w.op);
        if (OPS.indexOf(op) < 0) return refuse('op-unknown', { op: op, ops: OPS.slice() });
        if ((op === 'in' && !Array.isArray(w.value)) || (op === 'between' && !(Array.isArray(w.value) && w.value.length === 2))) return refuse('bad-param', { param: 'where', op: op, expects: op === 'in' ? 'an array' : '[low, high]' });
        list.push({ field: w.field, op: op, value: w.value, path: w.field.split('.') });
      }
      return { ok: true, list: list };
    }

    /* ── ③④ one file: prune the row groups, scan, then read the rows that matched ────────────── */
    async function pool(items, n, fn) {
      const out = new Array(items.length);
      let next = 0;
      await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
        while (next < items.length) {
          const index = next++;
          out[index] = await fn(items[index]);
        }
      }));
      return out;
    }

    async function exactWindowOf(boxes) {
      const { makeGisGeometry } = await import('./gis-geometry.js');
      const geometry = makeGisGeometry();
      await geometry.ready();
      const { intersects } = geometry.attempt;
      const shapes = [];
      for (const { w, s, e, n } of boxes) {
        // Keep the pieces under a hemisphere so their boundaries have an unambiguous longitude winding.
        const parts = Math.max(1, Math.ceil((e - w) / 120));
        for (let i = 0; i < parts; i++) {
          const left = w + (e - w) * i / parts, right = w + (e - w) * (i + 1) / parts;
          if (w === e && s === n) shapes.push({ type: 'Point', coordinates: [w, s] });
          else if (w === e || s === n) shapes.push({ type: 'LineString', coordinates: [[left, s], [right, n]] });
          else shapes.push({ type: 'Polygon', coordinates: [[[left, s], [right, s], [right, n], [left, n], [left, s]]] });
        }
      }
      return geometry => {
        if (!geometry) return { ok: true, value: false };
        let unknown;
        for (const shape of shapes) {
          const relation = intersects(geometry, shape);
          if (relation.ok && relation.value) return relation;
          if (!relation.ok) unknown ??= relation;
        }
        return unknown || { ok: true, value: false };
      };
    }

    async function readFile(P, f, boxes, conds, outCols, io, signal, version, deliver, need, publish, streaming, exact) {
      let h;
      try { h = await P.open(f.url, io, version, signal); }
      catch (e) { return refuse(signal?.aborted ? 'cancelled' : 'read-failed', { url: f.url, message: String(e?.message || e) }); }
      const names = h.columns.map((c) => c.name);
      for (const c of conds) if (names.indexOf(c.path[0]) < 0) return refuse('column-unknown', { column: c.path[0], columns: names });
      const sel = h.rowGroups.filter((g) => !g.bbox || meets(boxes, g.bbox));
      const condRoots = conds.map((c) => c.path[0]).filter((v, i, a) => a.indexOf(v) === i);
      const primary = h.geoParquet?.primaryColumn || 'geometry';
      const covering = Object.values(h.covering || OVERTURE_COVERING);
      const scanCols = uniq([...covering.map(path => path[0]), ...condRoots]);
      const walk = async (g) => {
        if (signal && signal.aborted) return refuse('cancelled');
        let r;
        try { r = await P.read(h, g.start, g.start + g.rows, scanCols); } catch (e) { return refuse(signal?.aborted ? 'cancelled' : 'read-failed', { url: f.url, message: String((e && e.message) || e) }); }
        const rows = [];
        for (let i = g.start; i < g.start + g.rows; i++) {
          const b = covering.map(([root, ...path]) => dig(r.get(root, i), path));
          if (!b.every(Number.isFinite) || !meets(boxes, b)) continue;
          let ok = true;
          for (const c of conds) { if (!holds(c, dig(r.get(c.path[0], i), c.path.slice(1)))) { ok = false; break; } }
          if (ok) rows.push(i);
        }
        if (exact) {
          const selected = [];
          for (const run of runsFor(rows)) {
            if (signal?.aborted) return refuse('cancelled');
            const shapes = await P.read(h, run.from, run.to, [primary]);
            for (const i of run.rows) {
              const relation = exact(shapes.get(primary, i));
              if (!relation.ok) return refuse('read-failed', { url: f.url, row: i, reason: relation.why });
              if (relation.value) selected.push(i);
            }
          }
          return { ok: true, rows: selected };
        }
        return { ok: true, rows };
      };
      /* pass 2: only the row groups that matched, only the columns the features carry */
      const want = (outCols && outCols.length) ? outCols.filter((c) => names.indexOf(c) >= 0) : names.filter((n) => n !== 'bbox' && CONTACT.indexOf(n) < 0);
      if (!want.includes(primary) && names.includes(primary)) want.push(primary);
      if (want.indexOf('id') < 0 && names.indexOf('id') >= 0) want.push('id');
      if (want.indexOf('sources') < 0 && names.indexOf('sources') >= 0) want.push('sources');
      /* a run is a stretch of matching rows with no gap wider than RUN_GAP, read as one range (the byte cache makes
         the second range of a column chunk free of network); rows 5 and 9000 of a group are two runs, not one read
         that decodes everything between them */
      const runsFor = (rows) => {
        if (!rows.length) return [];
        const runs = [];
        let prev = rows[0], mem = [rows[0]];
        for (let k = 1; k < rows.length; k++) {
          if (rows[k] - prev > RUN_GAP || ((streaming || exact) && rows[k] - mem[0] >= STREAM_ROWS)) {
            runs.push({ from: mem[0], to: prev + 1, rows: mem }); mem = [];
          }
          mem.push(rows[k]); prev = rows[k];
        }
        runs.push({ from: mem[0], to: prev + 1, rows: mem });
        return runs;
      };
      const decode = async (run) => {
        if (signal && signal.aborted) return refuse('cancelled');
        let r;
        try { r = await P.read(h, run.from, run.to, want); } catch (e) { return refuse(signal?.aborted ? 'cancelled' : 'read-failed', { url: f.url, message: String((e && e.message) || e) }); }
        const rows = run.rows.map(i => Object.fromEntries(want.map(c => [c === primary ? 'geometry' : c, plain(r.get(c, i))])));
        return { ok: true, rows };
      };
      let scanned = 0, matched = 0, groups = 0, matchedGroups = 0, requestedRows = 0;
      while (groups < sel.length && matched < need) {
        // Keep source order across concurrently decoded runs. A streaming
        // reader sees each decoded group before the next batch is scanned.
        const width = Number.isFinite(need) ? Math.min(READ_PARALLEL, Math.max(1, need - matched))
          : streaming ? READ_PARALLEL : sel.length;
        const batch = sel.slice(groups, groups + width);
        const outcomes = await pool(batch, READ_PARALLEL, walk);
        const runs = [];
        for (let i = 0; i < outcomes.length; i++) {
          const x = outcomes[i];
          if (!x.ok) return x;
          scanned += batch[i].rows;
          matched += x.rows.length;
          if (x.rows.length) matchedGroups++;
          const rows = x.rows.slice(0, deliver - requestedRows);
          requestedRows += rows.length;
          runs.push(...runsFor(rows));
        }
        const decodeWidth = streaming ? 1 : READ_PARALLEL;
        for (let i = 0; i < runs.length; i += decodeWidth) {
          const decoded = await pool(runs.slice(i, i + decodeWidth), decodeWidth, decode);
          if (signal?.aborted) return refuse('cancelled');
          for (const x of decoded) {
            if (!x.ok) return x;
            await publish(x.rows);
            if (signal?.aborted) return refuse('cancelled');
          }
        }
        groups += batch.length;
      }
      return { ok: true, matched, identity: h.identity, exhausted: groups === sel.length,
        rowGroups: { total: h.rowGroups.length, read: groups, matched: matchedGroups }, scanned };
    }

    /* A row → a GeoJSON feature. What is flattened is what Overture states on the row, nothing computed. */
    function featureOf(rec, requested) {
      const p = {};
      const keep = (k, v) => { if (v != null && v !== '' && !(Array.isArray(v) && !v.length)) p[k] = plain(v); };
      for (const k of Object.keys(rec)) {
        const v = rec[k];
        if (k === 'geometry' || v == null) continue;
        if (typeof v === 'object' && requested?.includes(k)) {
          // The column store keeps scalar cells. Preserve the nested value as lossless JSON for an explicit projection.
          p[k === 'brand' ? 'brand_raw' : k] = JSON.stringify(v, (_key, value) => plain(value));
        }
        if (k === 'id') { keep('gers', v); continue; }
        if (k === 'names') { keep('name', v.primary); continue; }
        if (k === 'taxonomy') { keep('category', v.primary); keep('category_path', Array.isArray(v.hierarchy) ? v.hierarchy.join(' > ') : null); continue; }
        if (k === 'brand') { keep('brand', v.names && v.names.primary); keep('brand_wikidata', v.wikidata); continue; }
        if (k === 'addresses') { const a = v[0] || {}; keep('address', a.freeform); keep('locality', a.locality); keep('region', a.region); keep('postcode', a.postcode); keep('country', a.country); continue; }
        if (k === 'websites') { keep('website', v[0]); continue; }
        if (k === 'phones') { keep('phone', v[0]); continue; }
        if (k === 'sources') {
          const s = Array.isArray(v) ? v : [];
          keep('source_datasets', uniq(s.map((x) => x && x.dataset)).join('; '));
          keep('source_licences', uniq(s.map((x) => x && x.license)).join('; '));
          /* the records the row was MADE FROM, as Overture states them — the key a GERS change is followed by */
          const recs = s.filter((x) => x && x.record_id != null).map((x) => ({ dataset: x.dataset, record_id: String(x.record_id) }));
          if (recs.length) p.source_records = JSON.stringify(recs);
          continue;
        }
        if (typeof v === 'object') continue;
        p[k] = plain(v);
      }
      return { type: 'Feature', id: rec.id == null ? undefined : String(rec.id), geometry: rec.geometry || null, properties: p };
    }
    const uniq = (a) => a.filter((v, i) => v != null && v !== '' && a.indexOf(v) === i);

    /* ── query ───────────────────────────────────────────────────────────────────────────────── */
    async function query(o, selected) {
      const opt = o || {};
      const cs = conditionsOf(opt.where);
      if (!cs.ok) return cs;
      if (opt.limit != null && !(Number.isInteger(opt.limit) && opt.limit > 0)) return refuse('bad-param', { param: 'limit', expects: 'a positive integer' });
      if (opt.first === true && opt.limit == null) return refuse('bad-param', { param: 'limit', expects: 'a positive integer for first' });
      const pl = await plan(opt, selected);
      if (!pl.ok) return pl;
      const request = { bbox: opt.bbox, where: opt.where, columns: opt.columns, limit: opt.limit, first: opt.first === true, conditions: cs.list, exact: opt.exact === true };
      const run = D.readPlan || readPlan;
      return run(pl, request, { signal: opt.signal, onBatch: opt.onBatch, collect: opt.collect });
    }

    async function readPlan(pl, opt, { signal, onBatch, collect = true } = {}) {
      if (!collect && typeof onBatch !== 'function') return refuse('bad-param', { param: 'onBatch', reason: 'a stream requires a consumer' });
      let P;
      try { P = await reader(); } catch (e) { return refuse('reader-unavailable', { message: String((e && e.message) || e) }); }
      const io = { requests: 0, bytes: 0 };
      const t0 = now();
      const feats = collect ? [] : null;
      const exact = opt.exact ? await exactWindowOf(pl.bbox) : null;
      const licencesSeen = new Set(), filesDone = [];
      const rg = { total: 0, read: 0, matched: 0 };
      let scanned = 0;
      /* files one after another: each opens its own parallel pool, and one footer is the big cost */
      let available = 0, filesRead = 0, stopped = false, count = 0;
      const progress = () => ({ rowsDelivered: count, completedFiles: filesDone,
        remainingFiles: pl.files.slice(filesRead).map(({ id, bbox }) => ({ id, bbox })) });
      const failed = (why, detail) => refuse(why, { ...detail, progress: progress() });
      for (const f of pl.files) {
        if (signal?.aborted) return failed('cancelled');
        const left = opt.limit == null ? Infinity : opt.limit - count;
        const need = opt.first && opt.limit != null ? left + 1 : Infinity;
        const publish = async rows => {
          const batch = rows.map(row => featureOf(row, opt.columns || null));
          if (batch.length && onBatch) await onBatch({ features: batch, count: count + batch.length, filesRead: filesRead + 1, filesTotal: pl.files.length });
          for (const feature of batch) {
            if (collect) feats.push(feature);
            for (const licence of String(feature.properties.source_licences || '').split('; ')) if (licence) licencesSeen.add(licence);
          }
          count += batch.length;
        };
        let r;
        try {
          r = await readFile(P, f, pl.bbox, opt.conditions, Array.isArray(opt.columns) ? opt.columns : null, io, signal, pl.release.version, left, need, publish, !!onBatch, exact);
        } catch (e) {
          return failed(signal?.aborted ? 'cancelled' : 'read-failed', { message: String(e?.message || e) });
        }
        if (!r.ok) return failed(r.why, r.detail);
        filesDone.push({ id: f.id, bbox: f.bbox, complete: r.exhausted, ...(r.identity && { url: f.url, ...r.identity }) });
        filesRead++;
        available += r.matched;
        rg.total += r.rowGroups.total; rg.read += r.rowGroups.read; rg.matched += r.rowGroups.matched; scanned += r.scanned;
        if (opt.first && opt.limit != null && available > opt.limit) { stopped = !r.exhausted || filesRead < pl.files.length; break; }
      }
      const truncated = opt.limit != null && available > opt.limit;
      const licences = [...licencesSeen].sort();
      return {
        ok: true, release: pl.release, theme: pl.theme, type: pl.type, bbox: opt.bbox == null ? null : opt.bbox.slice(), where: opt.where || null,
        ...(collect && { features: feats }), count, available: stopped ? null : available, truncated,
        /* the three claims, separately (header) */
        windowTest: exact ? 'geometry-intersects' : 'bbox-intersects', worldCompleteness: 'unproven',
        read: { files: filesRead, filesInType: pl.filesTotal, rowGroups: rg, rowsScanned: scanned, requests: io.requests, bytes: io.bytes, ms: now() - t0, complete: !stopped },
        licences: licences, collectionLicense: pl.license,
        provenance: { ...provenanceOf(pl, licences, count), sourceFiles: filesDone },
      };
    }

    /* the governance record: js/data-governance.js's own spellings, so read() / account() / freshness() take it as it is */
    function provenanceOf(pl, licences, rows) {
      const rel = pl.release;
      const lic = licences.length ? licences.join('; ') : null;
      const rec = {
        kind: 'import',
        publisher: PUBLISHER,
        url: rel.href.replace(/catalog\.json$/, '') + pl.theme + '/' + pl.type + '/collection.json',
        retrievedAt: rel.retrievedAt,
        asOf: rel.asOf,
        release: rel.version,
        cadence: CADENCE,
        /* a BOOLEAN in the shared vocabulary: showing the credit is a condition of every licence Overture's rows state (CDLA-Permissive-2.0 keeps notices; ODbL and CC BY ask for attribution). The line shown is derived by attribution() from publisher + licence, and the DATA_SOURCES row `paidBy` names pays it. */
        attribution: true,
        licenceUrl: TERMS_URL,
        paidBy: CREDIT_ROW,
        builtBy: 'js/gis-overture.js',
        schema: STAC + '/' + rel.version + '/' + pl.theme + '/' + pl.type + '/collection.json',
        quality: { rows: rows },
      };
      /* ⚠ a row that states no licence yields NO `licence` member — silence is not a grant */
      if (lic) rec.licence = lic;
      return rec;
    }

    /* ── a result becomes a dataset of the registry (window.IntMapData) ──────────────────────── */
    function toDataset(res, o) {
      const opt = o || {};
      const data = pick('data', 'IntMapData');
      if (!data || typeof data.add !== 'function') return refuse('add-failed', { reason: 'no-dataset-registry' });
      if (!res || res.ok !== true) return refuse('bad-param', { param: 'result' });
      if (opt.signal?.aborted) return refuse('cancelled');
      const S = pick('sources', 'IntMapGisSources');
      let coverage = null;
      if (S && typeof S.coverageOf === 'function') {
        const bb = res.bbox ? { w: res.bbox[0], s: res.bbox[1], e: res.bbox[2], n: res.bbox[3] } : null;
        coverage = S.coverageOf({
          kind: 'features', requestedBox: bb, servedBox: bb, servedStated: !!bb, requestedTime: null, timeEstablished: false,
          limit: res.truncated ? res.count : null, fields: opt.columns || null, where: res.where, cursor: null,
          filteredBy: res.where ? 'reader' : null,
          count: res.count, available: res.available, truncated: res.truncated, shortOfStated: false,
          asOf: res.release.asOf, resolution: 'none', declaration: null,
          answerComplete: res.read.complete, supplied: true, continues: res.truncated ? null : false, viewEvidence: false,
        });
      }
      let ds;
      try {
        ds = data.add({
          title: opt.title ? String(opt.title) : ('Overture ' + res.theme + '/' + res.type + ' ' + res.release.version),
          ...(opt.chunked ? { chunked: opt.chunked } : { features: res.features }), sourceCrs: 'EPSG:4326',
          provenance: Object.assign({}, res.provenance, { coverage: coverage, windowTest: res.windowTest, worldCompleteness: res.worldCompleteness,
            recipe: acquisitionRecipe({ ...opt, theme: res.theme, type: res.type, bbox: res.bbox, where: res.where }, res.release.version),
            acquisitionLicences: res.licences, selection: { available: res.available, truncated: res.truncated, complete: res.read.complete } }),
        });
      } catch (e) { return refuse('add-failed', { message: e && e.message }); }
      return { ok: true, id: ds.id, dataset: ds, coverage: coverage };
    }
    function acquisitionRecipe(o, releaseVersion) {
      return structuredClone({ door: 'overture', theme: o.theme, type: o.type, release: releaseVersion,
        bbox: o.bbox ?? null, where: o.where ?? null, columns: o.columns ?? null, limit: o.limit ?? null, title: o.title ?? null,
        ...(o.first === true && { first: true }), ...(o.exact === true && { exact: true }) });
    }

    async function acquire(o) {
      const opt = o || {};
      const data = pick('data', 'IntMapData');
      if (!data || typeof data.add !== 'function') return refuse('add-failed', { reason: 'no-dataset-registry' });
      const heldFor = version => {
        const recipe = acquisitionRecipe(opt, version);
        const held = data.list?.().find(ds => !ds.stale && !ds.provenance?.edits && !ds.provenance?.semanticRevision &&
          data.sameMeaning?.(ds.provenance?.recipe, recipe));
        if (!held) return null;
        return { ok: true, id: held.id, dataset: held, reused: true, coverage: held.provenance.coverage,
          result: { count: held.count, release: version, licences: held.provenance.acquisitionLicences, ...held.provenance.selection,
            windowTest: held.provenance.windowTest,
            read: { rowGroups: { read: 0, total: 0 }, bytes: 0, requests: 0, ms: 0 } } };
      };
      if (opt.signal?.aborted) return refuse('cancelled');
      const heldVersion = opt.version != null && heldFor(String(opt.version));
      if (heldVersion) return heldVersion;
      const rel = await release(opt);
      if (!rel.ok) return rel;
      const held = heldFor(rel.version);
      if (held) return held;
      const { makeChunkStore } = await import('./gis-packed.js');
      const chunked = makeChunkStore();
      let registered = false;
      try {
        const digests = [], digest = globalThis.crypto?.subtle;
        const sha256 = async text => {
          const hash = await digest.digest('SHA-256', new TextEncoder().encode(text));
          return Array.from(new Uint8Array(hash), value => value.toString(16).padStart(2, '0')).join('');
        };
        const r = await query({ ...opt, collect: false, async onBatch(batch) {
          chunked.addFeatures(batch.features);
          await chunked.settle();
          if (chunked.spillError) throw new Error(chunked.spillError);
          if (digest) digests.push(await sha256(JSON.stringify(batch.features)));
          opt.signal?.throwIfAborted();
          await opt.onBatch?.(batch);
        } }, rel);
        if (!r.ok) return r;
        if (digest) r.provenance.acquiredContent = { algorithm: 'sha256/ordered-batch-json-sha256', digest: await sha256(JSON.stringify(digests)) };
        const d = toDataset(r, { ...opt, chunked });
        if (!d.ok) return d;
        registered = true;
        return Object.assign({}, d, { result: { count: r.count, read: r.read, release: r.release.version, licences: r.licences,
          available: r.available, truncated: r.truncated, complete: r.read.complete, windowTest: r.windowTest } });
      } finally {
        if (!registered) await chunked.dispose();
      }
    }

    /* ── the world graph: rows for world_graph_nodes (ids.gers) and for the identifier history ──
       A GERS id is Overture's name for an object. The node's `ref` is the page's own (type:id) and is NOT the
       GERS id, so a change of GERS id changes one value in `ids` and the history, never the object. */
    const TYPE_OF = { place: 'facility', building: 'building', building_part: 'building', segment: 'road_segment', connector: 'road_junction', division: 'admin_area', division_area: 'admin_area', boundary: 'admin_boundary', address: 'address' };
    function worldNodes(res) {
      if (!res || res.ok !== true) return refuse('bad-param', { param: 'result' });
      const type = TYPE_OF[res.type] || res.type.replace(/[^a-z_]/g, '_');
      const nodes = [], history = [];
      for (const f of res.features) {
        const p = f.properties || {};
        const g = f.geometry, pt = g && g.type === 'Point' ? g.coordinates : null;
        const recs = p.source_records ? safeJson(p.source_records) : [];
        const ref = type + ':gers-' + String(f.id);
        const ids = { gers: String(f.id) };
        /* the source records are identifiers too — one per dataset, the first the row states; the full list is in `facts` */
        const wd = p.brand_wikidata || p.wikidata; if (wd) ids.wikidata = String(wd);
        nodes.push({
          ref: ref, type: type, kind: p.category || p.subtype || p.class || res.type, name: p.name || '',
          country: null,   /* the table's `country` is ISO alpha-3 (the LNG seed); Overture states alpha-2 — kept in facts, not converted by a table kept here */
          lng: pt ? pt[0] : null, lat: pt ? pt[1] : null,
          provenance: pt ? 'source_coordinate' : null, ids: ids,
          facts: Object.assign({ overture: { theme: res.theme, type: res.type, release: res.release.version } },
            p.confidence != null ? { confidence: p.confidence } : {}, p.operating_status ? { operating_status: p.operating_status } : {}, p.address ? { address: p.address } : {}, p.country ? { country_iso2: p.country } : {}),
          sources: [{ name: PUBLISHER + ' ' + res.release.version, url: res.provenance.url, licence: p.source_licences || null }],
        });
        /* one history row per (id, release): which source records this id stood for in this release */
        history.push({ ref: ref, scheme: 'gers', id: String(f.id), release: res.release.version, status: 'present', source_records: recs, observed: res.release.retrievedAt });
      }
      return { ok: true, nodes: nodes, history: history };
    }
    const safeJson = (s) => { try { return JSON.parse(s); } catch (_) { return []; } };

    const API = {
      release, themes, plan, query, acquire, readPlan, toDataset, worldNodes, provenanceOf,
      refusals: () => REFUSALS.slice(), ops: () => OPS.slice(),
      /* what the Atlas door may ask of this module — one declaration, read by the door */
      actions: () => ['release', 'themes', 'plan', 'query', 'acquire'],
      /* the values this file states about Overture, published so a gate reads them from here */
      terms: () => ({ publisher: PUBLISHER, termsUrl: TERMS_URL, creditRow: CREDIT_ROW, cadence: CADENCE, stac: STAC }),
      _meets: meets, _boxes: boxesOf, _holds: holds,
    };
    try { const w = WIN(); if (w) w.IntMapGisOverture = API; } catch (_) { }
    return API;
  })();
}
