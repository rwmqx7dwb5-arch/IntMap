/* ============================================================================
 *  IntMap · WHERE THIS LINE COMES FROM — the core of the border provenance inspector  (border-provenance)
 * ----------------------------------------------------------------------------
 *  「線 1 本ごとに根拠を辿れる世界の歴史地図」. A boundary on the map is drawn by one of several records
 *  (CShapes, OpenHistoricalMap's relations and its vector tiles, Seshat's Cliopatria, the historical-
 *  basemaps sheets, IntMap's own reconstructions) and until this file a reader who pressed the LINE got
 *  nothing at all — `imtb-line` had no listener, and the province lines had none either. This module is
 *  the small, always-loaded half of the answer:
 *
 *    rowKey(row)            the fingerprint of a bundle row, written by scripts/build-border-provenance.mjs
 *                           beside every fact it indexes and compared by the card before it uses one, so
 *                           a rebuilt bundle can never borrow the previous build's relation id
 *    decimalsOf(polys)      how many decimal places a row's vertices are actually written to — measured
 *                           on the row, never assumed from the bundle's target
 *    registerReader(r)      the records that draw lines say what they can answer for; nothing here
 *                           names a layer, a bundle or a record
 *    wireLineClick(GE,HOST) ONE listener for every registered line, which yields to every other owner
 *                           of the tap (the shapes #R210 and #R707 built) and only then opens the card
 *    lineNear(GE,pt,HOST)   the same hit test, for a handler that must step aside for a line
 *    borderLookup(ll,r) / last() what Atlas asks (js/atlas-cap-time.js `time.borderSource`)
 *
 *  The card itself — every word the reader sees, the index loads, the report hand-off — is
 *  js/border-provenance-card.js, fetched on the first press (it is not on the boot path).
 *  ⚠ NO DOM AT EVALUATION, NO window AT EVALUATION: the build script and the node tests import this
 *  file for `rowKey` and must get the same answer the page gets.
 * ==========================================================================*/

import { IntMapLang } from './lang-registry.js';
import { IntMapTime } from './chronos.js';

/* the indexes the build writes (scripts/build-border-provenance.mjs), by the name a side asks for */
export const PROVENANCE_INDEX = Object.freeze({
  ohm: 'data/border-provenance-ohm.json',
  clio: 'data/border-provenance-clio.json',
  gaps: 'data/border-provenance-gaps.json',
});

/** Describe the renderer’s decision for this section of boundary in the card and timeline. */
export function boundaryWords(evidence, lang) {
  if (!evidence) return '';
  const T = IntMapLang.pick(() => lang);
  const citation = [...new Set([evidence.source, evidence.review && evidence.review.source].filter(Boolean))];
  const source = citation.length ? ' (' + citation.join(' · ') + ')' : '';
  if(evidence.kind==='edition-variation') return T(
    'The mapped footprints differ here between editions. They do not establish a date of change.',
    'この地点の範囲は年版によって異なり、変更日は年版差からは確定できません。') + source;
  if(evidence.kind==='interior-continuity') {
    const day=String(evidence.observedThrough??'').replace(/^(....)(..)(..)$/, '$1-$2-$3');
    if(evidence.temporalCoverage==='observed-edition') return T(
      'The survey edition for this date supports the inland jurisdiction.',
      'この日の調査資料が地点の所属を裏付けています。') + source;
    if(evidence.temporalCoverage==='inferred-to-present') return T(
      'Inland jurisdiction is inferred after the last direct observation on '+day+' using the matching modern reference.',
      '直接確認できた最終日 '+day+' 以降の所属は、現代参照資料との一致に基づく推定です。') + source;
    return T('Dated surveys identify this inland area. Its ownership between observations is inferred.',
      '日付が明記された調査でこの内陸域を確認しました。調査日の間の所属は推定です。') + source;
  }
  if(evidence.topology==='closed') {
    const day=String(evidence.effective).replace(/^(....)(..)(..)$/, '$1-$2-$3');
    const phase=evidence.phase==='before'?T('The line follows the published enclave geometry and is approximate.', '飛地の線は公開境界データによる概略です。'):
      T('The former enclave border was removed.','旧飛地の国境は廃止されました。');
    return T('The territorial exchange took effect on '+day+'.','領土交換は '+day+' に発効しました。')+' '+phase+source;
  }
  if (evidence.kind === 'continuous') {
    const shared = T('The historical records share this boundary segment on both sides through their final date.', '歴史記録の最終日まで、この区間では両側の地域が同じ境界を共有しています。');
    const drawing = evidence.supply === 'reviewed' ? T('The map shows the published course for this interval.', '地図はこの期間に対応する公表境界線を表示しています。')
      : evidence.supply === 'modern' ? T('The map shows the detailed present-day line.', '地図は現在の詳細線を表示しています。')
      : evidence.supply === 'era' ? T('The detailed line is unavailable here, so the map shows the historical outline.', '詳細線を取得できていないため、地図は歴史資料の輪郭を表示しています。')
      : T('The map can use the detailed present-day line when available.', '詳細線を取得できれば、現在の精度で描画できます。');
    const scale=evidence.scope?.minimumAreaKm2;
    const scope=scale ? T(' The source omits territorial changes below '+scale.toLocaleString('en')+' km².',
      ' この資料は '+scale.toLocaleString('ja')+' km² 未満の領土変更を収録していません。') : '';
    return shared + ' ' + drawing + source + scope;
  }
  if (evidence.scope && evidence.review && evidence.effective) {
    const day=String(evidence.effective).replace(/^(....)(..)(..)$/, '$1-$2-$3');
    const change=T('The treaty took effect on '+day+'.','条約の発効日は '+day+' です。');
    const course=evidence.precision==='surveyed'?T('The line follows the treaty’s survey points.','条約の測点を結んだ線です。')
      :evidence.precision==='annex-map'?T('The former line was digitized from the treaty map.','旧線は条約附属図から復元しています。')
      :T('The available line is approximate.','この区間の線は概略です。');
    return change+' '+course+source;
  }
  if (evidence.survey && evidence.effective) {
    const day = String(evidence.effective).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
    const transfer = T('The transfer record dates this boundary change to ' + day + '.', '編入の記録による、この区間の変更日は ' + day + ' です。');
    const drawing = evidence.presentDetail ? T('The map shows the detailed present-day line on this segment.', 'この区間では現在の詳細線を表示しています。')
      : T('The line follows the official outline for the selected date.', '選択した日付に対応する行政区域資料の線を表示しています。');
    return transfer + ' ' + drawing + source;
  }
  if (evidence.kind === 'era') return (evidence.precision === 'approximate'
    ? T('The historical source gives an approximate course for this segment.', '歴史資料が示すこの区間の線は概略です。')
    : T('The map shows the outline recorded in the historical source.', '地図には歴史資料に記録された輪郭を表示しています。')) + source;
  if (evidence.kind === 'modern') return T('The map shows the present-day boundary. This source does not date changes within this period.', '地図は現在の境界を表示しています。この資料は、この期間内にいつ境界が変わったかを示していません。') + source;
  return '';
}

/** FNV-1a (32 bit) of a row's identity: its English name and its two dates as the bundle writes them.
 *  A tier row writes the name as a string, a country record as `{en: …}`; both are read. */
export function rowKey(f) {
  if (!f) return '';
  const nm = (typeof f[0] === 'string') ? f[0] : ((f[0] && f[0].en) || '');
  const s = nm + '|' + f[2] + '-' + f[3] + '-' + f[4] + '|' + f[5] + '-' + f[6] + '-' + f[7];
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** {decimals, vertices} of a row's rings, as written. `polys` is [[ring,…],…] of [lng,lat] pairs. */
export function decimalsOf(polys) {
  let dec = 0, n = 0;
  const one = (x) => { const s = String(x), i = s.indexOf('.'); if (i >= 0) { const e = s.indexOf('e'); const d = (e > 0 ? e : s.length) - i - 1; if (d > dec) dec = d; } };
  for (const poly of polys || []) for (const ring of poly || []) for (const p of ring || []) { n++; one(p[0]); one(p[1]); }
  return { decimals: dec, vertices: n };
}

/* ── which shapes hold the point or meet its search disk ────────────────────── */
const _ringExtents = new WeakMap();
const RAD = Math.PI / 180;
const nearTurn = (lng, ref) => lng + 360 * Math.round((ref - lng) / 360);
const polysOf = g => g.type === 'Polygon' ? [g.coordinates] : (g.type === 'MultiPolygon' ? g.coordinates : []);

/* GeoJSON edges are straight in longitude and latitude. Align successive vertices,
   including the closing edge, before measuring a shape across the date line. */
function ringEdges(ring, visit) {
  let a = ring?.[0];
  if (!a) return false;
  let x = a[0];
  for (let i = 1; i <= ring.length; i++) {
    const b = ring[i % ring.length], bx = nearTurn(b[0], x);
    if (visit(x, a[1], bx, b[1])) return true;
    a = b;
    x = bx;
  }
  return false;
}
/* A reconciled line carries the portion of its source outline represented by
 * the displayed course. A map click reads the original records at that
 * outline; arbitrary point and Atlas queries still use their input point. */
export function frontierSourcePoint(point, features) {
  if (!features?.some(f => f.properties?._frontierOrigin)) return point;
  const lng = +point.lng, lat = +point.lat, k = Math.cos(lat * RAD);
  const closest = paths => {
    let distance = Infinity, position = null;
    for (const path of paths) for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i];
      const ax = nearTurn(a[0], lng), bx = nearTurn(b[0], ax);
      const dx = (bx - ax) * k, dy = b[1] - a[1];
      const scale = dx * dx + dy * dy;
      const t = scale ? Math.max(0, Math.min(1, ((lng - ax) * k * dx + (lat - a[1]) * dy) / scale)) : 0;
      const x = ax + (bx - ax) * t, y = a[1] + (b[1] - a[1]) * t;
      const d = ((x - lng) * k) ** 2 + (y - lat) ** 2;
      if (d < distance) { distance = d; position = { lng: x, lat: y }; }
    }
    return { distance, position };
  };
  let selected = null, distance = Infinity;
  for (const feature of features) {
    const g = feature.geometry;
    const paths = g?.type === 'LineString' ? [g.coordinates] : g?.type === 'MultiLineString' ? g.coordinates : [];
    const near = closest(paths).distance;
    if (near < distance) { distance = near; selected = feature; }
  }
  const source = selected?.properties?._frontierOrigin;
  if (!source) return point;
  try {
    const path = typeof source === 'string' ? JSON.parse(source) : source;
    return closest([path]).position || point;
  } catch (_) { return point; }
}

function extentOfRing(ring) {
  let box = _ringExtents.get(ring);
  if (box) return box;
  box = [Infinity, Infinity, -Infinity, -Infinity];
  ringEdges(ring, (x, y) => {
    box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y);
    box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y);
    return false;
  });
  _ringExtents.set(ring, box);
  return box;
}
function inRing(lng, lat, ring) {
  const [west, south, east, north] = extentOfRing(ring);
  if (lat < south || lat > north) return false;
  const x = nearTurn(lng, (west + east) / 2);
  if (x < west || x > east) return false;
  let inside = false;
  ringEdges(ring, (ax, ay, bx, by) => {
    if ((ay > lat) !== (by > lat) && x < ax + (bx - ax) * (lat - ay) / (by - ay)) inside = !inside;
    return false;
  });
  return inside;
}

/* A disk meets a polygon if its centre is inside it or some edge (including a
   hole's edge) reaches the disk. Each longitude/latitude box contributes a lower
   bound on the geodesic distance: first take its nearest meridian, then the
   closest latitude on that meridian. For a straight edge tighten the bound by
   subdivision until it rules out the interval or an actual point lies inside. */
function searchDisk(lng, lat, rDeg) {
  const phi = lat * RAD, sinPhi = Math.sin(phi), cosPhi = Math.cos(phi);
  const limit = Math.sin(Math.min(180, rDeg) * RAD / 2) ** 2;
  const hav = (dl, y) => Math.sin((y - phi) / 2) ** 2 + cosPhi * Math.cos(y) * Math.sin(dl / 2) ** 2;
  const meetsBox = (west, south, east, north) => {
    if (south > lat + rDeg || north < lat - rDeg) return false;
    const x = nearTurn(lng, (west + east) / 2), dl = Math.max(0, west - x, x - east) * RAD;
    const lo = south * RAD, hi = north * RAD;
    if (hav(dl, lo) <= limit || hav(dl, hi) <= limit) return true;
    const best = Math.atan2(sinPhi, cosPhi * Math.cos(dl));
    return best > lo && best < hi && hav(dl, best) <= limit;
  };
  const meetsEdge = (ax, ay, bx, by) => {
    if (!meetsBox(Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by))) return false;
    if (hav((ax - lng) * RAD, ay * RAD) <= limit || hav((bx - lng) * RAD, by * RAD) <= limit) return true;
    const x = (ax + bx) / 2, y = (ay + by) / 2;
    if ((x === ax && y === ay) || (x === bx && y === by)) return false;
    return meetsEdge(ax, ay, x, y) || meetsEdge(x, y, bx, by);
  };
  return ring => meetsBox(...extentOfRing(ring)) && ringEdges(ring, meetsEdge);
}

/** The features that hold the point (rDeg 0) or intersect a disk of the given
 *  angular radius. Covering features precede other features found in the disk. */
export function shapesAt(features, lngLat, rDeg) {
  const x = +lngLat.lng, y = +lngLat.lat;
  const disk = rDeg > 0 ? searchDisk(x, y, rDeg) : null;
  const inside = [], near = [];
  for (const f of features || []) {
    if (!f?.geometry) continue;
    const polygons = polysOf(f.geometry);
    if (polygons.some(poly => poly?.[0] && inRing(x, y, poly[0]) && !poly.slice(1).some(r => inRing(x, y, r)))) inside.push(f);
    else if (disk && polygons.some(poly => poly?.some(disk))) near.push(f);
  }
  return inside.concat(near);
}

/* ── the readers ──────────────────────────────────────────────────────────────
   A reader is a record family that draws lines on the map:
     { id, family: 'country' | 'subdivision',
       layers()              → the ids of its line layers that are drawn right now,
       sidesAt(lngLat, rDeg) → Promise<side[]>: the shapes of its records under the point (rDeg 0) or within
                               rDeg of it — the two sides of a line, or the one shape a place sits in,
       queryAt(lngLat, rDeg, when, sources) → optional read of data for a date, recording each source,
       lineFacts(features)   → Promise<object|null>, optional: what the clicked line feature itself states,
       date()                → the instant the reader is drawing, {y, m, d}, or null }
   Registration order is the order the card lists them in; nothing else depends on it. */
const _readers = [];
export function registerReader(r) {
  if (!r || typeof r.id !== 'string' || typeof r.layers !== 'function' || typeof r.sidesAt !== 'function') throw new Error('border-provenance: a reader needs id, layers() and sidesAt()');
  const i = _readers.findIndex((x) => x.id === r.id);
  if (i >= 0) _readers[i] = r; else _readers.push(r);
}

/* the tap tolerance, asked of the pointer the way js/map-ui.js and js/time-borders.js ask it (#R668) */
function _pad(HOST) {
  try { if (typeof window !== 'undefined' && typeof window._imTouchPrimary === 'function' ? window._imTouchPrimary() : (HOST && HOST.isMobile && HOST.isMobile())) return 15; } catch (_) { /* a mouse */ }
  return 6;
}

/** The registered lines under a screen point: [{reader, features}] (features as the renderer returns them), or []. */
export function lineNear(GE, pt, HOST) {
  const out = [];
  try {
    if (!pt || !GE().hasRenderer()) return out;
    const pad = _pad(HOST), box = [[pt.x - pad, pt.y - pad], [pt.x + pad, pt.y + pad]];
    for (const r of _readers) {
      let ids = [];
      try { ids = (r.layers() || []).filter((id) => { try { return !!GE().layers.get(id) && GE().layers.getLayout(id, 'visibility') !== 'none'; } catch (_) { return false; } }); } catch (_) { ids = []; }
      if (!ids.length) continue;
      const fs = GE().coords.queryRenderedFeatures(box, { layers: ids }) || [];
      if (fs.length) out.push({ reader: r, features: fs });
    }
  } catch (_) { return []; }
  return out;
}

/* ⚠ A LINE IS THE LAST OWNER OF A TAP, NEVER THE FIRST. Every layer that owns clicks exclusively (place labels,
   era names, markers — `events.clickLayers({ownersOnly:true})`, the registry js/map-ui.js `_ownedByOther`
   asks) wins when it is under the same padded point; the owners that listen at map level claim the DOM
   event and are heard through `clickClaimed` one microtask later, which is when this decides. */
function _ownedElsewhere(GE, pt, HOST) {
  try {
    const mine = new Set(); for (const r of _readers) { try { (r.layers() || []).forEach((id) => mine.add(id)); } catch (_) { /* none */ } }
    const all = (GE().events.clickLayers ? GE().events.clickLayers({ ownersOnly: true }) : []).filter((id) => !mine.has(id))
      .filter((id) => { try { return !!GE().layers.get(id) && GE().layers.getLayout(id, 'visibility') !== 'none'; } catch (_) { return false; } });
    if (!all.length) return false;
    const pad = _pad(HOST);
    const hit = GE().coords.queryRenderedFeatures([[pt.x - pad, pt.y - pad], [pt.x + pad, pt.y + pad]], { layers: all });
    return !!(hit && hit.length);
  } catch (_) { return false; }
}

/* a tool, the drawing pen, Compare's country picker or an isolated country owns the map gesture */
function _gestureOwned(HOST) {
  try {
    if (HOST && HOST.toolMode) return true;
    if (typeof window === 'undefined') return false;
    if (window.__scpPick) return true;
    if (window.DrawTool && typeof window.DrawTool.active === 'function' && window.DrawTool.active()) return true;
    if (window.IntMapIsolate && window.IntMapIsolate.active && window.IntMapIsolate.active()) return true;
  } catch (_) { /* nothing owns it */ }
  return false;
}

/* the last card's facts, for Atlas's «and where does this line come from?» after a press */
let _last = null, _clockRevision = 0;
IntMapTime.on(() => { _clockRevision++; _last = null; });
export function remember(prov) { _last = prov || null; }
export function last() { return _last; }
export function boundaryClockRevision() { return _clockRevision; }

let _wired = false;
/** One map-level click listener for every registered line. Idempotent; `GE` is the engine accessor. */
export function wireLineClick(GE, HOST) {
  if (_wired) return; _wired = true;
  GE().events.on('click', (e) => {
    try {
      if (!e || !e.point || !e.lngLat) return;
      if (GE().events.clickClaimed && GE().events.clickClaimed(e)) return;
      if (_gestureOwned(HOST)) return;
      const hits = lineNear(GE, e.point, HOST);
      if (!hits.length) return;
      if (_ownedElsewhere(GE, e.point, HOST)) return;
      const revision = boundaryClockRevision();
      const ll = { lng: e.lngLat.lng, lat: e.lngLat.lat }, pt = { x: e.point.x, y: e.point.y };
      Promise.resolve().then(() => {
        if (revision !== boundaryClockRevision()) return;
        if (GE().events.clickClaimed && GE().events.clickClaimed(e)) return;
        try { GE().events.claimClick(e); } catch (_) { /* the card still opens */ }
        import('./border-provenance-card.js').then((m) => m.BorderProvenanceCard.openAt({ GE, HOST, lngLat: ll, point: pt, hits, pad: _pad(HOST), revision }))
          .catch(() => { try { HOST.imToast && HOST.imToast(IntMapLang.t(HOST.lang, 'Could not load where this line comes from', 'この線の根拠を読み込めませんでした')); } catch (_) { /* silent */ } });
      });
    } catch (_) { /* never break another listener */ }
  });
}

function sourceFailure(id, kind, error) {
  return { id, kind, status: 'unavailable', reason: String(error?.reason || error?.code || 'unreadable') };
}

/** Observe the result of the read already used for drawing or lookup. */
export function observeBoundarySource(sources, source, pending, accepts = Boolean) {
  if (!sources) return pending;
  return Promise.resolve(pending).then(value => {
    const read = accepts(value);
    sources.push({ ...source, status: read ? 'read' : 'unavailable', ...(read ? {} : { reason: 'unreadable' }) });
    return value;
  }, error => {
    sources.push({ ...sourceFailure(source.id, source.kind, error), ...source });
    throw error;
  });
}

/** Read all independent sources even when a source fails. A successful read with
 *  no matching shapes is a different outcome from an unavailable source. */
export async function borderLookup(lngLat, rDeg, when) {
  const results = await Promise.all(_readers.map(async r => {
    const sources = [];
    let sides = [], continuity = null, date = null;
    if (r.queryAt && when != null) {
      try {
        const result = await r.queryAt(lngLat, rDeg || 0, when, sources);
        ({ sides = [], continuity = null, date = null } = result || {});
      } catch (error) { sources.push(sourceFailure(r.id, 'query', error)); }
    } else if (r.queryAt || !r.lineOnly) {
      const read = async (kind, query) => {
        try {
          const result = await query();
          sources.push({ id: r.id, kind, status: 'read' });
          return result;
        } catch (error) {
          sources.push(sourceFailure(r.id, kind, error));
          return null;
        }
      };
      [sides, continuity] = await Promise.all([
        read('shapes', () => r.sidesAt(lngLat, rDeg || 0)),
        when != null && r.boundaryEvidenceAt ? read('evidence', () => r.boundaryEvidenceAt(when, lngLat)) : null,
      ]);
      sides ||= [];
    }
    date ||= r.date?.() || null;
    const section = sides.length || continuity ? { reader: r.id, family: r.family, date, sides, line: continuity ? { continuity } : null } : null;
    return { section, sources: sources.map(source => ({ reader: r.id, ...source })) };
  }));
  return { sections: results.flatMap(r => r.section ? [r.section] : []), sources: results.flatMap(r => r.sources) };
}

/** Every registered reader's matching shapes and evidence. */
export async function sidesAt(lngLat, rDeg, when) {
  return (await borderLookup(lngLat, rDeg, when)).sections;
}
