/* ============================================================================
 *  border-same-place.js — WHERE A PAST DATE'S NATIONAL BORDER LIES WHERE TODAY'S DOES
 * ----------------------------------------------------------------------------
 *  利用者の決定（2026-12-02）:「今と同じ所は、過去の日付でも今と同じ線・同じ精度で描く。今と違う描き方を
 *  するのは、変更の証拠がある所だけ。」
 *
 *  js/time-borders.js already hands a border to today's line where CShapes shows the SAME two polities sharing
 *  the same edge without a break up to its last date (data/cshapes-continuity.json). That proof is about the
 *  HOLDERS, and so it leaves on the coarse record line every stretch whose POSITION is today's while its holders
 *  are not: a colony that became a state, Austria-Hungary's frontier now held by its successors, a line moved
 *  away and back, and every line of OpenHistoricalMap (1689–1885).
 *
 *  ⚠ THE RULE IS ABOUT POSITION, AND IT IS THE RECORD'S STATEMENT THAT IS COMPARED. A stretch of the line the
 *  record draws for the date is today's line where today's national line runs alongside it, within the
 *  record's positional error, for a run longer than any accidental crossing could be. Where the record draws
 *  the line elsewhere (Alsace-Lorraine in 1900: the 1871 line on the Vosges, nothing on the Rhine), nothing
 *  matches and the record draws. Where the record states a dated change that the geometry cannot resolve
 *  (`excluded`: a local course, a reviewed instrument not yet in force), nothing is handed over. The absence of
 *  a recorded change is never the evidence: the evidence is where the record of that date draws the line.
 *
 *  ⚠ BOTH SIDES ARE DECIDED TOGETHER, SO EVERY STRETCH HAS EXACTLY ONE SUPPLY. The record's piece is removed
 *  only where an accepted piece of today's line runs along it, and today's piece is accepted only where the
 *  record piece nearest to it is one that matched. A doubled border (both drawn) or a missing one (neither
 *  drawn) is what the reader would see otherwise.
 *
 *  ⚠ PURE. No map, no window: js/time-borders.js runs it on the lines on screen, and
 *  scripts/hist-border-continuity.mjs runs the same function in node over the whole world.
 * ==========================================================================*/

const KM_LAT = 110.574;              /* km per degree of latitude (WGS84 mean) */
const KM_LNG0 = 111.320;             /* km per degree of longitude at the equator */
const kxAt = (y) => KM_LNG0 * Math.max(Math.cos(y * Math.PI / 180), 0.05);

/* the minimum run, in multiples of the tolerance. A line that only crosses the other at an angle stays
   within `eps` of it for at most 2·eps/sin θ; three tolerances is longer than that for any crossing steeper
   than 42°, and a shallower one is a line that runs alongside within the record's error — which is the
   claim itself. */
const MIN_RUN_EPS = 3;

/* ⚠ WHICH RECORDS CAN STATE THAT THEIR LINE IS TODAY'S (.agents/rules/no-ad-hoc-hardcoding.md §4).
   OBSERVATION: 2026-12-02, `node scripts/hist-border-continuity.mjs --errors` — the distance from every 1 km sample of
     a record's border lines to Natural Earth 1:10m's national lines. A record that traces the same lines shows a
     peak: CShapes 2.0 (1900 Europe 71% of the samples within 20 km lie within 2 km; 1950 88%; North America 1900
     98%) and OpenHistoricalMap (1850 Europe 83%). historical-basemaps does not: 1600 Europe has 27% within 2 km and
     rises evenly to 100% at 20 km — its lines are no closer to today's than chance, so a match would be a
     coincidence, not a statement. Cliopatria (`clio`) is drawn from such sources and is not compared.
   EXPIRES: a record rebuilt from a finer source, or a new record — measure it with the same command; add it here
     only if it shows the peak.
   OWNER: this file. `_rec` on each line is set where js/time-borders.js builds the line. */
export const SAME_PLACE_RECORDS = new Set(['cshapes', 'ohm']);

/** a reviewed instrument that states the line it replaced lay within the tolerance of the new one, at (x,y) */
export function statedDisplacementWithin(review, x, y, epsKm) {
  const d = review && review.displacement;
  if (!d || !(d.metres <= epsKm * 1000) || !Array.isArray(d.within)) return false;
  return x >= d.within[0] && x <= d.within[2] && y >= d.within[1] && y <= d.within[3];
}

/**
 * statedOtherwise(evidence, courses, day, epsKm) → (x,y) => true where a record states a change at the date that
 * position alone cannot see: a dated local course (data/cshapes-continuity.json `localCourses`, read through
 * js/hist-country-courses.js) whose window holds the point and has not yet ended, and a reviewed shared course
 * (`reviews`) not yet in force — unless that instrument states its displacement is within the tolerance.
 * A course that is itself the continuation of today's line (`stable`) states no change.
 */
export function statedOtherwise(evidence, courses, day, epsKm) {
  const records = ((courses && courses.records) || []).filter((c) => !c.stable && c.window && (c.until == null || day < c.until));
  return (x, y) => {
    if (records.some((c) => c.window.holds(x, y))) return true;
    const e = evidence ? evidence(x, y) : null;
    return !!(e && e.precision === 'approximate' && !statedDisplacementWithin(e.review, x, y, epsKm));
  };
}

function linesOf(f) {
  const g = f && f.geometry; if (!g) return [];
  return g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? (g.coordinates || []) : [];
}
function km(a, b) {
  const kx = kxAt((a[1] + b[1]) / 2);
  return Math.hypot((b[0] - a[0]) * kx, (b[1] - a[1]) * KM_LAT);
}
/* every line cut into pieces no longer than `step` km, each piece {a,b,len,f,l} in order along its line */
function densify(features, step, box) {
  const out = [];
  out.skipped = [];
  features.forEach((f, fi) => {
    linesOf(f).forEach((line, li) => {
      /* a line wholly outside `box` cannot meet the other supply: it is handed back as it is */
      if (box && !line.some((p) => p[0] >= box[0] && p[0] <= box[2] && p[1] >= box[1] && p[1] <= box[3])) { out.skipped.push({ f: fi, line }); return; }
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1], b = line[i];
        if (Math.abs(a[0] - b[0]) > 180) continue;
        const len = km(a, b), n = Math.max(1, Math.ceil(len / step));
        let p = a;
        for (let k = 1; k <= n; k++) {
          const q = k === n ? b : [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n];
          out.push({ a: p, b: q, len: len / n, f: fi, l: li, first: i === 1 && k === 1, last: i === line.length - 1 && k === n });
          p = q;
        }
      }
    });
  });
  return out;
}

/* a grid of pieces: `nearest(x,y)` is the closest piece within `eps` km (or null), `any(x,y)` whether there is one,
   `project(x,y,filter)` the closest point of a piece within 2·eps. Cells are one tolerance on a side (in latitude),
   so a query reads a handful of short lists; a piece is read once per query (a stamp, not a set). */
function pieceIndex(pieces, eps) {
  const cell = eps / KM_LAT, cells = new Map();
  const key = (cx, cy) => (cx + 1e5) * 2e5 + (cy + 1e5);
  for (let i = 0; i < pieces.length; i++) {
    const { a, b } = pieces[i];
    const w = Math.floor(Math.min(a[0], b[0]) / cell), e = Math.floor(Math.max(a[0], b[0]) / cell);
    const s = Math.floor(Math.min(a[1], b[1]) / cell), n = Math.floor(Math.max(a[1], b[1]) / cell);
    for (let x = w; x <= e; x++) for (let y = s; y <= n; y++) {
      const k = key(x, y); let arr = cells.get(k); if (!arr) cells.set(k, arr = []); arr.push(i);
    }
  }
  const stamp = new Int32Array(pieces.length); let query = 0;
  const dist2 = (p, x, y, kx) => {
    const ax = (p.a[0] - x) * kx, ay = (p.a[1] - y) * KM_LAT, vx = (p.b[0] - p.a[0]) * kx, vy = (p.b[1] - p.a[1]) * KM_LAT;
    const nn = vx * vx + vy * vy, t = nn ? Math.max(0, Math.min(1, -(ax * vx + ay * vy) / nn)) : 0;
    return [(ax + t * vx) ** 2 + (ay + t * vy) ** 2, t];
  };
  /* fn(piece, squared distance) for every piece within r km; fn returning true stops the walk */
  function visit(x, y, fn, r) {
    const kx = kxAt(y), dx = r / kx, dy = r / KM_LAT, r2 = r * r; query++;
    const x0 = Math.floor((x - dx) / cell), x1 = Math.floor((x + dx) / cell), y0 = Math.floor((y - dy) / cell), y1 = Math.floor((y + dy) / cell);
    for (let cx = x0; cx <= x1; cx++) {
      for (let cy = y0; cy <= y1; cy++) {
        const arr = cells.get(key(cx, cy)); if (!arr) continue;
        for (let n = 0; n < arr.length; n++) {
          const i = arr[n]; if (stamp[i] === query) continue; stamp[i] = query;
          const [d] = dist2(pieces[i], x, y, kx);
          if (d <= r2 && fn(pieces[i], d)) return;
        }
      }
    }
  }
  /* the closest piece passing `filter` within r km, searched ring by ring outward from the point's cell and stopped
     as soon as no farther ring can hold a closer piece — a match is usually within a kilometre or two */
  function closest(x, y, r, filter) {
    const kx = kxAt(y), cxk = cell * kx, cyk = cell * KM_LAT, side = Math.min(cxk, cyk);
    const px = Math.floor(x / cell), py = Math.floor(y / cell);
    const K = Math.max(Math.ceil(r / cxk), Math.ceil(r / cyk));
    let best = null, bd = r * r; query++;
    for (let k = 0; k <= K; k++) {
      for (let cx = px - k; cx <= px + k; cx++) {
        const edge = cx === px - k || cx === px + k;
        for (let cy = py - k; cy <= py + k; cy += (edge || k === 0) ? 1 : 2 * k) {
          const arr = cells.get(key(cx, cy)); if (!arr) continue;
          for (let n = 0; n < arr.length; n++) {
            const i = arr[n]; if (stamp[i] === query) continue; stamp[i] = query;
            const p = pieces[i]; if (filter && !filter(p)) continue;
            const [d, t] = dist2(p, x, y, kx);
            if (d <= bd) { bd = d; best = { p, t }; }
          }
        }
      }
      /* every cell of ring k+1 lies at least k·side from the point */
      if (best && bd <= (k * side) ** 2) break;
    }
    return best;
  }
  function nearest(x, y) { const c = closest(x, y, eps); return c && c.p; }
  function any(x, y, radius = eps) { let hit = false; visit(x, y, () => (hit = true), radius); return hit; }
  const projectHit = (x, y, filter) => closest(x, y, 2 * eps, filter);
  function project(x, y, filter) {
    const c = projectHit(x, y, filter); if (!c) return null;
    const { p, t } = c;
    return [p.a[0] + (p.b[0] - p.a[0]) * t, p.a[1] + (p.b[1] - p.a[1]) * t];
  }
  function follows(a, b) {
    const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2;
    const match = closest(x, y, eps);
    if (!match) return false;
    const p = match.p, kx = kxAt(y);
    const vx = (b[0] - a[0]) * kx, vy = (b[1] - a[1]) * KM_LAT;
    const wx = (p.b[0] - p.a[0]) * kx, wy = (p.b[1] - p.a[1]) * KM_LAT;
    const parallel = Math.abs(vx * wx + vy * wy) >= ALONG_RATIO * Math.hypot(vx, vy) * Math.hypot(wx, wy);
    const along = (x - p.a[0]) * kx * wx + (y - p.a[1]) * KM_LAT * wy;
    return parallel && along >= 0 && along <= wx * wx + wy * wy;
  }
  return { nearest, any, project, projectHit, follows };
}

/* ⚠ ALONG, NOT ONLY NEAR. A line that crosses another, or a third border that leaves a matched one at a tripoint,
   is within `eps` of it for a few kilometres without running along it. The test: take the piece's own line over a
   window of `eps` either side of the piece (the course it follows, not one vertex's zigzag), project the window's two
   ends onto the other supply, and compare the distance between the projections with the window's chord. A line
   that runs along keeps its length (ratio near 1 however either line wiggles inside the window); a line that
   leaves at an angle θ keeps cos θ of it. Half (60°) or more is "alongside". */
const ALONG_RATIO = 0.5;
/* every piece's window ends: the points of its own line `w` km before and after the piece's middle */
function windows(pieces, w) {
  const out = new Array(pieces.length);
  let i0 = 0;
  while (i0 < pieces.length) {
    let i1 = i0 + 1;
    while (i1 < pieces.length && pieces[i1].f === pieces[i0].f && pieces[i1].l === pieces[i0].l && !pieces[i1].first) i1++;
    const n = i1 - i0, L = new Float64Array(n + 1);
    for (let k = 0; k < n; k++) L[k + 1] = L[k] + pieces[i0 + k].len;
    const pointAt = (d) => {
      d = Math.max(0, Math.min(L[n], d));
      let lo = 0, hi = n - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (L[m + 1] < d) lo = m + 1; else hi = m; }
      const p = pieces[i0 + lo], t = p.len ? (d - L[lo]) / p.len : 0;
      return [p.a[0] + (p.b[0] - p.a[0]) * t, p.a[1] + (p.b[1] - p.a[1]) * t];
    };
    for (let k = 0; k < n; k++) { const at = (L[k] + L[k + 1]) / 2; out[i0 + k] = [pointAt(at - w), pointAt(at + w)]; }
    i0 = i1;
  }
  return out;
}
function along(win, ix, filter) {
  const [u, v] = win, chord = km(u, v);
  if (!chord) return false;
  const pu = ix.project(u[0], u[1], filter), pv = ix.project(v[0], v[1], filter);
  return !!pu && !!pv && km(pu, pv) >= ALONG_RATIO * chord;
}

/* pieces marked `on` grouped by touching ends (any line, any number of lines meeting), each group's length summed;
   a group shorter than `min` is dropped. Fragments of one border (a shared edge struck once is cut where the
   neighbour drew it) are one group; a stretch that touches the matched border only at a junction is not
   `on`, because it does not run along it. */
function keepLongGroups(pieces, on, min, anchors) {
  const parent = pieces.map((_, i) => i);
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const ends = new Map();
  const key = (q) => q[0] + ',' + q[1];
  pieces.forEach((p, i) => {
    if (!on[i]) return;
    for (const q of [p.a, p.b]) { const k = key(q), j = ends.get(k); if (j == null) ends.set(k, i); else { const r = find(i), t = find(j); if (r !== t) parent[r] = t; } }
  });
  const total = new Map(), anchored = new Map();
  pieces.forEach((p, i) => {
    if (!on[i]) return;
    const r = find(i);
    total.set(r, (total.get(r) || 0) + p.len);
    if (anchors?.[i]) anchored.set(r, (anchored.get(r) || 0) + 1);
  });
  return pieces.map((_, i) => {
    if (!on[i]) return false;
    const root = find(i);
    return total.get(root) >= min && (!anchors || anchored.get(root) >= 2);
  });
}

/* runs of pieces back into features: the source feature's properties, the line cut where `keep` changes */
function rebuild(features, pieces, keep, passThrough, changed, alignedProperties) {
  const out = [];
  let run = null, at = null, origin = null;
  const flush = () => {
    if (run && run.length > 1) {
      const properties = { ...(alignedProperties ? alignedProperties(at) : features[at.f].properties) };
      if (origin) properties._frontierOrigin = JSON.stringify(origin);
      out.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: run }, properties });
    }
    run = origin = null;
  };
  pieces.forEach((p, i) => {
    if (!keep[i] || (run && (at.f !== p.f || at.l !== p.l || p.first || run.at(-1) !== p.a))) flush();
    if (!keep[i] || (changed && !changed.has(p.f))) return;
    if (!run) { run = [p.a]; at = p; origin = p.origin ? [p.origin[0]] : null; }
    run.push(p.b);
    if (origin) origin.push(p.origin[1]);
  });
  flush();
  if (passThrough) for (const { f, line } of pieces.skipped || []) if (!changed || changed.has(f)) out.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: line }, properties: Object.assign({}, features[f].properties || {}) });
  if (changed) features.forEach((feature, index) => { if (!changed.has(index)) out.push(feature); });
  return out;
}

function corroboratedOverlap(features, visible, epsKm, requireDirection = false) {
  const step = epsKm / 4;
  const index = pieceIndex(densify(visible, step), epsKm);
  const pieces = densify(features, step);
  const matched = pieces.map(({ a, b }) => requireDirection ? index.follows(a, b) : index.any((a[0] + b[0]) / 2, (a[1] + b[1]) / 2));
  return { pieces, matched };
}

/** Both supplies are already known to be the same frontier. Keep the first wherever the second has no ink within its stated error. */
export function withoutCorroboratedOverlap(features, visible, epsKm) {
  const { pieces, matched } = corroboratedOverlap(features, visible, epsKm);
  return matched.some(Boolean) ? rebuild(features, pieces, matched.map(hit => !hit), true) : features;
}

/** A dated way's own published coordinates can witness its representations at
 * multiple administrative levels. Cut only the extent covered by the witness. */
export function partitionCorroboratedOverlap(features, visible, epsKm) {
  const { pieces, matched } = corroboratedOverlap(features, visible, epsKm, true);
  const changed = new Set(pieces.filter((_, i) => matched[i]).map(piece => piece.f));
  return {
    leftover: changed.size ? rebuild(features, pieces, matched.map(hit => !hit), true, changed) : features,
    shared: rebuild(features, pieces, matched),
  };
}

/* Match extent along the source course, including the space between source
 * vertices. An angular test on the old course alone can leave its straight
 * chords beside the accepted river bends. Each projected interval is tied
 * to the source path named by the reciprocal match. */
function projectAlignment(era, pieces, index, target, sourceOf, eps) {
  const locations = new Map(pieces.map((p, i) => [p, i]));
  const cumulative = new Float64Array(pieces.length + 1);
  pieces.forEach((p, i) => { cumulative[i + 1] = cumulative[i] + p.len; });
  const intervals = [], used = new Map();
  const coordinatesAt = ({ p, t }) => [
    p.a[0] + (p.b[0] - p.a[0]) * t,
    p.a[1] + (p.b[1] - p.a[1]) * t,
  ];
  for (const p of target) {
    const owner = sourceOf.get(p);
    const accepts = q => q.f === owner.f && q.l === owner.l;
    const head = index.projectHit(...p.a, accepts), tail = index.projectHit(...p.b, accepts);
    if (!head || !tail) continue;
    const h = locations.get(head.p), t = locations.get(tail.p);
    const span = Math.abs(cumulative[h] + head.t * head.p.len - cumulative[t] - tail.t * tail.p.len);
    if (span > p.len + 2 * eps) continue;
    const a = h + head.t, b = t + tail.t;
    used.set(p, [coordinatesAt(head), coordinatesAt(tail)]);
    if (a === b) continue;
    intervals.push({ a: Math.min(a, b), b: Math.max(a, b), f: owner.f, l: owner.l,
      head: a < b ? p.a : p.b, tail: a < b ? p.b : p.a });
  }
  intervals.sort((u, v) => u.a - v.a);
  const cuts = [];
  for (const cut of intervals) {
    const last = cuts.at(-1);
    if (last && last.f === cut.f && last.l === cut.l && cut.a <= last.b) {
      if (cut.b > last.b) { last.b = cut.b; last.tail = cut.tail; }
    } else cuts.push(cut);
  }
  const remainder = [], changed = new Set();
  remainder.skipped = pieces.skipped;
  let pos = 0, distance = 0;
  pieces.forEach((p, i) => {
    let start = i, anchor = p.a;
    while (pos < cuts.length && cuts[pos].b <= i) {
      const cut = cuts[pos++];
      if (cut.b === i && cut.f === p.f && cut.l === p.l) anchor = cut.tail;
    }
    let j = pos;
    while (j < cuts.length && cuts[j].a < i + 1) {
      const cut = cuts[j];
      if (cut.a > start) remainder.push({ ...p, a: anchor, b: cut.head, first: p.first || start > i });
      distance += (Math.min(cut.b, i + 1) - Math.max(cut.a, i)) * p.len;
      changed.add(p.f);
      start = cut.b; anchor = cut.tail;
      if (start >= i + 1) break;
      j++;
    }
    if (anchor !== p.a) changed.add(p.f);
    if (start < i + 1) remainder.push({ ...p, a: anchor, first: p.first || start > i });
  });
  const remaining = used.size ? rebuild(era, remainder, remainder.map(() => true), true, changed) : era;
  return { remaining, used, distance };
}

/**
 * samePlace(era, modern, { epsKm, stepKm, excluded, eligible })
 *   era      — the record's border lines for the date (Features of LineString / MultiLineString)
 *   modern   — today's national border lines (the same supply the map draws at Now)
 *   epsKm    — the record's positional error against today's line
 *   stepKm   — the length lines are compared in (default a quarter of the tolerance). The map passes the size of one
 *              pixel when that is longer: a decision finer than a pixel cannot be seen, and a world view would
 *              otherwise compare every kilometre of every border on every redraw. ⚠ When a pixel is longer than the
 *              tolerance itself, the two lines are the same pixels: nothing is compared and the record draws
 *              (`unresolved: true`). That is a property of the screen, not of the border.
 *   excluded(x,y) — true where a dated change the geometry cannot see is stated (never handed over)
 *   eligible(feature) — false for a line whose record cannot state its position to that tolerance
 *   anchorKm — require near-coincident points along a run before treating a source without a shared way ID as a copy.
 *   align — build a replacement from the target coordinates with the source properties.
 *   exclusive — each witness point can identify only its closest candidate path.
 *   preserveUnmatched — reuse whole features that lost no ink, including their original vertices.
 *   corroboratingToleranceKm — a finer independent guide has already identified the first supply as the
 *     same named boundary. Use its precision for the minimum run only. Proximity and the reciprocal
 *     direction checks still use epsKm against the actual lines being compared.
 * Returns { era: what the record still draws, modern: today's pieces drawn in its place,
 *           matchedKm (record line handed over), candidateKm (record line within eps of today's),
 *           comparableKm (nearby stretches that run along today's border and can be handed over), eraKm }.
 */
export function samePlace(era, modern, opts) {
  const eps = +opts.epsKm, step = Math.max(eps / 4, +opts.stepKm || 0);
  const corroborating = opts.corroboratingToleranceKm;
  const min = (corroborating > 0 ? Math.min(eps, corroborating) : eps) * MIN_RUN_EPS;
  const excluded = opts.excluded || (() => false);
  const eraFeats = era || [], modFeats = modern || [];
  if (+opts.stepKm > eps) return { era: eraFeats, modern: [], matchedKm: 0, candidateKm: 0, comparableKm: 0, eraKm: 0, unresolved: true };
  const M = densify(modFeats, step);
  /* the record's lines are read only where today's lines are (the tiles on screen), widened by the farthest a
     projection looks */
  let box = null;
  if (M.length) {
    let w = Infinity, s2 = Infinity, e = -Infinity, n = -Infinity;
    for (const p of M) for (const q of [p.a, p.b]) { if (q[0] < w) w = q[0]; if (q[0] > e) e = q[0]; if (q[1] < s2) s2 = q[1]; if (q[1] > n) n = q[1]; }
    const dy = 3 * eps / KM_LAT, dx = 3 * eps / kxAt(Math.max(Math.abs(s2), Math.abs(n)));
    box = [w - dx, s2 - dy, e + dx, n + dy];
  }
  const E = densify(eraFeats, step, box || [0, 0, -1, -1]);
  const eligible = opts.eligible ? eraFeats.map((f) => !!opts.eligible(f)) : null;
  const mid = (p) => [(p.a[0] + p.b[0]) / 2, (p.a[1] + p.b[1]) / 2];
  const mIx = pieceIndex(M, eps), eIx = pieceIndex(E, eps);
  const eWin = windows(E, eps), mWin = windows(M, eps);
  /* 1. the record's pieces that today's line runs alongside, in groups longer than any crossing */
  const close = E.map((p) => { const [x, y] = mid(p); return mIx.any(x, y); });
  const eNear = E.map((p, i) => {
    if (eligible && !eligible[p.f]) return false;
    if (!close[i] || !along(eWin[i], mIx)) return false;
    const [x, y] = mid(p); return !excluded(x, y);
  });
  const anchors = opts.anchorKm > 0 ? E.map((p, i) => eNear[i] && mIx.any(...mid(p), opts.anchorKm)) : null;
  const eRun = keepLongGroups(E, eNear, min, anchors);
  const accepted = new Set(); E.forEach((p, i) => { if (eRun[i]) accepted.add(p); });
  /* 2. today's pieces whose nearest record piece is one of those, running along them */
  const sourceOf = opts.align ? new Map() : null;
  const mNear = M.map((p, j) => {
    const [x, y] = mid(p), n = eIx.nearest(x, y);
    if (!n || !accepted.has(n) || excluded(x, y)) return false;
    if (!along(mWin[j], eIx, q => accepted.has(q))) return false;
    sourceOf?.set(p, n);
    return true;
  });
  const mKeep = keepLongGroups(M, mNear, min);
  const kept = M.filter((_, i) => mKeep[i]);
  let eraKm = 0, candidateKm = 0;
  E.forEach((p, i) => { eraKm += p.len; if (close[i]) candidateKm += p.len; });
  if (sourceOf) {
    const projected = projectAlignment(eraFeats, E, eIx, kept, sourceOf, eps);
    // Keep the target course with the original source feature's attributes.
    const assigned = kept.filter(p => projected.used.has(p)).map(p => {
      const source = sourceOf.get(p);
      return { ...p, f: source.f, l: p.f + ':' + p.l + ':' + source.l, target: p.f, origin: projected.used.get(p) };
    });
    const restyle = opts.alignProperties && (p => opts.alignProperties(eraFeats[p.f], modFeats[p.target]));
    return {
      era: projected.remaining,
      modern: rebuild(modFeats, M, M.map(p => projected.used.has(p))),
      aligned: rebuild(eraFeats, assigned, assigned.map(() => true), false, null, restyle),
      matchedKm: projected.distance, candidateKm, comparableKm: projected.distance, eraKm,
    };
  }
  /* 3. the record's piece goes only where an accepted piece of today's line runs along it */
  const kIx = pieceIndex(kept, eps);
  const besideKept = (p, i) => {
    const [x, y] = mid(p);
    if (!kIx.nearest(x, y) || !along(eWin[i], kIx)) return false;
    if (!opts.exclusive) return true;
    const point = kIx.project(x, y);
    const candidate = eIx.nearest(point[0], point[1]);
    return candidate?.f === p.f && candidate.l === p.l;
  };
  /* a line of a record that cannot state position (Cliopatria, a historical-basemaps sheet) drawn on the same
     date along a stretch another record handed over is a second copy of that border: it never decides a hand-over,
     but it does not stay beside today's line as a doubled stroke either */
  const copy = eligible ? keepLongGroups(E, E.map((p, i) => !eligible[p.f] && besideKept(p, i) && !excluded(...mid(p))), min) : null;
  const eGone = E.map((p, i) => (eRun[i] && besideKept(p, i)) || !!copy?.[i]);
  const changed = opts.preserveUnmatched ? new Set() : null;
  let matchedKm = 0, comparableKm = 0;
  E.forEach((p, i) => {
    if (eRun[i] || copy?.[i]) comparableKm += p.len;
    if (eGone[i]) { matchedKm += p.len; changed?.add(p.f); }
  });
  const result = { era: rebuild(eraFeats, E, eGone.map(g => !g), true, changed),
    modern: rebuild(modFeats, M, mKeep), matchedKm, candidateKm, comparableKm, eraKm };
  if (opts.captureEra) result.eraMatched = rebuild(eraFeats, E, eGone);
  return result;
}
