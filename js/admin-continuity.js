/* ============================================================================
 *  admin-continuity.js — WHERE A PAST DATE'S SUBDIVISIONS ARE TODAY'S  (hist-admin-continuity)
 * ----------------------------------------------------------------------------
 *  利用者の決定（2026-12-02）: 今と同じ所は、過去の日付でも今と同じ線・同じ精度で描く。今と違う描き方を
 *  するのは変更の証拠がある所だけ。今と同じであることに証拠を要求しない。証拠が要るのは変更のほう。
 *
 *  ══ WHAT THIS REPLACES, MEASURED ON PRODUCTION 2026-12-02 ══════════════════════════════════
 *  The subdivision layer asked the opposite question — «is there a record saying this ground is still
 *  today's?» (js/admin-present.js `makeRegion`, an OPEN row in force) — and drew nothing where the
 *  record was silent. At 2023-06-15 over China every provincial line disappeared (no Chinese row is
 *  dated, so none is in force); in 2019 about 80% of the uncovered ground was uncovered for the reason
 *  `undated` (data/hist-coverage-holes.json). Silence was read as «changed».
 *
 *  ══ THE RULE (利用者の規則 (C), 2026-12-02) ══════════════════════════════════════════════════
 *  「変更の記録が無い」を連続の根拠にしてよいのは、その資料が変更を記録していたはずの期間の中だけ。
 *  So the ground where today's line is the date's line («T») is ground a TRACKING source covers at the date —
 *    · ISO 3166-2's change history, for every country from the first edition (and after its last change to the set),
 *    · a source-backed administrative role or a published open unit window still supported by the fill,
 *    · a researched date from which the country's present set stands (the institution — scripts/histadmin/systems.json),
 *    · a record that says its unit in force at the date is still today's (OpenHistoricalMap's open rows) —
 *  less the ground a record says CHANGED:
 *    (a) a unit IN FORCE at d whose record has ENDED since — it states a boundary that is not today's;
 *    (b) a unit of today that began after d (its record or Wikidata STATES the start) — today's boundary did not exist.
 *  Ground no source covers is UNKNOWN: silence there is not continuity, and today's line is not drawn on it.
 *  Off «T», a stretch of today's line is still drawn where a unit in force at d has an edge along it (the partial
 *  re-use: an old province whose border with its neighbour never moved) — and there the era record's own stroke
 *  steps aside for it, so one boundary is struck once. The tracking ledger is data/hist-admin-continuity.json
 *  (scripts/build-hist-admin-continuity.mjs).
 *
 *  ⚠ A START IS EVIDENCE ONLY WHEN A RECORD STATES IT. A start IntMap derived (a set floor, a class
 *  bound, a map's date) is a bound on drawing, not a statement that the boundary changed then.
 *  ⚠ TODAY'S LINE IS KEPT WHEREVER ONE OF ITS SIDES IS «T». A line along the edge of «T» is that ground's
 *  boundary, which has not moved; a line with no side on «T» is drawn only where a boundary in force runs along it.
 *
 *  ⚠ PURE — no map, no window, no clock. js/time-admin1.js and scripts/hist-continuity.mjs (the gate,
 *  npm run check:histcontinuity) evaluate the same functions (.agents/rules/no-ad-hoc-hardcoding.md §5).
 * ==========================================================================*/

/* ⚠ THE TOLERANCE, WITH ITS THREE FACTS (.agents/rules/no-ad-hoc-hardcoding.md §4)
   OBSERVATION: 2026-12-02 — every third vertex of the OpenHistoricalMap first-tier units in force at 1900-06-15 (435 units)
     and 1950-06-15 (373) that have ended since, against the nearest edge of today's first-level outlines
     (data/admin1-world.json.gz): of the vertices within 15 km, 53% / 51% lie within 2 km (p50 1.8 / 1.9 km), the count
     falls to a trough at 3 km and rises to a second mode at 4–6 km (boundaries that really differ). 2 km is the end of the
     first mode — the same boundary drawn by two hands; in the browser today's line is OpenStreetMap's, finer than that
     outline set, so the offsets there are smaller. Numbers in dev-notes/2026-12-02-hist-admin-continuity.md.
   EXPIRES: when a record coarser than those is spliced into a tier, or the tiers are rebuilt at a different tolerance —
     re-measure with the same query.
   OWNER: this file. js/time-admin1.js and scripts/hist-continuity.mjs read it from here. */
export const CONTINUITY_TOL_KM = 2;

const KM_LAT = 110.574, KM_LNG0 = 111.320;
const kmX = (y) => KM_LNG0 * Math.max(Math.cos(y * Math.PI / 180), 0.05);

/** a row's start / end as sortable YYYYMMDD */
const rowStart = (f) => f[2] * 10000 + f[3] * 100 + f[4];
export const rowEnd = (f) => f[5] * 10000 + f[6] * 100 + f[7];
/** the record STATES this edge (not derived, not absent) — the bundles' `dates[...]` shape */
export function statedEdge(x) { return !!(x && x.raw != null && x.raw !== '' && !x.derived); }

/**
 * evidenceOf(row, dates, t, open) — what one row says about the ground under it at YYYYMMDD `t`.
 *   'ended'  in force at t, and its record has ended since: a boundary that is not today's
 *   'newer'  in force today, and its record states a start after t: today's boundary did not exist yet
 *   'today'  in force at t and still in force (its record states no change since)
 *   null     says nothing about t
 * `open` is the caller's reading of «still in force today» (js/admin-present.js rowIsToday).
 */
export function evidenceOf(row, dates, t, open) {
  const s = rowStart(row), e = rowEnd(row);
  if (s <= t && t < e) return open ? 'today' : 'ended';
  if (open && s > t && statedEdge(dates && dates.start)) return 'newer';
  return null;
}

function polysOf(g) {
  if (!g) return [];
  if (g.type === 'Polygon') return [g.coordinates];
  if (g.type === 'MultiPolygon') return g.coordinates || [];
  return [];
}

/* «is (x,y) inside any of these polygons», asked tens of thousands of times per view: every ring edge is bucketed by the
   0.25° latitude band it spans, and a point casts its ray only against the edges of its own band (even-odd per polygon,
   so a hole flips the answer back). A 1° box index first rules out the polygons that cannot hold the point.
   ⚠ LAZY, AND THAT IS MEASURED: the bands of a polygon are built the first time a point falls in its box. The second
   tier hands this the whole world's units in force; building every band at once held the page for 20 s at z6.2 and the
   renderer was lost on the next camera move (tests/r530.spec.js in CI, 2026-12-03). Only the eager pass over the
   coordinates (the boxes) touches every polygon; the memory grows with the ground the map has asked about. */
function polygonIndex(polys) {
  const B = 4, items = [], cells = new Map();
  for (const p of polys) {
    let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
    for (const r of p) for (const a of r) {
      if (a[0] < w) w = a[0]; if (a[0] > e) e = a[0]; if (a[1] < s) s = a[1]; if (a[1] > n) n = a[1];
    }
    if (!isFinite(w)) continue;
    const k = items.push({ b: [w, s, e, n], p, bands: null }) - 1;
    for (let cx = Math.floor(w); cx <= Math.floor(e); cx++) for (let cy = Math.floor(s); cy <= Math.floor(n); cy++) {
      const key = cx + ':' + cy; let A = cells.get(key); if (!A) cells.set(key, A = []); A.push(k);
    }
  }
  const bandsOf = (it) => {
    if (it.bands) return it.bands;
    const bands = new Map();
    for (const r of it.p) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const a = r[i], b = r[j];
      if (a[1] === b[1]) continue;
      const lo = Math.floor(Math.min(a[1], b[1]) * B), hi = Math.floor(Math.max(a[1], b[1]) * B);
      for (let k = lo; k <= hi; k++) { let L = bands.get(k); if (!L) bands.set(k, L = []); L.push(a[0], a[1], b[0], b[1]); }
    }
    return (it.bands = bands);
  };
  const at = (x, y) => {
    const A = cells.get(Math.floor(x) + ':' + Math.floor(y)); if (!A) return false;
    for (const k of A) {
      const it = items[k], bb = it.b; if (x < bb[0] || x > bb[2] || y < bb[1] || y > bb[3]) continue;
      const L = bandsOf(it).get(Math.floor(y * B)); if (!L) continue;
      let inside = false;
      for (let i = 0; i < L.length; i += 4) {
        const xi = L[i], yi = L[i + 1], xj = L[i + 2], yj = L[i + 3];
        if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
      }
      if (inside) return true;
    }
    return false;
  };
  /* some polygon's box meets [w,s,e,n] — false means no point of the box is inside any polygon */
  at.reaches = (w, s, e, n) => {
    for (let cx = Math.floor(w); cx <= Math.floor(e); cx++) for (let cy = Math.floor(s); cy <= Math.floor(n); cy++) {
      for (const k of cells.get(cx + ':' + cy) || []) { const bb = items[k].b; if (bb[0] <= e && bb[2] >= w && bb[1] <= n && bb[3] >= s) return true; }
    }
    return false;
  };
  return at;
}

/**
 * nearLines(lines, tolKm) — near(x, y): some segment of `lines` (an array of coordinate arrays) lies
 * within tolKm of the point. A 1° cell index; the query looks only at the cells the disc reaches.
 * ⚠ LAZY for the same measured reason as polygonIndex: lines are registered by their box in coarse 8° buckets, and a
 * 1° cell's segments are gathered the first time a query reaches that cell.
 */
export function nearLines(lines, tolKm) {
  const G = 8, boxes = [], coarse = new Map(), cells = new Map();
  let any = false, W = Infinity, S = Infinity, E = -Infinity, N = -Infinity;
  for (const l of lines || []) {
    let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
    for (let j = 1; j < l.length; j++) {
      const a = l[j - 1], b = l[j];
      if (Math.abs(a[0] - b[0]) > 180) continue;
      w = Math.min(w, a[0], b[0]); e = Math.max(e, a[0], b[0]); s = Math.min(s, a[1], b[1]); n = Math.max(n, a[1], b[1]);
    }
    if (!isFinite(w)) continue;
    any = true;
    W = Math.min(W, w); E = Math.max(E, e); S = Math.min(S, s); N = Math.max(N, n);
    const k = boxes.push([w, s, e, n, l]) - 1;
    for (let gx = Math.floor(w / G); gx <= Math.floor(e / G); gx++) for (let gy = Math.floor(s / G); gy <= Math.floor(n / G); gy++) {
      const key = gx + ':' + gy; let A = coarse.get(key); if (!A) coarse.set(key, A = []); A.push(k);
    }
  }
  const cellOf = (cx, cy) => {
    const key = cx + ':' + cy; let seg = cells.get(key);
    if (seg) return seg;
    seg = [];
    for (const k of coarse.get(Math.floor(cx / G) + ':' + Math.floor(cy / G)) || []) {
      const [w, s, e, n, l] = boxes[k];
      if (e < cx || w >= cx + 1 || n < cy || s >= cy + 1) continue;
      for (let j = 1; j < l.length; j++) {
        const a = l[j - 1], b = l[j];
        if (Math.abs(a[0] - b[0]) > 180) continue;
        if (Math.floor(Math.max(a[0], b[0])) < cx || Math.floor(Math.min(a[0], b[0])) > cx) continue;
        if (Math.floor(Math.max(a[1], b[1])) < cy || Math.floor(Math.min(a[1], b[1])) > cy) continue;
        seg.push(a, b);
      }
    }
    cells.set(key, seg);
    return seg;
  };
  const tol2 = tolKm * tolKm;
  const near = (x, y) => {
    if (!any) return false;
    const kx = kmX(y), dx = tolKm / kx, dy = tolKm / KM_LAT;
    if (x < W - dx || x > E + dx || y < S - dy || y > N + dy) return false;
    for (let cx = Math.floor(x - dx); cx <= Math.floor(x + dx); cx++) for (let cy = Math.floor(y - dy); cy <= Math.floor(y + dy); cy++) {
      const s = cellOf(cx, cy);
      for (let i = 0; i < s.length; i += 2) {
        const a = s[i], b = s[i + 1];
        const ax = (a[0] - x) * kx, ay = (a[1] - y) * KM_LAT, vx = (b[0] - a[0]) * kx, vy = (b[1] - a[1]) * KM_LAT;
        const nn = vx * vx + vy * vy, t = nn ? Math.max(0, Math.min(1, -(ax * vx + ay * vy) / nn)) : 0;
        if ((ax + t * vx) ** 2 + (ay + t * vy) ** 2 <= tol2) return true;
      }
    }
    return false;
  };
  near.empty = !any;
  /* some line's box comes within tolKm of [w,s,e,n] — false means near() is false everywhere in the box */
  near.reaches = (w, s, e, n) => {
    if (!any) return false;
    const dy = tolKm / KM_LAT, dx = tolKm / kmX(Math.max(Math.abs(s), Math.abs(n)));
    if (e + dx < W || w - dx > E || n + dy < S || s - dy > N) return false;
    for (let gx = Math.floor((w - dx) / G); gx <= Math.floor((e + dx) / G); gx++) for (let gy = Math.floor((s - dy) / G); gy <= Math.floor((n + dy) / G); gy++) {
      for (const k of coarse.get(gx + ':' + gy) || []) { const b = boxes[k]; if (b[0] <= e + dx && b[2] >= w - dx && b[1] <= n + dy && b[3] >= s - dy) return true; }
    }
    return false;
  };
  return near;
}
/** every ring of every polygon of the features, as coordinate arrays */
function outlinesOf(features) {
  const out = [];
  for (const f of features || []) for (const p of polysOf(f && f.geometry)) for (const r of p) out.push(r);
  return out;
}
/** the coordinate arrays of line features */
export function linesOf(features) {
  const out = [];
  for (const f of features || []) {
    const g = f && f.geometry; if (!g) continue;
    if (g.type === 'LineString') out.push(g.coordinates);
    else if (g.type === 'MultiLineString') for (const l of g.coordinates) out.push(l);
  }
  return out;
}

/** clipLines' `breaks`: cut a segment into pieces no longer than `km`, so a long tile segment is judged
    along its length and not by one midpoint (a z3 tile carries segments of tens of kilometres) */
export function pieces(km) {
  return (a, b) => {
    const kx = kmX((a[1] + b[1]) / 2), len = Math.hypot((b[0] - a[0]) * kx, (b[1] - a[1]) * KM_LAT);
    const n = Math.ceil(len / km); if (!(n > 1) || n > 4096) return [];
    const out = []; for (let i = 1; i < n; i++) out.push(i / n); return out;
  };
}

/**
 * trackedGround(ledger, today, t) — which of today's first-level units a tracking source covers at YYYYMMDD t
 * (data/hist-admin-continuity.json, built by scripts/build-hist-admin-continuity.mjs). `today` is the outline set the
 * ledger is keyed to (data/admin1-world.json.gz: { f: [{ i: ISO3, n: names incl. the ISO 3166-2 code, g }] }).
 * A unit is
 *   newer    — today's outline was absent at t, because it began later or because a source states an interruption;
 *   tracked  — ISO 3166-2 covers its country at t (from the first edition, and after the country's last change to the
 *              set), or research establishes that its country's present set stood at t (`system.since`), or — where no
 *              change to the country's set is recorded after t — the unit's vetted continuation covers t;
 *   unknown  — otherwise: no source says what was there, so silence is not continuity (利用者の規則 (C)).
 * Returns { tracked: [Feature], newer: [Feature], unknown: [Feature] } of today's outlines.
 */
const ymdOf = (s) => { const m = /^(-?\d{1,4})-(\d\d)-(\d\d)/.exec(String(s)); return m ? (+m[1]) * 10000 + (+m[2]) * 100 + (+m[3]) : null; };
function codeOf(f) { return String((f && f.n) || '').split('|').find((p) => /^[A-Z]{2}-[A-Z0-9]{1,3}$/.test(p)) || null; }
/* A local selector for the exact outline version verified by the ledger build. The identifier alone
   can be shared by a city and a rural municipality. Bounds and vertex count distinguish their rings. */
export function outlineTrackingKey(f) {
  const tags = String(f.n || '').split('|'), hasc = tags.find((p) => /^[A-Z]{2}\.[A-Z0-9]{2,3}$/.test(p)) || '';
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity, vertices = 0;
  const polygons = f.g.type === 'Polygon' ? [f.g.coordinates] : f.g.coordinates;
  for (const polygon of polygons) for (const ring of polygon) for (const [x, y] of ring) {
    west = Math.min(west, x); south = Math.min(south, y); east = Math.max(east, x); north = Math.max(north, y);
    vertices++;
  }
  return [f.i, codeOf(f), hasc, west, south, east, north, vertices].join('/');
}
export function trackedGround(ledger, today, t) {
  const out = { tracked: [], newer: [], unknown: [] };
  if (!ledger || !today) return out;
  const first = ymdOf(ledger.isoFirst);
  /* A documented lower bound can establish a future change to the set. The first date tracked by a positive
     continuity source has no such implication. Legacy ledgers used inception for both. */
  const trackedSince = ledger.trackedSince ?? ledger.inception;
  const scoped = new Set(ledger.scopedOutlines || []);
  const ambiguous = new Set(ledger.ambiguousOutlines || []);
  const setChange = new Map();
  for (const f of today.f || []) {
    const code = codeOf(f), inc = code && ledger.inception ? ledger.inception[code] : null;
    if (ambiguous.has(f.i + '/' + code)) continue;
    if (inc != null && inc > t) setChange.set(f.i, true);
  }
  for (const f of today.f || []) {
    const c = ledger.countries ? ledger.countries[f.i] : null, code = codeOf(f), inc = code && ledger.inception ? ledger.inception[code] : null;
    const starts = code && trackedSince ? trackedSince[code] : null;
    const feat = { type: 'Feature', geometry: f.g, properties: { code, iso3: f.i } };
    const unit = f.i + '/' + code;
    const window = scoped.has(unit) ? ledger.outlineWindows[outlineTrackingKey(f)] : null;
    if (window?.absent?.some(([from, to]) => from <= t && t < to)) { out.newer.push(feat); continue; }
    const verified = window?.from != null && t >= window.from;
    if ((window?.until != null && t >= window.until) || (ambiguous.has(unit) && !verified)) { out.unknown.push(feat); continue; }
    if (inc != null && inc > t) { out.newer.push(feat); continue; }
    const isoFrom = c ? ymdOf(c.isoFrom) : null, since = c && c.system ? ymdOf(c.system.since) : null;
    const setChanged = isoFrom != null && isoFrom > first;   /* ISO records a change to the set after its first edition */
    const countryTracks = !c?.unverifiedIsoCodes?.[code] && ((isoFrom != null && t >= isoFrom) || (since != null && t >= since));
    const tracked = verified || countryTracks
      || (starts != null && starts <= t && !(setChanged && t < isoFrom) && !setChange.get(f.i));
    (tracked ? out.tracked : out.unknown).push(feat);
  }
  return out;
}

/**
 * makeContinuity({ inForce, newer, tracked, tolKm }) — the ground and the lines at one date.
 *   inForce  the units in force at the date (GeoJSON Features); `properties._open` = still in force today
 *   newer    today's outlines a record excludes at the date, including a documented interruption
 *   tracked  ground a tracking source covers at the date (trackedGround(...).tracked)
 * The ground where today's line is the date's line («T») is: tracked ground, or a unit in force whose record says it is
 * still today's — less every changed unit (one in force that has ended since, or one of today's that was absent).
 * Everywhere else no source answers, or a source says it was different: today's line is not drawn there, except where a
 * boundary in force at the date runs along it (the partial re-use), and the record's own stroke is drawn instead.
 * Returns
 *   changed           how many units say the ground changed
 *   todayAt(x,y)      the point lies on «T»
 *   changedAt(x,y)    the point lies under a changed unit
 *   sideToday(a,b)    a side of the segment, one tolerance out, lies on «T»
 *   keepModern(ways)  clipLines predicate for today's line: a side on «T», or a boundary in force runs along it
 *                     (`ways`: lines in force at the date from another supply, the tiles)
 *   keepEra(near)     clipLines predicate for the record's stroke: no side on «T» and today's line not within reach
 */
/* the tracked ground changes only on the few dates a source's coverage changes, while the clock moves through many —
   so its index (hundreds of thousands of outline edges worldwide) is built once per SET of tracked units and reused */
const _tracked = new Map();
function trackedIndex(tracked) {
  if (!tracked || !tracked.length) { const none = () => false; none.reaches = () => false; return none; }
  const key = tracked.length + ':' + tracked.map((f) => { const p = f.properties || {}; return p.code || '#' + (p.iso3 || ''); }).join(',');
  let ix = _tracked.get(key);
  if (!ix) {
    const polys = []; for (const f of tracked) polys.push(...polysOf(f.geometry));
    ix = polygonIndex(polys);
    if (_tracked.size >= 4) _tracked.delete(_tracked.keys().next().value);
    _tracked.set(key, ix);
  }
  return ix;
}

export function makeContinuity({ inForce, newer, tracked, tolKm }) {
  const tol = tolKm != null ? +tolKm : CONTINUITY_TOL_KM;
  const changedPolys = [], keptPolys = [];
  for (const f of inForce || []) ((f.properties && f.properties._open) ? keptPolys : changedPolys).push(...polysOf(f.geometry));
  for (const f of newer || []) changedPolys.push(...polysOf(f.geometry));
  const changedAt = polygonIndex(changedPolys), keptRows = polygonIndex(keptPolys), keptTracked = trackedIndex(tracked);
  const keptAt = (x, y) => keptTracked(x, y) || keptRows(x, y);
  const todayAt = (x, y) => keptAt(x, y) && !changedAt(x, y);
  const edges = nearLines(outlinesOf(inForce), tol);
  function sideToday(a, b) {
    const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2;
    const kx = kmX(y), vx = (b[0] - a[0]) * kx, vy = (b[1] - a[1]) * KM_LAT, n = Math.hypot(vx, vy);
    if (!n) return todayAt(x, y);
    const ox = (-vy / n) * tol / kx, oy = (vx / n) * tol / KM_LAT;
    return todayAt(x + ox, y + oy) || todayAt(x - ox, y - oy);
  }
  function keepEra(nearToday) {
    return (x, y, _p, a, b) => !(nearToday && nearToday(x, y)) && !(!a || !b ? todayAt(x, y) : sideToday(a, b));
  }
  function keepModern(ways) {
    const alongWay = ways && ways.length ? nearLines(ways, tol) : null;
    return (x, y, _p, a, b) => {
      if (edges(x, y) || (alongWay && alongWay(x, y))) return true;
      return !a || !b ? todayAt(x, y) : sideToday(a, b);
    };
  }
  /* (hist-admin-continuity) «keepEra keeps every point of this box» without asking point by point: nothing «today» lies within
     tol of it (no tracked or still-open polygon reaches the box grown by tol) and today's lines do not come near it. Measured:
     clipping every ended second-level unit of the world piece by piece held CI's page for 30 s at z6.2 (tests/r530.spec.js,
     2026-12-04); the answer is the same — a point keepEra would drop needs a «today» polygon or a today's line within tol. */
  function eraWhole(w, s, e, n, nearToday) {
    const dy = tol / KM_LAT, dx = tol / kmX(Math.max(Math.abs(s), Math.abs(n)));
    if (keptTracked.reaches(w - dx, s - dy, e + dx, n + dy) || keptRows.reaches(w - dx, s - dy, e + dx, n + dy)) return false;
    return !(nearToday && (nearToday.reaches ? nearToday.reaches(w, s, e, n) : true));
  }
  return { changed: changedPolys.length, todayAt, changedAt, sideToday, keepModern, keepEra, eraWhole, tolKm: tol };
}
