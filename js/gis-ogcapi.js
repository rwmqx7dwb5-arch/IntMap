/* ============================================================================
 *  IntMap · FEATURES AT A URL — window.IntMapGisOgcApi   (js/gis-ogcapi.js)
 * ----------------------------------------------------------------------------
 *  The vector twin of js/gis-cog.js. Until this file a vector dataset could arrive only from a file
 *  the reader held or from a layer the map already drew; a government's or an open-data portal's
 *  feature service — which is what OGC API – Features (OGC 17-069r4, the successor to WFS) is —
 *  could be looked at in a browser and not analysed.
 *
 *  ⚠ WHAT IT DOES: GET <collection>/items?f=json&bbox=…&limit=…, follow the server's own
 *  `rel=next` link, and hand back GeoJSON features plus a `coverage` that says whether the server
 *  said anything more follows. It registers nothing (js/gis-atlas.js does).
 *  ⚠ NO CAP IS INVENTED HERE. Without a stated `limit` one page is read — the server's own page size —
 *  and the next link is handed back as `next`; with one, pages are read until that many arrived (the
 *  last page may overshoot, which is reported rather than cut: cutting would make `next` skip rows).
 *  ⚠ `completeness: 'all'` IS THE SERVER'S STATEMENT, NOT A GUESS: no next link on the last page
 *  (and, when the server counts, numberMatched equal to what arrived). Anything else is 'partial'
 *  with a reason, and the cursor — which is the next link itself — travels as `next`.
 *  ⚠ A CURSOR IS A URL THE CALLER SENT BACK, AND A CALLER MAY BE WRONG OR HOSTILE: it is followed only
 *  when it is https and on the SAME ORIGIN as the collection it belongs to, so a cursor cannot be a
 *  way to make the page fetch an address the reader never named. A server whose next link repeats
 *  itself is stopped (`ogc-next-loop`); a next link on another origin is refused (`ogc-next-elsewhere`).
 *  ⚠ TIME: `datetime` is part of the Core of OGC API – Features (Part 1), so `time` is sent on
 *  `/items` as it is on a STAC search.
 *  ⚠ ATTRIBUTE CONDITIONS (`filter`, CQL2 text) ARE SENT ONLY WHEN THE SERVER STATES THEM: the API's
 *  /conformance is read first, and a server that does not list a Features-filter class and CQL2 text is
 *  REFUSED BY NAME (`ogc-filter-not-declared`) — a condition the server silently ignores comes back as a
 *  complete-looking answer to a different question. Column selection is still not sent (named by
 *  js/gis-atlas.js).
 *  ⚠ STAC request continuations carry the endpoint, original query and next request.
 *  The original headers and body remain the base of every next link with `merge:true`.
 *  ⚠ CRS: the default of the standard is CRS84 (lon/lat), which is what the dataset is registered as.
 * ==========================================================================*/

import { explainFetchFailure, describeResponse, stacNextRequest, stacRequestInit, stacRasterBands, stacAssetTime, stacAssetRelease, stacContinuation, readStacContinuation } from './gis-http.js';
import { reachingFetch } from './gis-fetch.js';
import { asBox, boundsOf, hasArea, splitBox } from './gis-catalog-search.js';

export function makeGisOgcApi() {
  const bad = (why, detail) => (detail === undefined ? { ok: false, why: why } : { ok: false, why: why, detail: detail });
  const isNum = (v) => typeof v === 'number' && isFinite(v);

  function httpsUrl(s, base) {
    let u;
    try { u = new URL(String(s), base); } catch (_) { return bad('url-invalid', { url: String(s).slice(0, 200) }); }
    if (u.protocol !== 'https:') return bad('url-not-https', { protocol: u.protocol });
    if (u.username || u.password) return bad('url-has-credentials', { host: u.host });
    return { ok: true, url: u };
  }

  /* the collection's /items address from whatever the caller gave: …/collections/x or …/collections/x/items */
  function itemsUrl(u) {
    const x = new URL(u.href);
    x.hash = '';
    x.pathname = x.pathname.replace(/\/+$/, '');
    if (!/\/items$/.test(x.pathname)) x.pathname += '/items';
    return x;
  }

  /* conformance classes that state "this server evaluates a CQL2 text filter on /items" (Features Part 3
     names the class features-filter / filter; CQL2 itself names cql2-text). Both must be stated. */
  const hasClass = (list, re) => list.some((c) => typeof c === 'string' && re.test(c));
  async function filterDeclared(items, o) {
    const root = new URL(items.href);
    root.search = '';
    const at = root.pathname.indexOf('/collections/');
    root.pathname = (at >= 0 ? root.pathname.slice(0, at) : root.pathname.replace(/\/[^/]*$/, '')) + '/conformance';
    const doFetch = reachingFetch(o.fetch);
    if (!doFetch) return false;
    try {
      const res = await doFetch(root.href, { headers: { Accept: 'application/json' }, signal: o.signal });
      if (!res || res.status < 200 || res.status > 299) return false;
      const j = await res.json();
      const list = (j && Array.isArray(j.conformsTo)) ? j.conformsTo : [];
      return hasClass(list, /ogcapi-features-3\/[^/]+\/conf\/(features-)?filter$/) && hasClass(list, /cql2\/[^/]+\/conf\/cql2-text$/);
    } catch (_) { return false; }
  }

  async function getJson(href, o, request) {
    const doFetch = reachingFetch(o.fetch);
    if (!doFetch) return bad('fetch-failed', { url: href, reason: 'no-fetch-in-this-runtime' });
    const init = stacRequestInit(request);
    if (o.signal) init.signal = o.signal;
    let res;
    try { o.signal?.throwIfAborted(); res = await doFetch(href, init); o.signal?.throwIfAborted(); }
    catch (e) { return o.signal?.aborted ? bad('cancelled') : bad('fetch-failed', Object.assign({ url: href }, await explainFetchFailure(href, doFetch, e, o.signal))); }
    if (!res || res.status < 200 || res.status > 299) return bad('http-status', Object.assign({ url: href, status: res ? res.status : null }, res ? await describeResponse(href, res) : {}));
    let j;
    try { j = await res.json(); } catch (_) { return bad(o.signal?.aborted ? 'cancelled' : 'ogc-not-json', { url: href }); }
    if (o.signal?.aborted) return bad('cancelled');
    if (!j || typeof j !== 'object' || j.type !== 'FeatureCollection' || !Array.isArray(j.features)) {
      return bad('ogc-not-features', { url: href, got: (j && typeof j === 'object' && j.type) ? String(j.type) : typeof j });
    }
    return { ok: true, json: j, url: res.url || href };
  }

  const nextLink = (j) => (Array.isArray(j.links) ? j.links.find((x) => x && x.rel === 'next' && typeof x.href === 'string') : null) || null;

  /* readItems(url, {bounds?:[w,s,e,n], limit?:int, cursor?:string, fetch?, signal?})
       → { ok:true, features, next, coverage } | { ok:false, why, detail } */
  const splitCursor = 'ogc-windows:';
  async function readItems(url, o = {}) {
    const box = asBox(o.bounds);
    const windows = box ? splitBox(box).filter(hasArea).map(boundsOf) : [];
    const resuming = typeof o.cursor === 'string' && o.cursor.startsWith(splitCursor);
    if (!resuming) {
      const native = await readBoxItems(url, o);
    if (o.search || o.cursor || o.recovery || windows.length !== 2 || native.why !== 'http-status' ||
          ![400, 422].includes(native.detail?.status)) return native;
    } else if (o.search || windows.length !== 2) return bad('cursor-not-recognised');
    let cursors = [null, null];
    if (resuming) {
      try {
        const saved = JSON.parse(o.cursor.slice(splitCursor.length));
        if (JSON.stringify(saved.bounds) !== JSON.stringify(boundsOf(box)) || !Array.isArray(saved.cursors) ||
            saved.cursors.length !== 2 || !saved.cursors.every(value => value == null || value === false || typeof value === 'string')) return bad('cursor-not-recognised');
        cursors = saved.cursors;
      } catch (_) { return bad('cursor-not-recognised'); }
    }
    const parts = await Promise.all(windows.map((bounds, index) => cursors[index] === false
      ? null : readBoxItems(url, { ...o, bounds, cursor: cursors[index] })));
    const answered = parts.filter(part => part?.ok);
    if (o.signal?.aborted) return bad('cancelled');
    if (!answered.length) return parts.find(Boolean) || bad('cursor-not-recognised');
    const features = [], ids = new Set();
    let unidentified = 0, duplicates = 0;
    for (const part of answered) for (const f of part.features) {
      if (typeof f?.id === 'string' || typeof f?.id === 'number') {
        const id = JSON.stringify([f.collection ?? null, f.id]);
        if (ids.has(id)) { duplicates++; continue; }
        ids.add(id);
      } else unidentified++;
      features.push(f);
    }
    const bounds = boundsOf(box);
    const nextCursors = parts.map((part, index) => !part ? false : part.ok ? part.next || false : cursors[index]);
    const next = nextCursors.some(value => value !== false) ? splitCursor + JSON.stringify({ bounds, cursors: nextCursors }) : null;
    const all = !resuming && parts.every(part => part?.coverage?.completeness === 'all');
    const count = key => answered.reduce((sum, part) => sum + part.coverage[key], 0);
    return { ok: true, features, next, coverage: {
      completeness: all ? 'all' : 'partial', reason: all ? 'both-windows-exhausted' : 'antimeridian-windows-partial',
      requested: bounds, served: all ? bounds : null, count: features.length, received: count('received'),
      unique: unidentified ? null : ids.size, duplicates: duplicates + count('duplicates'), numberMatched: null,
      pages: count('pages'), continues: !!next, asOf: null,
      parts: parts.map((part, index) => part?.ok ? part.coverage : {
        requested: windows[index], served: null, ...(part ? { interruption: part } : { previouslyExhausted: true }),
      }),
    } };
  }

  async function readBoxItems(url, o) {
    const q = o || {};
    const base = httpsUrl(url);
    if (!base.ok) return base;
    /* `search`: a STAC item-search endpoint (…/search), which is addressed as it stands and takes `datetime` */
    const items = q.search ? new URL(base.url.href) : itemsUrl(base.url);
    const endpoint = items.href;
    const saved = q.search ? readStacContinuation(q.cursor, endpoint) : null;
    if (saved && !saved.ok) return bad('cursor-not-recognised', { reason: 'cursor-of-another-search' });
    if (q.limit != null && !(Number.isInteger(q.limit) && q.limit > 0)) return bad('bad-param', { param: 'limit', value: q.limit });
    const box = asBox(q.bounds);
    if (q.bounds != null && (!box || !splitBox(box).some(hasArea))) return bad('bad-param', { param: 'bounds', value: q.bounds });
    const b = saved?.query?.bounds ?? (box ? boundsOf(box) : null);

    const post = !!q.search && q.method === 'POST';
    if (q.method != null && q.method !== 'GET' && q.method !== 'POST') return bad('bad-param', { param: 'method', value: q.method });
    if (q.method === 'POST' && !q.search) return bad('bad-param', { param: 'method', value: 'POST', reason: 'post-is-for-stac-search' });
    if (q.filter != null && (typeof q.filter !== 'string' || !q.filter.trim())) return bad('bad-param', { param: 'filter', value: q.filter });
    const resumesRequest = !!saved;
    if (post && q.cursor && !resumesRequest) return bad('cursor-not-recognised', { reason: 'post-search-requires-request-cursor' });
    const hasTime = q.time != null && q.time !== '';
    let body = null;
    let href;
    if (resumesRequest) {
      href = items.href;
    } else if (q.cursor != null && q.cursor !== '') {
      const c = httpsUrl(q.cursor);
      if (!c.ok || c.url.origin !== items.origin) return bad('cursor-not-recognised', { reason: 'cursor-of-another-origin' });
      href = c.url.href;
    } else {
      if (!q.search) items.searchParams.set('f', 'json');
      if (b) items.searchParams.set('bbox', b.slice(0, 4).join(','));
      if (q.limit != null) items.searchParams.set('limit', String(q.limit));
      if (post) {
        body = {};
        if (b) body.bbox = b.slice(0, 4);
        if (q.limit != null) body.limit = q.limit;
        if (hasTime) body.datetime = String(q.time);
        if (Array.isArray(q.collections)) body.collections = q.collections.map(String);
        if (Array.isArray(q.ids)) body.ids = q.ids.map(String);
        if (q.intersects && typeof q.intersects === 'object') body.intersects = q.intersects;
        if (q.query && typeof q.query === 'object') body.query = q.query;
        if (q.filter != null) { body.filter = q.filter; body['filter-lang'] = 'cql2-text'; }
        href = items.href;
      } else {
        if (hasTime) items.searchParams.set('datetime', String(q.time));
        if (q.search) {
          for (const k of ['collections', 'ids']) if (Array.isArray(q[k])) items.searchParams.set(k, q[k].join(','));
          for (const k of ['intersects', 'query']) if (q[k] && typeof q[k] === 'object') items.searchParams.set(k, JSON.stringify(q[k]));
        }
        if (q.filter != null) {
          if (!q.search && !(await filterDeclared(items, q))) return q.signal?.aborted ? bad('cancelled') : bad('ogc-filter-not-declared', { url: items.href, needs: 'features-filter + cql2-text in /conformance' });
          items.searchParams.set('filter', q.filter);
          items.searchParams.set('filter-lang', 'cql2-text');
        }
        href = items.href;
      }
    }

    const recovery = q.recovery;
    const features = recovery?.features?.slice() || [];
    const seen = new Set(recovery?.seen);
    const ids = new Set(recovery?.ids);
    let received = recovery?.received || 0, duplicates = recovery?.duplicates || 0, unidentified = recovery?.unidentified || 0;
    let pages = recovery?.pages || 0, matched = recovery?.matched ?? null, next = null;
    let postNext = false;
    let interruption = null, nextRequest = null;
    let first = { url: href, method: post ? 'POST' : 'GET', ...(post ? { body } : {}) };
    let request = first;
    if (saved) { first = saved.first; request = saved.next; }
    if (recovery) {
      const addresses = [recovery.first?.url, recovery.request?.url].map(url => httpsUrl(url));
      if (addresses.some(a => !a.ok || a.url.origin !== items.origin)) return bad('cursor-not-recognised');
      first = recovery.first;
      request = recovery.request;
    }
    let sawInstant = recovery?.sawInstant || false, sawInterval = recovery?.sawInterval || false;
    for (;;) {
      const key = JSON.stringify([request.url, stacRequestInit(request)]);
      if (seen.has(key)) return bad('ogc-next-loop', { url: href, pages: pages });
      const r = await getJson(request.url, q, request);
      if (!r.ok) {
        if (!pages) return r;
        if (r.why === 'cancelled') return { ...r, checkpoint: {
          first, request, features, seen: [...seen], ids: [...ids], received, duplicates, unidentified, pages, matched, sawInstant, sawInterval,
        } };
        interruption = r;
        postNext = request.method === 'POST' || !!Object.keys(request.headers || {}).length;
        nextRequest = request;
        next = request.url;
        break;
      }
      seen.add(key);
      pages++;
      for (const f of r.json.features) {
        received++;
        if (f && (typeof f.id === 'string' || typeof f.id === 'number')) {
          const id = JSON.stringify([f.collection ?? null, f.id]);
          if (ids.has(id)) { duplicates++; continue; }
          ids.add(id);
        } else unidentified++;
        if (q.search && f && typeof f === 'object') {
          const pr = { ...f.properties };
          if (f.id != null) pr.stac_id = String(f.id);
          if (f.collection != null) pr.stac_collection = String(f.collection);
          let base = r.url;
          const self = f.links?.find?.(link => link?.rel === 'self' && typeof link.href === 'string');
          if (self) { try { base = new URL(self.href, base).href; } catch (_) { /* use the response URL */ } }
          for (const [key, asset] of Object.entries(f.assets || {})) {
            if (typeof asset?.href !== 'string' || !asset.href) continue;
            try { pr['asset:' + key] = new URL(asset.href, base).href; } catch (_) { continue; }
            const bands = stacRasterBands(asset, f.properties);
            if (bands) pr['asset-bands:' + key] = JSON.stringify(bands);
            const release = stacAssetRelease(asset, f.properties);
            if (release) pr['asset-release:' + key] = JSON.stringify(release);
            const observation = stacAssetTime(asset, f.properties);
            if (observation.datetime) pr['asset-time:' + key] = JSON.stringify(observation);
          }
          if (typeof pr.datetime === 'string') {
            sawInstant = true;
            pr.stac_start = pr.stac_end = pr.datetime;
          } else if (pr.start_datetime || pr.end_datetime) {
            sawInterval = true;
            pr.stac_start = pr.start_datetime ?? null;
            pr.stac_end = pr.end_datetime ?? null;
          }
          features.push({ ...f, properties: pr });
        } else features.push(f);
      }
      if (isNum(r.json.numberMatched)) matched = r.json.numberMatched;
      const nl = nextLink(r.json);
      next = nl ? nl.href : null;
      if (next) {
        const nu = httpsUrl(next, r.url);
        if (!nu.ok || nu.url.origin !== items.origin) return bad('ogc-next-elsewhere', { next: String(next).slice(0, 200), expected: items.origin });
        next = nu.url.href;
      }
      const continuation = q.search ? stacNextRequest(first, { url: r.url }, nl) : next && { url: next, method: 'GET' };
      if (continuation?.ok === false) return continuation;
      const requiresRequest = continuation?.method === 'POST' || !!Object.keys(continuation?.headers || {}).length;
      /* a limit was stated: keep reading until that many have arrived; none stated: one page */
      if (!next || q.limit == null || received >= q.limit) {
        /* A body or custom headers cannot travel as a URL cursor. */
        if (next && requiresRequest) { postNext = true; nextRequest = continuation; }
        break;
      }
      request = continuation;
      href = next;
    }

    const more = next != null;
    if (postNext && q.search) {
      next = stacContinuation(endpoint, first, nextRequest, { bounds: b });
    }
    /* numberMatched counts the WHOLE result, so it is comparable with what arrived only when this call
       started at the beginning — a page reached by a cursor is a part, and is not 'short' for being one */
    const fromStart = !(q.cursor != null && q.cursor !== '');
    const short = (fromStart && !more && matched != null && matched !== features.length);
    const reasons = [];
    if (duplicates) reasons.push('duplicate-feature-ids');
    if (more) reasons.push('server-has-a-next-page');
    if (short) reasons.push('server-counts-more-than-arrived');
    if (interruption) reasons.push('page-request-interrupted');
    /* ⚠ A PAGE REACHED BY A CURSOR IS A PART OF THE RESULT EVEN WHEN IT IS THE LAST: the dataset holds this
       page, not the collection, so it is never 'all' — `continues:false` is what says nothing follows it */
    if (!fromStart) reasons.push('page-reached-by-cursor');
    return {
      ok: true, features: features, next: more ? next : null,
      ...(more && q.search && postNext ? { nextRequest } : {}),
      ...(sawInterval ? { time: { kind: 'interval', startField: 'stac_start', endField: 'stac_end' } }
        : sawInstant ? { time: { kind: 'instant', field: 'datetime' } } : {}),
      coverage: {
        completeness: reasons.length ? 'partial' : 'all',
        reason: reasons.length ? reasons.join(',') : 'server-stated-no-next-page',
        requested: b, served: reasons.length ? null : b,
        ...(interruption ? { interruption } : {}),
        count: features.length, received, unique: unidentified ? null : ids.size, duplicates, numberMatched: matched, pages: pages, continues: more,
        asOf: null,
      },
    };
  }

  /* the acquisition fields this source can honour — the others are refused by name by the caller */
  const supports = ['bounds', 'limit', 'cursor', 'time', 'filter', 'method'];
  const supportsSearch = [...supports, 'collections', 'ids', 'intersects', 'query'];
  return { readItems, supports, supportsSearch };
}
