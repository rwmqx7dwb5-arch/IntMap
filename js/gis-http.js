/* ============================================================================
 *  IntMap · WHY A REMOTE READ FAILED — js/gis-http.js
 * ----------------------------------------------------------------------------
 *  The remote readers (js/gis-geotiff.js readUrl, js/gis-ogcapi.js) used to say one of two things when a
 *  public service did not answer: `fetch-failed` ("could not be made at all") and `http-status`.
 *  Measured against real services (dev-notes/2026-11-19-gis-live-probe.md) that hid three different
 *  facts, each of which asks the reader to do something different:
 *
 *    ① THE HOST ANSWERS BUT SENDS NO CORS HEADERS. A browser reports it as the same TypeError as a
 *      dead network ("Failed to fetch"). It is the commonest way a public bucket (Copernicus DEM, ESA
 *      WorldCover) cannot be read by a page, and no amount of retrying changes it. It IS observable: a
 *      `no-cors` HEAD to the same address resolves with an OPAQUE response exactly when the host is
 *      reachable and merely not readable from here. (Node has no CORS and never returns `opaque`, so
 *      a genuine network failure there is never relabelled.)
 *    ② THE SERVER SAID WHY. A 403/409 from an object store carries the reason in its body
 *      (`PublicAccessNotPermitted`, `AccessDenied`); dropping it leaves "HTTP 409" to be guessed at.
 *    ③ A LOGIN PAGE IS NOT A FILE. A data portal that redirects an anonymous request to a sign-in page
 *      answers 200 with HTML; that is not "the server ignores Range".
 *
 *  Nothing here knows a service by name: each is a fact about the response, read from the response.
 * ==========================================================================*/

const clip = (s, n) => String(s).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

/* the reason string for a request that threw; `doFetch` is the caller's fetch (tests hand a fake) */
export async function explainFetchFailure(url, doFetch, err, signal) {
  /* an error that already says WHY (js/gis-fetch.js: the data relay refused, the budget is spent, the stop switch is on) is not
     re-diagnosed: a no-cors probe would find the host reachable and call a refused relay «the host sends no CORS headers» */
  if (err && err.explained && typeof err.explained === 'object') return err.explained;
  const base = String((err && err.message) || err);
  if (typeof doFetch !== 'function' || signal?.aborted) return { reason: base };
  try {
    const probe = await doFetch(url, { method: 'HEAD', mode: 'no-cors', signal });
    if (probe && probe.type === 'opaque') {
      return { reason: 'cors-blocked: the host answers, but sends no Access-Control-Allow-Origin, so a browser page cannot read it', corsBlocked: true };
    }
  } catch (_) { /* the probe failing too means the failure was real */ }
  return { reason: base };
}

async function responseExcerpt(res) {
  if (!res.body?.getReader) return typeof res.text === 'function' ? res.text() : '';
  // The displayed message is at most 200 characters. Allow UTF-8 length and some leading markup.
  const prefix = new Uint8Array(1024);
  const reader = res.body.getReader();
  let count = 0;
  try {
    while (count < prefix.length) {
      const { value, done } = await reader.read();
      if (done) break;
      const bytes = value.subarray(0, prefix.length - count);
      prefix.set(bytes, count);
      count += bytes.length;
    }
    return new TextDecoder().decode(prefix.subarray(0, count));
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

/* extra facts about a response that is not the data: what the server said, and where it sent us */
export async function describeResponse(url, res) {
  const out = {};
  try {
    if (res.redirected && res.url) {
      const to = new URL(res.url);
      if (to.origin !== new URL(url).origin) out.redirectedTo = to.origin + to.pathname;
    }
  } catch (_) { }
  /* the data relay (js/gis-fetch.js) says where a request ended up in a header, because a synthetic response has no `url` */
  try { const via = res.headers && typeof res.headers.get === 'function' ? res.headers.get('x-gis-redirected-to') : null; if (via) out.redirectedTo = String(via); } catch (_) { }
  try {
    if (res.status >= 400 && typeof res.text === 'function') {
      const t = clip(await responseExcerpt(res), 200);
      if (t) out.serverSaid = t;
    }
  } catch (_) { }
  return out;
}

/* a 200 that is HTML where bytes or JSON were asked for: a page, not the data */
export function looksLikeAPage(res) {
  const ct = res && res.headers && typeof res.headers.get === 'function' ? res.headers.get('content-type') : null;
  return !!ct && /^text\/html/i.test(ct);
}

export function strongEtag(value) {
  return typeof value === 'string' && /^"[^"\x00-\x20\x7f]*"$/.test(value) ? value : null;
}

export function rangeMetadata(value, from, to, length) {
  const match = /^bytes\s+(\d+)-(\d+)\/(\d+)$/i.exec(value || '');
  if (!match) return null;
  const [start, end, total] = match.slice(1).map(Number);
  return Number.isSafeInteger(total) && total > from && start === from &&
    end === Math.min(total - 1, to) && length === end - start + 1 ? { start, end, total } : null;
}

/* STAC API Item Search merges headers and body into the original request.
   The response URL, including any redirect, resolves relative links. */
export function stacNextRequest(first, current, link) {
  if (!link) return null;
  const invalid = { ok: false, why: 'stac-next-invalid', detail: { reason: 'invalid method, URL, headers or body' } };
  try {
    if (typeof link.href !== 'string' || !link.href.trim()) return invalid;
    const url = new URL(link.href, current.url);
    if (url.origin !== new URL(first.url).origin || url.protocol !== 'https:' || url.username || url.password) return invalid;
    const method = String(link.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'POST') return invalid;
    const headers = new Headers(link.merge ? first.headers : undefined);
    for (const [name, value] of new Headers(link.headers)) headers.set(name, value);
    if (link.body != null && (typeof link.body !== 'object' || Array.isArray(link.body) || method !== 'POST')) return invalid;
    return { ok: true, url: url.href, method, headers: Object.fromEntries(headers),
      ...(method === 'POST' ? { body: { ...(link.merge ? first.body : null), ...link.body } } : {}) };
  } catch (_) { return invalid; }
}

export function stacRequestInit(request) {
  const headers = new Headers(request.headers);
  if (!headers.has('accept')) headers.set('accept', 'application/geo+json, application/json');
  if (request.method === 'POST' && !headers.has('content-type')) headers.set('content-type', 'application/json');
  return { method: request.method, headers: Object.fromEntries(headers),
    ...(request.method === 'POST' ? { body: JSON.stringify(request.body) } : {}) };
}

/* The band array belongs to the asset's file order. An asset array overrides
   the item array as a whole. Scalar defaults still apply to each band. */
export function stacRasterBands(asset, item) {
  const assetBands = asset?.bands ?? asset?.['raster:bands'];
  const bands = assetBands ?? item?.bands ?? item?.['raster:bands'];
  const fields = {
    data_type: ['data_type'], unit: ['unit'], nodata: ['nodata'],
    scale: ['raster:scale', 'scale'], offset: ['raster:offset', 'offset'],
    spatial_resolution: ['raster:spatial_resolution', 'spatial_resolution', 'gsd'],
  };
  const pick = (object, keys, field) => {
    for (const key of keys) {
      const v = object?.[key];
      if (field === 'nodata' ? Number.isFinite(v) || ['nan', 'inf', '-inf'].includes(v)
        : field === 'spatial_resolution' ? Number.isFinite(v) && v > 0
        : field === 'scale' || field === 'offset' ? Number.isFinite(v)
        : typeof v === 'string' && v.trim() !== '') return v;
    }
    return null;
  };
  function classifications(object) {
    const classes = object?.['classification:classes'];
    const bitfields = object?.['classification:bitfields'];
    const stated = {
      ...(Array.isArray(classes) && classes.length && { classes }),
      ...(Array.isArray(bitfields) && bitfields.length && { bitfields }),
    };
    return Object.keys(stated).length ? stated : null;
  }
  // Asset-scope classes describe the single band of an asset. Item-scope
  // classifications can describe a model rather than any raster at all.
  const assetClassification = !Array.isArray(bands) || bands.length <= 1 ? classifications(asset) : null;
  const defaults = Object.fromEntries(Object.entries(fields).map(([field, keys]) => [field, pick(asset, keys, field)]));
  const inherited = Object.fromEntries(Object.entries(fields).map(([field, keys]) => [field, pick(item, keys, field)]));
  if ((!Array.isArray(bands) || !bands.length) &&
      !assetClassification && Object.values(defaults).every(v => v === null) && Object.values(inherited).every(v => v === null)) return null;
  return (Array.isArray(bands) && bands.length ? bands : [null]).map(band => {
    const resolved = { name: band?.name ?? null }, sources = {};
    for (const [field, keys] of Object.entries(fields)) {
      const own = pick(band, keys, field);
      const bandOverride = assetBands != null ? own : null;
      resolved[field] = bandOverride ?? defaults[field] ?? own ?? inherited[field];
      if (resolved[field] != null) sources[field] = bandOverride != null ? 'band' : defaults[field] != null ? 'asset' : own != null ? 'item-band' : 'item';
    }
    const bandClassification = classifications(band);
    const classification = assetBands != null ? bandClassification ?? assetClassification : assetClassification ?? bandClassification;
    if (classification) {
      resolved.classification = classification;
      sources.classification = classification === assetClassification ? 'asset' : assetBands != null ? 'band' : 'item-band';
    }
    return { ...resolved, sources, ...(!Array.isArray(bands) || !bands.length ? { defaultsOnly: true } : {}) };
  });
}

export function stacAssetResolution(asset, item) {
  const gsd = (value) => Number.isFinite(value?.gsd) && value.gsd > 0 ? value.gsd : null;
  const own = gsd(asset), value = own ?? gsd(item);
  return { gsd: value, gsdSource: own != null ? 'asset' : value != null ? 'item' : null };
}

export function pixelQualityPolicies(quality) {
  return quality == null ? [] : Array.isArray(quality.all) ? quality.all : [quality];
}

export function stacAssetRelease(asset, item) {
  const release = record => Object.fromEntries(Object.entries(record || {}).filter(([name, value]) =>
    /^(?:version|(?:[\w-]+:)?(?:product_version|processing_version|processing_baseline)|(?:product|processing):version)$/.test(name) &&
    (typeof value === 'string' ? value.trim() : typeof value === 'number' && Number.isFinite(value))));
  const byAsset = release(asset), byItem = release(item);
  return Object.keys(byAsset).length || Object.keys(byItem).length ? { asset: byAsset, item: byItem } : null;
}

export function stacAssetTime(asset, properties) {
  const read = value => {
    if (typeof value?.datetime === 'string' && value.datetime) return value.datetime;
    if (value?.start_datetime || value?.end_datetime) return (value.start_datetime || '..') + '/' + (value.end_datetime || '..');
    return null;
  };
  const own = read(asset);
  const datetime = own ?? read(properties);
  return { datetime, datetimeSource: own ? 'asset' : datetime ? 'item' : null };
}

export function stacContinuation(endpoint, first, next, query) {
  return 'stac-request:' + JSON.stringify({ endpoint, first, next, query });
}

export function readStacContinuation(token, endpoint) {
  if (typeof token !== 'string' || !token.startsWith('stac-request:')) return null;
  try {
    const saved = JSON.parse(token.slice('stac-request:'.length));
    if (saved.endpoint !== endpoint) return { ok: false };
    const base = { url: endpoint, method: 'GET' };
    const first = stacNextRequest(base, base, { ...saved.first, href: saved.first?.url, merge: false });
    const next = stacNextRequest(base, base, { ...saved.next, href: saved.next?.url, merge: false });
    return first?.ok && next?.ok ? { ok: true, first, next, query: saved.query } : { ok: false };
  } catch (_) { return { ok: false }; }
}

export async function* stacItemPages(first, getJson, { signal, start = first, maxPages = Infinity } = {}) {
  const seen = new Set();
  let request = start, pages = 0;
  while (request) {
    if (signal?.aborted) { yield { ok: false, why: 'cancelled', pages }; return; }
    const init = stacRequestInit(request);
    const key = JSON.stringify([request.url, init]);
    if (seen.has(key) || pages >= maxPages) {
      yield { ok: false, why: 'item-pages-incomplete', nextRequest: request,
        detail: { pages, reason: seen.has(key) ? 'repeated-next-link' : 'page-guard' } };
      return;
    }
    seen.add(key);
    const result = await getJson(request.url, init, signal);
    if (signal?.aborted) { yield { ok: false, why: 'cancelled', pages }; return; }
    if (!result.ok) { yield { ...result, nextRequest: request }; return; }
    const items = result.json?.features;
    if (!Array.isArray(items) || items.some(item => !item || typeof item !== 'object')) {
      yield { ok: false, why: 'not-json', detail: { reason: 'no-valid-features-member' }, nextRequest: request };
      return;
    }
    const link = result.json.links?.find?.(value => value?.rel === 'next') ?? null;
    const next = stacNextRequest(first, { url: result.url || request.url }, link);
    pages++;
    yield { ok: true, items, url: result.url || request.url, pages, next: link, nextRequest: next?.ok ? next : null,
      matched: result.json.numberMatched ?? result.json.context?.matched ?? null };
    if (next && !next.ok) { yield next; return; }
    request = next;
  }
}
