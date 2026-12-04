/* ============================================================================
 *  IntMap · A COARSE BOUNDARY REDRAWN ALONG THE RIVER OR WALL HISTORY SAYS IT FOLLOWED — the reader
 *  (hist-border-refine)
 * ----------------------------------------------------------------------------
 *  data/hist-courses.js (scripts/build-hist-courses.mjs) names, for a ring of a coarse record, the vertex
 *  ranges of its drawn runs that are that record's drawing of a stretch a reviewed fact says followed a river
 *  or wall (scripts/histcourse/courses.json, two sources each) — and the feature's own vertices to draw there
 *  instead. Every decision is in that file; this only splices.
 *
 *  ⚠ NOT ON THE BOOT PATH. js/border-coast.js (which is) imports this module only when a Cliopatria line is
 *  first drawn — the start-up budget (check:perf eager) is not paid for a time-machine-only reader.
 *  ⚠ OPTIONAL in the same way the coast marks are: absent, or for another pool, a ring is drawn exactly as the
 *  marks say.
 *  ⚠ A REDRAW HOLDS ONLY WHILE ITS FACT DOES. A ring is pooled across every row (and date) that draws it, so
 *  each substitution is in force only while the clock `t` (a sortable YYYYMMDD day) is inside its course's
 *  `days` [from, to) — and with no clock, never. The caller that memoises lines keys them by `epoch(t)`.
 * ==========================================================================*/

/* the course file, by a script tag (it assigns window.__IMBCOURSE) — resolves the reader, or null */
/* ══ (hist-line-precision) WHERE A RECORD'S LINES ARE NOT WHERE THE BOUNDARY WAS — DRAWN AS APPROXIMATE ══════════
   「歴史学的に分かっていないならまだしも」— a line the reader cannot tell from a surveyed one is a claim of where the
   boundary ran. Measured 2026-12-02 by scripts/hist-line-precision.mjs (the canon of these numbers — re-run it to
   renew them): on the eve of the day a finer record takes over, the world is the world of the next morning, so a
   coarser record's distance from the finer record's line that day is its own positional error. Against CShapes on
   1886-01-01 and OpenHistoricalMap on 1689-01-01 (samples within 25 km, every 1 km of drawn line):
     Cliopatria                         median 5.7 / 4.4 km, p90 21.1 / 17.9 km
     historical-basemaps sheets         median 6.2 / 8.1 km, p90 17.6 / 20.6 km  (the rest: 6.1 / 8.8, 20.4 / 21.1)
     OpenHistoricalMap (for contrast)   median 1.3 km, p90 8.7 km against CShapes
   Neither Cliopatria nor the sheets state a positional precision for a line (the sheets' BORDERPRECISION is the
   upstream's class of the boundary — approximate / moderately precise / determined by international law — not of its digitising; its
   rows classed 3 — «determined by international law» — measure as far off as the rest). A record is listed here when its median error is more than one
   screen pixel at z6 (1.7 km at 45°, the zoom at which a country fills the view) — then its lines are stroked as
   approximate (BORDERPRECISION 1: the dash and the «Approximate boundary» label the map already has for that
   class), except the stretches a reviewed course redraws along the river or wall itself (`pieces` below), which
   are the surveyed feature. It lives here, beside the courses, so the start-up path pays nothing for it
   (js/border-coast.js `wholeLines` asks `strokes` once this module has arrived, and repaints on its arrival). The polygon, its colour, its name and its card are the record's, unchanged — only the
   stroke says how sure it is.
   `rec` is the `_rec` js/time-borders.js puts on a feature of the record: a ring no bundle hands over (the era layer's
   fallback fetches the historical-basemaps sheet whole) is judged by the feature's record instead of its ring's.
   EXPIRES when a listed record is re-digitised or replaced (re-run the instrument; a record that measures within the
   pixel leaves the list). Keyed by the window global each bundle assigns, as data/border-coast.js's `global`. */
export const RECORD_PRECISION = {
  __HISTCLIO:     { grade: 'approximate', rec: 'clio',  seamMedianKm: [5.74, 4.35], seamP90Km: [21.10, 17.85] },
  __HISTERAS:     { grade: 'approximate', rec: 'sheet', seamMedianKm: [6.16, 8.11], seamP90Km: [17.60, 20.61] },
  __HISTERASREST: { grade: 'approximate', rec: 'sheet', seamMedianKm: [6.07, 8.82], seamP90Km: [20.44, 21.13] },
  __HISTPEICOUNTIES: { grade: 'approximate', rec: 'pei-counties', reconstructed: true },
  __HISTHAWAIITAXDISTRICTS: { grade: 'approximate', rec: 'hawaiian-kingdom-tax-districts', reconstructed: true },
};
export function open(win, doc) {
  return new Promise((res) => {
    if (win.__IMBCOURSE) { res(reader(win, win.__IMBCOURSE)); return; }
    if (!doc || typeof doc.createElement !== 'function') { res(null); return; }
    const s = doc.createElement('script'); s.src = 'data/hist-courses.js'; s.async = true;
    s.onload = () => res(win.__IMBCOURSE ? reader(win, win.__IMBCOURSE) : null);
    s.onerror = () => res(null);
    doc.head.appendChild(s);
  });
}

function reader(win, C) {
  const active = (x, t) => { const c = C.courses && C.courses[x[2]]; return !!(c && c.days && t >= c.days[0] && t < c.days[1]); };
  /* the substitutions for ring `ri` of the pool `global` holds at `t` — only if that pool is the one they were
     derived from (same length), as a mark is */
  function at(global, ri, poolLen, t) {
    if (!C.sets || t == null) return null;
    for (const k in C.sets) {
      const s = C.sets[k];
      if (s && s.global === global) { const l = (s.rings === poolLen && s.sub && s.sub[ri]) || null; if (!l) return null; const a = l.filter((x) => active(x, t)); return a.length ? a : null; }
    }
    return null;
  }
  /* a ring the page holds: by the origin js/hist-bundles.js records for it (the bundles live in a Worker and the
     page holds a sparse mirror), else by identity in a bundle on window (the node harnesses) */
  function of(ring, t) {
    if (t == null || !ring) return null;
    let origin = null; try { origin = win.IntMapHistBundles ? win.IntMapHistBundles.ringOrigin(ring) : null; } catch (_) { origin = null; }
    if (origin) return at(origin[0], origin[1], origin[2], t);
    for (const k in C.sets) {
      const s = C.sets[k], b = s && win[s.global];
      if (b && Array.isArray(b.rings) && b.rings.length === s.rings) { const i = b.rings.indexOf(ring); if (i >= 0) return at(s.global, i, s.rings, t); }
    }
    return null;
  }
  /* which stretch of time `t` is in, among every course's [from, to) — two dates with the same answer draw the
     same substitutions */
  const edges = [...new Set((C.courses || []).flatMap((c) => c.days || []))].sort((a, b) => a - b);
  function epoch(t) { if (t == null) return -1; let n = 0; for (const e of edges) { if (e <= t) n++; else break; } return n; }
  /* one run V[a..b] with the substitutions inside it spliced in: V[..x0-1], the course's own vertices i0 → i1,
     then V[x1+1..] — one continuous line, so nothing about the run's ends moves */
  function splice(V, a, b, subs) {
    const out = [];
    let i = a;
    for (const s of subs) {
      if (s[0] < a || s[1] > b) continue;
      for (; i < s[0]; i++) out.push(V[i]);
      const line = C.courses[s[2]] && C.courses[s[2]].line;
      if (!line) { for (; i <= s[1]; i++) out.push(V[i]); continue; }
      if (s[4] >= s[3]) for (let j = s[3]; j <= s[4]; j++) out.push(line[j]);
      else for (let j = s[3]; j >= s[4]; j--) out.push(line[j]);
      i = s[1] + 1;
    }
    for (; i <= b; i++) out.push(V[i]);
    return out;
  }
  /* every drawn run of a closed ring (`mark` as data/border-coast.js writes it) with the substitutions spliced in */
  function runs(V, mark, subs) {
    if (mark === 1 || !Array.isArray(mark)) return [splice(V, 0, V.length - 1, subs)];
    const out = [];
    for (const run of mark) { const seg = splice(V, run[0], run[1], subs); if (seg.length > 1) out.push(seg); }
    return out;
  }
  /* (hist-line-precision) the same runs, split where a course begins and ends: [{ line, course }] — `course` true for
     the river's or wall's own vertices, false for the record's drawing. Joined end to end the pieces are exactly
     `runs` (each coarse piece ends on the course's first vertex and the next one starts on its last), so the picture is
     the same path; the split only lets a reader stroke the reviewed stretch as surveyed and the rest as the record's. */
  function pieces(V, mark, subs) {
    const spans = (mark === 1 || !Array.isArray(mark)) ? [[0, V.length - 1]] : mark;
    const out = [];
    for (const [a, b] of spans) {
      let cur = [], i = a;
      const flush = () => { if (cur.length > 1) out.push({ line: cur, course: false }); };
      for (const s of subs || []) {
        if (s[0] < a || s[1] > b) continue;
        for (; i < s[0]; i++) cur.push(V[i]);
        const line = C.courses[s[2]] && C.courses[s[2]].line;
        if (!line) { for (; i <= s[1]; i++) cur.push(V[i]); continue; }
        const c = [];
        if (s[4] >= s[3]) for (let j = s[3]; j <= s[4]; j++) c.push(line[j]);
        else for (let j = s[3]; j >= s[4]; j--) c.push(line[j]);
        cur.push(c[0]); flush();
        if (c.length > 1) out.push({ line: c, course: true });
        cur = [c[c.length - 1]];
        i = s[1] + 1;
      }
      for (; i <= b; i++) cur.push(V[i]);
      flush();
    }
    return out;
  }
  /* (border-provenance) the reviewed course record a substitution names (its `[2]`): name, kind, span, sides, sources */
  const course = (i) => (C.courses && C.courses[i]) || null;
  /* (hist-line-precision) the bundle a ring belongs to: the origin js/hist-bundles.js records for it, else (the node
     harnesses) by identity in a listed bundle on window */
  function globalOf(ring) {
    let o = null; try { o = win.IntMapHistBundles ? win.IntMapHistBundles.ringOrigin(ring) : null; } catch (_) { o = null; }
    if (o) return o[0];
    for (const g in RECORD_PRECISION) { const b = win[g]; if (b && Array.isArray(b.rings) && b.rings.indexOf(ring) >= 0) return g; }
    return null;
  }
  const byRec = (rec) => Object.values(RECORD_PRECISION).find((R) => R.rec === rec) || null;
  const approximate = (ring, props) => { const g = globalOf(ring), R = g ? RECORD_PRECISION[g] : (props && props._rec != null ? byRec(props._rec) : null);
    return !!(R && R.grade === 'approximate'); };
  /* the line features of one polygon feature whose rings belong to a record listed approximate — null for any other, which
     js/border-coast.js strokes as before. Three strokes: the record's drawing (BORDERPRECISION 1), a reviewed course's own
     vertices (no upstream class: it is the river or the wall), and any ring of an unlisted record unchanged. */
  function features(f, polys, markOf, t) {
    const props = f.properties || {};
    if (!polys.some((p) => p.some((r) => r && r.length > 1 && approximate(r, props)))) return null;
    const exact = [], approx = [], surveyed = [];
    for (const p of polys) for (const r of p) {
      if (!r || r.length < 2) continue;
      const n = r.length, V = (n > 1 && r[0][0] === r[n - 1][0] && r[0][1] === r[n - 1][1]) ? r : r.concat([r[0]]);
      const mark = markOf(r), subs = of(r, t) || [];
      if (mark === 0) continue;
      if (!approximate(r, props)) { for (const l of runs(V, mark, subs)) if (l.length > 1) exact.push(l); continue; }
      for (const x of pieces(V, mark, subs)) (x.course ? surveyed : approx).push(x.line);
    }
    const out = [], line = (c, p) => ({ type: 'Feature', geometry: { type: 'MultiLineString', coordinates: c }, properties: p });
    if (exact.length) out.push(line(exact, Object.assign({}, props)));
    if (surveyed.length) { const pr = Object.assign({}, props); delete pr.BORDERPRECISION; delete pr.borderprecision; out.push(line(surveyed, pr)); }
    if (approx.length) out.push(line(approx, Object.assign({}, props, { BORDERPRECISION: 1 })));
    return out;
  }
  return { at, of, epoch, splice, runs, pieces, features, course };
}
