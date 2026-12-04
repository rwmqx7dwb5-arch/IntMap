/* ============================================================================
 *  IntMap · THE OPS — window.IntMapGisOps   (#R729)
 * ----------------------------------------------------------------------------
 *  js/gis-datasets.js made 「データセット」 one thing whatever produced it. This file is the reason
 *  that mattered: AN OP'S OUTPUT IS REGISTERED THE SAME WAY AN IMPORT IS, so it is the input of the
 *  next op with no special case. 「5km バッファ」→「その中の地震だけ」→「県ごとに数える」 is three
 *  registrations, not one hard-coded pipeline, and the chain is re-runnable because every step
 *  writes {kind:'op', op, inputs, params} as its provenance — the recipe, not a label.
 *
 *  ══ WHAT THIS FILE DECLARES, AND WHAT IT REFUSES ══════════════════════════════════════════════
 *  The ops are the keys of DECL (docs/GIS-CORE.md §2.1 tables them; a check keeps the two equal). Each
 *  DECLARES its inputs, the geometry each input must be, and its parameters; ops() is the only thing
 *  a panel reads. A UI that carried its own list of 「buffer は半径を聞く」 would be the hand-written
 *  list .agents/rules/no-ad-hoc-hardcoding.md forbids — it decides for the ops that exist today and
 *  silently omits the tenth one. (#R725 is the round that made the work list read the capability's
 *  own declared arguments for the same reason.)
 *
 *  ⚠ AND THERE IS NO SECOND LIST BESIDE DECL (#R732). ops() used to map over
 *  `ORDER = ['filter','buffer','clip','aggregate']`, one line under the comment above — so an op
 *  added to DECL and forgotten there would answer run() and never appear in the panel. ORDER is
 *  Object.keys(DECL) now, and the dispatch in run() is a table keyed the same way, because the
 *  if-chain it replaced ended in an unconditional `else` that would have run aggregate for it.
 *
 *  ⚠ REFUSALS ARE CODES, NOT SENTENCES. { ok:false, why, detail } — the nine languages live at the
 *  call site, exactly as js/geo-import.js does it. This module has no business knowing what UI it
 *  is in, and a sentence baked in here would be an English-only sentence.
 *
 *  ══ WHAT #R732 STOPPED REFUSING, AND WHY THAT IS NOT A RELAXATION ═════════════════════════════
 *  #R729 refused two things by name, honestly, because it had no engine:
 *    · `buffer-needs-points` — a buffer of a line or a polygon was not implemented, and a bead of
 *      per-vertex disks called 「5km 圏」 would have been the ハリボテ CONSTITUTION.md forbids.
 *    · `clip-window-not-convex` — Sutherland–Hodgman is only correct for a convex window, so the
 *      convexity of every clipper ring was MEASURED and a ward with a hole was turned away.
 *  js/gis-geometry.js is that engine. Neither code is raised by anything now: the buffer is the
 *  Minkowski sum of any geometry with a geodesic disk, and the clip is a Martinez–Rueda sweep-line
 *  that keeps holes, returns disjoint pieces as disjoint pieces, and does not care about concavity.
 *  ⚠ WHAT REPLACED THEM IS NOT SILENCE. An op that needs the kernel declares `needsGeometry`, run()
 *  awaits its lazy load, and a kernel that did not arrive is `geometry-unavailable` — because
 *  「訊けなかった」 and 「0 件だった」 must not reach the reader as the same answer.
 *
 *  ⚠ THE ARITHMETIC THAT IS STILL HERE IS THE ARITHMETIC ABOUT VALUES, NOT SHAPES: which rows pass
 *  a condition, which column is summed, what is written into the output and what is refused because
 *  it would overwrite something. The shapes are the kernel's. areaKm2 stays here because it is the
 *  number this file writes onto its own rows.
 *
 *  AREA IS NOT PLANAR. `areaKm2` is the spherical excess (Chamberlain–Duquette), outer rings added
 *  and holes subtracted, on IntMapGeodesy._R_EARTH_KM — the one radius the rest of the app uses. A
 *  planar degree area would be wrong by cos φ, i.e. by half at 60°, which is most of Europe. See the
 *  note on ringAreaKm2 for the measurement that forced the window it reads a ring in (a polar buffer
 *  whose area came back as the rest of the planet).
 *
 *  ⚠ EVERYTHING IS INSIDE THE FACTORY (tests/layer-boot-graph-checks.test.mjs #R175 ③): an unexported top-level declaration in js/
 *  would have been a global before the bundle, and this file may not reintroduce one.
 *
 *  ⚠ window.IntMapData AND window.IntMapGeodesy ARE READ AT CALL TIME, NOT IMPORTED. This module is
 *  loadable in Node with no DOM: makeGisOps() simply does not publish when there is no `window`,
 *  and run() answers `registry-missing` / `geodesy-missing` instead of throwing.
 *
 *  Returns, always:
 *      { ok:true,  dataset }            — already registered in IntMapData, with its provenance
 *      { ok:false, why, detail? }
 * ==========================================================================*/

import { read, temporalMismatch } from './data-governance.js';

export function makeGisOps() {
  return (function () {

    /* ── the two things this module borrows from the app, resolved per call ────────────────────
       Held as functions rather than captured at construction time: js/gis-ops.js may be built
       before js/gis-datasets.js publishes, and a captured `undefined` would be permanent. */
    function registry() { try { return (typeof window !== 'undefined' && window.IntMapData) || null; } catch (_) { return null; } }
    function geodesy() { try { return (typeof window !== 'undefined' && window.IntMapGeodesy) || null; } catch (_) { return null; } }
    /* js/gis-geometry.js — the boolean engine, the Minkowski buffer, the predicates and the
       distance. Read at CALL time for the same reason the two above are: this module may be built
       before it publishes, and a captured `undefined` would be permanent. */
    function geometry() { try { return (typeof window !== 'undefined' && window.IntMapGisGeometry) || null; } catch (_) { return null; } }
    /* (#R774) 「この 2 つは同じ量か」 — js/gis-units.js, read at call time like every other kernel. */
    function unitKernel() { try { return (typeof window !== 'undefined' && window.IntMapGisUnits) || null; } catch (_) { return null; } }
    /* (#R735) The grid arithmetic and the spatial index, asked the same way and for the same reason. */
    function rasterKernel() { try { return (typeof window !== 'undefined' && window.IntMapGisRaster) || null; } catch (_) { return null; } }
    function indexKernel() { try { return (typeof window !== 'undefined' && window.IntMapGisIndex) || null; } catch (_) { return null; } }
    /* (#R738) The expression kernel, read at call time like every other one — a module that imported
       it privately would be a second copy of a parser, and js/gis-core.js is the only mounting point. */
    function exprKernel() { try { return (typeof window !== 'undefined' && window.IntMapGisExpr) || null; } catch (_) { return null; } }
    /* (#R752) The warp — coordinate system, resolution, extent, resampling and NoData in one layer.
       ⚠ IT IS HERE BECAUSE `grid-mismatch` NEEDED SOMEWHERE TO GO. js/gis-raster.js refuses two grids
       that are not the same grid, correctly (a resample inside a difference would make every pixel a
       composite of an interpolation nobody named) — but until this round the op layer had no way to
       say 「ではまず合わせる」, so a reader who hit that refusal had to leave the chain, find a button
       in the import panel, and come back. The kernel existed; the door did not. Read at call time for
       the same reason as every kernel above. */
    function warpKernel() { try { return (typeof window !== 'undefined' && window.IntMapGisWarp) || null; } catch (_) { return null; } }
    /* (#R752) The projections. Only `measure` reaches for this, and only when the reader NAMED a
       plane — the geodesic answer needs no projection at all. */
    function crsKernel() { try { return (typeof window !== 'undefined' && window.IntMapGisCrs) || null; } catch (_) { return null; } }
    /* ⚠⚠⚠ (#R759) 「Worker が在る」 と 「普段の分析が Worker で走る」 は別である。js/gis-worker.js has
       been mounted since #R756 and NOTHING CALLED IT: `run`/`register`/`probe` had zero callers in
       js/ and in tests/, one job was registered, and that one was never asked for either. So every
       pixel loop in the app ran on the thread that draws the map, and the module that existed to
       stop that was a module that existed. ⚠ Read at call time like every other kernel, and its
       ABSENCE IS NOT AN ERROR — js/gis-raster.js finishes the same arithmetic here and records why
       it had to (`result.worker.reason`), which is the diagnosis a reader can act on rather than a
       silence they have to guess at ([[intmap-atlas-failed-because-intmap-said-so]]). */
    function workerKernel() { try { return (typeof window !== 'undefined' && window.IntMapGisWorker) || null; } catch (_) { return null; } }
    /* (voronoi) The spherical nearest-site diagram, read at call time like every kernel above —
       js/gis-core.js mounts it, so its version reaches provenance.engine with the others. */
    function voronoiKernel() { try { return (typeof window !== 'undefined' && window.IntMapGisVoronoi) || null; } catch (_) { return null; } }
    /* (gis-network) The graph kernel behind `network` / `networkDisrupt`, read at call time like every kernel above. */
    function networkKernel() { try { return (typeof window !== 'undefined' && window.IntMapGisNetwork) || null; } catch (_) { return null; } }
    function earthKm() { const g = geodesy(); const R = g && g._R_EARTH_KM; return (typeof R === 'number' && isFinite(R) && R > 0) ? R : null; }

    const D2R = Math.PI / 180;

    /* Two vertices are the same vertex below this. 1e-12° ≈ 0.1 µm at the equator — far below any
       coordinate the importers can produce (a float64 degree resolves ~1e-13° near ±180) and far
       below the 2 km tolerance of the coarsest geometry the app ships. Expires if coordinates ever
       stop being float64 degrees. */
    const SAME_EPS = 1e-12;
    /* Parallel-edge guard for the line/ring crossing test: |cross| in deg² per unit parameter.
       1e-15 deg² is below any turn a float64 coordinate can express at this scale, so two edges
       under it are parallel rather than nearly so. */
    const PARALLEL_EPS = 1e-15;

    /* Below 8 steps the inscribed polygon discards 10.0% of the disk's area ((n/2π)·sin(2π/n) at
       n=8 is 0.900; at n=4 it is 0.637), which is no longer a 5 km buffer. The ceiling bounds the
       size of the output: 4096 vertices per point. */
    const STEPS_MIN = 8, STEPS_MAX = 4096;

    /* ── small geometry utilities ─────────────────────────────────────────────────────────────── */
    /* ⚠ (gis-foundation-refine) WHY THESE ARE NOT THE KERNEL'S. js/gis-geometry.js has the same isPos /
       same / ringPositions, but publishes none of them, and areaKm2 below — which the panel calls — has
       to answer with no geometry kernel mounted at all. The kernel's own note on SAME_EPS says the two
       are shared 「by measurement, not by import」. */

    function isPos(p) { return Array.isArray(p) && typeof p[0] === 'number' && typeof p[1] === 'number' && isFinite(p[0]) && isFinite(p[1]); }
    function same(a, b) { return Math.abs(a[0] - b[0]) <= SAME_EPS && Math.abs(a[1] - b[1]) <= SAME_EPS; }

    /* A ring as an OPEN list of finite positions: GeoJSON repeats the first vertex at the end and
       every algorithm below closes the ring itself with (i+1)%n. Keeping the duplicate would add a
       zero-length edge, which is exactly the edge whose cross product is 0 and whose intersection
       parameter is 0/0. */
    function ringPositions(ring) {
      if (!Array.isArray(ring)) return [];
      const out = [];
      for (const p of ring) { if (!isPos(p)) continue; if (out.length && same(out[out.length - 1], p)) continue; out.push([p[0], p[1]]); }
      while (out.length > 1 && same(out[0], out[out.length - 1])) out.pop();
      return out;
    }

    /* ── area: spherical excess, not planar degrees ───────────────────────────────────────────── */

    /* Chamberlain & Duquette: A = R²/2 · |Σ Δλ·(2 + sin φ₁ + sin φ₂)|.
       ⚠ Δλ IS THE EDGE AS WRITTEN, NOT THE SHORT WAY ROUND, and that is the whole correctness of
       this function for the geometry this file produces. IntMapGeodesy.diskFillPolys returns a polar
       disk as a ring that runs the full width of the window and closes along the 89.9999° line —
       read edge by edge that ring is closed and Σ Δλ is exactly 0, which is the plate-carrée region
       the renderer draws. Normalising each edge to the short way deletes the −360° closing edge, the
       ring then reads as winding once around the pole, and the formula answers with the COMPLEMENT:
       measured, a 500 km buffer at 89°N came out as 509,280,824 km² instead of 785,200.

       ⚠⚠⚠ (#R774) AND THAT SENTENCE WAS TRUE ABOUT ONE READING AND SILENT ABOUT THE OTHER. The
       block above went on to say 「a ring that states a seam crossing by jumping 170 → −170 is not
       in this window at all … its area is not defined here」 — but nothing REFUSED such a ring, so
       an undivided seam-crossing polygon was measured with Δλ = −358 and answered with a number.
       MEASURED: 179°E→179°W × 0°–1° came back as 4,426,211 km², 179 times the 24,727 km² of the
       same band ten degrees away, while js/gis-geometry.js pointInGeometry — which aligns the ring
       to the query point first — called 180°,0.5° INSIDE and 0°,0.5° OUTSIDE, i.e. read it as the
       two-degree band it is. Two readings of one polygon, and the reader could meet either.
       ⚠ js/gis-crs.js areaOn (the planar road, when `measure` names a CRS) already refuses these
       with `plane-seam-crossed`. It was only the geodesic road that answered anyway.

       ⇒ THE TWO CASES ARE TOLD APART BY THE EDGE, AND THE RULE IS ABOUT THE REPRESENTATION, NOT
       ABOUT THE DATA: in plate carrée, no EDGE of a shape this app reads is more than half a world
       long (js/gis-geometry.js SEAM_STEP states the same thing for the same reason), and the one
       edge that is a full 360° is the closing edge a full-width band writes deliberately — that is
       what diskFillPolys emits and what the paragraph above protects. So an edge with
       180° < |Δλ| < 360° is a SEAM CROSSING written undivided, and such a ring is measured on
       js/gis-geometry.js unwrapRing's output — the app's one unwrapping, not a second copy of it
       (.agents/rules/no-ad-hoc-hardcoding.md §2-3), which is also the one pointInGeometry reaches
       through alignTo. Every other ring is measured exactly as before.
       ⚠ Observed 2026-09-17 on this tree: polar disk 500 km @89°N 785,022.8 km² and seam disk
       500 km @179.8°E 784,434.8 km² are BYTE-IDENTICAL before and after; the seam band goes
       4,426,211 → 24,727 km² and a seam band with a seam hole 13,167,667 → 172,949 km².
       ⚠ Expires if this app ever reads a producer that writes a real edge longer than 180° that is
       not a closing 360°: then the edge stops being able to say which case it is, and the answer
       moves to the producer declaring it. Canonical source for the seam convention:
       docs/GIS-CORE.md §2.4.
       ⚠ THE KERNEL IS ASKED, NOT COPIED: with no js/gis-geometry.js published, a seam-crossing ring
       is null — 「measured on an unwrapping this build does not have」 — the same honest null this
       function already answers when js/geodesy.js has not published its radius. */
    const SEAM_EDGE_EPS = 1e-9;
    function crossesSeamUndivided(pts) {
      for (let i = 0; i < pts.length; i++) {
        const d = Math.abs(pts[(i + 1) % pts.length][0] - pts[i][0]);
        if (d > 180 + SEAM_EDGE_EPS && d < 360 - SEAM_EDGE_EPS) return true;
      }
      return false;
    }
    function ringAreaKm2(ring) {
      const R = earthKm();
      if (R == null) return null;
      let pts = ringPositions(ring);
      if (pts.length < 3) return 0;
      if (crossesSeamUndivided(pts)) {
        const G = geometry();
        if (!G || typeof G.unwrapRing !== 'function') return null;
        pts = G.unwrapRing(pts);
        if (pts.length < 3) return 0;
      }
      let total = 0;
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        const dl = (b[0] - a[0]) * D2R;
        total += dl * (2 + Math.sin(a[1] * D2R) + Math.sin(b[1] * D2R));
      }
      return Math.abs(total * R * R / 2);
    }

    /* Rings of one polygon: [0] is the outer, the rest are holes — GeoJSON's own rule, and the one
       every producer in this app follows. Holes are SUBTRACTED, so a doughnut reports the doughnut. */
    function polygonAreaKm2(rings) {
      if (!Array.isArray(rings) || !rings.length) return 0;
      const outer = ringAreaKm2(rings[0]);
      if (outer == null) return null;
      let a = outer;
      for (let i = 1; i < rings.length; i++) { const h = ringAreaKm2(rings[i]); if (h == null) return null; a -= h; }
      return a > 0 ? a : 0;
    }

    /* Public. null when IntMapGeodesy has not published — the radius is ITS value, and inventing
       6371 here would be a second copy of a number the app already decides in one place. */
    function areaKm2(geometry) {
      if (!geometry || typeof geometry !== 'object') return 0;
      if (geometry.type === 'Polygon') return polygonAreaKm2(geometry.coordinates);
      if (geometry.type === 'MultiPolygon') {
        let a = 0;
        for (const poly of (geometry.coordinates || [])) { const x = polygonAreaKm2(poly); if (x == null) return null; a += x; }
        return a;
      }
      return 0;
    }

    /* (#R752) 長さ。⚠ THE RADIUS IS IntMapGeodesy'S, exactly as areaKm2's is — 6371 written here
       would be a second copy of a number the app decides in one place, and null is the honest answer
       when that module has not published. Great-circle between consecutive positions: this layer
       measures on the sphere (docs/GIS-CORE.md §2.4), and `measure` is where a reader who wants a
       plane instead names one. Areas contribute their PERIMETER — the outer ring plus every hole,
       because a hole has an edge and a reader asking for 「長さ」 of a polygon is asking for the line
       they can see. */
    function lengthKm(geometry) {
      const Rk = earthKm();
      if (Rk == null) return null;
      /* ⚠ NOT IntMapGeodesy._distKm, although it is the same haversine: that one subtracts the two
         latitudes AFTER converting each to radians, and over sub-millimetre segments (1e-6°) it differs
         from this by up to 8.2e-6 relative — measured over 10⁶ random segments, 2026-11-17. This form
         subtracts the degrees first, which is the one that keeps those digits. */
      const seg = (a, b) => {
        const dLat = (b[1] - a[1]) * D2R, dLon = (b[0] - a[0]) * D2R;
        const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * D2R) * Math.cos(b[1] * D2R) * Math.sin(dLon / 2) ** 2;
        return 2 * Rk * Math.asin(Math.min(1, Math.sqrt(s)));
      };
      const line = (ps) => {
        if (!Array.isArray(ps) || ps.length < 2) return 0;
        let t = 0;
        for (let i = 1; i < ps.length; i++) { if (!isPos(ps[i - 1]) || !isPos(ps[i])) return null; t += seg(ps[i - 1], ps[i]); }
        return t;
      };
      const walk = (g) => {
        if (!g || typeof g !== 'object') return 0;
        const c = g.coordinates;
        if (g.type === 'LineString') return line(c);
        if (g.type === 'MultiLineString' || g.type === 'Polygon') {
          let t = 0;
          for (const part of (c || [])) { const x = line(part); if (x == null) return null; t += x; }
          return t;
        }
        if (g.type === 'MultiPolygon') {
          let t = 0;
          for (const poly of (c || [])) for (const ring of (poly || [])) { const x = line(ring); if (x == null) return null; t += x; }
          return t;
        }
        if (g.type === 'GeometryCollection') {
          let t = 0;
          for (const sub of (g.geometries || [])) { const x = walk(sub); if (x == null) return null; t += x; }
          return t;
        }
        /* A point has no length. 0 is the measurement, not an absence. */
        return 0;
      };
      return walk(geometry);
    }

    /* ── point in polygon ──────────────────────────────────────────────────────────────────────
       ⚠ THE RAY CAST USED TO LIVE HERE TOO (#R729), and js/gis-geometry.js now needs the same
       verdict for its own predicates. Two copies of one rule is the drift this project keeps
       paying for, so there is one: the kernel owns it and this file asks. The export below stays,
       because the panel and the checks reach for it by this name.
       ⚠ It answers FALSE when the kernel is not loaded, and every op that needs it declares
       `needsGeometry`, so run() has already refused with `geometry-unavailable` by then. */
    function pointInPolygon(lngLat, geom) {
      const GG = geometry();
      if (!GG || typeof GG.pointInGeometry !== 'function') return false;
      return GG.pointInGeometry(lngLat, geom);
    }
    /* ── convexity, measured ──────────────────────────────────────────────────────────────────── */

    /* ── geometry decomposition ───────────────────────────────────────────────────────────────── */
    /* ⚠ (gis-foundation-refine) linesOf / pointsOf ARE NOT THE KERNEL'S EITHER, and the difference is
       an answer: the kernel's descend into a GeometryCollection and these do not, so runClip — their
       one reader — would start clipping the line or point parts of a collection it now passes over.
       Swapping them is a change of what clip returns, not a removal of a copy. */

    function polygonsOf(g) {
      if (!g) return [];
      if (g.type === 'Polygon') return Array.isArray(g.coordinates) ? [g.coordinates] : [];
      if (g.type === 'MultiPolygon') return Array.isArray(g.coordinates) ? g.coordinates : [];
      return [];
    }
    function linesOf(g) {
      if (!g) return [];
      if (g.type === 'LineString') return Array.isArray(g.coordinates) ? [g.coordinates] : [];
      if (g.type === 'MultiLineString') return Array.isArray(g.coordinates) ? g.coordinates : [];
      return [];
    }
    function pointsOf(g) {
      if (!g) return [];
      if (g.type === 'Point') return isPos(g.coordinates) ? [g.coordinates] : [];
      if (g.type === 'MultiPoint') return (Array.isArray(g.coordinates) ? g.coordinates : []).filter(isPos);
      return [];
    }

    /* ── bounding boxes: the cheap question asked before the expensive one ─────────────────────
       Every pairwise op below is a loop over A × B, and a sweep-line or a distance over two shapes
       that cannot possibly meet costs the same as one over two that do. A box is one walk of the
       coordinates and the rejection is four comparisons. ⚠ IT IS A FILTER, NOT AN ANSWER: boxes
       overlapping proves nothing, so a pair that passes still goes to the real predicate. What it
       removes is only pairs where a box says «no», and a box saying no is exact.
       ⚠ This is not a spatial index. It turns the constant down, not the O(n·m).
       ⚠ (gis-foundation-refine) AND IT IS NOT THE KERNEL'S bbox ON PURPOSE. That one answers RFC 7946's
       box — west > east across the antimeridian — and every reader of this one (boxesMeet, padBoxKm,
       js/gis-index.js) compares plain min/max. `grid`, which needs the short way round, asks the
       kernel's. */
    function bboxOf(g) {
      let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
      (function walk(c) {
        if (!Array.isArray(c)) return;
        if (typeof c[0] === 'number' && typeof c[1] === 'number') {
          if (!isFinite(c[0]) || !isFinite(c[1])) return;
          if (c[0] < w) w = c[0]; if (c[0] > e) e = c[0];
          if (c[1] < s) s = c[1]; if (c[1] > n) n = c[1];
          return;
        }
        for (const x of c) walk(x);
      })(g && g.coordinates);
      if (g && g.type === 'GeometryCollection') {
        for (const sub of (g.geometries || [])) {
          const b = bboxOf(sub);
          if (!b) continue;
          if (b[0] < w) w = b[0]; if (b[2] > e) e = b[2];
          if (b[1] < s) s = b[1]; if (b[3] > n) n = b[3];
        }
      }
      return isFinite(w) && isFinite(s) ? [w, s, e, n] : null;
    }

    /* ⚠ THE PAD IS ASKED FOR IN KILOMETRES, AND THAT IS THE WHOLE OF THE FIX (#R743). Until this
       round the callers turned the distance into DEGREES themselves and this function applied the
       one number to both axes, defended by a comment that argued the direction of its own error:
       「a degree of longitude is shorter than a degree of latitude away from the equator, so the pad
       uses the LATITUDE degree for both — which over-estimates the longitude reach」.

       ⚠ THAT SENTENCE IS BACKWARDS, AND THE PREFILTER ERRED INWARD BECAUSE OF IT. A degree of
       longitude being shorter in km is exactly why covering d km takes MORE of them, not fewer: at
       60°N a degree of longitude is 55.66 km, so 80 km is 1.437° of longitude and only 0.719° of
       latitude. The pad handed to both axes was the latitude one — so two shapes 1° of longitude
       apart at 60°N (55.66 km, well inside a 80 km query) had their boxes declared too far apart
       and never reached GG.distanceKm at all. 「Erring outward is the only direction a prefilter may
       err」 was the right rule, written by the code that broke it.

       ⚠ AND NEITHER PATH COULD SEE IT. tests/geo-gis-datasets-checks.test.mjs (#R735) measures the indexed
       source against the unindexed walk — and both of them called this one function with the same
       number. An agreement between two readers of one wrong rule is not a measurement of the rule.

       So the km never becomes a degree outside this file's own box arithmetic. padBoxKm grows the
       QUERY box: latitude first, then longitude by the latitude the padded box actually reaches,
       because cos is smallest there and the widest longitude degree is the conservative one. */
    function padBoxKm(b, km) {
      if (!b) return b;
      if (!(km > 0)) return b;
      const R = earthKm();
      /* No geodesy kernel, no conversion — so every box is a candidate. The ops that pad are all
         declared needsGeodesy, which means a missing kernel is refused upstream by name; erring
         outward here keeps this function from being the place that invents a quiet miss. */
      if (!R) return [-180, -90, 180, 90];
      const dLat = km / (Math.PI * R / 180);
      const s = Math.max(-90, b[1] - dLat), n = Math.min(90, b[3] + dLat);
      const latMax = Math.max(Math.abs(s), Math.abs(n));
      const cos = Math.cos(latMax * D2R);
      /* At the pole a degree of longitude is 0 km wide, so no finite number of them covers d km:
         the answer is every longitude. That is the geometry, not a guard against it. */
      const dLon = (cos > 1e-9) ? (dLat / cos) : 181;
      /* ⚠ A PAD THAT REACHES PAST ±180 BECOMES EVERY LONGITUDE rather than a box that stops at the
         seam. boxesMeet compares plain min/max, so a padded box running from 179.5 to 180.6 would
         miss a candidate at -179.8 — which is 30 km away, not 360° away. Widening is the outward
         error; stopping at the seam is an inward one. */
      if (!(dLon < 180) || b[0] - dLon < -180 || b[2] + dLon > 180) return [-180, s, 180, n];
      return [b[0] - dLon, s, b[2] + dLon, n];
    }

    /* Do two boxes meet? The pad is already IN the box by the time this is asked (padBoxKm), so
       there is one rule, and both readers — this walk and js/gis-index.js — are handed the same
       padded box rather than the same number to convert twice. */
    function boxesMeet(a, b) {
      if (!a || !b) return true;
      return !(a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1]);
    }

    function polyGeometry(polys) {
      if (!polys.length) return null;
      return polys.length === 1 ? { type: 'Polygon', coordinates: polys[0] } : { type: 'MultiPolygon', coordinates: polys };
    }
    function lineGeometry(lines) {
      if (!lines.length) return null;
      return lines.length === 1 ? { type: 'LineString', coordinates: lines[0] } : { type: 'MultiLineString', coordinates: lines };
    }

    function props(f) { return (f && f.properties && typeof f.properties === 'object') ? f.properties : {}; }
    function withProps(base, extra) { return Object.assign({}, base, extra || {}); }

    /* ── filter: the comparisons ──────────────────────────────────────────────────────────────── */

    const CONDITION_OPS = ['>=', '>', '<=', '<', '==', '!=', 'contains', 'in', 'between'];

    /* Numbers when BOTH sides are numbers, text otherwise — measured per cell, by the registry's own
       asNumber, so 「12 km」 stays text here exactly as it stays text in the column typing. Two
       parsers would drift and the drift would show up as a row the panel says matches and the filter
       drops. */
    function cmpPair(R, raw, want) {
      const a = R.asNumber(raw), b = R.asNumber(want);
      if (a != null && b != null) return { num: true, a: a, b: b };
      return { num: false, a: String(raw), b: String(want) };
    }

    /* An empty cell (null / undefined / all spaces) satisfies NOTHING except `!=`: it is not that
       value, but it is not greater than it either, and treating '' as 0 or as '' < 'x' would quietly
       pull every blank row into 「500未満」. */
    function evalCondition(R, value, op, want) {
      const empty = R.isEmpty(value);
      switch (op) {
        case '>=': case '>': case '<=': case '<': {
          if (empty) return false;
          const c = cmpPair(R, value, want);
          if (op === '>=') return c.a >= c.b;
          if (op === '>') return c.a > c.b;
          if (op === '<=') return c.a <= c.b;
          return c.a < c.b;
        }
        case '==': { if (empty) return R.isEmpty(want); const c = cmpPair(R, value, want); return c.a === c.b; }
        case '!=': { if (empty) return !R.isEmpty(want); const c = cmpPair(R, value, want); return c.a !== c.b; }
        /* text containment, case-insensitive: a reader typing a filter is choosing a word, not a
           capitalisation, and 「Tokyo」 must find 「tokyo」. */
        case 'contains': { if (empty) return false; return String(value).toLowerCase().indexOf(String(want == null ? '' : want).toLowerCase()) >= 0; }
        case 'in': {
          if (empty) return false;
          const list = Array.isArray(want) ? want : [want];
          for (const w of list) { const c = cmpPair(R, value, w); if (c.a === c.b) return true; }
          return false;
        }
        case 'between': {
          if (empty) return false;
          const pair = Array.isArray(want) ? want : [];
          if (pair.length !== 2) return false;
          const lo = cmpPair(R, value, pair[0]), hi = cmpPair(R, value, pair[1]);
          return lo.a >= lo.b && hi.a <= hi.b;                   /* both ends included */
        }
        default: return false;
      }
    }

    /* The spatial relations `relate` offers. Declared next to the op that uses them so ops() hands
       the panel the list rather than the panel carrying one. */
    const RELATE_PREDICATES = ['intersects', 'within', 'contains', 'disjoint', 'nearer-than'];

    /* (#R783) The relations a JOIN may stand on — DERIVED from the list above rather than retyped,
       so a tenth predicate added there is offered here the day it lands. ⚠ `disjoint` is the one
       that cannot carry attributes: it is true of a feature and EVERY other feature it does not
       touch, so 「相手の属性を持ってくる」 has no partner to bring them from. That is a property of
       the relation, not an exception written for a case somebody met. */
    const JOIN_PREDICATES = RELATE_PREDICATES.filter((p) => p !== 'disjoint');

    /* (#R783) 1 対多のとき何が起きるか。⚠ THERE IS NO DEFAULT, AND THAT IS THE POINT. A ward with
       forty facilities in it is the ORDINARY case of a spatial join, and both honest answers — one
       output row per matching pair, or one per left feature — change the row count on the strength
       of data the reader has not looked at. `join`'s `duplicates` can default to `refuse` because a
       lookup table that repeats itself is a defect IN THE TABLE; here the multiplicity is the
       subject. So the parameter is `required` in DECL: the caller states it once and the run never
       has to be repeated to discover which it wanted (.agents/rules/one-pass-or-a-reason.md).
         'all'     one row per matching pair — the left geometry travels with each partner
         'first'   one row per left feature, the partner being the FIRST ROW OF INPUT 1 that matched
                   (input 1's own order, never the order a spatial index happened to visit in)
         'refuse'  a left feature with more than one partner is refused by name, with the count */
    const JOIN_CARDINALITY = ['all', 'first', 'refuse'];

    /* (#R783) How a row's STATED END is read when the two sides of a temporal join meet at it.
       See the note above spanReader for the measurement that makes this a question and not a
       detail: 廃藩置県 is stated as 1871-08-29 by the unit that ended and by the unit that began. */
    const TIME_ENDS = ['exclusive', 'inclusive'];
    const TIME_RELATIONS = ['overlaps', 'within', 'contains'];
    /* (spatiotemporal-join) the one time condition every pairing op can carry, and the two columns a
       row-wise result's period is written to. The rule that reads them is makeTimeKit. */
    const PERIOD_COLS = { from: '_validFrom', to: '_validTo' };
    const TIME_CONDITION_PARAMS = [
      /* The relation between the two rows' periods. Omitted = no time condition. */
      { name: 'when', type: 'enum', required: false, values: TIME_RELATIONS },
      { name: 'at', type: 'text', required: false },
      { name: 'from', type: 'text', required: false },
      { name: 'to', type: 'text', required: false },
      { name: 'ends', type: 'enum', required: false, default: 'exclusive', values: TIME_ENDS },
    ];


    /* (#R783) The statistics `aggregate` offers. ⚠ ONE LIST: the `stat` enum and the answer to
       「どの stat が列を要るか」 are both derived from it, so a sixth statistic cannot be offered and
       left out of the requirement (it was two hand-written lists one line apart until this round).
       `areaWeightedMean` is the door for the remedy js/gis-units.js hands back — see the note there. */
    const AGG_STATS = ['count', 'sum', 'mean', 'min', 'max', 'areaWeightedMean', 'median', 'percentile', 'stdev', 'majority'];
    /* ══ (gis-foundation-refine) 分布を述べる 4 つの stat と、それぞれを裁く規則 ══════════════════
         median      中央値。percentile の p=50 と同じ算術（下）で、偶数個なら中央 2 つの平均。
         percentile  第 p 百分位（p は 0〜100、`p` で述べる）。⚠ 定義を述べる：Hyndman & Fan の
                     type 7——h = (n−1)·p/100、x[⌊h⌋] と x[⌊h⌋+1] の線形補間。R の既定・NumPy の
                     既定・Excel の PERCENTILE.INC と同じ数になる定義で、別の定義（最近順位など）で
                     出した数とは小さい n で一致しない。
         stdev       ⚠ 標本標準偏差（分母 n−1）。母標準偏差ではない。1 件の区域は分散が定義され
                     ないので null（0 ではない——0 は「ばらつきが無い」という主張になる）。
         majority    最頻値。⚠ 名前は js/gis-units.js の語と同じにした——その核は区分（category）を
                     平均・合計しようとした呼び出しに remedy 'majority' を返すので、扉の名前が remedy
                     の名前と違えば、拒否は読者が辿れない語を指すことになる（#R752 が grid-mismatch
                     で見つけた形）。値は列の値そのものを**同一性**で数える（`"01100"` と `"1100"` は
                     別の値。join の鍵と同じ理由）。同数のときは入力 1 の行順で最初に現れた値——
                     索引が訪れた順ではない（spatialJoin 'first' と同じ規則）。
       ⚠ 集計してよいかは、この層が決めない。stat はどれも js/gis-units.js の語そのもので訊く
       （percentile・stdev も核の語彙にある）。 */
    /* ══ ⚠⚠⚠ (#R819) 「面積で重み付ける」 には 2 つの面積があり、片方しか無かった ══════
       `areaWeightedMean` weighted every member by ITS OWN ground area, whole, however little of it
       lay in the zone — so what it computed was Σ v·A(P) / Σ A(P) over the members that TOUCH the
       zone, which is not 「この区域内の面積加重平均」 and is not the mean of anything a reader asked
       for. MEASURED on two members crossing one zone: value 10 over 100 km² of which 1 km² is inside,
       value 100 over 1 km² all of which is inside — the answer was 10.89, and the mean over the ground
       that is actually inside the zone is 55.
       ⚠ BOTH ARE REAL QUESTIONS, WHICH IS WHY THIS IS A BASIS AND NOT A CORRECTION. 「区域に
       かかった事業所を、その規模で重み付けて」 weights by the member's own extent on purpose; 「この
       区域の平均」 weights by what is inside. A silent switch would change a number under a name the
       reader chose — the argument the `mean` / `areaWeightedMean` refusal makes one screen down — so
       'memberArea' stays the default and every existing call answers bit for bit what it answered.
       ⚠ THE TWO QUESTIONS ARE ASKED SEPARATELY, AND THEY GIVE DIFFERENT ANSWERS. 「この面に
       重なるか」 is GG.attempt.intersects; 「どれだけ寄与するか」 is the area of the intersection.
       MEASURED: a line crossing the zone and a point inside it are MEMBERS (the predicate answers
       them through their own dimension) and neither has any ground, so each is counted and weighs
       nothing; a neighbouring polygon that shares only an edge is not a member at all, because the
       intersection of two areal shapes over a shared border is empty. Deriving membership FROM the
       intersection would silently drop the first pair, and weighting FROM the predicate would give
       a line the whole of the member's extent. */
    const AGG_WEIGHT_BASES = ['memberArea', 'intersectionArea'];

    /* ══ ⚠ (#R819) 読み方は 4 つ、算術は量が決める ═══════════════════════════════════════════════
       `profile` / `reach` が読者に出す問いは 「この区域について、その量の何が知りたいのか」 であって
       「どの関数を呼ぶか」 ではない。同じ 'total' が、画素の総量では Σ value、密度では Σ value·km²
       （js/gis-raster.js の total rule）、地物では Σ value になる——どれになるかは
       js/gis-units.js が量について下す判定であり、この表は主題ごとの分岐を 1 つも持たない。
       ⚠ 述べられなければ**量の measure から導く**（nominal → composition、extensive → total、
       intensive → typical）。既定を 1 つ書くと、分類の格子に平均を出すことになる。 */
    const PROFILE_READINGS = ['total', 'typical', 'composition', 'presence'];

    /* ══ (gis-foundation-refine) 格子を作る — `grid` ════════════════════════════════════════════════
       「区域ごとに数える」 needs zones, and the zones a reader most often wants are none of their own: a
       hexbin or a fishnet over the data. `grid` makes them as a dataset, and `aggregate` — unchanged —
       is the rest of the analysis. There is no second counting engine.
       ⚠ THE CELLS ARE THE SAME SIZE ON THE GROUND, NOT IN DEGREES. A 0.1° fishnet is 123 km² at the
       equator and 62 km² at 60°N, and a count per cell over it is a density map with the latitude
       baked in. So `cellKm` is a length on the ground and every cell's area is cellKm² by
       construction — the two constructions are stated, and each cell's measured area is written on its
       row (`_areaKm2`, by this file's areaKm2), so 「同じ大きさ」 is a column a reader can check:
         square   EQUAL-AREA ROWS. Bands of constant height cellKm along the meridian; in each band the
                  longitude step is chosen so the cell's spherical area is exactly cellKm²
                  (Δλ = cellKm² / (R²·(sin φ₂ − sin φ₁))), i.e. ≈ cellKm wide at the band's middle. Each
                  row is anchored at the extent's west edge, so columns do not line up between rows —
                  that is what keeps them square at every latitude rather than only at one.
         hexagon  REGULAR HEXAGONS ON THE LAMBERT CYLINDRICAL EQUAL-AREA PLANE whose standard parallel is
                  the extent's middle latitude (x = R·cos φ₀·λ, y = R·sin φ / cos φ₀). Hexagon rows
                  interlock, so they cannot change scale row by row the way squares can; an equal-area
                  plane keeps every cell's area exactly cellKm² instead, and the shape is true at φ₀
                  and stretched east–west away from it. Pointy-top, rows offset 'odd-r' (an odd row is
                  shifted east by half a cell).
       ⚠ The two are the same SIZE at one cellKm, not the same shape, so a square and a hexagon grid of
       one cellKm give counts on the same scale. Rows that reach a pole are cut by it and their cells
       are smaller — the area column says so, it is not hidden. */
    const GRID_SHAPES = ['square', 'hexagon'];
    /* ⚠ A REFUSAL BY SIZE, AND THE SIZE IS MEMORY (.agents/rules/no-ad-hoc-hardcoding.md §4).
       ① OBSERVATION: one cell as a registered feature — the Polygon, its ring, and the five columns
          this op writes — measured 2026-11-17 on node v24.18.0 (--expose-gc, heapUsed over 100,000
          cells added through js/gis-datasets.js add()): 762 B for a square (5 positions), 890 B for
          a hexagon (7 positions). The registry does not copy the features, so that is the residency.
       ② THE BUDGET IS NOT A NEW NUMBER. js/gis-worker.js states the largest single payload this app
          holds as one 4096 × 4096 float64 band, 128 MiB, and a grid of cells is one such payload: the
          answer is allowed the residency a grid band is already allowed (≈ 176,000 squares,
          ≈ 150,000 hexagons — 5 km hexagons over all of Japan's land is ≈ 15,000).
       ③ EXPIRES IF the feature representation changes (a typed-array geometry store would cut ① by
          an order of magnitude) or js/gis-worker.js re-measures the payload ceiling it states.
       ⚠ IT IS COUNTED BEFORE ANYTHING IS BUILT, over the cells that can meet the input — not the whole
       extent when the input is areal — so a sparse archipelago is not refused for its sea. */
    const GRID_BUDGET_BYTES = 4096 * 4096 * 8;
    const GRID_BYTES_PER_CELL = { square: 762, hexagon: 890 };

    /* ── どの面の上で計算したのか (#R756) ──────────────────────────────────────────────────────
       An outside review of R752 said the ops do not state, per op, which surface they compute on.
       They did not, and the answer was not derivable from anywhere: `measure` alone reported a
       plane, and every other op's surface lived only in the kernel it happened to call.
       ⚠ これは実装についての註ではなく、答えについての主張である。 A 「面積」 computed by the
       spherical excess and a 「面積」 computed on an unwrapped lng/lat plane are different numbers,
       and a reader combining two ops has no way to see that they disagree unless each says so.

       The four surfaces this layer actually computes on. ⚠ 語彙は閉じている——a typo would otherwise
       become a fifth surface nobody implements, and every op would still 「declare」 one.

         'sphere'        great-circle / spherical-excess arithmetic on the WGS84 mean radius
                         (js/gis-ops.js areaKm2 · lengthKm, js/gis-geometry.js haversineKm)
         'degree-plane'  lng/lat unwrapped across the seam and treated as a plane
                         (js/gis-geometry.js unwrapRing → the polygon clipper)
         'degree-grid'   a lattice whose cells are degrees (js/gis-raster.js; non-degree grids are
                         refused there as `grid-not-degrees`)
         'stated-plane'  a projection the CALLER named, never one this layer picked

       ⚠ (#R783) THIS PARAGRAPH SAID 「許容誤差はここでは宣言しない」 AND THAT SUCH A MEASUREMENT DID
       NOT EXIST. The first half still holds; the second stopped being true in the same round this
       sentence is being rewritten in, and a note that contradicts the code below it is #R764's
       defect. What exists now is js/gis-crs.js's `certify()`: the envelope of an area and of a
       length against WGS 84, measured over THE READER'S OWN DATA rather than written down per op —
       which is why .agents/rules/no-ad-hoc-hardcoding.md §4 refused a constant here and still does.
       So `measure` carries that certificate's `bound` / `checked` / `within` back in `stats.fit`
       beside the number, and a caller who states a `tolerance` is answered by the kernel that
       measured it: inside the envelope, the same number as always; outside it,
       `crs-accuracy-outside-tolerance` TOGETHER WITH the surfaces that can — a road and never a cap
       (CONSTITUTION.md §5). A caller who states nothing is refused nothing.
       ⚠ THE OTHER OPS STILL DECLARE NO ENVELOPE, for the original reason: nobody has measured them.
       What they state instead is where they refuse rather than approximate — a ring that spans a
       whole turn is `geometry-wraps-world`, and a measured plane crossed at its seam is
       `crs-plane-seam-crossed`. An invented tolerance would read as a measurement and be neither.
       ⚠ AND THE GROUND IS NOT NAMED IN THE LIST BELOW, because its name is not this file's to write.
       js/gis-crs.js publishes the surfaces it can measure on, the ellipsoid included; the vocabulary
       this layer hands out is the four names below UNION that declaration (surfaceVocab). A fifth
       name typed here would be the copy that falls behind the day the kernel adds one. */
    const SURFACES = ['sphere', 'degree-plane', 'degree-grid', 'stated-plane'];

    /* (#R783) この層が計算する四面 ∪ js/gis-crs.js が「測れる」と述べる面 — see the note above. Asked
       at call time for the reason VALUE_SOURCES is: the crs kernel may mount after this factory ran,
       and a vocabulary resolved at construction would be missing a surface for the whole session. */
    function surfaceVocab() {
      const out = SURFACES.slice();
      const src = VALUE_SOURCES['measure-surfaces'];
      let extra = null;
      try { extra = src ? src() : null; } catch (_) { extra = null; }
      for (const name of (extra || [])) if (out.indexOf(name) < 0) out.push(name);
      return out;
    }

    /* (#R783) 地面の名前も、その面を持っている module に訊く。null is 「訊けなかった」. */
    function groundSurfaceName() {
      const CK = crsKernel();
      let list = null;
      try { list = (CK && typeof CK.surfaces === 'function') ? CK.surfaces() : null; } catch (_) { list = null; }
      for (const s of (list || [])) if (s && s.isGround) return String(s.name);
      return null;
    }

    /* ── the declarations a panel reads ───────────────────────────────────────────────────────── */

    /* `accepts` is per input; `params[].input` says WHICH input a field name is chosen from, so the
       panel never has to know that aggregate's field belongs to the points and not to the polygons.
       `requiredWhen` states the one conditional requirement as data rather than as UI code.
       Two more keys are stated rather than hidden, because a caller has a use for both: `mismatchWhy`
       is the code a geometry mismatch on THIS op answers with (buffer says what it needs by name),
       and `needsGeodesy` says the op cannot run without window.IntMapGeodesy — which is how a panel
       can grey the op out before the reader fills a form that is going to be refused. */
    const DECL = {
      filter: {
        id: 'filter',
        surface: [], inputs: 1, accepts: ['any'], output: 'same-as-input',
        params: [{ name: 'where', type: 'conditions', required: true, input: 0, ops: CONDITION_OPS }],
      },
      buffer: {
        /* Any geometry: js/gis-geometry.js builds the Minkowski sum of it with a geodesic disk. */
        id: 'buffer',
        surface: ['sphere', 'degree-plane'], inputs: 1, accepts: ['any'], output: 'Polygon',
        needsGeodesy: true, needsGeometry: true,
        params: [
          /* Negative means INWARD, and only an areal shape has an inside to eat into; a negative
             radius on points or lines is refused by name rather than silently made positive. */
          { name: 'radiusKm', type: 'number', required: true, unit: 'km' },
          { name: 'steps', type: 'number', required: false, default: 64 },
        ],
      },
      clip: {
        /* The window may be concave, holed, or several disjoint pieces — the sweep-line takes them all. */
        id: 'clip',
        surface: ['degree-plane'], inputs: 2, accepts: ['any', 'Polygon'], output: 'same-as-input',
        needsGeodesy: true, needsGeometry: true, params: [],
      },
      intersect: {
        id: 'intersect',
        surface: ['degree-plane'], inputs: 2, accepts: ['Polygon', 'Polygon'], output: 'Polygon',
        needsGeodesy: true, needsGeometry: true, params: [],
      },
      difference: {
        id: 'difference',
        surface: ['degree-plane'], inputs: 2, accepts: ['Polygon', 'Polygon'], output: 'Polygon',
        needsGeodesy: true, needsGeometry: true, params: [],
      },
      union: {
        id: 'union',
        surface: ['degree-plane'], inputs: 2, accepts: ['Polygon', 'Polygon'], output: 'Polygon',
        needsGeodesy: true, needsGeometry: true, params: [],
      },
      dissolve: {
        /* One shape per group, boundaries between members removed. `by` absent means ONE group —
           the whole dataset — which is the 「全部まとめる」 a reader means by dissolve with no
           column named. */
        id: 'dissolve',
        surface: ['degree-plane'], inputs: 1, accepts: ['Polygon'], output: 'Polygon',
        needsGeodesy: true, needsGeometry: true,
        params: [{ name: 'by', type: 'field', required: false, input: 0 }],
      },
      /* ── (gis-foundation-refine) the measures a shape has of itself ─────────────────────────────
         js/gis-geometry.js computes all four (its block 「THE MEASURES A SHAPE HAS OF ITSELF」); these
         declarations are only the doors, and every refusal the kernel names reaches the reader under
         that name through the ledger. ⚠ NOTHING IS COMPUTED HERE — a centroid written in this file would
         be the seventh copy the kernel's note counted. */
      centroid: {
        /* One Point per row, the row's columns kept. ⚠ ON THE SPHERE, in the row's highest dimension
           (area-weighted, else length-weighted, else the mean of the points) — Fiji's centroid is in
           Fiji, not in the Atlantic. A shape whose vectors cancel (a band symmetric about the equator)
           has no centroid and is refused by name, not given one. ⚠ It may lie OUTSIDE its shape (a C,
           a ring with a hole): that is what a centroid is, and pointOnSurface is the door for a point
           that must be inside. */
        id: 'centroid',
        surface: ['sphere'], inputs: 1, accepts: ['any'], output: 'Point',
        needsGeometry: true, params: [],
      },
      pointOnSurface: {
        /* One Point per row GUARANTEED to be in or on its shape — the kernel checks every candidate
           against its own point-in-polygon before answering. The label point, the 「代表点」. */
        id: 'pointOnSurface',
        surface: ['degree-plane', 'sphere'], inputs: 1, accepts: ['any'], output: 'Point',
        needsGeometry: true, params: [],
      },
      convexHull: {
        /* The spherical convex hull of every position of a group — one per value of `by`, or ONE for
           the whole dataset when `by` is absent (the reading dissolve gives the same parameter).
           ⚠ A group whose positions do not fit in an open hemisphere has no convex hull on the sphere,
           and is refused by name rather than drawn as something smaller. A group of one position, or
           of positions on one great circle, answers in its own dimension (a Point, a LineString) —
           a polygon of zero area would be a shape nobody has. */
        id: 'convexHull',
        surface: ['sphere'], inputs: 1, accepts: ['any'], output: 'Polygon',
        needsGeodesy: true, needsGeometry: true,
        params: [{ name: 'by', type: 'field', required: false, input: 0 }],
      },
      simplify: {
        /* Douglas–Peucker with the tolerance in KILOMETRES on the ground, every answer passing the
           kernel's validity walk (a ring that would cross itself is simplified again at half the
           tolerance). Whole-coverage mode simplifies shared edges together. */
        id: 'simplify',
        surface: ['sphere', 'degree-plane'], inputs: 1, accepts: ['any'], output: 'same-as-input',
        needsGeodesy: true, needsGeometry: true,
        params: [
          { name: 'toleranceKm', type: 'number', required: true, unit: 'km' },
          { name: 'preserveCoverage', type: 'boolean', required: false, default: false },
          { name: 'cover', type: 'text', required: false },
        ],
      },
      relate: {
        /* The spatial WHERE: keep the features of input 0 that stand in `predicate` to ANY feature
           of input 1. ⚠ `nearer-than` measures from the SHAPES, not from their centres — which is
           the whole of 「道路そのものからの距離」 and the thing a bounding-box centre cannot answer. */
        id: 'relate',
        surface: ['sphere', 'degree-plane'], inputs: 2, accepts: ['any', 'any'], output: 'same-as-input',
        needsGeodesy: true, needsGeometry: true,
        params: [
          { name: 'predicate', type: 'enum', required: true, default: 'intersects', values: RELATE_PREDICATES },
          { name: 'maxKm', type: 'number', required: false, unit: 'km', requiredWhen: { predicate: ['nearer-than'] } },
        ],
      },
      /* ── the grid ops (#R735) ─────────────────────────────────────────────────────────────────
         ⚠ `kinds` IS WHY THESE CAN EXIST WITHOUT A SPECIAL CASE IN EVERY OTHER OP. `accepts` asks
         about geometry, and a grid has none — so before this key the nine ops above would have taken
         a raster as an input with `geometryType:null` and either refused it as 'Mixed' or, for the
         `any` slots, walked a features() that is not there. Declaring the PAYLOAD each slot needs, and
         defaulting it to 'vector', is what makes 「そのデータはこの処理の入力ではない」 a refusal by
         name (`input-kind`) for every op at once, the old ones included. */
      sample: {
        /* 地点値の取得: each point gets a column holding the grid's value under it. */
        id: 'sample',
        surface: ['degree-grid'], inputs: 2, accepts: ['Point', 'any'], kinds: ['vector', 'raster'], output: 'same-as-input',
        needsRaster: true,
        params: [
          { name: 'band', type: 'field', required: false, input: 1 },
          /* ⚠ (#R752) THIS READ `values: ['nearest','bilinear']` — a hand-written copy of a list the
             raster kernel owns, and the copy was silently wrong the moment that kernel grew cubic,
             average, mode and sum. `valuesOf` names WHERE THE SET LIVES instead of what is in it, so
             a method added to js/gis-raster.js is offered here the day it lands.
             ⚠ AND IT IS THE POINT METHODS, NOT ALL OF THEM. `sample` asks what the field is worth AT
             a position; the areal methods (average / sum / mode) summarise what an output pixel
             COVERS and need a footprint that a point does not have. That is a fact the kernel
             declares (`kind`), not a rule spelled out twice. */
          { name: 'method', type: 'enum', required: false, default: 'nearest', valuesOf: 'sample-methods-point' },
          { name: 'outName', type: 'text', required: false },
        ],
      },
      zonal: {
        /* 区域内集計 over a grid — 「この区域の人口」「区域内の標高分布」「土地被覆ごとの面積」 as one
           op rather than three features of the app. `classes` is the last of those: the area of each
           distinct value, which only means anything for a grid of codes, so it refuses a grid of
           measurements by name instead of rounding them into classes. */
        id: 'zonal',
        surface: ['degree-grid'], inputs: 2, accepts: ['Polygon', 'any'], kinds: ['vector', 'raster'], output: 'Polygon',
        needsGeodesy: true, needsGeometry: true, needsRaster: true,
        params: [
          { name: 'band', type: 'field', required: false, input: 1 },
          { name: 'stat', type: 'enum', required: true, default: 'mean', values: ['mean', 'sum', 'min', 'max', 'count', 'classes'] },
          { name: 'outName', type: 'text', required: false },
          /* ⚠ (#R764) 境界の画素をどう数えるか。既定は 'center' で、これまでの答えと 1 ビットも
             変わらない——選ばなかった読者の数が動くのは、この層がしてはならないことである。
             'fractional' は画素の面積のうち区域に入っている割合を重みにする（狭い流域・海岸線・
             小さい行政区では、これが答えそのものになる）。⚠ 重みが効くのは「地面」についての統計
             （面積・面積加重平均・積分）だけで、count と sum は画素を 1 つとして数える——
             「観測値の合計」において、読み取り値の 3 分の 2 は読み取り値ではない。
             ⚠ 使った規則は答えに載る（stats.boundary）。規則を述べない数は、別の規則で出した数と
             比べられない。 */
          { name: 'boundary', type: 'enum', required: false, default: 'center', values: ['center', 'allTouched', 'fractional'] },
          /* ⚠ (#R783) 「合計」は 3 つある — js/gis-raster.js's TOTAL_RULES: Σ value（観測値の合計）/
             Σ value·km²（密度の積分＝「人/km² の層から県の人口」）/ Σ value·cover（画素自身の総量を
             区域の取り分だけ）。どれを出したのかは量の意味が決めるので、**規則は呼び手が述べ、
             その規則がその量について意味を持つかは js/gis-units.js が判定する**。省略すれば
             `sum` は今までと 1 ビットも変わらない。 */
          { name: 'total', type: 'enum', required: false, valuesOf: 'total-rules' },
          /* (#R783) 帯が量を述べていなければ、呼び手が述べる。See the note on aggregate's. */
          { name: 'quantity', type: 'quantity', required: false, input: 1 },
        ],
      },
      rasterMask: {
        /* 条件による抽出: the same grid with everything that fails the test turned into a void.
           ⚠ The operator list is CONDITION_OPS minus the one that has no meaning for numbers, derived
           rather than retyped — a tenth comparison added to the filter arrives here too. */
        id: 'rasterMask',
        surface: ['degree-grid'], inputs: 1, accepts: ['any'], kinds: ['raster'], output: 'raster',
        needsRaster: true,
        params: [
          { name: 'band', type: 'field', required: false, input: 0 },
          { name: 'op', type: 'enum', required: true, default: '>=', values: CONDITION_OPS.filter((o) => o !== 'contains') },
          { name: 'value', type: 'text', required: true },
        ],
      },
      rasterDiff: {
        /* 時期同士の差分: a − b, on the grid they share. Two grids that are not the same grid are
           refused rather than resampled — see js/gis-raster.js diff(). */
        id: 'rasterDiff',
        surface: ['degree-grid'], inputs: 2, accepts: ['any', 'any'], kinds: ['raster', 'raster'], output: 'raster',
        needsRaster: true,
        params: [{ name: 'band', type: 'field', required: false, input: 0 }],
      },
      resample: {
        /* (#R752) 格子合わせ: put input 0 onto input 1's lattice. ⚠ THIS IS THE OP `grid-mismatch`
           HAS BEEN POINTING AT SINCE #R749 WITHOUT BEING ABLE TO NAME IT. js/gis-warp.js could do
           this the day it was written; it was reachable from an import-panel button and from nowhere
           a chain could go, so `rasterDiff` and `rasterCalc` were dead ends for anyone whose two
           grids came from different sources — which is most people with two grids.
           ⚠ `rule` IS OPTIONAL AND ITS ABSENCE IS NOT A DEFAULT INTERPOLATION. Omitted, the target
           is input 1's grid exactly — the plain reading of 「b の格子に合わせる」, and a statement the
           reader has already made by choosing b. Given, the target is the COMMON lattice align()
           computes, and the rule says whose resolution won. Either way the choice has an author. */
        id: 'resample',
        surface: ['degree-grid'], inputs: 2, accepts: ['any', 'any'], kinds: ['raster', 'raster'], output: 'raster',
        needsRaster: true, needsWarp: true,
        params: [
          { name: 'method', type: 'enum', required: true, valuesOf: 'sample-methods-all' },
          { name: 'rule', type: 'enum', required: false, valuesOf: 'align-rules' },
        ],
      },
      rasterCalc: {
        /* (#R752) 複数の格子を式で計算する: `(a - b) / b`, `a * 0.1`, `max(a, b)`. ⚠ THE PARSER IS
           NOT A NEW ONE. js/gis-expr.js already tokenises and evaluates an expression over a ROW,
           with rules this project argued out once — missing propagates rather than becoming 0, a
           division by zero is not a measurement, `'a' + 1` is a type error and not a concatenation.
           A pixel is a row whose columns are `a` and `b`, so the same kernel answers, and there is
           one place where 「式とは何か」 is decided rather than two.
           ⚠ BOTH INPUTS MUST BE THE SAME GRID, for the reason rasterDiff refuses otherwise — and
           now the refusal has `resample` to point at. Naming the same dataset twice is legal and is
           how single-grid arithmetic is written. */
        id: 'rasterCalc',
        surface: ['degree-grid'], inputs: 2, accepts: ['any', 'any'], kinds: ['raster', 'raster'], output: 'raster',
        needsRaster: true, needsExpr: true,
        params: [
          { name: 'expr', type: 'text', required: true },
          { name: 'bandA', type: 'field', required: false, input: 0 },
          { name: 'bandB', type: 'field', required: false, input: 1 },
          { name: 'outName', type: 'text', required: false },
          { name: 'unit', type: 'text', required: false },
        ],
      },
      mosaic: {
        /* (#R752) 2 枚を 1 枚に: the union of the two extents on a common lattice, with a STATED rule
           for the pixels both cover. ⚠ THE OVERLAP RULE IS REQUIRED. Two tiles of the same survey
           agree in their overlap and any rule gives the same picture; two grids from different dates
           or different sensors do not, and a silently-chosen 「後の方が勝つ」 is a composite nobody
           described. Chain it for a third: mosaic(mosaic(a,b), c). */
        id: 'mosaic',
        surface: ['degree-grid'], inputs: 2, accepts: ['any', 'any'], kinds: ['raster', 'raster'], output: 'raster',
        needsRaster: true, needsWarp: true,
        params: [
          /* ⚠ ASKED, NOT COPIED — js/gis-raster.js publishes `mergeOverlaps()` for exactly this
             reason, and a list retyped here would fall behind it the first time a rule is added. */
          { name: 'overlap', type: 'enum', required: true, valuesOf: 'merge-overlaps' },
          { name: 'method', type: 'enum', required: true, valuesOf: 'sample-methods-all' },
          { name: 'rule', type: 'enum', required: false, valuesOf: 'align-rules' },
          { name: 'band', type: 'field', required: false, input: 0 },
        ],
      },
      rasterize: {
        /* (#R752) 地物を格子にする: burn features onto a lattice the reader states. ⚠ THE LATTICE IS
           NOT DERIVED FROM THE FEATURES ALONE. The extent can be (it is theirs), but how finely to
           cut it is a question only the reader can answer — 「日本を 100×100 で」 and 「日本を
           10000×10000 で」 are different analyses, and picking one silently decides what the answer
           means. So width and height are required and the extent defaults to the input's own.
           ⚠ WHAT IS BURNED IS STATED TOO. `field` omitted = presence (1 where a feature touches the
           cell, void elsewhere); named = that column's value, with `stat` deciding what two features
           over one pixel mean. ⚠ 「触れている」は次元ごとに違う——面は画素の中心が形の中にあるとき、
           点はその画素の中にあるとき、線はその画素を通るとき（#R756。burnGeometry を見よ）。 */
        id: 'rasterize',
        surface: ['degree-grid', 'degree-plane'], inputs: 1, accepts: ['any'], kinds: ['vector'], output: 'raster',
        needsRaster: true, needsGeometry: true,
        params: [
          { name: 'width', type: 'number', required: true },
          { name: 'height', type: 'number', required: true },
          { name: 'field', type: 'field', required: false, input: 0 },
          { name: 'stat', type: 'enum', required: false, default: 'first', values: ['first', 'min', 'max', 'sum', 'mean', 'count'] },
          { name: 'bbox', type: 'text', required: false },
        ],
      },
      polygonize: {
        /* (#R752) 格子を領域にする: one area per run of equal values. ⚠ IT REFUSES A GRID OF
           MEASUREMENTS, by the same argument `zonal`'s `classes` refuses one — the boundary between
           12.3 and 12.4 is not a boundary anybody drew, and rounding to make one invents a
           classification nobody defined. A grid of codes (land cover, administrative raster, the
           output of rasterMask) has real edges, and those are what this traces. */
        id: 'polygonize',
        surface: ['degree-grid'], inputs: 1, accepts: ['any'], kinds: ['raster'], output: 'Polygon',
        needsRaster: true,
        params: [
          { name: 'band', type: 'field', required: false, input: 0 },
          { name: 'outName', type: 'text', required: false },
        ],
      },
      measure: {
        /* (#R752) 面積と長さを、読者が述べた面の上で測る。⚠ THE ANSWER TO 「解析用の座標系を選べ
           ない」 IS NOT A SECOND STORAGE CRS. js/gis-datasets.js keeps every dataset in EPSG:4326 and
           everything downstream — the renderer, point-in-polygon, the clip window — assumes lng/lat
           degrees; a record that stored metres would break all of it silently. But the FRAME A
           NUMBER IS MEASURED IN is a different question from the frame it is stored in, and that one
           the reader has never been able to answer: `_areaKm2` has always been geodesic, full stop.
           ⚠ SO THE PLANE IS A PARAMETER OF THE MEASUREMENT. `crs` omitted = the geodesic answer this
           layer has always given (unchanged, and still the right default for 「面積は？」); named =
           that projection's plane, with the distortion it carries reported IN THE SAME ROW. An area
           measured on Web Mercator at 60°N is four times the truth, and a column of such numbers
           with nothing beside them is the shape this project keeps catching — a value whose author
           and whose caveat are both missing. */
        id: 'measure',
        surface: ['sphere', 'stated-plane'], inputs: 1, accepts: ['any'], kinds: ['vector'], output: 'same-as-input',
        /* (#R783) …AND the surfaces js/gis-crs.js says it can measure on, which is where the ground's
           own name lives. Resolved on the way out (declOut) for the same reason `valuesOf` is. */
        surfaceOf: 'measure-surfaces',
        needsGeodesy: true,
        params: [
          { name: 'what', type: 'enum', required: true, values: ['area', 'length'] },
          { name: 'crs', type: 'text', required: false, valuesOf: 'plane-spellings', open: true },
          /* (#R783) 面そのものを述べる。Omitted, the surface is the one it always was: the geodesic
             default, or the plane when `crs` names one. Stated, it may be the ellipsoidal ground —
             the one surface with no projection in it, and the road a tolerance refusal offers. */
          { name: 'surface', type: 'enum', required: false, valuesOf: 'measure-surfaces' },
          { name: 'unit', type: 'enum', required: false, values: ['km', 'm'] },
          /* (#R783) ⚠ 上限ではなく、別の道である。 A fractional error the CALLER states; nothing here
             invents one, and a run that states none is unchanged to the bit. When the measured
             envelope cannot meet it the answer is `crs-accuracy-outside-tolerance` WITH the surfaces
             that can (CONSTITUTION.md §5 · atlas-full-authority-no-new-limits). */
          { name: 'tolerance', type: 'number', required: false, unit: 'ratio' },
          { name: 'outName', type: 'text', required: false },
        ],
      },
      validate: {
        /* (#R752) 幾何の妥当性: every row keeps its geometry and gains what is wrong with it. ⚠ IT
           DOES NOT REPAIR, AND THAT SEPARATION IS THE POINT. 「何が壊れているか」 is a measurement a
           reader may want to look at, join to, or filter by; 「直した」 is a change to their data.
           The overlay ops have been consuming self-intersecting rings since this layer existed and
           saying nothing, because nothing could ask. */
        id: 'validate',
        surface: ['degree-plane'], inputs: 1, accepts: ['any'], kinds: ['vector'], output: 'same-as-input',
        needsGeometry: true,
        params: [{ name: 'prefix', type: 'text', required: false }],
      },
      repair: {
        /* (#R752) 幾何の修復: close rings, drop duplicate points and zero-area rings, re-node
           self-intersections, orient rings. ⚠ EVERY ROW SAYS WHAT WAS ACTUALLY CHANGED, and what is
           STILL wrong after it — a repair that reports only success is a claim about data the reader
           can no longer inspect. ⚠ AND IT IS NOT buffer(0): that moves vertices by the offset
           arithmetic's error and calls the result the same shape. */
        id: 'repair',
        surface: ['degree-plane'], inputs: 1, accepts: ['any'], kinds: ['vector'], output: 'same-as-input',
        needsGeometry: true,
        params: [
          { name: 'winding', type: 'enum', required: false, default: 'rfc7946', values: ['rfc7946', 'keep'] },
          { name: 'prefix', type: 'text', required: false },
        ],
      },
      timeWindow: {
        /* ⚠ THE TIME AXIS IS THE DATASET'S, NOT A COLUMN NAME TYPED HERE (#R735). js/gis-datasets.js
           holds a VERIFIED declaration — an instant, a span, or one timestamp per position — so this
           op works the same on a table of events, a table of reigns and a GPS trace, and a dataset
           that never declared one is refused by name instead of being filtered on a guess.
           ⚠ For a trace the window CUTS rather than selects: 「17 時台に通った区間」 is a piece of the
           line, not the whole ride, and returning the whole feature because one of its 4,000 fixes is
           inside would answer a question nobody asked. */
        id: 'timeWindow',
        surface: [], inputs: 1, accepts: ['any'], output: 'same-as-input',
        params: [
          { name: 'from', type: 'text', required: false },
          { name: 'to', type: 'text', required: false },
          { name: 'mode', type: 'enum', required: false, default: 'overlaps', values: ['overlaps', 'within'] },
        ],
      },
      /* ── the attribute ops (#R738) ────────────────────────────────────────────────────────────
         Neither of these touches a coordinate, and that is the point: 「行政界＋市区町村コード付き
         CSV →統計値を結合→計算列を作成」 was three things this layer could not do, and the reason
         was not geometry. A boundary file and a table of numbers are the two halves of one analysis,
         and until #R738 the table could not even be imported (js/geo-import.js reads one now). */
      join: {
        /* Bring the right dataset's columns onto the left's rows, matched on a code.
           ⚠ THE MATCH IS IDENTITY, NOT ARITHMETIC. `"01100"` and `"1100"` are different municipalities
           and the same number, which is exactly the defect #R735 removed from the type rule: comparing
           these keys through asNumber would join Sapporo's statistics onto the ward next door, and
           produce a full-looking table with no error anywhere in it. So the comparison is the trimmed
           text of the cell, and the counts of what did and did not match are ANSWERED rather than
           left to be noticed — a reader whose two files write the code differently sees 0 matched and
           a sample of both sides' keys, instead of a column of blanks.
           ⚠ `accepts` IS 'any' ON BOTH SIDES, INCLUDING THE GEOMETRY-LESS TABLE. A table joined onto a
           table is an ordinary thing to want, and the output keeps input 0's geometry whatever it is. */
        id: 'join',
        surface: [], inputs: 2, accepts: ['any', 'any'], output: 'same-as-input',
        params: [
          { name: 'leftField', type: 'field', required: true, input: 0 },
          { name: 'rightField', type: 'field', required: true, input: 1 },
          { name: 'fields', type: 'fields', required: false, input: 1 },
          { name: 'prefix', type: 'text', required: false },
          { name: 'unmatched', type: 'enum', required: false, default: 'keep', values: ['keep', 'drop'] },
          /* ⚠ One key, many right-hand rows, is a QUESTION and not a detail. Picking the first is a
             real answer for a lookup table that happens to repeat itself, and multiplying the left
             rows is a real answer for a one-to-many join — but choosing either silently makes the row
             count depend on data the reader did not look at. The default refuses and names the key. */
          { name: 'duplicates', type: 'enum', required: false, default: 'refuse', values: ['refuse', 'first'] },
          /* (spatiotemporal-join) 時間も含めた照合。See makeTimeKit. */
        ].concat(TIME_CONDITION_PARAMS),
      },
      /* ── the joins (#R783) ────────────────────────────────────────────────────────────────────
         ⚠⚠⚠ 「結合」 WAS ONE OP AND IT IS FOUR QUESTIONS. `join` above matches on a key the reader
         can point at; the three below match on WHERE a row is, on WHAT IS NEAREST to it, and on
         WHEN it holds — and until this round none of those could bring a partner's attributes over.
         `relate` answered the yes/no half (「その区域に重なる行だけ残す」) and THREW THE PARTNER
         AWAY, so 「区域内の施設を、その施設の属性ごと」, 「最寄りの駅と、そこまでの距離」 and
         「当時の区域」 were each two passes the reader had to stitch back together by hand, with no
         column anywhere saying which row came from which partner.
         ⚠ NOTHING BELOW IS A NEW ENGINE. The relations are RELATE_PREDICATES asked through
         relateOne, the distance is js/gis-geometry.js attempt.distanceKm (the sphere, on
         IntMapGeodesy's radius), the candidates come from candidateSource — the same grid `relate`
         and `aggregate` are queried through — and the time axis is the registry's declaration read
         by R.timeSpan. Four copies of any of those is the drift this file keeps refusing to grow. */
      spatialJoin: {
        /* 空間結合: keep input 0's rows and bring input 1's columns onto the ones that stand in
           `predicate` to them. ⚠ THE CARDINALITY IS STATED, NOT GUESSED (see JOIN_CARDINALITY).
           ⚠ `nearer-than` writes `_distanceKm` for the pair, exactly as `relate` does — the same
           column name, because it is the same measurement and a reader chaining the two ops must
           not have to learn a second spelling. */
        id: 'spatialJoin',
        surface: ['sphere', 'degree-plane'], inputs: 2, accepts: ['any', 'any'], output: 'same-as-input',
        needsGeodesy: true, needsGeometry: true,
        params: [
          { name: 'predicate', type: 'enum', required: true, default: 'intersects', values: JOIN_PREDICATES },
          { name: 'maxKm', type: 'number', required: false, unit: 'km', requiredWhen: { predicate: ['nearer-than'] } },
          { name: 'cardinality', type: 'enum', required: true, values: JOIN_CARDINALITY },
          { name: 'fields', type: 'fields', required: false, input: 1 },
          { name: 'prefix', type: 'text', required: false },
          { name: 'unmatched', type: 'enum', required: false, default: 'keep', values: ['keep', 'drop'] },
        ].concat(TIME_CONDITION_PARAMS),
      },
      nearestJoin: {
        /* 最近傍結合: every row of input 0 gets the NEAREST row of input 1, the distance to it, and
           which row it was. ⚠ IT IS ONE PARTNER BY CONSTRUCTION, so there is no cardinality to
           state — what there is instead is a tie, and `stats.ties` counts the rows that had one
           (the lowest row of input 1 wins, stated rather than left to the index's visiting order).
           ⚠ `maxKm` IS A LIMIT, NOT A RADIUS TO SEARCH IN. Omitted, the nearest is the nearest
           however far away it is; given, a row with nothing inside it has NO partner and travels
           unmatched — which is a different answer from 「一番近いのは 4,000 km 先だった」. */
        id: 'nearestJoin',
        surface: ['sphere', 'degree-plane'], inputs: 2, accepts: ['any', 'any'], output: 'same-as-input',
        needsGeodesy: true, needsGeometry: true,
        params: [
          { name: 'maxKm', type: 'number', required: false, unit: 'km' },
          /* Which column of input 1 names the partner. Omitted, the row's POSITION in input 1 is
             still written (`_nearestRow`) — a dataset need not have an identifier column, and an
             answer that cannot say WHICH row it measured to is not an answer. */
          { name: 'idField', type: 'field', required: false, input: 1 },
          { name: 'fields', type: 'fields', required: false, input: 1 },
          { name: 'prefix', type: 'text', required: false },
          { name: 'unmatched', type: 'enum', required: false, default: 'keep', values: ['keep', 'drop'] },
        ].concat(TIME_CONDITION_PARAMS),
      },
      voronoi: {
        /* 最寄り圏と、いちばん遠い場所 (docs/GIS-CORE.md §2.9): the ground of the window divided by which
           site of input 0 is nearest — every place, including the places nobody has a row for — and,
           for each region, the point farthest from its site. nearestJoin answers 「どれが近いか」 for
           rows somebody already has; this answers it for the land, which is where 「どの施設からも
           いちばん遠い場所」 is.
           ⚠ THE DIAGRAM IS SPHERICAL (js/gis-voronoi.js), so the sites that decide a region need not
           be inside the window: an airport across a border is the nearest one for the land beside it,
           and dropping it would hand that land to a farther site. ⚠ NO PARAMETERS, deliberately: the
           drawing tolerance and the search tolerance are the sphere's own error against WGS-84
           (§2.4.1), not a knob — see that kernel's header. */
        id: 'voronoi',
        surface: ['sphere', 'degree-plane'], inputs: 2, accepts: ['Point', 'Polygon'], output: 'Polygon',
        needsGeodesy: true, needsGeometry: true, needsVoronoi: true,
        params: [],
      },
      network: {
        /* つながりとしての網 (docs/GIS-CORE.md §2.11): lines become a graph — nodes where they meet, edges the lines —
           and the question is about CONNECTION, not distance: who matters (centrality), what is the bottleneck
           (max flow / min cut), what are the other routes, how much can pass. js/gis-network.js has the arithmetic.
           ⚠ `analysis` is required; `from`/`to` are node NAMES (nameFromField/nameToField) or "lng,lat" (the
           nearest node is used and its distance is reported). ⚠ The cost is `weightField` or the line's length; an
           edge whose named cost is missing is LEFT OUT and counted, never given its length. */
        id: 'network',
        surface: ['sphere'], inputs: 1, accepts: ['LineString'], output: 'Point|LineString',
        needsGeodesy: true, needsNetwork: true,
        params: [
          { name: 'analysis', type: 'enum', required: true, values: ['centrality', 'maxflow', 'alternatives'] },
          { name: 'weightField', type: 'field', required: false, input: 0 },
          { name: 'capacityField', type: 'field', required: false, input: 0 },
          { name: 'snapKm', type: 'number', required: false, default: 0, unit: 'km' },
          { name: 'fromNodeField', type: 'field', required: false, input: 0 },
          { name: 'toNodeField', type: 'field', required: false, input: 0 },
          { name: 'snapGroupField', type: 'field', required: false, input: 0 },
          { name: 'nodesAt', type: 'enum', required: false, default: 'endpoints', values: ['endpoints', 'vertices'] },
          { name: 'directed', type: 'boolean', required: false, default: false },
          { name: 'nameFromField', type: 'field', required: false, input: 0 },
          { name: 'nameToField', type: 'field', required: false, input: 0 },
          { name: 'edgeLabelField', type: 'field', required: false, input: 0 },
          { name: 'from', type: 'text', required: false },
          { name: 'to', type: 'text', required: false },
          { name: 'k', type: 'number', required: false },
          { name: 'output', type: 'enum', required: false, values: ['nodes', 'edges'] },
          { name: 'maxSources', type: 'number', required: false },
          { name: 'betweenness', type: 'boolean', required: false, default: true },
        ],
      },
      networkDisrupt: {
        /* 障害時の連結性と影響範囲: input 0 is the network, input 1 the zone that goes down (every edge it touches and every
           node inside it is removed). What changed is measured against the SAME network intact: components, pairs that
           can no longer reach each other, the detour of those that still can, where the rerouted traffic lands. */
        id: 'networkDisrupt',
        surface: ['sphere'], inputs: 2, accepts: ['LineString', 'Polygon'], output: 'Point|LineString',
        needsGeodesy: true, needsGeometry: true, needsNetwork: true,
        params: [
          { name: 'weightField', type: 'field', required: false, input: 0 },
          { name: 'capacityField', type: 'field', required: false, input: 0 },
          { name: 'snapKm', type: 'number', required: false, default: 0, unit: 'km' },
          { name: 'fromNodeField', type: 'field', required: false, input: 0 },
          { name: 'toNodeField', type: 'field', required: false, input: 0 },
          { name: 'snapGroupField', type: 'field', required: false, input: 0 },
          { name: 'nodesAt', type: 'enum', required: false, default: 'endpoints', values: ['endpoints', 'vertices'] },
          { name: 'directed', type: 'boolean', required: false, default: false },
          { name: 'nameFromField', type: 'field', required: false, input: 0 },
          { name: 'nameToField', type: 'field', required: false, input: 0 },
          { name: 'edgeLabelField', type: 'field', required: false, input: 0 },
          { name: 'from', type: 'text', required: false },
          { name: 'to', type: 'text', required: false },
          { name: 'output', type: 'enum', required: false, values: ['nodes', 'edges'] },
          { name: 'maxSources', type: 'number', required: false },
        ],
      },
      grid: {
        /* 格子（正方形・六角形）: cells of equal GROUND size over input 0 — see GRID_SHAPES for the two
           constructions. grid → aggregate is the hexbin / fishnet count; there is no second engine.
           ⚠ `clip` cuts the cells to the input's AREA, so it means something only when the input has
           one. On points or lines there is nothing to cut to, and the answer says so
           (`stats.clip: 'input-not-areal'`) instead of returning no cells.
           ⚠ `bbox` is "west,south,east,north" and west > east CROSSES THE ANTIMERIDIAN (RFC 7946
           §5.2's convention) — omitted, the extent is the input's own, measured the short way round
           the world, so data on both sides of 180° gets one grid across the seam and not one across
           the whole planet. */
        id: 'grid',
        surface: ['sphere', 'degree-plane'], inputs: 1, accepts: ['any'], output: 'Polygon',
        needsGeodesy: true, needsGeometry: true,
        params: [
          { name: 'shape', type: 'enum', required: true, default: 'square', values: GRID_SHAPES },
          /* the side of the square of the same area: every cell is cellKm² whatever its shape */
          { name: 'cellKm', type: 'number', required: true, unit: 'km' },
          { name: 'clip', type: 'boolean', required: false, default: true },
          { name: 'bbox', type: 'text', required: false },
        ],
      },
      timeJoin: {
        /* 時点・期間による結合: 「当時の区域」「観測時点の統計」「期間が重なるイベント」 as one op.
           ⚠ INPUT 1 MUST HAVE A DECLARED TIME AXIS — it is the side being asked when it holds, and
           a dataset that never declared one is refused by name rather than filtered on a guess
           (the rule `timeWindow` already states). The LEFT side is either its own axis or the
           moment the reader stated: `at` / `from` / `to` REPLACE input 0's axis, which is what
           makes 「1871 年時点の区域を、時間の列を持たない表に結合する」 expressible at all.
           ⚠ 半開で訊く。See spanReader: the window is [from, to) and a bare year is that whole
           year, so 「1871」 is 1871-01-01 through 1872-01-01, exclusive. */
        id: 'timeJoin',
        surface: [], inputs: 2, accepts: ['any', 'any'], output: 'same-as-input',
        params: [
          { name: 'relation', type: 'enum', required: false, default: 'overlaps', values: ['overlaps', 'within', 'contains'] },
          { name: 'at', type: 'text', required: false },
          { name: 'from', type: 'text', required: false },
          { name: 'to', type: 'text', required: false },
          { name: 'ends', type: 'enum', required: false, default: 'exclusive', values: TIME_ENDS },
          { name: 'cardinality', type: 'enum', required: true, values: JOIN_CARDINALITY },
          { name: 'fields', type: 'fields', required: false, input: 1 },
          { name: 'prefix', type: 'text', required: false },
          { name: 'unmatched', type: 'enum', required: false, default: 'keep', values: ['keep', 'drop'] },
        ],
      },
      compute: {
        /* A new column from an expression over the existing ones. ⚠ The expression is PARSED, never
           evaluated as JavaScript (js/gis-expr.js), and the columns it names are checked against the
           dataset the same way filter checks a condition's field — an expression over a column that is
           not there must be refused, not answered with a column of nulls. */
        id: 'compute',
        surface: [], inputs: 1, accepts: ['any'], output: 'same-as-input',
        needsExpr: true,
        params: [
          { name: 'outName', type: 'text', required: true },
          { name: 'expr', type: 'expression', required: true, input: 0 },
          { name: 'replace', type: 'boolean', required: false, default: false },
        ],
      },
      convert: {
        /* ── 単位換算 (#R783) ──────────────────────────────────────────────────────────────────
           ⚠⚠⚠ THE READER'S ONLY ROAD TO 「m を km に」 WAS `compute` WITH A NUMBER TYPED INTO IT,
           and that is the 手作業の倍率計算 the outside review named: `[len] / 1000` produces a
           column whose recipe says 「1000 で割った」 and NOWHERE says what the column was in, what
           it is in now, or that a conversion is what happened. js/gis-units.js has known the factor
           since #R774 and no op asked it for one — it was consulted only to REFUSE mismatched
           arithmetic. ⚠ AND `compute` COULD NOT BE FIXED INTO THIS: an expression is the reader's
           own arithmetic, and #R774 settled that `+` and `−` there do not convert (docs/GIS-CORE.md
           §6). 「換算する」 is a different act and it has to be nameable.
           ⚠ THE FACTOR IS NEVER WRITTEN HERE. Every value goes through js/gis-units.js convert(),
           per cell, and the transform this run used is ASKED of the same kernel rather than derived
           from a table of its own — `.agents/rules/no-ad-hoc-hardcoding.md` §2-3, and the reason
           °C→K cannot be a multiplication at all.
           ⚠ 換算できない組は係数を掛けずに名前で拒む: a pair of different quantities is
           `unit-incompatible`, a spelling the kernel cannot read is `unit-unreadable`, and a column
           nobody has stated a unit for is `unit-not-stated` — 「単位を述べていない値を km に直す」
           is not a thing anybody can do, and picking a source unit for the reader would invent the
           author of the number this op is about to write. */
        id: 'convert',
        surface: [], inputs: 1, accepts: ['any'], kinds: ['vector'], output: 'same-as-input',
        needsUnits: true,
        params: [
          { name: 'field', type: 'field', required: true, input: 0 },
          { name: 'to', type: 'text', required: true },
          /* 換算前の単位。Omitted, it is the one the COLUMN states (its author travels with it in
             `fields[].unitStated`). Given, it must AGREE with any statement the column carries —
             a caller overriding the column's own author silently would be a claim about somebody
             else's data, so the disagreement is refused by name. */
          { name: 'from', type: 'text', required: false },
          { name: 'outName', type: 'text', required: false, requiredWhen: { replace: [false] } },
          { name: 'replace', type: 'boolean', required: false, default: false },
          /* ⚠ 読みか、差か。For every linear pair this changes nothing; for °C / °F / K it is the
             whole answer (a 10 °C reading is 283.15 K, a 10 °C difference is 10 K). It is recorded
             in the recipe either way, because a temperature column that was converted one way and
             a column that was converted the other are not the same column. */
          { name: 'difference', type: 'boolean', required: false, default: false },
        ],
      },
      aggregate: {
        /* ⚠ `accepts[1]` WAS 'Point' (#R729) and the arithmetic was 「面に含まれる点」. With a real
           predicate available it is 「その面に重なるもの」, which is the same answer for points and
           the right one for the roads and parcels a reader actually has. */
        id: 'aggregate',
        surface: ['degree-plane'], inputs: 2, accepts: ['Polygon', 'any'], output: 'Polygon',
        needsGeodesy: true, needsGeometry: true,
        params: [
          /* ⚠ (#R783) `areaWeightedMean` IS HERE BECAUSE THE REMEDY HAD TO HAVE A DOOR. js/gis-units.js
             answers 「密度・点観測の単純平均は面の平均ではない、面積で重み付けろ」 — and until this
             round the op that received that verdict had no such stat, so the honest refusal pointed at
             a method the reader could not reach. That is the shape #R752 removed for `grid-mismatch`
             (the kernel could resample; nothing could ask it to). Σ(value·km²)/Σkm² over the members
             that overlap the zone, each member weighted by ITS OWN area — a member with no area
             (a point, a line) carries no weight, and a zone whose members are all of them answers
             `null` rather than dividing by zero. */
          { name: 'stat', type: 'enum', required: true, default: 'count', values: AGG_STATS },
          { name: 'field', type: 'field', required: false, input: 1, requiredWhen: { stat: AGG_STATS.filter((s) => s !== 'count') } },
          { name: 'outName', type: 'text', required: false },
          /* ⚠ (#R783) その列は何の量か。js/gis-units.js's vocabulary (`quantityVocabulary()` —
             kind / space / time / period / unit / denominator), stated by the caller.
             ⚠⚠ (#R819) AND NOW ALSO STATED BY THE COLUMN. The sentence here used to end 「a
             dataset's `fields` carry a unit and no quantity」 — which was true, and meant this
             parameter had to be RETYPED at every step of a chain or the verdict fell back to
             'undeclared' over a column whose author had described it perfectly well. A column that
             states one is now read through quantityFor(); the caller still wins, and which of the
             two spoke travels in `quantityStatedBy`. Omitted on both sides, the verdict is
             'undeclared' and the run is exactly what it was before — this layer does not read
             silence as permission, and it does not read it as a refusal either. */
          { name: 'quantity', type: 'quantity', required: false, input: 1 },
          /* (#R819) 面積の重みを、どの面積で。See AGG_WEIGHT_BASES for the measurement that made this
             a parameter rather than a fix. It is a reading of `areaWeightedMean` and of nothing else,
             so naming it with another stat is refused rather than ignored — the same rule `zonal`'s
             `total` states about `sum`. */
          { name: 'weightBy', type: 'enum', required: false, default: 'memberArea', values: AGG_WEIGHT_BASES },
          /* (gis-foundation-refine) 第何百分位か（0〜100）。`percentile` の読み方であって他の stat の
             ものではないので、別の stat に付けたら weightBy と同じく無視せず拒む。 */
          { name: 'p', type: 'number', required: false, unit: '%', requiredWhen: { stat: ['percentile'] } },
        ].concat(TIME_CONDITION_PARAMS),
      },
      /* ══ (#R819) 集合についての問い ═══════════════════════════════════════════════════════════
         `validate` は「この幾何は幾何か」を、`repair` はその直しを答える。どちらも 1 つの地物に
         ついての問いで、「この区域群は区分か」——重複・隙間・合っていない共有境界——は誰にも
         訊けなかった。js/gis-geometry.js coverage() がその計算を持ち、この宣言がその扉である。
         ⚠ 答えは件数ではなく**幾何**で返る。行 1 本が 1 つの所見で、その図形は次の op の入力に
         そのまま渡せる（面積を測る・地図に描く・difference で切り落とす）。
         ⚠ 重なりは自動的に誤りではない。'forbid' / 'report' / 'allow' は呼び手が条件ごとに述べ、
         'report' は測るが違反にしない——係争・重複・継ぎ目は幾何では区別できない
         （.agents/rules/historical-verification.md §2-5）。何も述べない呼び出しは、空虚な緑では
         なく拒否で終わる（kernel の `coverage-nothing-asked`）。
         ⚠ 値の集合はこの層のものではないので `valuesOf` で訊く。既定もここには無い——述べな
         かった条件は kernel の 'allow'（＝計算しない）であって、この層が選んだ既定ではない。 */
      coverage: {
        id: 'coverage',
        surface: ['degree-plane'], inputs: 1, accepts: ['Polygon'], output: 'same-as-input',
        needsGeodesy: true, needsGeometry: true,
        params: [
          { name: 'overlaps', type: 'enum', required: false, valuesOf: 'coverage-modes' },
          { name: 'gaps', type: 'enum', required: false, valuesOf: 'coverage-modes' },
          { name: 'edges', type: 'enum', required: false, valuesOf: 'coverage-modes' },
          /* 両方とも距離（km）で、両方とも呼び手のものである。既定 0 ＝書かれているとおりに測る。 */
          { name: 'gapToleranceKm', type: 'number', required: false, unit: 'km' },
          { name: 'edgeToleranceKm', type: 'number', required: false, unit: 'km' },
          { name: 'cover', type: 'text', required: false },
          { name: 'limit', type: 'number', required: false },
        ],
      },
      /* ══ (#R819) 同じ区域・同じ条件で、複数のデータを比べられる形に ═══════════════════════════
         「この区域の人口・土地被覆・標高・施設数を、出典と対象時点つきでまとめて」。新しい幾何も
         新しい算術も無い——`zonal` と `aggregate` をそのまま走らせ、この op が足すのは⑴どの集計が
         その量について意味を持つかを js/gis-units.js に訊いて**選ぶ**こと、⑵走らせた条件・出典・
         対象時点をその列の隣に**述べる**こと、⑶答えられなかったときに列を空にせず**理由を残す**
         ことの 3 つである。
         ⚠ 結果の「群」は、同じ区域データセットに対してこの op を重ねることで出来る。列は
         `outName` を接頭辞とする一群として書かれるので、2 つ目の出典が 1 つ目を上書きすることは
         なく（`output-column-in-use`）、1 つの表の中で条件ごと並ぶ。
         ⚠ 入力 1 の種別が 'any' なのは、同じ問いが格子にも地物にも出せるからである——どちらで
         答えたかは行に載る。 */
      profile: {
        id: 'profile',
        surface: ['degree-plane', 'degree-grid'], inputs: 2, accepts: ['Polygon', 'any'], kinds: ['vector', 'any'],
        output: 'same-as-input',
        needsGeodesy: true, needsGeometry: true,
        params: [
          { name: 'band', type: 'field', required: false, input: 1 },
          { name: 'field', type: 'field', required: false, input: 1 },
          { name: 'quantity', type: 'quantity', required: false, input: 1 },
          /* 読み方であって算術ではない。どの算術になるかは量が決める（PROFILE_READINGS の註）。 */
          { name: 'reading', type: 'enum', required: false, values: PROFILE_READINGS },
          /* 対象時点。⚠ 比較されるだけで、データに代入されることは無い——上流が述べていない日付を
             コードが埋めるのが .agents/rules/historical-verification.md §2-3 の禁じるものである。 */
          { name: 'asOf', type: 'text', required: false },
          { name: 'boundary', type: 'enum', required: false, valuesOf: 'zonal-boundary' },
          { name: 'weightBy', type: 'enum', required: false, valuesOf: 'aggregate-weight-bases' },
          { name: 'total', type: 'enum', required: false, valuesOf: 'total-rules' },
          { name: 'outName', type: 'text', required: false },
        ],
      },
      /* ══ (#R819) 区域区分が変わっているときに、何を同じ対象として比べるのか ═══════════════════
         年で絞れば済むのは、区分が動いていないときだけである。この op が返すのは⑴対応表（交差の
         幾何と、双方から見た面積の割合）⑵按分（頼まれ、かつその量について意味を持つときだけ）
         ⑶**比べられない部分**——片方にしか地面が無いところ——であり、3 つとも次の処理に渡せる
         1 つのデータセットの行である。
         ⚠ 割合は返すが、「分割」「併合」「同一」の判定は返さない。その判定は閾値であり、閾値は
         この層が持てない読者の主張である（.agents/rules/no-ad-hoc-hardcoding.md §4）。
         ⚠ 時点は**述べられていれば**運ばれ、述べられていなければ「述べられていない」と載る。
         現代の区分を遡らせることも、片方の日付をもう片方に代入することもしない。
         それぞれの側が分割になっているかは coverage で測る。既定では所見を報告し、
         必須の条件と対象範囲を指定したときは比較前に検査する。 */
      compareZones: {
        id: 'compareZones',
        surface: ['degree-plane'], inputs: 2, accepts: ['Polygon', 'Polygon'], output: 'Polygon',
        needsGeodesy: true, needsGeometry: true,
        params: [
          { name: 'field', type: 'field', required: false, input: 0 },
          { name: 'quantity', type: 'quantity', required: false, input: 0 },
          { name: 'overlaps', type: 'enum', required: false, valuesOf: 'coverage-modes' },
          { name: 'gaps', type: 'enum', required: false, valuesOf: 'coverage-modes' },
          { name: 'edges', type: 'enum', required: false, valuesOf: 'coverage-modes' },
          { name: 'gapToleranceKm', type: 'number', required: false, unit: 'km' },
          { name: 'edgeToleranceKm', type: 'number', required: false, unit: 'km' },
          { name: 'cover', type: 'text', required: false },
          { name: 'outName', type: 'text', required: false },
        ],
      },
      /* ══ (#R819) 既にある到達圏を、他のデータと同じ土俵に乗せる ═════════════════════════════
         到達圏（道路ネットワークの isochrone）は既にあり、地図に描ける。描くことと**比べられる
         こと**は別で、この op は後者を足す: 施設ごとの到達圏について `profile` と同じ評価を行い、
         そのうえで到達圏どうしの**重なりの地面**を測る。
         ⚠⚠ 重なりを測るのは飾りではない。到達圏は普通に重なるので、施設ごとの人口を足し上げると
         同じ人間を何度も数える。その事実を述べない表は、読者が気づけない誤りを配る。 */
      reach: {
        id: 'reach',
        surface: ['degree-plane', 'degree-grid'], inputs: 2, accepts: ['Polygon', 'any'], kinds: ['vector', 'any'],
        output: 'same-as-input',
        needsGeodesy: true, needsGeometry: true,
        params: [
          { name: 'band', type: 'field', required: false, input: 1 },
          { name: 'field', type: 'field', required: false, input: 1 },
          { name: 'quantity', type: 'quantity', required: false, input: 1 },
          { name: 'reading', type: 'enum', required: false, values: PROFILE_READINGS },
          { name: 'asOf', type: 'text', required: false },
          { name: 'boundary', type: 'enum', required: false, valuesOf: 'zonal-boundary' },
          { name: 'weightBy', type: 'enum', required: false, valuesOf: 'aggregate-weight-bases' },
          { name: 'total', type: 'enum', required: false, valuesOf: 'total-rules' },
          { name: 'outName', type: 'text', required: false },
        ],
      },
    };
    /* ⚠ THERE IS NO SECOND LIST (#R732). This was `const ORDER = ['filter','buffer','clip',
       'aggregate']`, and ops() mapped over it — so an op added to DECL and forgotten here existed,
       answered run(), and WAS NOT IN THE PANEL: the hand-written list
       .agents/rules/no-ad-hoc-hardcoding.md forbids, sitting one line under the comment that
       explains why the panel may not keep one. The authored key order of DECL is the display
       order, and it cannot fall out of step with itself. */
    const ORDER = Object.keys(DECL);

    function clone(x) { try { return JSON.parse(JSON.stringify(x)); } catch (_) { return null; } }

    /* ── enum vocabularies that belong to somebody else (#R752) ────────────────────────────────
       ⚠ A PARAMETER'S SET OF LEGAL VALUES IS SOMETIMES NOT THIS FILE'S TO KNOW. `sample`'s `method`
       read `['nearest','bilinear']` — a copy of a list js/gis-raster.js owns — and the copy went
       wrong the moment that kernel grew four more methods: the op refused a name its own kernel
       implements, and the panel and the planner both drew the short list.
       ⚠ THE FIX IS A SOURCE, NOT A LONGER COPY. `valuesOf` names where the set lives; this table
       says how to ask. It is a registry of QUESTIONS (two entries, one per kernel surface), not of
       answers — adding a method to the kernel changes nothing here.
       ⚠ AND IT IS ASKED AT CALL TIME. DECL is built when this factory runs, and js/gis-raster.js may
       mount after it (js/gis-core.js says so: every kernel is read from `window` when it is needed,
       never captured). A set resolved into DECL at construction would be the empty list for the
       whole session. */
    const VALUE_SOURCES = {
      /* what the field is worth AT a position — the methods a point can be asked with. The areal
         methods summarise what an output pixel COVERS and need a footprint a point does not have,
         and which is which is the kernel's declaration rather than a rule written twice. */
      'sample-methods-point': () => {
        const RK = rasterKernel();
        if (!RK || typeof RK.sampleMethodFacts !== 'function') return null;
        try { return RK.sampleMethodFacts().filter((m) => m && m.kind === 'point').map((m) => m.id); } catch (_) { return null; }
      },
      /* every method, point and areal alike — what a resample may be asked with. */
      'sample-methods-all': () => {
        const RK = rasterKernel();
        if (!RK || typeof RK.sampleMethods !== 'function') return null;
        try { return RK.sampleMethods(); } catch (_) { return null; }
      },
      /* what two overlapping sheets mean where they overlap — js/gis-raster.js decides, and refuses
         an unstated rule with this same list. */
      'merge-overlaps': () => {
        const RK = rasterKernel();
        if (!RK || typeof RK.mergeOverlaps !== 'function') return null;
        try { return RK.mergeOverlaps(); } catch (_) { return null; }
      },
      /* how two grids are given one lattice — js/gis-warp.js decides, and it already publishes the
         set for exactly this reason ('a UI reads the declaration rather than keeping a copy'). */
      'align-rules': () => {
        const WK = warpKernel();
        if (!WK || typeof WK.alignRules !== 'function') return null;
        try { return WK.alignRules(); } catch (_) { return null; }
      },
      /* (#R756) HOW A PLANE MAY BE NAMED. `crs` has always been free text, and the one plane whose
         parameters cannot be folded into an EPSG code -- the azimuthal equidistant, whose centre IS
         the argument -- was therefore unreachable from `measure`: four planes were implemented and
         three could be asked for. js/gis-crs.js now derives the spellings from its own PLANES table
         and hands them over, so neither this file nor a panel keeps a second list.
         WARNING `open: true` -- the set is the GRAMMAR, not the values. 'utm:<zone>,<south>' stands
         for every zone, so a caller must not present this as a closed dropdown. */
      /* (#R783) 「合計」のどの読み方か — js/gis-raster.js owns the three (Σ value / Σ value·km² /
         Σ value·cover) and judges each against js/gis-units.js's verdict, so the set is ITS to
         publish. ⚠ Until it does, this answers null and `values` is absent — 「訊けなかった」, not
         「選べる値は無い」 — and the rule the caller named is handed to the kernel, which refuses an
         unknown one by name with its own list. A list retyped here would be the copy that falls
         behind the day a fourth reading is added. */
      'total-rules': () => {
        const RK = rasterKernel();
        if (!RK || typeof RK.totalRules !== 'function') return null;
        try { return RK.totalRules(); } catch (_) { return null; }
      },
      /* (#R783) 測れる面の名前は、この層のものではない。js/gis-crs.js publishes every surface it can
         measure an area AND a length on — the ellipsoidal ground included, whose two doors were
         reachable only from the kernel until this round — so `measure` offers exactly those and no
         spelling of them is written here. null is 「訊けなかった」, not 「選べる面は無い」. */
      'measure-surfaces': () => {
        const CK = crsKernel();
        if (!CK || typeof CK.surfaces !== 'function') return null;
        try {
          const list = CK.surfaces()
            .filter((s) => s && Array.isArray(s.measures) && s.measures.indexOf('area') >= 0 && s.measures.indexOf('length') >= 0)
            .map((s) => String(s.name));
          return list.length ? list : null;
        } catch (_) { return null; }
      },
      /* (#R819) 「重複・隙間・辺をどう扱うと述べるのか」 — the three words belong to
         js/gis-geometry.js's coverage(), which refuses an unknown one by name with its own list.
         ⚠ ASKED, NOT RETYPED, for the reason `total-rules` above is asked: a kernel that grows a
         fourth word would leave a copy here refusing it. A kernel that does not publish the set
         answers null — 「訊けなかった」 — and the reader's word still travels down, where the
         kernel refuses it with the vocabulary in hand. */
      'coverage-modes': () => {
        const GG = geometry();
        if (!GG || typeof GG.coverageModes !== 'function') return null;
        try { const v = GG.coverageModes(); return (Array.isArray(v) && v.length) ? v : null; } catch (_) { return null; }
      },
      /* (#R819) 区域の統計についての 3 つの選択は、この層の中に既に正本がある——`zonal` の
         `boundary`、`aggregate` の `weightBy`、`zonal` の `total`。`profile` と `reach` は同じ問いを
         読者に出すので、その値の集合は**その宣言から導く**。ここに書き写すと、片方を直したときに
         もう片方が古い集合を提示する（.agents/rules/no-ad-hoc-hardcoding.md §1 の「既にある仕組みの
         写し」）。DECL はこの関数が呼ばれる時点では組み上がっている。 */
      'zonal-boundary': () => paramValues(DECL.zonal, 'boundary'),
      'aggregate-weight-bases': () => paramValues(DECL.aggregate, 'weightBy'),
      'plane-spellings': () => {
        const CK = crsKernel();
        if (!CK || typeof CK.planeSpellings !== 'function') return null;
        try { return CK.planeSpellings(); } catch (_) { return null; }
      },
    };

    /* The legal values of one parameter, resolved. ⚠ null is 「訊けなかった」 (the kernel is not
       mounted) and is NOT an empty set — a caller that treats it as one refuses every value the
       reader could possibly have named. run() reaches the runners only after `needsRaster` has been
       checked, so the runners see a list; ops() may not, and says so by leaving `values` absent. */
    function paramValues(decl, name) {
      const p = (decl.params || []).find((x) => x && x.name === name);
      if (!p) return null;
      if (Array.isArray(p.values)) return p.values;
      if (!p.valuesOf) return null;
      const src = Object.prototype.hasOwnProperty.call(VALUE_SOURCES, p.valuesOf) ? VALUE_SOURCES[p.valuesOf] : null;
      return src ? src() : null;
    }

    /* (#R783) One declaration, handed out with the parts that belong to another module resolved.
       `surfaceOf` names where the REST of an op's surfaces live (the ground's spelling is
       js/gis-crs.js's), and it is asked here rather than at construction for the reason the note
       above VALUE_SOURCES gives: that kernel may mount after this factory ran. */
    function declOut(id) {
      const d = clone(DECL[id]);
      if (!d) return null;
      if (!d.surfaceOf) return d;
      const src = Object.prototype.hasOwnProperty.call(VALUE_SOURCES, d.surfaceOf) ? VALUE_SOURCES[d.surfaceOf] : null;
      let extra = null;
      try { extra = src ? src() : null; } catch (_) { extra = null; }
      if (!Array.isArray(d.surface)) d.surface = [];
      for (const name of (extra || [])) if (d.surface.indexOf(name) < 0) d.surface.push(name);
      return d;
    }

    /* ── the runners ──────────────────────────────────────────────────────────────────────────── */

    function fail(why, detail) { return detail ? { ok: false, why: why, detail: detail } : { ok: false, why: why }; }

    /* ── how a long step stays interruptible (#R735) ───────────────────────────────────────────
       ⚠ A SYNCHRONOUS LOOP CANNOT BE CANCELLED, AND THAT IS NOT A LIMITATION OF THE UI. run() was
       already `async`, but every runner inside it was one uninterrupted loop: a 40,000-polygon
       aggregate held the single thread for its whole duration, so the map froze, no progress could be
       drawn, and an AbortSignal could not even be SET — the code that would set it does not run until
       the loop lets go. Offering a cancel button over that would be a control with no effect.

       So the runners whose cost grows with the data yield, and the yield is where the signal is
       read. ⚠ (#R752) THIS SENTENCE SAID 「その二つ」 AND THERE ARE EIGHT — clip, overlay, union
       (twice), relate, aggregate, sample, zonal. It was true when it was written and stopped being
       true as runners were added, which is what a count written in prose beside the code it counts
       always does. The number is not restated here: `grep -c 'await ctx.tick'` is the answer, and it
       is right on the day a ninth runner is added.
       ⚠ THE UNIT IS TIME, NOT A COUNT. A chunk of 「1,000 polygons」 is 3 ms of one dataset and
       40 s of another — the number that matters is how long the thread has been held, and one frame
       at 60 Hz is what the renderer needs to stay alive. So elapsed milliseconds decide, and there is
       no per-dataset count to tune.
       ⚠ IT IS NOT A WORKER, AND #R752 DID NOT MAKE IT ONE. The kernels this file calls
       (js/gis-geometry.js's sweep-line, the registry, the geodesy) all live on this thread; moving
       the loop alone would leave every call it makes behind. What a Worker adds is parallelism; what
       this adds is a thread that answers the reader. js/gis-worker.js now exists and takes PURE
       ARITHMETIC over numeric arrays off this thread — the pixel loops, where there is no registry
       and no geodesy to leave behind. The vector runners below still yield rather than parallelise,
       and that is the honest division rather than a half-finished port. */
    const FRAME_MS = 16;
    function nowMs() { try { if (typeof performance !== 'undefined' && performance && performance.now) return performance.now(); } catch (_) { } return Date.now(); }

    function makeCtx(opts) {
      const o = opts || {};
      const sig = o.signal || null;
      const onp = (typeof o.onProgress === 'function') ? o.onProgress : null;
      let last = nowMs(), done = 0;
      return {
        aborted: () => !!(sig && sig.aborted),
        done: () => done,
        /* (#R752) ⚠ CARRIED, NOT RE-READ FROM `opts`. A runner that delegates to a kernel with its
           own loop (js/gis-warp.js walks the output pixels; js/gis-raster.js walks the rows) must
           hand that kernel the SAME signal and the same progress sink, or the reader's cancel button
           stops working the moment the work moves one call deeper — which is the defect
           [[intmap-sync-loop-cannot-be-cancelled]] records, one level down. */
        signal: sig,
        onProgress: onp,
        /* true = keep going, false = the reader asked to stop. */
        async tick(units, total) {
          done += (typeof units === 'number' && isFinite(units)) ? units : 1;
          if (sig && sig.aborted) return false;
          const t = nowMs();
          if (t - last < FRAME_MS) return true;
          last = t;
          if (onp) { try { onp({ done: done, total: (typeof total === 'number' ? total : null) }); } catch (_) { } }
          await new Promise((res) => setTimeout(res, 0));
          return !(sig && sig.aborted);
        },
      };
    }

    /* ── what the geometry kernel could not compute (#R743) ─────────────────────────────────────
       ⚠ EVERY RUNNER BELOW USED TO READ A FAILED COMPUTATION AS AN ABSENT ROW. js/gis-geometry.js
       answered `null` for 「交わらなかった」 and for 「クリッパが例外を投げた」 alike, and the eight
       runners that call it all said `continue`. So a run that lost rows to a throwing sweep-line
       came back as an ordinary `{ ok: true }` with a smaller answer, and NOTHING in the result said
       so: the file already counts what it drops for six other reasons (`_statSkipped`, `dropped`,
       `undated`, `cut`, `nodata`, `partial`), and the geometry was the one cause with no column.

       The ledger is that column. `ok(r)` is the only way a runner reads an attempt: it answers
       whether there is a result to use and REMEMBERS the ones there were not. Two rules then hold
       for every op at once, which is why they live here and not in eight places:

         · a run that lost part of its answer reports the loss in `stats` — js/gis-panel.js prints
           whatever an op measured without knowing what any of it means, so this reaches the reader
           the day it is added, in every language, with no per-op sentence to write;
         · a run that computed NOTHING is a refusal by name, not an empty success. 「0 件でした」 and
           「0 件しか計算できませんでした」 are the two answers a reader cannot tell apart, and only
           one of them is about their data. */
    function makeGeoLedger() {
      let failed = 0, why = null, detail = null;
      return {
        ok(r) {
          if (r && r.ok) return true;
          failed++;
          if (why == null) { why = (r && r.why) || 'geometry-failed'; detail = (r && r.detail) || null; }
          return false;
        },
        failed: () => failed,
        why: () => why,
        detail: () => detail,
      };
    }

    function withGeoStats(res, led, extra) {
      const more = extra || null;
      if (!led.failed()) {
        if (!more) return res;
        res.stats = Object.assign({}, res.stats || {}, more);
        return res;
      }
      if (res.chunked ? !res.chunked.count : (!res.features || !res.features.length)) {
        return fail('geometry-failed', { failed: led.failed(), why: led.why(), detail: led.detail() });
      }
      res.stats = Object.assign({}, res.stats || {}, more || {}, { geometryFailed: led.failed(), geometryWhy: led.why() });
      return res;
    }

    /* ── the spatial index, where it changes the exponent (#R735) ───────────────────────────────
       `boxesMeet` in this file turns the constant down; it still tests every pair. js/gis-index.js is
       the grid that stops the pairs from being enumerated at all. It is asked for, not required: a
       build without it is slower and answers the same thing, so a missing kernel must not become a
       refusal. ⚠ The FALLBACK IS THE OLD WALK, and both paths hand the same candidate set to the same
       predicate — an index that dropped a true pair would make a count quietly smaller, which is why
       tests/geo-gis-datasets-checks.test.mjs (#R735) measures the two against each other. */
    function candidateSource(members) {
      const IX = indexKernel();
      if (IX && typeof IX.build === 'function' && typeof IX.queryEach === 'function') {
        let ix = null;
        /* ⚠ (#R819) 索引の種別は測ってから選ぶ。js/gis-index.js は項目自身の幅から
           「grid なら always に入る件数」を数え、その割合で一様格子と階層を選ぶ（`auto`）。
           手で「このデータは大きい図形が多い」と書くのが .agents/rules/no-ad-hoc-hardcoding.md の
           禁じる事例ごとの記述で、割合は実データから導かれる。⚠ 選択が変えるのは**候補集合**だけで
           答えではない——下の boxesMeet と、その先の述語が同じ順序で同じ集合に効く。
           種別を建てられなければ既定（一様格子）へ落ちる。 */
        try { ix = IX.build(members, { kind: 'auto' }); } catch (_) { ix = null; }
        if (!ix) { try { ix = IX.build(members); } catch (_) { ix = null; } }
        if (ix) {
          return {
            indexed: true,
            /* ⚠ THE BOX TEST STILL RUNS. The grid answers with a SUPERSET — an item in a cell the
               query touches need not meet the query box — so keeping boxesMeet here is what makes the
               indexed and the unindexed paths hand the predicate the same set, rather than the same
               answer by two different routes. It is the cheap test; the point of the index is that it
               is now asked about tens of items instead of all of them. */
            each: (box, padKm, fn) => {
              /* ⚠ THE BOX IS PADDED ONCE AND BOTH READERS GET THAT BOX (#R743). The index used to be
                 handed { padDeg } and left to grow the box itself, which made the km-to-degree rule
                 exist in two files; js/gis-index.js is wrap-aware and this walk is not, so the two
                 also disagreed about the seam. One padded box, one rule, one seam decision. */
              const q = padBoxKm(box, padKm);
              /* ⚠ (#R819) 箱の判定は索引に**渡す**。走らせる場所は前と同じ（候補を配る点）だが、
                 索引の外で起きていたので「実際に幾何判定した件数」を誰も数えられなかった。渡すと
                 stats().delivered がその実数になる——数え方は 1 か所のまま。 */
              try { IX.queryEach(ix, q, fn, { test: (m) => boxesMeet(q, m.bbox) }); }
              catch (_) { for (const m of members) { if (!boxesMeet(q, m.bbox)) continue; if (fn(m) === false) break; } }
            },
            stats: () => { try { return IX.stats(ix); } catch (_) { return null; } },
          };
        }
      }
      return {
        indexed: false,
        each: (box, padKm, fn) => {
          const q = padBoxKm(box, padKm);
          for (const m of members) { if (!boxesMeet(q, m.bbox)) continue; if (fn(m) === false) break; }
        },
        stats: () => null,
      };
    }

    /* ══ ⚠⚠⚠ (#R783) 集計してよい量なのかを、集計する演算が訊く ═══════════════════════════════════
       js/gis-units.js has known since this round whether a method means anything about a quantity —
       「密度は足せない（面積を掛けてから足せ）」「割合の単純平均は分母で重み付けろ」「区分の平均は
       平均ではない」 — and the two ops that AGGREGATE were not asking. `aggregate` and `zonal` would
       compute the mean of a land-cover code and hand it over as a number.
       ⚠⚠⚠ AND THE HARD PART IS THE OTHER DIRECTION: 「誰も述べていない」 must not become
       「してはいけない」. The kernel answers 'undeclared' for every quantity nobody declared, which is
       every column in this app today — reading that as a refusal would break every existing call and
       would ALSO be wrong, because silence is not a contradiction. So:
         'refused'      → a refusal by name, with the kernel's own remedy (a real contradiction; only
                          reachable once somebody HAS declared the quantity)
         'needs-weight' → the weight is applied where this layer honestly has it, and the answer says
                          so; where it does not, the refusal names the method that does
         'undeclared' / 'unreadable' / 'unasked'
                        → the run is UNCHANGED, and the verdict is recorded rather than silently read
                          as permission ([[intmap-data-must-not-claim-an-author-it-lacks]])
       ⚠ NOTHING THAT DOES NOT DECLARE A QUANTITY CHANGES BY ONE BIT — not a value, not a column, not
       a refusal. MEASURED on this tree: every existing spec that calls `aggregate` or `zonal` passes
       unchanged, because none of them declares one.
       ⚠ THE JUDGEMENT IS NOT MADE HERE. This function ASKS; the verdict, the remedy and the weight
       are the unit kernel's words, carried and not re-decided (the same division js/gis-raster.js
       totalOf states for the three totals). */
    function quantitySpecOf(raw) {
      if (raw == null) return { ok: true, spec: null };
      if (typeof raw === 'object' && !Array.isArray(raw)) return { ok: true, spec: raw };
      /* ⚠ A JSON STRING IS THE SAME DECLARATION. js/gis-panel.js draws a text box for a type it does
         not know, so the reader's road to this parameter is a typed string; refusing that would make
         the parameter reachable from Atlas and unreachable from the screen. A string that is not a
         declaration is refused by name rather than read as silence. */
      if (typeof raw === 'string') {
        const s = raw.trim();
        if (s === '') return { ok: true, spec: null };
        let parsed = null;
        try { parsed = JSON.parse(s); } catch (_) { parsed = null; }
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fail('bad-param', { param: 'quantity', value: s });
        return { ok: true, spec: parsed };
      }
      return fail('bad-param', { param: 'quantity', value: String(raw) });
    }

    /* ⚠⚠ (#R819) 列が自分について述べたこと。The unit has been readable off a field since
       #R759 (unitOfField); the quantity was reaching `bands` and stopping there, so `aggregate`
       could only ever be told what it was measuring by a caller retyping the declaration at every
       step. A raster's band and a vector's column are asked the SAME way, because js/gis-datasets.js
       states that a grid's columns ARE its bands — one picker, and now one reader of what that
       picker points at. */
    function quantityOfField(ds, name) {
      if (name == null) return null;
      const f = ((ds && ds.fields) || []).find((x) => x && String(x.name) === String(name));
      return (f && f.quantity && typeof f.quantity === 'object') ? f.quantity : null;
    }

    /* The quantity this run is about, and WHO said so. ⚠ THE ORDER IS NOT A PREFERENCE — a caller
       who states one is answering about THIS run, and a column's statement is about the column in
       general, so where they differ the caller is the later and more specific statement. (`convert`
       refuses that disagreement instead, and for the reason its note gives: converting FROM a unit
       the column's author did not state would be a claim about somebody else's data. Nothing is
       rewritten here — one spec is judged and the other is left alone.)
       ⚠ 'column' AND 'band' ARE DIFFERENT AUTHORS and both are kept: js/gis-raster.js already
       answers 'caller' / 'band' for the same question about a grid's total, and folding a vector
       column into 'band' would say a grid stated what a table stated. */
    function quantityFor(raw, ds, field) {
      const qs = quantitySpecOf(raw);
      if (!qs.ok) return qs;
      if (qs.spec != null) return { ok: true, spec: qs.spec, from: 'caller' };
      const col = quantityOfField(ds, field);
      if (col != null) return { ok: true, spec: col, from: 'column' };
      return { ok: true, spec: null, from: null };
    }

    function aggregationVerdict(spec, method, over) {
      const UQ = unitKernel();
      /* ⚠ 「訊けなかった」 IS ITS OWN STATE. A build with no unit module cannot say whether the
         aggregation means anything, and answering 'allowed' for it would be this file deciding the
         question it just delegated. */
      if (!UQ || typeof UQ.aggregation !== 'function') return { verdict: 'unasked', why: 'units-unavailable', method: method, over: over };
      let v = null;
      try { v = UQ.aggregation(spec, method, { over: over }); } catch (_) { v = null; }
      return v || { verdict: 'unasked', why: 'units-unavailable', method: method, over: over };
    }

    /* What travels in the answer and in the recipe about the rule that was used. ⚠ null when there
       was nothing to say: a run over an undeclared quantity records the verdict, and a build with no
       unit kernel records that it could not ask — but a caller that declared nothing on a `count`
       gets the same record it always got. */
    function aggregationRecord(agg, spec, weight, from, basis) {
      if (!agg) return null;
      const out = { method: agg.method || null, over: agg.over || null, verdict: agg.verdict || null };
      if (agg.why != null) out.why = String(agg.why);
      if (agg.remedy != null) out.remedy = String(agg.remedy);
      if (weight) out.weight = String(weight);
      /* ⚠ (#R819) 誰が述べたのかは、述べられたことと同じだけ記録に要る。This wrote the literal
         'caller' because the caller was the only thing that COULD state one; now that a column and a
         band can, a record saying 'caller' over a column's statement would name the wrong author
         ([[intmap-data-must-not-claim-an-author-it-lacks]]). With no quantity there is no author, so
         the key stays off the record exactly as before. */
      if (spec != null) out.quantityStatedBy = from ? String(from) : 'caller';
      /* どの面積で重み付けたか（AGG_WEIGHT_BASES）。Only where a weight was actually applied, for the
         reason `weight` itself is conditional: a record stating a basis for an unweighted run
         describes nothing. */
      if (weight && basis) out.weightBasis = String(basis);
      return out;
    }

    function hasField(ds, name) {
      for (const f of (ds.fields || [])) if (f && f.name === name) return true;
      return false;
    }

    /* ── the attribute runners (#R738) ────────────────────────────────────────────────────────── */

    /* ⚠ THE KEY IS TEXT, AND THAT IS THE WHOLE DESIGN. Everything else in this file compares through
       asNumber because everything else is comparing quantities; a join compares IDENTIFIERS, and the
       two rules give different answers for exactly the cells that matter — `"01100"` (札幌市中央区)
       and `"1100"` are one number and two places. #R735 stopped the type rule from calling a
       zero-padded cell a number; this is the reader of that decision. Trimming is the only
       normalisation: whitespace around a cell is a property of the file, not of the code. */
    function joinKey(v) {
      if (v == null) return null;
      const s = String(v).trim();
      return s === '' ? null : s;
    }

    async function runJoin(left, right, params, R, ctx) {
      const lf = params.leftField, rf = params.rightField;
      if (lf == null || String(lf) === '') return fail('missing-param', { param: 'leftField' });
      if (rf == null || String(rf) === '') return fail('missing-param', { param: 'rightField' });
      if (!hasField(left, lf)) return fail('unknown-field', { input: 0, field: String(lf) });
      if (!hasField(right, rf)) return fail('unknown-field', { input: 1, field: String(rf) });

      const wanted = Array.isArray(params.fields) && params.fields.length
        ? params.fields.map((x) => String(x))
        : (right.fields || []).map((f) => f.name).filter((n) => n !== rf);
      for (const n of wanted) if (!hasField(right, n)) return fail('unknown-field', { input: 1, field: n });

      const prefix = (params.prefix == null) ? '' : String(params.prefix);
      /* ⚠ A COLLISION IS REFUSED, NOT RESOLVED. Overwriting the left's own column would destroy data
         the reader still has on screen, and renaming it here would invent a name nothing else knows.
         `prefix` is how the reader answers this, and it is in the declaration so the panel can offer
         it without knowing why. */
      const collide = wanted.filter((n) => hasField(left, prefix + n));
      if (collide.length) return fail('join-column-collision', { columns: collide.slice(0, 8), prefix: prefix || null });

      const dup = params.duplicates === 'first' ? 'first' : 'refuse';
      /* (spatiotemporal-join) 時間も含めて照合する。A key may then repeat on the right — one row per
         period of the SAME unit is what a dated series is — and uniqueness is asked of the rows that
         survive the time condition for ONE left row, not of the whole table. Without a time
         condition the rule is what it always was. */
      const kit = makeTimeKit(left, right, params, R, 'attribute');
      if (!kit.ok) return kit;
      const table = new Map();
      const dupes = [];
      for (const f of right.features()) {
        const p = props(f);
        const k = joinKey(p[rf]);
        if (k == null) continue;
        const entry = { p: p, span: kit.watching || kit.when ? kit.spanB(f) : null };
        if (table.has(k)) {
          if (kit.when) { table.get(k).push(entry); continue; }
          if (dup === 'refuse') { if (dupes.indexOf(k) < 0 && dupes.length < 8) dupes.push(k); continue; }
          continue;
        }
        table.set(k, [entry]);
      }
      if (dup === 'refuse' && dupes.length) return fail('join-right-not-unique', { field: String(rf), keys: dupes });

      const drop = params.unmatched === 'drop';
      const out = [];
      let matched = 0, unmatched = 0, noKey = 0;
      const missSample = [];
      /* (#R764) 左の行数が費用。右は上で 1 度だけ索引にしてある。 */
      const rows = left.features();
      for (let li = 0; li < rows.length; li++) {
        if (ctx && !(await ctx.tick(1, rows.length))) return fail('cancelled', { done: ctx.done(), total: rows.length });
        const f = rows[li];
        const p = props(f);
        const k = joinKey(p[lf]);
        const sa = kit.watching || kit.when ? kit.spanA(f) : null;
        let cands = (k == null) ? null : (table.get(k) || null);
        if (cands && kit.when) cands = cands.filter((c) => kit.admits(sa, c.span));
        if (cands && !cands.length) cands = null;
        if (cands && kit.when && cands.length > 1 && dup === 'refuse') {
          return fail('join-right-not-unique', { field: String(rf), keys: [String(k)], detail: 'several-rows-hold-at-that-time', row: li });
        }
        const hit = cands ? cands[0] : null;
        if (k == null) noKey++;
        if (hit) {
          matched++;
          const merged = Object.assign({}, p);
          for (const n of wanted) { const v = hit.p[n]; if (v !== undefined) merged[prefix + n] = v; }
          if (kit.watching) kit.stamp(merged, kit.pair(sa, hit.span));
          out.push({ type: 'Feature', geometry: f.geometry || null, properties: merged });
        } else {
          unmatched++;
          if (k != null && missSample.length < 5) missSample.push(k);
          if (!drop) out.push(kit.active ? { type: 'Feature', geometry: f.geometry || null, properties: kit.stamp(Object.assign({}, p), kit.own(sa)) } : f);
        }
      }
      /* ⚠ THE COUNTS ARE THE ANSWER, NOT A FOOTNOTE. Two files that write the same municipality code
         differently produce a join that is structurally perfect and empty of information, and the
         only way the reader can see that is to be told how many rows found a partner — with a sample
         of the keys that did not, so the difference (a leading zero, a prefecture prefix) is visible
         rather than inferred. `rightKeys` says how big the lookup actually was. */
      /* ⚠⚠⚠ (#R763) A RENAMED COLUMN IS THE SAME QUANTITY, AND THE STATEMENT ABOUT IT HAS TO FOLLOW.
         fieldStatements below keys the inputs' units BY COLUMN NAME, and this op is the one place in
         the app that changes a column's name: `mass` with 「kg」 on it arrives as `joined_mass` with
         nothing on it. The reader cannot put it back either — a derived record refuses to be declared
         on at all (`edit-would-contradict-recipe`) — so the unit was gone for good after one join.
         ⚠ THE COLLISION CHECK ALREADY KNEW: it tests `prefix + n` eleven lines up. Prefixing was
         understood at one end of this function and not at the other. */
      const renamed = prefix ? wanted.reduce((m, n) => { m[prefix + n] = { from: right.id, name: n }; return m; }, {}) : null;
      return withKit({
        ok: true, features: out, renamed: renamed,
        stats: { matched: matched, unmatched: unmatched, noKey: noKey, rightKeys: table.size, columns: wanted.length, unmatchedSample: missSample },
      }, kit);
    }

    /* (spatiotemporal-join) What a pairing runner hands the registration about time: which part each
       input played (see makeTimeKit), the row-wise axis it wrote if any, what it found worth warning
       about, and its numbers (which also go into the answer's stats). One function, every op. */
    function withKit(res, kit, roles) {
      if (!res || !res.ok || !kit) return res;
      res.validTime = 'intersection';
      res.timeRoles = roles || ['shape', 'attribute'];
      const r = kit.report();
      if (r.timeRows) res.timeRows = r.timeRows;
      if (r.timeWarnings.length) res.timeWarnings = r.timeWarnings;
      if (r.timeStats) res.stats = Object.assign({}, res.stats || {}, { time: r.timeStats });
      return res;
    }

    /* ── the joins (#R783) ──────────────────────────────────────────────────────────────────────
       ⚠ ONE IMPLEMENTATION OF THE THINGS ALL THREE DO. Which columns come over, the name they
       arrive under, the refusal when that name is taken, the `renamed` statement that keeps a
       prefixed column's unit (#R763), what happens to a feature with several partners and to one
       with none — none of that depends on WHAT decided the partners, so it lives here once. Three
       copies would drift the first time one of them was fixed, which is the shape
       .agents/rules/no-ad-hoc-hardcoding.md §2-3 names. */

    /* The right-hand columns and the names they land under, or a refusal. `writes` are the columns
       THIS run invents (a distance, a partner count): a column the reader already has is not
       overwritten, by the same argument `aggregate` refuses `output-column-in-use`. */
    function joinPlan(left, right, params, writes) {
      const wanted = Array.isArray(params.fields) && params.fields.length
        ? params.fields.map((x) => String(x))
        : (right.fields || []).map((f) => f.name);
      for (const n of wanted) if (!hasField(right, n)) return fail('unknown-field', { input: 1, field: n });
      const prefix = (params.prefix == null) ? '' : String(params.prefix);
      /* Same rule as runJoin: a collision is REFUSED, not resolved. Overwriting the left's own
         column would destroy data the reader still has on screen, and renaming it here would
         invent a name nothing else knows. `prefix` is how the reader answers this. */
      const collide = wanted.filter((n) => hasField(left, prefix + n));
      if (collide.length) return fail('join-column-collision', { columns: collide.slice(0, 8), prefix: prefix || null });
      for (const n of (writes || [])) if (hasField(left, n)) return fail('output-column-in-use', { name: n });
      return {
        ok: true, wanted: wanted, prefix: prefix,
        /* (#R763) A renamed column is the same quantity, and the statement about it has to follow —
           fieldStatements keys the inputs' units BY COLUMN NAME, and a prefix is a rename. */
        renamed: prefix ? wanted.reduce((m, n) => { m[prefix + n] = { from: right.id, name: n }; return m; }, {}) : null,
      };
    }

    /* The stated cardinality, or the refusal that names the set. ⚠ NO DEFAULT IS SUPPLIED HERE
       EITHER — a default written in the runner would be the silent choice DECL declined to make. */
    function joinCardinality(params) {
      const v = (params.cardinality == null) ? '' : String(params.cardinality);
      if (!v) return fail('missing-param', { param: 'cardinality', values: JOIN_CARDINALITY });
      if (JOIN_CARDINALITY.indexOf(v) < 0) return fail('bad-param', { param: 'cardinality', value: v, values: JOIN_CARDINALITY });
      return { ok: true, mode: v };
    }

    /* Writes the output rows. `matches` is [{ row, props, extra }] and MUST be in input 1's own row
       order — see the note in runSpatialJoin for why the index's visiting order may not decide
       which partner 'first' means. */
    function joinWriter(plan, mode, drop, countName, kit) {
      const out = [];
      let matched = 0, unmatched = 0, pairs = 0, oneToMany = 0, maxPartners = 0;
      const record = (f, total, sa) => {
        if (!total) {
          unmatched++;
          /* A row with no partner keeps its original cells. */
          if (!drop) out.push(kit && kit.active ? { type: 'Feature', geometry: f.geometry || null, properties: kit.stamp(Object.assign({}, props(f)), kit.own(sa)) } : f);
          return;
        }
        matched++;
        pairs += total;
        maxPartners = Math.max(maxPartners, total);
        if (total > 1) oneToMany++;
      };
      const partner = (f, m, sa, total) => {
        const merged = Object.assign({}, props(f));
        for (const n of plan.wanted) {
          const v = m.props[n];
          if (v !== undefined) merged[plan.prefix + n] = v;
        }
        if (m.extra) Object.assign(merged, m.extra);
        if (countName) merged[countName] = total;
        if (kit && kit.watching) kit.stamp(merged, kit.pair(sa, m.span || null));
        return { type: 'Feature', geometry: f.geometry || null, properties: merged };
      };
      return {
        rows: out,
        record, partner,
        take(f, matches, sa, total = matches.length) {
          record(f, total, sa);
          const n = mode === 'all' ? matches.length : Math.min(matches.length, 1);
          for (let i = 0; i < n; i++) out.push(partner(f, matches[i], sa, total));
        },
        stats: () => ({ matched, unmatched, pairs, oneToMany, maxPartners, columns: plan.wanted.length }),
      };
    }

    const JOIN_COUNT = '_joinPartners';

    /* Join bounds use the same represented edges as the exact predicate. Our index expects
       ordinary min/max boxes, so widen seam-crossing bounds in longitude only. */
    function joinBounds(GG, g) {
      const b = GG.bbox?.(g) || bboxOf(g);
      /* +/-180 spell the same meridian, and a point at either pole has every longitude. */
      return b && (b[0] > b[2] || b[0] <= -180 || b[2] >= 180 || b[1] <= -90 || b[3] >= 90)
        ? [-180, b[1], 180, b[3]] : b;
    }

    function prepareJoinRight(features, offset, GG, kit, timed) {
      const rows = [], entries = [];
      for (let i = 0; i < features.length; i++) {
        const f = features[i], g = f && f.geometry;
        if (!g) continue;
        const row = { slot: rows.length, row: offset + i, geometry: g, props: props(f), span: timed ? kit.spanB(f) : null };
        rows.push(row);
        /* A disconnected multipart footprint should not nominate pairs in the gap. The candidate
           still names the complete feature, and each operation asks its predicate once per row. */
        if (g.type === 'MultiPolygon' && g.coordinates?.length > 1) {
          for (const coordinates of g.coordinates) entries.push({ row, bbox: joinBounds(GG, { type: 'Polygon', coordinates }) });
        } else {
          entries.push({ row, bbox: joinBounds(GG, g) });
        }
      }
      const source = candidateSource(entries);
      const each = (box, pad, visit) => {
        let seen = null;
        if (entries.length > rows.length) seen = new Set();
        source.each(box, pad, (entry) => {
          const row = entry.row;
          if (seen) {
            if (seen.has(row.slot)) return true;
            seen.add(row.slot);
          }
          return visit(row);
        });
      };
      return { rows, geoms: rows.map(row => row.geometry), candidates: { indexed: source.indexed, each, stats: source.stats } };
    }

    function materializedJoinRight(bDs, GG, kit, timed, ctx) {
      let right = ctx.carry?.rightJoinPlan;
      if (!right || right.dataset !== bDs) {
        right = { ...prepareJoinRight(bDs.features(), 0, GG, kit, timed), dataset: bDs };
        if (ctx.carry) ctx.carry.rightJoinPlan = right;
      }
      return right;
    }

    function usesPartitionedJoin(id, right) {
      if (id !== 'spatialJoin' && id !== 'nearestJoin') return false;
      if (typeof right?.chunks === 'function') return true;
      const budget = PACKED?.limits().residentBytes;
      return Number.isFinite(budget) && right.count * JOIN_STAGED_PAIR_BYTES > budget;
    }

    function featureChunks(ds) {
      if (typeof ds.chunksAsync === 'function') return ds.chunksAsync();
      if (typeof ds.chunks === 'function') return ds.chunks();
      return [ds.features()];
    }

    /* The chunk order is part of the source, and every original row occupies a slot in it,
       including rows without a geometry. Candidate partitions own whole geometries, so a shape
       crossing a storage boundary never needs clipping or duplication. */
    async function* partitionedJoinRight(bDs, GG, kit, timed, ctx) {
      let offset = 0;
      const per = Math.max(1, Math.floor((PACKED?.limits().residentBytes ?? Infinity) / JOIN_STAGED_PAIR_BYTES));
      for await (const features of featureChunks(bDs)) {
        for (let lo = 0; lo < features.length; lo += per) {
          if (ctx.signal?.aborted) return;
          yield prepareJoinRight(lo === 0 && features.length <= per ? features : features.slice(lo, lo + per), offset + lo, GG, kit, timed);
        }
        offset += features.length;
      }
    }

    function spatialCandidates(right, box, pad, kit, sa) {
      const rows = [];
      right.candidates.each(box, pad, (other) => {
        if (kit.admits(sa, other.span)) rows.push(other.slot);
        return true;
      });
      rows.sort((a, b) => a - b);
      return rows;
    }

    function spatialMatch(right, slot, distance) {
      const row = right.rows[slot];
      return { row: row.row, props: row.props, span: row.span, extra: distance == null ? null : { _distanceKm: distance } };
    }

    /* Charge each materialized output row for its shells and its geometry (before the packed
       compression). Spill in bounded batches. Report the measured result size independently
       of whether an output needed packing. */
    async function spatialJoinOutput(w, plan) {
      const packed = await loadPacked();
      const limits = packed?.limits();
      const byGeometry = new WeakMap();
      let store = null, seen = 0, positions = 0, largestBatchBytes = 0, pendingBytes = 0, retained = false;
      const bytesPerRow = JOIN_ROW_WORK_BYTES + plan.wanted.length * JOIN_CELL_WORK_BYTES;
      const flush = async () => {
        if (!w.rows.length) return;
        store.addFeatures(w.rows);
        w.rows.length = 0;
        seen = 0;
        largestBatchBytes = Math.max(largestBatchBytes, pendingBytes);
        pendingBytes = 0;
        await store.settle();
      };
      return {
        limit: limits?.residentBytes,
        bytesPerRow,
        async checkpoint() {
          if (!packed) return;
          for (; seen < w.rows.length; seen++) {
            const g = w.rows[seen]?.geometry;
            let n = g && byGeometry.get(g);
            if (g && n == null) { n = positionsIn(g); byGeometry.set(g, n); }
            n ||= 0;
            positions += n;
            pendingBytes += bytesPerRow + n * VALIDATE_BYTES_PER_POSITION;
          }
          if (!store && (positions > limits.chunkAbovePositions || pendingBytes > limits.residentBytes)) store = packed.makeChunkStore();
          if (store && pendingBytes >= Math.min(limits.residentBytes, limits.mapGroupPositions * VALIDATE_BYTES_PER_POSITION)) await flush();
        },
        async result(led, options, kit) {
          if (store) await flush();
          const result = withKit(withGeoStats({ ok: true, features: store ? null : w.rows, ...(store ? { chunked: store } : {}), renamed: plan.renamed },
            led, Object.assign(w.stats(), options, { outputPositions: positions, maxEstimatedOutputBatchBytes: Math.max(largestBatchBytes, pendingBytes) })), kit);
          retained = result.ok;
          return result;
        },
        async dispose() { if (store && !retained) await store.dispose(); },
      };
    }

    async function partitionedSpatialJoin(aDs, bDs, GG, predicate, maxKm, mode, kit, timed, w, led, ctx, output) {
      const rows = aDs.features();
      const batch = rows.map((f) => {
        const g = f?.geometry;
        return { f, g, bbox: g ? joinBounds(GG, g) : null, sa: timed ? kit.spanA(f) : null, matches: [], total: 0 };
      });
      const cancelled = () => fail('cancelled', { done: ctx.done(), total: rows.length });
      const dense = mode === 'all' && Number.isFinite(output.limit) && bDs.count * JOIN_STAGED_PAIR_BYTES > output.limit;
      const stage = dense ? PACKED.makeChunkStore() : null;
      /* The mapped runner gives a dense result one left row at a time. Stage its output while
         counting partners, then stamp the count on each completed chunk. */
      const staged = [];
      let stagedBytes = 0;
      const save = async () => {
        if (!staged.length) return;
        stage.addFeatures(staged);
        staged.length = 0;
        stagedBytes = 0;
        await stage.settle();
      };
      let indexed = false;
      try {
        if (batch.some(entry => entry.g)) for await (const right of partitionedJoinRight(bDs, GG, kit, timed, ctx)) {
          indexed ||= right.candidates.indexed;
          for (const entry of batch) {
            if (!entry.g) continue;
            if (!(await ctx.tick(0, rows.length))) return cancelled();
            const cands = spatialCandidates(right, entry.bbox, maxKm, kit, entry.sa);
            const r = GG.relateBlock(right.geoms, [entry.g], [cands], predicate, maxKm);
            for (let k = 0; k < r.failed; k++) led.ok({ ok: false, why: r.why, detail: r.detail });
            const hits = r.hits[0];
            entry.total += hits.length;
            const take = mode === 'all' ? hits.length : Math.min(hits.length, entry.matches.length ? 0 : 1);
            const bytesPerRow = stage ? output.bytesPerRow + positionsIn(entry.g) * VALIDATE_BYTES_PER_POSITION : 0;
            for (let j = 0; j < take; j++) {
              const match = spatialMatch(right, hits[j], r.dist?.[0]?.[j]);
              if (!stage) entry.matches.push(match);
              else {
                staged.push(w.partner(entry.f, match, entry.sa, 0));
                stagedBytes += bytesPerRow;
                if (stagedBytes >= output.limit) await save();
              }
            }
          }
        }
        for (let i = 0; i < batch.length; i++) {
          if (!(await ctx.tick(1, rows.length))) return cancelled();
          const { f, sa, matches, total } = batch[i];
          if (mode === 'refuse' && total > 1) return fail('join-one-to-many', { input: 0, row: i, partners: total, cardinality: JOIN_CARDINALITY });
          w.record(f, total, sa);
          if (stage && total) {
            await save();
            for (let c = 0; c < stage.chunkCount; c++) {
              const chunk = await stage.chunkAsync(c);
              for (const row of chunk) {
                row.properties[JOIN_COUNT] = total;
                w.rows.push(row);
                await output.checkpoint();
                if (!(await ctx.tick(0, rows.length))) return cancelled();
              }
            }
          } else {
            for (const match of matches) {
              w.rows.push(w.partner(f, match, sa, total));
              await output.checkpoint();
              if (!(await ctx.tick(0, rows.length))) return cancelled();
            }
            if (!matches.length) await output.checkpoint();
          }
        }
        return { ok: true, indexed };
      } finally { if (stage) await stage.dispose(); }
    }

    async function runSpatialJoin(aDs, bDs, params, R, ctx) {
      const GG = geometry();
      const predicate = (params.predicate == null || String(params.predicate) === '') ? 'intersects' : String(params.predicate);
      if (JOIN_PREDICATES.indexOf(predicate) < 0) return fail('bad-param', { param: 'predicate', value: predicate, values: JOIN_PREDICATES });
      let maxKm = null;
      if (predicate === 'nearer-than') {
        maxKm = R.asNumber(params.maxKm);
        if (maxKm == null) return fail('missing-param', { param: 'maxKm' });
        if (!(maxKm >= 0)) return fail('bad-param', { param: 'maxKm', value: params.maxKm });
      }
      const card = joinCardinality(params);
      if (!card.ok) return card;
      const writes = (predicate === 'nearer-than') ? [JOIN_COUNT, '_distanceKm'] : [JOIN_COUNT];
      const plan = joinPlan(aDs, bDs, params, writes);
      if (!plan.ok) return plan;
      /* (spatiotemporal-join) 場所も時間も含めて照合する。 */
      const kit = makeTimeKit(aDs, bDs, params, R, 'attribute');
      if (!kit.ok) return kit;
      const timed = kit.watching || !!kit.when;

      const led = makeGeoLedger();
      const w = joinWriter(plan, card.mode, params.unmatched === 'drop', JOIN_COUNT, kit);
      const output = await spatialJoinOutput(w, plan);
      try {
        return await runSpatialJoinOutput(aDs, bDs, GG, predicate, maxKm, card, kit, timed, w, led, ctx, output);
      } finally { await output.dispose(); }
    }

    async function runSpatialJoinOutput(aDs, bDs, GG, predicate, maxKm, card, kit, timed, w, led, ctx, output) {
      const model = predicate === 'nearer-than' && GG.distanceAccuracy ? { distanceAccuracy: GG.distanceAccuracy() } : {};
      if (usesPartitionedJoin('spatialJoin', bDs)) {
        if (!bDs.withGeometry) return fail('no-features', { input: 1 });
        const r = await partitionedSpatialJoin(aDs, bDs, GG, predicate, maxKm, card.mode, kit, timed, w, led, ctx, output);
        if (!r.ok) return r;
        return output.result(led, { predicate, cardinality: card.mode, indexed: r.indexed, partitionedRight: true, ...model }, kit);
      }
      const right = materializedJoinRight(bDs, GG, kit, timed, ctx);
      const { rows: others, geoms: rightGeoms, candidates: cand } = right;
      if (!others.length) return fail('no-features', { input: 1 });

      const pad = (predicate === 'nearer-than') ? maxKm : 0;
      const rows = aDs.features();
      /* One row's partners → the output. ⚠ THE ORDER OF THE PARTNERS IS INPUT 1'S, NOT THE INDEX'S: candidateSource
         hands candidates over in the order its grid happens to hold them, and the unindexed fallback in row order, so
         'first' would have meant two different partners depending on whether js/gis-index.js was mounted and a saved
         recipe would replay to a different answer. The candidates are therefore sorted by the row they came from
         BEFORE they are asked, and the hits come back in that order — that is what makes 「最初の一致」 a statement
         about the reader's data instead of about the index. */
      const emit = async (li, f, hitRows, dists, sa) => {
        const count = hitRows.length;
        if (card.mode === 'refuse' && count > 1) return fail('join-one-to-many', { input: 0, row: li, partners: count, cardinality: JOIN_CARDINALITY });
        const span = card.mode === 'all' ? count : Math.min(1, count);
        w.record(f, count, sa);
        for (let k = 0; k < span; k++) {
          w.rows.push(w.partner(f, spatialMatch(right, hitRows[k], dists?.[k]), sa, count));
          await output.checkpoint();
          if (!(await ctx.tick(0, rows.length))) return fail('cancelled', { done: ctx.done(), total: rows.length });
        }
        if (!span) await output.checkpoint();
        return null;
      };
      const ledgerOf = (res) => { for (let k = 0; k < res.failed; k++) led.ok({ ok: false, why: res.why, detail: res.detail }); };
      /* The time condition first (the cheaper question): a pair that did not hold at the same time is not a candidate whatever the geometry says. */
      const candsOf = (g, sa) => spatialCandidates(right, joinBounds(GG, g), pad, kit, sa);
      const N = rows.length;
      let li = 0, carriedRows = 0, carriedBlocks = 0, fellBack = 0, maxWorkerCandidates = 0, maxWorkerBlockBytes = 0, note = 'not-used: this thread';
      const inlineRow = (i) => {
        const f = rows[i], g = f && f.geometry, sa = timed ? kit.spanA(f) : null;
        /* A row that states no place cannot stand in a spatial relation to anything. It has no partner — which is a different fact from 「探したが無かった」 and is counted as such. */
        if (!g) { w.take(f, [], sa); return output.checkpoint().then(() => null); }
        const r = GG.relateBlock(rightGeoms, [g], [candsOf(g, sa)], predicate, maxKm);
        ledgerOf(r);
        return emit(i, f, r.hits[0], r.dist ? r.dist[0] : null, sa);
      };
      /* ⚠ MEASURED, NOT GUESSED: the first rows are asked on this thread and timed, and a thread is only started when
         what is left would take longer than starting it (JOIN_CARRY_FLOOR_MS). A short join never pays for a thread. */
      const t0 = nowMs();
      const probe = ctx.forceSpatialWorker ? 0 : Math.min(N, JOIN_PROBE_ROWS);
      for (; li < probe; li++) {
        if (!(await ctx.tick(1, N))) return fail('cancelled', { done: ctx.done(), total: N });
        const bad = await inlineRow(li); if (bad) return bad;
      }
      const probeMs = nowMs() - t0;
      const projected = probe ? (probeMs / probe) * (N - li) : 0;
      const W = workerKernel();
      const floorMs = joinFloorMs();
      let carry = null;
      if (li < N && (ctx.forceSpatialWorker || projected >= floorMs)) {
        carry = await joinCarrier(W, ctx, bDs, rightGeoms);
        if (!carry.ok) note = 'not-used: ' + carry.reason;
      } else if (li < N) note = 'not-used: this thread (projected ' + Math.round(projected) + ' ms < ' + floorMs + ')';
      if (li < N && carry && carry.ok) {
        const pool = carry.pool;
        const stop = new AbortController();
        const cancel = () => stop.abort();
        if (ctx && ctx.signal) {
          if (ctx.signal.aborted) { if (carry.own) pool.close(); return fail('cancelled', { done: ctx.done(), total: N }); }
          ctx.signal.addEventListener('abort', cancel, { once: true });
        }
        const inflight = [];
        let cancelled = false, bad = null;
        /* The oldest block is finished and written FIRST, so the output order is the input's whatever order the lanes answered in. */
        const settleOldest = async () => {
          const b = inflight.shift();
          const res = await b.promise;
          let got = null;
          if (res && res.ok && res.relate && Array.isArray(res.relate.hits) && res.relate.hits.length === b.to - b.from) got = res.relate;
          else if (res && res.why === 'aborted') { cancelled = true; return; }
          if (!got) { fellBack++; got = GG.relateBlock(rightGeoms, b.gs, b.cands, predicate, maxKm); }   /* the same kernel, on this thread: the answer is the same one */
          else carriedBlocks++;
          ledgerOf(got);
          for (let k = 0; k < b.to - b.from; k++) {
            const i = b.from + k, f = rows[i];
            if (!b.gs[k]) { w.take(f, [], b.sas[k]); await output.checkpoint(); continue; }
            const e = await emit(i, f, got.hits[k], got.dist ? got.dist[k] : null, b.sas[k]);
            if (e) { bad = e; return; }
          }
        };
        /* Reserve for the actual candidate pairs and likely result cells, in addition to the
           left geometries. A row too large for one message stays on this thread. */
        let capBytes = Math.min(carry.bytesPerLane, 200000 * VALIDATE_BYTES_PER_POSITION);
        try {
          let tot = 0; for (let i = li; i < N; i++) tot += positionsIn(rows[i]?.geometry);
          const plan2 = W.planBlocks({ units: Math.max(1, tot), bytesPerUnit: VALIDATE_BYTES_PER_POSITION, inFlight: carry.lanes });
          if (plan2?.ok) capBytes = Math.min(capBytes, Math.floor(plan2.plan.budgetBytes / plan2.plan.inFlight));
        } catch (_) { }
        const bytesPerPair = JOIN_PAIR_WORK_BYTES + (card.mode === 'all' ? JOIN_ROW_WORK_BYTES : 0);
        const lanes = carry.lanes;
        let pending = null;
        while (li < N && !cancelled && !bad) {
          const from = li, gs = [], cands = [], sas = [];
          let bytes = 0, candidateCount = 0;
          while (li < N && gs.length < JOIN_BLOCK_MAX_ROWS) {
            if (!pending) {
              if (!(await ctx.tick(1, N))) { cancelled = true; break; }
              const g = rows[li]?.geometry || null, sa = timed ? kit.spanA(rows[li]) : null;
              const list = g ? candsOf(g, sa) : [];
              const positions = positionsIn(g);
              const outputCount = card.mode === 'all' ? Math.max(1, list.length) : 1;
              pending = { g, sa, list, bytes: list.length * bytesPerPair + (1 + outputCount) * positions * VALIDATE_BYTES_PER_POSITION + JOIN_ROW_WORK_BYTES };
            }
            if (bytes + pending.bytes > capBytes) break;
            gs.push(pending.g); sas.push(pending.sa); cands.push(pending.list);
            bytes += pending.bytes; candidateCount += pending.list.length;
            pending = null; li++;
          }
          if (cancelled) break;
          if (gs.length) {
            const job = carry.job(gs, cands, predicate, maxKm);
            maxWorkerBlockBytes = Math.max(maxWorkerBlockBytes, bytes);
            maxWorkerCandidates = Math.max(maxWorkerCandidates, candidateCount);
            carriedRows += gs.length;
            inflight.push({ from, to: li, gs, cands, sas, promise: pool.relate(job, stop.signal) });
            while (inflight.length >= lanes && !cancelled && !bad) await settleOldest();
          } else {
            /* Finish earlier messages before this row so both output and refusal order stay exact. */
            while (inflight.length && !cancelled && !bad) await settleOldest();
            if (cancelled || bad) break;
            const { g, sa, list } = pending;
            const hits = [], dists = predicate === 'nearer-than' ? [] : null;
            const per = Math.max(1, Math.floor(capBytes / bytesPerPair));
            for (let j = 0; j < list.length; j += per) {
              if (!(await ctx.tick(0, N))) { cancelled = true; break; }
              const r = GG.relateBlock(rightGeoms, [g], [list.slice(j, j + per)], predicate, maxKm);
              ledgerOf(r);
              for (const hit of r.hits[0]) hits.push(hit);
              if (dists) for (const distance of r.dist[0]) dists.push(distance);
            }
            if (cancelled) break;
            bad = await emit(li, rows[li], hits, dists, sa);
            pending = null; li++;
          }
        }
        while (inflight.length && !cancelled && !bad) await settleOldest();
        stop.abort();   /* nothing is in flight any more; a block still running (cancel, refusal) ends with its thread */
        ctx.signal?.removeEventListener('abort', cancel);
        if (carry.own) pool.close();
        if (cancelled) return fail('cancelled', { done: ctx.done(), total: N });
        if (bad) return bad;
        note = 'carried: ' + carriedBlocks + ' blocks on ' + lanes + ' lanes' + (fellBack ? ', ' + fellBack + ' blocks computed here' : '');
      } else {
        for (; li < N; li++) {
          if (!(await ctx.tick(1, N))) return fail('cancelled', { done: ctx.done(), total: N });
          const bad = await inlineRow(li); if (bad) return bad;
        }
      }
      return output.result(led, { predicate, cardinality: card.mode, indexed: cand.indexed, worker: note, carriedRows,
        workerBlocks: carriedBlocks, workerFallbackBlocks: fellBack, maxWorkerCandidates, maxWorkerBlockBytes, ...model }, kit);
    }

    /* ══ (gis-worker-columnar) THE PAIRS OF A SPATIAL JOIN, ON ANOTHER THREAD ═════════════════════════
       MEASURED (node 24, scripts/gis-scale-bench.mjs --worker, 2026-11-20): after the box shortcut a 1,000,000-point
       join still held the thread that draws the map for 97 s, all of it the per-pair predicate (GG.relateBlock — the
       ONE place that rule is written, js/gis-geometry.js). The candidates stay here (the index and the order of the
       partners are this side's), the pairs go: each block ships its left geometries packed (js/gis-packed.js,
       transferred) and the candidate rows as two Int32Arrays, and the right-hand set once per lane.
       ⚠ THE WORKER IS A RUNNER, NOT AN AUTHORITY. A block that comes back malformed or not at all is asked again on
       this thread by the same kernel (never dropped), a cancel ends the thread (a loop in it cannot be asked to stop),
       and the answer is the same whichever thread gave it — tests/gis-worker-columnar-checks.test.mjs holds the two
       against each other.
       ⚠ NOT FOUND, NOT FAKED: no worker mounted, no Worker in the loader, or a join too short to repay a thread each
       leave the loop on this thread, named in `stats.worker`. */
    /* Observed (node 24, 2026-11-20, scripts/gis-scale-bench.mjs --worker): starting a pooled lane and sending the right-hand set costs about half a second (the buffer note beside BUFFER_CARRY_FLOOR measured 508 ms against 494 ms), so a join projected to take less than twice that stays here. Expires with the way a thread is started. */
    const JOIN_CARRY_FLOOR_MS = 1000;
    /* Rows asked on this thread to measure the per-row cost before deciding. Sizing only: it changes where the work runs, never an answer. */
    const JOIN_PROBE_ROWS = 64;
    /* Left rows per block at most, so every lane has a block to work on when the first one is large. Sizing only. */
    const JOIN_BLOCK_MAX_ROWS = 20000;
    /* Per-unit working estimates. A candidate may be present in the JS array, both packed
       payloads, and the returned hit and distance arrays. A row owns its feature/property
       shells and the appended cell slots; the geometry is charged separately. */
    const JOIN_PAIR_WORK_BYTES = 4 * Float64Array.BYTES_PER_ELEMENT + 2 * Int32Array.BYTES_PER_ELEMENT;
    const JOIN_ROW_WORK_BYTES = 16 * Float64Array.BYTES_PER_ELEMENT;
    const JOIN_CELL_WORK_BYTES = 2 * Float64Array.BYTES_PER_ELEMENT;
    const JOIN_STAGED_PAIR_BYTES = JOIN_PAIR_WORK_BYTES + JOIN_ROW_WORK_BYTES;
    let JOIN_KEY = 0;
    /* `globalThis.IntMapGisScale.joinCarryFloorMs` is how a check states a smaller world (js/gis-packed.js limits() does the same for its numbers); nothing in the product sets it. */
    function joinFloorMs() { try { const v = globalThis.IntMapGisScale && globalThis.IntMapGisScale.joinCarryFloorMs; if (typeof v === 'number' && isFinite(v) && v >= 0) return v; } catch (_) { } return JOIN_CARRY_FLOOR_MS; }

    /* → { ok:true, pool, lanes, own, job(gs, cands, predicate, maxKm) } | { ok:false, reason }. The pool belongs to the run when ctx carries a holder (runMapped), so a join of many groups starts its threads once and sends the right-hand set once. */
    async function joinCarrier(W, ctx, bDs, rightGeoms) {
      const no = (reason) => ({ ok: false, reason: reason });
      if (!W) return no('worker-not-mounted');
      if (typeof W.maxConcurrency !== 'function' || typeof W.planBlocks !== 'function') return no('worker-door-invalid');
      if (typeof AbortController !== 'function') return no('stop-handle-unavailable');
      const P = await loadPacked();
      if (!P || typeof P.pack !== 'function') return no('packed-unavailable');
      let mod = null;
      try { mod = await import('../src/gis-buffer-worker-client.js'); } catch (e) { return no('worker-client-unavailable'); }
      if (!mod || typeof mod.bufferPool !== 'function') return no('worker-client-unavailable');
      const holder = (ctx && ctx.carry) || null;
      let h = (holder && holder.pool) ? holder : null;
      if (!h) {
        const budget = typeof W.budgetBytes === 'function' ? W.budgetBytes() : P.limits().residentBytes;
        const rightBytes = rightGeoms.reduce((bytes, g) => bytes + positionsIn(g) * VALIDATE_BYTES_PER_POSITION + JOIN_ROW_WORK_BYTES, 0);
        const maxLanes = Math.max(1, W.maxConcurrency());
        const lanes = Math.min(maxLanes, Math.floor((budget - rightBytes) / Math.max(1, rightBytes)));
        if (lanes < 1 || budget <= (lanes + 1) * rightBytes) return no('right-exceeds-worker-budget');
        const bytesPerLane = Math.floor((budget - (lanes + 1) * rightBytes) / lanes);
        h = { pool: mod.bufferPool(lanes), lanes, bytesPerLane, rightsFor: null, key: null, rights: null };
        if (holder) { Object.assign(holder, h); h = holder; }
      }
      /* The right-hand set is packed once and sent just to the lanes that use it. */
      if (h.rightsFor !== bDs) { h.rightsFor = bDs; h.key = 'r' + (++JOIN_KEY); h.rights = P.pack(rightGeoms); }
      return {
        ok: true, pool: h.pool, lanes: h.lanes, bytesPerLane: h.bytesPerLane, own: !holder,
        job: (gs, cands, predicate, maxKm) => {
          const n = gs.length, candOff = new Int32Array(n + 1);
          let tot = 0; for (let i = 0; i < n; i++) { candOff[i] = tot; tot += cands[i].length; }
          candOff[n] = tot;
          const candIdx = new Int32Array(tot); let at = 0;
          for (let i = 0; i < n; i++) { const c = cands[i]; for (let k = 0; k < c.length; k++) candIdx[at++] = c[k]; }
          return { rightsKey: h.key, rights: h.rights, lefts: P.pack(gs), candOff: candOff, candIdx: candIdx, predicate: predicate, maxKm: maxKm };
        },
      };
    }

    async function runNearestJoin(aDs, bDs, params, R, ctx) {
      const GG = geometry();
      let maxKm = null;
      if (params.maxKm != null && String(params.maxKm).trim() !== '') {
        maxKm = R.asNumber(params.maxKm);
        if (maxKm == null || !(maxKm > 0)) return fail('bad-param', { param: 'maxKm', value: params.maxKm });
      }
      const idField = (params.idField == null || String(params.idField) === '') ? null : String(params.idField);
      if (idField && !hasField(bDs, idField)) return fail('unknown-field', { input: 1, field: idField });
      const writes = ['_nearestKm', '_nearestRow'].concat(idField ? ['_nearestId'] : []);
      const plan = joinPlan(aDs, bDs, params, writes);
      if (!plan.ok) return plan;
      /* (spatiotemporal-join) 「その時点に有効だったもののうち、最も近いもの」. The condition filters
         the CANDIDATES, so the nearest is the nearest among those that held — not the nearest overall
         with a time test applied afterwards (which would hand back no partner whenever the closest
         thing had ended). */
      const kit = makeTimeKit(aDs, bDs, params, R, 'attribute');
      if (!kit.ok) return kit;
      const timed = kit.watching || !!kit.when;

      const partitioned = usesPartitionedJoin('nearestJoin', bDs);
      const materialized = partitioned ? null : materializedJoinRight(bDs, GG, kit, timed, ctx);
      if (!(partitioned ? bDs.withGeometry : materialized.rows.length)) return fail('no-features', { input: 1 });

      /* Without an explicit cap the farthest comparable points are antipodes. The first radius
         comes from the index's measured cell size; a linear scan asks the full cap once. */
      const Rk = earthKm(), halfWay = Math.PI * Rk;
      const cap = maxKm == null ? halfWay : Math.min(maxKm, halfWay);
      const kmPerDeg = Math.PI * Rk / 180;
      const seedOf = (cand) => {
        const deg = cand.stats()?.cellDeg;
        const km = deg * kmPerDeg;
        return km > 0 && km < cap ? km : cap;
      };
      const seed = materialized ? seedOf(materialized.candidates) : null;
      let indexed = materialized?.candidates.indexed || false;

      const led = makeGeoLedger();
      const w = joinWriter(plan, 'first', params.unmatched === 'drop', null, kit);
      const rows = aDs.features();
      let ties = 0, passes = 0, capped = 0, distanceEvaluations = 0;
      const compare = (entry, cand, seedKm) => {
        const { g, gb, sa } = entry;
        const visited = new Set();
        let radius = entry.best == null ? seedKm : entry.best;
        /* A padded box is conservative. Once it has grown to the best distance all nearer
           candidates and ties have been covered. Keep the best and skip already visited rows
           between passes, including candidates that were undated or geometrically unusable. */
        for (;;) {
          passes++;
          cand.each(gb, radius, (o) => {
            if (visited.has(o.slot)) return true;
            visited.add(o.slot);
            if (!kit.admits(sa, o.span)) return true;
            distanceEvaluations++;
            const r = GG.attempt.distanceKm(g, o.geometry);
            if (!r.ok) {
              if (r.why !== 'no-comparable-parts') led.ok(r);
              return true;
            }
            const d = r.value;
            if (d == null || (maxKm != null && d > maxKm)) return true;
            if (entry.best == null || d < entry.best) { entry.best = d; entry.item = o; entry.tie = 1; return true; }
            if (d === entry.best) { entry.tie++; if (o.row < entry.item.row) entry.item = o; }
            return true;
          });
          if (entry.best != null && entry.best <= radius) break;
          if (radius >= cap) break;
          radius = entry.best != null ? Math.min(entry.best, cap) : Math.min(radius * 4, cap);
        }
      };
      const entryOf = (f) => ({
        g: f?.geometry, gb: joinBounds(GG, f?.geometry), sa: timed ? kit.spanA(f) : null, best: null, item: null, tie: 0,
      });
      const write = (f, { sa, best, item, tie }) => {
        if (!item) { w.take(f, [], sa); return; }
        if (tie > 1) ties++;
        const extra = { _nearestKm: best, _nearestRow: item.row };
        if (idField) extra._nearestId = item.props[idField];
        w.take(f, [{ row: item.row, props: item.props, span: item.span, extra }], sa);
      };
      const cancel = () => fail('cancelled', { done: ctx.done(), total: rows.length });
      if (partitioned) {
        const batch = rows.map(entryOf);
        for await (const { candidates: cand } of partitionedJoinRight(bDs, GG, kit, timed, ctx)) {
          indexed ||= cand.indexed;
          const seedKm = seedOf(cand);
          for (const entry of batch) {
            if (!(await ctx.tick(0, rows.length))) return cancel();
            if (entry.g) compare(entry, cand, seedKm);
          }
        }
        if (ctx.signal?.aborted) return cancel();
        for (let i = 0; i < rows.length; i++) {
          if (!(await ctx.tick(1, rows.length))) return cancel();
          const entry = batch[i];
          if (entry.g && entry.best == null) capped++;
          write(rows[i], entry);
        }
      } else {
        for (const f of rows) {
          if (!(await ctx.tick(1, rows.length))) return cancel();
          const entry = entryOf(f);
          if (entry.g) {
            compare(entry, materialized.candidates, seed);
            if (entry.best == null) capped++;
          }
          write(f, entry);
        }
      }
      return withKit(withGeoStats({ ok: true, features: w.rows, renamed: plan.renamed }, led,
        Object.assign(w.stats(), {
          ties: ties, passes: passes, searchedToLimit: capped, distanceEvaluations,
          indexed, seedKm: seed, capKm: cap, distanceAccuracy: GG.distanceAccuracy?.(), ...(partitioned ? { partitionedRight: true } : {}),
        })), kit);
    }

    /* Planar area in degree² of an areal geometry AS WRITTEN — outer minus holes. ⚠ NOT AN AREA ON
       THE EARTH (areaKm2 is that); it is read only to reconcile pieces of one cut against the whole,
       which is a planar question about the kernel's own plane: shoelace is exactly additive over a
       cut, which no formula over a subdivided spherical edge is. Rings from js/gis-geometry.js arrive
       already cut into [−180,180], so there is no seam to unwrap here. */
    function planarDeg2(g) {
      const ring = (r) => { const pts = ringPositions(r); let a = 0; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1]; return Math.abs(a / 2); };
      let a = 0;
      for (const p of polygonsOf(g)) { if (!p.length) continue; let x = ring(p[0]); for (let h = 1; h < p.length; h++) x -= ring(p[h]); a += x; }
      return a;
    }

    /* ══ (voronoi) 最寄り圏と、いちばん遠い場所 ═════════════════════════════════════════════════
       One row per site of input 0 whose nearest-site region meets the window (input 1): the region
       cut to the window, the site's own columns, and where in it the farthest point from the site
       is. The arithmetic is js/gis-voronoi.js's; this runner decides what a ROW is and measures.
         · ⚠ TWO ROWS AT ONE POSITION ARE ONE SITE, and the region goes to the lower row — the rule
           nearestJoin already states for a tie. The other rows are counted (`coincidentRows`)
           rather than given an empty region, which would read as 「誰にとっても最寄りではない」.
         · A MultiPoint row is several sites with one identity: its region is the union of theirs,
           and its farthest point is the farthest over each part from that part's own position.
         · ⚠ A REGION THAT CONTAINS A POLE IS NOT REJOINED ACROSS THE 0°/180° PLANE. The kernel hands
           a cell over as octant pieces; within one half of the longitudes they rejoin into a ring
           at most 180° wide, but the two halves of a polar region would rejoin into a ring as wide
           as the world, which js/gis-geometry.js refuses by name (`geometry-wraps-world`). They
           travel as the two parts of one MultiPolygon instead, which is the same ground.
         · The farthest point is SEARCHED, not sampled: `_farthestKm` is the distance from
           (`_farthestLng`, `_farthestLat`) to its NEAREST site (the region's own or a neighbour's —
           a drawn border stands within the sphere's own error of the true one), and
           stats.farthestBoundKm is the proof that nothing in the window is farther (§2.9). */
    async function runVoronoi(siteDs, winDs, ctx) {
      const GG = geometry(), VK = voronoiKernel();
      const Rk = earthKm();
      const writes = ['_siteRow', '_areaKm2', '_farthestKm', '_farthestLng', '_farthestLat'];
      for (const name of writes) if (hasField(siteDs, name)) return fail('output-column-in-use', { input: 0, name: name });

      /* distinct positions, each owned by the lowest row that names it */
      const rows = siteDs.features();
      const keyOf = (p) => {
        const lat = p[1];
        /* every longitude names the same point at a pole */
        /* a longitude already in range is kept to the bit — the modular form moves -3.1 to -3.0999999999999943 */
        const lng = (Math.abs(lat) >= 90) ? 0 : (p[0] >= -180 && p[0] < 180) ? p[0] : ((((p[0] + 180) % 360) + 360) % 360) - 180;
        return { key: lng + ',' + lat, pos: [lng, lat] };
      };
      const at = new Map(), positions = [], owner = [];
      let coincident = 0, unplaced = 0;
      for (let r = 0; r < rows.length; r++) {
        const pts = GG.pointsOf(rows[r] && rows[r].geometry);
        if (!pts.length) { unplaced++; continue; }
        let shared = false;
        for (const p of pts) {
          if (!(Math.abs(p[1]) <= 90)) continue;
          const k = keyOf(p);
          if (at.has(k.key)) { if (owner[at.get(k.key)] !== r) shared = true; continue; }
          at.set(k.key, positions.length); positions.push(k.pos); owner.push(r);
        }
        if (shared) coincident++;
      }
      if (!positions.length) return fail('no-features', { input: 0 });
      const wins = windowsOf(winDs);
      if (!wins.length) return fail('no-overlay-polygons', { input: 1 });

      /* one tick per site in each of the three walks: the hull, the cells, and the cut to the window */
      const total = positions.length * 3;
      const built = await VK.cells(positions, { earthKm: Rk, tick: () => ctx.tick(1, total) });
      if (!built.ok) return fail(built.why === 'cancelled' ? 'cancelled' : 'geometry-failed', { done: ctx.done(), total: total, why: built.why });

      const cand = candidateSource(wins);
      const led = makeGeoLedger();
      const perRow = new Map();
      /* planar area of what each window received, summed over every piece of every cell — see the
         reconciliation after the loop */
      const got = new Map();
      let outside = 0, borderTol = 0;
      for (let u = 0; u < positions.length; u++) {
        if (!(await ctx.tick(1, total))) return fail('cancelled', { done: ctx.done(), total: total });
        const cell = built.cells[u];
        if (!cell || !cell.ok) { led.ok({ ok: false, why: 'geometry-failed', detail: { position: positions[u], why: cell && cell.why } }); continue; }
        const site = positions[u];
        /* The cell lies in the cap of radius `radiusKm` around its site, so a window farther than that
           cannot meet it — the index pads the site's box by exactly that many km (padBoxKm). */
        const near = [];
        cand.each([site[0], site[1], site[0], site[1]], cell.radiusKm, (w) => { near.push(w); return true; });
        const parts = [];
        for (const pc of cell.pieces) {
          const piece = { type: 'Polygon', coordinates: [pc.ring] };
          const pb = bboxOf(piece);
          for (const w of near) {
            if (!boxesMeet(pb, w.bbox)) continue;
            const r = GG.attempt.intersection(piece, w.geometry);
            if (!led.ok(r)) continue;
            if (r.geometry) { parts.push({ geometry: r.geometry, half: pc.half }); got.set(w, (got.get(w) || 0) + planarDeg2(r.geometry)); }
          }
        }
        if (!parts.length) { outside++; continue; }
        if (cell.edgeTolKm > borderTol) borderTol = cell.edgeTolKm;
        const rings = [];
        for (const pt of parts) for (const poly of polygonsOf(pt.geometry)) for (const ring of poly) rings.push(ring);
        const far = VK.farthest(site, rings, Rk, (p) => parts.some((pt) => GG.pointInGeometry(p, pt.geometry)),
          (cell.neighbours || []).map((j) => positions[j]), cell.edgeTolKm);
        if (!far) led.ok({ ok: false, why: 'geometry-failed', detail: { position: site, stage: 'farthest' } });
        const r = owner[u];
        if (!perRow.has(r)) perRow.set(r, { parts: [], polar: false, far: null });
        const acc = perRow.get(r);
        for (const pt of parts) acc.parts.push(pt);
        if (cell.polar) acc.polar = true;
        if (far && (!acc.far || far.km > acc.far.km)) acc.far = far;
      }

      /* ⚠⚠⚠ THE CELLS TILE THE SPHERE, SO WHAT THE WINDOWS RECEIVED MUST ADD UP TO THE WINDOWS. Every
         way ground could go missing above was a named failure — except one: an intersection that
         「succeeded」 with nothing in it. MEASURED: the window box(−180,−10,180,10) with sites at
         0°, 120°, −120° came back ok:true, 0 rows, sitesOutsideWindow:3, because the geometry kernel
         read the −180 → 180 edge as the seam and folded the band to a line (fixed there, see
         unwrapRingR in js/gis-geometry.js). Nothing here could tell 「ここには誰の圏も無い」 from
         「計算できなかった」 — and on a sphere the first is impossible. So each window's share is
         reconciled: the PLANAR area of its pieces (exactly additive over a cut, which a spherical
         formula over subdivided edges is not — measured 0.2% apart on an Antarctic ring that the
         pieces covered with no gap) against the planar area of the window as the same kernel draws
         it (union of the window alone: the same seam cut and pole clamp the pieces went through).
         TOLERANCE, observed: over 60 random runs (1–40 sites, boxes, seam-crossing boxes, bands) the
         worst relative difference was 7.6e-15 — float64 rounding over the pieces. 1e-9 stands five
         orders above that and is what is allowed; it expires if the cell kernel ever stops tiling
         exactly (a drawn border that leaves gaps would need its own allowance from edgeTolKm). */
      const TILE_REL_TOL = 1e-9;
      let windowsShort = 0;
      for (const w of wins) {
        const whole = GG.attempt.union([w.geometry]);
        if (!led.ok(whole)) continue;
        const want = planarDeg2(whole.geometry), have = got.get(w) || 0;
        if (!(want > 0)) continue;
        if (Math.abs(have - want) > TILE_REL_TOL * want) {
          windowsShort++;
          led.ok({ ok: false, why: 'geometry-failed', detail: { stage: 'window-coverage', window: w.id, windowDeg2: want, coveredDeg2: have } });
        }
      }

      /* ⚠ THE FARTHEST PLACE IS FOLDED BEFORE ANY ROW IS ASSEMBLED, and the proof is withdrawn when
         ground is missing. A row whose pieces could not be rejoined still MEASURED its region, and
         dropping it here dropped its farthest point with it — so a window whose farthest place lay in
         that region answered with a smaller `farthestKm` and a bound «proving» nothing was farther.
         Every way the window's ground can go uncomputed (a cell the kernel could not build, a cut to
         the window that failed, a region not measured, a rejoin that failed) is counted in `led`,
         and any of them leaves `farthestBoundKm` null: the farthest place FOUND is still reported,
         but nobody can say what lies in the ground that was not computed. The same count makes the
         record's coverage `partial` (inheritCoverage reads `geometryFailed`). */
      let best = null, bestRow = null, boundKm = 0;
      for (const r of Array.from(perRow.keys()).sort((a, b) => a - b)) {
        const far = perRow.get(r).far;
        if (far && (!best || far.km > best.km)) { best = far; bestRow = r; }
        if (far && far.boundKm > boundKm) boundKm = far.boundKm;
      }
      const out = [];
      for (const r of Array.from(perRow.keys()).sort((a, b) => a - b)) {
        const acc = perRow.get(r);
        /* Rejoined within each half of the longitudes first (the octant seams at ±90° and the
           equator, and the pieces of several window features); then across the 0° and 180°
           meridians unless the region holds a pole — see the note above this runner. */
        const halves = [];
        let lost = false;
        for (const h of [1, -1]) {
          const gs = acc.parts.filter((pt) => pt.half === h).map((pt) => pt.geometry);
          if (!gs.length) continue;
          if (gs.length === 1) { halves.push(gs[0]); continue; }
          const m = GG.attempt.union(gs);
          if (!led.ok(m)) { lost = true; break; }
          if (m.geometry) halves.push(m.geometry);
        }
        if (lost) continue;
        let geom = null;
        if (halves.length === 1) geom = halves[0];
        else if (acc.polar) {
          const polys = [];
          for (const g of halves) for (const p of polygonsOf(g)) polys.push(p);
          geom = polyGeometry(polys);
        } else if (halves.length > 1) {
          const m = GG.attempt.union(halves);
          if (!led.ok(m)) continue;
          geom = m.geometry;
        }
        if (!geom) { led.ok({ ok: false, why: 'geometry-failed', detail: { row: r, stage: 'rejoin' } }); continue; }
        const far = acc.far;
        out.push({
          type: 'Feature',
          properties: withProps(props(rows[r]), {
            _siteRow: r, _areaKm2: areaKm2(geom),
            _farthestKm: far ? far.km : null,
            _farthestLng: far ? far.at[0] : null,
            _farthestLat: far ? far.at[1] : null,
          }),
          geometry: geom,
        });
      }
      const groundMissing = led.failed() > 0;
      return withGeoStats({ ok: true, features: out }, led, {
        surface: 'sphere',
        sites: positions.length,
        coincidentRows: coincident,
        rowsWithoutPosition: unplaced,
        sitesOutsideWindow: outside,
        windowsNotCovered: windowsShort,
        neighbours: built.method,
        hullOrphans: built.orphans,
        farthestKm: best ? best.km : null,
        farthestLng: best ? best.at[0] : null,
        farthestLat: best ? best.at[1] : null,
        farthestRow: bestRow,
        farthestBoundKm: (best && !groundMissing) ? boundKm : null,
        farthestBoundWhy: groundMissing ? 'regions-not-computed' : null,
        sphereRelError: VK.sphereRelError(),
        borderToleranceKm: borderTol,
      });
    }

    /* ══ (gis-network) つながりとしての網 ═══════════════════════════════════════════════════════
       The graph arithmetic and the rows it makes are js/gis-network.js's (analyse); this runner supplies what only
       this file owns — the registry's features, the geodesy's distance, the clock, and, for a disruption, the two
       geometry questions a zone needs (does an edge touch it, is a node inside it), asked through the SAME
       geometry kernel and the SAME candidate index every other overlay uses.
         · ⚠ A zone question the geometry kernel could not answer is NOT 「触れていない」: it is counted
           (zoneUndecided) and recorded in the ledger, so the run reports partial ground instead of a calm map.
         · A node-output answer does not inherit a ROW-WISE time axis: its rows are nodes, and the columns the axis
           names are not there (a constant period is a statement about the whole network and is kept). */
    /* a disruption's zone: the two shape questions it needs, asked through the geometry kernel (the one op of the pair that has any) */
    async function runNetworkDisrupt(ds, params, R, ctx) {
      const GG = geometry();
      const led = makeGeoLedger();
      const wins = windowsOf(ds[1]);
      if (!wins.length) return fail('no-overlay-polygons', { input: 1 });
      const cand = candidateSource(wins);
      const zone = {
        hitsEdge: (coords) => {
          const line = { type: 'LineString', coordinates: coords };
          let hit = false, undecided = false;
          cand.each(bboxOf(line), 0, (w) => {
            const r = GG.attempt.intersects(line, w.geometry);
            if (!led.ok(r)) { undecided = true; return true; }
            if (r.value) { hit = true; return false; }
            return true;
          });
          return hit ? true : (undecided ? null : false);
        },
        hasPoint: (pos) => {
          let inside = false;
          cand.each([pos[0], pos[1], pos[0], pos[1]], 0, (w) => { if (GG.pointInGeometry(pos, w.geometry)) { inside = true; return false; } return true; });
          return inside;
        },
      };
      return runNetwork('networkDisrupt', ds, params, R, ctx, { zone: zone, led: led });
    }
    async function runNetwork(kind, ds, params, R, ctx, z) {
      const NK = networkKernel();
      const led = z ? z.led : makeGeoLedger();
      const zone = z ? z.zone : null;
      const geo = geodesy();
      const res = await NK.analyse(kind, {
        features: ds[0].features(), hasField: (n) => hasField(ds[0], n), asNumber: (v) => R.asNumber(v),
        distKm: (a, b) => geo._distKm(a, b), R: earthKm(), tick: (u, t) => ctx.tick(u, t), zone: zone,
      }, params);
      if (!res || !res.ok) {
        if (res && res.why === 'cancelled') return fail('cancelled', { done: ctx.done() });
        return fail((res && res.why) || 'op-unknown', res && res.detail);
      }
      const out = { ok: true, features: res.features };
      if (res.nodeOutput && ds[0].time && ds[0].time.kind !== 'constant') out.validTime = 'none';
      return withGeoStats(out, led, res.stats);
    }

    /* ══ ⚠⚠⚠ (#R783) 半開で読む — その日はどちらのものか ══════════════════════════════════════
       The registry hands a span back as a pair of milliseconds in which `end` is the LAST instant
       the row holds: momentOf reads a bare year as the WHOLE year, so 1889 ends at
       1889-12-31T23:59:59.999. Half-open arithmetic needs the first instant the row does NOT hold,
       and the two readings differ by exactly the case this op exists for — 廃藩置県 is stated as
       1871-08-29 by the 令制国 that ended and by the 県 that began, so 「その日の区域」 has one
       answer under [from, to) and two under [from, to].
         · an INTERVAL whose end cell is a stated instant → that instant is the BOUNDARY: the row
           does not hold at it ('exclusive', the default), or it is the last moment it holds
           ('inclusive')
         · an interval whose end cell is a BARE YEAR → the year names a PERIOD, so the boundary is
           the first instant of the next year under either reading; 「1871 年まで」 includes 1871
       ⚠ WHICH OF THE TWO A CELL IS, IS THE REGISTRY'S ANSWER AND NOT A PARSE OF OUR OWN. momentOf
       returns `year` only when its year rule fired, and this asks it for that one fact — a second
       reader of 「その綴りは年か日付か」 would drift from the one that built the span
       (.agents/rules/no-ad-hoc-hardcoding.md §2-3).
       ⚠ AN AXIS WHOSE END CANNOT BE ASKED IS READ AS INCLUSIVE, AND THE ANSWER SAYS SO. A
       `constant` declaration holds milliseconds that js/gis-datasets.js already normalised and a
       `track` holds an array of fixes; neither has a cell this function can put back through
       momentOf, so the last instant it holds is the last instant it holds, and `stats.endsRead`
       reports how many rows were read each way. Moving a boundary on the strength of a guess is
       what 「述べられていないことを地図が述べる」 looks like in arithmetic. */
    function spanReader(ds, R, endsExclusive) {
      const t = ds && ds.time;
      /* Only an interval STATES an end. An instant is a moment (or a year) and occupies itself; a
         constant and a track hold milliseconds nobody can ask about any more. */
      const endField = (t && t.kind === 'interval' && t.endField) ? t.endField : null;
      let asked = 0, assumed = 0;
      return {
        read(f) {
          const s = R.timeSpan(ds, f);
          if (!s) return null;
          const start = (s.start == null) ? -Infinity : s.start;
          /* An open end means 「まだ続いている」/「終わりを誰も述べていない」 — it reaches every
             window, the reading runTimeWindow already states. */
          if (s.end == null) return { start: start, endEx: Infinity };
          const cell = endField ? props(f)[endField] : undefined;
          const m = (cell === undefined || cell === null) ? null : R.momentOf(cell);
          let endEx;
          if (m && m.year == null) { asked++; endEx = endsExclusive ? s.end : s.end + 1; }
          else { assumed++; endEx = s.end + 1; }
          return { start: start, endEx: endEx };
        },
        stated: () => ({ statedEnd: asked, periodEnd: assumed }),
      };
    }

    /* The moment the READER stated, read half-open. ⚠ 「…まで」 NAMES A PERIOD AND THE WHOLE OF IT
       IS IN: a bare year's exclusive bound is the first instant of the next year, so
       from:1871 to:1871 is the whole of 1871. A stated instant IS the bound, so
       from:'1871-08-29' to:'1871-09-01' does not include 1871-09-01. Returns
       `{ ok:true, span:null }` when the reader stated nothing, which is the case where input 0's
       own axis answers instead. */
    function statedWindow(params, R) {
      const txt = (k) => (params[k] == null || String(params[k]).trim() === '') ? null : String(params[k]).trim();
      const atRaw = txt('at');
      if (atRaw) {
        const m = R.momentOf(atRaw);
        if (!m) return fail('bad-param', { param: 'at', value: atRaw });
        if (txt('from') || txt('to')) return fail('bad-param', { param: 'at', value: atRaw, detail: 'at-with-window' });
        return { ok: true, span: { start: m.start, endEx: m.end + 1 }, stated: 'at' };
      }
      const fromRaw = txt('from'), toRaw = txt('to');
      if (!fromRaw && !toRaw) return { ok: true, span: null, stated: null };
      const fromM = fromRaw ? R.momentOf(fromRaw) : null;
      if (fromRaw && !fromM) return fail('bad-param', { param: 'from', value: fromRaw });
      const toM = toRaw ? R.momentOf(toRaw) : null;
      if (toRaw && !toM) return fail('bad-param', { param: 'to', value: toRaw });
      const start = fromM ? fromM.start : -Infinity;
      const endEx = toM ? ((toM.year != null) ? toM.end + 1 : toM.end) : Infinity;
      if (!(start < endEx)) return fail('bad-param', { param: 'to', value: toRaw });
      return { ok: true, span: { start: start, endEx: endEx }, stated: 'window' };
    }

    /* Half-open, all three of them. `overlaps` is a NECESSARY condition for the other two, which is
       what lets the sweep below prune candidates for every relation with one rule. */
    function timeRelates(relation, a, b) {
      if (relation === 'within') return b.start <= a.start && a.endEx <= b.endEx;
      if (relation === 'contains') return a.start <= b.start && b.endEx <= a.endEx;
      return a.start < b.endEx && b.start < a.endEx;
    }

    /* ══ ⚠⚠⚠ (spatiotemporal-join) 時間の条件と継承は、1 つの規則——op ごとの表ではない ═════════════════
       Until this round only `intersect` / `union` derived their result's period from both inputs
       (vectorOutTime). `join`, `spatialJoin`, `nearestJoin`, `timeJoin` and `aggregate` carried the
       FIRST input's declaration whatever the second one said, and none of them could ask 「その時点に
       有効だった行どうしだけ」 — a row-wise period (a reign, a unit's lifetime, a series' year) was
       invisible to every op that joined by place or by key. Both are the same defect one op over, so
       they are one piece of code that every pairing op instantiates.

       THE RULE, stated once (the runner says which input plays which part; there is no table of ops):
         · A 'shape' input defines the rows' existence, so the output holds only where it does.
         · An 'attribute' input supplies values to those rows, so the output holds only when the
           values do — EXCEPT that an attribute input which never declared a period narrows nothing
           and is NAMED (`unstatedAttributes`) rather than dropping the shape's period: a CSV of
           statistics joined onto 1914 borders must not turn the borders into rows with no time.
         · Periods of constants combine as vectorOutTime says (overlap / bracket). A ROW-WISE axis
           (instant / interval) cannot be combined by one declaration, so each OUTPUT ROW carries the
           period of the pair it was made from in `_validFrom` / `_validTo` (half-open: `_validTo` is
           the first moment NOT held) and the output declares THOSE columns as its axis — which is
           re-verified on the way in like every declaration (js/gis-datasets.js declareTime).
         · A pair that never coexisted has no period and is COUNTED (`pairsNeverCoexisted`); a row
           whose shape never stated one says nothing, and is counted too.
       ⚠ THE CONDITION IS THE SAME FOR EVERY OP: `when` = overlaps | within | contains over the left
         row's period (or the stated `at` / `from` / `to`, which REPLACE it — the rule timeJoin states)
         and the right row's period, half-open, `ends` deciding how a stated end instant reads. An op
         not asked for a time condition selects exactly what it selected before.

       ⚠⚠ GEOGRAPHIC DEFINITION IS A SECOND AXIS THAT THE PERIOD CANNOT CARRY. A series built on
         today's borders (Maddison: 1913 France is today's France) and a polity drawn as it was in
         1914 share a COUNTRY CODE and not a territory — joining them by code is structurally perfect
         and states a population nobody counted (dev-notes/2026-11-19-spatiotemporal-1914.md §3
         measured about 1.9 million of Alsace-Lorraine). A dataset says how its units were drawn in
         `provenance.geoBasis`: { borders:'fixed', year } (every row uses the borders of that year) or
         { borders:'as-of-period' } (each row uses the borders of its own period). A pair is
         consistent when the fixed year lies inside the other side's period; otherwise it is NOT
         silently allowed — it is counted and the output carries `provenance.warnings`.
         ⚠ A dataset that states nothing is not 「consistent」: `unverified` is counted separately so
         silence is visible instead of looking like agreement ([[intmap-data-must-not-claim-an-author-it-lacks]]). */
    /* How a dataset says its units were drawn. Anything else is "stated nothing", never a guess. */
    function geoBasisOf(ds) {
      const b = ds && ds.provenance && ds.provenance.geoBasis;
      if (!b || typeof b !== 'object') return null;
      if (b.borders === 'fixed' && typeof b.year === 'number' && isFinite(b.year)) return { borders: 'fixed', year: b.year };
      if (b.borders === 'as-of-period' || b.borders === 'mixed') return { borders: b.borders };
      return null;
    }
    function basisEquals(x, y) { return !!x && !!y && x.borders === y.borders && x.year === y.year; }
    function isoOf(ms) { return (typeof ms === 'number' && isFinite(ms)) ? new Date(ms).toISOString() : null; }

    /* Build the time kit of a two-input op, or the refusal. `cond` is the op's own params
       (join / spatialJoin / nearestJoin / aggregate) or the ones timeJoin translates its own into.
       `bRole` is what input 1 is to this op: 'attribute' for the joins and aggregate, 'shape' for
       the overlays. */
    function makeTimeKit(aDs, bDs, cond, R, bRole) {
      const txt = (k) => (cond[k] == null || String(cond[k]).trim() === '') ? null : String(cond[k]).trim();
      const when = txt('when');
      if (when && TIME_RELATIONS.indexOf(when) < 0) return fail('bad-param', { param: 'when', value: when, values: TIME_RELATIONS.slice() });
      if (!when && (txt('at') || txt('from') || txt('to'))) return fail('bad-param', { param: 'when', detail: 'a-time-window-needs-a-relation', values: TIME_RELATIONS.slice() });
      const ends = txt('ends') || 'exclusive';
      if (TIME_ENDS.indexOf(ends) < 0) return fail('bad-param', { param: 'ends', value: ends, values: TIME_ENDS.slice() });
      const win = statedWindow(cond, R);
      if (!win.ok) return win;
      if (when) {
        /* ⚠ THE SIDE BEING ASKED WHEN IT HOLDS MUST HAVE SAID SO (timeJoin's rule, unchanged). */
        if (!bDs.time) return fail('time-not-declared', { input: 1, refused: bDs.timeRefused ? String(bDs.timeRefused.why || '') : null });
        if (!win.span && !aDs.time) return fail('time-not-declared', { input: 0, refused: aDs.timeRefused ? String(aDs.timeRefused.why || '') : null });
      }
      const rowWise = (d) => !!(d && d.time && (d.time.kind === 'instant' || d.time.kind === 'interval'));
      const track = (d) => !!(d && d.time && d.time.kind === 'track');
      const active = !track(aDs) && !track(bDs) && (rowWise(aDs) || rowWise(bDs));
      if (active) {
        /* The two columns are this rule's own. A left that already holds them as its OWN axis is an
           earlier run of the rule and they are rewritten; as anything else they are somebody's data
           and are not overwritten (the refusal `aggregate` makes for its own output). */
        const t = aDs.time;
        const own = !!(t && t.kind === 'interval' && t.startField === PERIOD_COLS.from && t.endField === PERIOD_COLS.to);
        if (!own) for (const n of [PERIOD_COLS.from, PERIOD_COLS.to]) if (hasField(aDs, n)) return fail('output-column-in-use', { name: n });
      }
      const bases = [geoBasisOf(aDs), geoBasisOf(bDs)];
      const watching = active || !!bases[0] || !!bases[1];
      const aRead = (aDs.time && !win.span) ? spanReader(aDs, R, ends === 'exclusive') : null;
      const bRead = bDs.time ? spanReader(bDs, R, ends === 'exclusive') : null;
      const tally = { pairs: 0, span: 0, disjoint: 0, unstated: 0, attributeUnstated: 0, filteredOut: 0, undated: 0,
        basisMismatch: 0, basisUnverified: 0, sample: [] };
      const iv = (s) => s ? [isoOf(s.start), isoOf(s.endEx)] : null;
      const holds = (s, year) => {
        const m = R.momentOf(String(year));
        return !!(m && s && s.start < m.end + 1 && m.start < s.endEx);
      };
      function basisCheck(sa, sb) {
        const ba = bases[0], bb = bases[1];
        if (!ba && !bb) return;
        const fixedA = !!ba && ba.borders === 'fixed', fixedB = !!bb && bb.borders === 'fixed';
        if (fixedA && fixedB) {
          if (ba.year !== bb.year) { tally.basisMismatch++; if (tally.sample.length < 3) tally.sample.push({ kind: 'fixed-years-differ', years: [ba.year, bb.year] }); }
          return;
        }
        const fixedSide = fixedA ? 0 : (fixedB ? 1 : -1);
        if (fixedSide < 0) { if (!basisEquals(ba, bb)) tally.basisUnverified++; return; }
        const year = (fixedSide === 0 ? ba : bb).year;
        const other = fixedSide === 0 ? sb : sa;
        if (!other) { tally.basisUnverified++; return; }
        if (holds(other, year)) return;
        tally.basisMismatch++;
        if (tally.sample.length < 3) tally.sample.push({ kind: 'fixed-year-outside-period', fixed: (fixedSide === 0 ? aDs : bDs).id, year: year, period: iv(other) });
      }
      const spanState = (s) => ({ state: s ? 'span' : 'unstated', start: s ? s.start : null, endEx: s ? s.endEx : null });
      return {
        ok: true, when: when, active: active, watching: watching,
        spanA: (f) => win.span || (aRead ? aRead.read(f) : null),
        spanB: (f) => (bRead ? bRead.read(f) : null),
        /* The time condition. A row whose period cannot be read is not a partner of every window —
           the reading runTimeWindow and timeJoin state — so it is counted and fails the condition. */
        admits(sa, sb) {
          if (!when) return true;
          if (!sa || !sb) { tally.undated++; return false; }
          if (timeRelates(when, sa, sb)) return true;
          tally.filteredOut++;
          return false;
        },
        /* The period of the pair, and the check that is about THIS pair. */
        pair(sa, sb) {
          tally.pairs++;
          const bOpt = bRole === 'attribute';
          let state, s = null;
          if (!sa && !sb) state = 'unstated';
          else if (!sa) { if (bOpt) state = 'unstated'; else { state = 'span'; s = sb; } }
          else if (!sb) { state = 'span'; s = sa; if (bOpt) tally.attributeUnstated++; }
          else {
            const st = Math.max(sa.start, sb.start), en = Math.min(sa.endEx, sb.endEx);
            if (st < en) { s = { start: st, endEx: en }; state = 'span'; } else state = 'disjoint';
          }
          if (state === 'span') tally.span++; else if (state === 'disjoint') tally.disjoint++; else tally.unstated++;
          basisCheck(sa, sb);
          return { state: state, start: s ? s.start : null, endEx: s ? s.endEx : null };
        },
        /* A row that found no partner keeps its own period. */
        own: spanState,
        /* Write a period onto an output row's properties (a no-op unless the rule is row-wise). */
        stamp(p, pr) {
          if (!active) return p;
          const on = !!pr && pr.state === 'span';
          p[PERIOD_COLS.from] = on ? isoOf(pr.start) : null;
          p[PERIOD_COLS.to] = on ? isoOf(pr.endEx) : null;
          return p;
        },
        /* What the registration reads off the run, and the numbers that also go into the stats. */
        report() {
          const w = [], ids = [aDs.id, bDs.id];
          if (tally.basisMismatch) w.push({ code: 'geo-basis-mismatch', pairs: tally.basisMismatch, of: tally.pairs, inputs: ids, bases: { a: bases[0], b: bases[1] }, sample: tally.sample });
          if (tally.basisUnverified) w.push({ code: 'geo-basis-unverified', pairs: tally.basisUnverified, of: tally.pairs, inputs: ids, bases: { a: bases[0], b: bases[1] } });
          if (tally.disjoint) w.push({ code: 'pairs-never-coexisted', pairs: tally.disjoint, of: tally.pairs, inputs: ids });
          return {
            timeRows: active ? { startField: PERIOD_COLS.from, endField: PERIOD_COLS.to } : null,
            timeWarnings: w,
            timeStats: (watching || when) ? {
              when: when, rowWise: active, pairsNeverCoexisted: tally.disjoint, periodUnstated: tally.unstated,
              attributeUnstated: tally.attributeUnstated, timeFilteredOut: tally.filteredOut, timeUndated: tally.undated,
              geoBasisMismatch: tally.basisMismatch, geoBasisUnverified: tally.basisUnverified,
            } : null,
          };
        },
      };
    }

    async function runTimeJoin(aDs, bDs, params, R, ctx) {
      const relation = (params.relation == null || String(params.relation) === '') ? 'overlaps' : String(params.relation);
      const relations = paramValues(DECL.timeJoin, 'relation');
      if (relations.indexOf(relation) < 0) return fail('bad-param', { param: 'relation', value: relation, values: relations });
      const ends = (params.ends == null || String(params.ends) === '') ? 'exclusive' : String(params.ends);
      if (TIME_ENDS.indexOf(ends) < 0) return fail('bad-param', { param: 'ends', value: ends, values: TIME_ENDS });
      const win = statedWindow(params, R);
      if (!win.ok) return win;
      const card = joinCardinality(params);
      if (!card.ok) return card;
      /* ⚠ THE SIDE BEING ASKED WHEN IT HOLDS MUST HAVE SAID SO. `time-not-declared` carries WHICH
         input, and the registry's own refusal when it had one, so 「宣言していない」 and
         「宣言が読めなかった」 do not reach the reader as the same sentence. */
      if (!bDs.time) return fail('time-not-declared', { input: 1, refused: bDs.timeRefused ? String(bDs.timeRefused.why || '') : null });
      if (!win.span && !aDs.time) return fail('time-not-declared', { input: 0, refused: aDs.timeRefused ? String(aDs.timeRefused.why || '') : null });
      const plan = joinPlan(aDs, bDs, params, [JOIN_COUNT]);
      if (!plan.ok) return plan;
      /* (spatiotemporal-join) this op's relation IS the shared time condition; the kit gives the
         result its period (and the geographic-basis check) by the same rule as every other pairing op. */
      const kit = makeTimeKit(aDs, bDs, Object.assign({}, params, { when: relation }), R, 'attribute');
      if (!kit.ok) return kit;

      const rightRead = spanReader(bDs, R, ends === 'exclusive');
      const leftRead = win.span ? null : spanReader(aDs, R, ends === 'exclusive');

      const targets = [];
      let undatedRight = 0, ri = -1;
      for (const f of bDs.features()) {
        ri++;
        const s = rightRead.read(f);
        /* ⚠ A ROW WHOSE OWN TIME CANNOT BE READ IS NOT A PARTNER OF EVERY WINDOW. It is counted and
           left out — the reading runTimeWindow states for the same case. */
        if (!s) { undatedRight++; continue; }
        targets.push({ row: ri, start: s.start, endEx: s.endEx, props: props(f) });
      }
      if (!targets.length) return fail('no-features', { input: 1, undated: undatedRight });

      /* ⚠⚠⚠ NOT A LOOP OVER A × B, AND NOT A SECOND COPY OF js/gis-index.js EITHER. That file's
         promise is about BOXES on a plate-carrée plane with a seam; time has one axis and no seam,
         and mapping milliseconds onto degrees to borrow its grid would be a lie about its domain.
         What bounds the work here is the classic sweep: the targets are sorted by their start, a
         binary search finds the last one that can begin before the query ends, and the walk goes
         DOWNWARD from there with a prefix maximum of the exclusive ends — the moment
         `reach[i] <= query.start`, no earlier target can possibly reach the query and the walk
         stops. ⚠ IT HAS NO FALSE NEGATIVE: `reach[i]` is the largest end among targets 0..i, so a
         target that could overlap is never behind the stop. Deeply nested spans (one validity that
         covers the whole record) degrade it toward the full walk, which is the same character as
         js/gis-index.js's `always` bucket — and `stats.scanned` is how a caller sees it happening
         instead of assuming it is not. */
      targets.sort((x, y) => (x.start - y.start) || (x.row - y.row));
      const reach = new Array(targets.length);
      for (let i = 0; i < targets.length; i++) reach[i] = (i ? Math.max(reach[i - 1], targets[i].endEx) : targets[i].endEx);
      /* The first index whose start is >= t (targets are sorted by start). */
      const lowerBound = (t) => {
        let lo = 0, hi = targets.length;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (targets[mid].start < t) lo = mid + 1; else hi = mid; }
        return lo;
      };

      const w = joinWriter(plan, card.mode, params.unmatched === 'drop', JOIN_COUNT, kit);
      const rows = aDs.features();
      let undatedLeft = 0, scanned = 0;
      for (let li = 0; li < rows.length; li++) {
        if (!(await ctx.tick(1, rows.length))) return fail('cancelled', { done: ctx.done(), total: rows.length });
        const f = rows[li];
        const q = win.span || leftRead.read(f);
        if (!q) { undatedLeft++; w.take(f, [], null); continue; }
        const matches = [];
        /* Everything at or after the query's exclusive end begins too late for any of the three
           relations — `overlaps` is necessary for `within` and `contains` alike. */
        let i = (q.endEx === Infinity) ? targets.length - 1 : lowerBound(q.endEx) - 1;
        for (; i >= 0; i--) {
          if (reach[i] <= q.start) break;
          scanned++;
          const t = targets[i];
          if (!timeRelates(relation, q, t)) continue;
          matches.push({ row: t.row, props: t.props, span: { start: t.start, endEx: t.endEx }, extra: null });
        }
        matches.sort((x, y) => x.row - y.row);
        if (card.mode === 'refuse' && matches.length > 1) {
          return fail('join-one-to-many', { input: 0, row: li, partners: matches.length, cardinality: JOIN_CARDINALITY });
        }
        w.take(f, matches, q);
      }
      const read = rightRead.stated();
      return withKit({
        ok: true, features: w.rows, renamed: plan.renamed,
        stats: Object.assign(w.stats(), {
          relation: relation, cardinality: card.mode, ends: ends,
          /* ⚠ 使った規則は答えに載る。`statedEnd` counted the rows whose end cell was a stated
             instant and so obeyed `ends`; `periodEnd` counted the rows whose end named a period (a
             bare year) or could not be asked at all, and were therefore read inclusively. A number
             that does not say which rule produced it cannot be compared with one produced by the
             other rule. */
          endsRead: read,
          window: win.span ? { start: win.span.start, endEx: win.span.endEx, from: win.stated } : null,
          undatedLeft: undatedLeft, undatedRight: undatedRight,
          targets: targets.length, scanned: scanned,
        }),
      }, kit);
    }

    async function runCompute(ds, params, R, ctx) {
      const X = exprKernel();
      if (!X || typeof X.compile !== 'function') return fail('expr-unavailable');
      const name = (params.outName == null) ? '' : String(params.outName).trim();
      if (!name) return fail('missing-param', { param: 'outName' });
      const src = (params.expr == null) ? '' : String(params.expr);
      if (!src.trim()) return fail('missing-param', { param: 'expr' });
      /* ⚠ AN EXISTING COLUMN IS NOT OVERWRITTEN BY DEFAULT. `compute` is how a reader builds 人口密度
         out of 人口 and 面積; typing 人口 into the name field would otherwise replace the input of the
         very expression being written, in a record whose recipe then reproduces the replacement. */
      if (hasField(ds, name) && params.replace !== true) return fail('compute-column-exists', { field: name });

      const parsed = X.parse(src);
      if (!parsed || !parsed.ok) return fail(parsed && parsed.why ? parsed.why : 'expr-syntax', (parsed && parsed.detail) || null);
      /* ⚠ THE SAME RULE runFilter USES. A column that is not there must be refused rather than
         answered — an expression over a misspelt name would otherwise produce a full column of nulls
         and a chart of nothing, with no error anywhere. */
      for (const f of (parsed.fields || [])) if (!hasField(ds, f)) return fail('unknown-field', { field: String(f) });

      /* ⚠⚠⚠ (#R774) `人口 + 面積` HAS ALWAYS BEEN A NUMBER, AND IT HAS NEVER BEEN A QUANTITY. The
         evaluator converts nothing and knows nothing about units, so an expression that adds metres
         to kilometres produced a column and a chart with nothing anywhere saying what had happened —
         the same defect `rasterDiff` shipped with, one layer up. The verdict is asked of
         js/gis-units.js over js/gis-expr.js's own AST, so `compute` and `rasterCalc` below get the
         SAME answer from the SAME place rather than two walks that agree today.
         ⚠ A COLUMN THAT STATES NOTHING IS NOT REFUSED — silence is not a mismatch (most columns in
         this app state no unit), and a literal is neutral, so `pop / area` and `t − 273.15` are
         untouched. What is refused is two columns that BOTH stated, and stated differently.
         ⚠ AND THE OUTPUT NOW CARRIES THE UNIT IT DERIVED, which is the half #R759 could not do for
         a computed column: js/gis-datasets.js applyInherited keys statements by column NAME, and
         this column did not exist until now, so nobody could ever state its unit afterwards. */
      const UQ = unitKernel();
      let derivedUnit = null;
      if (UQ && typeof UQ.unitOfExpr === 'function') {
        const uv = UQ.unitOfExpr(parsed.ast, (n) => unitOfField(ds, n));
        if (!uv.ok) return fail(uv.why, uv.detail);
        derivedUnit = uv.unit || null;
      }

      const c = X.compile(src, R);
      if (!c || !c.ok) return fail(c && c.why ? c.why : 'expr-syntax', (c && c.detail) || null);

      const out = [];
      let errors = 0, empty = 0, firstError = null;
      const rows = ds.features();
      for (let i = 0; i < rows.length; i++) {
        if (ctx && !(await ctx.tick(1, rows.length))) return fail('cancelled', { done: ctx.done(), total: rows.length });
        const f = rows[i];
        const p = props(f);
        let res = null;
        try { res = c.fn(p); } catch (e) { res = { value: null, error: { why: 'expr-internal', detail: (e && e.message) || null } }; }
        if (res && res.error) { errors++; if (!firstError) firstError = res.error; }
        const v = res ? res.value : null;
        if (v == null) empty++;
        const merged = Object.assign({}, p);
        /* A null result is written as an ABSENT cell rather than as the string "null": the registry
           types a column from the cells that are there, and an empty cell is what 「この行では計算
           できなかった」 looks like everywhere else in this layer. */
        if (v == null) delete merged[name]; else merged[name] = v;
        out.push({ type: 'Feature', geometry: f.geometry || null, properties: merged });
      }
      return {
        ok: true, features: out,
        /* (#R774) The runner states the unit of the column it invented — the same shape as
           `renamed` above, and for the same reason: it is the only thing that knows. */
        units: derivedUnit ? { [name]: derivedUnit } : null,
        stats: { computed: out.length - empty, empty: empty, errors: errors, firstError: firstError, returns: parsed.returns, unit: derivedUnit },
      };
    }

    /* ── convert: 換算は、演算であって算術ではない (#R783) ────────────────────────────────────── */

    async function runConvert(ds, params, R, ctx) {
      const UQ = unitKernel();
      if (!UQ || typeof UQ.convert !== 'function' || typeof UQ.compare !== 'function') return fail('units-unavailable');
      const field = (params.field == null) ? '' : String(params.field).trim();
      if (!field) return fail('missing-param', { param: 'field' });
      if (!hasField(ds, field)) return fail('unknown-field', { input: 0, field: field });
      const to = UQ.stated(params.to);
      if (to == null) return fail('missing-param', { param: 'to' });

      const replace = params.replace === true;
      const outNameRaw = (params.outName == null) ? '' : String(params.outName).trim();
      /* ⚠ THE DESTINATION IS NEVER INVENTED. A name built here out of the target spelling would be
         a column called `len_m/s` in some cases and a collision in others, and the reader could not
         predict either. Either they name it, or they say the column itself becomes the converted
         one. */
      if (replace && outNameRaw) return fail('bad-param', { param: 'outName', value: outNameRaw, detail: 'replace-writes-the-same-column' });
      if (!replace && !outNameRaw) return fail('missing-param', { param: 'outName' });
      const outName = replace ? field : outNameRaw;
      if (!replace && hasField(ds, outName)) return fail('output-column-in-use', { name: outName });

      /* 換算前の単位。The column's own statement first, because it has an AUTHOR (`unitStated`) and
         a caller's `from` does not. */
      const column = UQ.stated(unitOfField(ds, field));
      const asked = UQ.stated(params.from);
      if (column != null && asked != null) {
        const same = UQ.compare(column, asked);
        /* ⚠ 'convertible' IS STILL A DISAGREEMENT HERE. 「この列は m だ」 と 列自身の 「km だ」 は
           両方が本当ではありえない——片方を黙って採ると、換算は通り、答えは 1000 倍違う。 */
        if (same.verdict !== 'identical') {
          return fail('unit-from-contradicts-column', { field: field, column: column, from: asked, verdict: same.verdict });
        }
      }
      const from = (asked != null) ? asked : column;
      if (from == null) return fail('unit-not-stated', { field: field, to: to });

      const verdict = UQ.compare(from, to);
      if (verdict.verdict === 'incompatible') return fail('unit-incompatible', { field: field, from: from, to: to });
      if (verdict.verdict === 'unknown') return fail('unit-unreadable', { field: field, from: from, to: to, unreadable: verdict.unreadable || null });
      if (verdict.verdict !== 'identical' && verdict.verdict !== 'convertible') {
        return fail('unit-not-stated', { field: field, from: from, to: to, verdict: verdict.verdict });
      }

      const difference = params.difference === true;
      /* ⚠⚠⚠ THE TRANSFORM IS ASKED OF THE KERNEL, NOT READ OUT OF ITS TABLE. slope is what the
         kernel does to a DIFFERENCE of one (offsets cancel) and intercept is what it does to zero;
         together they are the affine map it applied, in the kernel's own arithmetic. Writing
         `pa.f / pb.f` here would be a second copy of the conversion — and for °C→K there is no
         factor to copy at all, which is exactly why the recipe records a map and not a 倍率. */
      const slope = UQ.convert(1, from, to, { difference: true });
      const intercept = UQ.convert(0, from, to, { difference: difference });
      if (slope == null || intercept == null) return fail('unit-unreadable', { field: field, from: from, to: to });

      const out = [];
      let converted = 0, skipped = 0, empty = 0;
      const sample = [];
      const rows = ds.features();
      for (let i = 0; i < rows.length; i++) {
        if (ctx && !(await ctx.tick(1, rows.length))) return fail('cancelled', { done: ctx.done(), total: rows.length });
        const f = rows[i];
        const p = props(f);
        const raw = p[field];
        const merged = Object.assign({}, p);
        if (R.isEmpty(raw)) {
          empty++;
          /* An empty cell converts to an empty cell. Writing 0 would be the 「欠損を 0 で埋める」
             this project refuses everywhere else it measures. */
          delete merged[outName];
        } else {
          const v = R.asNumber(raw);
          /* ⚠ EVERY VALUE GOES THROUGH THE KERNEL, per cell. Multiplying by `slope` here would be a
             second implementation of the conversion that agrees with the first until the day an
             affine or a compound unit is asked of it. */
          const w = (v == null) ? null : UQ.convert(v, from, to, { difference: difference });
          if (w == null) {
            /* ⚠ A CELL THAT IS NOT A NUMBER IS COUNTED, NOT DROPPED IN SILENCE — the rule
               `aggregate`'s `_statSkipped` states. A column of 「12 km」 strings is a column this op
               did not convert, and the reader must be able to see how much of it. */
            skipped++;
            if (sample.length < 5) sample.push(String(raw));
            delete merged[outName];
          } else { converted++; merged[outName] = w; }
        }
        out.push({ type: 'Feature', geometry: f.geometry || null, properties: merged });
      }
      /* ⚠ 「0 件だった」 と 「1 件も数ではなかった」 は別の答え。An empty dataset converts to an
         empty dataset; a column of codes is not a quantity and saying so is the diagnosis. */
      if (!converted && skipped > 0 && !empty) {
        return fail('convert-nothing-numeric', { field: field, rows: rows.length, sample: sample });
      }
      return {
        ok: true, features: out,
        /* The output column's unit is stated BY THIS RUN — it is the only thing that knows, exactly
           as `compute` is for a column it invented (#R774). Under `replace` this also overrides the
           inherited statement about the same name, which is the point: the column is no longer in
           the unit its input stated. */
        units: { [outName]: to },
        /* ⚠ 換算前後の単位と使った変換は、レシピに残る（`resolved` — see run()). `stats` is read for
           this turn and written nowhere (#R763), so a manifest that held only `params` would say
           「something を km に直した」 and never what it had been in. */
        resolved: {
          field: field, outName: outName, replace: replace,
          from: from, fromStatedBy: (asked != null) ? 'caller' : 'column',
          to: to, conversion: verdict.verdict, difference: difference,
          transform: { kind: (intercept === 0) ? 'factor' : 'affine', slope: slope, intercept: intercept },
        },
        stats: {
          converted: converted, skipped: skipped, empty: empty, notNumeric: sample,
          from: from, to: to, conversion: verdict.verdict, difference: difference,
          slope: slope, intercept: intercept,
        },
      };
    }

    async function runFilter(ds, params, R, ctx) {
      const where = params.where;
      if (!Array.isArray(where) || !where.length) return fail('missing-param', { param: 'where' });
      for (const c of where) {
        if (!c || typeof c !== 'object') return fail('bad-param', { param: 'where' });
        if (CONDITION_OPS.indexOf(c.op) < 0) return fail('unknown-condition-op', { op: c.op == null ? null : String(c.op) });
        /* ⚠ A condition on a column that is not there is REFUSED, not treated as true and not
           treated as false. Both of those would ship a row count the reader cannot question. */
        if (!hasField(ds, c.field)) return fail('unknown-field', { field: c.field == null ? null : String(c.field) });
      }
      const out = [];
      /* ⚠ (#R764) この走査は行数とともに伸びる。ctx がある間だけ譲る——無ければ同期のまま走る
         （2 つの実装は作らない。js/gis-warp.js がこの形の正本）。 */
      const rows = ds.features();
      for (let i = 0; i < rows.length; i++) {
        if (ctx && !(await ctx.tick(1, rows.length))) return fail('cancelled', { done: ctx.done(), total: rows.length });
        const f = rows[i];
        const p = props(f);
        let keep = true;
        for (const c of where) { if (!evalCondition(R, p[c.field], c.op, c.value)) { keep = false; break; } }
        if (keep) out.push(f);
      }
      /* 0 rows is an ANSWER: 「該当なし」 is what the data says, and failing here would make the
         reader unable to chain the empty result or see the count. */
      return { ok: true, features: out };
    }

    /* ══ (gis-buffer-worker) THE BUFFER, ON ANOTHER THREAD ═════════════════════════════════════════════
       MEASURED (node 22, scripts/gis-scale-bench.mjs, 2026-11-19): 10,000 points buffered 5 km took 4.1 s and
       100,000 took 57 s with 716 MB of heap — all of it on the thread that draws the map. One buffered point
       is 65 positions out of 1 in, a 100-vertex polygon 447 out of 101, a 60-vertex line 503 out of 60.
       ⚠ A BUFFER IS ONE INDEPENDENT JOB PER FEATURE, so it blocks by cost and not by count, and the answer
       is the page kernel's own: src/gis-buffer-worker.js runs `geomKernel` — the function js/gis-geometry.js
       builds its kernel from — through its `call` door, so no second implementation exists to disagree.
       (js/gis-worker.js's Blob worker cannot carry it: the sweep line is a bare specifier and a fingerprinted
       chunk, neither of which a Blob worker can import — see the note in js/gis-geometry.js.)
       ⚠ A BLOCK THAT COULD NOT BE CARRIED THROWS THE CARRIED PASS AWAY WHOLE, and every feature is then
       buffered here by the same kernel to the same answer; `stats.worker` says which thread did the work and
       why (the shape validateOffThread above set). Nothing here is a limit (CONSTITUTION.md §5): a feature
       too large for a block is buffered on this thread, not dropped. */
    /* Output positions per input position, for sizing a block. Observed (see above): ≈3.5 for a polygon, ≈8
       for a line, and a point adds `steps` out of one in — so `steps + 4·in` sizes a polygon and a point and
       under-sizes a line. It sizes MEMORY only; a wrong guess changes the block size and never an answer.
       Expires if the buffer stops being a union of per-vertex disks and per-edge sleeves. */
    const BUFFER_OUT_PER_IN = 4;
    /* Estimated output positions below which no thread is started. Observed (node 22, scripts/gis-scale-bench.mjs --worker, 2026-11-19): 1,000 points (65,000 estimated positions) took 508 ms here and 494 ms through one carried block — thread start and the clone back cost what they saved — so the floor is set above that, at about 1,500 points. Expires with the buffer's per-position cost or the way a thread is started (a pooled worker would lower it). */
    const BUFFER_CARRY_FLOOR = 100000;
    /* Output positions per block when no worker carries the blocks (the chunked path, below). Observed (node 24, main thread, 2026-11-19): 10,000 points = 650,000 positions took 3.1 s ≈ 200,000 positions/s, so a block of 50,000 is about a quarter of a second between two memory releases; the reader's frame budget is kept by ctx.tick per row, not by this number. Expires with the buffer's per-position cost. */
    const BUFFER_INLINE_BLOCK_POSITIONS = 50000;

    async function bufferOffThread(GG, W, rows, radius, steps, ctx) {
      const no = (reason, detail) => ({ ok: false, reason: reason, detail: detail || null });
      if (!W) return no('worker-not-mounted');
      if (typeof W.planBlocks !== 'function' || typeof W.maxConcurrency !== 'function') return no('worker-door-invalid');
      const cost = new Array(rows.length);
      let total = 0;
      for (let i = 0; i < rows.length; i++) {
        const g = rows[i] && rows[i].geometry;
        cost[i] = g ? steps + BUFFER_OUT_PER_IN * positionsIn(g) : 0;
        total += cost[i];
      }
      /* ⚠ before a thread exists: starting one for nothing is the cost this floor was measured against */
      if (total < BUFFER_CARRY_FLOOR) return no(NOTHING_WORTH_CARRYING, { cost: total, floor: BUFFER_CARRY_FLOOR });
      if (typeof AbortController !== 'function') return no('stop-handle-unavailable');
      const plan = W.planBlocks({ units: total, bytesPerUnit: VALIDATE_BYTES_PER_POSITION /* 1 position held on both threads while carried — one number, read at call time because the const sits below this function */, inFlight: W.maxConcurrency() });
      if (!plan || !plan.ok) return no(plan ? plan.why : 'plan-invalid', plan ? plan.detail : null);
      const cap = plan.plan.unitsPerBlock;
      /* ⚠ THE MEMORY BUDGET ONLY SAYS HOW BIG A BLOCK MAY BE. A run that fits one block would use one thread, so a block is also closed once it holds a
         twelfth... — two blocks per lane, which keeps every lane fed when the blocks finish unevenly. Sizing only: it never changes an answer. */
      const target = Math.ceil(total / (2 * Math.max(1, W.maxConcurrency())));
      const blocks = [];
      let cur = [], curCost = 0, left = 0;
      for (let i = 0; i < rows.length; i++) {
        if (!cost[i]) continue;
        if (cost[i] > cap) { left++; continue; }
        if (cur.length && (curCost + cost[i] > cap || curCost >= target)) { blocks.push(cur); cur = []; curCost = 0; }
        cur.push(i); curCost += cost[i];
      }
      if (cur.length) blocks.push(cur);
      if (!blocks.length) return no('nothing-fits-the-budget', { fits: cap });
      let mod = null;
      try { mod = await import('../src/gis-buffer-worker-client.js'); } catch (e) { return no('worker-client-unavailable', { message: String((e && e.message) || e) }); }
      if (!mod || typeof mod.bufferPool !== 'function') return no('worker-client-unavailable');
      const lanes = Math.max(1, Math.min(plan.plan.inFlight, blocks.length));
      const pool = mod.bufferPool(lanes);
      const stop = new AbortController();
      if (ctx && ctx.signal) {
        if (ctx.signal.aborted) { pool.close(); return { ok: false, cancelled: true }; }
        try { ctx.signal.addEventListener('abort', () => stop.abort(), { once: true }); } catch (_) { }
      }
      const answers = new Map();
      let cancelled = false, failed = null, next = 0;
      const lane = async () => {
        while (!cancelled && !failed) {
          const k = next++;
          if (k >= blocks.length) return;
          const idx = blocks[k];
          const res = await pool.run(idx.map((i) => rows[i].geometry), radius, steps, stop.signal);
          if (!res || !res.ok) {
            const why = res ? res.why : 'worker-answered-nothing';
            if (why === 'aborted') { if (!failed) cancelled = true; return; }
            failed = { why: why, detail: res && res.message ? { message: res.message } : null };
            stop.abort();
            return;
          }
          /* The worker is a runner and not an authority: a malformed answer is refused before it is
             written into a table that would look finished. */
          const got = res.results;
          let sane = Array.isArray(got) && got.length === idx.length;
          for (let j = 0; sane && j < idx.length; j++) { const r = got[j]; if (r !== null && !(r && typeof r === 'object' && typeof r.ok === 'boolean')) sane = false; }
          if (!sane) { failed = { why: CARRIED_ANSWER_BAD, detail: { block: k } }; stop.abort(); return; }
          for (let j = 0; j < idx.length; j++) answers.set(idx[j], got[j]);
          if (ctx) {
            for (let j = 0; j < idx.length; j++) if (!(await ctx.tick(1, rows.length))) { cancelled = true; stop.abort(); return; }
          }
        }
      };
      const running = [];
      for (let i = 0; i < lanes; i++) running.push(lane());
      await Promise.all(running);
      pool.close();
      if (failed) return no(failed.why, failed.detail);
      if (cancelled) return { ok: false, cancelled: true };
      return { ok: true, answers: answers, left: left };
    }

    /* ══ (gis-scale) A BUFFER TOO BIG TO HOLD, KEPT AS CHUNKS ════════════════════════════════════════
       MEASURED (node 24, scripts/gis-scale-bench.mjs --worker, 2026-11-19): 1,000,000 points buffered 5 km took
       234 s and +7,006 MB of heap with a 12 GB limit (the default heap would not have survived), and the main
       thread was busy for 243 of those seconds with one stall of 14 s. The cost was never the arithmetic — it was
       that every answer was kept as nested arrays until the last one arrived (≈108 B per position).
       ⚠ THE ANSWER IS THE SAME ONE. The same kernel computes every feature (in a worker when one is mounted, here
       when not); what changes is only where a finished feature is kept: packed flat (js/gis-packed.js), in input
       order, in a chunk store the registry reads one chunk at a time. A run estimated at or below
       CHUNK_ABOVE_POSITIONS never comes here, so every size that worked before keeps its own path.
       ⚠ IT NEVER FALLS BACK TO HOLDING EVERYTHING: with no worker the blocks are computed on this thread (yielding
       by elapsed time through ctx, which is also what makes cancel work), not thrown away for a whole-array pass
       that would be the out-of-memory. A feature too big for a block is its own block, computed here. */
    /* js/gis-packed.js is read when a run needs it and not before: it costs a start-up nothing, and a loader that reads this file as source text (some checks do) simply has no chunked path rather than a module it cannot resolve. */
    let PACKED = null;
    async function loadPacked() {
      if (PACKED) return PACKED;
      try { const m = await import('./gis-packed.js'); PACKED = { limits: m.limits, makeChunkStore: m.makeChunkStore, pack: m.pack, reader: m.reader }; } catch (_) { PACKED = null; }
      return PACKED;
    }

    function estimateBufferPositions(rows, steps) {
      let total = 0;
      for (let i = 0; i < rows.length; i++) { const g = rows[i] && rows[i].geometry; if (g) total += steps + BUFFER_OUT_PER_IN * positionsIn(g); }
      return total;
    }

    async function runBufferChunked(GG, W, rows, radius, steps, ctx, led) {
      const store = PACKED.makeChunkStore();
      const cost = new Array(rows.length);
      for (let i = 0; i < rows.length; i++) { const g = rows[i] && rows[i].geometry; cost[i] = g ? steps + BUFFER_OUT_PER_IN * positionsIn(g) : 0; }
      const workerOk = !!W && typeof W.planBlocks === 'function' && typeof W.maxConcurrency === 'function' && typeof AbortController === 'function';
      let cap = BUFFER_INLINE_BLOCK_POSITIONS, lanes = 1, why = null;
      if (workerOk) {
        const plan = W.planBlocks({ units: Math.max(1, estimateBufferPositions(rows, steps)), bytesPerUnit: VALIDATE_BYTES_PER_POSITION, inFlight: W.maxConcurrency() });
        if (plan && plan.ok) { cap = plan.plan.unitsPerBlock; lanes = plan.plan.inFlight; } else why = plan ? plan.why : 'plan-invalid';
      } else why = W ? 'worker-door-invalid' : 'worker-not-mounted';
      /* consecutive ranges, so the store's order is the input's order; a row bigger than a block stands alone */
      const blocks = [];
      let from = 0, curCost = 0;
      const flush = (to) => { if (to > from) blocks.push({ from: from, to: to, inline: false }); from = to; curCost = 0; };
      for (let i = 0; i < rows.length; i++) {
        if (cost[i] > cap) { flush(i); blocks.push({ from: i, to: i + 1, inline: true }); from = i + 1; continue; }
        if (curCost && curCost + cost[i] > cap) flush(i);
        curCost += cost[i];
      }
      flush(rows.length);
      let mod = null, pool = null;
      if (workerOk && !why) {
        try { mod = await import('../src/gis-buffer-worker-client.js'); } catch (e) { why = 'worker-client-unavailable'; }
        if (mod && typeof mod.bufferPool === 'function') pool = mod.bufferPool(Math.max(1, Math.min(lanes, blocks.length)));
        else if (!why) why = 'worker-client-unavailable';
      }
      const stop = new AbortController();
      if (ctx && ctx.signal) {
        if (ctx.signal.aborted) { if (pool) pool.close(); return { ok: false, cancelled: true }; }
        try { ctx.signal.addEventListener('abort', () => stop.abort(), { once: true }); } catch (_) { }
      }
      const emit = async (b, answerOf) => {
        const shells = [], geoms = [];
        for (let j = b.from; j < b.to; j++) {
          if (ctx && !(await ctx.tick(1, rows.length))) return false;
          const r = answerOf(j), f = rows[j], g = f && f.geometry;
          if (!g) continue;
          if (!led.ok(r)) continue;
          const bg = r.geometry;
          if (!bg) continue;
          shells.push({ type: 'Feature', properties: withProps(props(f), { _bufferKm: radius, _bufferSteps: steps, _areaKm2: areaKm2(bg) }), geometry: null /* filled from the packed block, in this position */ });
          geoms.push(bg);
        }
        store.add(shells, PACKED.pack(geoms));
        await store.settle();
        return true;
      };
      const got = new Map();
      let next = 0, cancelled = false, failed = null, carried = 0;
      const drainOnce = async () => {
        while (next < blocks.length && !cancelled && !failed) {
          const b = blocks[next];
          let ok;
          if (b.inline || !pool) { ok = await emit(b, (j) => { const g = rows[j] && rows[j].geometry; return g ? GG.attempt.bufferKm(g, radius, steps) : null; }); }
          else {
            const have = got.get(next);
            if (!have) break;
            got.delete(next);
            const rd = PACKED.reader(have.packed);
            ok = await emit(b, (j) => { const geometry = rd.next(), bad = have.fails[j - b.from]; return bad || { ok: true, geometry: geometry }; });
            if (ok) carried += b.to - b.from;
          }
          if (!ok) { cancelled = true; stop.abort(); break; }
          next++;
        }
      };
      let chain = Promise.resolve();
      const kick = () => (chain = chain.then(drainOnce));
      if (pool) {
        let take = 0;
        const lane = async () => {
          while (!cancelled && !failed) {
            const k = take++;
            if (k >= blocks.length) return;
            const b = blocks[k];
            if (b.inline) continue;
            const res = await pool.run(rows.slice(b.from, b.to).map((f) => (f && f.geometry) || null), radius, steps, stop.signal, true);
            if (!res || !res.ok || !res.packed) {
              const w = res ? res.why : 'worker-answered-nothing';
              if (w === 'aborted') { if (!failed) cancelled = true; return; }
              failed = w; stop.abort(); return;
            }
            got.set(k, { packed: res.packed, fails: res.fails || {} });
            await kick();
          }
        };
        const running = [];
        for (let i = 0; i < pool.lanes; i++) running.push(lane());
        await Promise.all(running);
        pool.close();
      }
      if (failed) {
        /* A worker that died is told, by name, and the remaining blocks are computed here by the same kernel — still chunked. */
        why = failed; failed = null; pool = null; got.clear();
        /* blocks already written stay; the rest are read as inline */
      }
      await kick(); await chain;
      if (cancelled) return { ok: false, cancelled: true };
      return { ok: true, store: store, carried: carried, blocks: blocks.length, why: why };
    }

    /* ══ (gis-scale) AN OP OVER A RESULT THAT IS HELD AS CHUNKS ═════════════════════════════════════
       A chunked record cannot be handed to a runner that reads `ds.features()` without building the array the
       chunks exist to avoid. The ops below treat each LEFT row independently of the others (the right-hand input
       is read whole, and it is the small one), so running them group by group and concatenating the groups'
       rows IS the whole run — row for row, in the input's order — and the output is held as chunks too.
       ⚠ THE TABLE IS THE LIST: an op is chunk-mapped by having an entry here, and nothing else names them.
       ⚠ AN OP THAT IS NOT HERE IS NOT REFUSED WHILE IT FITS: it gets the materialised array up to the registry's
       own ceiling, and above it a named refusal (`input-too-large-for-op`) — never an out-of-memory.
       A group is sized in positions (MAP_GROUP_POSITIONS), so the arrays alive at once stay bounded however the
       result was chunked. */
    const MAPPED = {
      filter: (v, ds, params, R, c) => runFilter(v, params, R, c),
      compute: (v, ds, params, R, c) => runCompute(v, params, R, c),
      timeWindow: (v, ds, params, R, c) => runTimeWindow(v, params, R, c),
      sample: (v, ds, params, R, c) => runSample(v, ds[1], params, R, c),
      spatialJoin: (v, ds, params, R, c) => runSpatialJoin(v, ds[1], params, R, c),
      nearestJoin: (v, ds, params, R, c) => runNearestJoin(v, ds[1], params, R, c),
    };

    function mergeStats(list) {
      const out = {};
      for (const s of list) {
        if (!s) continue;
        for (const k of Object.keys(s)) {
          const v = s[k];
          if (!(k in out)) { out[k] = v; continue; }
          if (out[k] == null && v != null) { out[k] = v; continue; }
          if (typeof v === 'number' && typeof out[k] === 'number' && k !== 'seedKm' && k !== 'capKm') out[k] = /^max/.test(k) ? Math.max(out[k], v) : out[k] + v;
          if (k === 'time' && v && out[k]) out[k] = mergeStats([out[k], v]);
        }
      }
      return out;
    }

    /* (gis-worker-columnar) A join over many groups starts its threads once: the run owns a holder that joinCarrier fills, and the threads end with the run, whichever way it ends. */
    async function runMapped(id, ds, params, R, ctx) {
      const carry = {};
      try { return await runMappedGroups(id, ds, params, R, Object.assign({}, ctx, { carry: carry })); }
      finally { if (carry.pool && typeof carry.pool.close === 'function') { try { carry.pool.close(); } catch (_) { } } }
    }

    async function runMappedGroups(id, ds, params, R, ctx) {
      const src = ds[0];
      const limits = PACKED.limits();
      const typicalPositions = Math.max(1, (src.positions || 0) / Math.max(1, src.count || 1));
      let per = Math.max(1, Math.floor(limits.mapGroupPositions / typicalPositions));
      if (usesPartitionedJoin(id, ds[1]) && params.cardinality === 'all') {
        /* Every right partner can match every left row. Budget that case when deciding how many
           left rows may accumulate pending results while sharing a traversal of the right. */
        per = Math.min(per, Math.max(1, Math.floor(limits.residentBytes / (Math.max(1, ds[1].count) * JOIN_STAGED_PAIR_BYTES))));
      }
      const wrapped = Object.assign({}, ctx, { tick: (u) => ctx.tick(u, src.count) });
      const out = PACKED.makeChunkStore();
      const stats = [], warnings = new Map();
      let head = null, offset = 0, group = [], complete = false;
      const flush = async () => {
        if (!group.length) return null;
        const rows = group; group = [];
        const view = Object.assign({}, src, { features: () => rows, count: rows.length, chunks: undefined });
        const res = await MAPPED[id](view, ds, params, R, wrapped);
        if (!res || !res.ok) {
          if (res && res.detail && typeof res.detail.row === 'number') res.detail.row += offset;
          return res || fail('op-unknown', { op: id });
        }
        offset += rows.length;
        const { renamed, units, resolved, validTime, timeRoles, timeRows } = res;
        if (!head) head = { renamed, units, resolved, validTime, timeRoles, timeRows };
        stats.push(res.stats);
        for (const warning of res.timeWarnings || []) {
          const found = warnings.get(warning.code);
          if (!found) warnings.set(warning.code, { ...warning });
          else {
            found.pairs += warning.pairs;
            if (found.sample && warning.sample) found.sample = found.sample.concat(warning.sample).slice(0, 3);
          }
        }
        if (res.chunked) {
          try {
            for (let i = 0; i < res.chunked.chunkCount; i++) {
              out.addFeatures(await res.chunked.chunkAsync(i));
              await out.settle();
            }
          } finally { await res.chunked.dispose(); }
        } else {
          out.addFeatures(res.features || []);
          await out.settle();
        }
        return null;
      };
      /* (gis-scale) read back one chunk at a time: from memory, or from where it was spilled to */
      try {
        for await (const rows of featureChunks(src)) {
          if (ctx.signal?.aborted) return fail('cancelled', { done: ctx.done(), total: src.count });
          for (const f of rows) {
            group.push(f);
            if (group.length >= per) { const bad = await flush(); if (bad) return bad; }
          }
        }
        const bad = await flush();
        if (bad) return bad;
        if (!head) return fail('no-features', { input: 0 });
        complete = true;
        const merged = mergeStats(stats);
        for (const warning of warnings.values()) warning.of = merged.pairs ?? warning.of;
        return { ok: true, features: null, chunked: out, ...head, timeWarnings: [...warnings.values()],
          stats: Object.assign(merged, { chunks: out.chunkCount, positions: out.positions, groups: stats.length }) };
      } finally {
        // The registry receives the output only after a successful run.
        if (!complete) await out.dispose();
      }
    }

    async function runBuffer(ds, params, R, ctx) {
      const GG = geometry();
      const radius = R.asNumber(params.radiusKm);
      if (radius == null) return fail('missing-param', { param: 'radiusKm' });
      if (radius === 0) return fail('bad-param', { param: 'radiusKm', value: params.radiusKm });
      let steps = (params.steps == null) ? 64 : R.asNumber(params.steps);
      if (steps == null) return fail('bad-param', { param: 'steps', value: params.steps });
      steps = Math.round(steps);
      if (steps < STEPS_MIN || steps > STEPS_MAX) return fail('bad-param', { param: 'steps', value: steps, min: STEPS_MIN, max: STEPS_MAX });
      /* An inward buffer of something with no interior is not a small buffer, it is not a buffer.
         Refused by name, where the reader can still change the sign. */
      if (radius < 0 && ds.geometryType !== 'Polygon') return fail('inward-buffer-needs-area', { geometryType: ds.geometryType });

      const out = [];
      const led = makeGeoLedger();
      /* ⚠⚠ (#R764) THIS IS THE RUNNER THE OLD COMMENT WAS MOST WRONG ABOUT. A buffer unions a
         geodesic disk PER VERTEX, so its cost grows with the data more steeply than almost anything
         else here — and it was the one being described as finishing 「in one turn」. */
      const rows = ds.features();
      /* (gis-buffer-worker) the carried pass first, then THIS loop assembles every output row — a carried
         feature brings the kernel's answer, a feature that was not carried asks the same kernel here. */
      /* (gis-scale) a result that would not fit the heap as arrays is kept as chunks (see runBufferChunked) */
      const estimate = estimateBufferPositions(rows, steps);
      if (estimate > BUFFER_CARRY_FLOOR && await loadPacked() && estimate > PACKED.limits().chunkAbovePositions) {
        const big = await runBufferChunked(GG, workerKernel(), rows, radius, steps, ctx, led);
        if (big.cancelled) return fail('cancelled', { done: ctx ? ctx.done() : 0, total: rows.length });
        const bnote = big.carried ? ('used: ' + big.carried + ' of ' + rows.length + ' features') : ('not-used: ' + (big.why || 'computed-here'));
        return withGeoStats({ ok: true, features: null, chunked: big.store }, led, { worker: bnote, chunks: big.store.chunkCount, positions: big.store.positions, estimatedPositions: estimate });
      }
      const carried = await bufferOffThread(GG, workerKernel(), rows, radius, steps, ctx);
      if (carried.cancelled) return fail('cancelled', { done: ctx ? ctx.done() : 0, total: rows.length });
      const answers = carried.ok ? carried.answers : null;
      const note = carried.ok
        ? ('used: ' + answers.size + ' of ' + rows.length + ' features')
        : ('not-used: ' + carried.reason);
      for (let i = 0; i < rows.length; i++) {
        const had = !!(answers && answers.has(i));
        if (!had && ctx && !(await ctx.tick(1, rows.length))) return fail('cancelled', { done: ctx.done(), total: rows.length });
        const f = rows[i];
        const g = f && f.geometry;
        if (!g) continue;
        /* ⚠ ONE OUTPUT FEATURE PER INPUT FEATURE, not per position. #R729 emitted one per point of
           a MultiPoint because it could not union overlapping disks, and folding them would have
           double-counted the overlap in the area. It can union them now, so the MultiPoint's buffer
           is the one shape it should always have been — and `_bufferPart` is gone with the reason
           it existed. */
        const r = had ? answers.get(i) : GG.attempt.bufferKm(g, radius, steps);
        if (!led.ok(r)) continue;
        const bg = r.geometry;
        if (!bg) continue;
        out.push({
          type: 'Feature',
          properties: withProps(props(f), { _bufferKm: radius, _bufferSteps: steps, _areaKm2: areaKm2(bg) }),
          geometry: bg,
        });
      }
      return withGeoStats({ ok: true, features: out }, led, { worker: note });
    }

    /* Every areal feature of a dataset as a window: what clip cuts with, and what the overlays and
       relate test against. ⚠ The id is the feature's own when it has one and its ORDINAL when it
       does not — the output says which window produced it, and an output that could not say would
       make the reader's first question about it unanswerable. */
    /* (#R819) その地物の身元。⚠ 規則は 1 つで、`coverage` が返す添字も `compareZones` の対応表も
       clip の `_clipId` と同じこの規則で名前になる——2 か所に書けば、同じ地物が 2 つの名前で
       出力に載る日が来る。 */
    function featureIdentity(f, i) { return (f && f.id != null) ? f.id : i; }

    function windowsOf(ds) {
      const out = [];
      const feats = ds.features();
      for (let i = 0; i < feats.length; i++) {
        const f = feats[i];
        const g = f && f.geometry;
        if (!g || !polygonsOf(g).length) continue;
        out.push({ id: featureIdentity(f, i), geometry: g, bbox: bboxOf(g), props: props(f) });
      }
      return out;
    }

    async function runClip(subject, clipper, ctx) {
      const GG = geometry();
      const windows = windowsOf(clipper);
      if (!windows.length) return fail('no-clip-polygons');
      /* (#R735) Same grid as aggregate and relate: the windows are indexed once and asked per
         subject feature. Clipping a country's roads by its 1,900 wards is the same shape of loop. */
      const cand = candidateSource(windows);

      /* ⚠ #R729 MEASURED EVERY WINDOW FIRST AND REFUSED THE CONCAVE ONES. Nothing about the
         window's shape is measured here any more, because nothing about it is a reason to refuse:
         js/gis-geometry.js takes holes, concavity, multipolygons and the seam. What it still cannot
         take is a ring that wraps the world, and it says so by answering null — which drops that one
         pair rather than refusing the whole run, because one unusable window among three thousand
         prefectures is not a reason to give the reader nothing. */
      const out = [];
      const led = makeGeoLedger();
      const subjects = subject.features();
      for (const f of subjects) {
        if (!(await ctx.tick(1, subjects.length))) return fail('cancelled', { done: ctx.done(), total: subjects.length });
        const g = f && f.geometry;
        if (!g) continue;
        const base = props(f);
        const gb = bboxOf(g);
        cand.each(gb, 0, (w) => {
          /* ⚠ ASKED ONCE, FOR ALL THREE BRANCHES (#R743). A window whose ring wraps the world has no
             simple ring in this plane, and the kernel says so — but hasArea() reports that as
             「面ではない」, so the line branch below would have clipped against ZERO rings (keeping
             nothing) and the point branch against a pointInGeometry that answers false for every
             position. Both would have been an answer about the reader's data. */
          const ar = GG.attempt.areal(w.geometry);
          if (!led.ok(ar)) return true;
          if (polygonsOf(g).length) {
            const r = GG.attempt.intersection(g, w.geometry);
            if (!led.ok(r)) return true;
            const cut = r.geometry;
            if (!cut) return true;
            out.push({ type: 'Feature', properties: withProps(base, { _clipId: w.id, _areaKm2: areaKm2(cut) }), geometry: cut });
            return true;
          }
          const lines = linesOf(g);
          if (lines.length) {
            const kept = [];
            for (const line of lines) for (const run of clipLineByPolygon(line.filter(isPos), w.geometry, GG)) kept.push(run);
            const gg = lineGeometry(kept);
            if (gg) out.push({ type: 'Feature', properties: withProps(base, { _clipId: w.id }), geometry: gg });
            return true;
          }
          const pts = pointsOf(g);
          if (pts.length) {
            const kept = pts.filter((pt) => GG.pointInGeometry(pt, w.geometry));
            if (!kept.length) return true;
            const gg = (kept.length === 1 && g.type === 'Point')
              ? { type: 'Point', coordinates: kept[0] }
              : { type: 'MultiPoint', coordinates: kept };
            out.push({ type: 'Feature', properties: withProps(base, { _clipId: w.id }), geometry: gg });
          }
          return true;
        });
      }
      return withGeoStats({ ok: true, features: out }, led);
    }

    /* ── clipping a LINE by an arbitrary polygon ───────────────────────────────────────────────
       The sweep-line takes areas, not lines, so this is the one piece the borrowed engine does not
       do. It is not Sutherland–Hodgman's convex walk either: each segment is cut at every crossing
       of every ring of the window, and each resulting piece is kept or dropped by asking whether its
       MIDPOINT is inside. That is the one test that stays right for a concave window and for holes,
       because a piece between two consecutive crossings is entirely in or entirely out. */
    function clipLineByPolygon(coords, win, GG) {
      const rings = GG.ringsOf(win);
      const runs = [];
      let cur = [];
      const flush = () => { if (cur.length >= 2) runs.push(cur); cur = []; };
      for (let i = 1; i < coords.length; i++) {
        const a = coords[i - 1], b = coords[i];
        const ts = [0, 1];
        for (const ring of rings) {
          for (let j = 1; j < ring.length; j++) {
            const t = segmentHit(a, b, ring[j - 1], ring[j]);
            if (t != null && t > 0 && t < 1) ts.push(t);
          }
        }
        ts.sort((x, y) => x - y);
        const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        for (let k = 1; k < ts.length; k++) {
          const t0 = ts[k - 1], t1 = ts[k];
          if (!(t1 > t0)) continue;
          if (GG.pointInGeometry(at((t0 + t1) / 2), win)) {
            if (!cur.length) cur.push(at(t0));
            cur.push(at(t1));
          } else flush();
        }
      }
      flush();
      return runs;
    }

    /* The parameter along a→b where it crosses c→d, or null when they do not cross. */
    function segmentHit(a, b, c, d) {
      const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1];
      const den = rx * sy - ry * sx;
      if (Math.abs(den) < PARALLEL_EPS) return null;
      const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / den;
      const u = ((c[0] - a[0]) * ry - (c[1] - a[1]) * rx) / den;
      if (t < 0 || t > 1 || u < 0 || u > 1) return null;
      return t;
    }

    /* ── the overlays: one runner, because they differ only in which verb is asked ─────────────── */

    async function runOverlay(kind, aDs, bDs, R, ctx) {
      const GG = geometry();
      const bWins = windowsOf(bDs);
      if (!bWins.length) return fail('no-overlay-polygons', { input: 1 });
      /* (spatiotemporal-join) both inputs are 'shape': the overlap exists only where both do. */
      const kit = (kind === 'intersect') ? makeTimeKit(aDs, bDs, {}, R, 'shape') : null;
      if (kit && !kit.ok) return kit;
      const cand = candidateSource(bWins);
      const out = [];
      const led = makeGeoLedger();
      const subjects = aDs.features();
      for (const f of subjects) {
        if (!(await ctx.tick(1, subjects.length))) return fail('cancelled', { done: ctx.done(), total: subjects.length });
        const g = f && f.geometry;
        if (!g || !polygonsOf(g).length) continue;
        const base = props(f);
        const gb = bboxOf(g);
        const sa = (kit && kit.watching) ? kit.spanA(f) : null;

        if (kind === 'difference') {
          /* Taken against ALL of B at once. Subtracting one window at a time gives the same answer
             only if the windows do not overlap each other, and nothing in the registry says they do
             not — a second subtraction from an already-cut shape is not the same shape. */
          const near = [];
          cand.each(gb, 0, (w) => { near.push(w.geometry); return true; });
          let cut = g;
          if (near.length) {
            const m = GG.attempt.union(near);
            if (!led.ok(m)) continue;
            if (m.geometry) {
              const d = GG.attempt.difference(g, m.geometry);
              if (!led.ok(d)) continue;
              cut = d.geometry;
            }
          }
          if (!cut) continue;
          out.push({ type: 'Feature', properties: withProps(base, { _areaKm2: areaKm2(cut) }), geometry: cut });
          continue;
        }

        cand.each(gb, 0, (w) => {
          const r = GG.attempt.intersection(g, w.geometry);
          if (!led.ok(r)) return true;
          const res = r.geometry;
          if (!res) return true;
          /* ⚠ BOTH SIDES' COLUMNS SURVIVE, with A winning a collision, and the row says it came from
             a pair (`_overlayId`). Keeping only A would throw away the table the reader brought to
             the overlay; letting B win would rewrite the one they started from. */
          const row = withProps(withProps(w.props, base), { _overlayId: w.id, _areaKm2: areaKm2(res) });
          if (kit && kit.watching) kit.stamp(row, kit.pair(sa, kit.spanB({ properties: w.props })));
          out.push({
            type: 'Feature',
            properties: row,
            geometry: res,
          });
          return true;
        });
      }
      /* (time-spatial-base) the runner states how the inputs' periods combine (see vectorOutTime): an intersection exists only where
         both inputs do; a difference is a's shape with b removed, so it keeps a's period (no statement) */
      const ov = withGeoStats({ ok: true, features: out, validTime: kind === 'intersect' ? 'intersection' : undefined }, led);
      return kit ? withKit(ov, kit, ['shape', 'shape']) : ov;
    }

    /* ── union: every part of both inputs, exactly once (#R743) ─────────────────────────────────
       ⚠ UNION USED TO BE A BRANCH OF THE OVERLAY LOOP, AND THAT LOOP IS A LOOP OVER PAIRS. It asked
       the candidate source for the windows of B whose box meets this feature of A, and emitted one
       row per pair holding GG.union([a, b]). Two things follow, and both were shipped:

         · 離れている入力では答えが空になる。Two squares that do not touch produce no pair, so the
           loop emitted nothing at all and the op returned `{ ok: true }` over an empty dataset —
           a union in which neither operand appears. A feature of A that met no window of B was
           dropped for meeting nothing, and a window of B that met no feature of A was never read.
         · 重なっている入力では面積が壊れる。Each pair emitted the WHOLE of a plus the WHOLE of b,
           so n pairs carried the same land n times over and `_areaKm2` summed to several Earths.

       A union overlay has three kinds of part, and every point of either input belongs to exactly
       one of them: a ∩ b (carrying both tables), a − B (carrying A's), and b − A (carrying B's).
       Disjoint inputs are then not a special case at all — they are the run where the first kind is
       empty — which is what 「事例ではなく、その事例を生んだ構造を直す」 means here. `_overlaySide`
       says which kind a row is, because a table whose rows come from two different files and do not
       say so is not readable, and the reader cannot recover it from the columns (a row of b − A has
       A's columns absent, which is also what a null cell looks like). */
    async function runUnion(aDs, bDs, ctx) {
      const GG = geometry();
      const aWins = windowsOf(aDs);
      if (!aWins.length) return fail('no-overlay-polygons', { input: 0 });
      const bWins = windowsOf(bDs);
      if (!bWins.length) return fail('no-overlay-polygons', { input: 1 });

      const bCand = candidateSource(bWins);
      const aCand = candidateSource(aWins);
      const total = aWins.length + bWins.length;
      const out = [];
      const led = makeGeoLedger();

      /* ⚠ THE REMAINDER IS TAKEN AGAINST THE UNION OF THE NEIGHBOURS, not one at a time, for the
         reason the difference branch above gives: B's own windows may overlap each other, and
         subtracting them in turn cuts an already-cut shape. */
      const rest = (g, near) => {
        if (!near.length) return { ok: true, geometry: g };
        const m = GG.attempt.union(near);
        if (!m.ok) return m;
        if (!m.geometry) return { ok: true, geometry: g };
        return GG.attempt.difference(g, m.geometry);
      };

      for (const a of aWins) {
        if (!(await ctx.tick(1, total))) return fail('cancelled', { done: ctx.done(), total: total });
        const near = [];
        bCand.each(a.bbox, 0, (w) => { near.push(w); return true; });
        for (const w of near) {
          const r = GG.attempt.intersection(a.geometry, w.geometry);
          if (!led.ok(r)) continue;
          if (!r.geometry) continue;
          out.push({
            type: 'Feature',
            properties: withProps(withProps(w.props, a.props), { _overlayId: w.id, _overlaySide: 'both', _areaKm2: areaKm2(r.geometry) }),
            geometry: r.geometry,
          });
        }
        const only = rest(a.geometry, near.map((w) => w.geometry));
        if (!led.ok(only)) continue;
        if (only.geometry) {
          out.push({
            type: 'Feature',
            properties: withProps(a.props, { _overlaySide: 'a', _areaKm2: areaKm2(only.geometry) }),
            geometry: only.geometry,
          });
        }
      }

      for (const b of bWins) {
        if (!(await ctx.tick(1, total))) return fail('cancelled', { done: ctx.done(), total: total });
        const near = [];
        aCand.each(b.bbox, 0, (w) => { near.push(w.geometry); return true; });
        const only = rest(b.geometry, near);
        if (!led.ok(only)) continue;
        if (only.geometry) {
          out.push({
            type: 'Feature',
            properties: withProps(b.props, { _overlaySide: 'b', _areaKm2: areaKm2(only.geometry) }),
            geometry: only.geometry,
          });
        }
      }

      return withGeoStats({ ok: true, features: out, validTime: 'union' }, led);   /* (time-spatial-base) the bracket of both periods */
    }

    async function runDissolve(ds, params, R, ctx) {
      const GG = geometry();
      const by = (params.by == null || String(params.by).trim() === '') ? null : String(params.by);
      if (by && !hasField(ds, by)) return fail('unknown-field', { field: by });
      const groups = new Map(), led = makeGeoLedger();
      const dissolve = kernelDoor(GG, 'dissolveAsync');
      const tick = () => ctx.tick(0, ds.count);
      const cancelled = () => fail('cancelled', { done: ctx.done(), total: ds.count });
      const merge = async (geoms) => dissolve ? dissolve(geoms, tick) : GG.attempt.union(geoms);
      /* Merge each bounded input batch first. Binary levels keep a logarithmic number of
         aggregate geometries per group and merge connections across every batch boundary. */
      for await (const rows of featureChunks(ds)) {
        const batch = new Map();
        for (const f of rows) {
          if (!(await ctx.tick(1, ds.count))) return cancelled();
          const g = f?.geometry;
          if (!g || !polygonsOf(g).length) continue;
          const key = by ? String(props(f)[by]) : '';
          if (!groups.has(key)) groups.set(key, { levels: [], n: 0, first: props(f), failed: false });
          const group = groups.get(key);
          group.n++;
          if (!group.failed) {
            if (!batch.has(key)) batch.set(key, []);
            batch.get(key).push(g);
          }
        }
        for (const [key, geoms] of batch) {
          if (!(await tick())) return cancelled();
          const group = groups.get(key);
          let result = await merge(geoms);
          let level = 0;
          while (result.ok && result.geometry && group.levels[level]) {
            result = await merge([group.levels[level], result.geometry]);
            group.levels[level++] = null;
          }
          if (result.why === 'cancelled' || ctx.signal?.aborted) return cancelled();
          if (!led.ok(result)) { group.failed = true; group.levels.length = 0; }
          else if (result.geometry) group.levels[level] = result.geometry;
        }
      }
      if (!groups.size) return fail('no-features', { input: 0 });
      const out = [];
      for (const group of groups.values()) {
        if (!(await tick())) return cancelled();
        if (group.failed) continue;
        const parts = group.levels.reverse().filter(Boolean);
        const result = parts.length > 1 ? await merge(parts) : { ok: true, geometry: parts[0] };
        if (result.why === 'cancelled' || ctx.signal?.aborted) return cancelled();
        if (!led.ok(result) || !result.geometry) continue;
        const extra = { _dissolvedFrom: group.n, _areaKm2: areaKm2(result.geometry) };
        if (by) extra[by] = group.first[by];
        out.push({ type: 'Feature', properties: extra, geometry: result.geometry });
      }
      return withGeoStats({ ok: true, features: out }, led);
    }

    /* ── (gis-foundation-refine) the kernel's measures of a shape, as ops ──────────────────────────────
       ⚠ A DOOR THE KERNEL DOES NOT HAVE IS NOT AN EMPTY ANSWER. A build whose js/gis-geometry.js predates
       these doors answers `geometry-unavailable` naming the door, the refusal run() already gives a
       kernel that did not arrive — never a dataset of zero points. */
    function kernelDoor(GG, name) {
      const door = GG && GG.attempt && GG.attempt[name];
      return (typeof door === 'function') ? door : null;
    }

    async function runPointOf(which, ds, ctx) {
      const door = kernelDoor(geometry(), which);
      if (!door) return fail('geometry-unavailable', { kernel: 'geometry', op: which });
      const out = [];
      const led = makeGeoLedger();
      const rows = ds.features();
      for (let i = 0; i < rows.length; i++) {
        if (!(await ctx.tick(1, rows.length))) return fail('cancelled', { done: ctx.done(), total: rows.length });
        const f = rows[i];
        const g = f && f.geometry;
        if (!g) continue;
        const r = door(g);
        if (!led.ok(r)) continue;
        if (!r.geometry) continue;
        /* the row's columns, unchanged — a point standing for a row is still that row */
        out.push({ type: 'Feature', properties: withProps(props(f)), geometry: r.geometry });
      }
      return withGeoStats({ ok: true, features: out }, led);
    }

    async function runConvexHull(ds, params, R, ctx) {
      const door = kernelDoor(geometry(), 'convexHull');
      if (!door) return fail('geometry-unavailable', { kernel: 'geometry', op: 'convexHull' });
      const by = (params.by == null || String(params.by).trim() === '') ? null : String(params.by);
      if (by && !hasField(ds, by)) return fail('unknown-field', { field: by });
      /* grouped exactly as runDissolve groups: insertion order, the reader's own table's order */
      const groups = new Map();
      for (const f of ds.features()) {
        const g = f && f.geometry;
        if (!g) continue;
        const key = by ? String(props(f)[by]) : '';
        if (!groups.has(key)) groups.set(key, { geoms: [], first: props(f) });
        groups.get(key).geoms.push(g);
      }
      if (!groups.size) return fail('no-features', { input: 0 });
      const out = [];
      const led = makeGeoLedger();
      const grps = Array.from(groups.values());
      let lowerDimension = 0;
      for (let gi = 0; gi < grps.length; gi++) {
        if (!(await ctx.tick(1, grps.length))) return fail('cancelled', { done: ctx.done(), total: grps.length });
        const grp = grps[gi];
        /* the group as ONE geometry, so the kernel sees every position of it at once — the hull of
           the group, not a hull of hulls */
        const whole = (grp.geoms.length === 1) ? grp.geoms[0] : { type: 'GeometryCollection', geometries: grp.geoms };
        const r = door(whole);
        if (!led.ok(r)) continue;
        if (!r.geometry) continue;
        if (r.geometry.type !== 'Polygon' && r.geometry.type !== 'MultiPolygon') lowerDimension++;
        /* ⚠ only the grouping column survives, for the reason runDissolve gives */
        const extra = { _hullOf: grp.geoms.length, _hullVertices: (typeof r.vertices === 'number') ? r.vertices : null, _areaKm2: areaKm2(r.geometry) };
        if (by) extra[by] = grp.first[by];
        out.push({ type: 'Feature', properties: extra, geometry: r.geometry });
      }
      return withGeoStats({ ok: true, features: out }, led, lowerDimension ? { hullLowerDimension: lowerDimension } : null);
    }

    async function runSimplify(ds, params, R, ctx) {
      const preserve = params.preserveCoverage === true || params.preserveCoverage === 'true';
      const cover = coverGeometry(params.cover);
      if (!cover.ok) return cover;
      if (cover.value && !preserve) return fail('bad-param', { param: 'cover', detail: 'requires-preserveCoverage' });
      const name = preserve ? 'simplifyCoverage' : 'simplify';
      const door = kernelDoor(geometry(), name);
      if (!door) return fail('geometry-unavailable', { kernel: 'geometry', op: name });
      if (params.toleranceKm == null || String(params.toleranceKm).trim() === '') return fail('missing-param', { param: 'toleranceKm' });
      const tol = R.asNumber(params.toleranceKm);
      /* 0 is the identity, and the kernel accepts it; a negative distance is not a distance */
      if (tol == null || !(tol >= 0)) return fail('bad-param', { param: 'toleranceKm', value: params.toleranceKm });
      const out = [];
      const led = makeGeoLedger();
      /* the kernel's own counters, summed over the rows it answered for */
      const totals = { toleranceKm: tol, positionsBefore: 0, positionsAfter: 0, ringsBackedOff: 0, topology: null };
      const rows = ds.features();
      const simplifiedRow = (f, g) => {
        const extra = {};
        if (Object.prototype.hasOwnProperty.call(props(f), '_areaKm2')) extra._areaKm2 = areaKm2(g);
        return { type: 'Feature', properties: withProps(props(f), extra), geometry: g };
      };
      if (preserve) {
        if (ds.geometryType !== 'Polygon') return fail('geometry-type', { input: 0, expected: 'Polygon', geometryType: ds.geometryType });
        if (!(await ctx.tick(0, rows.length))) return fail('cancelled', { done: ctx.done(), total: rows.length });
        const members = rows.filter(f => f?.geometry);
        const r = door(members.map(f => f.geometry), tol, { cover: cover.value });
        if (!r.ok) return r;
        if (!(await ctx.tick(rows.length, rows.length))) return fail('cancelled', { done: ctx.done(), total: rows.length });
        const { geometries, ok, ...simplify } = r;
        return { ok: true, features: members.map((f, i) => simplifiedRow(f, geometries[i])), stats: { simplify } };
      }
      for (let i = 0; i < rows.length; i++) {
        if (!(await ctx.tick(1, rows.length))) return fail('cancelled', { done: ctx.done(), total: rows.length });
        const f = rows[i];
        const g = f && f.geometry;
        if (!g) continue;
        const r = door(g, tol);
        if (!led.ok(r)) continue;
        if (!r.geometry) continue;
        for (const k of ['positionsBefore', 'positionsAfter', 'ringsBackedOff']) if (typeof r[k] === 'number' && isFinite(r[k])) totals[k] += r[k];
        if (r.topology != null) totals.topology = String(r.topology);
        out.push(simplifiedRow(f, r.geometry));
      }
      return withGeoStats({ ok: true, features: out }, led, { simplify: totals });
    }

    /* ── grid (gis-foundation-refine) — see GRID_SHAPES for the constructions ──────────────────────── */

    /* Longitudes into [-180, 180). */
    function wrapLng(x) { return ((x + 180) % 360 + 360) % 360 - 180; }

    /* Merged column intervals [lo, hi] (inclusive). */
    function mergeRanges(rs) {
      rs.sort((a, b) => a[0] - b[0]);
      const out = [];
      for (const r of rs) {
        const last = out[out.length - 1];
        if (last && r[0] <= last[1] + 1) { if (r[1] > last[1]) last[1] = r[1]; } else out.push([r[0], r[1]]);
      }
      return out;
    }

    async function runGrid(ds, params, R, ctx) {
      const GG = geometry();
      const Rk = earthKm();
      const shapeDecl = DECL.grid.params.find((p) => p.name === 'shape');
      const shape = (params.shape == null || String(params.shape) === '') ? shapeDecl.default : String(params.shape);
      if (GRID_SHAPES.indexOf(shape) < 0) return fail('bad-param', { param: 'shape', value: shape, values: GRID_SHAPES.slice() });
      if (params.cellKm == null || String(params.cellKm).trim() === '') return fail('missing-param', { param: 'cellKm' });
      const cellKm = R.asNumber(params.cellKm);
      if (cellKm == null || !(cellKm > 0)) return fail('bad-param', { param: 'cellKm', value: params.cellKm });
      const A = cellKm * cellKm;

      /* ── the extent ── */
      let ext;
      if (params.bbox != null && String(params.bbox).trim() !== '') {
        const parts = String(params.bbox).split(',').map((x) => Number(x.trim()));
        if (parts.length !== 4 || parts.some((v) => !isFinite(v)) || parts[1] > parts[3] || parts[1] < -90 || parts[3] > 90) {
          return fail('bad-param', { param: 'bbox', value: params.bbox });
        }
        const bw = parts[0], be = parts[2];
        /* -180 → 180 is the whole turn; west > east crosses the seam (RFC 7946 §5.2). */
        const width = (be - bw >= 360) ? 360 : ((be >= bw) ? be - bw : be - bw + 360);
        ext = { w: wrapLng(bw), width: width, s: parts[1], n: parts[3] };
      } else {
        /* ⚠ THE INPUT'S EXTENT IS THE KERNEL'S bbox, THE SHORT WAY ROUND (RFC 7946 §5.2: west > east
           across the antimeridian), over the whole dataset as one collection — so points at 179.5° and
           −179.5° are one degree apart, which is what they are; a min/max box would have called them
           359° wide and gridded the planet. */
        const bdoor = kernelDoor(GG, 'bbox');
        if (!bdoor) return fail('geometry-unavailable', { kernel: 'geometry', op: 'bbox' });
        const all = [];
        for (const f of ds.features()) if (f && f.geometry) all.push(f.geometry);
        if (!all.length) return fail('input-has-no-geometry', { input: 0, id: ds.id, rows: ds.count });
        const br = bdoor({ type: 'GeometryCollection', geometries: all });
        if (!br.ok) return br;
        const b = br.value;
        if (!b) return fail('input-has-no-geometry', { input: 0, id: ds.id, rows: ds.count });
        const width = (b[0] === -180 && b[2] === 180) ? 360 : ((b[2] >= b[0]) ? b[2] - b[0] : b[2] - b[0] + 360);
        ext = { w: b[0], width: width, s: b[1], n: b[3] };
      }
      const fullTurn = ext.width >= 360;
      const W = ext.w, S = Math.max(-90, ext.s), N = Math.min(90, ext.n);

      /* ── clip: only an areal input has an area to cut to ── */
      const clipAsked = (params.clip == null) ? DECL.grid.params.find((p) => p.name === 'clip').default : (params.clip === true || String(params.clip) === 'true');
      const areal = ds.geometryType === 'Polygon';
      const clipMode = !clipAsked ? 'off' : (areal ? 'area' : 'input-not-areal');
      const wins = (clipMode === 'area') ? windowsOf(ds) : null;
      if (clipMode === 'area' && !wins.length) return fail('no-features', { input: 0 });
      const cand = wins ? candidateSource(wins) : null;

      /* The longitude intervals of the input's areas within [lo, hi] of latitude, in the extent's own
         frame (0 … width east of W). A window whose box meets no cell is never asked about again. */
      const frameIntervals = (lo, hi) => {
        if (!wins) return [[0, ext.width]];
        const out = [];
        for (const w of wins) {
          const b = w.bbox;
          if (!b || b[3] < lo || b[1] > hi) continue;
          for (const k of [-360, 0, 360]) {
            const a = Math.max(0, b[0] + k - W), z = Math.min(ext.width, b[2] + k - W);
            if (a <= z) out.push([a, z]);
          }
        }
        return out;
      };

      /* ── the lattice, row by row: each row says which columns exist and how to draw one ── */
      const rows = [];
      let construction, standardParallel = null;
      if (shape === 'square') {
        construction = 'equal-area-rows';
        const dLat = cellKm / (Math.PI * Rk / 180);
        const nRows = Math.max(1, Math.ceil((N - S) / dLat));
        for (let r = 0; r < nRows; r++) {
          const p1 = S + r * dLat;
          if (p1 >= 90) break;
          const p2 = Math.min(90, p1 + dLat);
          const ds_ = Math.sin(p2 * D2R) - Math.sin(p1 * D2R);
          let dLon = (A / (Rk * Rk * ds_)) / D2R;
          let ncols;
          if (fullTurn || dLon >= 360) {
            /* A whole turn is tiled by a whole number of cells, so the last does not lie on the first;
               the step moves by less than half a cell and the area column records the difference. */
            ncols = Math.max(1, Math.round(360 / Math.min(dLon, 360)));
            dLon = 360 / ncols;
          } else ncols = Math.max(1, Math.ceil(ext.width / dLon));
          const ranges = mergeRanges(frameIntervals(p1, p2).map(([a, z]) => [
            Math.max(0, Math.floor(a / dLon)), Math.min(ncols - 1, Math.floor(z / dLon)),
          ]).filter(([a, z]) => a <= z));
          rows.push({
            r: r, ranges: ranges,
            ring: (c) => {
              const x0 = W + c * dLon, x1 = x0 + dLon;
              return [[x0, p1], [x1, p1], [x1, p2], [x0, p2], [x0, p1]];
            },
          });
        }
      } else {
        construction = 'lambert-cylindrical-equal-area';
        standardParallel = (S + N) / 2;
        const c0 = Math.cos(standardParallel * D2R);
        const Y = (lat) => Rk * Math.sin(lat * D2R) / c0;
        const invLng = (x) => W + (x / (Rk * c0)) / D2R;
        const invLat = (y) => { const t = y * c0 / Rk; return t >= 1 ? 90 : (t <= -1 ? -90 : Math.asin(t) / D2R); };
        /* A regular pointy-top hexagon of area A: side a, half-width hx = (√3/2)a, quarter-height
           hy = a/2, area 6·hx·hy. Every vertex lies on the lattice (i·hx, j·hy), so two neighbours
           compute a shared vertex from the same integers and get the same float — the cells meet
           exactly, with no sliver between them. */
        let hx = Math.sqrt(3) / 2 * Math.sqrt(2 * A / (3 * Math.sqrt(3)));
        const xWidth = Rk * c0 * ext.width * D2R;
        let ncolsFull = null;
        if (fullTurn) {
          /* A whole turn holds a whole number of cells; widened or narrowed by less than half a cell,
             with the height moved to keep the area exactly A. */
          ncolsFull = Math.max(1, Math.round(xWidth / (2 * hx)));
          hx = xWidth / (2 * ncolsFull);
        }
        const hy = A / (6 * hx);
        const Y0 = Y(S), Yn = Y(N);
        const nRows = Math.max(1, Math.ceil((Yn - Y0) / (3 * hy)) + 1);
        const DX = [0, 1, 1, 0, -1, -1], DY = [-2, -1, 1, 2, 1, -1];
        for (let r = 0; r < nRows; r++) {
          const odd = r & 1, cy = 3 * r;
          const latLo = invLat(Y0 + (cy - 2) * hy), latHi = invLat(Y0 + (cy + 2) * hy);
          if (latLo >= 90) break;
          const ncols = ncolsFull != null ? ncolsFull : Math.max(1, Math.ceil((xWidth / hx + 1 - odd) / 2));
          const toX = (lngOff) => Rk * c0 * lngOff * D2R;
          const ranges = mergeRanges(frameIntervals(latLo, latHi).map(([a, z]) => [
            Math.max(0, Math.ceil((toX(a) / hx - 1 - odd) / 2)), Math.min(ncols - 1, Math.floor((toX(z) / hx + 1 - odd) / 2)),
          ]).filter(([a, z]) => a <= z));
          rows.push({
            r: r, ranges: ranges,
            ring: (c) => {
              const cx = 2 * c + odd;
              const ring = [];
              for (let k = 0; k < 6; k++) ring.push([invLng((cx + DX[k]) * hx), invLat(Y0 + (cy + DY[k]) * hy)]);
              ring.push([ring[0][0], ring[0][1]]);
              return ring;
            },
          });
        }
      }

      /* ── counted before anything is built ── */
      let candidates = 0;
      for (const row of rows) for (const [a, z] of row.ranges) candidates += z - a + 1;
      const maxCells = Math.floor(GRID_BUDGET_BYTES / GRID_BYTES_PER_CELL[shape]);
      if (candidates > maxCells) {
        return fail('grid-too-many-cells', { cells: candidates, maxCells: maxCells, cellKm: cellKm, shape: shape, budgetBytes: GRID_BUDGET_BYTES, bytesPerCell: GRID_BYTES_PER_CELL[shape] });
      }

      const out = [];
      const led = makeGeoLedger();
      let outside = 0, collapsed = 0, aMin = null, aMax = null;
      for (const row of rows) {
        for (const [a, z] of row.ranges) {
          for (let c = a; c <= z; c++) {
            if (!(await ctx.tick(1, candidates))) return fail('cancelled', { done: ctx.done(), total: candidates });
            let ring = row.ring(c);
            let lo = Infinity, hi = -Infinity, bs = Infinity, bn = -Infinity;
            for (const p of ring) { if (p[0] < lo) lo = p[0]; if (p[0] > hi) hi = p[0]; if (p[1] < bs) bs = p[1]; if (p[1] > bn) bn = p[1]; }
            /* the frame runs east of W and may pass 180°; a cell wholly past it is the cell 360° west */
            if (lo >= 180) { ring = ring.map((p) => [p[0] - 360, p[1]]); lo -= 360; hi -= 360; }
            const cell = { type: 'Polygon', coordinates: [ring] };
            const full = areaKm2(cell);
            /* a cell a pole has cut down to nothing is not a cell */
            if (!(full > 0)) { collapsed++; continue; }
            const straddles = lo < 180 && hi > 180;
            let geom = cell;
            if (wins) {
              /* a cell across the seam is asked about every longitude: a box from 179.5 to 180.5 would
                 miss the window at -179.8 that it actually covers */
              const box = straddles ? [-180, bs, 180, bn] : [lo, bs, hi, bn];
              const pieces = [];
              let lost = false;
              cand.each(box, 0, (w) => {
                const ir = GG.attempt.intersection(cell, w.geometry);
                if (!led.ok(ir)) { lost = true; return false; }
                if (ir.geometry) pieces.push(ir.geometry);
                return true;
              });
              if (lost) continue;
              if (!pieces.length) { outside++; continue; }
              if (pieces.length === 1) geom = pieces[0];
              else {
                /* two windows that share a border both cut a piece of one cell; the cell is their union */
                const ur = GG.attempt.union(pieces);
                if (!led.ok(ur)) continue;
                geom = ur.geometry;
              }
            } else if (straddles) {
              /* ⚠ THE KERNEL SPLITS AT THE SEAM, NOT THIS FILE: a union of one shape comes back in the
                 kernel's own representation (split into its [-180,180] windows), the same one every
                 clipped cell above arrives in. */
              const ur = GG.attempt.union([cell]);
              if (!led.ok(ur)) continue;
              geom = ur.geometry;
            }
            if (!geom) { outside++; continue; }
            if (aMin == null || full < aMin) aMin = full;
            if (aMax == null || full > aMax) aMax = full;
            const id = row.r + ':' + c;
            out.push({
              type: 'Feature', id: id,
              properties: { _gridId: id, _gridRow: row.r, _gridCol: c, _areaKm2: areaKm2(geom), _gridFullKm2: full },
              geometry: geom,
            });
          }
        }
      }
      /* west > east when the extent crosses the antimeridian — the bbox convention the parameter reads */
      const east = fullTurn ? W + 360 : ((W + ext.width > 180) ? W + ext.width - 360 : W + ext.width);
      const stats = {
        grid: {
          shape: shape, cellKm: cellKm, cellKm2: A, construction: construction,
          standardParallel: standardParallel, offset: (shape === 'hexagon') ? 'odd-r' : null,
          extent: [W, S, east, N], crossesAntimeridian: !fullTurn && (W + ext.width > 180),
          clip: clipMode, rows: rows.length, candidates: candidates, cells: out.length,
          outside: outside, poleCollapsed: collapsed,
          /* the area of an UNCLIPPED cell, smallest and largest: equal to cellKm² away from a pole or a
             whole-turn row, and the column itself is on every row */
          fullAreaMinKm2: aMin, fullAreaMaxKm2: aMax, maxCells: maxCells,
        },
      };
      return withGeoStats({ ok: true, features: out, stats: stats }, led);
    }

    /* ── relate: the spatial WHERE ────────────────────────────────────────────────────────────── */

    /* 0 or the measured distance when the relation holds, null when it does not — so the caller
       gets the verdict and the number from one call. */
    /* ⚠ THE VERDICT AND THE FAILURE ARE NO LONGER THE SAME null (#R743). Every arm of this used to
       answer null both for 「その関係にない」 and for 「答えられなかった」, and the caller read both
       as 「この行は残さない」 — so a throwing clipper silently made a spatial WHERE stricter. The
       distance arm was the plainest: 「測れなかった」 became 「500 m より遠い」. */
    function relateOne(GG, g, w, predicate, maxKm) {
      if (predicate === 'intersects') { const r = GG.attempt.intersects(g, w); return r.ok ? { ok: true, d: r.value ? 0 : null } : r; }
      if (predicate === 'within') { const r = GG.attempt.within(g, w); return r.ok ? { ok: true, d: r.value ? 0 : null } : r; }
      if (predicate === 'contains') { const r = GG.attempt.contains(g, w); return r.ok ? { ok: true, d: r.value ? 0 : null } : r; }
      if (predicate === 'nearer-than') {
        const r = GG.attempt.distanceKm(g, w);
        /* ⚠ 「比べる部分が無かった」 IS NOT A FAILURE TO MEASURE THE PAIR — an empty geometry is
           simply not within maxKm of anything, and refusing the whole run over one would make a
           single empty row poison a dataset. */
        if (!r.ok) return (r.why === 'no-comparable-parts') ? { ok: true, d: null } : r;
        return { ok: true, d: (r.value != null && r.value <= maxKm) ? r.value : null };
      }
      return { ok: false, why: 'unknown-predicate', detail: { predicate: predicate } };
    }

    async function runRelate(aDs, bDs, params, R, ctx) {
      const GG = geometry();
      const predicate = (params.predicate == null) ? 'intersects' : String(params.predicate);
      if (RELATE_PREDICATES.indexOf(predicate) < 0) return fail('bad-param', { param: 'predicate', value: predicate, values: RELATE_PREDICATES });
      let maxKm = null;
      if (predicate === 'nearer-than') {
        maxKm = R.asNumber(params.maxKm);
        if (maxKm == null) return fail('missing-param', { param: 'maxKm' });
        if (!(maxKm >= 0)) return fail('bad-param', { param: 'maxKm', value: params.maxKm });
      }
      const { rows: others, candidates: cand } = prepareJoinRight(bDs.features(), 0, GG, null, false);
      if (!others.length) return fail('no-features', { input: 1 });
      const pad = (predicate === 'nearer-than') ? maxKm : 0;
      const subjects = aDs.features();
      const out = [];
      const led = makeGeoLedger();
      for (const f of subjects) {
        if (!(await ctx.tick(1, subjects.length))) return fail('cancelled', { done: ctx.done(), total: subjects.length });
        const g = f && f.geometry;
        if (!g) continue;
        const gb = joinBounds(GG, g);
        let best = null, hit = false;

        if (predicate === 'disjoint') {
          /* ⚠ disjoint CANNOT USE THE PREFILTER AS A REJECTION. The pairs whose boxes miss are
             exactly the pairs it is true for, so skipping them would skip the answer. It is the one
             predicate that has to look at every other feature, and a box that misses is still a
             proof that those two do not touch — so the box is used the other way round, as an
             acceptance. */
          hit = true;
          let failed = false;
          cand.each(gb, 0, (o) => {
            const r = GG.attempt.intersects(g, o.geometry);
            /* ⚠ disjoint IS THE PREDICATE A FAILURE LOOKS MOST LIKE. `!intersects` answered false on
               a throwing clipper, which this loop read as 「触れていない」 — so the one arm that
               asserts a NEGATIVE about every other feature was the one that asserted it from an
               error. A pair it could not measure means this row's verdict is unknown, not true. */
            if (!led.ok(r)) { failed = true; hit = false; return false; }
            if (!r.value) return true;
            hit = false;
            return false;
          });
          if (failed) continue;
        } else {
          cand.each(gb, pad, (o) => {
            const r = relateOne(GG, g, o.geometry, predicate, maxKm);
            if (!led.ok(r)) return true;
            const d = r.d;
            if (d == null) return true;
            hit = true;
            if (best == null || d < best) best = d;
            /* Only the nearest matters for a distance; for a yes/no the first yes is the answer. */
            return (predicate === 'nearer-than');
          });
        }

        if (!hit) continue;
        /* The measurement is kept, not just the verdict: 500 m 以内 and 「そのうち何 m か」 are the
           same query, and throwing the number away would make the second one a second pass over
           the same two datasets. */
        if (predicate === 'nearer-than' && best != null) {
          out.push({ type: 'Feature', properties: withProps(props(f), { _distanceKm: best }), geometry: g });
        } else out.push(f);
      }
      const model = predicate === 'nearer-than' && GG.distanceAccuracy ? { distanceAccuracy: GG.distanceAccuracy() } : {};
      return withGeoStats({ ok: true, features: out }, led, model);
    }

    /* Hyndman & Fan type 7 (see AGG_STATS): h = (n−1)·p/100, linear between the two order statistics
       either side of it. null over no values — there is no percentile of nothing. */
    function percentileOf(vals, p) {
      if (!vals || !vals.length) return null;
      const xs = Float64Array.from(vals).sort();
      const h = (xs.length - 1) * p / 100;
      const lo = Math.floor(h), hi = Math.min(xs.length - 1, lo + 1);
      return xs[lo] + (h - lo) * (xs[hi] - xs[lo]);
    }

    /* The SAMPLE standard deviation (n − 1). Two passes — mean first, then the squared deviations from
       it — because the one-pass Σx² − (Σx)²/n form loses every digit when the values are large and
       close together (a column of elevations near 3,000 m, say). null below two values: the variance
       of one value is not defined, and 0 would be the claim 「ばらつきが無い」. */
    function sampleStdev(vals) {
      if (!vals || vals.length < 2) return null;
      let m = 0;
      for (const v of vals) m += v;
      m /= vals.length;
      let ss = 0;
      for (const v of vals) ss += (v - m) * (v - m);
      return Math.sqrt(ss / (vals.length - 1));
    }

    async function runAggregate(polyDs, memberDs, params, R, ctx) {
      const GG = geometry();
      const stat = (params.stat == null) ? 'count' : String(params.stat);
      const allowed = DECL.aggregate.params[0].values;
      if (allowed.indexOf(stat) < 0) return fail('bad-param', { param: 'stat', value: stat, values: allowed });
      const field = (params.field == null) ? null : String(params.field);
      if (stat !== 'count') {
        if (!field) return fail('missing-param', { param: 'field' });
        if (!hasField(memberDs, field)) return fail('unknown-field', { field: field });
      }
      /* (#R783) 「この量をこの方法で集計してよいか」 — asked of js/gis-units.js, never decided here.
         See aggregationVerdict for what each verdict does and for why an undeclared quantity leaves
         this run bit-for-bit what it was. */
      const qs = quantityFor(params.quantity, memberDs, field);
      if (!qs.ok) return qs;
      /* (#R819) 面積の重みを、どの面積で。Validated here so the refusal carries the vocabulary, and
         defaulted from the declaration rather than from a literal — the rule `zonal`'s `boundary`
         states, for the same reason. */
      const wDecl = DECL.aggregate.params.find((p) => p.name === 'weightBy');
      const weightBy = (params.weightBy == null || String(params.weightBy) === '') ? wDecl.default : String(params.weightBy);
      if (wDecl.values.indexOf(weightBy) < 0) return fail('bad-param', { param: 'weightBy', value: params.weightBy, values: wDecl.values.slice() });
      /* ⚠ A BASIS NAMED ON A STAT THAT DOES NOT WEIGHT IS REFUSED, NOT IGNORED. 「区域内の面積で
         重み付けたい」 written on a `mean` is a reader asking for arithmetic they did not select, and
         answering it with the plain mean would hand back a number under their instruction. */
      if (params.weightBy != null && String(params.weightBy) !== '' && stat !== 'areaWeightedMean') {
        return fail('bad-param', { param: 'weightBy', value: String(params.weightBy), detail: 'weight-basis-is-a-reading-of-areaWeightedMean' });
      }
      /* (gis-foundation-refine) `p` is a reading of `percentile` and of nothing else — refused on
         another stat for the reason weightBy is, and required on percentile because a percentile
         nobody named is not a statistic. 0 and 100 are the minimum and the maximum, and allowed. */
      const pGiven = params.p != null && String(params.p).trim() !== '';
      let pct = null;
      if (stat === 'percentile') {
        if (!pGiven) return fail('missing-param', { param: 'p' });
        pct = R.asNumber(params.p);
        if (pct == null || pct < 0 || pct > 100) return fail('bad-param', { param: 'p', value: params.p, min: 0, max: 100 });
      } else if (pGiven) {
        return fail('bad-param', { param: 'p', value: String(params.p), detail: 'p-is-a-reading-of-percentile' });
      }
      const agg = aggregationVerdict(qs.spec, stat, 'space');
      let weight = null;
      if (agg.verdict === 'refused') {
        const d = { stat: stat, why: agg.why || null, remedy: agg.remedy || null, quantity: agg.quantity || null };
        return fail('aggregation-refused', d);
      }
      /* ⚠ A WEIGHT COMES BACK ON 'allowed' TOO — `areaWeightedMean` is allowed WITH weight 'area',
         and that is the rule that produced the number, so it travels into the answer and the recipe
         exactly as the refused one does. */
      if (agg.verdict === 'allowed') weight = agg.weight || null;
      if (agg.verdict === 'needs-weight') {
        weight = agg.weight || null;
        /* ⚠ THE WEIGHT THIS OP HAS IS AREA, AND ONLY THROUGH THE STAT THAT SAYS SO. Quietly turning
           a `mean` into an area-weighted one would change a number under a name the reader chose;
           `areaWeightedMean` is the door, and the refusal names it. A `denominator` weight is a
           column nobody has named, so it is the reader's to supply and not this op's to invent. */
        const d = { stat: stat, weight: weight, why: agg.why || null, remedy: agg.remedy || null };
        return fail('aggregation-needs-weight', d);
      }
      /* A percentile's default column names WHICH one — 'percentile_v' twice over one table would be
         two different statistics under one name, refused the second time as output-column-in-use. */
      const outName = (params.outName != null && String(params.outName).trim() !== '')
        ? String(params.outName).trim()
        : (stat === 'count' ? 'count' : (stat === 'percentile' ? 'p' + String(pct) + '_' + field : stat + '_' + field));
      /* Which stats need every value of the zone, not a running total. */
      const keepsValues = (stat === 'median' || stat === 'percentile' || stat === 'stdev');
      /* Writing over a column the polygons already carry would destroy data the reader imported,
         and doing it silently would make the loss invisible until the next op read the wrong column. */
      if (hasField(polyDs, outName)) return fail('output-column-in-use', { name: outName });
      /* (spatiotemporal-join) 区域ごとの集計は、その区域が有効だった間に有効だった member だけで。
         The zone is the 'shape' and the members are the 'attribute': the answer holds over the span in
         which the members it was made from are stated, inside the zone's own. */
      const kit = makeTimeKit(polyDs, memberDs, params, R, 'attribute');
      if (!kit.ok) return kit;
      const timed = kit.watching || !!kit.when;

      /* ⚠ ONE ROW PER MEMBER FEATURE, not per position (#R729 flattened a MultiPoint into its
         points, which counted a single record as several). A feature is one thing the reader
         counted, whatever shape it has. Read once with its box so a 50,000-row dataset is not
         walked through its geometry accessors again for every polygon. */
      const members = [];
      const memberRows = memberDs.features();
      for (let row = 0; row < memberRows.length; row++) {
        const f = memberRows[row];
        const g = f && f.geometry;
        if (!g) continue;
        /* (#R783) 面積は、使う stat のときだけ測る。It is the member's OWN ground area and it does
           not depend on the zone, so it is measured once per member rather than once per pair.
           ⚠ (#R819) AND ONLY FOR THE BASIS THAT ASKS FOR IT. The intersection's area DOES depend
           on the zone, so it cannot be measured here at all — and measuring the member's own as well
           would be a clip's worth of arithmetic nothing reads. */
        members.push({
          /* `row` is input 1's own order — the tie rule of `majority` reads it, never the order the
             index happened to visit in. */
          row: row, span: timed ? kit.spanB(f) : null,
          geometry: g, bbox: bboxOf(g), raw: (field ? props(f)[field] : null),
          areaKm2: (stat === 'areaWeightedMean' && weightBy === 'memberArea') ? areaKm2(g) : null,
        });
      }

      /* ⚠ THE PAIRS ARE NO LONGER ENUMERATED (#R735). This was 「面をループ × member をループ」, and
         the file's own note on boxesMeet said what that meant: the box test turns the constant down
         and leaves O(n·m). js/gis-index.js is asked once for the members and queried per polygon. */
      const cand = candidateSource(members);
      const zones = polyDs.features();
      const led = makeGeoLedger();
      const out = [];
      for (const f of zones) {
        if (!(await ctx.tick(1, zones.length))) return fail('cancelled', { done: ctx.done(), total: zones.length });
        const g = f && f.geometry;
        if (!g || !polygonsOf(g).length) continue;
        const gb = bboxOf(g);
        let n = 0, skipped = 0, sum = 0, min = null, max = null;
        const zoneSpan = timed ? kit.spanA(f) : null;
        let bLo = null, bHi = null;
        /* (#R783) Σ(value·km²) と Σkm²，`areaWeightedMean` のときだけ動く。 */
        let wsum = 0, wtot = 0, noWeight = 0;
        /* (gis-foundation-refine) the values themselves for the order statistics and the spread, and
           the tallies for the mode — each only for the stat that reads it. */
        const vals = keepsValues ? [] : null;
        const tally = (stat === 'majority') ? new Map() : null;
        cand.each(gb, 0, (m) => {
          if (!kit.admits(zoneSpan, m.span)) return true;
          /* ⚠ 「この面に重なるもの」, asked of the one predicate. #R729 asked point-in-polygon, which
             is the same answer for a point and no answer at all for the roads and parcels a reader
             brings to a 区域別集計. A line that crosses the boundary counts for this polygon AND for
             its neighbour, which is what 「重なる」 means and is why `_areaKm2` is on the row: a
             reader dividing by area can see that the parts do not partition. */
          /* ⚠ A MEMBER THE GEOMETRY COULD NOT ANSWER ABOUT IS NOT A MEMBER OUTSIDE THE ZONE (#R743).
             This file already refuses to let a value it cannot read vanish (`_statSkipped`, below);
             a pair it cannot MEASURE was the one loss with no counter, and it lands straight in the
             number the reader reads as 「この区域の件数」. */
          const ir = GG.attempt.intersects(m.geometry, g);
          if (!led.ok(ir)) return true;
          if (!ir.value) return true;
          /* ⚠ (gis-foundation-refine) 区域の member は「地面を共有するもの」。geom-4 の `intersects` は
             OGC どおり閉じた集合で答えるので、辺だけを共有する隣の区画も true になる——述語としては正しいが、
             「この区域の件数」に隣の区画を数えれば、区分の合計は境界の数だけ膨らむ。面どうしのときだけ
             交差の中身を訊く（geom-3 までの member の規則そのもの）。点と線は今までどおり閉じた集合で、
             境界をまたぐ線が両側に数えられるのは上の註のとおり。 */
          if (GG.hasArea(m.geometry) && GG.hasArea(g)) {
            const ix = GG.attempt.intersection(m.geometry, g);
            if (!led.ok(ix)) return true;
            if (!ix.geometry) return true;
          }
          n++;
          if (m.span) { if (bLo == null || m.span.start < bLo) bLo = m.span.start; if (bHi == null || m.span.endEx > bHi) bHi = m.span.endEx; }
          if (stat === 'count') return true;
          /* ⚠ THE MODE COUNTS VALUES BY IDENTITY, NOT AS NUMBERS: a land-cover code or a municipality
             code is the ordinary column it is asked of, and asNumber would make "01100" and "1100" one
             value. Only an empty cell is skipped. */
          if (tally) {
            if (R.isEmpty(m.raw)) { skipped++; return true; }
            const key = String(m.raw).trim();
            const t = tally.get(key);
            if (t) { t.n++; if (m.row < t.row) { t.row = m.row; t.raw = m.raw; } }
            else tally.set(key, { n: 1, row: m.row, raw: m.raw });
            return true;
          }
          const v = R.asNumber(m.raw);
          /* ⚠ A member inside the polygon whose value cannot be a number is COUNTED AS SKIPPED, not
             dropped in silence. A mean over 12 of 400 is not the mean the reader asked for, and
             `_statSkipped` is the only thing that can tell them so. */
          if (v == null) { skipped++; return true; }
          sum += v;
          if (min == null || v < min) min = v;
          if (max == null || v > max) max = v;
          if (vals) vals.push(v);
          if (stat === 'areaWeightedMean') {
            let a = m.areaKm2;
            if (weightBy === 'intersectionArea') {
              /* ⚠ THE SECOND QUESTION, ASKED SEPARATELY FROM THE FIRST. `intersects` above decided
                 MEMBERSHIP; this decides CONTRIBUTION, and the two differ for exactly the things a
                 reader brings to a 区域別集計 — a parcel straddling the border, a line, a shape that
                 shares an edge. js/gis-geometry.js answers an empty intersection with `geometry:null`
                 and `ok:true` (a point or a line has no interior to intersect), so 「触れているだけ」
                 arrives here as 0 km² and lands in the counter below instead of in the weight. */
              const ia = GG.attempt.intersection(m.geometry, g);
              /* ⚠ AND A PAIR IT COULD NOT MEASURE IS NOT A PAIR WITH NO OVERLAP (#R743). The ledger
                 is the same one the membership test reports through: a clipper that threw must not
                 become 「この地物は区域の外」 inside a total the reader divides by. */
              if (!led.ok(ia)) return true;
              a = ia.geometry ? areaKm2(ia.geometry) : 0;
            }
            /* ⚠ A MEMBER WITH NO AREA CARRIES NO WEIGHT, AND IT IS COUNTED. A point has no ground,
               so weighting by it is not defined — and dropping it in silence would make the answer
               「面積で重み付けた平均」 over a set the reader was never told was smaller. Under
               'intersectionArea' the same counter also holds a member whose overlap with the zone
               has no area, which is the same fact about the same member: it is in the zone and it
               weighs nothing. ⚠ It is NOT the same counter as `_statSkipped` — 「値が読めない」 and
               「地面を持たない」 are two different things for the reader to go and fix. */
            if (a == null || !(a > 0)) { noWeight++; return true; }
            wsum += v * a; wtot += a;
          }
          return true;
        });
        const used = n - skipped;
        let value;
        if (stat === 'count') value = n;
        else if (stat === 'sum') value = used ? sum : null;
        else if (stat === 'mean') value = used ? sum / used : null;
        else if (stat === 'areaWeightedMean') value = (wtot > 0) ? (wsum / wtot) : null;
        else if (stat === 'min') value = min;
        else if (stat === 'max') value = max;
        else if (stat === 'median') value = percentileOf(vals, 50);
        else if (stat === 'percentile') value = percentileOf(vals, pct);
        else if (stat === 'stdev') value = sampleStdev(vals);
        else if (stat === 'majority') value = null;
        /* A stat added to AGG_STATS and not here is refused by name rather than answered as max —
           the unconditional `else` this chain used to end in. */
        else return fail('op-not-wired', { op: 'aggregate', stat: stat });
        const extra = { _areaKm2: areaKm2(g) };
        if (tally) {
          /* The winner, how many members carried it, and how many OTHER values carried as many — a
             mode that won a tie is not the same claim as one that won outright. */
          let best = null;
          for (const t of tally.values()) if (!best || t.n > best.n || (t.n === best.n && t.row < best.row)) best = t;
          let ties = 0;
          if (best) for (const t of tally.values()) if (t !== best && t.n === best.n) ties++;
          value = best ? best.raw : null;
          extra._majorityCount = best ? best.n : 0;
          extra._majorityTies = ties;
        }
        extra[outName] = value;
        if (kit.watching) kit.stamp(extra, kit.pair(zoneSpan, bLo == null ? null : { start: bLo, endEx: bHi }));
        if (stat !== 'count') extra._statSkipped = skipped;
        if (stat === 'areaWeightedMean') {
          /* ⚠ 使った重みは行に載る。The row is what gets joined, exported and compared months later
             — the argument `_boundary` makes in runZonal — and a weighted mean whose weight total is
             not beside it cannot be checked. */
          extra._weightKm2 = wtot;
          extra._statNoWeight = noWeight;
          /* (#R819) 同じ列名の下に 2 つの算術があるので、どちらだったかが行に載る。Without it
             `_weightKm2` is a total whose meaning depends on a parameter the row does not carry, and
             two tables computed a month apart cannot be told apart at all. */
          extra._weightBy = weightBy;
        }
        out.push({ type: 'Feature', properties: withProps(props(f), extra), geometry: g });
      }
      /* (#R783) 実行した規則は答えとレシピの両方に残る。⚠ `resolved` is written ONLY when there was
         something to say, so an existing call registers the record it has always registered. */
      const rule = aggregationRecord(agg, qs.spec, weight, qs.from, (stat === 'areaWeightedMean') ? weightBy : null);
      const res = withGeoStats({ ok: true, features: out }, led, rule ? { aggregation: rule } : null);
      if (res.ok && rule && (qs.spec != null || agg.verdict !== 'undeclared')) res.resolved = { aggregation: rule };
      return withKit(res, kit);
    }

    /* ── the grid runners (#R735) ───────────────────────────────────────────────────────────────
       ⚠ NONE OF THE ARITHMETIC IS HERE. js/gis-raster.js owns 「格子とは何か」 — where a pixel is,
       what it is worth in km², what a void does to a mean — exactly as js/gis-geometry.js owns shapes.
       What these functions do is the part that is this file's: resolve the parameters a reader chose,
       decide which column the answer is written into, and refuse rather than write over data. */

    /* Which band the reader picked, by the NAME the registry publishes as the grid's column (see
       js/gis-datasets.js addRaster). A name that is not a band is refused with the list, because
       「そのバンドは無い」 with no list leaves the reader guessing. */
    function bandIndexOf(ds, name) {
      const bands = Array.isArray(ds.bands) ? ds.bands : [];
      if (name == null || String(name).trim() === '') return { ok: true, index: 0 };
      const want = String(name);
      for (let i = 0; i < bands.length; i++) if (String(bands[i].name) === want) return { ok: true, index: i };
      return { ok: false, res: fail('unknown-band', { band: want, bands: bands.map((b) => String(b.name)) }) };
    }

    async function prepareRaster(ctx, ...inputs) {
      for (const [ds, indexes] of inputs) {
        if (!ds.loadBand) continue;
        for (const index of indexes) {
          if (ctx?.signal?.aborted) return fail('cancelled');
          try { await ds.loadBand(index); }
          catch (error) { return fail('read-failed', { id: ds.id, bandIndex: index, error: String(error?.message || error) }); }
        }
        if (ctx?.signal?.aborted) return fail('cancelled');
      }
      return null;
    }

    async function runSample(ptDs, rasDs, params, R, ctx) {
      const RK = rasterKernel();
      const b = bandIndexOf(rasDs, params.band);
      if (!b.ok) return b.res;
      const method = (params.method == null || String(params.method) === '') ? 'nearest' : String(params.method);
      /* ⚠ (#R752) ASKED OF THE KERNEL, not of a copy kept here. run() has already refused this step
         if the raster kernel is absent (`needsRaster`), so a null answer at this point means the
         kernel is mounted and cannot say — which is a refusal in its own right rather than a reason
         to accept whatever was typed. */
      const allowed = paramValues(DECL.sample, 'method');
      if (!allowed) return fail('raster-unavailable', { param: 'method' });
      if (allowed.indexOf(method) < 0) return fail('bad-param', { param: 'method', value: method, values: allowed });
      const band = (rasDs.bands[b.index] || {});
      const outName = (params.outName != null && String(params.outName).trim() !== '') ? String(params.outName).trim() : String(band.name || 'value');
      if (hasField(ptDs, outName)) return fail('output-column-in-use', { name: outName });

      const unreadable = await prepareRaster(ctx, [rasDs, [b.index]]);
      if (unreadable) return unreadable;
      const pts = ptDs.features();
      const out = [];
      let read = 0, outside = 0, voids = 0, partial = 0, skipped = 0;
      for (const f of pts) {
        if (!(await ctx.tick(1, pts.length))) return fail('cancelled', { done: ctx.done(), total: pts.length });
        const g = f && f.geometry;
        const c = g && g.coordinates;
        /* ⚠ A MultiPoint IS ONE ROW WITH SEVERAL POSITIONS, and `accepts:['Point']` folds Multi* into
           its singular — so one arrives here legitimately and there is no single value to write for it.
           It is marked and counted rather than passed through bare: a row that is missing the column
           everything else has would read as 「格子に穴があった」, which is a different claim. */
        if (!isPos(c)) {
          out.push({ type: 'Feature', properties: withProps(props(f), { _sampleSkipped: true }), geometry: g });
          skipped++;
          continue;
        }
        const r = RK.sample(rasDs, b.index, c[0], c[1], { method: method });
        const extra = {};
        /* ⚠ THREE DIFFERENT ANSWERS, THREE DIFFERENT COLUMNS' WORTH OF TRUTH — and they are not the
           same claim. `null` with `_sampleOutside` means the point is not on this grid at all;
           `null` with nothing means the grid covers it and holds no value there; a number means a
           reading. Collapsing all three to `null` is how a 「データが無い」 becomes indistinguishable
           from 「範囲外を訊いた」, and the second one is a mistake the reader can fix. */
        if (!r || !r.ok) { extra[outName] = null; extra._sampleOutside = true; outside++; }
        else if (r.value == null) { extra[outName] = null; voids++; }
        else { extra[outName] = r.value; read++; if (r.partial) { extra._samplePartial = true; partial++; } }
        out.push({ type: 'Feature', properties: withProps(props(f), extra), geometry: g });
      }
      return { ok: true, features: out, stats: { read: read, outside: outside, nodata: voids, partial: partial, skipped: skipped } };
    }

    async function runZonal(polyDs, rasDs, params, R, ctx) {
      const RK = rasterKernel();
      const b = bandIndexOf(rasDs, params.band);
      if (!b.ok) return b.res;
      const stat = (params.stat == null) ? 'mean' : String(params.stat);
      const allowed = DECL.zonal.params[1].values;
      if (allowed.indexOf(stat) < 0) return fail('bad-param', { param: 'stat', value: stat, values: allowed });
      /* ⚠ (#R764) VALIDATED HERE SO THE REFUSAL CARRIES THE VOCABULARY, and defaulted from the
         declaration rather than from a literal — a second spelling of 'center' in this file is a
         second place for the default to drift. The kernel refuses an unknown rule too; this exists so
         the reader is told by the op they called, with the set in hand. */
      const bDecl = DECL.zonal.params.find((p) => p.name === 'boundary');
      const boundary = (params.boundary == null || String(params.boundary) === '') ? bDecl.default : String(params.boundary);
      if (bDecl.values.indexOf(boundary) < 0) return fail('bad-param', { param: 'boundary', value: boundary, values: bDecl.values.slice() });
      const band = (rasDs.bands[b.index] || {});
      /* ══ (#R783) どの「合計」か、そしてその量についてそれは意味を持つか ══════════════════════════
         ⚠ THE RULE IS THE CALLER'S AND THE VERDICT IS THE KERNELS'. js/gis-raster.js owns the three
         readings of 「合計」 and asks js/gis-units.js whether the one named means anything about this
         quantity; this op's whole job is to carry the reader's choice down and the refusal back up.
         ⚠ A STATED `total` IS THE CALLER ANSWERING THE `sum` QUESTION, so the verdict about the plain
         sum is not the verdict about what they asked for — 「密度は足せない、面積を掛けてから足せ」 IS
         the remedy that makes `areaIntegral` the right arithmetic, and refusing on it here would
         refuse the very thing the kernel recommended. */
      /* (#R819) 呼び手 → 帯（＝列）。The band's own declaration was already the fallback here; what
         changes is that the answer now SAYS which of the two spoke, in the same words the vector side
         uses, instead of recording every judged run as the caller's. */
      const qs = quantityFor(params.quantity, rasDs, band.name);
      if (!qs.ok) return qs;
      /* The band is asked directly as well as through `fields`: js/gis-datasets.js now carries a
         band's declaration onto the column, and a record built before it did still states it here. */
      const spec = (qs.spec != null) ? qs.spec : ((band.quantity != null) ? band.quantity : null);
      const quantityFrom = (qs.from === 'caller') ? 'caller' : ((spec != null) ? 'band' : null);
      const total = (params.total == null || String(params.total) === '') ? null : String(params.total);
      if (total) {
        if (stat !== 'sum') return fail('bad-param', { param: 'total', value: total, detail: 'total-rule-is-a-reading-of-sum' });
        const rules = paramValues(DECL.zonal, 'total');
        /* null = the kernel does not publish the set; the rule then travels down and js/gis-raster.js
           refuses an unknown one by name with its own list. Refusing here on a list we could not ask
           for would be this file inventing the vocabulary. */
        if (rules && rules.indexOf(total) < 0) return fail('bad-param', { param: 'total', value: total, values: rules });
      }
      /* ⚠ THE METHOD ASKED ABOUT IS THE STAT, EXCEPT FOR `classes`: that is a table of areas per
         distinct value, which js/gis-units.js has a word for — a majority-style question about a
         nominal quantity — and calling it 'sum' would ask about arithmetic nobody performed. */
      const method = (stat === 'classes') ? 'majority' : stat;
      const agg = aggregationVerdict(spec, method, 'space');
      let weight = null;
      if (!total) {
        if (agg.verdict === 'refused') {
          return fail('aggregation-refused', { stat: stat, why: agg.why || null, remedy: agg.remedy || null, quantity: agg.quantity || null });
        }
        if (agg.verdict === 'needs-weight') {
          weight = agg.weight || null;
          /* ⚠ THIS ONE IS ALREADY SATISFIED, AND THAT IS A FACT ABOUT THE KERNEL RATHER THAN A
             CONCESSION: js/gis-raster.js zonal's `mean` is Σ(value·km²)/Σkm² over the pixels that
             carry a value — the area-weighted mean, since the round it was written. So a density's
             mean over a zone needs no new arithmetic here; what it needed was for somebody to SAY
             which mean it is, which the row and the recipe now do. */
          if (!(weight === 'area' && stat === 'mean')) {
            return fail('aggregation-needs-weight', { stat: stat, weight: weight, why: agg.why || null, remedy: agg.remedy || null });
          }
        }
      }
      const base = (params.outName != null && String(params.outName).trim() !== '')
        ? String(params.outName).trim()
        : (stat + '_' + String(band.name || 'band'));
      /* Same rule for every stat, `classes` included: writing over a column the polygons already
         carry destroys data the reader imported, and the map of class areas is no less destructive
         for being an object. */
      if (hasField(polyDs, base)) return fail('output-column-in-use', { name: base });

      const unreadable = await prepareRaster(ctx, [rasDs, [b.index]]);
      if (unreadable) return unreadable;
      const zones = polyDs.features();
      const out = [];
      for (const f of zones) {
        if (!(await ctx.tick(1, zones.length))) return fail('cancelled', { done: ctx.done(), total: zones.length });
        const g = f && f.geometry;
        if (!g || !polygonsOf(g).length) continue;
        const z = await RK.zonal(rasDs, b.index, g, {
          classes: stat === 'classes', ctx: ctx, boundary: boundary,
          /* (#R783) 呼び手が述べた量と、述べた「合計」の読み方。Both are optional and the kernel
             answers exactly as before when neither is given.
             ⚠ (#R819) THE CALLER'S OWN DECLARATION, AND ONLY THAT. js/gis-raster.js decides the
             author of the quantity it used the same way this op does — 「呼び手が述べたなら 'caller'、
             さもなくば帯が述べた」 — so handing it the band's statement dressed as a parameter would
             make the grid report its OWN declaration as the reader's
             ([[intmap-data-must-not-claim-an-author-it-lacks]]). The fallback is its to perform. */
          quantity: (qs.from === 'caller') ? qs.spec : null, total: total,
          /* (#R764) 「この多角形は何 km² か」 is this file's rule, and the kernel is handed it rather
             than growing a second one. See js/gis-raster.js coverOf. */
          areaOf: areaKm2,
        });
        /* ⚠ A ZONE THE KERNEL REFUSED IS NOT A ZONE WITH NO DATA. A ring that wraps the world, a
           degenerate polygon, a grid it could not read: each of those is a reason, and writing `null`
           into the column for it would put 「測れなかった」 and 「そこには何も無い」 in the same cell.
           The refusal stops the whole step, because a table where some rows silently mean something
           else is worse than a step the reader has to fix. */
        if (!z || !z.ok) return z || fail('zonal-failed');
        /* ⚠ (#R764) `_boundary` RIDES ON EVERY ROW, not only on the run's stats. The row is what gets
           joined, exported and compared months later, and a column of areas whose boundary rule lives
           only in a stats line the reader saw once is a number nobody can check. */
        const extra = { _areaKm2: areaKm2(g), _gridAreaKm2: z.areaKm2, _valueAreaKm2: z.valueAreaKm2, _pixels: z.count, _pixelsNodata: z.nodataCount, _boundary: z.boundary || boundary };
        if (stat === 'classes') {
          /* One column per distinct value is not a table shape a reader can join to; the map from
             value to km² is carried whole, under a name that says what it is. */
          extra[base] = z.classAreasKm2 || null;
        } else if (total) {
          /* ⚠ THE KERNEL'S VERDICT ABOUT THE RULE IS THE ANSWER. `value` is null whenever the
             verdict is not 'allowed', and writing that null into a column for every row would be a
             complete-looking table of nothing — so the step is refused with what DOES fit this
             quantity, which is a refusal the reader can act on. */
          const t = z.total || null;
          if (!t || t.verdict !== 'allowed') {
            return fail('total-rule-refused', {
              total: total, verdict: t ? t.verdict : null, why: t ? (t.why || null) : 'total-missing',
              fits: t ? (t.fits || null) : null, units: t ? (t.units || null) : null,
            });
          }
          extra[base] = t.value;
          /* 規則も、量を述べたのが誰かも、行に載る。 */
          extra._totalRule = total;
          extra._totalTimesAreaKm2 = t.timesAreaKm2 === true;
          if (t.quantityFrom != null) extra._quantityFrom = t.quantityFrom;
        } else if (stat === 'count') extra[base] = z.count;
        else if (stat === 'sum') extra[base] = z.sum;
        else if (stat === 'mean') extra[base] = z.mean;
        else if (stat === 'min') extra[base] = z.min;
        else extra[base] = z.max;
        if (stat === 'sum' && !total) extra._sumTimesAreaKm2 = z.sumTimesAreaKm2;
        /* (#R783) 面積重み付けの平均であることを、その平均の隣で述べる。⚠ ONLY WHEN THE QUANTITY
           WAS DECLARED: the arithmetic is the same one zonal has always done, so a caller who
           declared nothing must not suddenly find a new column in their table. */
        if (weight === 'area') extra._meanWeight = 'area';
        out.push({ type: 'Feature', properties: withProps(props(f), extra), geometry: g });
      }
      /* ⚠ THE RECORD IS ABOUT THE SPEC THAT WAS JUDGED, not only about the one the caller typed.
         `aggregationRecord` writes an author only where there is a quantity to have one, and until
         this round a band's declaration produced a verdict with nobody's name on it — the run was
         judged by it and the record did not say so. */
      const rule = aggregationRecord(agg, spec, weight, quantityFrom, null);
      const stats = { aggregation: rule };
      if (total) stats.total = total;
      const res = { ok: true, features: out, stats: stats };
      /* 実行した規則はレシピにも残る（run() の `resolved`）——ただし述べることがあったときだけ。 */
      if (total || spec != null || (rule && rule.verdict !== 'undeclared')) {
        res.resolved = total ? { aggregation: rule, total: total } : { aggregation: rule };
      }
      return res;
    }

    async function runRasterMask(rasDs, params, R, ctx) {
      const RK = rasterKernel();
      const b = bandIndexOf(rasDs, params.band);
      if (!b.ok) return b.res;
      const op = String(params.op == null ? '' : params.op);
      const allowed = DECL.rasterMask.params[1].values;
      if (allowed.indexOf(op) < 0) return fail('bad-param', { param: 'op', value: op, values: allowed });
      if (params.value == null || params.value === '') return fail('missing-param', { param: 'value' });
      /* `between` and `in` carry a list, exactly as the filter's conditions do. A reader typing
         「10,20」 into one text box is the shape the panel produces for those two, so it is read here
         rather than being refused for not already being an array. */
      let value = params.value;
      if (op === 'between' || op === 'in') {
        if (!Array.isArray(value)) value = String(value).split(',').map((s) => s.trim()).filter((s) => s !== '');
        value = value.map((v) => R.asNumber(v));
        if (value.some((v) => v == null)) return fail('bad-param', { param: 'value', value: params.value });
        if (op === 'between' && value.length !== 2) return fail('bad-param', { param: 'value', value: params.value });
      } else {
        const n = R.asNumber(value);
        if (n == null) return fail('bad-param', { param: 'value', value: params.value });
        value = n;
      }
      /* WARNING (#R756) ctx IS THE CANCEL PATH, AND IT WAS NOT BEING HANDED OVER. js/gis-warp.js has
         had a per-row 'may I continue' since #R749 and js/gis-raster.js has one per slice since
         #R756, and NOTHING IN THIS FILE PASSED `ctx`, so both were unreachable code that read as a
         working cancel. A grid large enough to be worth cancelling was exactly the one that could
         not be. The kernels stay synchronous when `ctx` is absent, so a caller with no cancel path
         is not made to await -- the shape that would have been two implementations of one walk. */
      const unreadable = await prepareRaster(ctx, [rasDs, [b.index]]);
      if (unreadable) return unreadable;
      const r = await RK.mask(rasDs, b.index, { op: op, value: value }, { ctx: ctx });
      if (!r || !r.ok) return r || fail('mask-failed');
      return { ok: true, raster: r.raster, stats: { kept: r.kept, dropped: r.dropped, nodata: r.nodataCount } };
    }

    /* ══ (#R819) 予算を超える出力を、窓で書き出して覚えておく ═════════════════════════════════════
       両側が在って、繋がっていなかった。js/gis-warp.js は `opts.sink` を持つ——出力を丸ごと抱えず
       窓ごとに渡す扉——が受け取り手がどこにも無く、js/gis-project.js の結果キャッシュは
       `keyFor(step, part)` を持つ——「その段のどの断片か」で鍵を作る扉——が断片を作る者がどこにも
       無かった。下の runResample がその 1 本である。

       ⚠⚠ 既定は 1 ビットも変わらない。予算の内側の要求、キャッシュの無い構築、鍵を作れない段では、
       今日とまったく同じ道（sink 無し・出力は warp が丸ごと保持）を通る。
       ⚠ 予算を超えていて sink も持てないときに黙って縮めない。js/gis-warp.js が
       `memory.overBudget` と `output-resident-no-sink` を述べ、その陳述をそのまま stats で運ぶ
       （CONSTITUTION.md §5——予算は仕事の上限ではない）。
       ⚠ 中止した途中結果を、完成した答えとして覚えない。窓は書かれた順に鍵の下へ置かれるが、
       **その一覧（plan）は warp が end まで到達したときにだけ**置かれる。plan の無い窓はどの読み手
       からも参照されず、LRU が落とす。再walk（attempt > 1）の窓は attempt ごとに別の鍵になるので、
       捨てられた試行の窓が次の答えに混ざる経路が無い。
       ⚠ この 1 本が減らすのは **warp の峰**（出力まるごと → 窓 1 枚）であって、この runner が
       返す格子そのものではない: 登録されるデータセットは全画素を持つ raster なので、組み立ては
       ここで起きる。窓が買うのはもう 1 つ——同じ条件の同じ窓が**もう一度計算されない**ことである。 */

    /* 結果キャッシュの扉。無い構築では null＝「訊けなかった」で、既定の道に落ちる。 */
    function projectCache() {
      try {
        const P = (typeof window !== 'undefined') ? window.IntMapGisProject : null;
        const c = (P && P.cache) || null;
        if (!c || typeof c.keyFor !== 'function' || typeof c.putValue !== 'function' || typeof c.getValue !== 'function') return null;
        if (typeof c.enabled === 'function' && !c.enabled()) return null;
        return c;
      } catch (_) { return null; }
    }

    /* ⚠ 予算の数はこの file のものではない。js/gis-worker.js の `budgetBytes()` が正本で、
       そこに観測が書いてある（.agents/rules/no-ad-hoc-hardcoding.md §4-3）。null は
       「訊けなかった」——予算が無いなら、超えているかどうかも言えない。 */
    function budgetBytesNow() {
      const W = workerKernel();
      if (!W || typeof W.budgetBytes !== 'function') return null;
      let v = null;
      try { v = W.budgetBytes(); } catch (_) { v = null; }
      return (typeof v === 'number' && isFinite(v) && v > 0) ? v : null;
    }

    /* 1 つの窓の鍵。⚠ 5 軸（入力内容・解析条件・外部データ版・parameter・カーネル版）は
       cache.keyFor が持っていて、`part` が足すのは「その段のどの断片か」だけである。 */
    function warpWindowPart(attempt, row0, rows) { return { warp: 'window', attempt: attempt, row0: row0, rows: rows }; }

    /* 覚えてある窓から格子を組み直す。⚠ 1 枚でも欠けていれば null——半分の答えを完成した答えと
       して返さない。欠けていれば warp が普通に走る。 */
    async function warpFromWindows(C, step, plan, cells) {
      if (!plan || !Array.isArray(plan.windows) || !plan.windows.length) return null;
      const bandCount = plan.bands | 0;
      if (!(bandCount > 0)) return null;
      const held = [];
      for (let i = 0; i < bandCount; i++) {
        try { held.push(new Float64Array(cells)); } catch (_) { return null; }
      }
      let filled = 0;
      for (const w of plan.windows) {
        const k = await C.keyFor(step, warpWindowPart(w.attempt, w.row0, w.rows));
        if (!k || !k.ok) return null;
        const v = C.getValue(k.key);
        if (!v || !Array.isArray(v.bands) || v.bands.length !== bandCount) return null;
        for (let b = 0; b < bandCount; b++) {
          const src = v.bands[b];
          if (!src || src.length !== w.rows * plan.width) return null;
          held[b].set(src, w.row0 * plan.width);
        }
        filled += w.rows;
      }
      if (filled !== plan.height) return null;
      return held;
    }

    /* ── resample: where `grid-mismatch` has been pointing since #R749 (#R752) ─────────────────── */

    function warpIntegrity(report) {
      if (!report?.spatialIntegrity) return null;
      const { execution, structuralIntegrity, spatialIntegrity, semanticIntegrity } = report;
      return { execution, structuralIntegrity, spatialIntegrity, semanticIntegrity };
    }

    async function runResample(aDs, bDs, params, ctx, step) {
      const WK = warpKernel();
      const method = String(params.method == null ? '' : params.method);
      /* ⚠ NO DEFAULT, and the refusal comes from the kernel that owns the set. js/gis-warp.js refuses
         an unstated method itself (`resample-method-not-stated`) for the reason it states: a silently
         chosen interpolation is a composite nobody named. This check exists so the reader is told
         「述べていない」 by the op they called, with the vocabulary in hand. */
      if (!method) {
        const vals = paramValues(DECL.resample, 'method');
        return fail('missing-param', vals ? { param: 'method', values: vals } : { param: 'method' });
      }

      let target;
      const rule = (params.rule == null || String(params.rule) === '') ? null : String(params.rule);
      if (rule) {
        /* The COMMON lattice. Which grid's resolution won is in `from`, so the answer has an author. */
        const al = WK.align(aDs, bDs, { rule: rule });
        if (!al || !al.ok) return al || fail('align-failed');
        target = al.target;
      } else {
        /* ⚠ THE PLAIN READING OF TWO INPUTS: put a onto b. `align(b, b, …)` is not used here even
           though it would give the same lattice — b's grid IS the answer, and asking align for it
           would make an intersection (align clips to where the two overlap) stand in for a statement
           the reader already made by choosing b. */
        const g = bDs.grid || {};
        target = { west: g.west, north: g.north, pixelLng: g.pixelLng, pixelLat: g.pixelLat, width: bDs.width, height: bDs.height };
      }

      /* WARNING (#R756) ctx IS THE CANCEL PATH, AND IT WAS NOT BEING HANDED OVER. js/gis-warp.js has
         had a per-row 'may I continue' since #R749 and js/gis-raster.js has one per slice since
         #R756, and NOTHING IN THIS FILE PASSED `ctx`, so both were unreachable code that read as a
         working cancel. A grid large enough to be worth cancelling was exactly the one that could
         not be. The kernels stay synchronous when `ctx` is absent, so a caller with no cancel path
         is not made to await -- the shape that would have been two implementations of one walk. */
      /* ══ 出力だけで予算を食うのか ═══════════════════════════════════════════════════════════
         固定の常駐分（復号した原格子・緯度軸・角の行）は warp が計画するまで測れない。ここで
         測れるのは出力の項で、それこそ warp 自身が `output-resident-no-sink` と名指す項である。 */
      const bandCount = (Array.isArray(aDs.bands) && aDs.bands.length) ? aDs.bands.length : 1;
      const cells = (target.width | 0) * (target.height | 0);
      const budget = budgetBytesNow();
      const overBudget = (budget != null && (cells * bandCount * 8) > budget);
      const C = overBudget ? projectCache() : null;
      /* 受領証。⚠ 「窓で走らなかった」と「窓で走ったが覚えられなかった」と「そもそも予算を
         超えていない」は、外から同じに見える（[[intmap-background-work-needs-a-receipt]]）。 */
      const windowing = { overBudget: overBudget, budgetBytes: budget, windowed: false, reused: false, stored: false, reason: null };
      let planKey = null;
      if (overBudget && !C) windowing.reason = 'cache-unavailable';
      if (C) {
        const pk = await C.keyFor(step || {}, { warp: 'plan' });
        if (!pk || !pk.ok) windowing.reason = (pk && pk.reason) || 'no-key';
        else {
          planKey = pk.key;
          /* ⚠ 同じ条件で同じ窓が既に在るなら、warp を走らせない——「もう済んでいる」と述べて
             同じ答えを返すのが、この repository の反復の直し方である
             （.agents/rules/one-pass-or-a-reason.md §1）。 */
          const plan = C.getValue(planKey);
          const held = plan ? await warpFromWindows(C, step || {}, plan, cells) : null;
          if (held) {
            windowing.windowed = true; windowing.reused = true;
            const rep = Object.assign({}, plan.report || {}, { windows: windowing });
            return {
              ok: true,
              raster: Object.assign({}, plan.written, { read: (i) => { const k = (i == null) ? 0 : i; return (k >= 0 && k < held.length) ? held[k] : null; } }),
              stats: rep, integrity: warpIntegrity(rep), shapeOnly: [1],
            };
          }
        }
      }

      /* ══ 窓で書き出す ═══════════════════════════════════════════════════════════════════════
         ⚠ 組み立てはここで起きる: 登録されるのは全画素を持つ raster で、窓は warp の峰と
         「もう一度計算しない」ことのためにある（上の註）。 */
      let held = null, planWindows = null, attemptNow = 1, allStored = true;
      const sink = planKey ? {
        begin: (d) => {
          /* ⚠ attempt > 1 は「やり直し」である。前の試行のために取ったものは捨てる——鍵は
             attempt を含むので、捨てた窓が次の答えに混ざる経路が無い。 */
          attemptNow = d.attempt | 0;
          planWindows = [];
          allStored = true;
          held = [];
          for (let i = 0; i < (d.bands | 0); i++) {
            try { held.push(new Float64Array((d.width | 0) * (d.height | 0))); }
            catch (_) { held = null; return { ok: false, why: 'raster-too-large', detail: { cells: (d.width | 0) * (d.height | 0), bands: d.bands } }; }
          }
          return undefined;
        },
        write: async (w) => {
          if (!held) return { ok: false, why: 'raster-too-large', detail: { row0: w.row0 } };
          for (let b = 0; b < held.length && b < w.bands.length; b++) held[b].set(w.bands[b], w.row0 * w.width);
          const k = await C.keyFor(step || {}, warpWindowPart(attemptNow, w.row0, w.rows));
          if (!k || !k.ok) { allStored = false; return undefined; }
          /* ⚠ 覚えられなかったことは失敗ではない（大きすぎる窓は置かれない）。答えは既に
             組み立てられているので、次の run がもう一度計算するだけである。 */
          if (!C.putValue(k.key, { row0: w.row0, rows: w.rows, width: w.width, bands: w.bands })) { allStored = false; return undefined; }
          planWindows.push({ attempt: attemptNow, row0: w.row0, rows: w.rows });
          return undefined;
        },
        end: () => undefined,
      } : null;

      const unreadable = await prepareRaster(ctx, [aDs, aDs.bands.keys()]);
      if (unreadable) return unreadable;
      const r = await WK.resample(aDs, target, {
        method: method,
        ctx: ctx,
        signal: (ctx && ctx.signal) || null,
        onProgress: (ctx && ctx.onProgress) || null,
        /* ⚠ 予算は**述べて**渡す。sink を出しておいて予算を述べないのは js/gis-warp.js が
           `warp-budget-not-stated` で断る一件だが、渡す理由はそれだけではない: 予算を知らない
           warp は `memory.overBudget` を null——「測れなかった」——としか言えず、
           「超えていたが sink を持てなかった」という陳述そのものが消える。数は同じ正本
           （js/gis-worker.js `budgetBytes()`）から来ていて、この runner が発明したものではない。
           ⚠ 窓を使わない道で予算を述べても、計算は 1 ビットも変わらない——予算が決めるのは
           「まだ選べたもの」（窓の高さ・別スレッドの塊）だけで、ここではそのどちらも無い。 */
        budgetBytes: (budget == null) ? undefined : budget,
        sink: sink || undefined,
      });
      if (!r || !r.ok) return r || fail('resample-failed');
      /* ⚠ (#R763) b LENT ITS LATTICE AND NOTHING ELSE. Said here because this is where it was decided
         — `target` above is built out of b's grid, and every value in the answer came from a. Without
         this the record claims to be about a span of time that no pixel in it is from. */
      if (!sink) {
        /* 既定の道。⚠ `overBudget` の陳述は warp のもので、ここで握り潰さない。 */
        const rep = windowing.overBudget ? Object.assign({}, r.report, { windows: windowing }) : r.report;
        return { ok: true, raster: r.grid, stats: rep, integrity: warpIntegrity(rep), shapeOnly: [1] };
      }
      /* 窓で走った。⚠ 一覧（plan）を置くのは**ここ**——end まで到達し、全部の窓が置けたとき
         だけである。途中で止まった run はここに来ない。 */
      if (!held || !r.written) return fail('resample-failed');
      windowing.windowed = true;
      if (allStored && planWindows && planWindows.length) {
        windowing.stored = C.putValue(planKey, {
          width: r.written.width, height: r.written.height, bands: held.length,
          windows: planWindows, written: r.written, report: r.report,
        });
      } else windowing.reason = windowing.reason || 'window-not-stored';
      const grid = Object.assign({}, r.written, { read: (i) => { const k = (i == null) ? 0 : i; return (k >= 0 && k < held.length) ? held[k] : null; } });
      return { ok: true, raster: grid, stats: Object.assign({}, r.report, { windows: windowing }), integrity: warpIntegrity(r.report), shapeOnly: [1] };
    }

    /* ══ (#R819) rasterCalc の式を、もう一方のスレッドで ═══════════════════════════════════════
       ⚠ docs/GIS-CORE.md §3.6 NAMED THIS ONE AS THE THING THAT COULD NOT TRAVEL: 「`fn` はクロージャ
       （js/gis-expr.js の compile 済みで AST と数値規則を閉じ込めている）で、Worker は fn.toString()
       を評価するので job-not-self-contained になる」. js/gis-raster.js `combine` says the same
       sentence about the same `fn` and points at the way out. What travels now is not the closure —
       it is DATA (the tree, which parse() already builds as plain JSON, and two planes of numbers)
       plus THREE FUNCTIONS shipped as their own source: js/gis-expr.js's kernel, js/gis-datasets.js's
       number rule, and the one below.
       ⚠ THE ANSWER IS NOT ALLOWED TO DEPEND ON WHICH THREAD RAN IT, so `combine` STILL ASSEMBLES THE
       GRID. Everything it owns — 「二つの格子は一つの格子か」, 「この画素は欠損か」, the counts, the
       band declaration — stays exactly where it was; what the worker replaces is the ARITHMETIC
       INSIDE `fn`, which is the part that costs. The pixels are handed to `combine` in the order it
       walks them and EACH ONE IS CHECKED against the plane it was computed from, so the coupling to
       that order is measured rather than assumed: a pixel whose pair does not match is computed on
       this thread, by the same compiled expression, and the answer is the same either way.
       ⚠ A RUN THAT COULD NOT BE STOPPED IS NOT STARTED — js/gis-raster.js's rule, verbatim, for the
       same reason: a reader's stop button over an unstoppable job is decoration. */
    const CALC_BAND_LIB = 'ops.rastercalc.band';
    /* What ONE PIXEL costs while it is in the air: its `a`, its `b` and the answer coming back —
       three float64, and the two inputs travel as values rather than as a typed buffer (see
       calcPlane), which is of the same order per element. The budget itself is js/gis-worker.js's
       (`budgetBytes()`); this is the per-unit cost it cannot know, and it expires if the answer
       stops being float64. */
    const CALC_BYTES_PER_PIXEL = 24;
    /* ⚠ A REASON, NOT A REFUSAL, AND THE DIFFERENCE IS WHO READS IT. This word never reaches a
       reader: `runBlocks` hands it back to the code below, which throws the carried pass away and
       computes the whole expression on this thread — the reader gets their grid, and a `stats.worker`
       note saying which thread answered. js/gis-raster.js's `diff` says the same word about the same
       fact and for the same reason does not spell it as a `why:` either: a refusal code is something
       js/gis-panel.js owes a sentence to (tests/geo-gis-datasets-checks.test.mjs #R729 ④), and nobody is owed a
       sentence for a run that succeeded. */
    const CARRIED_ANSWER_BAD = 'worker-answer-malformed';

    /* ⚠ THE ONE PLACE 「真偽値は帯では何か」 IS DECIDED, AND BOTH THREADS CALL IT. `a > b` is a
       question a reader will ask of two grids and a mask of 1/0 is the honest answer to it; a void
       stays a void. ⚠ SELF-CONTAINED, because js/gis-worker.js ships it by evaluating its own text —
       and `NaN` rather than `null` for 「答えが無い」 only because a Float64Array is what comes back
       from the job; js/gis-raster.js `combine` reads both as the same void. */
    function calcValueToBand(v) {
      if (v === true) return 1;
      if (v === false) return 0;
      return (typeof v === 'number') ? v : NaN;
    }

    /* One input band as the plane the other thread reads: every void already `null`, which is the
       SAME VALUE `combine` hands `fn` on this thread.
       ⚠⚠⚠ AND IT IS `null` AND NOT NaN, WHICH IS NOT A STYLE CHOICE — a first attempt shipped these
       as Float64Arrays with NaN for the voids (transferable, half the bytes) and it was WRONG in a
       way arithmetic could not show: js/gis-expr.js reads a non-finite number as missing inside
       `toNumber`, so `a - b` agreed on every pixel, while `coalesce(a, b)` and `isnull(a)` ask
       `v == null` and a NaN is a number to them. The carried pass answered a void where this thread
       answered b, on a real pixel, and only a corpus that reached those two functions found it —
       「両方が同じだけ間違っていれば緑」 in the space of ONE encoding decision. A typed plane cannot
       hold 「無い」, so the plane is values.
       ⚠ 「このセルは欠損か」 IS ASKED OF js/gis-raster.js, not restated: the sentinel a producer
       declared is that file's judgement and a second spelling of it here is how the two threads
       would come to disagree about a −9999. */
    function calcPlane(RK, V, n) {
      const src = V.values;
      const out = new Array(n);
      for (let i = 0; i < n; i++) { const x = src[i]; out[i] = RK.missing(x, V.nodata) ? null : x; }
      return out;
    }

    /* → { ok:true, values, planeA, planeB }               the expression, computed off this thread
       → { ok:false, cancelled:true, partial }             the reader stopped it
       → { ok:false, reason, detail }                      it could not be carried; compute it here */
    async function calcOffThread(EK, RK, W, R, ast, A, B, n, total, ctx) {
      const no = (reason, detail) => ({ ok: false, reason: reason, detail: detail || null });

      /* ① 運べるか — asked before a thread, a plane or a copy is spent (js/gis-expr.js owns the
         judgement, and it answers in the vocabulary this layer already hands readers). */
      const port = EK.portable(ast);
      if (!port.ok) return no(port.why, port.detail);

      /* ② 扉。`install` provides the expression kernel and THE number rule — js/gis-datasets.js's
         own factory, because a rule spelled a second time inside the job is a second rule. */
      const inst = EK.worker.install(W, { rule: R && R.numberRuleFactory });
      if (!inst.ok) return no(inst.reason, inst.detail);
      const conv = W.provide(CALC_BAND_LIB, calcValueToBand);
      if (!conv || !conv.ok) return no((conv && conv.why) || 'library-not-provided', (conv && conv.detail) || null);

      /* ③ 止められない走りは始めない。*/
      let stop = null;
      if (ctx) {
        if (typeof AbortController !== 'function') return no('stop-handle-unavailable');
        stop = new AbortController();
        /* Carried, not re-read: the reader's cancel must reach the thread, or it stops working the
           moment the work moves one call deeper. */
        if (ctx.signal) { try { ctx.signal.addEventListener('abort', () => stop.abort(), { once: true }); } catch (_) { } }
      }

      /* ④ 予算に収まる分割。The number of pixels in flight is js/gis-worker.js's arithmetic over its
         own budget, not a constant written here. */
      const plan = W.planBlocks({ units: n, bytesPerUnit: CALC_BYTES_PER_PIXEL, inFlight: W.maxConcurrency() });
      if (!plan || !plan.ok) return no(plan ? plan.why : 'plan-invalid', plan ? plan.detail : null);

      let PA, PB, out;
      try { PA = calcPlane(RK, A, n); PB = calcPlane(RK, B, n); out = new Float64Array(n); }
      catch (e) { return no('planes-not-allocatable', { cells: n }); }

      let stopped = false;
      const res = await W.runBlocks(EK.worker.job, plan, {
        /* ⚠ `own:'caller'` — the planes carry 「無い」 (see calcPlane) so they are values and not a
           buffer, and there is nothing in this payload to hand over. Claiming `worker` would say
           something about the transfer that is not true of it. The ANSWER travels the other way with
           no copy at all: the job offers its Float64Array for transfer. */
        own: 'caller',
        signal: stop ? stop.signal : null,
        make: (from, count) => ({
          ast: ast,
          bands: { a: PA.slice(from, from + count), b: PB.slice(from, from + count) },
          length: count,
          convert: CALC_BAND_LIB,
        }),
        take: async (value, from, count) => {
          const v = value ? value.values : null;
          /* The worker is a runner, not an authority: an answer of the wrong shape is refused here
             rather than written into a grid that would look finished. */
          if (!v || typeof v.length !== 'number' || v.length !== count) {
            return { ok: false, why: CARRIED_ANSWER_BAD, detail: { at: from, got: v ? v.length : null, want: count } };
          }
          /* ⚠ THE PACER IS ASKED WHERE THE UNITS ARRIVE, AND BEFORE THE BLOCK IS WRITTEN. A block is
             what actually completed, and `runBlocks` awaits this — so a 「止めて」 read here ends the
             blocks still in the air instead of being noticed after the last one lands; asking first
             is what keeps `partial` a true count of what was written rather than one block ahead. */
          if (ctx) {
            const go = await ctx.tick(count, total);
            if (!go) { stopped = true; return { ok: false, why: 'cancelled' }; }
          }
          out.set(v, from);
          return { ok: true };
        },
      });

      if (stopped) return { ok: false, cancelled: true, partial: (res && res.partial) || null };
      if (!res || !res.ok) {
        const why = res ? res.why : 'worker-answered-nothing';
        /* ⚠ A CANCELLATION IS NOT A BROKEN WORKER. Re-running the expression here would spend the
           whole grid on this thread on behalf of a reader who had just asked for none of it. */
        if (why === 'aborted' || why === 'cancelled') return { ok: false, cancelled: true, partial: (res && res.partial) || null };
        /* ⚠ `partial` TRAVELS WITH THE REASON. `take` wrote into a grid this layer owns, so a
           refusal that did not say so is one a reader could take for 「何も起きなかった」 — it is
           thrown away here (the whole expression is computed again on this thread), and the note
           the reader sees says how much had been written before it was. */
        const detail = Object.assign({}, res && res.detail ? res.detail : null);
        if (res && res.partial) detail.partial = res.partial;
        return no(why, Object.keys(detail).length ? detail : null);
      }
      return { ok: true, values: out, planeA: PA, planeB: PB };
    }

    /* ── rasterCalc: one expression kernel, asked about a pixel instead of a row (#R752) ───────── */

    async function runRasterCalc(aDs, bDs, params, R, ctx) {
      const RK = rasterKernel(), EK = exprKernel();
      const src = (params.expr == null) ? '' : String(params.expr);
      if (!src.trim()) return fail('missing-param', { param: 'expr' });
      const ba = bandIndexOf(aDs, params.bandA); if (!ba.ok) return ba.res;
      const bb = bandIndexOf(bDs, params.bandB); if (!bb.ok) return bb.res;

      /* ⚠ THE SAME KERNEL AS `compute`, AND THE SAME NUMBER RULE. js/gis-expr.js refuses to work
         without one (`expr-no-number-rule`) because 「この文字列は数か」 is js/gis-datasets.js's
         decision, not the parser's — and a grid's values are already numbers, so the rule is never
         exercised here. Passing it anyway is what keeps ONE expression language in the app instead
         of a second dialect that happens to agree today. */
      const c = EK.compile(src, R);
      if (!c || !c.ok) return fail(c ? c.why : 'expr-failed', c ? c.detail : undefined);

      /* ⚠ (#R774) `a - b` OVER TWO BANDS IS THE SAME QUESTION `rasterDiff` ASKS, and it is asked in
         the same place — js/gis-units.js over js/gis-expr.js's AST, exactly as `compute` does over a
         row. ⚠ NOTHING IS CONVERTED HERE and that is deliberate: the arithmetic is the READER's, so
         a silent conversion inside their own expression would change a number they wrote. They are
         told which two spellings collided and convert explicitly. A band that states no unit, and
         `a / b` or `a * 0.1`, are untouched. */
      const UQ = unitKernel();
      let calcUnit = null, temperature = null;
      if (UQ && typeof UQ.unitOfExpr === 'function') {
        const parsedCalc = EK.parse(src);
        if (parsedCalc && parsedCalc.ok) {
          const bandUnit = (dsx, idx) => (dsx.bands || [])[idx] ?? null;
          const uv = UQ.unitOfExpr(parsedCalc.ast, (n) => (String(n) === 'a' ? bandUnit(aDs, ba.index) : (String(n) === 'b' ? bandUnit(bDs, bb.index) : null)));
          if (!uv.ok) return fail(uv.why, uv.detail);
          calcUnit = uv.unit || null;
          temperature = uv.temperature ?? null;
        }
      }

      /* ⚠ THE NAMES ARE `a` AND `b`, AND THE REFUSAL SAYS SO. An expression naming anything else is
         reaching for a column that a grid does not have — a pixel has two values, not a row of
         them — and telling the reader which two names exist is one corrected call instead of a
         search (the rule this layer applies to every other vocabulary). */
      const BOUND = ['a', 'b'];
      const unknown = (c.fields || []).filter((f) => BOUND.indexOf(String(f)) < 0);
      if (unknown.length) return fail('unknown-field', { fields: unknown, values: BOUND.slice() });

      const row = { a: null, b: null };
      let firstError = null;
      /* ⚠ A BOOLEAN IS NOT A MEASUREMENT, but `a > b` is a question a reader will ask of two grids
         and a mask of 1/0 is the honest answer to it. A missing value stays missing: js/gis-expr.js
         propagates absence rather than calling it zero, and this band writes a void for it.
         ⚠ (#R819) THE CONVERSION IS `calcValueToBand`, WHICH IS ALSO WHAT THE OTHER THREAD RUNS —
         one implementation, two callers, so the two paths cannot disagree about a pixel. A refused
         pixel and a non-numeric one both come back as NaN, which js/gis-raster.js `combine` reads as
         the same void it read `null` as. */
      const here = (x, y) => {
        row.a = x; row.b = y;
        const r = c.fn(row);
        if (r && r.error) { if (!firstError) firstError = r.error; return NaN; }
        return calcValueToBand(r ? r.value : null);
      };

      const band = (aDs.bands[ba.index] || {});
      const name = (params.outName != null && String(params.outName).trim() !== '') ? String(params.outName).trim() : src.trim();
      /* ⚠ NO UNIT IS INVENTED. `(a − b) / b` is a ratio and `a × 0.1` is whatever a was; the reader
         states it, or — (#R774) — js/gis-units.js derived it from the expression in the one case
         where it follows without a guess: every additive term stated the SAME unit, so the answer is
         in that unit. ⚠ THE READER'S `params.unit` STILL WINS: they are looking at the expression,
         and an op overruling a stated unit with a derived one would be this layer telling a reader
         what they meant. */
      const unit = (params.unit != null && String(params.unit).trim() !== '') ? String(params.unit).trim() : calcUnit;

      if (!(await ctx.tick(1, 1))) return fail('cancelled', { done: ctx.done(), total: 1 });

      const unreadable = await prepareRaster(ctx, [aDs, [ba.index]], [bDs, [bb.index]]);
      if (unreadable) return unreadable;
      /* ══ (#R819) もう一方のスレッドへ運ぶ。運べなければ、ここで同じ答えを出す ══════════════
         ⚠ THE ATTEMPT IS GUARDED BY WHAT IT NEEDS AND BY NOTHING ELSE: a door, two readable bands of
         the same length, and a tree the expression kernel can carry. Everything a refusal here would
         have named — an invalid raster, two grids that are not one grid, a band that cannot be read —
         is `combine`'s to answer, and it answers it below on either path, so nothing is judged twice
         and no refusal changes because a Worker happened to be mounted. */
      const n = aDs.width * aDs.height;
      const W = workerKernel();
      const A = W ? RK.values(aDs, ba.index) : null;
      const B = W ? RK.values(bDs, bb.index) : null;
      let carried = null, cursor = 0, note = null;
      if (!W) note = 'not-used: worker-not-mounted';
      else if (!A.ok || !B.ok) note = 'not-used: ' + ((A.ok ? B : A).why || 'band-unreadable');
      else if (A.values.length !== n || B.values.length !== n) note = 'not-used: plane-length-mismatch';
      else {
        const hint = (ctx ? ctx.done() : 0) + n * 2;
        const off = await calcOffThread(EK, RK, W, R, c.ast, A, B, n, hint, ctx);
        /* ⚠ 中止は「答えが無い」ではない。A half-written plane is thrown away rather than
           registered, and `partial` — what the run had already written into this layer's own output
           before it stopped — travels with the refusal so it cannot be read as 「何も起きなかった」. */
        if (!off.ok && off.cancelled) {
          const d = { done: ctx.done(), total: hint };
          if (off.partial) d.partial = off.partial;
          return fail('cancelled', d);
        }
        if (off.ok) { carried = off; note = 'used'; }
        else {
          note = 'not-used: ' + off.reason;
          if (off.detail && off.detail.partial) {
            const p = off.detail.partial;
            note += ' (recomputed here after ' + p.blocks + '/' + p.of + ' blocks)';
          }
        }
      }

      /* ⚠ THE ORDER IS CHECKED, NOT ASSUMED. `combine` walks its pixels in index order and this
         consumes the carried answers in that order — so the coupling is stated HERE, per pixel,
         against the very planes the answer was computed from. A pixel whose pair does not match is
         computed by the same compiled expression on this thread: the answer is identical either way,
         and a walk that ever changed order would cost time rather than correctness. */
      let recomputed = 0;
      const fn = carried ? ((x, y) => {
        const i = cursor++;
        const same = i < n && carried.planeA[i] === x && carried.planeB[i] === y;
        if (same) return carried.values[i];
        recomputed++;
        return here(x, y);
      }) : here;

      /* ⚠ ONE BUDGET FOR THE WHOLE RUN. The expression pass and this assembly pass are both real
         work, so a reader's progress line counts both instead of sweeping 0→100% twice. Derived
         from what has actually been reported, so a run that never reached the other thread reports
         the walk it is about to do and nothing else. */
      const totalOut = ctx ? (ctx.done() + n) : n;
      const ctxOut = (ctx && carried)
        ? { aborted: ctx.aborted, done: ctx.done, signal: ctx.signal, onProgress: ctx.onProgress, tick: (u) => ctx.tick(u, totalOut) }
        : ctx;
      const r = await RK.combine(aDs, bDs, ba.index, bb.index, fn, { name: name, unit: unit, temperature, nodata: band.nodata, ctx: ctxOut });
      if (!r || !r.ok) return r || fail('calc-failed');
      /* ⚠ AN EXPRESSION THAT BROKE ON EVERY PIXEL IS NOT AN EMPTY GRID, and the kernel counts those
         separately from voids for exactly this moment. Registering a grid of NaN under the reader's
         own expression would be the 「もっともらしいものを描かない」 rule broken in full. */
      if (r.failed > 0 && r.count === 0) return fail('expr-failed-every-pixel', { pixels: r.failed, error: firstError || r.failedError || null });
      return {
        ok: true, raster: r.raster,
        /* ⚠ (#R819) WHICH THREAD ANSWERED IS PART OF THE ANSWER, not a log line — the same three
           answers `rasterDiff` gives, for the same reason: 「使った」 と 「使えなかった理由」 と
           「口そのものが無かった」 are three different facts and folding any two of them together is
           this project's recorded 「訊けなかった」 と 「無かった」 を同じ答えにする shape. */
        /* ⚠ AND 「使った」 IS MEASURED, NOT CLAIMED. An entrance that carried the expression, threw
           the answer away and computed every pixel here again would be indistinguishable from this
           one if the note were written from the intent ([[intmap-restate-the-defect-not-the-fix]]),
           so a pixel the carried pass did not answer is COUNTED and said. Bare `used` means the
           numbers in this grid are the ones the other thread produced. */
        stats: {
          count: r.count, nodata: r.nodataCount, failed: r.failed, error: r.failedError || null,
          worker: (carried && recomputed > 0) ? (note + ': ' + recomputed + ' pixels recomputed here') : note,
        },
      };
    }

    /* ── mosaic: two sheets, one sheet, and the overlap rule has an author (#R752) ─────────────── */

    async function runMosaic(aDs, bDs, params, ctx) {
      const RK = rasterKernel(), WK = warpKernel();
      const overlap = (params.overlap == null) ? '' : String(params.overlap);
      const ov = paramValues(DECL.mosaic, 'overlap');
      if (!ov) return fail('raster-unavailable', { param: 'overlap' });
      if (ov.indexOf(overlap) < 0) return fail(overlap ? 'bad-param' : 'missing-param', { param: 'overlap', value: overlap || undefined, values: ov });
      const method = (params.method == null) ? '' : String(params.method);
      const ms = paramValues(DECL.mosaic, 'method');
      if (!ms) return fail('raster-unavailable', { param: 'method' });
      if (ms.indexOf(method) < 0) return fail(method ? 'bad-param' : 'missing-param', { param: 'method', value: method || undefined, values: ms });
      const ba = bandIndexOf(aDs, params.band); if (!ba.ok) return ba.res;

      const rule = params.rule == null ? 'first' : String(params.rule);
      const layout = WK.mosaicGrid(aDs, bDs, rule);
      if (!layout.ok) return layout;
      const { target } = layout;
      const targetRaster = { width: target.width, height: target.height, grid: target };
      const opts = { method, ctx, signal: ctx?.signal || null, onProgress: ctx?.onProgress || null };
      const grids = [], originals = [], placements = [], resampling = [];
      for (const ds of [aDs, bDs]) {
        const unreadable = await prepareRaster(ctx, [ds, [ba.index]]);
        if (unreadable) return unreadable;
        const original = RK.values(ds, ba.index);
        if (!original.ok) return original;
        const source = { ...ds.raster(), bands: [original.band], read: () => original.values };
        originals.push(source);
        const offset = WK.placement(source, target);
        placements.push(offset);
        if (offset) {
          grids.push(source);
          resampling.push({ path: 'copy' });
          continue;
        }
        const warped = await WK.resample(source, target, opts);
        if (!warped.ok) return warped;
        grids.push(warped.grid);
        resampling.push({ path: 'resample', spatialIntegrity: warped.report.spatialIntegrity,
          semanticIntegrity: warped.report.semanticIntegrity });
      }

      const m = await RK.merge(grids[0], grids[1], 0, { overlap, ctx, target: targetRaster, placements });
      if (!m || !m.ok) return m || fail('mosaic-failed');
      const spatial = mosaicIntegrity(RK, m.raster, originals, grids, placements, method, overlap);
      const band = m.raster.bands[0];
      const declared = originals.map((input) => input.bands[0]);
      const quantityPreserved = band.quantity != null;
      const classificationPreserved = band.classification != null;
      const qualified = (!quantityPreserved && declared.some((b) => b.quantity != null))
        || (!classificationPreserved && declared.some((b) => b.classification != null));
      const semantic = {
        status: qualified ? 'qualified' : quantityPreserved || band.categorical === true ? 'preserved' : 'undeclared',
        categorical: band.categorical === true, classificationPreserved, quantityPreserved,
      };
      const integrity = { execution: 'success', structuralIntegrity: { status: 'verified' },
        spatialIntegrity: spatial, semanticIntegrity: semantic };
      if (spatial.status === 'failed') return fail('raster-integrity-failed', integrity);
      return {
        ok: true, raster: m.raster, integrity, resolved: { rule, resolutionFrom: layout.from },
        stats: { count: m.count, nodata: m.nodataCount, overlapPixels: m.overlapCount, onlyA: m.onlyA, onlyB: m.onlyB,
          overlap: m.overlap, rule, resolutionFrom: layout.from, resampling, integrity },
      };
    }

    function mosaicIntegrity(R, output, sources, grids, placements, method, overlap) {
      const originalChecks = placements.every(Boolean) || method === 'nearest';
      const U = unitKernel();
      const unitA = grids[0].bands[0].unit, unitB = grids[1].bands[0].unit;
      const conversion = U?.compare(unitA, unitB);
      const at = (source, lng, lat) => {
        const g = source.grid;
        const offset = lng - g.west;
        const col = Math.floor((offset - 360 * Math.floor(offset / 360)) / g.pixelLng);
        const row = Math.floor((g.north - lat) / g.pixelLat);
        if (col < 0 || col >= source.width || row < 0 || row >= source.height) return NaN;
        const value = source.read(0)[row * source.width + col];
        return R.missing(value, source.bands[0].nodata) ? NaN : value;
      };
      const samples = R.integritySampleIndexes(output.width * output.height);
      const values = output.read(0);
      let mismatches = 0, firstMismatch;
      for (const i of samples) {
        const lng = R.colCentreLng(output, i % output.width);
        const lat = R.rowCentreLat(output, Math.floor(i / output.width));
        const a = at(placements[0] || method === 'nearest' ? sources[0] : grids[0], lng, lat);
        let b = at(placements[1] || method === 'nearest' ? sources[1] : grids[1], lng, lat);
        if (!Number.isNaN(b) && conversion?.verdict === 'convertible') b = U.convert(b, unitB, unitA);
        let expected;
        if (Number.isNaN(a)) expected = b;
        else if (Number.isNaN(b)) expected = a;
        else if (overlap === 'first') expected = a;
        else if (overlap === 'second') expected = b;
        else if (overlap === 'min') expected = Math.min(a, b);
        else if (overlap === 'max') expected = Math.max(a, b);
        else expected = (a + b) / 2;
        if (!Object.is(values[i], expected)) {
          mismatches++;
          firstMismatch ??= { lng, lat, expected: Number.isFinite(expected) ? expected : null,
            actual: Number.isFinite(values[i]) ? values[i] : null };
        }
      }
      return R.spatialIntegrity(originalChecks ? 'source-coordinate-samples' : 'aligned-grid-coordinate-samples',
        samples.length, mismatches, firstMismatch);
    }

    /* ── rasterize: features onto a lattice the reader stated (#R752) ──────────────────────────── */

    async function runRasterize(ds, params, R, ctx) {
      const RK = rasterKernel();
      const width = Math.round(Number(params.width));
      const height = Math.round(Number(params.height));
      if (!Number.isInteger(width) || width <= 0) return fail('bad-param', { param: 'width', value: params.width });
      if (!Number.isInteger(height) || height <= 0) return fail('bad-param', { param: 'height', value: params.height });
      const stat = (params.stat == null || String(params.stat) === '') ? 'first' : String(params.stat);
      const stats = DECL.rasterize.params[3].values;
      if (stats.indexOf(stat) < 0) return fail('bad-param', { param: 'stat', value: stat, values: stats });

      const field = (params.field == null || String(params.field).trim() === '') ? null : String(params.field).trim();
      if (field != null && !hasField(ds, field)) return fail('unknown-field', { field: field, fields: (ds.fields || []).map((f) => String(f.name)) });

      const fs = ds.features();
      /* ⚠ THE EXTENT IS THE DATA'S — that one IS derivable, and deriving it is not a guess. How
         FINELY to cut it is not, which is why width and height are required above. */
      let box;
      if (params.bbox != null && String(params.bbox).trim() !== '') {
        const parts = String(params.bbox).split(',').map((s) => Number(s.trim()));
        if (parts.length !== 4 || parts.some((v) => !isFinite(v))) return fail('bad-param', { param: 'bbox', value: params.bbox });
        box = { w: Math.min(parts[0], parts[2]), s: Math.min(parts[1], parts[3]), e: Math.max(parts[0], parts[2]), n: Math.max(parts[1], parts[3]) };
      } else {
        let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity, seen = 0;
        for (const f of fs) {
          const bb = bboxOf((f && f.geometry) || null);
          if (!bb) continue;
          seen++;
          if (bb[0] < w) w = bb[0]; if (bb[1] < s) s = bb[1];
          if (bb[2] > e) e = bb[2]; if (bb[3] > n) n = bb[3];
        }
        /* ⚠ 「場所を持つ行が1つも無い」 IS NOT AN EMPTY GRID SOMEWHERE. A statistics table rasterised
           into a grid at 0,0 would be a picture of nothing, placed. */
        if (!seen) return fail('input-has-no-geometry', { id: ds.id });
        box = { w: w, s: s, e: e, n: n };
      }
      /* A single point, or a single row of points, has zero extent in one axis; a lattice of zero
         width is not a lattice, so it is widened by one pixel rather than refused — the reader asked
         for width × height cells and gets them. */
      const spanX = (box.e - box.w) || 1e-9, spanY = (box.n - box.s) || 1e-9;
      const pixelLng = spanX / width, pixelLat = spanY / height;
      const grid = { west: box.w, north: box.n, pixelLng: pixelLng, pixelLat: pixelLat, width: width, height: height };

      const n = width * height;
      let acc, cnt;
      try { acc = new Float64Array(n); cnt = new Float64Array(n); } catch (e) { return fail('raster-too-large', { cells: n }); }
      acc.fill(NaN);

      const put = (i, v) => {
        cnt[i] += 1;
        if (stat === 'count') { acc[i] = cnt[i]; return; }
        if (v == null) return;
        const cur = acc[i];
        if (cur !== cur) { acc[i] = (stat === 'mean') ? v : v; return; }   /* NaN test: first value wins the slot */
        if (stat === 'first') return;
        if (stat === 'min') { if (v < cur) acc[i] = v; return; }
        if (stat === 'max') { if (v > cur) acc[i] = v; return; }
        acc[i] = cur + v;                                                  /* sum and mean accumulate */
      };

      let burned = 0, skipped = 0;
      for (const f of fs) {
        if (!(await ctx.tick(1, fs.length))) return fail('cancelled', { done: ctx.done(), total: fs.length });
        const g = (f && f.geometry) || null;
        if (!g) { skipped++; continue; }
        let v = 1;
        if (field != null) {
          v = R.asNumber(props(f)[field]);
          /* ⚠ A ROW WHOSE VALUE IS NOT A NUMBER IS NOT BURNED AS ZERO. It is counted as skipped, and
             the answer says how many — the same rule `zonal` applies to a cell it cannot read. */
          if (v == null && stat !== 'count') { skipped++; continue; }
        }
        let hit = false;
        const emit = (cc, rr) => { put(rr * width + cc, v); hit = true; };
        if (!burnGeometry(g, grid, emit)) { skipped++; continue; }
        if (hit) burned++;
      }
      if (stat === 'mean') for (let i = 0; i < n; i++) if (cnt[i] > 0 && acc[i] === acc[i]) acc[i] /= cnt[i];

      const b = RK.build(grid, [{
        name: field != null ? field : (stat === 'count' ? 'count' : 'presence'),
        unit: field != null ? unitOfField(ds, field) : null,
        nodata: null,
      }], acc);
      if (!b || !b.ok) return b || fail('rasterize-failed');
      return { ok: true, raster: b.raster, stats: { burned: burned, skipped: skipped, cells: n, stat: stat } };
    }

    /* ── which cells a geometry burns (#R756) ─────────────────────────────────────────────────────
       ⚠ 「その画素はその形に触れているか」は次元ごとに別の問いである。面は内部を持つので画素の
       中心が決める（zonal が逆向きに使っているのと同じ規則で、そうでないと rasterize→zonal の
       往復が自分自身と食い違う）。点と線は内部を持たないので、中心がその上に乗ることは測度 0 で
       まず起きない——問いは「その画素の中にその点があるか」「その画素をその線が通るか」になる。
       ⚠ 1 つの述語に 3 つの次元を答えさせると、答えられない 2 つには `true` を返すしかなく、
       外接矩形がそのまま塗られる。#R756 実測: 16×16 の格子で、対角線 1 本が 256 セル・離れた
       2 点の MultiPoint が 256 セル（GDAL の既定はそれぞれ 16 セル・2 セル）。道路や河川を
       格子にすると、その川がどこにも無い場所まで川になっていた。
       返り値は「場所を持つ形だったか」——burn した数ではない（格子の外の形は 0 セルで正しい）。 */
    function burnGeometry(g, grid, emit) {
      if (!g || typeof g !== 'object') return false;
      const t = g.type;
      if (t === 'GeometryCollection') {
        let any = false;
        for (const s of (g.geometries || [])) if (burnGeometry(s, grid, emit)) any = true;
        return any;
      }
      if (t === 'Polygon' || t === 'MultiPolygon') return burnArea(g, grid, emit);
      if (t === 'Point') return burnPoint(g.coordinates, grid, emit);
      if (t === 'MultiPoint') {
        let any = false;
        for (const p of (g.coordinates || [])) if (burnPoint(p, grid, emit)) any = true;
        return any;
      }
      if (t === 'LineString') return burnLine(g.coordinates, grid, emit);
      if (t === 'MultiLineString') {
        let any = false;
        for (const l of (g.coordinates || [])) if (burnLine(l, grid, emit)) any = true;
        return any;
      }
      return false;
    }

    /* Areas: the pixel centre decides, walked over the rows and columns the feature's box can reach. */
    function burnArea(g, grid, emit) {
      const bb = bboxOf(g);
      if (!bb) return false;
      const c0 = Math.max(0, Math.floor((bb[0] - grid.west) / grid.pixelLng));
      const c1 = Math.min(grid.width - 1, Math.floor((bb[2] - grid.west) / grid.pixelLng));
      const r0 = Math.max(0, Math.floor((grid.north - bb[3]) / grid.pixelLat));
      const r1 = Math.min(grid.height - 1, Math.floor((grid.north - bb[1]) / grid.pixelLat));
      for (let rr = r0; rr <= r1; rr++) {
        const lat = grid.north - grid.pixelLat * (rr + 0.5);
        for (let cc = c0; cc <= c1; cc++) {
          const lng = grid.west + grid.pixelLng * (cc + 0.5);
          if (pointInPolygon([lng, lat], g)) emit(cc, rr);
        }
      }
      return true;
    }

    /* Continuous cell coordinates: cell (c, r) covers [c, c+1) × [r, r+1). ⚠ THE EXTENT DEFAULTS TO
       THE DATA'S OWN, so the easternmost and northernmost coordinates land exactly on the outer edge
       and floor() puts them one cell past the end. They belong to the last cell, not to nothing. */
    function cellX(lng, grid) {
      if (!isFinite(lng)) return null;
      const x = (lng - grid.west) / grid.pixelLng;
      if (x < 0 || x > grid.width) return null;
      return x;
    }
    function cellY(lat, grid) {
      if (!isFinite(lat)) return null;
      const y = (grid.north - lat) / grid.pixelLat;
      if (y < 0 || y > grid.height) return null;
      return y;
    }
    function clampCol(x, grid) { return Math.min(grid.width - 1, Math.max(0, Math.floor(x))); }
    function clampRow(y, grid) { return Math.min(grid.height - 1, Math.max(0, Math.floor(y))); }

    function burnPoint(p, grid, emit) {
      if (!Array.isArray(p) || p.length < 2) return false;
      const x = cellX(Number(p[0]), grid), y = cellY(Number(p[1]), grid);
      if (x == null || y == null) return true;              /* has a place; it is outside this lattice */
      emit(clampCol(x, grid), clampRow(y, grid));
      return true;
    }

    /* Lines: every cell the segment passes through, by the standard grid traversal (Amanatides–Woo).
       ⚠ SAMPLING ALONG THE SEGMENT IS NOT THE SAME THING — a step small enough never to skip a cell
       depends on the cell size, so it is a tolerance, and this is not a question that has one. */
    function burnLine(coords, grid, emit) {
      if (!Array.isArray(coords) || coords.length === 0) return false;
      let placed = false;
      for (let i = 0; i + 1 < coords.length; i++) {
        const a = coords[i], b = coords[i + 1];
        if (!Array.isArray(a) || !Array.isArray(b) || a.length < 2 || b.length < 2) continue;
        const x0 = cellX(Number(a[0]), grid), y0 = cellY(Number(a[1]), grid);
        const x1 = cellX(Number(b[0]), grid), y1 = cellY(Number(b[1]), grid);
        placed = true;
        /* ⚠ A SEGMENT WITH AN END OUTSIDE THE LATTICE STILL CROSSES IT. Clipping is the honest fix;
           until this layer has a clipper the traversal simply starts and ends at the clamped cells,
           which is exact whenever both ends are inside and conservative when one is not. */
        if (x0 == null || y0 == null || x1 == null || y1 == null) continue;
        walkCells(x0, y0, x1, y1, grid, emit);
      }
      if (coords.length === 1) return burnPoint(coords[0], grid, emit);
      return placed;
    }

    function walkCells(x0, y0, x1, y1, grid, emit) {
      let c = clampCol(x0, grid), r = clampRow(y0, grid);
      const cEnd = clampCol(x1, grid), rEnd = clampRow(y1, grid);
      emit(c, r);
      const dx = x1 - x0, dy = y1 - y0;
      const stepC = dx > 0 ? 1 : (dx < 0 ? -1 : 0);
      const stepR = dy > 0 ? 1 : (dy < 0 ? -1 : 0);
      const dtC = stepC === 0 ? Infinity : 1 / Math.abs(dx);
      const dtR = stepR === 0 ? Infinity : 1 / Math.abs(dy);
      let tC = stepC === 0 ? Infinity : ((stepC > 0 ? (c + 1 - x0) : (x0 - c)) / Math.abs(dx));
      let tR = stepR === 0 ? Infinity : ((stepR > 0 ? (r + 1 - y0) : (y0 - r)) / Math.abs(dy));
      /* The traversal visits |Δc| + |Δr| cells after the first; the bound is a fact about the walk,
         not a tolerance — it exists so a non-finite coordinate cannot spin here forever. */
      const limit = Math.abs(cEnd - c) + Math.abs(rEnd - r) + 2;
      let n = 0;
      while ((c !== cEnd || r !== rEnd) && n++ < limit) {
        if (tC < tR) { c += stepC; tC += dtC; } else { r += stepR; tR += dtR; }
        if (c < 0 || r < 0 || c >= grid.width || r >= grid.height) break;
        emit(c, r);
      }
    }

    function unitOfField(ds, name) {
      const f = (ds.fields || []).find((x) => x && String(x.name) === String(name));
      return (f && f.unit != null) ? f.unit : null;
    }

    /* ── polygonize: the edges a classification really has (#R752) ─────────────────────────────── */

    async function runPolygonize(ds, params, ctx) {
      const RK = rasterKernel();
      const b = bandIndexOf(ds, params.band);
      if (!b.ok) return b.res;
      const unreadable = await prepareRaster(ctx, [ds, [b.index]]);
      if (unreadable) return unreadable;
      const r = await RK.polygonize(ds, b.index, {
        signal: (ctx && ctx.signal) || null,
        onProgress: (ctx && ctx.onProgress) || null,
      });
      if (!r || !r.ok) return r || fail('polygonize-failed');
      const band = (ds.bands[b.index] || {});
      const name = (params.outName != null && String(params.outName).trim() !== '') ? String(params.outName).trim() : String(band.name || 'value');
      const out = r.polygons.map((p) => {
        const pr = {};
        pr[name] = p.value;
        /* The pixel count of the region, so a reader can check this against the `zonal` of the same
           shape — two walks of one grid that must agree, and now can be compared. */
        pr._pixels = p.pixels;
        pr._holes = p.holes;
        return { type: 'Feature', properties: pr, geometry: { type: 'Polygon', coordinates: p.rings } };
      });
      return { ok: true, features: out, stats: { count: r.count, regions: r.regions, nodata: r.nodataCount } };
    }

    /* ── validity: a fact about a geometry, measured rather than assumed (#R752) ───────────────── */

    /* One prefix for the columns both ops write, so a reader who ran validate and then repair does
       not get two spellings of the same idea. ⚠ A NAMED PREFIX IS THE READER'S ANSWER TO A CLASH —
       the alternative, renaming silently, invents a column nobody knows about (the rule `join`
       already applies to its own collisions). */
    function validityPrefix(params) {
      const p = (params && params.prefix != null) ? String(params.prefix).trim() : '';
      return p === '' ? '_geom' : p;
    }

    /* ══ (#R819) 多数の地物の妥当性検査を、もう一方のスレッドで ══════════════════════════════════
       ⚠⚠⚠ THE DEFECT, MEASURED BEFORE THIS WAS WRITTEN. js/gis-geometry.js grew a door to the other
       thread (`worker.install` / `ready` / `request`) and js/gis-worker.js grew the intake that
       dispatches it — and NOTHING IN js/ EVER BUILT A PAYLOAD FOR EITHER. The geometry job was a
       registered job with no caller, which is the exact state tests/geo-gis-cancellation-checks.test.mjs #R759 ④ exists
       for: 「Worker が在る」 と 「普段の分析が Worker で走る」 は別である.

       WHY THIS OP AND NOT ANOTHER. Only three operations can be carried at all — the ones a kernel
       built with NO clipper and NO geodesy can still answer, and that set is DERIVED by asking such
       a kernel (js/gis-geometry.js `worker.ops()`), never listed: today it is `validate`, `areal`
       and `pointInGeometry`. Of those:
         · `areal` is a spherical-excess sum — ONE PASS of arithmetic over the positions, of the
           same order as the copy that would carry them, so the copy buys nothing;
         · `pointInGeometry` is asked ONE POINT AT A TIME by the windowing walks above, and a single
           ray cast is cheaper than a message;
         · `validate` is the walk THIS FILE already pays for once per feature, and it is the one with
           a sweep line in it — js/gis-geometry.js's own note 「3,000 municipal boundaries of 2,000
           vertices each is 6 million edges」 is about this walk, and its worst case is quadratic
           (a reader runs `validate` precisely when they suspect the rings are a mess).
       MEASURED on data/ecoregions_2017.geojson — 847 features, the record that kernel's own comments
       cite — validate spends 7,291 ms on this thread against 1,091 ms of structured clone for the
       same geometries (6.7×), and every one of those milliseconds is time the map is not drawn in.

       ⚠ THE ANSWER IS NOT ALLOWED TO DEPEND ON WHICH THREAD RAN IT. One feature per call, because
       that is the unit validate answers about: a whole dataset could be packed into a single
       GeometryCollection and sent once, and it would answer a DIFFERENT question — the finding cap
       (`limit`, 200 by default) is per call, so one 40,000-crossing ring would truncate the report
       of every feature after it. The rows, the columns, the counts and the prefix are assembled
       below exactly as they were, out of the same kernel answer.
       ⚠ A RUN THAT COULD NOT BE STOPPED IS NOT STARTED, and a carried pass that was refused is
       thrown away WHOLE — every feature is then validated here, by the same kernel, to the same
       answer, and `stats.worker` says which thread did it and why. */

    /* The kernel's own name for that walk. ⚠ Not a second spelling of anything: `GG.validate` above
       is this name, and `worker.ready()` refuses BY IT if the dep-less kernel ever stops offering it
       — so a rename upstream becomes a stated refusal here rather than a silent main-thread run. */
    const VALIDATE_OP = 'validate';

    /* How many positions a geometry is, counted on the RAW arrays, because those are the arrays that
       travel. ⚠ NOT js/gis-geometry.js's `ringsOf` / `pointsOf`: those answer 「この幾何の使える環は
       どれか」 — deduplicated, closed, filtered — which is a different (smaller) number than what is
       copied, and a walk that costs about as much as the thing it is measuring. */
    function positionsIn(g) {
      if (!g || typeof g !== 'object') return 0;
      if (g.type === 'GeometryCollection') {
        let sum = 0;
        for (const s of (g.geometries || [])) sum += positionsIn(s);
        return sum;
      }
      let n = 0;
      const walk = (a) => {
        if (!Array.isArray(a)) return;
        if (typeof a[0] === 'number') { n++; return; }
        for (const x of a) walk(x);
      };
      walk(g.coordinates);
      return n;
    }

    /* ⚠ 観測 (2026-09-19 · node 22 · このリポジトリの data/ecoregions_2017.geojson 847 地物):
       validate 1 件の中央値は、地物の位置数で 〈<10: 0.023 ms〉〈10–50: 0.051〉〈50–100: 0.123〉
       〈100–250: 0.357〉〈250–500: 1.478〉〈500–1000: 6.589〉。空に近い多角形 1 件を別スレッドへ
       往復させる費用は同じ機械で 0.44 ms（中央値・50 回）だった——その 2 つが入れ替わるのが
       250 位置あたりで、この記録では 847 件中 357 件がそれ以上、その 357 件が検査時間 7,291 ms の
       うち 6,905 ms（94.7%）を占める。床の下の 490 件は合わせて 386 ms しかなく、1 件ずつ往復
       させればそのほうが高くつく。⚠ これは上限ではない (CONSTITUTION.md §5)——床の下の地物も
       同じ kernel で同じ答えまで検査される。決めているのは「運ぶか」だけである。
       ⚠ 失効条件: この歩行の位置あたりの費用が変わったとき（掃引線の入れ替え）、または運び方が
       「1 呼び出し 1 地物の構造化複製」でなくなったとき（束ねる受け口ができたとき）。
       ⚠ 正本: この数が要るのはここだけ。塊の上限は発明せず js/gis-worker.js の予算に訊く（下の④）。 */
    const VALIDATE_CARRY_FLOOR = 250;
    /* 1 位置が運ばれている間の費用。`[lng, lat]` は 2 つの float64（16 B）を 2 要素の Array が
       持つ形で、V8 での実測は 72 B/位置（node 22 · --expose-gc · 1e6 件の heapUsed 差）。運ばれて
       いる間はこちらとあちらの両方にあるので倍。⚠ 予算そのものはこの file のものではない——
       js/gis-worker.js `budgetBytes()` が正本で、これはその予算が知りようのない「単位あたりの
       費用」だけである（上の CALC_BYTES_PER_PIXEL と同じ分担）。位置が float64 の組でなくなれば
       失効する。 */
    const VALIDATE_BYTES_PER_POSITION = 144;
    /* 運ぶ価値のあるものが 1 件も無かった。⚠ A REASON, NOT A REFUSAL — 上の CARRIED_ANSWER_BAD と
       同じ理由で `why:` の語彙ではない。読者が受け取るのは答えと、どちらのスレッドが出したかの
       註だけで、成功した実行について誰も文を負っていない。 */
    const NOTHING_WORTH_CARRYING = 'nothing-large-enough';

    /* → { ok:true, answers }                  地物の添字 → kernel の value（運べたものだけ）
       → { ok:false, cancelled:true }          読者が止めた
       → { ok:false, reason, detail }          運べなかった。全部こちらで検査する */
    async function validateOffThread(GG, W, fs, ctx) {
      const no = (reason, detail) => ({ ok: false, reason: reason, detail: detail || null });
      if (!W) return no('worker-not-mounted');
      /* 「口はあるが、この構築の幾何 kernel には別スレッドの扉が無い」を、無い関数を呼んで落ちる
         前に名指す——古い版の kernel を積んだ構築で起こりうる唯一の形である。 */
      if (!GG || !GG.worker || typeof GG.worker.install !== 'function' || typeof GG.worker.request !== 'function') {
        return no('geometry-worker-door-missing');
      }
      if (typeof W.run !== 'function' || typeof W.planBlocks !== 'function' || typeof W.maxConcurrency !== 'function') {
        return no('worker-door-invalid');
      }

      /* ① どれが大きいか。1 回だけ歩き、この数を床と予算の両方に訊く——2 つ目の測り方を作らない。 */
      const size = new Array(fs.length);
      let biggest = 0, worth = 0;
      for (let i = 0; i < fs.length; i++) {
        const n = positionsIn((fs[i] && fs[i].geometry) || null);
        size[i] = n;
        if (n > biggest) biggest = n;
        if (n >= VALIDATE_CARRY_FLOOR) worth++;
      }
      /* ⚠ 扉を開ける前に。運ぶ価値が無いのにスレッドを立てるのは、まさにこの層が測って避けると
         決めたほうの費用である。 */
      if (!worth) return no(NOTHING_WORTH_CARRYING, { features: fs.length, floor: VALIDATE_CARRY_FLOOR, largest: biggest });

      /* ② 扉。install が渡すのは kernel の factory そのもの（写しではなく、あちらで評価される同じ
         source text）。`ready` は形を 1 つも複製する前に、kernel 自身の語で断る。 */
      const inst = GG.worker.install(W);
      if (!inst.ok) return no(inst.reason, inst.detail);
      const rdy = GG.worker.ready(W, VALIDATE_OP);
      if (!rdy.ok) return no(rdy.why, rdy.detail);

      /* ③ 止められない走りは始めない。読者の中止は**運んで**渡す——読み直しでは、仕事が 1 段
         深くなった瞬間に効かなくなる。 */
      let stop = null;
      if (ctx) {
        if (typeof AbortController !== 'function') return no('stop-handle-unavailable');
        if (ctx.signal && ctx.signal.aborted) return { ok: false, cancelled: true };
        stop = new AbortController();
        if (ctx.signal) { try { ctx.signal.addEventListener('abort', () => stop.abort(), { once: true }); } catch (_) { } }
      }

      /* ④ 予算。1 つの塊に入る位置の数は js/gis-worker.js が自分の予算の上でする算術であって、
         ここに書かれた定数ではない。これより大きい 1 地物は運べない——塊に割れる仕事ではない
         ので（1 呼び出し＝1 地物）、その地物はこちらで検査される。 */
      const plan = W.planBlocks({ units: biggest, bytesPerUnit: VALIDATE_BYTES_PER_POSITION, inFlight: W.maxConcurrency() });
      if (!plan || !plan.ok) return no(plan ? plan.why : 'plan-invalid', plan ? plan.detail : null);
      const cap = plan.plan.unitsPerBlock;
      const queue = [];
      for (let i = 0; i < fs.length; i++) if (size[i] >= VALIDATE_CARRY_FLOOR && size[i] <= cap) queue.push(i);
      if (!queue.length) return no('nothing-fits-the-budget', { floor: VALIDATE_CARRY_FLOOR, largest: biggest, fits: cap });

      /* ⑤ 走らせる。同時に幾つ、はこの層が決めない——js/gis-worker.js が持つただ 1 つの上限に
         訊く。`runBlocks` を使わないのは、塊の中で分けられる仕事ではないからである。 */
      const answers = new Map();
      let cancelled = false, failed = null, next = 0;
      const lanes = Math.max(1, Math.min(W.maxConcurrency(), queue.length));
      const lane = async () => {
        while (!cancelled && !failed) {
          const k = next++;
          if (k >= queue.length) return;
          const i = queue[k];
          const res = await W.run(W.geometryJob, GG.worker.request(VALIDATE_OP, [fs[i].geometry]), {
            /* 運ぶのは読者のデータそのもので、譲れる buffer は 1 つも無い（GeoJSON は数の入れ子）。
               `own:'worker'` と述べるのは、この積荷について真でないことを述べることになる。 */
            own: 'caller',
            signal: stop ? stop.signal : null,
          });
          if (!res || !res.ok) {
            const why = res ? res.why : 'worker-answered-nothing';
            /* ⚠ 読者が止めたのと、こちらが止めたのは別である。下で `failed` を立てた lane は
               まだ空中にある呼び出しを終わらせるので、その巻き添えの `aborted` を
               「読者が中止した」と読むと、断った理由が答えから消える。 */
            if (why === 'aborted' || why === 'cancelled') { if (!failed) cancelled = true; return; }
            failed = { why: why, detail: res ? res.detail : null };
            if (stop) { try { stop.abort(); } catch (_) { } }
            return;
          }
          /* Worker は走者であって権威ではない。形の違う答えは、完成して見える表に書き込む前に
             ここで断る——断ればこの pass は丸ごと捨てられ、同じ kernel がこちらで答える。
             ⚠ 包みは 2 枚あり、どちらもこちらが決めた形ではない: 外側は js/gis-worker.js の
             「どの library が答えたか」(`op` は渡した kernel の名前で、演算の名前ではない)、
             内側は js/gis-geometry.js `call` の {ok, value} である。 */
          const v = res.value;
          const call = (v && v.op === GG.worker.op) ? v.value : null;
          const value = (call && call.ok === true) ? call.value : null;
          if (!value || typeof value !== 'object' || typeof value.valid !== 'boolean' || !Array.isArray(value.problems)) {
            failed = { why: CARRIED_ANSWER_BAD, detail: { at: i, op: (v && v.op) || null } };
            if (stop) { try { stop.abort(); } catch (_) { } }
            return;
          }
          answers.set(i, value);
          /* ⚠ 拍子は**単位が着いたところ**で訊く。ここで読んだ「止めて」が、まだ空中にある呼び
             出しを終わらせる——最後の 1 件が着いてから気づくのでは中止にならない。運ばれた地物は
             ここで 1 つ数え、下の組み立ての loop は運ばれなかったものだけを数える。合わせて
             ちょうど 1 地物 1 拍である。 */
          if (ctx) {
            const go = await ctx.tick(1, fs.length);
            if (!go) { cancelled = true; if (stop) { try { stop.abort(); } catch (_) { } } return; }
          }
        }
      };
      const running = [];
      for (let i = 0; i < lanes; i++) running.push(lane());
      await Promise.all(running);

      /* ⚠ 途中まで運べた答えは、答えではない。止められた run はここで終わり、書きかけの表は
         登録されない（下の runValidate が `cancelled` を返す）。断った理由があるならそれが先で、
         巻き添えの中止でそれを隠さない。 */
      if (failed) return no(failed.why, failed.detail);
      if (cancelled) return { ok: false, cancelled: true };
      return { ok: true, answers: answers };
    }

    async function runValidate(ds, params, ctx) {
      const GG = geometry();
      const px = validityPrefix(params);
      const fs = ds.features();
      /* ⚠ 運ぶ試みが先に立つが、答えを組み立てるのはこの下の 1 本の loop のままである。運べた
         地物は kernel の答えを持って、運べなかった地物は同じ kernel にここで訊いて、同じ列に
         なる——どちらのスレッドが走ったかは `stats.worker` の註にしか現れない。 */
      const carried = await validateOffThread(GG, workerKernel(), fs, ctx);
      if (carried.cancelled) return fail('cancelled', { done: ctx.done(), total: fs.length });
      const answers = carried.ok ? carried.answers : null;
      /* ⚠ 「口そのものが無かった」 は 「使えなかった」 に畳まない。件数まで述べるのは、運ぶのが
         大きい地物だけだからである——`used` とだけ書けば、床の下の地物までがあちらで走ったと
         読める。 */
      const note = carried.ok
        ? ('used: ' + answers.size + ' of ' + fs.length + ' features')
        : ('not-used: ' + carried.reason);
      const out = [];
      let invalid = 0, unmeasured = 0;
      for (let fi = 0; fi < fs.length; fi++) {
        const f = fs[fi];
        const had = !!(answers && answers.has(fi));
        if (!had && !(await ctx.tick(1, fs.length))) return fail('cancelled', { done: ctx.done(), total: fs.length });
        const g = (f && f.geometry) || null;
        const v = had ? { ok: true, value: answers.get(fi) } : GG.validate(g);
        let extra;
        if (!v || !v.ok) {
          /* ⚠ 「幾何が無い」 IS NOT 「妥当である」. A statistics table travels through this op with
             every row saying so, rather than being marked clean. */
          unmeasured++;
          extra = {};
          extra[px + 'Valid'] = null;
          extra[px + 'Problems'] = null;
          extra[px + 'Unmeasured'] = String((v && v.why) || 'validate-failed');
        } else {
          const val = v.value;
          if (!val.valid) invalid++;
          extra = {};
          extra[px + 'Valid'] = !!val.valid;
          /* The codes, not a sentence — a column a reader can filter on, in one language or none.
             The positions stay in the kernel's answer; a column holding every vertex index of a
             60,000-point ring is not a column. */
          extra[px + 'Problems'] = (val.problems || []).map((p) => String(p.code)).join(' ') || null;
          if (val.truncated) extra[px + 'Truncated'] = true;
          if ((val.notes || []).length) extra[px + 'Notes'] = val.notes.map((n) => String(n.code)).join(' ');
        }
        out.push({ type: 'Feature', properties: withProps(props(f), extra), geometry: g });
      }
      return { ok: true, features: out, stats: { invalid: invalid, unmeasured: unmeasured, total: fs.length, worker: note } };
    }

    async function runRepair(ds, params, ctx) {
      const GG = geometry();
      const px = validityPrefix(params);
      const winding = (params.winding == null || String(params.winding) === '') ? 'rfc7946' : String(params.winding);
      const allowed = DECL.repair.params[0].values;
      if (allowed.indexOf(winding) < 0) return fail('bad-param', { param: 'winding', value: winding, values: allowed });

      const fs = ds.features();
      const out = [];
      let changed = 0, refused = 0, emptied = 0;
      for (const f of fs) {
        if (!(await ctx.tick(1, fs.length))) return fail('cancelled', { done: ctx.done(), total: fs.length });
        const g = (f && f.geometry) || null;
        const r = GG.repair(g, { winding: winding === 'keep' ? 'keep' : undefined });
        let extra = {}, geom = g;
        if (!r || !r.ok) {
          /* ⚠ A ROW THIS OP COULD NOT REPAIR KEEPS ITS GEOMETRY AND SAYS SO. Dropping it would make
             the answer smaller for a reason nothing recorded — the failure #R743 measured when a
             throwing sweep-line came back as an ordinary smaller result. */
          refused++;
          extra[px + 'Repaired'] = false;
          extra[px + 'Refused'] = String((r && r.why) || 'repair-failed');
        } else {
          const changes = r.changes || [];
          if (changes.length) changed++;
          if (r.geometry == null && g != null) emptied++;
          geom = r.geometry;
          extra[px + 'Repaired'] = changes.length > 0;
          extra[px + 'Changes'] = changes.map((c) => String(c.code)).join(' ') || null;
          /* ⚠ WHAT IS STILL WRONG AFTERWARDS. A repair that reports only success is a claim about
             data the reader can no longer inspect — the original is gone. */
          extra[px + 'Remaining'] = (r.remaining || []).map((p) => String(p.code)).join(' ') || null;
        }
        out.push({ type: 'Feature', properties: withProps(props(f), extra), geometry: geom });
      }
      return { ok: true, features: out, stats: { changed: changed, refused: refused, emptied: emptied, total: fs.length } };
    }

    /* ══ (#R819) 集合についての問い — coverage ═══════════════════════════════════════════════════
       算術は 1 行も無い。js/gis-geometry.js coverage() が測り、この runner がするのは⑴その答えを
       **次の処理の入力になるデータセット**に直すこと ⑵所見が指している地物を身元で名指すこと
       ⑶拒否をそのまま上へ運ぶこと の 3 つである。 */

    /* 「述べられていない」と「空文字」を同じに扱う。panel のテキスト欄は空文字を送る。 */
    function wordOf(v) { return (v == null || String(v).trim() === '') ? null : String(v).trim(); }
    /* 数の欄も同じ——空欄は「述べていない」であって 0 ではない。⚠ 読めない数はこの層で 0 に
       丸めない: kernel が `bad-tolerance` で名指して断るほうが、読者に何が起きたか伝わる。 */
    function numOf(v) { return (v == null || String(v).trim() === '') ? null : v; }

    function coverGeometry(raw) {
      if (raw == null || (typeof raw === 'string' && !raw.trim())) return { ok: true, value: null };
      let value = raw;
      if (typeof raw === 'string') {
        try { value = JSON.parse(raw); } catch (_) { return fail('bad-param', { param: 'cover', detail: 'invalid-json' }); }
      }
      if (value?.type === 'Feature') value = value.geometry;
      if (!value || !polygonsOf(value).length) return fail('bad-param', { param: 'cover', detail: 'needs-polygon' });
      return { ok: true, value };
    }

    async function runCoverage(ds, params, ctx) {
      const GG = geometry();
      /* run() は module と clipper までを見る。「この構築の幾何は集合について答えられるのか」は
         扉そのものに訊く——古い版の kernel を積んだ構築で、無い関数を呼んで落ちるより、
         既にある語で断るほうがよい。 */
      if (!GG || typeof GG.coverage !== 'function') return fail('geometry-unavailable', { needs: 'coverage' });
      const cover = coverGeometry(params.cover);
      if (!cover.ok) return cover;
      const feats = ds.features();
      if (!feats.length) return fail('no-features', { input: 0 });
      /* 添字 → 身元。kernel は**渡した配列の位置**で所見を述べるので、対応表は渡すその配列から
         作る（並べ替えない・間引かない）。 */
      const ids = feats.map((f, i) => featureIdentity(f, i));
      /* 走査は kernel の中で一息に終わる。譲れるのはその前だけで、中止はそこで観測される。 */
      if (!(await ctx.tick(1, 1))) return fail('cancelled', { done: ctx.done(), total: 1 });
      const r = GG.coverage(feats, {
        overlaps: wordOf(params.overlaps), gaps: wordOf(params.gaps), edges: wordOf(params.edges),
        gapToleranceKm: numOf(params.gapToleranceKm), edgeToleranceKm: numOf(params.edgeToleranceKm),
        limit: numOf(params.limit), cover: cover.value,
      });
      /* ⚠ 拒否は kernel の語彙のまま上がる。ここで言い換えれば、同じ 1 つの事実に 2 つの綴りが
         出来る——この file が `geometry-op-unavailable` について既に断っていることと同じ。 */
      if (!r || !r.ok) return r || fail('geometry-failed', { failed: 1 });
      const v = r.value || {};
      const row = (fin, tolerated) => {
        const g = (fin && fin.geometry) || null;
        const d = (fin && fin.detail) || {};
        const extra = {
          _coverage: String(fin.kind),
          /* ⚠ 添字ではなく身元。この列で元のデータセットに結び直せなければ、所見は「どこかに
             重複がある」で終わってしまう。 */
          _coverageOf: (fin.features || []).map((i) => ids[i]),
          /* 'report' で測ったもの・許容の内側だったものは、違反ではない。同じ表に載せて、
             どちらだったかを列で述べる。 */
          _coverageTolerated: !!tolerated,
        };
        if (d.toleranceKm != null) extra._coverageToleranceKm = d.toleranceKm;
        if (d.why != null) extra._coverageWhy = String(d.why);
        if (d.edges != null) extra._coverageEdges = d.edges;
        /* 面を持つ所見には面積を——`clip` が `_areaKm2` を載せるのと同じ規則、同じ実装。 */
        if (g && polygonsOf(g).length) extra._areaKm2 = areaKm2(g);
        return { type: 'Feature', properties: extra, geometry: g };
      };
      const out = [];
      for (const fin of (v.findings || [])) out.push(row(fin, false));
      for (const fin of (v.tolerated || [])) out.push(row(fin, true));
      const stats = {
        conforms: v.conforms, counts: v.counts, asked: v.asked,
        truncated: !!v.truncated, findings: (v.findings || []).length, tolerated: (v.tolerated || []).length,
      };
      /* 述べなかった条件は kernel の 'allow' として解決されている。レシピの隣に置くのは、
         「何を訊いたか」が無い 0 件は読めないからである。 */
      return { ok: true, features: out, stats: stats, resolved: { coverage: v.asked || null } };
    }

    /* ══ (#R819) 区域についての評価 — profile / reach が共有する 1 本 ═════════════════════════════
       ⚠ 新しい幾何も新しい算術もここには無い。走るのは `zonal` と `aggregate` そのもので、この層が
       足すのは次の 3 つだけ:
         ① どの集計がその量について意味を持つかを js/gis-units.js に訊いて**選ぶ**
         ② 走らせた条件（出典・算術・時点・量を述べたのは誰か）を、その列の隣に**述べる**
         ③ 答えられなかったときに、値の列を null で埋めずに**理由を残す**
       ③ が要るのは、null が「そこには何も無かった」とも読めるからである——runZonal が同じ理由で
       零ではなく拒否を返している。ここでは**その出典だけ**が答えられないので、段全体を落とさず
       行に理由を書く。 */

    /* 量の measure（extensive / intensive / nominal）。⚠ 判定は units kernel のもので、
       「人口ならこう」のような主題ごとの分岐はこの file に 1 つも無い。 */
    function measureOf(spec) {
      const UQ = unitKernel();
      if (!UQ || typeof UQ.quantity !== 'function') return null;
      let p = null;
      try { p = UQ.quantity(spec); } catch (_) { p = null; }
      return (p && p.ok && p.q) ? (p.q.measure || null) : null;
    }

    /* 読み方が述べられていなければ、量が決める。⚠ 既定を 1 つ書くと、分類の格子に平均を出す。 */
    function readingFor(measure, isRaster, named) {
      if (measure === 'nominal') return isRaster ? 'composition' : 'presence';
      if (measure === 'extensive') return 'total';
      if (measure === 'intensive') return 'typical';
      /* 量が述べられていないとき。読む値があるなら「その区域で典型的にいくらか」、無いなら
         「いくつあるか」——どちらも量の宣言を要さない問いである。 */
      return named ? 'typical' : 'presence';
    }

    /* 読み方 → その入力の上の算術。⚠ 対応表であって判断ではない: 意味を持つかどうかは下で
       units kernel に訊き、持たなければ走らせない。 */
    function methodFor(reading, isRaster) {
      if (reading === 'presence') return 'count';
      if (reading === 'composition') return isRaster ? 'classes' : null;
      if (reading === 'total') return 'sum';
      return isRaster ? 'mean' : 'areaWeightedMean';
    }

    /* データセットが述べている時点。⚠ 述べていなければ null であって、今日でもファイル名でも
       隣の行でもない（.agents/rules/historical-verification.md §2-3）。 */
    function timeStatement(R, ds) {
      const t = ds && ds.time;
      if (!t) return null;
      const span = (typeof R.timeSpan === 'function') ? R.timeSpan(ds) : null;
      return { kind: String(t.kind), start: span ? span.start : null, end: span ? span.end : null };
    }

    /* 読者が述べた対象時点と、出典が述べている時点の関係。⚠ 出典に書き込まない——比較して、
       その結果を述べるだけ。 */
    function timeMatch(stated, srcTime) {
      if (stated == null) return null;
      if (!srcTime) return 'source-undeclared';
      if (srcTime.start == null && srcTime.end == null) return 'source-undeclared';
      if (srcTime.start != null && stated.end < srcTime.start) return 'outside';
      if (srcTime.end != null && stated.start > srcTime.end) return 'outside';
      return 'covers';
    }

    /* 出典が述べている取得の完全性（provenance.coverage）。無ければ null＝「述べていない」。 */
    function coverageStatement(ds) {
      const c = (ds && ds.provenance && ds.provenance.coverage) || null;
      if (!c) return null;
      return { completeness: c.completeness == null ? null : String(c.completeness), reason: c.reason == null ? null : String(c.reason) };
    }

    async function runProfileLike(who, zoneDs, srcDs, params, R, ctx) {
      const isRaster = String(srcDs.kind || 'vector') === 'raster';
      /* 格子を渡されたときだけ格子の kernel が要る。宣言で `needsRaster` にすると、地物だけを
         読む呼び出しまで「載っていない」で断ることになる。 */
      if (isRaster && !rasterKernel()) return fail('raster-unavailable');

      const field = wordOf(params.field), band = wordOf(params.band);
      /* 列と帯を取り違えた呼び出しは、黙って片方を無視せずに断る。 */
      if (!isRaster && band != null) return fail('bad-param', { param: 'band', value: band, kind: 'vector' });
      if (isRaster && field != null) return fail('bad-param', { param: 'field', value: field, kind: 'raster' });
      if (!isRaster && field != null && !hasField(srcDs, field)) return fail('unknown-field', { field: field });

      /* 量: 呼び手 → 列（`quantityFor` の規則）。格子は帯自身の宣言も読む——runZonal と同じ順で、
         同じ 2 人の著者を同じ順に訊く。 */
      const named = isRaster ? band : field;
      const qs = quantityFor(params.quantity, srcDs, named);
      if (!qs.ok) return qs;
      let spec = qs.spec, statedBy = qs.from;
      if (spec == null && isRaster) {
        const bi = bandIndexOf(srcDs, band);
        if (!bi.ok) return bi.res;
        const b = (srcDs.bands[bi.index] || {});
        if (b.quantity != null) { spec = b.quantity; statedBy = 'band'; }
      }

      const asked = wordOf(params.reading);
      if (asked != null && PROFILE_READINGS.indexOf(asked) < 0) return fail('bad-param', { param: 'reading', value: asked, values: PROFILE_READINGS.slice() });
      const reading = asked || readingFor(measureOf(spec), isRaster, named);
      const method = methodFor(reading, isRaster);
      /* 地物の上に「構成（どの分類がどれだけ）」は無い: `aggregate` は分類ごとの面積を持たない。
         黙って別の答えを出すより、要るものを名指して断る。 */
      if (method == null) return fail('bad-param', { param: 'reading', value: reading, kind: 'vector' });

      /* ④ その算術はこの量について意味を持つか。⚠ `classes` は「どの分類がどれだけ」なので、
         units kernel には majority と同じ問いを出す——runZonal が同じ変換をしている。 */
      const agg = aggregationVerdict(spec, (method === 'classes') ? 'majority' : method, 'space');

      const asOfWord = wordOf(params.asOf);
      let asOf = null;
      if (asOfWord != null) {
        asOf = (typeof R.momentOf === 'function') ? R.momentOf(asOfWord) : null;
        if (!asOf) return fail('bad-param', { param: 'asOf', value: asOfWord });
      }
      const srcTime = timeStatement(R, srcDs);
      const match = timeMatch(asOf, srcTime);

      const outName = wordOf(params.outName) || (reading + '_' + (named || (isRaster ? 'band' : 'features')));
      /* この op が足す列も、読者の列を潰してはならない——値の列については delegate 自身が同じ
         規則で断る（`output-column-in-use`）。 */
      const sideNames = [outName + '_source', outName + '_method', outName + '_time', outName + '_quantityFrom', outName + '_why'];
      if (asOfWord != null) sideNames.push(outName + '_asOf', outName + '_timeMatch');
      for (const nm of sideNames) if (hasField(zoneDs, nm)) return fail('output-column-in-use', { name: nm });

      const weightBy = (method === 'areaWeightedMean')
        /* ⚠ 区域の統計における「面積」は**区域の中の地面**である。member 自身の広がりで重み付ける
           読み方も実在するので、述べられていればそれに従う（AGG_WEIGHT_BASES の註）。 */
        ? (wordOf(params.weightBy) || 'intersectionArea')
        : null;

      const delegate = (total) => (isRaster
        ? runZonal(zoneDs, srcDs, {
          band: band, stat: method, outName: outName, boundary: wordOf(params.boundary), total: total,
          /* ⚠ 呼び手の宣言だけを渡す。帯が述べたものを parameter に着せ替えると、格子が自分の
             宣言を読者のものとして記録する（[[intmap-data-must-not-claim-an-author-it-lacks]]）。 */
          quantity: (qs.from === 'caller') ? params.quantity : null,
        }, R, ctx)
        : runAggregate(zoneDs, srcDs, {
          stat: method, field: field, outName: outName, weightBy: weightBy,
          quantity: (qs.from === 'caller') ? params.quantity : null,
        }, R, ctx));

      let total = wordOf(params.total);
      let unanswered = null, res = null;
      const weightOk = (isRaster && method === 'mean' && agg.weight === 'area');
      if (agg.verdict === 'refused' || (agg.verdict === 'needs-weight' && !weightOk)) {
        /* ⚠ 「密度は足せない、面積を掛けてから足せ」は拒否ではなく**処方**である。js/gis-raster.js
           の total rule がその算術を持っているので、走らせる前に諦めない。規則の名前はこの file に
           1 つも書かれていない: 公開されている集合から 1 つ試し、合わなければ**その拒否が返した
           `fits`** が正しい規則を教える（.agents/rules/one-pass-or-a-reason.md §5——2 度目は、
           1 度目が実際に返した事実で違うことをする）。 */
        const rules = (isRaster && method === 'sum' && !total) ? paramValues(DECL.zonal, 'total') : null;
        if (rules && rules.length) {
          let t = rules[0];
          let attempt = await delegate(t);
          if (!attempt.ok && attempt.why === 'total-rule-refused') {
            const fits = (attempt.detail && Array.isArray(attempt.detail.fits)) ? attempt.detail.fits.filter((x) => x !== t) : [];
            if (fits.length) { t = fits[0]; attempt = await delegate(t); }
          }
          if (attempt.ok) { total = t; res = attempt; }
          else if (attempt.why === 'total-rule-refused' || attempt.why === 'aggregation-refused') {
            unanswered = { why: (attempt.detail && attempt.detail.why) || attempt.why, remedy: agg.remedy || null, verdict: agg.verdict };
          } else return attempt;                       /* 段そのものが組み立て違いなら、それは拒否 */
        } else {
          unanswered = { why: agg.why || null, remedy: agg.remedy || null, verdict: agg.verdict };
        }
      }
      if (!res && !unanswered) {
        res = await delegate(total);
        if (!res || !res.ok) return res || fail('zonal-failed');
      }

      const statement = {
        of: who, source: srcDs.id, sourceKind: isRaster ? 'raster' : 'vector',
        column: outName, reading: reading, method: method, total: total || null,
        weightBy: weightBy, boundary: isRaster ? (wordOf(params.boundary) || null) : null,
        quantityStatedBy: (spec != null) ? (statedBy || 'caller') : null,
        time: srcTime, asOf: asOfWord, timeMatch: match,
        coverage: coverageStatement(srcDs),
        answered: !unanswered,
        why: unanswered ? (unanswered.why || null) : null,
        remedy: unanswered ? (unanswered.remedy || null) : null,
      };
      const side = {};
      side[outName + '_source'] = String(srcDs.id);
      side[outName + '_method'] = unanswered ? null : String(total || method);
      side[outName + '_time'] = srcTime;
      side[outName + '_quantityFrom'] = statement.quantityStatedBy;
      /* ⚠ 空欄にしない。答えられなかったのはこの出典についてであって、区域についてではない。 */
      side[outName + '_why'] = statement.why;
      if (asOfWord != null) { side[outName + '_asOf'] = asOfWord; side[outName + '_timeMatch'] = match; }

      if (unanswered) {
        /* 区域はそのまま、値の列は**作らない**。null の列は「そこには何も無い」と読めてしまう。 */
        const zones = zoneDs.features();
        const out = [];
        for (const f of zones) {
          if (!(await ctx.tick(1, zones.length))) return fail('cancelled', { done: ctx.done(), total: zones.length });
          out.push({ type: 'Feature', properties: withProps(props(f), side), geometry: (f && f.geometry) || null });
        }
        return { ok: true, features: out, stats: { profile: statement }, resolved: { profile: statement } };
      }

      const out = res.features.map((f) => ({ type: 'Feature', properties: withProps(props(f), side), geometry: (f && f.geometry) || null }));
      const stats = Object.assign({}, res.stats || {}, { profile: statement });
      const resolved = Object.assign({}, res.resolved || {}, { profile: statement });
      return { ok: true, features: out, stats: stats, resolved: resolved };
    }

    async function runProfile(zoneDs, srcDs, params, R, ctx) { return runProfileLike('profile', zoneDs, srcDs, params, R, ctx); }

    /* ══ (#R819) 到達圏を、他のデータと同じ土俵に ═══════════════════════════════════════════════
       評価そのものは `profile` と同じ 1 本を通る（同じ列・同じ条件の述べ方でなければ「比べられる」
       にならない）。足すのは到達圏どうしの**重なりの地面**で、これが無いと施設ごとの人口を足した
       読者は同じ人間を何度も数える。 */
    async function runReach(reachDs, srcDs, params, R, ctx) {
      const GG = geometry();
      if (!GG || typeof GG.coverage !== 'function') return fail('geometry-unavailable', { needs: 'coverage' });
      const base = await runProfileLike('reach', reachDs, srcDs, params, R, ctx);
      if (!base || !base.ok) return base || fail('zonal-failed');

      const feats = reachDs.features();
      const ids = feats.map((f, i) => featureIdentity(f, i));
      /* ⚠ 'report'。到達圏が重なるのは誤りではない——測って述べるためのものである。 */
      const cov = GG.coverage(feats, { overlaps: 'report' });
      if (!cov || !cov.ok) return cov || fail('geometry-failed', { failed: 1 });
      const v = cov.value || {};
      /* 1 つの到達圏について、他のどれかと共有している地面は 1 枚である（2 つと重なっていても
         地面は 1 度しか数えない）ので、断片を union してから測る。 */
      const pieces = new Map();
      for (const fin of (v.findings || []).concat(v.tolerated || [])) {
        if (!fin || fin.kind !== 'overlap' || !fin.geometry) continue;
        for (const i of (fin.features || [])) {
          if (!pieces.has(i)) pieces.set(i, []);
          pieces.get(i).push(fin.geometry);
        }
      }
      const led = makeGeoLedger();
      const overlapKm2 = new Map();
      for (const [i, list] of pieces) {
        if (!(await ctx.tick(1, pieces.size))) return fail('cancelled', { done: ctx.done(), total: pieces.size });
        if (list.length === 1) { overlapKm2.set(i, areaKm2(list[0])); continue; }
        const u = GG.attempt.union(list);
        if (!led.ok(u)) continue;
        overlapKm2.set(i, u.geometry ? areaKm2(u.geometry) : 0);
      }

      const prov = reachDs.provenance || {};
      const recipe = { kind: String(prov.kind || 'unknown'), op: prov.op == null ? null : String(prov.op), params: prov.params || null };
      const reachTime = timeStatement(R, reachDs);
      /* ⚠⚠ 行と到達圏の対応は、**数えて**決める。評価を行った runner は地面を持たない行を落とすので
         （`!g || polygonsOf(g).length === 0`）、出てきた行の i 番目が元の i 番目だとは限らない——
         そこを取り違えると、重なりの地面が隣の施設の行に載る。落ちた行が無いとき（長さが一致）と
         1 つも落ちなかったとき（答えられなかった経路）の 2 つだけが対応づけられる場合で、
         どちらでもなければ**身元を名乗らない**: 間違った身元より、無い身元のほうがよい。 */
      const areal = [];
      for (let i = 0; i < feats.length; i++) { const g = feats[i] && feats[i].geometry; if (g && polygonsOf(g).length) areal.push(i); }
      const mapRow = (base.features.length === areal.length) ? ((k) => areal[k])
        : ((base.features.length === feats.length) ? ((k) => k) : null);
      const out = base.features.map((f, k) => {
        const i = mapRow ? mapRow(k) : null;
        const ov = (i != null && overlapKm2.has(i)) ? overlapKm2.get(i) : 0;
        const own = (f && f.properties && typeof f.properties._areaKm2 === 'number') ? f.properties._areaKm2 : (f && f.geometry ? areaKm2(f.geometry) : null);
        const extra = {
          /* ⚠ 対応が取れなかった行には、重なりの数を書かない。0 と「測れなかった」を同じ欄に
             入れるのは、この層が他所で何度も断っている取り違えである。 */
          _reachOverlapKm2: mapRow ? ov : null,
          /* 誰とも共有していない地面。⚠ 差であって、独立な測定ではない——同じ 2 つの面積から
             出しているので、読者はどちらも見て確かめられる。 */
          _reachExclusiveKm2: (own == null || !mapRow) ? null : Math.max(0, own - ov),
          _reachOf: (i == null || ids[i] == null) ? null : ids[i],
          _reachFrom: recipe.op || recipe.kind,
          _reachTime: reachTime,
        };
        return { type: 'Feature', properties: withProps(props(f), extra), geometry: (f && f.geometry) || null };
      });
      const overlaps = pieces.size;
      const reach = {
        recipe: recipe, time: reachTime, catchments: feats.length,
        overlapping: overlaps,
        /* ⚠ 「足し上げると二重に数える」は、読者が知らないと直せない事実である。 */
        sumDoubleCounts: overlaps > 0,
        /* 行と到達圏の対応が取れたか。取れていない答えは、重なりの欄を持たない。 */
        aligned: !!mapRow,
        truncated: !!v.truncated,
      };
      const stats = Object.assign({}, base.stats || {}, { reach: reach });
      const resolved = Object.assign({}, base.resolved || {}, { reach: reach });
      /* 幾何が答えられなかった union があれば、その事実は withGeoStats が同じ 1 か所で述べる。 */
      return withGeoStats({ ok: true, features: out, stats: stats, resolved: resolved }, led);
    }

    /* ══ (#R819) 区域区分が変わっているとき、何を同じ対象として比べるのか ═══════════════════════
       ⚠ 対応表は `intersect` と同じ 1 つの交差演算で作る。それでも runOverlay を呼ばないのは、
       あの op の行が**左側の身元を運んでいない**（`_overlayId` は右側のもの）ためで、区分の対応表は
       両側の身元が無ければ対応表ではない。使っているのは同じ kernel の同じ扉・同じ索引・同じ
       面積関数で、新しい幾何は 1 つも無い。 */
    async function runCompareZones(aDs, bDs, params, R, ctx) {
      const GG = geometry();
      if (!GG || typeof GG.coverage !== 'function') return fail('geometry-unavailable', { needs: 'coverage' });
      const A = windowsOf(aDs), B = windowsOf(bDs);
      if (!A.length) return fail('no-features', { input: 0 });
      if (!B.length) return fail('no-features', { input: 1 });

      const field = wordOf(params.field);
      if (field != null && !hasField(aDs, field)) return fail('unknown-field', { field: field });
      const qs = quantityFor(params.quantity, aDs, field);
      if (!qs.ok) return qs;
      /* ⚠ 按分は「足せる量」にしか意味が無い。人口は按分できるが、人口密度・比率・分類は
         できない——判定は js/gis-units.js のもので、断られたら列を作らずに理由を載せる。 */
      const agg = field ? aggregationVerdict(qs.spec, 'sum', 'space') : null;
      const apportionable = !!(agg && agg.verdict !== 'refused' && agg.verdict !== 'needs-weight');
      const outName = field ? (wordOf(params.outName) || (field + '_apportioned')) : null;
      if (outName && (hasField(aDs, outName) || hasField(bDs, outName))) return fail('output-column-in-use', { name: outName });

      const cover = coverGeometry(params.cover);
      if (!cover.ok) return cover;
      const conditions = {
        overlaps: wordOf(params.overlaps) || 'report',
        gaps: wordOf(params.gaps) || 'report',
        edges: wordOf(params.edges),
        gapToleranceKm: numOf(params.gapToleranceKm), edgeToleranceKm: numOf(params.edgeToleranceKm),
        cover: cover.value,
      };
      const explicitlyAsked = Object.keys(conditions).some(key => params[key] != null && params[key] !== '');
      const strict = !!cover.value || Object.values(conditions).includes('forbid');
      const partition = [];
      for (const [input, list] of [A, B].entries()) {
        if (!(await ctx.tick(0, A.length))) return fail('cancelled', { done: ctx.done(), total: A.length });
        const r = GG.coverage(list.map(x => x.geometry), conditions);
        if (!r?.ok) {
          if (explicitlyAsked) return r || fail('geometry-failed', { failed: 1 });
          partition.push({ asked: null, unmeasured: r?.why || null });
          continue;
        }
        const v = r.value;
        const finding = (f) => ({
          ...f, features: f.features.map(i => list[i].id),
          areaKm2: f.geometry && polygonsOf(f.geometry).length ? areaKm2(f.geometry) : null,
        });
        const report = {
          conforms: v.conforms, counts: v.counts, asked: v.asked, truncated: !!v.truncated,
          findings: v.findings.map(finding), tolerated: v.tolerated.map(finding),
        };
        if (strict && !report.conforms) return fail('geometry-invalid', { input, coverage: report });
        partition.push(report);
      }

      const timeA = timeStatement(R, aDs), timeB = timeStatement(R, bDs);
      for (const b of B) b.areaKm2 = areaKm2(b.geometry);
      const cand = candidateSource(B);
      const led = makeGeoLedger();
      const out = [];
      let matched = 0;
      for (let i = 0; i < A.length; i++) {
        if (!(await ctx.tick(1, A.length))) return fail('cancelled', { done: ctx.done(), total: A.length });
        const a = A[i];
        const aArea = areaKm2(a.geometry);
        const av = field ? R.asNumber(a.props[field]) : null;
        cand.each(a.bbox, 0, (b) => {
          const r = GG.attempt.intersection(a.geometry, b.geometry);
          if (!led.ok(r)) return true;
          if (!r.geometry) return true;                         /* 触れているだけは対応ではない */
          const ia = areaKm2(r.geometry);
          const extra = {
            _compare: 'match', _compareA: a.id, _compareB: b.id,
            _areaKm2: ia, _compareFromKm2: aArea, _compareToKm2: b.areaKm2,
            /* ⚠ 割合は返すが、「分割」「併合」「同一」の判定は返さない。それは閾値であり、
               閾値はこの層が持てない読者の主張である。 */
            _compareShareOfA: (aArea > 0) ? (ia / aArea) : null,
            _compareShareOfB: (b.areaKm2 > 0) ? (ia / b.areaKm2) : null,
            _compareTimeA: timeA, _compareTimeB: timeB,
          };
          if (field) {
            if (!apportionable) extra._compareApportionWhy = (agg && agg.why) ? String(agg.why) : 'quantity-undeclared';
            else if (av == null) extra._compareApportionWhy = 'value-unreadable';
            else if (!(aArea > 0)) extra._compareApportionWhy = 'source-unit-has-no-area';
            else {
              extra[outName] = av * (ia / aArea);
              extra._compareApportionBy = 'area-share';
              /* ⚠ 仮定は出力に載る。面積で按分することは「その単位の中では一様に分布している」と
                 述べることであり、述べずに数だけ配るのは読者に検証させない。 */
              extra._compareApportionAssumption = 'uniform-within-source-unit';
            }
          }
          matched++;
          out.push({ type: 'Feature', properties: extra, geometry: r.geometry });
          return true;
        });
      }

      /* 比べられない部分——片方にしか地面が無いところ。⚠ ①の coverage に、もう一方の union を
         「覆っているはずの範囲」として渡して訊く。差分を自前で組むより、同じ 1 つの判定が
         同じ答えを返すほうがよい。 */
      const unionOf = (list) => GG.attempt.union(list.map((x) => x.geometry));
      const uA = unionOf(A), uB = unionOf(B);
      if (!led.ok(uA) || !led.ok(uB)) return fail('geometry-failed', { failed: led.failed(), why: led.why(), detail: led.detail() });
      const unmatched = (setList, coverGeom, tag) => {
        if (!coverGeom) return null;
        const r = GG.coverage(setList.map((x) => x.geometry), { cover: coverGeom });
        if (!r || !r.ok) return r || fail('geometry-failed', { failed: 1 });
        const v = r.value || {};
        for (const fin of (v.findings || []).concat(v.tolerated || [])) {
          if (!fin || fin.kind !== 'uncovered' || !fin.geometry) continue;
          out.push({
            type: 'Feature',
            properties: {
              _compare: tag, _areaKm2: areaKm2(fin.geometry),
              _compareTimeA: timeA, _compareTimeB: timeB,
            },
            geometry: fin.geometry,
          });
        }
        return null;
      };
      /* A の地面のうち B が覆っていないところ ＝ B の集合を A の範囲について訊く。 */
      const r1 = unmatched(B, uA.geometry, 'unmatched-a');
      if (r1) return r1;
      const r2 = unmatched(A, uB.geometry, 'unmatched-b');
      if (r2) return r2;

      const stats = {
        matched: matched, a: A.length, b: B.length,
        /* ⚠ 述べられていない時点は「述べられていない」と載る。片方の日付をもう片方に代入しない。 */
        time: { a: timeA, b: timeB },
        apportioned: field ? apportionable : null,
        apportionWhy: (field && !apportionable && agg) ? (agg.why || null) : null,
        partition: { a: partition[0], b: partition[1] },
      };
      const res = withGeoStats({ ok: true, features: out }, led, stats);
      if (res.ok) res.resolved = { compareZones: { time: stats.time, apportioned: stats.apportioned, column: outName, coverage: { a: partition[0].asked, b: partition[1].asked } } };
      return res;
    }

    /* ── (#R783) どの面なら、述べられた要求を満たせるのか ─────────────────────────────────────
       ⚠ THIS LAYER DOES NOT ENUMERATE SURFACES AND DOES NOT MEASURE THEM. Every name, every figure
       and every plane below comes out of js/gis-crs.js's own doors: surfaces() for the ground's
       declared accuracy, certify() for the sphere's measured envelope, suggest() for the planes it
       ranks over THIS data. A list assembled here would be the second opinion #R756 removed, and it
       would fall behind the day the kernel gains a fourth surface. */
    function surfacesMeeting(CK, input, what, tol) {
      const out = [];
      let list = null;
      try { list = CK.surfaces(); } catch (_) { list = null; }
      for (const s of (list || [])) {
        if (!s || !Array.isArray(s.measures) || s.measures.indexOf(what) < 0) continue;
        const call = (s.call && s.call[what]) || null;
        if (s.isGround) {
          const w = groundEnvelope(CK, what);
          if (w != null && w <= tol) out.push({ surface: s.name, spec: null, worst: w, call: call });
          continue;
        }
        if (!s.certifiable) continue;
        if (s.name === 'sphere') {
          const w = sphereEnvelope(CK, input, what);
          if (w != null && w <= tol) out.push({ surface: s.name, spec: null, worst: w, call: call });
          continue;
        }
        /* a plane has to be NAMED, so the kernel parameterises its own candidates from this data and
           says which of them stay inside the requirement — it ranks and does not choose */
        let ranked = null;
        try { ranked = CK.suggest(input, { purpose: (what === 'area') ? 'area' : 'distance', tolerance: tol }); } catch (_) { ranked = null; }
        for (const c of ((ranked && ranked.candidates) || [])) {
          if (c.within !== true || !c.worst) continue;
          out.push({ surface: s.name, spec: c.spec, code: c.code, worst: (what === 'area') ? c.worst.area : c.worst.length, call: call });
        }
      }
      return out;
    }

    /* The ground's envelope is its DECLARED accuracy — it is the reference, so certifying it against
       itself would be the co-designed reader js/gis-crs.js refuses to be. */
    function groundEnvelope(CK, what) {
      let list = null;
      try { list = CK.surfaces(); } catch (_) { list = null; }
      for (const s of (list || [])) {
        if (!s || !s.isGround) continue;
        const acc = s.accuracy && s.accuracy[what];
        return (acc && typeof acc.relative === 'number') ? acc.relative : null;
      }
      return null;
    }

    /* The sphere's is MEASURED over the reader's own data, because it depends on where they are. */
    function sphereEnvelope(CK, input, what) {
      let cert = null;
      try { cert = CK.certify('sphere', input); } catch (_) { cert = null; }
      if (!cert || !cert.worst) return null;
      const w = (what === 'area') ? cert.worst.boundArea : cert.worst.boundLength;
      return (typeof w === 'number' && isFinite(w)) ? w : null;
    }

    /* ── measure: the plane is the reader's, and its distortion travels with the number (#R752) ── */

    async function runMeasure(ds, params, R, ctx) {
      const what = String(params.what == null ? '' : params.what);
      /* (#R783) ⚠ BY NAME, NOT BY POSITION. These two read params[0] and params[2] until a fifth
         parameter was inserted between them and `unit` silently became `surface`'s list — an index
         written beside a declaration is a copy of its order. */
      const wants = paramValues(DECL.measure, 'what');
      if (wants.indexOf(what) < 0) return fail('bad-param', { param: 'what', value: what, values: wants });
      const unit = (params.unit == null || String(params.unit) === '') ? 'km' : String(params.unit);
      const units = paramValues(DECL.measure, 'unit');
      if (units.indexOf(unit) < 0) return fail('bad-param', { param: 'unit', value: unit, values: units });

      /* (#R783) 述べた要求と、述べた面。⚠ BOTH ARE READ BEFORE ANY ARITHMETIC: a requirement that is
         not a number is a mistake in the call, and finding that out after a column of areas has been
         computed answers a different question (the kernel reads its own tolerance the same way). */
      let tol = null;
      if (params.tolerance != null && String(params.tolerance).trim() !== '') {
        tol = Number(params.tolerance);
        if (!isFinite(tol) || tol <= 0) return fail('bad-param', { param: 'tolerance', value: params.tolerance, unit: 'ratio' });
      }
      const wanted = (params.surface == null || String(params.surface).trim() === '') ? null : String(params.surface).trim();

      const spec = (params.crs == null || String(params.crs).trim() === '') ? null : String(params.crs).trim();
      let P = null, CK = null;
      if (wanted != null || tol != null) {
        /* ⚠ 「訊けなかった」 は 「無い」 ではない。 Both of these questions belong to js/gis-crs.js, so
           a page where it is not mounted answers that rather than measuring something else. */
        CK = crsKernel();
        if (!CK) return fail('crs-unavailable', wanted != null ? { surface: wanted } : { tolerance: tol });
      }
      if (wanted != null) {
        const allowed = paramValues(DECL.measure, 'surface');
        if (!allowed) return fail('crs-unavailable', { surface: wanted });
        if (allowed.indexOf(wanted) < 0) return fail('bad-param', { param: 'surface', value: wanted, values: allowed });
      }
      const ground = groundSurfaceName();
      /* ⚠ 二つ述べられたら、それは呼び出しの誤りである。 A plane named beside a surface that has no
         plane in it is two answers to one question, and picking one silently is the unit nobody said
         out loud (#R752's whole reason for making the plane a parameter). */
      if (wanted != null && spec && wanted !== 'stated-plane') {
        return fail('bad-param', { param: 'surface', value: wanted, crs: spec, values: paramValues(DECL.measure, 'surface') });
      }
      if (wanted === 'stated-plane' && !spec) {
        return fail('bad-param', { param: 'crs', value: null, surface: wanted, spellings: paramValues(DECL.measure, 'crs') });
      }
      const onGround = wanted != null && ground != null && wanted === ground;
      if (spec) {
        CK = crsKernel();
        if (!CK || typeof CK.projection !== 'function') return fail('crs-unavailable', { crs: spec });
        P = CK.projection(spec);
        /* ⚠ 「その面は作れなかった」 CARRIES ITS OWN REASON. The kernel says why (an unknown code, a
           plane whose parameters were not given, a radius it will not invent); folding all of them
           into one `bad-param` would send the reader to look at the wrong thing. */
        if (!P) {
          /* WARNING (#R756) A REFUSAL THAT DOES NOT SAY WHAT WOULD HAVE WORKED sends the reader to
             guess at a grammar. The spellings come from the kernel that owns the planes. */
          const spellings = paramValues(DECL.measure, 'crs');
          const detail = { crs: spec, why: (CK.why && CK.why()) || null };
          if (spellings) detail.spellings = spellings;
          return fail('crs-plane-unusable', detail);
        }
      }

      const base = (params.outName != null && String(params.outName).trim() !== '')
        ? String(params.outName).trim()
        : (what === 'area' ? ('_area' + (unit === 'm' ? 'M2' : 'Km2')) : ('_length' + (unit === 'm' ? 'M' : 'Km')));
      if (hasField(ds, base)) return fail('output-column-in-use', { name: base });

      const fs = ds.features();

      /* (#R783) ⚠ 数を出してから取り消すことはできない。 For the two surfaces this layer does not hand
         a tolerance to per geometry (the sphere's arithmetic is its own; the ground's accuracy is
         declared by the kernel that implements it), the stated requirement is compared against the
         measured envelope BEFORE the loop. The plane's is applied by the kernel inside areaOn /
         lengthOn, over each geometry, which is where that measurement belongs. */
      if (tol != null && !spec) {
        const env = onGround ? groundEnvelope(CK, what) : sphereEnvelope(CK, fs, what);
        if (env == null) return fail('crs-accuracy-unmeasured', { tolerance: tol, what: what, surface: onGround ? ground : 'sphere' });
        if (!(env <= tol)) {
          return fail('crs-accuracy-outside-tolerance', {
            tolerance: tol, worst: env, what: what, unit: 'ratio', surface: onGround ? ground : 'sphere',
            /* ⚠ 「信頼できない」 だけを返さない（#R783 の kernel 側と同じ形）。 */
            alternatives: surfacesMeeting(CK, fs, what, tol),
          });
        }
      }

      const out = [];
      let measured = 0, refusedRows = 0;
      for (const f of fs) {
        if (!(await ctx.tick(1, fs.length))) return fail('cancelled', { done: ctx.done(), total: fs.length });
        const g = (f && f.geometry) || null;
        const extra = {};
        if (!g) {
          /* A row with no place has no area. null, not 0 — 0 is a measurement. */
          extra[base] = null;
        } else if (onGround) {
          /* (#R783) 地面の上で、平面を1枚も挟まずに測る。 ⚠ THE ARITHMETIC IS NOT REIMPLEMENTED HERE:
             these are js/gis-crs.js's two ground doors, which carry their own declared accuracy. */
          const m = (what === 'area') ? CK.areaOnGround(g, { unit: unit === 'm' ? 'm2' : 'km2' })
            : CK.lengthOnGround(g, { unit: unit });
          if (!m || !m.ok) {
            refusedRows++;
            extra[base] = null;
            extra[base + 'Refused'] = String((m && m.why) || 'measure-failed');
          } else {
            measured++;
            extra[base] = m.value;
          }
        } else if (!P) {
          /* The geodesic answer this layer has always given, unchanged. ⚠ `areaKm2` is the ONE
             implementation of 「面積」 in this file; a second walk here would be a second opinion. */
          const km = (what === 'area') ? areaKm2(g) : lengthKm(g);
          extra[base] = (km == null) ? null : (unit === 'm' ? (what === 'area' ? km * 1e6 : km * 1e3) : km);
          if (extra[base] != null) measured++;
        } else {
          /* ⚠ (#R783) THE TOLERANCE IS HANDED TO THE KERNEL, NOT APPLIED HERE. It measures the
             envelope over this very geometry and either lets the number through or answers with the
             surfaces that would meet it; `options.tolerance` absent means nothing is computed and
             nothing is refused, which is what keeps every old call identical to the bit. */
          const mOpts = (what === 'area') ? { unit: unit === 'm' ? 'm2' : 'km2' } : { unit: unit };
          if (tol != null) mOpts.tolerance = tol;
          const m = (what === 'area') ? CK.areaOn(P, g, mOpts) : CK.lengthOn(P, g, mOpts);
          if (!m || !m.ok) {
            /* ⚠ 要求を満たせなかったことは、この行の話ではなく、この測定の話である。 A reader who
               stated a tolerance asked for numbers they can stand behind; answering with a column of
               nulls beside one refusal code would be the 「表面的な対処」 this project forbids. The
               kernel's own detail — how far off, the certificate, and the surfaces that can — is
               handed up whole. */
            if (tol != null && m && m.why === 'crs-accuracy-outside-tolerance') {
              return fail(m.why, Object.assign({ surface: 'stated-plane', plane: spec }, m.detail || {}));
            }
            refusedRows++;
            extra[base] = null;
            extra[base + 'Refused'] = String((m && m.why) || 'measure-failed');
          } else {
            measured++;
            extra[base] = m.value;
            /* ⚠ THE DISTORTION TRAVELS WITH THE NUMBER, IN THE SAME ROW. An area measured on Web
               Mercator at 60°N is four times the truth; a column of those with nothing beside them
               is a value whose caveat is missing, which is the shape this project keeps catching.
               The scale is the kernel's measurement over this very geometry, not a constant. */
            const sc = (what === 'area') ? m.areaScale : m.scale;
            if (sc) { extra[base + 'ScaleMin'] = sc.min; extra[base + 'ScaleMax'] = sc.max; }
          }
        }
        out.push({ type: 'Feature', properties: withProps(props(f), extra), geometry: g });
      }
      /* ⚠ (#R756) 面の「有効範囲」を、宣言したまま誰にも訊いていなかった。 js/gis-crs.js has had
         `assess()` since #R752 — how many of the reader's own positions fall outside the plane's
         stated area of use, by how far, and which one first — and `measure` never called it. A UTM
         zone measured two zones away answered with a number and no sign that it had left the plane.
         ⚠ IT IS REPORTED, NOT ENFORCED. `outside: 0` is not a claim of suitability (a whole-world
         plane can never report anything else), so a refusal here would be a judgement this layer is
         not entitled to make — the reader asked for this plane. What it gets is the measurement. */
      let fit = null;
      if (P && CK && typeof CK.assess === 'function') {
        const a = CK.assess(P, fs);
        if (a) {
          fit = {
            outside: a.outside, of: a.total, unprojectable: a.unprojectable,
            beyond: a.beyond, beyondUnit: a.beyondUnit, sample: a.sample,
            extent: a.extent, areaScale: a.areaScale, scale: a.scale,
          };
        }
        /* ⚠ (#R783) 「面の外へ出たか」の次の問いに、答えが無かった。 assess() says where the data is
           relative to the plane's stated area of use; it says NOTHING about how far off the numbers
           can be, and a column of Web-Mercator areas at 60°N is +324% with a perfectly healthy
           `outside: 0`. certify() is the measurement — the composed envelope, the independent
           reference it was checked against, and whether the check fell inside it — and it is carried
           here as the kernel produced it rather than restated. ⚠ IT IS A MEASUREMENT AND NOT A
           VERDICT: nothing is refused unless the caller stated a tolerance. */
        if (fit && typeof CK.certify === 'function') {
          const cert = CK.certify(P, fs);
          if (cert) { fit.bound = cert.bound; fit.checked = cert.checked; fit.within = cert.within; }
        }
      }
      return {
        ok: true, features: out,
        stats: {
          measured: measured, refused: refusedRows, total: fs.length,
          plane: spec || 'geodesic', unit: unit,
          /* which surface the numbers above were computed on — the same vocabulary ops() declares.
             (#R783) `onGround` is the ground's own name, taken from the module that owns it. */
          surface: onGround ? ground : (P ? 'stated-plane' : 'sphere'),
          fit: fit,
        },
      };
    }

    async function runRasterDiff(aDs, bDs, params, R, ctx) {
      const RK = rasterKernel();
      const b = bandIndexOf(aDs, params.band);
      if (!b.ok) return b.res;
      const unreadable = await prepareRaster(ctx, [aDs, [b.index]], [bDs, [b.index]]);
      if (unreadable) return unreadable;
      /* (#R759) 口を渡すのはここである。The kernel decides whether it can be used and says so in the
         result; this layer's whole part is to HAND IT OVER, which is the part that was missing. */
      const r = await RK.diff(aDs, bDs, b.index, { ctx: ctx, worker: workerKernel() });
      if (!r || !r.ok) return r || fail('diff-failed');
      /* ⚠ WHICH THREAD ANSWERED IS PART OF THE ANSWER, not a log line. `stats` is what js/gis-panel.js
         and js/gis-atlas.js print as the runner wrote it, so a run that fell back to the main thread
         says so to the reader who is wondering why the map stopped moving. */
      /* ⚠ THREE ANSWERS, NOT TWO. `used` is the other thread; a `reason` is the door that could not be
         used and why; and NO NOTE AT ALL is 「口そのものが無かった」 — a page where js/gis-worker.js is
         not mounted. Folding the third into either of the others would be this project's recorded
         「訊けなかった」 と 「無かった」 を同じ答えにする shape. */
      const stats = { count: r.count, nodata: r.nodataCount };
      if (r.worker) stats.worker = r.worker.used ? 'used' : ('not-used: ' + r.worker.reason);
      else stats.worker = 'not-used: worker-not-mounted';
      return { ok: true, raster: r.raster, stats: stats };
    }

    /* ── the time window (#R735) ────────────────────────────────────────────────────────────────
       Both ends are optional: 「1889 年以降」 is a window with no upper end, and refusing it would make
       the op answer a narrower question than the reader's. What is NOT optional is a declared axis. */
    async function runTimeWindow(ds, params, R, ctx) {
      if (!ds.time) return fail('time-not-declared', ds.timeRefused ? { refused: String(ds.timeRefused.why || '') } : undefined);
      const fromM = (params.from == null || String(params.from).trim() === '') ? null : R.momentOf(params.from);
      const toM = (params.to == null || String(params.to).trim() === '') ? null : R.momentOf(params.to);
      if (params.from != null && String(params.from).trim() !== '' && !fromM) return fail('bad-param', { param: 'from', value: String(params.from) });
      if (params.to != null && String(params.to).trim() !== '' && !toM) return fail('bad-param', { param: 'to', value: String(params.to) });
      if (!fromM && !toM) return fail('missing-param', { param: 'from' });
      const mode = (params.mode == null || String(params.mode) === '') ? 'overlaps' : String(params.mode);
      const allowed = DECL.timeWindow.params[2].values;
      if (allowed.indexOf(mode) < 0) return fail('bad-param', { param: 'mode', value: mode, values: allowed });
      /* ⚠ THE WINDOW IS THE WHOLE OF WHAT THE READER TYPED. 「1889」 is that year, start to end — the
         registry's momentOf says so — so a from of 1889 and a to of 1890 is two whole years. */
      const lo = fromM ? fromM.start : null;
      const hi = toM ? toM.end : null;
      if (lo != null && hi != null && hi < lo) return fail('bad-param', { param: 'to', value: String(params.to) });

      const inWindow = (s, e) => {
        /* An open end of a feature's own span means 「まだ続いている」/「始まりを誰も述べていない」,
           and it is treated as reaching the window rather than as failing it: the alternative silently
           drops every still-current row from every window. */
        const a = (s == null) ? -Infinity : s, b = (e == null) ? Infinity : e;
        if (mode === 'within') return (lo == null || a >= lo) && (hi == null || b <= hi);
        return (hi == null || a <= hi) && (lo == null || b >= lo);
      };

      const out = [];
      let dropped = 0, undated = 0, cut = 0;
      const track = (ds.time.kind === 'track') ? ds.time : null;
      /* (#R764) 軌跡を切る経路は 1 行あたり数千の位置を歩くので、行数は費用の下限でしかない。 */
      const rows = ds.features();
      for (let i = 0; i < rows.length; i++) {
        if (ctx && !(await ctx.tick(1, rows.length))) return fail('cancelled', { done: ctx.done(), total: rows.length });
        const f = rows[i];
        if (track) {
          const r = cutTrack(f, track, R, inWindow);
          if (r == null) { dropped++; continue; }
          if (r.cut) cut++;
          out.push(r.feature);
          continue;
        }
        const span = R.timeSpan(ds, f);
        /* ⚠ A ROW WHOSE OWN TIME CANNOT BE READ IS DROPPED AND COUNTED, not kept 「just in case」.
           Keeping it would make the answer to 「1889 年のもの」 include rows nobody has dated, and
           `_undated` on the record is how the reader learns how many there were. */
        if (!span) { undated++; continue; }
        if (!inWindow(span.start, span.end)) { dropped++; continue; }
        out.push(f);
      }
      return { ok: true, features: out, stats: { dropped: dropped, undated: undated, cut: cut } };
    }

    /* One trajectory, cut to the window. ⚠ THE PARALLEL ARRAYS ARE CUT WITH IT — a line whose
       positions were filtered while its `coordTimes` were not is a trace whose every timestamp is on
       the wrong fix, which is the exact failure js/gis-datasets.js measures for. Returns null when
       nothing of this feature is inside. */
    function cutTrack(f, track, R, inWindow) {
      const g = f && f.geometry;
      const coords = g && g.coordinates;
      const p = props(f);
      const times = p[track.timesField];
      if (!Array.isArray(coords) || !Array.isArray(times)) return null;
      /* A Point track is one fix: it is in or it is out. */
      if (g.type === 'Point') {
        if (!isPos(coords)) return null;
        const m = R.momentOf(times[0]);
        if (!m || !inWindow(m.start, m.end)) return null;
        return { feature: f, cut: false };
      }
      if (g.type !== 'LineString') return null;
      const eles = track.elevationField ? p[track.elevationField] : null;
      const keepC = [], keepT = [], keepE = [];
      for (let i = 0; i < coords.length; i++) {
        const m = R.momentOf(times[i]);
        if (!m || !inWindow(m.start, m.end)) continue;
        keepC.push(coords[i]); keepT.push(times[i]);
        if (Array.isArray(eles)) keepE.push(eles[i] == null ? null : eles[i]);
      }
      if (!keepC.length) return null;
      const extra = {};
      extra[track.timesField] = keepT;
      if (Array.isArray(eles)) extra[track.elevationField] = keepE;
      const geom = (keepC.length >= 2)
        ? { type: 'LineString', coordinates: keepC }
        /* One surviving fix is a POINT. A LineString of one position is not a line any renderer or
           kernel in this app accepts, and js/geodesy.js sanitizeFeatures would drop it entirely. */
        : { type: 'Point', coordinates: keepC[0] };
      return { feature: { type: 'Feature', properties: withProps(p, extra), geometry: geom }, cut: keepC.length !== coords.length };
    }

    /* Which time declaration an output inherits — see the note at the registration. */
    function outTime(inDs, decl) {
      const t = inDs && inDs.time;
      if (!t) return null;
      if (t.kind === 'track' && String(decl.output || '') !== 'same-as-input') return null;
      return t;
    }

    /* ══ ⚠⚠⚠ (time-spatial-base) 2 つの入力の「形」から出来た答えは、いつ有効か ══════════════════════
       Until now a vector output carried the FIRST input's declaration whatever the op had done with
       the second, so intersecting a layer valid 1914–1918 with one valid 1900–1910 was registered as
       1914–1918 — an overlay of two things that never coexisted, stated as if it held. The raster side
       fixed this in #R759 by letting each runner say which input it only borrowed a shape from. The
       vector ops that make a NEW shape out of two inputs say the same thing the same way: the runner's
       result carries `validTime`, and an op that says nothing is unchanged (first input's declaration).
         · 'intersection' — the output exists only where BOTH do, so it is valid only when both are:
                            the overlap of their periods. Periods that never overlap are not an empty
                            period but a refusal to state one (`disjoint`), and the record says so.
         · 'union'        — the output is the two together, so it is valid over the span that brackets
                            them; `contiguous:false` says the bracket spans a gap nobody stated.
       ⚠ VALID TIME ONLY. `time` is when the thing held IN THE WORLD. When this record was MADE is a
         different axis (`provenance.recordedAt`, transaction time) and is never written into `time`.
       ⚠ UNKNOWN STAYS UNKNOWN. A voter that never declared a period makes the result's period
         something nobody stated, so none is declared and each input's own is recorded in the recipe.
       ⚠ A ROW-WISE AXIS (instant / interval fields) CANNOT BE COMBINED BY ONE DECLARATION — each row
         has its own pair of ends. The first input's axis is kept, as before, and the record says the
         rule was NOT applied (`result:'row-wise'`) rather than looking as if it had been. */
    function vectorOutTime(ds, R, rule, decl, roles, rowAxis) {
      if (rule === 'none') return { time: null, stated: [], rule: null };   /* (gis-network) rows that are not the input's rows carry no row-wise axis */
      if (rule !== 'intersection' && rule !== 'union') return { time: outTime(ds[0], decl), stated: [], rule: null };
      const stated = ds.map((d) => ({ id: d && d.id, time: (d && d.time) || null }));
      const info = (result, extra) => Object.assign({ rule: rule, result: result }, extra || {});
      /* (spatiotemporal-join) THE RUNNER WROTE A PERIOD PER OUTPUT ROW (makeTimeKit): the output's
         axis is those two columns, derived from each pair, and nothing is combined here. */
      if (rowAxis) return { time: { kind: 'interval', startField: rowAxis.startField, endField: rowAxis.endField }, stated: stated, rule: info('row-derived', { fields: [rowAxis.startField, rowAxis.endField] }) };
      /* ⚠ WHAT AN INPUT IS TO THE OP IS THE RUNNER'S STATEMENT, not a table kept here. A 'shape' input
         that never declared a period leaves the output's existence unstated, so none is declared. An
         'attribute' input that never declared one supplies values and narrows nothing — it is NAMED
         (`unstatedAttributes`) so the silence is visible, and the shape's period survives. */
      const roleOf = (i) => (roles && roles[i]) || 'shape';
      const unstatedAttr = [];
      const voters = [];
      for (let i = 0; i < stated.length; i++) {
        if (stated[i].time) { voters.push(i); continue; }
        if (roleOf(i) === 'attribute') { unstatedAttr.push(stated[i].id); continue; }
        return { time: null, stated: stated, rule: info('unknown') };
      }
      if (!voters.length) return { time: null, stated: stated, rule: info('unknown') };
      const tag = (r) => { if (unstatedAttr.length) r.rule.unstatedAttributes = unstatedAttr; return r; };
      if (voters.some((i) => stated[i].time.kind !== 'constant')) return tag({ time: outTime(ds[0], decl), stated: stated, rule: info('row-wise') });
      const vs = voters.map((i) => stated[i]);
      const ms = (v, which) => {
        if (v == null) return which === 'start' ? -Infinity : Infinity;
        if (typeof v === 'number' && isFinite(v)) return v;
        const m = R.momentOf(v);
        return m ? (which === 'end' ? m.end : m.start) : NaN;
      };
      const iv = vs.map((x) => ({ s: ms(x.time.start, 'start'), e: ms(x.time.end, 'end') }));
      if (iv.some((x) => x.s !== x.s || x.e !== x.e)) return { time: null, stated: stated, rule: info('unknown') };
      const out = (s, e) => ({ kind: 'constant', start: isFinite(s) ? s : null, end: isFinite(e) ? e : null });
      if (rule === 'intersection') {
        const s = Math.max.apply(null, iv.map((x) => x.s)), e = Math.min.apply(null, iv.map((x) => x.e));
        if (s > e) return tag({ time: null, stated: stated, rule: info('disjoint') });
        return tag({ time: out(s, e), stated: stated, rule: info('span') });
      }
      const sorted = iv.slice().sort((a, b) => a.s - b.s);
      let reach = sorted[0].e, contiguous = true;
      for (let i = 1; i < sorted.length; i++) { if (sorted[i].s > reach) contiguous = false; if (sorted[i].e > reach) reach = sorted[i].e; }
      return tag({ time: out(Math.min.apply(null, iv.map((x) => x.s)), Math.max.apply(null, iv.map((x) => x.e))), stated: stated, rule: info('span', { contiguous: contiguous }) });
    }

    /* ══ ⚠⚠⚠ (#R759) 答えは、その答えを作った入力より完全にはなれない ════════════════════════════
       #R749 put `coverage` on an ACQUISITION — 「求めた窓のうち、どこまでが答えられたか」 — and #R756
       published it to the planner, and both stopped at the door. An op's output carried the recipe
       (`kind:'op'`, inputs, params) and NO coverage at all, so js/gis-atlas.js datasetRow, which reads
       `provenance.coverage` of the record IN FRONT OF IT, found nothing on every derived record.
       ⚠ THE LOSS IS NOT COSMETIC AND IT IS ONE STEP WIDE. 「一部の地域しか取れていない施設データ」 is
       visible while it is the acquisition; buffer it once and the same rows are a record about which
       nothing is said, and the count computed from it is stated to the reader with no caveat. The
       lineage was still there — a reader could walk `provenance.inputs` back to the acquisition — but
       nothing did, and 「たどれる」 is not 「述べている」 ([[intmap-records-with-no-reader]]).

       ⚠ THE RULE IS A FACT ABOUT DERIVATION, NOT A TABLE OF OPS. Every runner in RUN computes its
       answer OUT OF its inputs, so no output can describe more of the world than the least complete
       thing it was computed from. That is why this is one function applied to every registration
       rather than a per-op inheritance table: an op added to DECL tomorrow inherits by existing.

       ⚠ 'partial' AND 'sample' ARE NOT RANKED AS 「弱い/強い」 BY THIS FILE — js/gis-sources.js says
       in as many words that the third is not a weaker second. What IS ordered is which one must be
       said when both are present: rows that were left out (`partial`) cannot be made whole by asking
       the same question at a finer resolution, so it is the one that survives the join. Both are
       carried in `inputs` regardless, so nothing that was said is lost.

       ⚠ AND SILENCE IS NOT `all`. A dataset the reader imported from a file has no coverage statement
       — nobody measured what the file is a part of — and treating that as 「全部」 is exactly the
       shape this project keeps recording ([[intmap-one-store-was-asked]]). So when any input said
       nothing, no `completeness` is written: the record says which inputs spoke and which did not,
       and a planner reading it is told the question is open instead of being told an answer. */
    const COVERAGE_ORDER = { all: 0, sample: 1, partial: 2 };

    /* ══ ⚠⚠⚠ (#R763) 継承は入力についてしか語らず、演算自身の欠落を落としていた ═══════════════════
       #R759 made an output carry what its INPUTS said. What it still could not say is what THIS RUN
       lost. withGeoStats counts every attempt that failed (`geometryFailed`) and returns it in
       `stats`, and `stats` is read by js/gis-panel.js and js/gis-atlas.js FOR THAT TURN and written
       nowhere — so:
         入力は全部 all  →  buffer で 1,000 行のうち 120 行が計算できない  →  残りが登録される
                         →  その記録の coverage は `all` のまま
       and every count computed from it afterwards is stated to the reader with no caveat. The lineage
       does not help: the loss happened HERE, not upstream, so walking back finds nothing
       ([[intmap-records-with-no-reader]] — the number existed and had no reader).
       ⚠ IT IS A SEPARATE FACT FROM THE ACQUISITION, AND STAYS SEPARATE. 「求めた範囲のうちどこまで
       取れたか」 and 「取れたもののうちどこまで計算できたか」 are two different questions with two
       different fixes, so `computed` sits beside `inputs` rather than overwriting it. What they share
       is the summary word: an answer that lost rows is not complete, whatever its inputs were. */
    /* ══ ⚠⚠ (#gov) 出力は、入力の出典・条件・取得時刻・対象時点を引き継ぐ ═══════════════════════════
       inheritCoverage は「どこまで取れたか」だけを運び、**誰のデータか・どの条件で再配布できるか**は 1 つも
       運ばなかった。CC BY の入力から作った buffer を書き出すと、記録は何も主張せず、export は
       「ライセンスの記載が無い」と述べた——入力の義務が、演算を 1 回挟んだだけで黙って消えた。
       ⚠ ここは**導出**であって新しい主張ではない: 入力の provenance（取得レコードなら `rights`、演算出力なら
       その `upstreams`）に**書かれていたものだけ**を、入力ごとに 1 行として写す。書かれていない入力も
       `{ input }` だけの行として残す——その行が null の `creditRequired` を作り、js/data-governance.js
       read() の「最も厳しい義務が残り、沈黙は『不要』にならない」規則が束全体の答えを決める
       （ここで 1 つの値に畳まない: 束の条件は上流ごとに違う）。
       ⚠ 演算出力が入力のとき、その `upstreams` を平らにして引き継ぐ（演算を重ねても落ちない）。 */
    function inheritTerms(ds) {
      const out = [];
      const iso = (v) => { if (typeof v === 'number' && Number.isFinite(v)) { try { return new Date(v).toISOString(); } catch (_) { return null; } } return (typeof v === 'string' && v.trim()) ? v : null; };
      for (const d of ds) {
        if (!d) continue;
        const p = d.provenance || null;
        if (p && Array.isArray(p.upstreams) && p.upstreams.length) {
          for (const u of p.upstreams) { try { out.push(JSON.parse(JSON.stringify(u))); } catch (_) { out.push({ input: d.id }); } }
          continue;
        }
        const src = p && p.rights && typeof p.rights === 'object' && !Array.isArray(p.rights) ? p.rights : p;
        const t = read(src);
        const row = { input: d.id };
        if (t.publisher != null) row.publisher = t.publisher;
        if (t.url != null) row.url = t.url;
        if (t.licence != null) row.licence = t.licence;
        if (t.licenceUrl != null) row.licenceUrl = t.licenceUrl;
        if (t.creditRequired != null) row.attribution = t.creditRequired;
        /* ⚠ 表示の文は、booleanの attribution と同じ行に並ぶと read() の 1 欄に潰れる（先に当たった綴りが勝つ）。
           文のほうを自分で拾う: 表示する義務の中身を、真偽の陰に落とさない。 */
        const credit = t.credit != null ? t.credit : (src && typeof src.credit === 'string' && src.credit.trim() ? src.credit : null);
        if (credit != null) row.credit = credit;
        if (t.paidBy != null) row.paidBy = t.paidBy;
        const at = iso(p && (p.at != null ? p.at : (p.readAt != null ? p.readAt : p.retrievedAt)));
        if (at) row.retrievedAt = at;
        if (p && p.statedTime) row.asOf = String(p.statedTime);
        out.push(row);
      }
      return out;
    }

    function inheritCoverage(ds, stats, opId) {
      const lost = (stats && typeof stats.geometryFailed === 'number' && stats.geometryFailed > 0)
        ? { failed: stats.geometryFailed, why: stats.geometryWhy || null }
        : null;
      const stated = [], silent = [];
      for (const d of ds) {
        const c = d && d.provenance && d.provenance.coverage;
        if (c && c.completeness) stated.push({ id: d.id, coverage: c });
        else if (d) silent.push(d.id);
      }
      /* ⚠ A RUN THAT LOST ROWS HAS SOMETHING TO SAY EVEN WHEN EVERY INPUT WAS SILENT. Returning
         null here on that ground was the second half of the same defect: an imported file states no
         coverage, so a buffer over it that dropped 120 rows produced a record saying nothing at all. */
      if (!stated.length && !lost) return null;
      let worst = stated[0];
      for (const s of stated) {
        const a = COVERAGE_ORDER[String(s.coverage.completeness)];
        const b = COVERAGE_ORDER[String(worst.coverage.completeness)];
        /* ⚠ A WORD THIS FILE DOES NOT KNOW IS NOT SILENTLY RANKED LAST. js/gis-sources.js owns the
           vocabulary; a fourth value added there arrives here as `undefined` and must not be read as
           「一番良い」. It is carried as the one that survives, which is the conservative reading. */
        if (a === undefined || (b !== undefined && a > b)) worst = s;
      }
      const out = {
        /* 「これは導出された記録についての陳述であって、取得の観測ではない」 — the two are different
           claims and a reader that cannot tell them apart would re-ask an upstream that was never
           asked in the first place. */
        derived: true,
        inputs: stated.map((s) => ({ id: s.id, completeness: s.coverage.completeness, reason: s.coverage.reason || null })),
      };
      if (silent.length) out.undeclaredInputs = silent.slice();
      /* `all` only survives when every input spoke; see the header. */
      if (stated.length && (!silent.length || COVERAGE_ORDER[String(worst.coverage.completeness)] > 0)) {
        out.completeness = worst.coverage.completeness;
        out.reason = worst.coverage.reason || null;
        out.from = worst.id;
      }
      /* ⚠ THE RUN'S OWN LOSS IS THE LAST WORD, AND IT ONLY EVER MAKES THE ANSWER LESS COMPLETE.
         Written after the inputs' verdict because it cannot be outvoted by it: an answer computed
         out of complete inputs, which could not compute part of itself, is not complete. `from`
         names this op rather than an input id, so a reader is told WHERE the rows went. */
      if (lost) {
        out.computed = { failed: lost.failed, why: lost.why };
        out.completeness = 'partial';
        out.reason = 'op-rows-not-computed';
        out.from = opId || null;
      }
      return out;
    }

    /* ══ ⚠⚠ (#R759) 2 時点の差は、どちらか一方の時点ではない ══════════════════════════════════════
       A grid result was registered with `time: ds[0].time` — the FIRST input's epoch, whatever the op
       had done with the second. So 「2020 年と 2025 年の差分」 was registered as a dataset that says it
       is 2020, and every timeWindow, label and legend downstream said 2020 about a picture of change.
       ⚠ WHICH INPUTS VOTE IS A FACT, NOT A LIST: the ones whose SAMPLES entered the output. rasterMask
       is a grid masked by a polygon layer — the polygons choose pixels, they do not contribute values
       — so its second input does not move the epoch, and it does not have to be named here for that
       to hold, because it is not a grid.
       ⚠ THE ENDS ARE THE RECORDS' OWN VALUES, NOT A RE-READING OF THEM. js/gis-datasets.js declareTime
       has already turned whatever each upstream wrote into a pair of epoch milliseconds, and that pair
       is what is compared and what is carried; asking momentOf again is only for a value that is not
       one yet, which is what a caller declaring a fresh constant hands over.
       ⚠ AND AN UNKNOWN EPOCH IS NOT A SPAN. If either grid never said when it is, the range of the
       result is not something anybody stated, so no declaration is made and the inputs' own times are
       recorded in the recipe instead — 「述べられていない」 stays 「述べられていない」. */
    /* ══ ⚠⚠⚠ (#R763) 規則は正しく書かれていて、実装は代理を訊いていた ═══════════════════════════
       The comment above states the rule exactly: 「the ones whose SAMPLES entered the output」. The
       code below asked a DIFFERENT question — 「それは格子か」 — and the two agree for rasterMask
       (whose second input is a polygon, so it is not a grid) which is the case the comment reasons
       about. They do not agree for `resample`. runResample reads VALUES from a and takes nothing from
       b but its lattice (west/north/pixel/width/height); b contributes not one sample. Yet its DECL is
       `kinds:['raster','raster']`, so b was a grid, so b voted:
         · 2020 年の a を 2025 年の b の格子に合わせる  →  the record said 2020–2025
         · b が時点を述べていない                      →  a's own date was erased to null
       Both are the defect #R759 fixed for rasterDiff, reappearing one op over, under a comment that
       had already ruled it out ([[intmap-one-predicate-three-dimensions]]).
       ⇒ THE RUNNER SAYS WHICH INPUT IT ONLY BORROWED A SHAPE FROM. It is the only thing that knows —
       it is the code that chose to read `bDs.grid` and nothing else — and saying it is a statement
       about THIS RUN, not a table of ops maintained beside them. An op that says nothing is unchanged:
       every grid it was given contributed, which is true of every other runner in RUN. */
    function rasterOutTime(ds, R, shapeOnly) {
      const skip = Array.isArray(shapeOnly) ? shapeOnly : [];
      const grids = ds.filter((d, i) => d && String(d.kind || 'vector') === 'raster' && skip.indexOf(i) < 0);
      if (!grids.length) return { time: null, stated: [] };
      const stated = grids.map((d) => ({ id: d.id, time: d.time || null }));
      if (grids.length === 1) return { time: grids[0].time || null, stated: stated };
      const first = JSON.stringify(grids[0].time || null);
      if (grids.every((d) => JSON.stringify(d.time || null) === first)) return { time: grids[0].time || null, stated: stated };
      const ms = (v, which) => {
        if (typeof v === 'number' && isFinite(v)) return v;
        const m = R.momentOf(v);
        return m ? (which === 'end' ? m.end : m.start) : null;
      };
      const ends = [];
      for (const d of grids) {
        const t = d.time;
        if (!t || t.kind !== 'constant') return { time: null, stated: stated };
        const s = ms(t.start, 'start'), e = ms(t.end, 'end');
        if (s == null || e == null) return { time: null, stated: stated };
        ends.push({ start: s, end: e });
      }
      let lo = ends[0].start, hi = ends[0].end;
      for (const x of ends) { if (x.start < lo) lo = x.start; if (x.end > hi) hi = x.end; }
      return { time: { kind: 'constant', start: lo, end: hi }, stated: stated };
    }

    /* ══ ⚠⚠ (#R759) 列に付けられた陳述は、列の名前が残る限り残る ═══════════════════════════════════
       js/gis-datasets.js measures an output's columns from the VALUES (describeFields), which is
       right — a type nobody verified is a claim with no author. But a unit cannot be measured from
       values: 「12」 is twelve of something, and the something was stated once, by the reader
       (declareField) or by the grid its band came from. A filter that keeps 40 of 1,000 rows was
       therefore handing back a `population_density` column with no unit on it, and the reader who had
       typed 「人/km²」 five minutes earlier had to type it again — on a record that REFUSES to be
       declared on at all (openFor: `edit-would-contradict-recipe`), so they could not.
       ⚠ CARRIED WITH ITS AUTHOR, NEVER RE-AUTHORED. The output's statement says the unit came from
       the input and who said it there; it is not moved into the reader's declaration store, which
       holds what the READER said about THAT record (js/gis-datasets.js states that split).
       ⚠ ONLY THE UNIT, AND ONLY BY NAME. A column that kept its name kept its quantity — the mean and
       the sum of metres are metres — and a column an op INVENTED has a name nothing stated anything
       about, so it inherits nothing. The measured `type` is always the output's own. */
    function fieldStatements(ds, renamed, authored, by) {
      const out = {};
      /* ⚠ (#R774) A COLUMN THE RUN INVENTED CAN STILL HAVE A UNIT — but only the runner can say it,
         because it is the one that knows the arithmetic. `compute` derives one from the expression
         (js/gis-units.js unitOfExpr) and hands it over here. It is written FIRST so that an inherited
         statement about a column of the same name never silently overrides the run's own; the entries
         below skip a name that is already present. ⚠ The author recorded is the op, not the reader
         and not the input — js/gis-datasets.js applyInherited keeps it in `unitStatedAt`. */
      if (authored && typeof authored === 'object') {
        for (const n of Object.keys(authored)) {
          const u = authored[n];
          if (u == null || String(u) === '') continue;
          out[n] = { unit: String(u), unitStated: 'derived', unitFrom: by == null ? null : String(by) };
        }
      }
      for (const d of ds) {
        for (const f of (d && d.fields) || []) {
          if (!f || !f.name) continue;
          const q = (f.quantity && typeof f.quantity === 'object') ? f.quantity : null;
          if (f.unit == null && q == null) continue;
          if (Object.prototype.hasOwnProperty.call(out, f.name)) continue;
          const e = { unit: f.unit == null ? null : String(f.unit), unitStated: f.unitStated || null, unitFrom: d.id };
          /* ⚠ (#R819) 量も、名前が残る限り残る。Every word of the note above is true of the
             quantity: 「12」 is twelve of something, and 「それは総量か密度か」 can be measured even
             less than the something can. A filter that kept 40 of 1,000 rows was handing back a column
             whose quantity had to be retyped — on a record that REFUSES to be declared on at all
             (openFor: `edit-would-contradict-recipe`), so it could not be.
             ⚠ A COLUMN MAY HAVE ONE WITHOUT THE OTHER, so the guard asks for either: a land-cover
             class is a quantity with no unit at all (js/gis-units.js refuses a unit on `category`). */
          if (q != null) { e.quantity = q; e.quantityStated = f.quantityStated || null; e.quantityFrom = d.id; }
          out[f.name] = e;
        }
      }
      /* ⚠ (#R763) THE OUTPUT'S NAME FOR A COLUMN THE RUN RENAMED. `renamed` comes from the runner
         that did the renaming (js/gis-ops.js runJoin), because it is the only thing that knows which
         output column is which input column — the names alone cannot say, and a prefix parsed back
         off a string here would be this file guessing at another op's parameter.
         ⚠ THE OLD NAME IS NOT KEPT ALONGSIDE: the output has no such column, and a statement about a
         column that is not there is the 「列を発明する」 shape the test above this measures. */
      if (renamed && typeof renamed === 'object') {
        for (const to of Object.keys(renamed)) {
          const r = renamed[to];
          if (!r || !r.name) continue;
          const src = out[r.name];
          if (!src) continue;
          /* ⚠ THE OLD NAME IS NOT REMOVED. A join whose LEFT input also has a column called `mass`
             keeps that column, under that name, with its own unit — the collision check only refuses
             a clash on the PREFIXED name. Dropping the entry here would strip the unit off a column
             that is still in the answer. js/gis-datasets.js applies statements by looking up the
             output's own column names, so an entry for a column the output does not have is never
             read, and inventing one is what #R759 ⑥ in tests/atlas-gis-checks.test.mjs measures. */
          if (!Object.prototype.hasOwnProperty.call(out, to)) {
            const e = { unit: src.unit, unitStated: src.unitStated, unitFrom: src.unitFrom, unitRenamedFrom: r.name };
            /* (#R819) 接頭辞は改名であり、改名された列は同じ量である——単位について上の註が述べて
               いるのと同じ理由で、結合が運ぶのは両方でなければならない。 */
            if (src.quantity != null) { e.quantity = src.quantity; e.quantityStated = src.quantityStated || null; e.quantityFrom = src.quantityFrom || null; }
            out[to] = e;
          }
        }
      }
      return Object.keys(out).length ? out : null;
    }

    /* ── run ──────────────────────────────────────────────────────────────────────────────────── */

    /* async, and now for a reason rather than in anticipation of one: every op but filter needs
       js/gis-geometry.js, which loads its sweep-line on demand. The await happens ONCE per process —
       ready() memoises — and a reader who only ever filters never waits for it at all. */
    /* ══ (gis-worker-columnar) WHERE AN OP RUNS: THIS GIS, OR AN ENGINE BUILT FOR A SIZE THIS ONE IS NOT ═══════
       MEASURED (node 24, 2026-11-20, same 1,000,000 points × 400 zones, within): this GIS's join 17–22 s; DuckDB-Wasm + Spatial
       6.9 s (plus an 11 s one-time load of the extension); DuckDB native 1.1 s (docs/GIS-CORE.md §6 has the table). An engine
       like that is a DIFFERENT IMPLEMENTATION of the same question — on a boundary, at the seam, at a pole it may answer differently
       (this GIS's predicates are DE-9IM on closed sets with the seam and pole rules above) — so it is never the default and never
       silent. The seam is this door:
         registerEngine({ name, ops: [op ids], accepts({op, rows, positions, inputs}) → {ok, why?}, run({op, inputs, params, signal, onProgress}) → the result a runner returns })
       and a caller chooses with `opts.engine`: 'local' (the default — this GIS, on this thread or carried to workers), a registered name, or 'auto'
       (the first registered engine whose `accepts` says yes for this input's size). The choice is RECORDED, never inferred later: the result's
       `stats.engine` names the engine, the record's provenance carries `computedBy`, and an engine that declines or fails hands the SAME
       step back to this GIS with `stats.engineDeclined` saying why — a refusal is never turned into an empty answer.
       The assembled product registers its actual spatial worker. Its predicate is the same GIS kernel, so the seam,
       pole and spherical distance rules carry over. Independently installed engines still need an equivalence domain. */
    const ENGINES = new Map();
    function registerEngine(e) {
      if (!e || typeof e !== 'object' || typeof e.name !== 'string' || !e.name || e.name === 'local' || e.name === 'auto') return { ok: false, why: 'engine-invalid', detail: { need: 'name (not local/auto)' } };
      if (!Array.isArray(e.ops) || !e.ops.length || typeof e.run !== 'function' || typeof e.accepts !== 'function') return { ok: false, why: 'engine-invalid', detail: { need: 'ops[], accepts(), run()' } };
      for (const id of e.ops) if (!DECL[id]) return { ok: false, why: 'engine-op-unknown', detail: { op: String(id) } };
      ENGINES.set(e.name, e);
      return { ok: true, name: e.name };
    }
    function unregisterEngine(name) { return ENGINES.delete(name); }
    function engineList() { return Array.from(ENGINES.values()).map((e) => ({ name: e.name, ops: e.ops.slice() })); }
    function registerSpatialWorkerEngine() {
      const available = () => workerKernel()?.available?.();
      return registerEngine({
        name: 'spatial-worker', ops: ['spatialJoin'],
        accepts: ({ rows }) => ({ ok: !!available() && rows > JOIN_PROBE_ROWS }),
        async run({ inputs, params, signal, onProgress }) {
          if (!available()) return fail('worker-not-available');
          await loadPacked();
          if (usesPartitionedJoin('spatialJoin', inputs[1])) return fail('worker-needs-materialized-right-input');
          const R = registry(), ctx = Object.assign(makeCtx({ signal, onProgress }), { forceSpatialWorker: true });
          const result = typeof inputs[0].chunks === 'function' && await loadPacked()
            ? await runMapped('spatialJoin', inputs, params, R, ctx)
            : await runSpatialJoin(inputs[0], inputs[1], params, R, ctx);
          return !result.ok ? { ...result, final: true } : { ...result, engineUsed: !!result.stats?.workerBlocks };
        },
      });
    }
    /* → null (this GIS) | { fail } | { engine } */
    function engineFor(opId, ds, opts) {
      const want = opts && opts.engine != null ? String(opts.engine) : 'local';
      if (want === 'local') return null;
      const info = { op: opId, inputs: ds.map((d) => ({ id: d.id, rows: d.count, positions: d.positions || null, kind: d.kind })), rows: ds[0] ? ds[0].count : 0, positions: ds[0] ? (ds[0].positions || null) : null };
      if (want === 'auto') {
        for (const e of ENGINES.values()) {
          if (e.ops.indexOf(opId) < 0) continue;
          let a = null; try { a = e.accepts(info); } catch (_) { a = null; }
          if (a && a.ok) return { engine: e };
        }
        return null;
      }
      const e = ENGINES.get(want);
      if (!e) return { fail: fail('engine-unknown', { engine: want, registered: Array.from(ENGINES.keys()) }) };
      if (e.ops.indexOf(opId) < 0) return { fail: fail('engine-op-unsupported', { engine: want, op: opId, ops: e.ops.slice() }) };
      return { engine: e };
    }

    /* ══ (atlas-completion-verdict) WHAT THIS RUN READ, STATED BY THE RUN ════════════════════════════
       Every op reaches its inputs here and nowhere else, so this is where 「この操作はどのデータセットを
       入力として読んだか、そして成功したか」 is a fact rather than a guess about the result's text: each
       input id, the version the registry holds of it, the op, and whether the run that took it as an
       input completed. A run refused before or after its inputs were opened (unknown op, a stale input,
       a cancelled loop) is `ok:false` with the refusal's own code — 「読もうとして失敗した」, never 「読んだ」.
       The record's shape is the registry's (js/gis-datasets.js readRecord); js/atlas-held-data.js reads it. */
    async function run(step, opts) {
      const res = await runStep(step, opts);
      const R = registry();
      if (res && typeof res === 'object' && R && typeof R.readRecord === 'function') {
        const ids = (step && Array.isArray(step.inputs)) ? step.inputs : [];
        const used = res.ok && res.dataset?.provenance?.inputVersions;
        res.datasetsRead = ids.map((id, i) => {
          const read = R.readRecord(id, step && step.op, !!res.ok, res.ok ? null : res.why);
          return used?.[i] ? { ...read, version: used[i].version } : read;
        });
      }
      return res;
    }

    async function runStep(step, opts) {
      const R = registry();
      if (!R) return fail('registry-missing');
      const decl = DECL[step && step.op];
      if (!decl) return fail('op-unknown', { op: (step && step.op) == null ? null : String(step.op) });
      if (decl.needsGeodesy && (!geodesy() || earthKm() == null)) return fail('geodesy-missing');
      /* (#R735) The grid arithmetic is a module like the others, and 「読み込まれていない」 is its own
         answer rather than an empty result. */
      if (decl.needsRaster && !rasterKernel()) return fail('raster-unavailable');
      /* (#R738) Same shape as the line above: 「式を読む機械が来ていない」 is its own answer, not an
         expression that silently evaluates to nothing. */
      if (decl.needsExpr && !exprKernel()) return fail('expr-unavailable');
      /* (#R752) Same shape again — the warp is a module, and 「載っていない」 is an answer. */
      if (decl.needsWarp && !warpKernel()) return fail('warp-unavailable');
      /* (#R783) And again for the units. ⚠ `convert` MAY NOT FALL BACK TO ARITHMETIC OF ITS OWN
         when js/gis-units.js is not mounted: a conversion this file performed with a factor it
         invented would be the one thing the op exists to stop. */
      if (decl.needsUnits && !unitKernel()) return fail('units-unavailable');
      /* (voronoi) A shape engine that did not arrive is the existing 「この処理は実行されていません」,
         not an empty diagram. */
      if (decl.needsVoronoi && !voronoiKernel()) return fail('geometry-unavailable', { kernel: 'voronoi' });
      /* (gis-network) Same shape: a graph engine that did not arrive is a named refusal, not an empty network. */
      if (decl.needsNetwork && !networkKernel()) return fail('geometry-unavailable', { kernel: 'network' });
      if (decl.needsGeometry) {
        const GG = geometry();
        if (!GG) return fail('geometry-missing');
        /* ⚠ THE MODULE BEING PRESENT IS NOT THE CLIPPER BEING LOADED. available() is what the ops
           actually depend on, and answering 「0 件でした」 because a dynamic import had not landed
           is the shape this project has recorded more than once: 「見つからなかった」 and
           「訊けなかった」 must not be the same answer. */
        let ok = false;
        try { ok = await GG.ready(); } catch (_) { ok = false; }
        if (!ok || !GG.available()) return fail('geometry-unavailable');
      }

      const inputs = Array.isArray(step.inputs) ? step.inputs.slice() : [];
      if (inputs.length !== decl.inputs) return fail('input-count', { expected: decl.inputs, got: inputs.length });
      const ds = [];
      for (const id of inputs) { const rec = R.get(id); if (!rec) return fail('input-missing', { id: id == null ? null : String(id) }); ds.push(rec); }

      const originals = ds.slice();
      const inputVersions = inputs.map(id => ({ id, version: R.versionOf?.(id) ?? null }));

      /* ⚠ THE PAYLOAD IS CHECKED BEFORE THE GEOMETRY, AND ITS DEFAULT IS 'vector' (#R735). Every op
         written before rasters existed assumes features(), which a grid does not have; declaring the
         kind each slot needs — and defaulting the undeclared ones — is what makes those nine refuse a
         grid by name instead of walking a function that is not there. */
      for (let i = 0; i < ds.length; i++) {
        const kinds = Array.isArray(decl.kinds) ? decl.kinds : null;
        const want = kinds ? String(kinds.length === 1 ? kinds[0] : (kinds[i] == null ? 'vector' : kinds[i])) : 'vector';
        const got = String(ds[i].kind || 'vector');
        /* ⚠ (#R819) 'any' は「この枠は payload の種別を問わない」であって、宣言の抜けではない。
           `profile` / `reach` が出す問い——「この区域について、その量はいくらか」——は格子にも
           地物にも同じだけ意味があり、どちらで答えたかは行と記録に載る。枠ごとに種別を 1 つしか
           述べられなかった間、同じ問いを 2 つの op に割るしか道が無かった（＝同じ判断を 2 か所に
           持つこと）。⚠ 述べていない枠の既定は 'vector' のままで、既存の op は 1 つも変わらない。 */
        if (want !== 'any' && got !== want) return fail('input-kind', { input: i, expected: want, kind: got });
      }

      /* ⚠ A STALE INPUT IS REFUSED BY NAME (#R732). js/gis-datasets.js marks a dataset stale when a
         recomputation above it failed: the features are still there, but they are the answer to
         parameters the reader has already changed. Consuming them would put that staleness into a
         NEW record whose own provenance says it is current — the one place it stops being visible.
         This is what makes `stale` a state and not a decoration. */
      for (let i = 0; i < ds.length; i++) {
        if (ds[i].stale) return fail('input-stale', { input: i, id: ds[i].id, why: String(ds[i].stale.why || '') });
      }

      /* The geometry contract is checked against the dataset's MEASURED geometryType (Multi* already
         folded into its singular, 'Mixed' when the features disagree). An op that needs one kind
         refuses a mixed dataset by name instead of quietly working on the part it recognises. */
      for (let i = 0; i < ds.length; i++) {
        const acc = decl.accepts[i];
        if (acc === 'any') continue;
        /* A grid has no geometry type to agree with, and the slot that takes one already said so
           through `kinds`; asking `accepts` about it would refuse every raster as 'Mixed'. */
        if (String(ds[i].kind || 'vector') === 'raster') continue;
        if (ds[i].geometryType !== acc) {
          return fail(decl.mismatchWhy || 'geometry-type', { input: i, expected: acc, geometryType: ds[i].geometryType });
        }
      }

      /* ⚠ 'any' MEANS ANY SHAPE, NOT 「形が無くてもよい」 (#R738). A statistics table imports as
         features with `geometry:null` now, and `geometryType` is null for that, for an empty dataset
         AND for a grid — three different things one field cannot separate, which is why
         js/gis-datasets.js MEASURES `withGeometry`. Without this, a table handed to buffer or clip
         would walk every row, find no coordinates and register an empty polygon layer: a run that
         succeeded, an answer of zero, and nothing anywhere saying the input had no places in it.
         ⚠ The test is the op's own declaration, not a list of op names: an op that needs the geometry
         kernel is an op that is going to ask these rows where they are. filter, timeWindow, join and
         compute declare neither, and go on working on a table — which is the entire point of being
         able to import one. */
      if (decl.needsGeometry || decl.needsGeodesy) {
        for (let i = 0; i < ds.length; i++) {
          if (decl.accepts[i] !== 'any') continue;
          if (String(ds[i].kind || 'vector') !== 'vector') continue;
          if (ds[i].count > 0 && ds[i].withGeometry === 0) {
            return fail('input-has-no-geometry', { input: i, id: ds[i].id, rows: ds[i].count });
          }
        }
      }

      const params = (step.params && typeof step.params === 'object') ? step.params : {};
      /* ⚠ A TABLE, NOT AN if-CHAIN ENDING IN else. The chain's last arm was unconditional, so an op
         declared in DECL and not wired here would have run AGGREGATE and registered its output
         under the new op's name. Keyed by the same ids DECL is keyed by, the wiring is checkable —
         and tests/r731-gis-geometry-crs-checks ① measures that every declared op has a runner. */
      /* ⚠⚠⚠ (#R764) THIS COMMENT USED TO SAY THE OPPOSITE OF WHAT THE TABLE BELOW DID. It read:
         「The others finish in one turn and are handed it anyway, so a runner that grows tomorrow has
         it already.」 MEASURED: six of the twenty-four were handed nothing — `filter`, `buffer`,
         `dissolve`, `timeWindow`, `join`, `compute` — and `buffer` unions a geodesic disk per vertex,
         which is about as far from 「one turn」 as anything in this file gets. A reader buffering a
         few thousand features had the stop button they could not use, under a note explaining that
         they could ([[intmap-sync-loop-cannot-be-cancelled]] is the same shape one level down).
         ⚠ THE NOTE IS NOW TRUE OF EVERY ROW, and it is cheap to keep true: a runner that takes `ctx`
         and yields by ELAPSED TIME costs a caller with no cancel path nothing, because `makeCtx`'s
         tick is only awaited when a frame has passed. ⚠ AND THERE ARE NOT TWO IMPLEMENTATIONS — the
         same loop runs either way; `ctx` decides only whether it ever hands the thread back. */
      const ctx = makeCtx(opts);
      const RUN = {
        filter: () => runFilter(ds[0], params, R, ctx),
        buffer: () => runBuffer(ds[0], params, R, ctx),
        clip: () => runClip(ds[0], ds[1], ctx),
        intersect: () => runOverlay('intersect', ds[0], ds[1], R, ctx),
        difference: () => runOverlay('difference', ds[0], ds[1], R, ctx),
        union: () => runUnion(ds[0], ds[1], ctx),
        dissolve: () => runDissolve(ds[0], params, R, ctx),
        centroid: () => runPointOf('centroid', ds[0], ctx),
        pointOnSurface: () => runPointOf('pointOnSurface', ds[0], ctx),
        convexHull: () => runConvexHull(ds[0], params, R, ctx),
        simplify: () => runSimplify(ds[0], params, R, ctx),
        relate: () => runRelate(ds[0], ds[1], params, R, ctx),
        aggregate: () => runAggregate(ds[0], ds[1], params, R, ctx),
        sample: () => runSample(ds[0], ds[1], params, R, ctx),
        zonal: () => runZonal(ds[0], ds[1], params, R, ctx),
        rasterMask: () => runRasterMask(ds[0], params, R, ctx),
        rasterDiff: () => runRasterDiff(ds[0], ds[1], params, R, ctx),
        /* (#R752) the grid family the review of #R749 named as missing, and the two geometry-quality
           ops. Each is one line here for the reason the table exists at all: DECL and RUN are keyed
           by the same ids, so tests/geo-gis-geometry-checks.test.mjs #R732 ① catches a declared op with no runner. */
        /* (#R819) `step` も渡る。窓ごとの結果を結果キャッシュの鍵で置くには、その段が何であるか
           ——op・入力・parameter——が要る（js/gis-project.js cache.keyFor の 5 軸）。 */
        resample: () => runResample(ds[0], ds[1], params, ctx, step),
        rasterCalc: () => runRasterCalc(ds[0], ds[1], params, R, ctx),
        mosaic: () => runMosaic(ds[0], ds[1], params, ctx),
        rasterize: () => runRasterize(ds[0], params, R, ctx),
        polygonize: () => runPolygonize(ds[0], params, ctx),
        measure: () => runMeasure(ds[0], params, R, ctx),
        validate: () => runValidate(ds[0], params, ctx),
        repair: () => runRepair(ds[0], params, ctx),
        timeWindow: () => runTimeWindow(ds[0], params, R, ctx),
        join: () => runJoin(ds[0], ds[1], params, R, ctx),
        /* (#R783) the three joins the outside review's §9 named, in the order it put them: where a
           row is, what is nearest to it, when it holds. */
        spatialJoin: () => runSpatialJoin(ds[0], ds[1], params, R, ctx),
        nearestJoin: () => runNearestJoin(ds[0], ds[1], params, R, ctx),
        voronoi: () => runVoronoi(ds[0], ds[1], ctx),
        /* (gis-network) the graph ops; the arithmetic and the row assembly are js/gis-network.js's */
        network: () => runNetwork('network', ds, params, R, ctx, null),
        networkDisrupt: () => runNetworkDisrupt(ds, params, R, ctx),
        grid: () => runGrid(ds[0], params, R, ctx),
        timeJoin: () => runTimeJoin(ds[0], ds[1], params, R, ctx),
        compute: () => runCompute(ds[0], params, R, ctx),
        /* (#R783) 単位換算——同じ §9 の「手作業の倍率計算ではなく」。 */
        convert: () => runConvert(ds[0], params, R, ctx),
        /* (#R819) 集合についての問いと、その上に組んだ 3 つの用途。どれも既存の runner の合成で、
           新しい幾何も新しい算術も持たない。 */
        coverage: () => runCoverage(ds[0], params, ctx),
        profile: () => runProfile(ds[0], ds[1], params, R, ctx),
        compareZones: () => runCompareZones(ds[0], ds[1], params, R, ctx),
        reach: () => runReach(ds[0], ds[1], params, R, ctx),
      };
      const runner = RUN[decl.id];
      if (!runner) return fail('op-not-wired', { op: decl.id });
      /* ⚠ AWAITED. (#R764) EVERY runner in the table is async now — the count that used to stand here
         was 「four」, and this round made it all of them, which is the same drift the note above the
         table was caught in. A number in prose about a table two lines away is a number nobody
         checks, so it is stated as 「every」: that stays true when the next op is added.
         `res.ok` on an unawaited Promise is
         `undefined` — which this function would have reported as a refusal with no reason. */
      /* (gis-scale) an input held as chunks: mapped group by group where the op is per-left-row, else materialised only while it fits */
      let res = null, usedEngine = null, declined = null;
      const ext = engineFor(decl.id, ds, opts);
      if (ext && ext.fail) return ext.fail;
      if (ext) {
        let out = null;
        try { out = await ext.engine.run({ op: decl.id, inputs: ds, params: params, signal: ctx.signal, onProgress: ctx.onProgress }); }
        catch (e) { out = { ok: false, reason: 'engine-threw' }; }
        if (out?.final || ctx.signal?.aborted) return ctx.signal?.aborted ? fail('cancelled') : out;
        if (out && out.ok) {
          res = out;
          if (out.engineUsed !== false) usedEngine = ext.engine.name;
          else declined = { engine: ext.engine.name, why: 'worker-not-used' };
        }
        else declined = { engine: ext.engine.name, why: (out && (out.why || out.reason)) || 'engine-answered-nothing' };
      }
      if (!res && (decl.id === 'spatialJoin' || decl.id === 'nearestJoin')) await loadPacked();
      const partitioned = !res && usesPartitionedJoin(decl.id, ds[1]);
      const bigAt = res ? -1 : ds.findIndex((d) => d && typeof d.chunks === 'function');
      if (res) { /* an engine answered */ }
      else if ((bigAt < 0 && !partitioned) || decl.id === 'dissolve') res = await runner();
      else if (!(await loadPacked())) return fail('input-too-large-for-op', { op: decl.id, input: bigAt, rows: ds[bigAt].count, positions: ds[bigAt].positions, max: null });
      else {
        const mapped = (bigAt === 0 || partitioned) && MAPPED[decl.id];
        const max = PACKED.limits().materializeMaxPositions;
        const over = partitioned ? -1 : ds.findIndex((d, i) => (!mapped || i > 0) && typeof d.chunks === 'function' && d.positions > max);
        if (over >= 0) return fail('input-too-large-for-op', { op: decl.id, input: over, rows: ds[over].count, positions: ds[over].positions, max: max });
        try {
          for (let i = mapped ? 1 : 0; i < ds.length; i++) {
            if (!ds[i].featuresAsync || (partitioned && i === 1)) continue;
            const features = await ds[i].featuresAsync(ctx.signal);
            ds[i] = Object.assign({}, ds[i], { features: () => features });
          }
          res = mapped ? await runMapped(decl.id, ds, params, R, ctx) : await runner();
        } catch (error) {
          if (ctx.signal?.aborted) return fail('cancelled');
          if (error.why) return fail(error.why, error.detail);
          throw error;
        }
      }
      if (!res || !res.ok) return res || fail('op-unknown', { op: decl.id });
      if (ctx.signal?.aborted) {
        if (res.chunked) await res.chunked.dispose();
        return fail('cancelled');
      }
      const changed = inputVersions.find(({ id, version }, i) => version != null &&
        (R.versionOf(id) !== version || originals[i].stale || R.get(id) !== originals[i]));
      if (changed) {
        if (res.chunked) await res.chunked.dispose();
        return fail('input-stale', { id: changed.id, why: 'input-version-changed', expected: changed.version, actual: R.versionOf(changed.id) });
      }
      if (usedEngine) res.stats = Object.assign({}, res.stats || {}, { engine: usedEngine });
      else if (declined) res.stats = Object.assign({}, res.stats || {}, { engineDeclined: declined.engine + ': ' + declined.why });

      /* The title is an identifier, not a sentence: op(input, input). Nothing here composes prose,
         because prose here would be prose in one language. */
      const title = (step.title != null && String(step.title).trim() !== '')
        ? String(step.title)
        : decl.id + '(' + ds.map((d) => d.title).join(', ') + ')';
      const recorded = clone(params);
      if (recorded == null) return fail('bad-param', { param: 'params' });

      /* THE RECIPE. js/gis-project.js replays exactly this, which is why the params written here are
         the params that ran, cloned — a caller mutating its own object afterwards must not be able to
         rewrite history. */
      const prov = { kind: 'op', op: decl.id, inputs, inputVersions, params: recorded };
      /* ══ ⚠⚠⚠ (#R765) 「どのエンジンが計算したか」は、計算した瞬間にしか分からない ═════════════
         #R749 established that the same recipe is not the same answer across implementations, and
         wrote the engine's versions into every step js/gis-project.js SAVES. That covers a reopened
         project and nothing else: a record sitting in the registry right now — the one a reader is
         looking at, the one they are about to export — carried no statement about what computed it.
         Asking the kernels later answers a different question («what is loaded now»), and the two
         differ in exactly the case the version exists for.
         ⚠ ASKED, NOT COPIED. js/gis-project.js discovers the kernels (any window.IntMapGis* that
         publishes version()) and that discovery is its rule; a second walk here would be the second
         list this layer keeps refusing to grow. ⚠ AND ITS ABSENCE IS RECORDED AS ABSENCE — a record
         made while that module was not mounted says nothing rather than guessing, and manifest()
         reports the gap instead of printing today's versions as though they were then's. */
      const eng = (() => {
        try {
          const P = (typeof window !== 'undefined') ? window.IntMapGisProject : null;
          if (!P || typeof P.engine !== 'function') return null;
          const e = P.engine();
          return (e && typeof e === 'object' && Object.keys(e).length) ? e : null;
        } catch (_) { return null; }
      })();
      if (eng) prov.engine = eng;
      /* which engine computed THIS record, stated at the moment it was computed (see ENGINES above) */
      if (usedEngine) prov.computedBy = usedEngine;
      if (res.integrity) prov.integrity = res.integrity;
      /* ══ ⚠⚠⚠ (#R783) レシピは、呼び手が打ったものだけでなく、実行が解決したものも持つ ═════════
         `convert` forced this. A reader converting 人口密度 to /km² states only the TARGET, because
         the source unit is already on the column with its own author — so `params` alone says
         「something を /km² に直した」, and the one fact a manifest exists for (換算前後の単位と、
         使った変換) lived in `stats`, which js/gis-panel.js prints for that turn and nobody writes
         down. That is the loss #R763 recorded for the geometry a run could not compute, one op over.
         ⚠ IT IS SEPARATE FROM `params`, AND IT HAS TO BE. `params` is what js/gis-project.js
         REPLAYS: a resolved value merged into it would become a caller's statement on reload, and
         the next replay would stop asking the column — so a column whose unit was corrected in the
         meantime would be recomputed against the old one. `resolved` sits beside `engine` and
         `coverage` — a statement about THAT run, for a reader, never an input to the replay. */
      if (res.resolved && typeof res.resolved === 'object') {
        const rv = clone(res.resolved);
        if (rv) prov.resolved = rv;
      }
      /* (#R759) 取得の陳述は、演算をまたいでも落ちない。See inheritCoverage — null when no input ever
         said anything, which is the state every record made from an imported file is in. */
      const cov = inheritCoverage(ds, res.stats, decl.id);
      if (cov) prov.coverage = cov;
      /* (#gov) 出典・条件・取得時刻・対象時点。See inheritTerms. */
      const terms = inheritTerms(ds);
      if (terms.length) prov.upstreams = terms;
      /* (data-facts) 入力の対象時点が重ならないなら、それは「別の時点の世界の結合」である。比較して述べるだけで、
         拒否も補正もしない（差が問題かどうかは問いによる）。述べていない入力は 'unstated' として残し、合っているとは
         言わない。See js/data-governance.js temporalMismatch. */
      if (ds.length > 1) {
        const tm = temporalMismatch(terms.map((x, n) => ({ id: x.input || x.publisher || ('input-' + n), asOf: x.asOf })));
        if (tm.pairs.length || tm.unstated.length) prov.timeMismatch = tm;
      }
      const grid = rasterOutTime(ds, R, res.shapeOnly);
      /* (time-spatial-base) VALID time of a vector output, and — separately — when it was recorded. */
      const vt = res.raster ? null : vectorOutTime(ds, R, res.validTime, decl, res.timeRoles, res.timeRows);
      if (vt && vt.rule) { prov.inputTimes = vt.stated; prov.timeRule = vt.rule; }
      /* (spatiotemporal-join) 警告は来歴に残る——結合を黙って許さず、許したなら許したと言う。Two
         kinds: what the pairs showed (makeTimeKit: a series on one geography joined to rows on
         another, pairs that never coexisted) and what the inputs' own periods showed. */
      const warns = Array.isArray(res.timeWarnings) ? res.timeWarnings.slice() : [];
      if (vt && vt.rule && vt.rule.result === 'disjoint') warns.push({ code: 'inputs-never-coexisted', inputs: vt.stated.map((x) => x.id) });
      if (warns.length) prov.warnings = warns;
      /* How the output's units were drawn: kept when every input that said agrees, and 'mixed' when
         they do not — a later join then asks 'unverified' rather than inheriting a claim nobody made. */
      if (!res.raster && ds.length > 1) {
        const bs = ds.map(geoBasisOf).filter(Boolean);
        if (bs.length) prov.geoBasis = bs.every((b) => basisEquals(b, bs[0])) ? bs[0] : { borders: 'mixed', of: bs };
      }
      prov.recordedAt = new Date().toISOString();
      /* The inputs' own epochs, recorded whenever more than one grid contributed samples — including
         (especially) when they could not be combined into a span. */
      if (grid.stated.length > 1) prov.inputTimes = grid.stated;
      const statements = fieldStatements(ds, res.renamed, res.units, decl.id);
      let rec;
      try {
        if (res.raster) {
          /* ⚠ A GRID RESULT IS REGISTERED AS A GRID, AND ITS RECIPE IS THE SAME SHAPE (#R735). That is
             the whole reason the raster kind went into the registry rather than into a side table: the
             output of rasterMask is the input of zonal, and a changed threshold is one setParams. The
             record's own time is the input's — masking a grid does not move it in time. */
          rec = R.add({
            kind: 'raster', id: step.id, title: title,
            width: res.raster.width, height: res.raster.height, grid: res.raster.grid,
            bands: res.raster.bands, read: res.raster.read,
            /* (#R759) 全部の格子の時点。See rasterOutTime: one grid keeps its own, two that agree keep
               it, two that differ become the span they bracket, and one that never said becomes null
               rather than the other one's date. */
            time: grid.time,
            sourceCrs: ds[0].sourceCrs || null,
            provenance: prov,
          });
        } else {
          rec = R.add({
            id: step.id, title: title, features: res.features, chunked: res.chunked || null,
            /* An op's output carries the time axis of its input: 「1889 年の行」 is still stamped 1889
               after a clip, and dropping the declaration would make the next timeWindow in the chain
               refuse a dataset that plainly has times in it.
               ⚠ EXCEPT A PER-POSITION AXIS ACROSS AN OP THAT REMAKES THE GEOMETRY. A buffer of a trace
               is a polygon; its 4,000 timestamps describe fixes that polygon no longer has, so the
               declaration is not carried — it would be a claim about positions that do not exist. The
               attribute-based shapes (instant, interval, constant) survive, because the properties do.
               ⚠ AND IT IS RE-VERIFIED ON THE WAY IN (js/gis-datasets.js declareTime): an op that
               dropped the parallel array is told rather than believed. */
            time: vt.time,
            /* (#R759) 単位は測れないので、名前が残った列については入力の陳述が著者ごと運ばれる。
               See fieldStatements. */
            fieldStatements: statements,
            provenance: prov,
          });
        }
      } catch (e) {
        if (res.chunked) await res.chunked.dispose();
        return fail('id-in-use', { id: step.id == null ? null : String(step.id) });
      }
      return res.stats ? { ok: true, dataset: rec, stats: res.stats } : { ok: true, dataset: rec };
    }

    /* ══ WHICH IMPLEMENTATION COMPUTED THIS (#R749) ═══════════════════════════════════════════════
       js/gis-project.js saves a derived dataset as its RECIPE — op, inputs, params — and recomputes
       it on load, because a recipe replays and a stored answer goes stale the moment its input
       changes (docs/GIS-CORE.md §4). That is right, and it has a consequence nobody was stating:
       ⚠ THE SAME RECIPE IS NOT THE SAME ANSWER ACROSS IMPLEMENTATIONS. #R743 changed what `union`
       and the distance prefilter RETURN — disjoint parts had been dropped, and true pairs off the
       equator had been discarded before the distance was measured. A project saved the week before
       reopens today with different numbers in it, and nothing in the record said so.
       So a record made here carries the version of the thing that made it, and js/gis-project.js
       reports 「同じ」「違う」「測れなかった」 as three states rather than assuming the first.

       ⚠ THIS NUMBER IS A CLAIM, AND A CLAIM NEEDS A KEEPER. A hand-maintained version drifts the
       first time someone edits the kernel and forgets it — so tests/shell-gis-upload-raster-checks.test.mjs (#R749)
       holds the sha256 of this file beside the version it declared, and fails when the bytes moved
       and the version did not. Raise it whenever an edit here can change an ANSWER (a different
       result, a different refusal); a comment or a rename moves the hash, and the recorded hash is
       updated with the version left alone. scripts/gis-kernel-versions.mjs is the ledger. */
    /* ⚠ (#R756) ops-1 → ops-2 BECAUSE A SAVED RECIPE NOW REPLAYS TO A DIFFERENT GRID. `rasterize`
       burned the whole bounding box of every point, line and Multi geometry — a diagonal across a
       16 × 16 lattice lit all 256 cells — and now burns the cells the feature actually touches. A
       project saved last week reopens with different pixels in it, which is precisely the fact this
       version exists to announce. (The ctx handover and the surface declarations do not change an
       answer; the rasterize rule does, and one changed answer is enough.) */
    /* ⚠ (#R783) ops-6 → ops-7 BECAUSE A REFUSAL MOVED. Four ops are new and cannot change an old
       recipe — but `aggregate` grew `areaWeightedMean`, so a step that named it was refused with
       `bad-param` last week and computes a number today, and `aggregate` / `zonal` now REFUSE a
       declared quantity whose aggregation js/gis-units.js says means nothing (`aggregation-refused`,
       `aggregation-needs-weight`). ⚠ A run that declares no quantity is unchanged to the bit — no
       value, no column, no refusal — which is the condition on adding this at all; what moved is
       what the layer does when somebody DOES declare one. */
    /* ⚠ (#R783) RAISED TO ops-8, and the ledger's question is the one to answer: does this edit
       change an ANSWER? ⑴ A recipe that states no `tolerance` and no `surface` replays to the same
       numbers, bit for bit — the geodesic default is still areaKm2 / lengthKm and the plane's number
       is still what js/gis-crs.js's areaOn / lengthOn returns, with no certificate computed behind
       the caller's back. ⑵ But a recipe that states a `tolerance` the measured envelope cannot meet
       now replays to `crs-accuracy-outside-tolerance` where ops-7 produced a column of numbers, and
       one that states `surface: 'ellipsoid'` measures on WGS 84 where ops-7 answered `bad-param`.
       「拒否が答えになった」 and its mirror are exactly the changes a saved project must be able to
       see. The keeper is scripts/gis-kernel-versions.mjs. */
    /* (#R819) ops-8 -> ops-9: A REPLAYED STEP CAN NOW BE JUDGED BY SOMETHING THE STEP DOES NOT NAME.
       `aggregate` and `zonal` read the quantity off the COLUMN when the params carry none, so a saved
       recipe over a dataset whose column declares a density is asked the js/gis-units.js question
       nobody was asking before — and the honest answers include a refusal (`aggregation-refused` over
       a category, `aggregation-needs-weight` over a density's `mean`). A step that ran last week can
       refuse today, which is the one thing this version exists to announce. The arithmetic itself is
       untouched: `weightBy` defaults to 'memberArea', the weight this op has always used, so every
       recipe that does not name the new parameter produces the numbers it produced before. */
    /* (wave4-refine) ops-9 -> ops-10: `voronoi` reconciles what each window received against the
       window (see runVoronoi), so a run that lost ground without any step failing by name now carries
       `geometryFailed` / `farthestBoundWhy` (or is refused when nothing was computed) where ops-9
       answered a plain success. A saved step can replay to a refusal, which is what this announces. */
    /* (gis-foundation-refine) ops-10 -> ops-11: A REFUSAL BECAME AN ANSWER, the change ops-6 -> ops-7
       raised the version for. `aggregate` grew `median`, `percentile`, `stdev` and `majority`, so a
       step naming one was `bad-param` under ops-10 and computes a number today. The five new ops
       (centroid / pointOnSurface / convexHull / simplify / grid) cannot change a recipe that predates
       them, and every stat that existed answers bit for bit what it answered — the chain that picks
       its value only grew arms, and the old final `else` (max) is now named. */
    /* (time-spatial-base) ops-11 -> ops-12: A RECIPE REPLAYS TO A DIFFERENT PERIOD. `intersect` and `union` of two
       inputs that each declare a constant period used to register the FIRST input's period; they now register
       the overlap / the bracket (or none, when unstated or disjoint). Geometry and columns are unchanged. */
    /* (gov-gis-terms) ops-12 -> ops-13: a replayed step registers a record that says more (`provenance.upstreams`, inheritTerms); no cell or geometry changes. */
    /* (spatiotemporal-join) ops-13 -> ops-14: every pairing op (join / spatialJoin / nearestJoin / timeJoin / aggregate / intersect) derives its result's period from BOTH inputs by one rule (makeTimeKit) and accepts the same time condition `when`; a row-wise result carries `_validFrom` / `_validTo` per row and declares them as its axis; `provenance.warnings` and `provenance.geoBasis` are recorded. Geometry and the cells an existing call produced are unchanged; the period a record states, and two columns on row-wise inputs, are not. */
    /* Nearest joins retain the source row even when earlier rows have no geometry. */
    const KERNEL_VERSION = 'ops-19';
    const API = {
      /* The implementation a saved recipe replays through (see KERNEL_VERSION above). */
      version: () => KERNEL_VERSION,
      /* ⚠ (#R752) THE CLONE IS RESOLVED ON THE WAY OUT. A `valuesOf` parameter carries no `values`
         in DECL — the set belongs to a kernel that may not have mounted when this factory ran — so
         it is filled here, at the moment a panel or a planner asks what exists. A kernel that is not
         mounted leaves `values` ABSENT rather than empty: 「訊けなかった」 and 「選べる値は無い」 are
         different statements, and a UI that draws an empty dropdown for the first one is lying. */
      ops: () => ORDER.map((id) => {
        const d = declOut(id);
        for (const p of (d.params || [])) {
          if (!p.valuesOf || Array.isArray(p.values)) continue;
          const v = paramValues(DECL[id], p.name);
          if (v) p.values = v.slice();
        }
        return d;
      }),
      op: (id) => (DECL[id] ? declOut(id) : null),
      run: run,
      /* (gis-worker-columnar) where an op may run besides this GIS — see ENGINES above. Nothing is registered by default. */
      registerEngine: registerEngine, unregisterEngine: unregisterEngine, engines: engineList, registerSpatialWorkerEngine,
      /* (duckdb-equivalence) the measured domain where a planar engine answers the same question — an engine's `accepts` asks this
         instead of carrying its own copy of the seam/pole rule (js/gis-engine-domain.js: planarEquivalent / outsidePlanarDomain / EQUIVALENT_PREDICATES) */
      engineDomain: () => import('./gis-engine-domain.js'),   /* read only by an engine being registered — not carried in this chunk */
      /* exposed because the panel labels a clipped shape with its area and the checks measure the
         same number the ops wrote — one implementation, asked by both */
      areaKm2: areaKm2,
      pointInPolygon: pointInPolygon,
      /* The spatial relations relate offers, so a caller can present them without repeating them. */
      predicates: () => RELATE_PREDICATES.slice(),
      /* (#R756) The closed vocabulary every op's `surface` is drawn from — handed out so a reader,
         a panel and the checks all ask the same question of the same list. */
      surfaces: () => surfaceVocab(),
    };
    try { window.IntMapGisOps = API; } catch (_) { }
    return API;
  })();
}
