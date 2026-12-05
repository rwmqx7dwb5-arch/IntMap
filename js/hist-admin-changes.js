/* A surveyed local transfer replaces only its footprint in each supply. The same two
   parent shapes decide the line, a polygon press, and the point history. Loaded on travel. */
import clipping from 'polygon-clipping';
import { jsonWithin } from './fetch-deadline.js';
import { clockFor } from './proxy-fetch.js';
import { boxOf, ptInPoly } from './routing-ops.js';

// The cited parallel is carried by the Tarfaya and Southern Region dossier
// rows. Limit the review to the observed version of the sloping OHM way.
const OHM_LINE_REVIEWS = [{
  way: 201136884, level: 4, startDate: '1958-01-10', endDate: '1976-02-27',
  from: 19580410, until: 19760228, source: 'recon:MAR',
  units: ['MAR:Tarfaya@1958', 'MAR:Southern@1971'],
  latitude: 27 + 40 / 60, bbox: [-13.260, 27.611, -8.810, 27.667], surveyStartsAtWestCoast: true,
  frontierSurvey: { title: 'Franco-Spanish Convention of 1904, article 6', url: 'https://mjp.univ-perp.fr/constit/ma1904.htm' },
  // The dated Morocco outline in CShapes is up to 0.88 km from the surveyed coastal end.
  frontierScope: { record: 'cshapes', owner: 600, epsKm: 1 },
}];
const PARALLEL_EPSILON = 0.0001;

const inBox = ([w, s, e, n], x, y) => w <= x && x <= e && s <= y && y <= n;
const overlaps = ([w, s, e, n], [a, b, c, d]) => e >= a && w <= c && n >= b && s <= d;
function rectangle([w, s, e, n]) {
  return [[[w, s], [e, s], [e, n], [w, n], [w, s]]];
}
function polygon(g) {
  return g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
}

export function combineReviewedOutlines(geometries) {
  return { type:'MultiPolygon', coordinates:clipping.union(...geometries.map(polygon)) };
}
function version(c, day) {
  return c.versions[day < c.effective ? 0 : 1];
}
const linesOf = g => g.type === 'LineString' ? [g.coordinates] : g.coordinates;
function evidence(c) {
  return {kind: 'era', precision: 'surveyed', effective: c.effective, source: c.source, survey: c.survey, dateSource: c.dateSource};
}

// Segment parameters at which the line enters and leaves a rectangle. Crossing
// segments must be split even when neither endpoint lies in the surveyed area.
function crossing(a, b, bounds) {
  let start = 0, end = 1;
  for (let axis = 0; axis < 2; axis++) {
    const delta = b[axis] - a[axis], lo = bounds[axis], hi = bounds[axis + 2];
    if (!delta) { if (a[axis] < lo || a[axis] > hi) return null; continue; }
    const t = (lo - a[axis]) / delta, u = (hi - a[axis]) / delta;
    start = Math.max(start, Math.min(t, u)); end = Math.min(end, Math.max(t, u));
    if (start >= end) return null;
  }
  return [start, end];
}
const geometryBounds = new WeakMap();
function outside(features, change, contacts, accepts) {
  const bbox = change.bbox;
  const result = [];
  for (const f of features) {
    if (accepts && !accepts(f.properties)) { result.push(f); continue; }
    if (change.level != null && f.properties?.admin_level != null && +f.properties.admin_level !== change.level) { result.push(f); continue; }
    let bounds = geometryBounds.get(f.geometry);
    if (!bounds) { bounds = boxOf(f.geometry); geometryBounds.set(f.geometry, bounds); }
    if (!bounds || !overlaps(bbox, bounds)) { result.push(f); continue; }
    const lines = f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates;
    const pieces = [];
    let changed = false;
    for (const line of lines) {
      let run = [];
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1], b = line[i];
        const hit = crossing(a, b, bbox);
        if (!hit) { if (!run.length) run.push(a); run.push(b); continue; }
        changed = true;
        const at = t => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
        if (hit[0] > 0) { if (!run.length) run.push(a); const p = at(hit[0]); run.push(p); contacts?.push(p); }
        if (run.length > 1) pieces.push(run);
        run = hit[1] < 1 ? [at(hit[1]), b] : [];
        if (run.length) contacts?.push(run[0]);
      }
      if (run.length > 1) pieces.push(run);
    }
    if (!changed) result.push(f);
    else if (pieces.length) result.push({...f, geometry: {type: 'MultiLineString', coordinates: pieces}});
  }
  return result;
}

// All source endpoints of the surveyed window lie on the adjoining source's
// course (verified at build time). A live tile can digitise that crossing a
// little differently. Preserve its outgoing segment and meet its actual end.
function joined(line, contacts, bbox) {
  if (!contacts?.length) return line;
  function join(p) {
    const side = bbox.findIndex((v, i) => Math.abs(v - p[i % 2]) < 1e-7);
    if (side < 0) return p;
    const axis = side % 2, other = 1 - axis;
    const points = contacts.filter(x => Math.abs(x[axis] - bbox[side]) < 1e-7);
    return points.reduce((best, x) => !best || Math.abs(x[other] - p[other]) < Math.abs(best[other] - p[other]) ? x : best, null) || p;
  }
  return {type:'MultiLineString', coordinates: linesOf(line).map(r => [join(r[0]), ...r.slice(1, -1), join(r.at(-1))])};
}
function alongParallel(features, latitude) {
  const spans = [];
  for (const feature of features) for (const [outer] of polygon(feature.geometry)) {
    for (let i = 1; i < outer.length; i++) {
      const [ax, ay] = outer[i - 1], [bx, by] = outer[i];
      if (ax === bx || Math.abs(ay - latitude) > PARALLEL_EPSILON || Math.abs(by - latitude) > PARALLEL_EPSILON) continue;
      spans.push([Math.min(ax, bx), Math.max(ax, bx)]);
    }
  }
  const merged = [];
  for (const span of spans.sort((a, b) => a[0] - b[0])) {
    const last = merged.at(-1);
    if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1]);
    else merged.push(span);
  }
  return merged;
}

function reviewWindows(features, day, pools) {
  return OHM_LINE_REVIEWS.filter(r => r.from <= day && day < r.until).flatMap(review => {
    const reference = features.filter(f => {
      const p = f.properties;
      const pool = pools[p._gapSet];
      const row = (pool?.view || pool)?.feats?.[p._gapIx];
      return row?.[10] === review.source && review.units.includes(row[11]);
    });
    const [west, south, east, north] = review.bbox;
    const spans = alongParallel(reference, review.latitude)
      .map(([a, b]) => [Math.max(a, west), Math.min(b, east)]).filter(([lo, hi]) => lo < hi);
    return spans.map(([lo, hi], i) => {
      // A course ending at the sea has no continuation from the displaced way offshore.
      const clipWest = i === 0 && review.surveyStartsAtWestCoast ? west : lo;
      return { ...review, bbox: [clipWest, south, hi, north], span: [lo, hi] };
    });
  });
}

function reviewedWay(p, review, crossTier = false) {
  return !!p && +p.osm_id === review.way && (crossTier || +p.admin_level === review.level)
    && p.start_date === review.startDate && p.end_date === review.endDate;
}

export function administrativeTransfers(record) {
 const ordered = [...record.changes].sort((a, b) => a.since - b.since || a.effective - b.effective);
 const phaseStart = (c, day) => day < c.effective ? c.since : c.effective;
 function at(day, subset = ordered) {
   const active = subset.filter(c => c.since <= day).sort((a, b) => phaseStart(a, day) - phaseStart(b, day));
   return active.filter((c, i) => !active.slice(i + 1).some(next =>
     inBox(next.bbox, c.bbox[0], c.bbox[1]) && inBox(next.bbox, c.bbox[2], c.bbox[3])));
 }
 const liveContacts = new WeakMap(), revisions = new WeakMap(), shapes = new WeakMap(), windows = new WeakMap();
 const owner = (c, file, row) => c.parents.find(code => record.parents[code].file === file && record.parents[code].rows.includes(row));
 function earlier(day, x, y) {
   let next = null;
   for (const c of ordered) {
     if (!inBox(c.bbox, x, y)) continue;
     if (day >= c.since) return null;
     next ||= c;
   }
   return next;
 }
 return {
  // The cache key must change even when the base record has no edge on the transfer day.
  edges: record.changes.flatMap(c => [c.since, c.effective]).concat(OHM_LINE_REVIEWS.flatMap(r => [r.from, r.until])),
  earlier,
  shapes(features, day, gaps, pools = []) {
    const active = at(day);
    for (const f of features) {
      const p = f.properties, gap = gaps[p._gapSet];
      if (!gap) continue;
      for (const c of active) {
        const code = owner(c, gap.file, p._gapIx);
        if (!code) continue;
        const part = version(c, day).units[c.parents.indexOf(code)];
        let versions = shapes.get(f.geometry);
        if (!versions) { versions = new WeakMap(); shapes.set(f.geometry, versions); }
        if (!versions.has(part)) {
          const remainder = clipping.difference(polygon(f.geometry), rectangle(c.bbox));
          const result = {type: 'MultiPolygon', coordinates: clipping.union(remainder, polygon(part))};
          versions.set(part, result);
        }
        f.geometry = versions.get(part);
      }
    }
    const fc = { type: 'FeatureCollection', features, adminChangeDay: day };
    const reviewed = reviewWindows(features, day, pools);
    if (reviewed.length) windows.set(fc, reviewed);
    return fc;
  },
  upstreamLines(features, fc) {
    for (const review of windows.get(fc) || []) features = outside(features, review, null, p => reviewedWay(p, review));
    return features;
  },
  frontierWitnesses(ways, fc) {
    const surveyed = [];
    for (const review of windows.get(fc) || []) {
      if (!review.frontierSurvey) continue;
      // OHM can publish one way at several levels. A displaced version cannot
      // become a country course via its copy at a different level.
      const { bbox, span: [west, east], latitude, frontierSurvey: { title, url } } = review;
      ways = outside(ways, { bbox }, null, p => reviewedWay(p, review, true));
      surveyed.push({ type: 'Feature', frontierScope: review.frontierScope, geometry: { type: 'LineString',
        coordinates: [[west, latitude], [east, latitude]] },
        properties: { frontierSurvey: url, frontierAuthority: title } });
    }
    return { ways, surveyed };
  },
  lines(features, fc, includeSurvey = false, live = false) {
    const active = at(fc?.adminChangeDay);
    if (!active.length) return features;
    let contacts = liveContacts.get(fc);
    if (!contacts) { contacts = new Map(); liveContacts.set(fc, contacts); }
    for (const c of active) {
      const current = fc.adminChangeDay >= c.effective;
      const crossings = [];
      if (live) {
        const clipped = outside(features, {...c, bbox: c.liveBbox}, crossings);
        const present = clipped.length !== features.length || clipped.some((f, i) => features[i] !== f);
        const previous = contacts.get(c);
        const key = JSON.stringify([present, crossings]);
        if (key !== previous?.key) { contacts.set(c, {present, crossings, key}); revisions.set(fc, (revisions.get(fc) || 0) + 1); }
        if (!current) features = clipped;
        continue;
      }
      features = outside(features, c, crossings);
      const observed = contacts.get(c);
      if (includeSurvey && !(current && observed?.present)) {
        const v = version(c, fc.adminChangeDay);
        const geometry = observed?.present ? joined(v.liveLine, observed.crossings, c.liveBbox) : joined(v.line, crossings, c.bbox);
        features.push({ type: 'Feature', geometry,
        properties: { transfer: c.id, ...evidence(c) } });
      }
    }
    return features;
  },
  revision(fc) { return revisions.get(fc) || 0; },
  inView(fc, bounds) {
    const active = at(fc?.adminChangeDay).concat(windows.get(fc) || []);
    if (!bounds?.getWest) return active.length > 0;
    const w = bounds.getWest(), s = bounds.getSouth(), e = bounds.getEast(), n = bounds.getNorth();
    return active.some(({bbox:[a,b,c,d]}) => {
      if (b > n || d < s) return false;
      const shift = 360 * Math.ceil((w - c) / 360);
      return a + shift <= (e < w ? e + 360 : e);
    });
  },
  // Used to route only affected native vector-tile ways through the local clipping step.
  touches(line, fc, properties) {
    const lines = line?.type === 'LineString' ? [line.coordinates] : line?.type === 'MultiLineString' ? line.coordinates : [];
    const active = ordered.filter(c => c.since <= fc?.adminChangeDay).concat((windows.get(fc) || []).filter(review => reviewedWay(properties, review)));
    return active.some(c => lines.some(points => {
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1], b = points[i];
        if (overlaps(c.bbox, [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]) && crossing(a, b, c.bbox)) return true;
      }
      return false;
    }));
  },
  history(rows, x, y, lang) {
    const subset = ordered.filter(c => inBox(c.bbox, x, y));
    if (!subset.length) return rows;
    const transitions = [...new Set(subset.flatMap(c => [c.since, c.effective]))].sort((a, b) => a - b);
    const local = [];
    for (const s of transitions) {
      const c = at(s, subset).at(-1);
      const i = version(c, s).units.findIndex(u => ptInPoly([x, y], u));
      if (i < 0) continue;
      const code = c.parents[i], unit = record.parents[code], previous = local.at(-1);
      if (previous?.id.iso === code) continue;
      const edge = s === c.effective ? 'stated' : 'handover';
      const date = edge === 'stated' ? {raw: String(s).replace(/^(....)(..)(..)$/, '$1-$2-$3'), source: c.dateSource} : null;
      if (previous) { previous.e = s; previous.eEdge = edge; previous.dates.end = date; }
      local.push({tier: 'a1', file: 'data/hist-admin-changes.json', level: c.level, id: {iso: code},
        record: {survey: c.survey, transfer: c.dateSource}, name: unit.name, names: unit.names,
        label: unit.names[lang] || unit.name, s, e: 99990101, sEdge: edge, eEdge: 'open', dates: {start: date, end: null}});
    }
    if (!local.length) return rows;
    return rows.flatMap(r => {
      const from = subset.find(c => owner(c, r.file, r.id?.row))?.since;
      if (from == null || r.e <= from) return [r];
      if (r.s >= from) return [];
      return [{...r, e: from, eEdge: 'handover', dates: {...r.dates, end: null,
        line:{...r.dates?.line, certainty:'approximate', note: r.dates?.line?.note || subset[0].survey}}}];
    }).concat(local);
  },
  evidenceAt(day, p) {
    for (const c of at(day).reverse()) {
      if (day < c.since || !inBox(c.bbox, p.lng, p.lat)) continue;
      const line = version(c, day).line;
      for (const run of linesOf(line)) for (let i = 1; i < run.length; i++) {
        const a = run[i - 1], b = run[i], dx = b[0] - a[0], dy = b[1] - a[1];
        const u = Math.max(0, Math.min(1, ((p.lng-a[0])*dx + (p.lat-a[1])*dy) / (dx*dx + dy*dy || 1)));
        // Stored coordinates have eight decimal places. Only the recorded line
        // itself, rounded to that precision, can speak for a coordinate query.
        if (Math.hypot(a[0]+u*dx-p.lng, a[1]+u*dy-p.lat) <= 1e-8) return evidence(c);
      }
      return null;
    }
    return null;
  },
  evidenceOnPresent(fc, p, level) {
    if (!p) return null;
    const c = at(fc?.adminChangeDay).reverse().find(c => level === c.level && inBox(c.liveBbox, p.lng, p.lat));
    return c && fc.adminChangeDay >= c.effective ? {...evidence(c), presentDetail:true} : null;
  },
 };
}

// Decode shared vertices into references to the original coordinate pair. Adjacent
// faces, before/after lines and both parents still point to the same surveyed points.
export function unpackAdminSurvey(record) {
  const expand = node => typeof node === 'number' ? record.points[node] : node.map(expand);
  for (const c of record.changes) for (const v of c.versions) {
    for (const g of [...v.units, v.line, v.liveLine]) g.coordinates = expand(g.coordinates);
  }
  return record;
}

let surveyRead;
export function loadAdminChanges() {
  const url = 'data/hist-admin-changes.json';
  return surveyRead ||= jsonWithin(url, clockFor(url)).then(unpackAdminSurvey).then(administrativeTransfers)
    .catch(e => { surveyRead = null; throw e; });
}
