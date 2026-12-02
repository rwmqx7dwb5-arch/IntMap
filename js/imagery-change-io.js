/* ============================================================================
 *  IntMap · 画像変化の取得と実行 — 画像を探し、同じ格子に読み、js/imagery-change.js で比べる   (js/imagery-change-io.js)
 * ----------------------------------------------------------------------------
 *  4 種類の観測を、実在する公開の取得経路から読む。どれも利用条件を一次情報で読み、ブラウザからの読み出し（CORS・範囲読み）を
 *  実測した（2026-11-20、dev-notes/2026-11-20-satellite-change-analysis.md §1）:
 *
 *    optical    Sentinel-2 L2A（Earth Search の STAC ＋ sentinel-cogs の COG）。雲は SCL で画素ごとに落とす。
 *    sar        Sentinel-1 RTC（Microsoft Planetary Computer。地形補正済みの後方散乱）。同じ軌道方向・相対軌道の 2 時点だけを比べる。
 *    landcover  Impact Observatory の年次 10 m 土地被覆（Planetary Computer）。年ごとに同じ手法なので比べられる。
 *    embedding  AlphaEarth Foundations の年次衛星埋め込み（Source Cooperative の COG・CC BY 4.0）。64 次元・10 m。
 *
 *  ⚠ 読み出しは js/gis-cog.js（範囲読み・再標本化は nearest）。呼び出し側が範囲と画素数を述べ、こちらは雲の無い画素だけを残す。
 *  ⚠ 夜間光は含めない: 全球の数値（VIIRS DNB の年次合成）は登録が要る配布（EOG）か、地図タイルの画像（NASA GIBS・数値でない）で、
 *    ブラウザから匿名で読める数値の供給元を確認できなかった（理由は dev-notes）。標高は SAR の地形補正（RTC）が内部で使う。
 *  ⚠ Planetary Computer の COG は、同社の「データ認証 API」が匿名で配る短命の SAS トークンを付けて読む（トークンは作らず、
 *    API が返したものをそのまま使い、失効前に取り直す。URL 以外に利用者の情報は送らない）。
 * ==========================================================================*/
import { MIN_CHANGE_PIXELS, sclUsable, INDICES, reflectanceOf, normalisedDifference, pairedChange, classTransitions, aefVectors, embeddingChange, meanEmbedding, meanEmbeddingIn, toDecibel, pixelAreaKm2, evidenceOf, AEF_DIMS } from './imagery-change.js';

import { asBox, boundsOf, continuousBounds, hasArea, spatialRelation, splitBox, wrapLongitude } from './gis-catalog-search.js';
import { stacItemPages } from './gis-http.js';

export const SOURCES = Object.freeze({
  earthSearch: { url: 'https://earth-search.aws.element84.com/v1', host: 'earth-search.aws.element84.com', checked: '2026-11-20' },
  planetary: { stac: 'https://planetarycomputer.microsoft.com/api/stac/v1', sas: 'https://planetarycomputer.microsoft.com/api/sas/v1/token/', host: 'planetarycomputer.microsoft.com', checked: '2026-11-20' },
  aef: {
    base: 'https://data.source.coop/tge-labs/aef/v1/annual', s3: 's3://us-west-2.opendata.source.coop/tge-labs/aef/v1/annual/', host: 'data.source.coop',
    license: 'CC-BY-4.0', attribution: 'The AlphaEarth Foundations Satellite Embedding dataset is produced by Google and Google DeepMind.',
    years: [2017, 2025], dims: AEF_DIMS, checked: '2026-11-20',
  },
  s2: { license: 'Copernicus Sentinel data — free, full and open', attribution: 'Contains modified Copernicus Sentinel data', collection: 'sentinel-2-l2a' },
  s1: { license: 'CC-BY-4.0', attribution: 'Contains modified Copernicus Sentinel data, processed by Catalyst (Microsoft Planetary Computer)', collection: 'sentinel-1-rtc' },
  lulc: { license: 'CC-BY-4.0', collection: 'io-lulc-annual-v02' },
});

const dayMs = 86400000;
const isoDay = (t) => new Date(t).toISOString().slice(0, 10);

function validDay(day) {
  return typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)
    && Number.isFinite(Date.parse(day)) && isoDay(Date.parse(day)) === day;
}

function annualPeriods(a) {
  const before = periodOf(a.before), after = periodOf(a.after);
  if (!before?.year || !after?.year || before.year >= after.year) return null;
  if (a.eventDate != null && (!validDay(a.eventDate) || before.to >= a.eventDate || after.from < a.eventDate)) return null;
  return { before, after };
}

/* 期間の言い方: 'YYYY'（その年の全部）／'YYYY-MM-DD'（その日の前後 windowDays 日）／{from,to}。 */
export function periodOf(p, windowDays) {
  const w = Number.isFinite(windowDays) && windowDays > 0 ? windowDays : 15;
  if (p && typeof p === 'object' && p.from && p.to) {
    const from = String(p.from).slice(0, 10), to = String(p.to).slice(0, 10);
    if (!validDay(from) || !validDay(to) || from > to) return null;
    return { from, to, mid: isoDay((Date.parse(from) + Date.parse(to)) / 2) };
  }
  const s = String(p == null ? '' : p).trim();
  if (/^\d{4}$/.test(s)) return { from: s + '-01-01', to: s + '-12-31', mid: s + '-07-01', year: +s };
  if (validDay(s)) { const t = Date.parse(s + 'T00:00:00Z'); return { from: isoDay(t - w * dayMs), to: isoDay(t + w * dayMs), mid: s }; }
  return null;
}

/* 範囲と画素の大きさ(m)から格子（画素数）を決める。maxPixels を超えるなら画素を大きくし、その事実を返す。 */
export function latticeFor(bounds, pixelM, maxPixels) {
  const win = continuousBounds(bounds);
  if (!win || !(win[2] > win[0]) || !(win[3] > win[1])) return null;
  const [w, s, e, n] = win, lat = (s + n) / 2;
  const wM = (e - w) * 111320 * Math.cos(lat * Math.PI / 180), hM = (n - s) * 110574;
  let px = Math.max(1, +pixelM || 20), enlarged = false;
  const cap = Math.max(1024, maxPixels | 0 || 262144);
  let width = Math.max(1, Math.round(wM / px)), height = Math.max(1, Math.round(hM / px));
  if (width * height > cap) { px = px * Math.sqrt((width * height) / cap); enlarged = true; width = Math.max(1, Math.round(wM / px)); height = Math.max(1, Math.round(hM / px)); }
  return { bounds: win, width, height, grid: { west: w, north: n, pixelLng: (e - w) / width, pixelLat: (n - s) / height },
    pixelM: Math.round(px * 10) / 10, requestedPixelM: +pixelM || 20, enlarged, pixelKm2: pixelAreaKm2(win, width, height) };
}

const bboxRelation = (outer, inner) => spatialRelation([outer], asBox(inner));
const bboxContains = (outer, inner) => bboxRelation(outer, inner) === 'covers';
const centreOf = ([w, s, e, n]) => [wrapLongitude((w + e) / 2), (s + n) / 2];

export function makeImageryChange(deps) {
  const D = deps || {};
  const fetchFn = (...a) => (D.fetch || globalThis.fetch)(...a);
  const readWindow = (...a) => D.readWindow(...a);
  const fail = (why, detail) => ({ ok: false, why, detail: detail === undefined ? null : detail });

  async function json(url, init, signal) {
    try {
      signal?.throwIfAborted();
      const r = await fetchFn(url, signal ? { ...init, signal } : init);
      signal?.throwIfAborted();
      if (!r.ok) return fail('http-status', { url, status: r.status });
      try {
        const value = await r.json();
        return signal?.aborted ? fail('cancelled') : { ok: true, json: value, url: r.url || url };
      } catch (_) { return fail(signal?.aborted ? 'cancelled' : 'not-json', { url }); }
    } catch (e) {
      return fail(signal?.aborted ? 'cancelled' : 'fetch-failed', { url, message: String((e && e.message) || e).slice(0, 120) });
    }
  }
  async function stacSearch(root, body, signal, consume) {
    const boxes = splitBox(asBox(body.bbox)).filter(hasArea).map(boundsOf);
    let sufficient = false;
    async function readBox(bbox) {
      const items = [], query = { url: root + '/search', method: 'POST', body: { ...body, bbox } };
      if (sufficient) return { bounds: bbox, state: 'sufficient', pages: 0, items, next: query };
      let pages = 0, matched = null;
      for await (const page of stacItemPages(query, json, { signal })) {
        if (!page.ok) return { bounds: bbox, state: 'interrupted', pages, items, why: page.why, detail: page.detail, next: page.nextRequest };
        pages = page.pages;
        matched = page.matched ?? matched;
        items.push(...page.items);
        if (consume && await consume(page.items)) {
          sufficient = true;
          if (page.nextRequest) return { bounds: bbox, state: 'sufficient', pages, items, next: page.nextRequest };
        }
      }
      const short = matched != null && items.length < matched;
      return { bounds: bbox, state: short ? 'interrupted' : 'complete', pages, items,
        ...(short ? { why: 'item-pages-incomplete', detail: { reason: 'server-counts-more-than-arrived', matched, received: items.length } } : {}) };
    }
    const replies = [];
    if (consume) {
      for (const box of boxes) replies.push(await readBox(box));
    } else replies.push(...await Promise.all(boxes.map(readBox)));
    const items = new Map(), failed = [];
    const search = replies.map(({ items: found, ...part }) => {
      if (part.state === 'interrupted') failed.push(part);
      for (const item of found) items.set(JSON.stringify([item.collection, item.id]), item);
      return part;
    });
    return signal?.aborted ? fail('cancelled') : { ok: true, items: [...items.values()], failed, search };
  }
  const emptySearch = (why, detail, failures) => failures.length
    ? fail('stac-search-incomplete', { ...detail, search: failures }) : fail(why, detail);

  /* ── Planetary Computer の匿名トークン（コレクション単位・失効前に取り直す） ── */
  const tokens = new Map();
  async function pcToken(collection, signal) {
    if (signal?.aborted) return fail('cancelled');
    const t = tokens.get(collection), now = Date.now();
    if (t && t.expires - now > 120000) return { ok: true, token: t.token };
    const r = await json(SOURCES.planetary.sas + encodeURIComponent(collection), undefined, signal);
    if (!r.ok) return r;
    const tok = r.json && r.json.token, exp = Date.parse(r.json && r.json['msft:expiry']);
    if (!tok) return fail('token-missing', { collection });
    tokens.set(collection, { token: tok, expires: Number.isFinite(exp) ? exp : now + 600000 });
    return { ok: true, token: tok };
  }
  async function signed(collection, href, signal) {
    const t = await pcToken(collection, signal);
    if (!t.ok) return t;
    return { ok: true, url: href + (href.indexOf('?') < 0 ? '?' : '&') + t.token };
  }

  /* ── 共通: 1 時点を、同じ格子に何枚かの帯域として読む ── */
  async function readBands(urls, lat, signal) {
    const out = {};
    for (const [name, asset] of Object.entries(urls)) {
      const url = typeof asset === 'string' ? asset : asset.href;
      const rawNodata = typeof asset === 'string' ? undefined : asset['raster:bands']?.[0]?.nodata;
      if (signal?.aborted) return fail('cancelled');
      const r = await readWindow(url, { bounds: lat.bounds, width: lat.width, height: lat.height, signal, rawNodata });
      if (signal?.aborted) return fail('cancelled');
      if (!r.ok) return fail(r.why, Object.assign({ band: name, url: String(url).split('?')[0] }, r.detail || {}));
      out[name] = { values: r.raster.read(0), band: r.band ?? r.raster.bands?.[0], coverage: r.coverage, source: r.source };
    }
    return { ok: true, bands: out };
  }
  const coverageOf = (bands) => { const cs = Object.values(bands).map((b) => b.coverage); return { complete: cs.every((c) => c && c.completeness === 'all'), reasons: [...new Set(cs.map((c) => c && c.reason).filter(Boolean))] }; };

  /* ═════════════ optical: Sentinel-2 L2A ═════════════ */
  async function s2Candidates(bounds, per, maxCloud, signal) {
    const r = await stacSearch(SOURCES.earthSearch.url, {
      collections: [SOURCES.s2.collection], bbox: bounds, datetime: per.from + 'T00:00:00Z/' + per.to + 'T23:59:59Z', limit: 24,
      query: { 'eo:cloud_cover': { lte: maxCloud } }, sortby: [{ field: 'properties.eo:cloud_cover', direction: 'asc' }],
    }, signal);
    return r;
  }
  function pairPeriods(a, windowDays) {
    const before = periodOf(a.before, windowDays), after = periodOf(a.after, windowDays);
    const eventDate = a.eventDate;
    if (!before || !after || before.mid >= after.mid) return fail('bad-period', { before, after });
    if (eventDate != null && !validDay(eventDate)) {
      return fail('bad-period', { eventDate });
    }
    return { ok: true, before, after, eventDate: eventDate || null };
  }

  // Rank metadata first. Assess the actual common pixels only for independent acquisitions.
  // Cache each scene within this comparison, including failed reads.
  async function choosePair(per, candidates, lat, compatible, load, target, signal) {
    const availableDates = {}, eligible = {}, missingSides = [];
    for (const role of ['before', 'after']) {
      const dated = candidates[role].filter(it => it.id && Number.isFinite(Date.parse(it.properties?.datetime)));
      const day = it => isoDay(Date.parse(it.properties.datetime));
      availableDates[role] = [...new Set(dated.map(day))].sort();
      eligible[role] = dated.filter(it => day(it) >= per[role].from && day(it) <= per[role].to
        && (!per.eventDate || (role === 'before' ? day(it) < per.eventDate : day(it) >= per.eventDate)));
      if (!eligible[role].length) missingSides.push(role);
    }
    const detail = { missingSides, availableDates, eventDate: per.eventDate };
    // Sentinel-2 appends the processing baseline to the acquisition identifier.
    const take = p => String(p['s2:datatake_id'] || '').replace(/_N[\d.]+$/, '');
    const pairs = [];
    for (const before of eligible.before) for (const after of eligible.after) {
      const a = before.properties, b = after.properties;
      if (before.id === after.id || Date.parse(a.datetime) >= Date.parse(b.datetime) || !compatible(before, after)) continue;
      if (take(a) && take(a) === take(b)) continue;
      if (a.platform && a.platform === b.platform && a['sat:absolute_orbit'] != null && a['sat:absolute_orbit'] === b['sat:absolute_orbit']) continue;
      const distance = Math.abs(Date.parse(a.datetime) - Date.parse(per.before.mid)) + Math.abs(Date.parse(b.datetime) - Date.parse(per.after.mid));
      const sameGrid = !!a['grid:code'] && a['grid:code'] === b['grid:code'];
      const covers = bboxContains(before.bbox, lat.bounds) && bboxContains(after.bbox, lat.bounds);
      pairs.push({ before, after, distance, sameGrid, covers, cloud: (a['eo:cloud_cover'] || 0) + (b['eo:cloud_cover'] || 0) });
    }
    if (!pairs.length) return fail(candidates.before.length && candidates.after.length ? 'no-scene-pair' : 'no-scene', detail);
    pairs.sort((a, b) => b.covers - a.covers || a.distance - b.distance || b.sameGrid - a.sameGrid || a.cloud - b.cloud);
    const cache = new Map();
    async function read(it) {
      if (!cache.has(it.id)) cache.set(it.id, await load(it));
      return cache.get(it.id);
    }
    let best = null, firstFailure = null, evaluated = 0;
    for (const pair of pairs) {
      if (signal?.aborted) return fail('cancelled');
      const before = await read(pair.before);
      if (signal?.aborted) return fail('cancelled');
      if (!before.ok) { firstFailure ||= before; continue; }
      const after = await read(pair.after);
      if (signal?.aborted) return fail('cancelled');
      if (!after.ok) { firstFailure ||= after; continue; }
      evaluated++;
      let valid = 0;
      for (let i = 0; i < before.index.length; i++) if (Number.isFinite(before.index[i]) && Number.isFinite(after.index[i])) valid++;
      if (!best || valid > best.valid) best = { before, after, valid, pair };
      if (valid >= MIN_CHANGE_PIXELS && valid / before.index.length >= target) break;
    }
    if (!best) return fail(firstFailure.why, { ...detail, ...firstFailure.detail });
    if (best.valid < MIN_CHANGE_PIXELS) return fail('TOO_FEW_VALID', { ...detail, valid: best.valid, total: best.before.index.length, evaluated });
    return { ok: true, ...best, evaluated };
  }

  async function optical(a) {
    const per = pairPeriods(a, a.windowDays);
    if (!per.ok) return per;
    const idx = INDICES[a.index || 'ndvi']; if (!idx) return fail('bad-index', { accepts: Object.keys(INDICES) });
    const lat = latticeFor(a.bounds, a.pixelM || 20, a.maxPixels);
    if (!lat) return fail('bad-bounds', { bounds: a.bounds });
    const maxCloud = Number.isFinite(+a.maxCloud) ? +a.maxCloud : 60, minUsable = Number.isFinite(+a.minUsable) ? +a.minUsable : 0.8;
    const [before, after] = await Promise.all([per.before, per.after].map(p => s2Candidates(lat.bounds, p, maxCloud, a.signal)));
    if (!before.ok) return before;
    if (!after.ok) return after;
    async function load(it) {
      const urls = {};
      for (const band of ['scl', ...idx.bands]) {
        if (!it.assets?.[band]?.href) return fail('asset-missing', { asset: band, id: it.id });
        urls[band] = it.assets[band];
      }
      const scl = await readBands({ scl: urls.scl }, lat, a.signal);
      if (!scl.ok) return scl;
      const mask = Uint8Array.from(scl.bands.scl.values, v => Number(sclUsable(v)));
      const usablePixels = mask.reduce((sum, v) => sum + v, 0);
      if (usablePixels < MIN_CHANGE_PIXELS) return fail('TOO_FEW_VALID', { id: it.id, valid: usablePixels, total: mask.length });
      delete urls.scl;
      const rb = await readBands(urls, lat, a.signal);
      if (!rb.ok) return rb;
      const refl = [];
      for (const band of idx.bands) {
        const values = reflectanceOf(rb.bands[band].values, it.assets[band], rb.bands[band].band);
        if (!values) return fail('scale-not-stated', { asset: band, id: it.id });
        refl.push(values);
      }
      return { ok: true, item: it, index: normalisedDifference(refl[0], refl[1], mask), usable: usablePixels / mask.length,
        covers: bboxContains(it.bbox, lat.bounds), cov: coverageOf({ ...scl.bands, ...rb.bands }) };
    }
    const picks = await choosePair(per, { before: before.items, after: after.items }, lat, () => true, load, minUsable, a.signal);
    if (a.signal?.aborted) return fail('cancelled');
    if (!picks.ok) return emptySearch(picks.why, picks.detail, [...before.failed, ...after.failed]);
    const ch = pairedChange(picks.before.index, picks.after.index, { lattice: lat, k: a.k });
    const sc = (role) => { const it = picks[role].item; return { role, id: it.id, datetime: it.properties.datetime, cloudCover: it.properties['eo:cloud_cover'], grid: it.properties['grid:code'] || null, collection: SOURCES.s2.collection, href: SOURCES.earthSearch.url + '/collections/' + SOURCES.s2.collection + '/items/' + it.id, source: 'Earth Search (Element 84) / AWS sentinel-cogs', license: SOURCES.s2.license, attribution: SOURCES.s2.attribution }; };
    if (!ch.ok) return fail(ch.code, { valid: ch.valid, total: ch.total, coverage: ch.coverage });
    const sameGrid = picks.before.item.properties['grid:code'] && picks.before.item.properties['grid:code'] === picks.after.item.properties['grid:code'];
    const caveats = [];
    if (!sameGrid) caveats.push('The two scenes are on different MGRS grids, so one of them was resampled (nearest) onto the lattice; edge pixels can shift by up to one pixel.');
    for (const role of ['before', 'after']) { if (!picks[role].covers) caveats.push('The ' + role + ' scene does not fully cover the window.'); if (picks[role].usable < minUsable) caveats.push('Only ' + Math.round(picks[role].usable * 100) + '% of the ' + role + ' window is clear (cloud, shadow or no-data pixels were dropped).'); if (!picks[role].cov.complete) caveats.push('The ' + role + ' read was partial: ' + picks[role].cov.reasons.join(', ') + '.'); }
    return {
      ok: true, kind: 'optical', index: a.index || 'ndvi', indexInfo: idx, lattice: lat, change: ch, before: picks.before.index, after: picks.after.index,
      evidence: evidenceOf({
        kind: 'optical', scenes: [sc('before'), sc('after')], method: idx.label + ' per pixel (' + idx.bands.join(' vs ') + ' reflectance from the STAC scale/offset), after minus before; cloud, shadow, cirrus, saturated and no-data pixels (SCL) dropped',
        params: { index: a.index || 'ndvi', k: ch.stats.k, maxCloud, minUsable, windowDays: a.windowDays || 15, requestedBefore: a.before, requestedAfter: a.after, eventDate: per.eventDate }, lattice: { bounds: lat.bounds, width: lat.width, height: lat.height, pixelM: lat.pixelM, resampling: 'nearest' },
        quality: { sameGrid: !!sameGrid, beforeUsable: ch.coverage.beforeFraction, afterUsable: ch.coverage.afterFraction,
          beforeClear: picks.before.usable, afterClear: picks.after.usable, validFraction: ch.stats.validFraction, coverage: ch.coverage,
          evaluatedPairs: picks.evaluated, search: { before: before.search, after: after.search }, searchFailures: [...before.failed, ...after.failed] }, caveats,
      }),
    };
  }

  /* ═════════════ sar: Sentinel-1 RTC (Planetary Computer) ═════════════ */
  async function sar(a) {
    const per = pairPeriods(a, a.windowDays || 12);
    if (!per.ok) return per;
    const pol = a.polarization === 'vh' ? 'vh' : 'vv', lat = latticeFor(a.bounds, a.pixelM || 40, a.maxPixels);
    if (!lat) return fail('bad-bounds', { bounds: a.bounds });
    const search = (p, query) => stacSearch(SOURCES.planetary.stac, { collections: [SOURCES.s1.collection], bbox: lat.bounds,
      datetime: p.from + 'T00:00:00Z/' + p.to + 'T23:59:59Z', limit: 30, query }, a.signal);
    const b0 = await search(per.before); if (!b0.ok) return b0;
    const intersecting = items => items.filter(it => ['covers', 'overlaps'].includes(bboxRelation(it.bbox, lat.bounds)) &&
      it.assets?.[pol] && it.properties?.['sat:orbit_state'] && it.properties['sat:relative_orbit'] != null);
    const bc = intersecting(b0.items), ac = [], orbits = new Set(), searchFailures = [...b0.failed];
    const searchState = { before: b0.search, after: [] };
    for (const { properties: p } of bc) {
      const orbit = p['sat:orbit_state'] + '/' + p['sat:relative_orbit'];
      if (orbits.has(orbit)) continue;
      orbits.add(orbit);
      const result = await search(per.after, { 'sat:orbit_state': { eq: p['sat:orbit_state'] }, 'sat:relative_orbit': { eq: p['sat:relative_orbit'] } });
      if (!result.ok) return result;
      searchFailures.push(...result.failed);
      searchState.after.push(...result.search);
      ac.push(...intersecting(result.items));
    }
    if (!bc.length) {
      const result = await search(per.after);
      if (!result.ok) return result;
      searchFailures.push(...result.failed);
      searchState.after.push(...result.search);
      ac.push(...intersecting(result.items));
    }
    const compatible = (a, b) => a.properties['sat:orbit_state'] === b.properties['sat:orbit_state'] && a.properties['sat:relative_orbit'] === b.properties['sat:relative_orbit'];
    const picked = await choosePair(per, { before: bc, after: ac }, lat, compatible, async it => {
      const u = await signed(SOURCES.s1.collection, it.assets[pol].href, a.signal); if (!u.ok) return u;
      const rb = await readBands({ [pol]: u.url }, lat, a.signal); if (!rb.ok) return rb;
      return { ok: true, index: toDecibel(rb.bands[pol].values) };
    }, 0.8, a.signal);
    if (a.signal?.aborted) return fail('cancelled');
    if (!picked.ok) return emptySearch(picked.why, picked.detail, searchFailures);
    const { before, after } = picked.pair, P = before.properties;
    const ch = pairedChange(picked.before.index, picked.after.index, { lattice: lat, k: a.k });
    if (!ch.ok) return fail(ch.code, { valid: ch.valid, total: ch.total, coverage: ch.coverage });
    const sc = (role, it) => ({ role, id: it.id, datetime: it.properties.datetime, cloudCover: null, grid: 'orbit ' + it.properties['sat:orbit_state'] + ' #' + it.properties['sat:relative_orbit'], collection: SOURCES.s1.collection, href: SOURCES.planetary.stac + '/collections/' + SOURCES.s1.collection + '/items/' + it.id, source: 'Microsoft Planetary Computer (Sentinel-1 RTC, Catalyst)', license: SOURCES.s1.license, attribution: SOURCES.s1.attribution });
    const caveats = ['Radar backscatter changes with surface moisture, wind on water and vegetation structure as well as with construction or clearing; a dB change is not a type of change.'];
    if (lat.pixelM < 30) caveats.push('Speckle is strong at a pixel this fine; a larger pixel averages it.');
    return {
      ok: true, kind: 'sar', polarization: pol, lattice: lat, change: ch, before: picked.before.index, after: picked.after.index,
      evidence: evidenceOf({ kind: 'sar', scenes: [sc('before', before), sc('after', after)], method: 'Sentinel-1 RTC γ0 ' + pol.toUpperCase() + ' in dB, after minus before; the two passes share orbit direction and relative orbit', params: { requestedBefore: a.before, requestedAfter: a.after, eventDate: per.eventDate, polarization: pol, k: ch.stats.k, orbit: P['sat:orbit_state'], relativeOrbit: P['sat:relative_orbit'] }, lattice: { bounds: lat.bounds, width: lat.width, height: lat.height, pixelM: lat.pixelM, resampling: 'nearest (overview average where the file has one)' }, quality: { validFraction: ch.stats.validFraction, coverage: ch.coverage, search: searchState, searchFailures }, caveats }),
    };
  }

  /* ═════════════ landcover: Impact Observatory annual (Planetary Computer) ═════════════ */
  let lulcClasses = null;
  async function lulcMeta(signal) {
    if (signal?.aborted) return fail('cancelled');
    if (lulcClasses) return { ok: true, meta: lulcClasses };
    const r = await json(SOURCES.planetary.stac + '/collections/' + SOURCES.lulc.collection, undefined, signal);
    if (!r.ok) return r;
    const fv = r.json && r.json.item_assets && r.json.item_assets.data && r.json.item_assets.data['file:values'];
    if (!Array.isArray(fv)) return fail('classes-not-stated', { collection: SOURCES.lulc.collection });
    const classes = {}; let cloud = null;
    for (const e of fv) { const c = e.values && e.values[0]; if (c === 0) continue; if (/cloud/i.test(e.summary)) { cloud = c; continue; } classes[c] = e.summary; }
    lulcClasses = { classes, cloud, providers: (r.json.providers || []).map((p) => p.name), license: r.json.license, years: r.json.extent && r.json.extent.temporal && r.json.extent.temporal.interval && r.json.extent.temporal.interval[0] };
    return { ok: true, meta: lulcClasses };
  }
  async function landcover(a) {
    const years = annualPeriods(a);
    if (!years) return fail('bad-period', { need: 'a year (YYYY) for both before and after' });
    const { before: yb, after: ya } = years;
    const lat = latticeFor(a.bounds, a.pixelM || 30, a.maxPixels);
    if (!lat) return fail('bad-bounds', { bounds: a.bounds });
    const m = await lulcMeta(a.signal); if (!m.ok) return m;
    const known = new Set(Object.keys(m.meta.classes).map(Number));
    const annualDate = it => it.properties?.start_datetime ?? it.properties?.datetime;
    const centre = centreOf(lat.bounds), got = {}, searchFailures = [], search = {};
    for (const [role, y] of [['before', yb.year], ['after', ya.year]]) {
      const values = new Float32Array(lat.width * lat.height).fill(NaN), items = [], failed = [], tried = new Set();
      let count = 0;
      const s = await stacSearch(SOURCES.planetary.stac, { collections: [SOURCES.lulc.collection], bbox: lat.bounds,
        datetime: y + '-01-01T00:00:00Z/' + y + '-12-31T23:59:59Z', limit: 10 }, a.signal, async page => {
        // An edition can end at midnight on January 1 of the next year.
        // STAC's inclusive search may return both editions at that instant.
        const ranked = page.filter(it => it.assets?.data?.href && annualDate(it)?.startsWith?.(y + '-')).map(it => {
          const spatial = bboxRelation(it.bbox, lat.bounds);
          return { it, rank: spatial === 'covers' ? 3 : bboxContains(it.bbox, [...centre, ...centre]) ? 2 : spatial === 'overlaps' ? 1 : 0 };
        }).filter(candidate => candidate.rank > 0).sort((x, y) => y.rank - x.rank);
        for (const { it } of ranked) {
          if (a.signal?.aborted) break;
          if (tried.has(it.id)) continue;
          tried.add(it.id);
          const u = await signed(SOURCES.lulc.collection, it.assets.data.href, a.signal);
          const rb = u.ok ? await readBands({ data: u.url }, lat, a.signal) : u;
          if (a.signal?.aborted) break;
          if (!rb.ok) { failed.push({ id: it.id, why: rb.why }); continue; }
          const tile = rb.bands.data.values;
          let used = 0;
          for (let i = 0; i < values.length; i++) {
            if (Number.isNaN(values[i]) && known.has(tile[i])) { values[i] = tile[i]; used++; }
          }
          if (used) items.push(it);
          count += used;
          if (count === values.length) return true;
        }
        return false;
      });
      if (!s.ok) return s;
      searchFailures.push(...s.failed);
      search[role] = s.search;
      if (!tried.size) return emptySearch('no-scene', { role, year: y, available: m.meta.years }, s.failed);
      if (failed.length && !items.length) return fail(failed[0].why, { role, year: y, tried: failed });
      got[role] = { items, values };
      searchFailures.push(...failed.map(f => ({ ...f, role, year: y })));
    }
    const tr = classTransitions(got.before.values, got.after.values, m.meta.classes, { lattice: lat });
    if (!tr.ok) return emptySearch(tr.code, { usable: tr.usable, total: tr.total, coverage: tr.coverage }, searchFailures);
    const scenes = ['before', 'after'].flatMap(role => got[role].items.map(it => ({
      role, id: it.id, datetime: annualDate(it), collection: SOURCES.lulc.collection,
      href: SOURCES.planetary.stac + '/collections/' + SOURCES.lulc.collection + '/items/' + it.id,
      source: 'Microsoft Planetary Computer (Impact Observatory / Esri)', license: m.meta.license || SOURCES.lulc.license, attribution: (m.meta.providers || []).join(', '),
    })));
    const caveats = ['Each year is a classifier output; a class change between years can come from the model, not the ground. Small shifts between neighbouring classes (e.g. crops and rangeland) are the least reliable.'];
    return { ok: true, kind: 'landcover', lattice: lat, transitions: tr, years: { before: yb.year, after: ya.year },
      evidence: evidenceOf({ kind: 'landcover', scenes,
        method: 'class transition between two annual maps made by the same classifier, per pixel',
        params: { classes: m.meta.classes }, lattice: { bounds: lat.bounds, width: lat.width, height: lat.height, pixelM: lat.pixelM, resampling: 'nearest' },
        quality: { usable: tr.usable, unusable: tr.unusable, coverage: tr.coverage, search, searchFailures }, caveats }) };
  }

  /* ═════════════ embedding: AlphaEarth Foundations ═════════════ */
  /* 索引（aef_index.csv, 約 800 MB）は UTM 帯・年の順に並んでいる。全部は読まず、バイト範囲の二分探索で (帯, 年) の塊だけを読む。
     並び順は観測（2026-11-20、先頭・10%・25%・50%・75%・90%・99% の各位置の行が 北半球 1N…60N → 南半球 1S…60S、帯の中で年の昇順）で、
     読んだ塊の行が欲しい (帯, 年) でなければ `index-order-unexpected` と名指しして止まる（黙って別の年の画像を返さない）。 */
  const indexUrl = SOURCES.aef.base + '/aef_index.csv';
  let indexSize = null; const probeCache = new Map(); const blockCache = new Map();
  /* 公開の配布先は接続を途中で切ることがある（観測: 2026-11-20、undici "terminated"）。実在した失敗なので 1 回だけ同じ範囲を取り直す。 */
  const indexRanges = [];
  // Keep the neighbouring probe and tile-block reads from paying for the same
  // index bytes twice. Bound residency independently of the 800 MB CSV.
  const INDEX_CACHE_BYTES = 8 * 1024 * 1024;
  async function fetchIndexRange(from, to, signal) {
    let last = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        signal?.throwIfAborted();
        const r = await fetchFn(indexUrl, { headers: { Range: 'bytes=' + from + '-' + to }, signal });
        if (r.status !== 206 && r.status !== 200) throw new Error('index http ' + r.status);
        if (r.status === 200 && from > 0) throw new Error('index server ignored the Range header');
        const content = await r.text();
        signal?.throwIfAborted();
        return content;
      } catch (e) { signal?.throwIfAborted(); last = e; }
    }
    throw last;
  }
  async function rangeText(from, to, signal) {
    const parts = [];
    let at = from;
    const fetchPart = async end => {
      if (end < at) return;
      const start = at, text = await fetchIndexRange(start, end, signal);
      if (text.length !== end - start + 1) throw new Error('index range length does not match');
      indexRanges.push({ start, end, text });
      parts.push(text);
      at = end + 1;
    };
    for (const part of indexRanges.filter(p => p.end >= from && p.start <= to).sort((a, b) => a.start - b.start)) {
      if (part.end < at) continue;
      await fetchPart(part.start - 1);
      const end = Math.min(part.end, to);
      parts.push(part.text.slice(at - part.start, end - part.start + 1));
      at = end + 1;
    }
    await fetchPart(to);
    let total = indexRanges.reduce((sum, part) => sum + part.text.length, 0);
    while (total > INDEX_CACHE_BYTES) total -= indexRanges.shift().text.length;
    return parts.join('');
  }
  async function sizeOfIndex(signal) {
    signal?.throwIfAborted();
    if (indexSize) return indexSize;
    const r = await fetchFn(indexUrl, { method: 'HEAD', signal });
    signal?.throwIfAborted();
    const n = +r.headers.get('content-length');
    if (!(n > 0)) throw new Error('index size unknown');
    return (indexSize = n);
  }
  const rowOf = (line) => {
    const m = /\)\)",(EPSG:\d+),(s3:\/\/[^,]+),(\d{4}),(\d+)([NS]),([\d.\-]+),([\d.\-]+),([\d.\-]+),([\d.\-]+),([\d.\-]+),([\d.\-]+),([\d.\-]+),([\d.\-]+)\s*$/.exec(line);
    if (!m) return null;
    return { crs: m[1], s3: m[2], year: +m[3], zone: +m[4], hem: m[5], key: (m[5] === 'N' ? 0 : 1) * 1e6 + (+m[4]) * 1e4 + (+m[3]), bbox: [+m[10], +m[11], +m[12], +m[13]] };
  };
  const keyOf = (zone, hem, year) => (hem === 'N' ? 0 : 1) * 1e6 + zone * 1e4 + year;
  async function probe(offset, signal) {
    signal?.throwIfAborted();
    if (probeCache.has(offset)) return probeCache.get(offset);
    const text = await rangeText(offset, offset + 16383, signal);
    const lines = text.split('\n'); let row = null;
    for (let i = 1; i < lines.length - 1 && !row; i++) row = rowOf(lines[i]);
    probeCache.set(offset, row);
    return row;
  }
  async function searchOffset(pred, size, signal) {
    let lo = 0, hi = size - 16384;
    while (hi - lo > 49152) {
      const mid = Math.floor((lo + hi) / 2), row = await probe(mid, signal);
      if (!row) { hi = mid; continue; }
      if (pred(row.key)) hi = mid; else lo = mid;
    }
    return { lo, hi };
  }
  async function aefBlock(zone, hem, year, signal) {
    signal?.throwIfAborted();
    const ck = zone + hem + year;
    if (blockCache.has(ck)) return blockCache.get(ck);
    const size = await sizeOfIndex(signal), target = keyOf(zone, hem, year);
    const a = await searchOffset(k => k >= target, size, signal);
    const b = await searchOffset(k => k > target, size, signal);
    const first = Math.max(0, a.lo), last = Math.min(size - 1, b.hi + 16383);
    const text = await rangeText(first, last, signal);
    const lines = text.split('\n').slice(first ? 1 : 0, last === size - 1 ? undefined : -1);
    const decoded = lines.map(rowOf).filter(Boolean);
    const rows = decoded.some((row, i) => i > 0 && row.key < decoded[i - 1].key) ? [] : decoded.filter(row => row.key === target);
    blockCache.set(ck, rows);
    return rows;
  }
  const zoneOf = (lng) => Math.min(60, Math.max(1, Math.floor((lng + 180) / 6) + 1));
  async function aefLocate(bounds, year, { signal } = {}) {
    const [lo, hi] = SOURCES.aef.years;
    if (!(year >= lo && year <= hi)) return fail('year-out-of-range', { year, available: [lo, hi] });
    const window = continuousBounds(bounds);
    if (!window || !splitBox(asBox(window)).some(hasArea)) return fail('bad-bounds', { bounds });
    const tried = [], failures = [], candidates = new Map(), zones = new Set();
    for (const box of splitBox(asBox(window)).filter(hasArea)) {
      // Tile edges can overhang their named UTM strip. Include the adjacent strips,
      // wrapping 1/60, and both hemispheres when the window intersects the equator.
      for (let zone = zoneOf(box.w) - 1; zone <= zoneOf(box.e) + 1; zone++) zones.add(((zone + 59) % 60) + 1);
    }
    const hemispheres = [...(window[3] > 0 ? ['N'] : []), ...(window[1] < 0 ? ['S'] : [])];
    for (const hem of hemispheres) for (const z of zones) {
      let rows;
      try { rows = await aefBlock(z, hem, year, signal); }
      catch (e) {
        if (signal?.aborted) return fail('cancelled');
        failures.push(fail('index-unreadable', { zone: z + hem, year, message: String((e && e.message) || e).slice(0, 120) }));
        continue;
      }
      tried.push({ zone: z + hem, rows: rows.length });
      for (const row of rows) {
        const spatial = bboxRelation(row.bbox, window);
        if (spatial !== 'covers' && spatial !== 'overlaps') continue;
        const url = row.s3.replace('s3://us-west-2.opendata.source.coop/', 'https://data.source.coop/');
        candidates.set(url, { ...row, url, covers: spatial === 'covers' });
      }
    }
    const centre = centreOf(window), point = [...centre, ...centre];
    const rank = tile => tile.covers ? 2 : bboxContains(tile.bbox, point) ? 1 : 0;
    const tiles = [...candidates.values()].sort((a, b) => rank(b) - rank(a) || a.url.localeCompare(b.url));
    if (tiles.length) return { ok: true, tile: tiles[0], tiles, tried, failures };
    if (failures.length) return fail('index-unreadable', { year, tried, failures });
    return fail(tried.every((t) => !t.rows) ? 'index-order-unexpected' : 'no-tile', { year, tried, hint: tried.every((t) => !t.rows) ? 'no row of the expected UTM zone and year was found where the sorted index should hold it' : 'the place has no embedding tile (open ocean or ice, or outside the product)' });
  }
  function tileWindows(tile, lat) {
    const [west, south, east, north] = lat.bounds, { pixelLng: dx, pixelLat: dy } = lat.grid;
    const extents = splitBox(asBox(tile.bbox)).filter(hasArea);
    const pieces = [];
    for (const ext of extents) {
      const firstShift = Math.floor((west - ext.e) / 360) + 1;
      const lastShift = Math.ceil((east - ext.w) / 360) - 1;
      for (let shift = firstShift; shift <= lastShift; shift++) {
        const from = Math.max(west, ext.w + shift * 360), to = Math.min(east, ext.e + shift * 360);
        const x0 = Math.max(0, Math.ceil((from - west) / dx - .5));
        const x1 = Math.min(lat.width, Math.ceil((to - west) / dx - .5));
        const y0 = Math.max(0, Math.ceil((north - Math.min(north, ext.n)) / dy - .5));
        const y1 = Math.min(lat.height, Math.ceil((north - Math.max(south, ext.s)) / dy - .5));
        if (x1 > x0 && y1 > y0) pieces.push({ x0, y0, width: x1 - x0, height: y1 - y0,
          bounds: [west + x0 * dx, north - y1 * dy, west + x1 * dx, north - y0 * dy] });
      }
    }
    return pieces;
  }

  async function aefWindow(bounds, year, lat, signal) {
    const loc = await aefLocate(bounds, year, { signal });
    if (!loc.ok) return loc;
    const failures = loc.failures.slice();
    const tiles = [], coverages = [];
    const n = lat.width * lat.height;
    const vectors = { n, dims: AEF_DIMS, vec: new Float32Array(n * AEF_DIMS), valid: new Uint8Array(n) };
    let remaining = n;
    const bands = Array.from({ length: AEF_DIMS }, (_, i) => i);
    for (const tile of loc.tiles) {
      let used = 0;
      for (const { x0, y0, width, height, bounds } of tileWindows(tile, lat)) {
        if (signal?.aborted) return fail('cancelled');
        const r = await readWindow(tile.url, { bounds, width, height, bands, signal, rawSamples: true });
        if (signal?.aborted) return fail('cancelled');
        if (!r.ok) { failures.push(fail(r.why, { year, tile: tile.url, ...r.detail })); continue; }
        coverages.push(r.coverage);
        const next = aefVectors(r.rasters.map(g => g.read(0)));
        for (let i = 0; i < next.n; i++) {
          const dst = (y0 + Math.floor(i / width)) * lat.width + x0 + i % width;
          if (vectors.valid[dst] || !next.valid[i]) continue;
          const start = i * next.dims;
          vectors.vec.set(next.vec.subarray(start, start + next.dims), dst * next.dims);
          vectors.valid[dst] = 1;
          used++;
        }
      }
      if (used) tiles.push(tile);
      remaining -= used;
      if (!remaining) break;
    }
    if (remaining === n) return failures[0] || fail('no-valid-pixels', { year });
    const read = coverages.length === 1 ? coverages[0] : { parts: coverages };
    const coverage = {
      ...read, completeness: remaining ? 'partial' : read.completeness || 'all',
      count: vectors.n - remaining, reason: remaining ? 'window-has-unobserved-pixels' : read.reason || 'window-fully-observed',
    };
    return { ok: true, tile: tiles[0], tiles, vectors, failures, coverage };
  }
  async function embedding(a) {
    const years = annualPeriods(a);
    if (!years) return fail('bad-period', { need: 'a year (YYYY) for both before and after', available: SOURCES.aef.years });
    const { before: yb, after: ya } = years;
    const lat = latticeFor(a.bounds, a.pixelM || 20, Math.min(a.maxPixels || 40000, 40000));
    if (!lat) return fail('bad-bounds', { bounds: a.bounds });
    const [wb, wa] = await Promise.all([aefWindow(lat.bounds, yb.year, lat, a.signal), aefWindow(lat.bounds, ya.year, lat, a.signal)].map((p) => p.catch((e) => fail(a.signal?.aborted ? 'cancelled' : 'read-threw', { message: String((e && e.message) || e).slice(0, 120) }))));
    if (!wb.ok) return wb; if (!wa.ok) return wa;
    const ch = embeddingChange(wb.vectors, wa.vectors, { lattice: lat, k: a.k });
    if (!ch.ok) return fail(ch.code, { valid: ch.valid, total: ch.total, coverage: ch.coverage });
    const sc = (role, tile, y) => ({ role, id: tile.s3.split('/').pop().replace(/\.tiff$/, ''), datetime: y + '-01-01/' + y + '-12-31', collection: 'GOOGLE/SATELLITE_EMBEDDING/V1/ANNUAL', href: tile.url, source: 'Source Cooperative (tge-labs/aef)', license: SOURCES.aef.license, attribution: SOURCES.aef.attribution });
    const caveats = ['An embedding year summarises a whole year of observations (optical, radar and more) per 10 m pixel. An unusually large distance indicates a relative difference in the pixel’s yearly signature.'];
    const scenes = wb.tiles.map(tile => sc('before', tile, yb.year)).concat(wa.tiles.map(tile => sc('after', tile, ya.year)));
    return { ok: true, kind: 'embedding', lattice: lat, change: ch, years: { before: yb.year, after: ya.year }, evidence: evidenceOf({
      kind: 'embedding', scenes,
      method: 'AlphaEarth Foundations 64-dimensional annual embedding per pixel, decoded (v/127.5)²·sign(v); change = cosine distance 1 − a·b between the two years',
      params: { k: ch.stats.k, dims: AEF_DIMS },
      lattice: { bounds: lat.bounds, width: lat.width, height: lat.height, pixelM: lat.pixelM, resampling: 'nearest (the file’s own mean-then-renormalised overview)' },
      quality: { validFraction: ch.stats.validFraction, coverage: ch.coverage, searchFailures: [...wb.failures, ...wa.failures] }, caveats,
    }) };
  }
  /* geo.similar の入力: 範囲の埋め込み（有効画素の平均を再正規化した 64 次元）。 */
  async function regionEmbedding(bounds, year, o) {
    const lat = latticeFor(bounds, (o && o.pixelM) || 80, 4096);
    if (!lat) return fail('bad-bounds', { bounds });
    const w = await aefWindow(lat.bounds, year, lat, o?.signal); if (!w.ok) return w;
    const m = meanEmbedding(w.vectors); if (!m) return fail('no-valid-pixels', { year });
    return { ok: true, embedding: m, tile: w.tile, coverage: w.coverage, lattice: lat };
  }

  /* 複数の区画（box）の埋め込みを一度に。区画が 1 つの広い窓に収まるなら窓を 1 回だけ読んで局所で切り分ける
     （区画ごとに 64 面 × 数十リクエストを繰り返さない）。収まらない（離れた候補）なら区画ごとに読む（同時 2 本）。
     戻り値は boxes と同じ順の { embedding } か { reason }。観測（2026-11-20）: 東京 2 km 区画 1 つ・80 m 画素で約 25 s。 */
  async function regionEmbeddings(boxes, year, o) {
    const px = (o && o.pixelM) || 80, cap = (o && o.maxPixels) || 160000;
    if (!boxes.length) return [];
    const continuous = boxes.map(continuousBounds);
    const union = continuous.every(Boolean) ? [
      Math.min(...continuous.map(b => b[0])), Math.min(...continuous.map(b => b[1])),
      Math.max(...continuous.map(b => b[2])), Math.max(...continuous.map(b => b[3])),
    ] : null;
    const lat = latticeFor(union, px, cap);
    const out = new Array(boxes.length);
    if (lat && !lat.enlarged) {
      const uni = lat.bounds;
      const w = await aefWindow(uni, year, lat, o?.signal);
      if (!w.ok) return boxes.map(() => ({ reason: w.why + (w.detail && w.detail.status ? ' ' + w.detail.status : '') }));
      const dx = (uni[2] - uni[0]) / lat.width, dy = (uni[3] - uni[1]) / lat.height;
      continuous.forEach((b, i) => {
        const rect = { x0: Math.max(0, Math.floor((b[0] - uni[0]) / dx)), x1: Math.min(lat.width, Math.ceil((b[2] - uni[0]) / dx)), y0: Math.max(0, Math.floor((uni[3] - b[3]) / dy)), y1: Math.min(lat.height, Math.ceil((uni[3] - b[1]) / dy)) };
        const m = rect.x1 > rect.x0 && rect.y1 > rect.y0 ? meanEmbeddingIn(w.vectors, lat.width, rect) : null;
        out[i] = m && m.coverage >= 0.5 ? { embedding: m, tile: w.tile.url } : { reason: m ? 'only ' + Math.round(m.coverage * 100) + '% of the region has embedding pixels' : 'no embedding pixels' };
      });
      return out;
    }
    let next = 0;
    async function lane() {
      while (next < boxes.length && !o?.signal?.aborted) {
        const i = next++, r = await regionEmbedding(boxes[i], year, { pixelM: px, signal: o?.signal });
        out[i] = r.ok ? { embedding: r.embedding, tile: r.tile.url } : { reason: r.why };
      }
    }
    await Promise.all([lane(), lane()]);
    if (o?.signal?.aborted) return boxes.map(() => ({ reason: 'cancelled' }));
    return out;
  }

  return { optical, sar, landcover, embedding, regionEmbedding, regionEmbeddings, aefLocate, periodOf, latticeFor };
}
