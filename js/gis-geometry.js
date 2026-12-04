/* ============================================================================
 *  IntMap · THE GEOMETRY KERNEL — window.IntMapGisGeometry   (#R732)
 * ----------------------------------------------------------------------------
 *  #R729 built the GIS core around one honest limit, and stated it twice in js/gis-ops.js:
 *
 *    · buffer was POINTS ONLY, because 「an offset curve with correct joins, mitre limits and
 *      self-intersection removal is a different piece of work」 and a bead of per-vertex disks
 *      called 「5km 圏」 would be the ハリボテ CONSTITUTION.md forbids;
 *    · clip was Sutherland–Hodgman, CONVEX WINDOWS ONLY, refusing a ward boundary with a hole or a
 *      concave prefecture by name — and, where the true answer was several disjoint pieces,
 *      returning one ring in which those pieces are joined by zero-width links along the window.
 *
 *  Both limits were the same missing piece: a real polygon-clipping engine. This file is it, and
 *  the two refusals above are gone — not relaxed, not approximated. `clip-window-not-convex` is not
 *  raised by anything any more, because concavity is no longer a reason to refuse.
 *
 *  ══ WHAT IS BORROWED AND WHY IT IS NOT WRITTEN HERE ═══════════════════════════════════════════
 *  `polygon-clipping@0.15.7` is ALREADY A DEPENDENCY of this app and already reached by dynamic
 *  import from js/world-packs.js and js/cesium-vector-tiles.js. It is a Martinez–Rueda sweep-line:
 *  it keeps holes as holes, returns several polygons when the answer IS several polygons, and takes
 *  a MultiPolygon on both sides. Writing a second boolean engine here would be the 「同じ判断を2か所
 *  に持たせる」 that .agents/rules/no-ad-hoc-hardcoding.md §2-3 forbids, and it would be the worse
 *  of the two. It is reached by dynamic import, exactly as its two existing callers reach it.
 *
 *  ⚠⚠⚠ AND THAT IMPORT IS NOT WHAT DECIDES WHEN THE BYTES ARRIVE. #R732 wrote here that «a reader
 *  who never runs an overlay never downloads a sweep-line», and #R734 MEASURED IT IN PRODUCTION AND
 *  IT WAS FALSE: polygon-clipping is inside `geo-<hash>.js` (52,137 B), which `main-<hash>.js`
 *  STATICALLY imports, so it is fetched at t≈16 ms among the first requests of every session.
 *  ⚠ THIS PREDATES #R732 — the same chunk of the R731 build carries it too (built and measured), so
 *  the round that wrote the sentence did not cause the fact, it only asserted the opposite of it.
 *  ⚠ AND vite.config.js SAYS IT SHOULD NOT BE THERE: its manualChunks returns undefined for
 *  polygon-clipping precisely so Rollup will leave it in a dynamic chunk (see the #R209 note there),
 *  and Rollup put it in the eager one anyway. The config states an INTENTION that nothing measures.
 *  What IS true and measured: the import here costs no NEW bytes, because those bytes are already in
 *  the session before this module is built. Anyone changing the chunking should re-measure this
 *  paragraph rather than trust it.
 *  ⚠ RE-MEASURED at the Turf 7 update, and the paragraph above is now history: the static route in
 *  was @turf/union 6.5, a wrapper over polygon-clipping that sat in the eager turf object. Turf 7's
 *  union does not use it (and is loaded on demand), so polygon-clipping is its own async chunk
 *  (`polygon-clipping.esm`, 22.0 kB under vite 8) and a reader who never runs an overlay, never opens the
 *  warning packs and never runs Cesium does not download it. The import here is what brings it.
 *
 *  ══ THE BUFFER IS A MINKOWSKI SUM, NOT AN OFFSET CURVE ════════════════════════════════════════
 *  A buffer of radius r is, by definition, the set of points within r of the shape — i.e. the
 *  Minkowski sum of the shape with a disk of radius r. So that is what is built: a GEODESIC disk at
 *  every vertex (js/geodesy.js _diskRing — the walk diskFillPolys draws) and a strip of quads along
 *  every edge (each point offset by r on its own normal; see edgeSleeve), all unioned.
 *  The union is what removes self-intersection; the disks are what make the joins round.
 *
 *  ⚠ THIS IS WHY @turf/buffer IS NOT USED even though it is in package.json. It reaches turf-jsts
 *  (332 kB — see src/vendor.js, where it is deliberately held behind ensureHeavy()), and its offset
 *  is computed in a plane, so the 5 km it draws at 60°N is not 5 km. The sum above is assembled from
 *  geodesic pieces on the radius the rest of the app uses, and it costs no new bytes.
 *
 *  ⚠ AND IT IS AN APPROXIMATION, STATED AS ONE. `steps` disks meet at chords, so round a vertex the
 *  boundary lies inside the true buffer by r·(1−cos(π/steps)) at worst — 3 m on a 5 km buffer at the
 *  default 64. (gis-foundation-refine) Along an edge whose offset is curved (the offset of a meridian
 *  is a small circle, not a meridian) the edge is cut until each chord is within that same width of
 *  the offset curve, so there the boundary may stand up to that far OUTSIDE. The number is reported
 *  in `_bufferSteps` rather than rounded off, because a reader measuring an area against a published
 *  figure needs to know how large the error can be.
 *
 *  ══ THE PLANE, AND THE SEAM ═══════════════════════════════════════════════════════════════════
 *  A sweep-line is planar. #R729 handled that by REFUSING any ring whose longitude span exceeded
 *  180°, which is the honest answer when you cannot tell 「seam-crossing」 from 「wrapping the wrong
 *  way」. You can tell, though, if you look at consecutive vertices rather than at the extremes: a
 *  step of more than 180° between two adjacent vertices is the seam, because no edge in any dataset
 *  this app reads is half a world long. So rings are UNWRAPPED (§ unwrapRing), both operands are
 *  SHIFTED into the same 360° window (§ alignTo), the arithmetic happens there, and the result is
 *  cut back into [-180, 180] by js/geodesy.js _splitPolyToWindows — the same splitter diskFillPolys
 *  already uses, so a buffer that crosses the seam and a country that crosses the seam come back in
 *  the same shape.
 *
 *  ⚠ WHAT IS STILL REFUSED, AND FOR WHAT IT IS: a ring more than a turn wide after unwrapping, or
 *  one whose walk goes round a pole and does not come back (`geometry-wraps-world`) — it never
 *  says which pole, so it has no simple ring in ANY cylindrical plane. ⚠ A band or a polar cap
 *  STATED BY ITS FULL PARALLELS (exactly one turn wide and closed — box(−180,S,180,N)) is NOT that:
 *  its picture in [−180,180] is the region itself, and it is computed there (§ unwrapRingR,
 *  onePlane). Until wave4-refine it was folded into a line or refused.
 *
 *  ══ DISTANCE AND THE PREDICATES ═══════════════════════════════════════════════════════════════
 *  distanceKm measures on _R_EARTH_KM, using great-circle line edges and coordinate-linear ring
 *  boundaries. Intersection gives zero. Disjoint pieces use vertex-to-edge minima and bounded
 *  edge-interior refinement where a pair involves a coordinate-linear ring edge.
 *  ⚠ This is 「道路そのものからの距離」; an ops/Atlas path that had
 *  replaced a line by its bounding-box centre could not answer at all.
 *
 *  ⚠ EVERYTHING IS INSIDE THE FACTORY (tests/layer-boot-graph-checks.test.mjs #R175 ③) and window.* is read at CALL time, so this
 *  module loads in Node with no DOM: ready() resolves false and every entry point answers
 *  `null` / `clipper-unavailable` instead of throwing.
 *
 *  ══ ⚠⚠⚠ (#R819) THE ARITHMETIC IS ONE FUNCTION, AND IT CLOSES OVER NOTHING ════════════════════
 *  js/gis-worker.js grew a geometry intake — `provideGeometry(op, fn)` puts a KERNEL'S OWN FUNCTION
 *  TEXT in the other thread and `geometry.op` applies JSON arguments to it — and MEASURED against
 *  this file, not one operation here could go through it: every door closed over the module scope
 *  around it (`PC`, `geodesy()`, `SAME_EPS`, every helper), and a function rebuilt from its own
 *  source text arrives in a scope that holds none of those. The protocol says so by name
 *  (`job-not-self-contained`). The receiving end was finished and there was nothing to carry.
 *  So the arithmetic is wrapped — not rewritten — in ONE self-contained factory, `geomKernel(deps)`,
 *  exactly as js/gis-expr.js `exprKernel()` did for the evaluator in the same round. Everything the
 *  arithmetic needs is inside it; the two things it BORROWS FROM THE ENVIRONMENT stay outside and
 *  arrive as arguments:
 *    · `deps.clipper` — the sweep-line, which `ready()` still imports on this thread;
 *    · `deps.geodesy` — window.IntMapGeodesy, still read at CALL time (see K() below).
 *  ⚠ THERE IS STILL ONE IMPLEMENTATION. This thread calls the kernel BUILT here; the worker calls
 *  the same function rebuilt from the same bytes. 「両方が同じだけ間違っていれば緑」 is not available.
 *  ⚠ NOT ONE RULE OF MEANING MOVED, so KERNEL_VERSION stays `geom-2` (see the note above it).
 *
 *  ══ ⚠⚠⚠ AND WHAT CANNOT TRAVEL IS NOT PRETENDED AWAY ══════════════════════════════════════════
 *  MEASURED, in node, on the very object this file imports: `polygon-clipping`'s union is
 *  «function (geom) { … return operation.run("union", geom, moreGeoms); }» — `operation` is a free
 *  name in ITS module, so the sweep-line cannot be `provide`d, and a classic worker built from a
 *  Blob (js/gis-worker.js, §WHY THE SOURCE IS A BLOB) can neither `import` a bare specifier nor
 *  `importScripts` a chunk whose URL this module does not have. js/geodesy.js is the same shape.
 *  ⇒ THE OTHER THREAD BUILDS THE KERNEL WITH NO DEPS, and every operation that consults one answers
 *  the refusal it already has on this thread — `clipper-unavailable` / `geodesy-unavailable`.
 *  ⚠ THAT VERDICT IS ASKED BEFORE A POLYGON IS COPIED, and it is not a hand-written list: `worker`
 *  below asks A KERNEL BUILT THE WAY THE WORKER BUILDS ONE (`PORTABLE = geomKernel(null)`) which of
 *  its own operations it could complete. An operation added inside the kernel is therefore
 *  classified by the same code that runs it, not by a list beside it
 *  (.agents/rules/no-ad-hoc-hardcoding.md §2-4).
 * ==========================================================================*/

export function makeGisGeometry() {
  return (function () {

    /* ── what is borrowed, and why it is NOT inside the kernel (#R819) ─────────────────────────
       「どこから規則を借りるか」 is a fact about the environment and not about arithmetic, so the
       two lookups below stay on this side of the factory — resolved per call, because this module
       may be built before js/geodesy.js publishes and a captured `undefined` would be permanent. */
    function geodesy() { try { return (typeof window !== 'undefined' && window.IntMapGeodesy) || null; } catch (_) { return null; } }

    /* ── the clipper, loaded once, on demand ──────────────────────────────────────────────────── */

    let PC = null, loading = null;

    function ready() {
      if (PC) return Promise.resolve(true);
      if (loading) return loading;
      loading = import('polygon-clipping')
        .then((m) => { PC = (m && (m.default || m)) || null; return !!(PC && PC.union); })
        .catch(() => { loading = null; return false; });
      return loading;
    }

    /* ══ THE KERNEL (#R819) ═══════════════════════════════════════════════════════════════════════
       ⚠ THE BODY BELOW IS NOT RE-INDENTED, AND THAT IS DELIBERATE: the diff of this round is then
       exactly the wrapper, and a reader comparing two revisions can see that no rule of meaning
       moved. Same choice, same reason, as js/gis-expr.js `exprKernel()`.
       ⚠ `call` IS THE OTHER THREAD'S DOOR AND NOTHING ELSE. js/gis-worker.js's `geometry.op` applies
       JSON arguments to the library it resolved, so a worker cannot receive an API object of
       functions (it would not survive structured clone) — it has to name an operation and get that
       operation's ANSWER. Omitted, which is what this thread does, the factory returns the API. */
    function geomKernel(deps, call) {

    /* The two borrowed things, as VALUES. A kernel built with none — which is the kernel the other
       thread builds — is not broken: `available()` is false and every door that needs the sweep
       line answers `clipper-unavailable`, which is the same refusal this thread gets before
       ready() has resolved. */
    const PC = (deps && deps.clipper) || null;
    const GEODESY = (deps && deps.geodesy) || null;
    function geodesy() { return GEODESY || null; }
    function earthKm() { const g = geodesy(); const R = g && g._R_EARTH_KM; return (typeof R === 'number' && isFinite(R) && R > 0) ? R : null; }
    function available() { return !!(PC && PC.union && PC.intersection && PC.difference); }

    const D2R = Math.PI / 180;

    /* An adjacent-vertex longitude step larger than this is the antimeridian rather than a real
       edge. Expires if this app ever reads a dataset whose single edges are half a world long —
       none of the importers can produce one, because GeoJSON writers emit the seam as a jump. */
    const SEAM_STEP = 180;
    /* Two positions are the same position below this. 1e-12° ≈ 0.1 µm at the equator, far below the
       float64 resolution of a degree near ±180. Shared with js/gis-ops.js by measurement, not by
       import: both are answering 「is this the same vertex」 about the same coordinates. */
    const SAME_EPS = 1e-12;

    /* ── positions, rings ─────────────────────────────────────────────────────────────────────── */

    function isPos(p) { return Array.isArray(p) && typeof p[0] === 'number' && typeof p[1] === 'number' && isFinite(p[0]) && isFinite(p[1]); }
    function same(a, b) { return Math.abs(a[0] - b[0]) <= SAME_EPS && Math.abs(a[1] - b[1]) <= SAME_EPS; }

    /* An OPEN ring of finite positions with consecutive duplicates dropped — the shape every loop
       below closes itself with (i+1)%n. A repeated vertex is the zero-length edge whose cross
       product is 0 and whose intersection parameter is 0/0. */
    function ringPositions(ring) {
      if (!Array.isArray(ring)) return [];
      const out = [];
      for (const p of ring) { if (!isPos(p)) continue; if (out.length && same(out[out.length - 1], p)) continue; out.push([p[0], p[1]]); }
      while (out.length > 1 && same(out[0], out[out.length - 1])) out.pop();
      return out;
    }

    function closeRing(pts) { return pts.length ? pts.concat([[pts[0][0], pts[0][1]]]) : pts; }

    /* ── the seam: unwrap, align, split back ──────────────────────────────────────────────────── */

    /* Longitudes made CONTINUOUS by following the edges: each vertex is put in the 360° window that
       keeps its step from the previous vertex under 180°. A ring drawn 170 → -170 comes back
       170 → 190 — one 20° edge across the seam, which is what it is, instead of a 340° sweep the
       wrong way round the world. ⚠ The output may lie outside [-180,180]; that is the point, and
       splitBack() is what returns it.
       ⚠⚠⚠ A STEP OF EXACTLY 360° HAS TWO READINGS, AND ONLY ONE OF THEM IS A RING. −180 → 180 is
       either the seam hop (the same meridian, so the step folds to 0) or the whole parallel walked
       east — which is how every GeoJSON writer states a band round the world or a polar cap:
       box(−180,−10,180,10), and Antarctica's [−180,−90] → [180,−90]. MEASURED before this note:
       the seam reading folded that band to a zero-width line at −180, so `intersection` answered
       「成功・中身なし」 for every shape inside it, and the voronoi runner over that window wrote
       ok:true with 0 rows and every site 「outside」. The fold also turned Antarctica's ring into a
       walk that drifted a whole turn and was refused as `geometry-wraps-world`.
       ⇒ The seam reading is kept whenever it IS a ring (some area, under a turn wide) — a ring that
       duplicates a vertex on both sides of the seam reads exactly as it did. Only when it is not
       is the other reading asked, and it is taken only if it closes on itself and is exactly one
       turn wide: then the ring is a region of the cylinder (`periodic`), whose planar picture in
       [−180,180] is the region itself, and onePlane() below works on it there. The same is true of
       a seam reading that walks exactly one turn east along one parallel and back along another
       (−180 → … → 180, up, 180 → … → −180, down): it closes, so it is the band between them.
       ⚠ WHAT IS REFUSED (wrapsWorld): a ring more than a turn wide, and a ring whose walk does not
       come back — the closing edge, after unwrapping, is more than half a turn. That ring went
       round a pole and never said which one (it was ACCEPTED before this note whenever its open
       walk stayed under 360°, and the closing edge then swept backwards across the plane). */
    function fullTurnStep(a, b) { return Math.abs(Math.abs(b - a) - 360) <= SAME_EPS; }
    function unwrapWalk(pts, keepFullTurn) {
      const out = [[pts[0][0], pts[0][1]]];
      for (let i = 1; i < pts.length; i++) {
        const prev = out[i - 1][0];
        let lon = pts[i][0];
        if (keepFullTurn && fullTurnStep(pts[i - 1][0], lon)) lon = prev + (lon - pts[i - 1][0]);
        else {
          while (lon - prev > SEAM_STEP) lon -= 360;
          while (prev - lon > SEAM_STEP) lon += 360;
        }
        out.push([lon, pts[i][1]]);
      }
      return out;
    }
    /* → { pts, periodic }. The closing edge is an edge too: if it crosses the seam the ring is
       consistent, but if the walk has drifted a whole turn the ring encircles a pole and no planar
       ring can hold it (the caller refuses it — see wrapsWorld). */
    function unwrapRingR(pts) {
      if (!pts.length) return { pts: pts, periodic: false, drift: false };
      const n = pts.length;
      const seam = unwrapWalk(pts, false);
      if (n < 3) return { pts: seam, periodic: false, drift: false };
      const oneTurn = (r) => !!(r && Math.abs((r[1] - r[0]) - 360) <= SAME_EPS);
      const seamCloses = Math.abs(seam[n - 1][0] - seam[0][0]) <= SEAM_STEP;
      const sr = lonRange(seam);
      if (seamCloses && sr && !ringCollapsed(seam)) {
        if ((sr[1] - sr[0]) < 360) return { pts: seam, periodic: false, drift: false };
        if (oneTurn(sr)) return { pts: seam, periodic: true, drift: false };
      }
      let turn = false;
      for (let i = 0; i < n && !turn; i++) if (fullTurnStep(pts[i][0], pts[(i + 1) % n][0])) turn = true;
      if (turn) {
        const par = unwrapWalk(pts, true);
        const close = par[n - 1][0] - par[0][0];
        const closes = Math.abs(close) <= SEAM_STEP || (fullTurnStep(pts[n - 1][0], pts[0][0]) && Math.abs(Math.abs(close) - 360) <= SAME_EPS);
        if (closes && oneTurn(lonRange(par)) && !ringCollapsed(par)) return { pts: par, periodic: true, drift: false };
      }
      return { pts: seam, periodic: false, drift: !seamCloses };
    }
    function unwrapRing(pts) { return unwrapRingR(pts).pts; }
    /* The one refusal of the plane, asked of an unwrapped ring: a turn or more wide, unless it is the
       band/cap reading above (exactly one turn, closed by its own full-parallel edges). */
    function wrapsWorld(u) {
      if (u.periodic) return false;
      const r = lonRange([u.pts]);
      return !!(u.drift || (r && (r[1] - r[0]) >= 360));
    }
    /* A part that is a region of the cylinder — only a periodic ring survives toMulti one turn wide. */
    function isPeriodicPart(part) {
      const r = lonRange(part);
      return !!(r && (r[1] - r[0]) >= 360 - SAME_EPS);
    }

    /* The least and greatest longitude anywhere inside a coordinate array — a ring, a list of rings,
       a list of PARTS, or a single position, ALL THE SAME.
       ⚠⚠⚠ THIS USED TO ASK ITS CALLER WHAT IT HAD BEEN GIVEN, BY ASSUMING (#R783). It was written as
       `for (const r of rings) for (const p of r)`, which is exactly two levels, and three callers
       hand it a MultiPolygon: boolOpR, unionR and bufferKmR all align one multi against another.
       One level too shallow, `p[0]` is a POSITION rather than a number, `p[0] < mn` against a number
       is false whichever way it runs, `mn` stays Infinity and the answer is null — so alignTo did
       nothing and two shapes written one turn apart stayed 360° apart in the plane. MEASURED from
       js/gis-raster.js's coverOf: `intersection(pixel at 200-201°E, box at −161…−158°E)` — the same
       ground — returned null, and a null there is read as 「該当なし」 by every caller.
       ⚠ A POSITION IS A LIST OF NUMBERS AND EVERYTHING ELSE IS A LIST OF SOMETHING, so the depth is
       a question the VALUE answers (isPos, the same reader the rest of this file uses). No caller
       passes a flag and none is special-cased — the rule is on the fact, not on the caller
       (.agents/rules/no-ad-hoc-hardcoding.md §2-2). Identical answers for correctly-nested input:
       a ring is still walked as a ring. */
    function lonRange(node) {
      let mn = Infinity, mx = -Infinity;
      const walk = (x) => {
        if (isPos(x)) { if (x[0] < mn) mn = x[0]; if (x[0] > mx) mx = x[0]; return; }
        if (Array.isArray(x)) for (const c of x) walk(c);
      };
      walk(node);
      return (mn === Infinity) ? null : [mn, mx];
    }

    /* Every position in a coordinate array moved east by `dx`, at whatever depth it lives, keeping
       the array's shape. ⚠ Two dimensions out, like the loop it replaces — the third ordinate is
       not carried here, and js/gis-geometry.js reads none (elevation travels beside the coordinates,
       [[intmap-declared-axis-must-be-verified]]). */
    function shiftLng(node, dx) {
      if (isPos(node)) return [node[0] + dx, node[1]];
      /* Anything that is neither a position nor a list is carried through untouched rather than
         thrown over: every caller here filters through isPos before it gets this far, and a helper
         that turns malformed input into a TypeError would convert a defect validate() reports by
         name (`position-not-finite`) into a crash somewhere else. */
      return Array.isArray(node) ? node.map((c) => shiftLng(c, dx)) : node;
    }

    /* Shift `coords` by whole turns so they sit as close as possible to `ref`'s window. Two shapes
       that both cross the seam can come out of their files on opposite sides of it (one at +179,
       one at -179); in the plane those do not touch, and the intersection of two overlapping
       countries would come back empty with nothing saying why.
       ⚠ A WHOLE TURN IS EXACT IN FLOAT64 (360 is a power of two times 45), so this moves nothing:
       the shifted copy is the same point on the sphere, written in the window where the other
       operand lives. */
    function alignTo(coords, ref) {
      const a = lonRange(ref), b = lonRange(coords);
      if (!a || !b) return coords;
      const centreA = (a[0] + a[1]) / 2, centreB = (b[0] + b[1]) / 2;
      const k = Math.round((centreA - centreB) / 360);
      if (!k) return coords;
      return shiftLng(coords, k * 360);
    }

    /* Several operands put in ONE plane for one sweep. Ordinarily that is alignTo against the first
       (shapes kept whole across the seam). ⚠ When any part is a band or a cap (isPeriodicPart) no
       whole-turn shift can do it — the band is as wide as the world, so a shape written 170 → 190
       overlaps it on BOTH sides of ±180. Then every operand is cut into the one window [−180,180]
       instead (splitBack, the same cut every answer leaves through), where every point of the
       sphere has exactly one picture and the arithmetic is the arithmetic of the sphere's ground. */
    function intoWorldWindow(multi) {
      const out = [];
      for (const part of multi) {
        /* ⚠ (gis-foundation-refine) A periodic part that does not START on a window edge — a cap built
           round a pole from the longitude its disk began at, [10, 370] — has no whole-turn shift into
           [−180,180]; shifted anyway it lay at [−350, 10] beside window-cut neighbours and was counted
           twice where they overlapped. It is cut like everything else (splitBack: [10,180] and
           [−180,10], which the sweep joins back along their shared meridian). */
        if (isPeriodicPart(part)) {
          const r = lonRange(part);
          const k = Math.round((r[0] + 180) / 360);
          if (Math.abs(r[0] + 180 - k * 360) <= SAME_EPS) { out.push(k ? shiftLng(part, -k * 360) : part); continue; }
        }
        for (const piece of splitBack([part])) {
          const rings = piece.map(ringPositions).filter((x) => x.length >= 3);
          if (rings.length) out.push(rings);
        }
      }
      return out;
    }
    function onePlane(multis) {
      if (multis.some((m) => m.some(isPeriodicPart))) return multis.map(intoWorldWindow);
      const base = multis[0];
      return multis.map((m, i) => (i ? alignTo(m, base) : m));
    }

    /* Back into [-180,180]. js/geodesy.js already owns this cut — diskFillPolys emits unwrapped
       rings and every disk on the map has been through it — so it is asked rather than repeated. */
    function splitBack(polys) {
      const G = geodesy();
      const out = [];
      for (const rings of polys) {
        if (!rings.length) continue;
        if (!G || typeof G._splitPolyToWindows !== 'function') { out.push(rings); continue; }
        /* _splitPolyToWindows takes ONE ring and returns the windows it falls into. The outer ring
           decides how many pieces there are; each hole is cut the same way and given to the piece
           whose window it landed in, matched by that window's index. */
        /* ⚠ A ring that ends ON a window edge (x = 180) gets a second "piece" from the next window
           that is only that edge — collinear vertices along the meridian, no interior. It is not
           ground and is not emitted; before the band reading above, no answer ever reached it with
           three such vertices, and now every band does. */
        /* ⚠ (gis-foundation-refine) with the latitudes AS COMPUTED: the splitter's ±89.9999 clamp is the
           map's (MapLibre cannot draw the pole), and through it every polar cap this kernel returned
           had lost the pole it was built round. */
        const outers = (G._splitPolyToWindows(closeRing(rings[0]), true) || []).filter((o) => !ringCollapsed(ringPositions(o)));
        if (!outers.length) continue;
        const pieces = outers.map((o) => [o]);
        for (let h = 1; h < rings.length; h++) {
          const cuts = G._splitPolyToWindows(closeRing(rings[h]), true) || [];
          for (const c of cuts) {
            const cr = lonRange([ringPositions(c)]);
            if (!cr) continue;
            let best = -1, bestGap = Infinity;
            for (let i = 0; i < pieces.length; i++) {
              const pr = lonRange([ringPositions(pieces[i][0])]);
              if (!pr) continue;
              const gap = Math.max(0, pr[0] - cr[1]) + Math.max(0, cr[0] - pr[1]);
              if (gap < bestGap) { bestGap = gap; best = i; }
            }
            if (best >= 0) pieces[best].push(c);
          }
        }
        for (const p of pieces) out.push(p);
      }
      return out;
    }

    /* ── GeoJSON ⇄ the clipper's MultiPolygon ─────────────────────────────────────────────────── */

    /* Every areal part of a geometry as [[outer, hole…], …] with rings unwrapped and open.
       Returns null — never a partial answer — when a ring wraps the world, because a caller that
       got half a shape back would have no way to know it. */
    /* ⚠ MEMOISED ON THE GEOMETRY OBJECT ITSELF. Every predicate below converts its operands, and
       the ops layer asks the same 3,000 prefectures about 50,000 points: without this, the walk
       and the unwrap run 150 million times for 3,000 distinct answers. A WeakMap keyed by the
       geometry means a dataset that is dropped takes its conversions with it.
       ⚠ VALID ONLY BECAUSE NOTHING HERE MUTATES A GEOMETRY. Every op returns new arrays, and the
       sweep-line reads its operands. A future op that edits coordinates in place must clear this.
       (It also holds the null verdict for a world-wrapping ring, which is the expensive one to
       re-derive and the one most likely to be asked twice.) */
    const MULTI = (typeof WeakMap === 'function') ? new WeakMap() : null;

    function toMulti(g) {
      if (MULTI && g && typeof g === 'object' && MULTI.has(g)) return MULTI.get(g);
      const out = toMultiRaw(g);
      if (MULTI && g && typeof g === 'object') MULTI.set(g, out);
      return out;
    }

    function toMultiRaw(g) {
      if (!g || typeof g !== 'object') return [];
      if (g.type === 'GeometryCollection') {
        const out = [];
        for (const sub of (g.geometries || [])) { const m = toMulti(sub); if (m === null) return null; for (const p of m) out.push(p); }
        return out;
      }
      const src = (g.type === 'Polygon') ? [g.coordinates]
        : (g.type === 'MultiPolygon') ? g.coordinates : [];
      const out = [];
      for (const rings of src) {
        if (!Array.isArray(rings)) continue;
        const kept = [];
        for (const r of rings) {
          const u = unwrapRingR(ringPositions(r));
          if (u.pts.length < 3) continue;
          if (wrapsWorld(u)) return null;
          kept.push(u.pts);
        }
        if (kept.length) out.push(kept);
      }
      return out;
    }

    /* ⚠ (gis-foundation-refine) EVERY EDGE THIS KERNEL WRITES IS READ BACK BY ITS OWN SEAM RULE, so no
       written edge may be half a turn long. The sweep line drops collinear vertices, and in the window
       [−180,180] a long straight edge is real: a cap's edge along the pole (MEASURED: a cap's west
       piece ran 190° along lat 90 in ONE edge, and toMulti — and js/gis-ops.js areaKm2 — then read that
       edge the short way round, the fold that made the 89.9°N buffer wrong), the parallel of a band
       340° wide. Such an edge is written with vertices on it at most a quarter-turn apart; the
       line they describe in the plane is the same line. */
    function writeRing(pts) {
      const out = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length], d = b[0] - a[0];
        out.push([a[0], a[1]]);
        if (Math.abs(d) < SEAM_STEP) continue;
        const k = Math.ceil(Math.abs(d) / (SEAM_STEP / 2));
        for (let j = 1; j < k; j++) out.push([a[0] + d * j / k, a[1] + (b[1] - a[1]) * j / k]);
      }
      return closeRing(out);
    }

    function fromMulti(multi) {
      const polys = [];
      for (const rings of (multi || [])) {
        const kept = [];
        for (const r of rings) { const pts = ringPositions(r); if (pts.length >= 3) kept.push(writeRing(pts)); }
        if (kept.length) polys.push(kept);
      }
      if (!polys.length) return null;
      return (polys.length === 1) ? { type: 'Polygon', coordinates: polys[0] } : { type: 'MultiPolygon', coordinates: polys };
    }

    /* ── the boolean ops ──────────────────────────────────────────────────────────────────────── */

    /* ══ 「答えは空だった」 AND 「答えられなかった」 ARE NOT THE SAME NULL (#R743) ═══════════════
       Every door in this file used to answer `null` for both, and the header above promised a
       vocabulary — `clipper-unavailable`, `geometry-wraps-world` — that **existed in no line of
       code**: a grep of the whole repository finds those two spellings only in comments. So the
       refusal that was documented by name had no name, and the caller could not have read one.

       ⚠ WHAT THAT COST, MEASURED IN THIS FILE'S OWN CALLERS: every runner in js/gis-ops.js read the
       null as 「この行は答えに入らない」 and carried on, so a clipper that threw on one pair came
       back as `{ ok: true }` with a quietly smaller answer — buffer, clip, intersect, union,
       difference, dissolve, relate and aggregate all had that shape. Two predicates were worse than
       silent: `disjoint` is `!intersects`, and `intersects` answers false when it cannot compute —
       so a failure asserted 「この二つは離れている」; `contains` is `!difference(b, a)`, so a
       throwing clipper asserted 「b は a に完全に含まれる」. A failure was being read as a verdict.

       The fix is not a second vocabulary bolted on beside the first. These `…R` doors ARE the
       implementations, and the plain names are one line each over them, so a caller that wants the
       old shape gets exactly the old shape and there is still only one place where the rule lives.
       `{ ok: true, geometry: null }` is an empty answer. `{ ok: false, why }` is a refusal, and
       `why` is the name the header has been claiming since #R732. */
    const OK = (g) => ({ ok: true, geometry: (g == null) ? null : g });
    const OKV = (v) => ({ ok: true, value: v });
    const NO = (why, detail) => ({ ok: false, why: why, detail: detail || null, geometry: null, value: null });

    /* One door, so the three of them cannot drift in how they unwrap, align, run and split. */
    function boolOpR(kind, a, b) {
      if (!available()) return NO('clipper-unavailable');
      const A = toMulti(a);
      if (A === null) return NO('geometry-wraps-world', { operand: 0 });
      /* a has no interior. For an intersection or a difference that is an EMPTY answer and not a
         failure — 「点と県の交わり」 is nothing, correctly. */
      if (!A.length) return (kind === 'union' && b) ? boolOpR('union', b, null) : OK(null);
      let args = [A];
      if (b != null) {
        const B = toMulti(b);
        if (B === null) return NO('geometry-wraps-world', { operand: 1 });
        if (B.length) args = onePlane([A, B]);
        else if (kind === 'intersection') return OK(null);
      }
      /* A cut into the world window can leave an operand with nothing (a sliver); the sweep is not
         asked about an empty polygon set. */
      if (!args[0].length) return (kind === 'union' && args[1] && args[1].length) ? OK(fromMulti(splitBack(args[1]))) : OK(null);
      if (args.length > 1 && !args[1].length) { if (kind === 'intersection') return OK(null); args = [args[0]]; }
      let res;
      try {
        res = (kind === 'union') ? PC.union.apply(PC, args)
          : (kind === 'intersection') ? PC.intersection.apply(PC, args)
            : PC.difference.apply(PC, args);
      } catch (e) { return NO('clipper-failed', { op: kind, message: (e && e.message) || String(e) }); }
      /* The sweep-line ran and answered nothing: two prefectures that do not touch. That is the
         answer, and it is the case the old null could not tell from the three above it. */
      if (!Array.isArray(res) || !res.length) return OK(null);
      return OK(fromMulti(splitBack(res)));
    }

    function unionR(geoms) {
      const list = (Array.isArray(geoms) ? geoms : [geoms]).filter(Boolean);
      if (!list.length) return OK(null);
      if (!available()) return NO('clipper-unavailable');
      /* Unioned in ONE call rather than folded pairwise: the sweep-line is O(n log n) over all the
         edges at once, and folding is O(n²) with an intermediate result rebuilt every step.
         Measured shape, not a guess — this is the path a dissolve of 1,700 municipalities takes. */
      let multis = [];
      for (let i = 0; i < list.length; i++) {
        const m = toMulti(list[i]);
        if (m === null) return NO('geometry-wraps-world', { operand: i });
        if (!m.length) continue;
        multis.push(m);
      }
      multis = onePlane(multis).filter((m) => m.length);
      if (!multis.length) return OK(null);
      let res;
      try { res = PC.union.apply(PC, multis); } catch (e) { return NO('clipper-failed', { op: 'union', message: (e && e.message) || String(e) }); }
      if (!Array.isArray(res) || !res.length) return OK(null);
      return OK(fromMulti(splitBack(res)));
    }

    /* A dissolve yields between local sweeps without splitting the topology: every level
       unions the actual output of the preceding level in the same longitude window. */
    async function dissolveAsync(geoms, tick) {
      if (!available()) return NO('clipper-unavailable');
      const list = (Array.isArray(geoms) ? geoms : [geoms]).filter(Boolean);
      let level = [];
      try {
        for (let i = 0; i < list.length; i++) {
          if (tick && (i % UNION_FAN_IN === 0) && !(await tick())) return NO('cancelled');
          const m = toMulti(list[i]);
          if (m === null) return NO('geometry-wraps-world', { operand: i });
          if (m.length) level.push(m);
        }
        level = onePlane(level).filter(m => m.length);
        if (!level.length) return OK(null);
        do {
          const next = [];
          for (let i = 0; i < level.length; i += UNION_FAN_IN) {
            if (tick && !(await tick())) return NO('cancelled');
            const group = level.slice(i, i + UNION_FAN_IN);
            const result = PC.union(...group);
            if (result.length) next.push(result);
          }
          level = next;
        } while (level.length > 1);
        return OK(level.length ? fromMulti(splitBack(level[0])) : null);
      } catch (e) {
        return NO('clipper-failed', { op: 'dissolve', message: (e && e.message) || String(e) });
      }
    }

    function boolOp(kind, a, b) { return boolOpR(kind, a, b).geometry; }
    function union(geoms) { return unionR(geoms).geometry; }
    function intersection(a, b) { return boolOp('intersection', a, b); }
    function difference(a, b) { return boolOp('difference', a, b); }

    /* ── decomposition, shared by the buffer, the predicates and the distance ──────────────────── */

    function pointsOf(g) {
      if (!g) return [];
      if (g.type === 'Point') return isPos(g.coordinates) ? [g.coordinates] : [];
      if (g.type === 'MultiPoint') return (g.coordinates || []).filter(isPos);
      if (g.type === 'GeometryCollection') { const o = []; for (const s of (g.geometries || [])) for (const p of pointsOf(s)) o.push(p); return o; }
      return [];
    }

    function linesOf(g) {
      if (!g) return [];
      if (g.type === 'LineString') return [(g.coordinates || []).filter(isPos)];
      if (g.type === 'MultiLineString') return (g.coordinates || []).map((l) => (l || []).filter(isPos));
      if (g.type === 'GeometryCollection') { const o = []; for (const s of (g.geometries || [])) for (const l of linesOf(s)) o.push(l); return o; }
      return [];
    }

    /* Every ring of every areal part, CLOSED, as a list of line strings — what a distance or a
       crossing test needs from a polygon, which is its boundary and not its interior. */
    function ringsOf(g) {
      const out = [];
      const src = (g && g.type === 'Polygon') ? [g.coordinates]
        : (g && g.type === 'MultiPolygon') ? g.coordinates
          : (g && g.type === 'GeometryCollection') ? null : [];
      if (src === null) { for (const s of (g.geometries || [])) for (const r of ringsOf(s)) out.push(r); return out; }
      for (const rings of (src || [])) for (const r of (rings || [])) { const pts = ringPositions(r); if (pts.length >= 3) out.push(closeRing(pts)); }
      return out;
    }

    function hasArea(g) { const m = toMulti(g); return !!(m && m.length); }

    /* ── point in polygon: ray casting, planar, holes by parity ───────────────────────────────── */

    /* ══ (gis-foundation-refine) THIS IS THE ASSIGNMENT RULE, AND IT IS HALF-OPEN ON PURPOSE ══════════
       The crossing count below (edges straddling y, crossings strictly east of x) answers EXACTLY this
       for a position on a boundary: it belongs to the region that holds the position nudged an
       infinitesimal step EAST — and, when that step runs along a horizontal edge, an infinitesimal
       step NORTH after it. So of box(0,0,10,10) the west and south edges are in and the east and north
       edges are out, and a hole is read by the same nudge: its east edge belongs to the polygon (east
       of it is the polygon), its west edge to the hole. That is not two rules mirrored, it is one.
       ⚠ IT IS KEPT BECAUSE ITS READERS NEED A PARTITION. js/gis-raster.js `zonal` ('center') gives a
       pixel to the zone holding its centre and says 「none is counted twice」; js/gis-ops.js
       `rasterize`, `voronoi` and the point/line clips assign the same way. Two zones sharing an edge,
       a polygon and the island filling its hole, the two halves of a shape cut at ±180 (the window is
       aligned to the position, so 180 and −180 land on the same side) — every position goes to exactly
       one of them. A closed rule would give a centre on a shared edge to both.
       ⚠ IT IS NOT WHAT THE PREDICATES MEAN BY 「内側」. intersects / contains / within ask the boundary
       by name (locate(), below) and never read this parity as a verdict about a boundary position.
       ⚠ A POSITION ON A POLE is read as the same nudge toward the equator. In the plane the pole is the
       whole line lat = ±90, so the plain crossing test can never put it inside anything (nothing is
       north of 90); nudged, it is inside every cap that holds it, and inside the ONE sector of a
       pie of sectors that holds its own longitude — still a partition. */
    const EDGE_TREE_LEAF = 16;
    const RING_EDGES = new WeakMap();

    function buildEdgeTree(items) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const e of items) {
        x0 = Math.min(x0, e.x0); y0 = Math.min(y0, e.y0);
        x1 = Math.max(x1, e.x1); y1 = Math.max(y1, e.y1);
      }
      if (items.length <= EDGE_TREE_LEAF) return { x0, y0, x1, y1, items };
      items.sort(x1 - x0 >= y1 - y0 ? (a, b) => (a.x0 + a.x1) - (b.x0 + b.x1) : (a, b) => (a.y0 + a.y1) - (b.y0 + b.y1));
      const mid = items.length >> 1;
      return { x0, y0, x1, y1, left: buildEdgeTree(items.slice(0, mid)), right: buildEdgeTree(items.slice(mid)) };
    }

    function edgeTree(ring) {
      if (RING_EDGES.has(ring)) return RING_EDGES.get(ring);
      const items = ring.map((a, i) => {
        const b = ring[(i + 1) % ring.length];
        return { a, b, x0: Math.min(a[0], b[0]), y0: Math.min(a[1], b[1]), x1: Math.max(a[0], b[0]), y1: Math.max(a[1], b[1]) };
      });
      const tree = buildEdgeTree(items);
      RING_EDGES.set(ring, tree);
      return tree;
    }

    /* Bounding boxes are inclusive, and a caller may stop as soon as one edge decides a predicate. */
    function eachRingEdge(ring, x0, y0, x1, y1, visit) {
      const meets = (e) => e.x0 <= x1 && e.x1 >= x0 && e.y0 <= y1 && e.y1 >= y0;
      const walk = (node) => {
        if (!meets(node)) return true;
        if (!node.items) return walk(node.left) && walk(node.right);
        for (const e of node.items) if (meets(e) && visit(e.a, e.b) === false) return false;
        return true;
      };
      if (ring.length > EDGE_TREE_LEAF * 2) return walk(edgeTree(ring));
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length];
        if (Math.min(a[0], b[0]) > x1 || Math.max(a[0], b[0]) < x0 || Math.min(a[1], b[1]) > y1 || Math.max(a[1], b[1]) < y0) continue;
        if (visit(a, b) === false) return false;
      }
      return true;
    }

    function pointInRing(x, y, pts) {
      const north = (y >= 90);
      let inside = false;
      eachRingEdge(pts, x, y, Infinity, y, (b, a) => {
        const [xi, yi] = a, [xj, yj] = b;
        const straddles = north ? ((yi >= 90) !== (yj >= 90)) : ((yi > y) !== (yj > y));
        if (straddles && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
      });
      return inside;
    }

    /* Inside one of `parts` (each [shell, hole…], already in the position's window) by the rule above. */
    function inParts(x, y, parts) {
      for (const rings of parts) {
        if (!rings.length || !pointInRing(x, y, rings[0])) continue;
        let inHole = false;
        for (let h = 1; h < rings.length; h++) if (pointInRing(x, y, rings[h])) { inHole = true; break; }
        if (!inHole) return true;
      }
      return false;
    }

    /* A position is inside an areal geometry when it is inside an odd number of that polygon's
       rings — outer minus holes, which is what GeoJSON means and what the clipper emits. */
    function pointInGeometry(pos, g) {
      const multi = toMulti(g);
      if (!multi || !multi.length || !isPos(pos)) return false;
      return inParts(pos[0], pos[1], windowCopies(multi, [[pos]]));
    }

    /* ── distance ─────────────────────────────────────────────────────────────────────────────── */

    function haversineKm(a, b) {
      const R = earthKm();
      if (R == null || !isPos(a) || !isPos(b)) return null;
      const la1 = a[1] * D2R, la2 = b[1] * D2R;
      const dLa = la2 - la1, dLo = (b[0] - a[0]) * D2R;
      const h = Math.sin(dLa / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin(dLo / 2) ** 2;
      return h < 0.5 ? 2 * R * Math.asin(Math.sqrt(h)) : R * vangle(vecOf(a), vecOf(b));
    }

    /* Minimise spherical distance along a coordinate-linear ring edge. Its closest point
       maximises the dot product with p. The derivative and curvature are analytic, and the
       global bound on the third derivative isolates every possible maximum before root solving.
       Use haversine at the resulting positions so small distances retain their precision. */
    function pointToLinearKm(p, a, b) {
      const dx = b[0] - a[0], dy = b[1] - a[1], x = dx * D2R, y = dy * D2R;
      const distance = (t) => haversineKm(p, [a[0] + dx * t, a[1] + dy * t]);
      let best = Math.min(distance(0), distance(1));
      if (!best) return best;
      const ph = p[1] * D2R, la = a[1] * D2R;
      const dl = ((a[0] - p[0]) % 360) * D2R;
      const c = Math.abs(p[1]) === 90 ? 0 : Math.cos(ph), h = Math.sin(ph);
      if (!y) {
        const step = dl + 2 * Math.PI * Math.round(-(dl + x / 2) / (2 * Math.PI));
        const t = -step / x;
        return t > 0 && t < 1 ? Math.min(best, distance(t)) : best;
      }
      if (!x || !c) {
        const t = (Math.atan2(h, c * Math.cos(dl)) - la) / y;
        return t > 0 && t < 1 ? Math.min(best, distance(t)) : best;
      }
      const slope = (t) => {
        const lat = la + y * t, lon = dl + x * t;
        return y * (Math.sin(ph - lat) + 2 * c * Math.sin(lat) * Math.sin(lon / 2) ** 2)
          - x * c * Math.cos(lat) * Math.sin(lon);
      };
      const curvature = (t) => {
        const lat = la + y * t, lon = dl + x * t;
        return -h * y * y * Math.sin(lat) + c * (2 * x * y * Math.sin(lat) * Math.sin(lon)
          - (x * x + y * y) * Math.cos(lat) * Math.cos(lon));
      };
      // cos(lat) cos(lon) is the mean of cos(lat + lon) and cos(lat - lon).
      const third = Math.abs(h * y ** 3) + Math.abs(c) * (Math.abs(y + x) ** 3 + Math.abs(y - x) ** 3) / 2;
      const roundoff = 16 * Number.EPSILON * (Math.abs(y) + Math.abs(x * c));
      const tTol = AXIS_EPS / Math.hypot(x, y);
      const stack = [[0, 1, slope(0), slope(1)]];
      while (stack.length) {
        let [lo, hi, left, right] = stack.pop();
        const mid = (lo + hi) / 2, radius = mid - lo;
        const k = curvature(mid), spread = third * radius;
        if (k > spread) continue; // convex: only a minimum is possible
        if (k < -spread) {
          if (left <= 0 || right >= 0) continue;
          while (hi - lo > tTol && (lo + hi) / 2 !== lo && (lo + hi) / 2 !== hi) {
            const t = (lo + hi) / 2;
            if (slope(t) > 0) lo = t; else hi = t;
          }
          best = Math.min(best, distance((lo + hi) / 2));
          continue;
        }
        const d = slope(mid);
        const variation = (Math.abs(k) + spread / 2) * radius;
        if (Math.abs(d) > variation + roundoff) continue;
        if (radius <= tTol || variation + Math.abs(d) <= roundoff) {
          best = Math.min(best, distance(mid));
          continue;
        }
        best = Math.min(best, distance(mid));
        stack.push([lo, mid, left, d], [mid, hi, d, right]);
      }
      return best;
    }

    /* The determinant is in squared degrees. Scale the boundary width by the edge length,
       and include the rounding on the two products before subtracting. Keep this one side
       test for boundary, crossing and collinearity so a position can't be both on and off. */
    function segmentSide(a, b, c) {
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const u = dx * (c[1] - a[1]), v = dy * (c[0] - a[0]), det = u - v;
      const tolerance = SAME_EPS * Math.hypot(dx, dy) + 4 * Number.EPSILON * (Math.abs(u) + Math.abs(v));
      return det > tolerance ? 1 : det < -tolerance ? -1 : 0;
    }

    function onSegment(a, b, c) {
      return c[0] >= Math.min(a[0], b[0]) - SAME_EPS && c[0] <= Math.max(a[0], b[0]) + SAME_EPS
        && c[1] >= Math.min(a[1], b[1]) - SAME_EPS && c[1] <= Math.max(a[1], b[1]) + SAME_EPS
        && segmentSide(a, b, c) === 0;
    }

    function segmentsCross(p1, p2, p3, p4) {
      return crossesTransversally(p1, p2, p3, p4)
        || onSegment(p3, p4, p1) || onSegment(p3, p4, p2) || onSegment(p1, p2, p3) || onSegment(p1, p2, p4);
    }

    /* A tangency intersects, but it does not pass through the other segment's interior. */
    function crossesTransversally(p1, p2, p3, p4) {
      return segmentSide(p3, p4, p1) * segmentSide(p3, p4, p2) < 0
        && segmentSide(p1, p2, p3) * segmentSide(p1, p2, p4) < 0;
    }

    function distanceKmR(a, b) {
      if (!a || !b) return NO('missing-geometry');
      if (earthKm() == null) return NO('geodesy-unavailable');
      const r = intersectsR(a, b);
      if (!r.ok) return r;
      if (r.value) return OKV(0);
      const d = distanceApart(a, b);
      return (d == null) ? NO('no-comparable-parts') : { ...OKV(d.km), edgeInteriorToleranceKm: d.toleranceKm };
    }

    function distanceKm(a, b) {
      const r = distanceKmR(a, b);
      return r.ok ? r.value : null;
    }

    /* The minimum over the pieces of two shapes already known not to meet. The
       spherical index is distinct from the lon/lat ring index: its 3D bounds also
       contain arc bulges, wrap around the date line and apply near the poles. */
    function distanceApart(a, b) {
      const A = distanceParts(a), B = distanceParts(b);
      if (!A.tree || !B.tree) return null;
      const R = earthKm(), tolerance = EDGE_PAIR_TOL_KM / R;
      const mixedEdges = (A.hasLinear && B.pieces.length > 0) || (B.hasLinear && A.pieces.length > 0);
      const toleranceKm = mixedEdges ? EDGE_PAIR_TOL_KM : 0;
      let best = vangle(A.first, B.first);
      const stack = [[A.tree, B.tree, 0]];
      while (stack.length && best > 0) {
        const [pa, pb, lower] = stack.pop();
        if (lower >= 2 * Math.sin(best / 2)) continue;
        if (pa.piece && pb.piece) {
          best = piecePairMinimum(pa.piece, pb.piece, best, tolerance);
          continue;
        }
        const splitA = !pa.piece && (pb.piece || pa.width >= pb.width);
        const pairs = splitA ? [[pa.left, pb], [pa.right, pb]] : [[pa, pb.left], [pa, pb.right]];
        for (const pair of pairs) pair.push(sphereBoxGap(pair[0], pair[1]));
        if (pairs[0][2] < pairs[1][2]) pairs.reverse();
        stack.push(...pairs);
      }
      return { km: best * R, toleranceKm };
    }

    function sphereBoxGap(a, b) {
      const d = (i) => Math.max(0, a.lo[i] - b.hi[i], b.lo[i] - a.hi[i]);
      return Math.max(0, Math.hypot(d(0), d(1), d(2)) - 16 * Number.EPSILON);
    }

    function sphereTree(nodes) {
      if (nodes.length === 1) return nodes[0];
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (const n of nodes) for (let i = 0; i < 3; i++) {
        lo[i] = Math.min(lo[i], n.lo[i]);
        hi[i] = Math.max(hi[i], n.hi[i]);
      }
      let axis = 0;
      for (let i = 1; i < 3; i++) if (hi[i] - lo[i] > hi[axis] - lo[axis]) axis = i;
      nodes.sort((a, b) => (a.lo[axis] + a.hi[axis]) - (b.lo[axis] + b.hi[axis]));
      const mid = nodes.length >> 1;
      return { lo, hi, width: hi[axis] - lo[axis], left: sphereTree(nodes.slice(0, mid)), right: sphereTree(nodes.slice(mid)) };
    }

    function pointAgainstPiece(p, u, piece, R) {
      if (!piece.curve) return vangle(u, piece.start);
      if (piece.curve.geodesic) return vectorToArcKm(u, piece.curve) / R;
      return pointToLinearKm(p, piece.a, piece.b) / R;
    }

    function piecePairMinimum(a, b, best, tolerance) {
      const R = earthKm();
      best = Math.min(best, pointAgainstPiece(a.a, a.start, b, R));
      if (!a.curve && !b.curve) return best;
      if (a.curve) best = Math.min(best, pointAgainstPiece(a.b, a.end, b, R));
      if (b.curve) best = Math.min(best, pointAgainstPiece(b.a, b.start, a, R), pointAgainstPiece(b.b, b.end, a, R));
      if (!a.curve || !b.curve || (a.curve.geodesic && b.curve.geodesic) || (a.curve.parallel && b.curve.parallel)) return best;
      return refineEdgePair(a, b, best, tolerance);
    }

    /* Absolute numeric target for disjoint edge interiors, independent of the precision of
       the data and the error of the sphere. Endpoint/ring minimisation uses the analytic
       derivative above. */
    const EDGE_PAIR_TOL_KM = 1e-6;
    const DISTANCE_ACCURACY = Object.freeze({
      datum: 'sphere', line: 'great-circle', polygonBoundary: 'linear-in-degrees',
      edgeInteriorToleranceKm: EDGE_PAIR_TOL_KM,
    });

    function curvePiece(curve, lo, hi, start, end) {
      const width = hi - lo;
      return { curve, lo, hi, start, end, error: curve.acceleration * width * width / 8 };
    }

    function chordAngle(chord) { return 2 * Math.asin(Math.min(1, Math.max(0, chord / 2))); }

    /* Exact closest points on the two Euclidean chords. The constrained quadratic has
       its minimum on one of the four sides or at its one interior stationary point. */
    function chordPair(a, b) {
      const u = vlin(a.end, 1, a.start, -1), v = vlin(b.end, 1, b.start, -1);
      const r = vlin(a.start, 1, b.start, -1);
      const uu = vdot(u, u), vv = vdot(v, v), uv = vdot(u, v), ur = vdot(u, r), vr = vdot(v, r);
      const clamp = (n, d) => d ? Math.max(0, Math.min(1, n / d)) : 0;
      let best = Infinity, x = 0, y = 0;
      const visit = (s, t) => {
        const d = vlen(vlin(r, 1, vlin(u, s, v, -t), 1));
        if (d < best) { best = d; x = s; y = t; }
      };
      visit(0, clamp(vr, vv)); visit(1, clamp(vr + uv, vv));
      visit(clamp(-ur, uu), 0); visit(clamp(uv - ur, uu), 1);
      const axis = vcross(u, v), den = vdot(axis, axis);
      if (den > 0) {
        const x0 = vdot(vcross(v, r), axis) / den, y0 = vdot(vcross(u, r), axis) / den;
        if (x0 > 0 && x0 < 1 && y0 > 0 && y0 < 1) visit(x0, y0);
      }
      return { chord: best, x, y };
    }

    function edgePairLower(a, b, chord) {
      const error = a.error + b.error + 16 * Number.EPSILON;
      const ordinary = chordAngle(chord - error);
      if (chord <= Math.SQRT2) return ordinary;
      // Near antipodes the ordinary chord is indistinguishable from 2. The complementary
      // chord remains well conditioned. Its maximum along the two interpolants is at a corner.
      const sum = (u, v) => Math.hypot(u[0] + v[0], u[1] + v[1], u[2] + v[2]);
      const opposite = Math.max(sum(a.start, b.start), sum(a.start, b.end), sum(a.end, b.start), sum(a.end, b.end));
      return Math.max(ordinary, Math.PI - chordAngle(opposite + error));
    }

    /* A twice-differentiable unit-vector curve and its linear endpoint interpolant
       differ by at most max(|v''|)·width²/8. The chord/chord distance minus both
       deviations is thus a lower bound; evaluating the corresponding real points
       supplies an upper bound. Only boxes that can improve that bound subdivide. */
    function refineEdgePair(first, second, best, tolerance) {
      const stack = [[first, second]];
      while (stack.length && best > tolerance) {
        const [a, b] = stack.pop(), c = chordPair(a, b);
        const lower = edgePairLower(a, b, c.chord);
        if (lower >= best - tolerance) continue;
        const va = a.curve.at(a.lo + (a.hi - a.lo) * c.x).v;
        const vb = b.curve.at(b.lo + (b.hi - b.lo) * c.y).v;
        best = Math.min(best, vangle(va, vb));
        if (lower >= best - tolerance) continue;
        const p = a.error >= b.error ? a : b;
        const mid = (p.lo + p.hi) / 2;
        if (mid === p.lo || mid === p.hi) continue;
        const m = p.curve.at(mid).v;
        const left = curvePiece(p.curve, p.lo, mid, p.start, m);
        const right = curvePiece(p.curve, mid, p.hi, m, p.end);
        if (p === a) stack.push([right, b], [left, b]);
        else stack.push([a, right], [a, left]);
      }
      return best;
    }

    /* ── the predicates ───────────────────────────────────────────────────────────────────────── */

    /* ══ (gis-foundation-refine) THE PREDICATES ARE OGC's, AND THE BOUNDARY IS ASKED FOR BY NAME ══════
       MEASURED before this note, on box(0,0,10,10): a point on the WEST edge was `within` it and a
       point on the EAST edge was not, while `intersects` said both touch; box(10,0,20,10) — sharing
       the whole east edge — was `disjoint` from it, because the sweep line returns no area for an
       edge and that empty answer was the whole verdict. The predicates were inheriting the
       half-open parity above, which is an ASSIGNMENT rule, and reading it as a statement about the
       boundary. Now they are DE-9IM's, stated on the closed point sets:
         · intersects(a, b) ⇔ the closures share a point — touching counts, along an edge or at one
           position; disjoint = !intersects.
         · contains(a, b) ⇔ no point of b is in a's exterior AND some point of b's interior is in a's
           interior; within(a, b) = contains(b, a). So a position exactly on a's boundary is NOT
           within a, a polygon touching a from outside is not contained, and a line lying along a's
           boundary is not either (its interior meets only the boundary).
       ⚠ The boundary is FOUND (locate), never inferred from a parity, and it is found ON THE SPHERE'S
       terms: an edge the plane needs and the sphere does not have — the two meridian edges of a band
       stated −180 → 180, the seam cut between two halves of one shape, a cap's edge along the pole —
       has the region on both of its sides and is interior.
       ⚠ A container with no area answers false, as it did (a line containing its own vertex is not
       decided here). */
    /* ⚠ THE AREAL QUESTION CAN FAIL TOO (#R743). hasArea() answers false for a ring that wraps the
       world, which is not 「面ではない」 — it is 「この平面では答えられない」 — and the predicates
       below then measured its VERTICES and reported a verdict about a shape they had refused. */
    function arealR(g) {
      const m = toMulti(g);
      if (m === null) return NO('geometry-wraps-world');
      return { ok: true, areal: !!m.length };
    }

    /* The boundary of g's areal parts: every ring, unwrapped as toMulti reads it, closed. */
    const RING_STRANDS = new WeakMap();

    function ringStrands(g) {
      const m = toMulti(g);
      if (!m) return [];
      if (RING_STRANDS.has(m)) return RING_STRANDS.get(m);
      const out = [];
      for (const part of m) for (const r of part) out.push(closeRing(r));
      RING_STRANDS.set(m, out);
      return out;
    }

    /* Do two sets of strands share a point. One sweep (sweepBoxes — the prune is written once) over
       both sets' segments, with B also laid down one turn east and west wherever that copy can reach
       A's window: a strand written at +179 and one written at −179 meet where they meet on the
       sphere. ⚠ A meeting is segmentsCross's — generous on purpose: a shared vertex, a collinear
       overlap and a T-junction all touch. A one-position strand is a segment of length 0. */
    function strandsMeet(A, B) {
      const ra = lonRange(A), rb = lonRange(B);
      if (!ra || !rb) return false;
      const k0 = Math.ceil((ra[0] - rb[1] - SAME_EPS) / 360), k1 = Math.floor((ra[1] - rb[0] + SAME_EPS) / 360);
      const segs = [];
      const lay = (strands, side, dx) => {
        for (const s of strands) {
          for (let i = 0; i < Math.max(1, s.length - 1); i++) {
            const a = [s[i][0] + dx, s[i][1]], b = (s.length > 1) ? [s[i + 1][0] + dx, s[i + 1][1]] : a;
            segs.push({ side: side, a: a, b: b, x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]) });
          }
        }
      };
      lay(A, 0, 0);
      for (let k = k0; k <= k1; k++) lay(B, 1, 360 * k);
      let hit = false;
      sweepBoxes(segs, (s, t) => {
        if (s.side === t.side) return true;
        if (!segmentsCross(s.a, s.b, t.a, t.b)) return true;
        hit = true;
        return false;
      });
      return hit;
    }

    /* Each part of an areal geometry put in `ref`'s window — and, for a part a whole turn wide (a band,
       a cap), once more a turn either side: its ground is on both sides of the seam, and a position at
       180 has to see both. alignTo leaves any narrower part within half a turn of `ref`, where a copy
       a turn away cannot reach it. Whole-turn copies of one part are disjoint in the plane, so parity
       is unchanged. */
    const PART_WINDOWS = new WeakMap();

    function partWindow(part) {
      let data = PART_WINDOWS.get(part);
      if (!data) {
        const span = lonRange(part);
        data = { span, copies: new Map([[0, part]]) };
        PART_WINDOWS.set(part, data);
      }
      return data;
    }

    function windowCopies(multi, ref) {
      const out = [], r = lonRange(ref);
      if (!r) return out;
      for (const part of multi) {
        const { span, copies } = partWindow(part);
        if (!span) continue;
        const center = (r[0] + r[1] - span[0] - span[1]) / 2;
        const k = Math.round(center / 360);
        const copy = (turn) => {
          if (Math.abs(turn) > 1) return shiftLng(part, turn * 360);
          if (!copies.has(turn)) copies.set(turn, shiftLng(part, turn * 360));
          return copies.get(turn);
        };
        out.push(copy(k));
        if (span[1] - span[0] > SEAM_STEP) out.push(copy(k + 1), copy(k - 1));
      }
      return out;
    }

    /* Is a position on the boundary of an areal geometry — on an edge the sphere has (not one along a
       pole). The direct walk, for the commonest question (a point against a zone); locate() answers
       whether such an edge is cancelled by ground on its other side. */
    function onAreaEdge(p, multi) {
      const [x, y] = p, t = SAME_EPS;
      const awayFromEdge = (a, b) => (Math.abs(a[1]) >= 90 && Math.abs(b[1]) >= 90) || !onSegment(a, b, p);
      for (const part of windowCopies(multi, [[[x, y]]])) for (const ring of part) {
        if (!eachRingEdge(ring, x - t, y - t, x + t, y + t, awayFromEdge)) return true;
      }
      return false;
    }

    function segDistDeg(p, a, b) {
      const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
      const t = (l2 > 0) ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0;
      return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dy * t));
    }

    /* Where a position stands relative to an areal geometry: 'interior', 'boundary' or 'exterior' —
       the three answers DE-9IM is built from.
       ⚠ NOT A PARITY WITH A TOLERANCE. A position on no edge is decided by pointInGeometry (exact
       there: no tie). A position ON edges is decided by LOOKING AROUND IT: the edges through it cut
       its neighbourhood into sectors, and each sector is probed at half the distance to the nearest
       edge that does not pass through it — so the probe is in that sector's ground and on no edge.
       Every sector inside ⇒ interior (the seam cut between two halves of one shape, the two meridian
       edges of a band); some ⇒ boundary; none ⇒ exterior. */
    function locate(p, g) {
      const multi = toMulti(g);
      if (!multi || !multi.length || !isPos(p)) return 'exterior';
      if (p[1] >= 90 || p[1] <= -90) return locatePole(p, g, multi);
      const parts = windowCopies(multi, [[[p[0], p[1]]]]);
      const dirs = [];
      let reach = Infinity;
      const [x, y] = p, t = SAME_EPS;
      for (const part of parts) for (const ring of part) {
        eachRingEdge(ring, x - t, y - t, x + t, y + t, (a, b) => {
          if (same(a, b) || !onSegment(a, b, p)) return;
          for (const e of [a, b]) {
            if (same(e, p)) continue;
            dirs.push(Math.atan2(e[1] - p[1], e[0] - p[0]));
            reach = Math.min(reach, Math.hypot(e[0] - p[0], e[1] - p[1]));
          }
        });
      }
      /* on no edge: the parity is exact (whole-turn copies are disjoint, so this is pointInGeometry) */
      if (!dirs.length) return inParts(p[0], p[1], parts) ? 'interior' : 'exterior';
      for (const part of parts) for (const ring of part) {
        for (let i = 0, n = ring.length; i < n; i++) {
          const a = ring[i], b = ring[(i + 1) % n];
          if (!same(a, b) && !onSegment(a, b, p)) reach = Math.min(reach, segDistDeg(p, a, b));
        }
      }
      if (!(reach > 0 && isFinite(reach))) return 'boundary';
      dirs.sort((x, y) => x - y);
      const rho = reach / 2;
      let sectors = 0, inside = 0;
      for (let i = 0; i < dirs.length; i++) {
        const lo = dirs[i], hi = (i + 1 < dirs.length) ? dirs[i + 1] : dirs[0] + 2 * Math.PI;
        if (!(hi - lo > 0)) continue;
        const m = (lo + hi) / 2;
        sectors++;
        if (inParts(p[0] + rho * Math.cos(m), p[1] + rho * Math.sin(m), parts)) inside++;
      }
      if (!sectors) return 'boundary';
      return (inside === sectors) ? 'interior' : (inside ? 'boundary' : 'exterior');
    }

    /* The pole is a LINE in the plane, so its neighbourhood is read along that line: whether
       (λ, ±90 nudged toward the equator) is inside changes only at the longitudes where a ring has a
       vertex on the pole. Between each two of those one longitude is asked. A ring with a vertex on
       the pole puts the pole in the closure; it is interior only if every stretch is inside (a cap),
       and a boundary if some is not (a sector of a pie, a triangle with a vertex there). */
    function locatePole(p, g, multi) {
      const lat = (p[1] > 0) ? 90 : -90;
      const breaks = [];
      for (const part of multi) for (const ring of part) for (const v of ring) {
        if (Math.abs(v[1] - lat) <= SAME_EPS) breaks.push(((v[0] % 360) + 360) % 360);
      }
      if (!breaks.length) return pointInGeometry([p[0], lat], g) ? 'interior' : 'exterior';
      breaks.sort((x, y) => x - y);
      let sectors = 0, inside = 0;
      for (let i = 0; i < breaks.length; i++) {
        const lo = breaks[i], hi = (i + 1 < breaks.length) ? breaks[i + 1] : breaks[0] + 360;
        if (!(hi - lo > SAME_EPS)) continue;
        sectors++;
        let m = (lo + hi) / 2; while (m > 180) m -= 360;
        if (pointInGeometry([m, lat], g)) inside++;
      }
      return (sectors && inside === sectors) ? 'interior' : 'boundary';
    }

    /* ══ (gis-scale) THE FACE A SHAPE'S BOX LIES IN — a decision the sweep line need not be asked ═══════
       contains / within / intersects of a shape against an AREA are answered by polygon-clipping (a difference
       or an intersection), which costs about a millisecond per pair however plain the pair is. MEASURED
       (scripts/gis-scale-bench.mjs bufferJoin, 2026-11-20): 20,000 buffered points joined to 80 cells spent most
       of the main thread in the sweep, and almost every pair was the plainest one there is — a 65-gon
       lying wholly inside one cell.
       THE FACT: when no edge of the area's boundary touches the BOX of g, the box (a connected set) lies in ONE
       face of the plane cut by those edges, so g — which lies in its box — is entirely interior or entirely
       exterior, and ONE of its positions says which (the parity rule is exact where no edge is near).
       ⚠ IT DECIDES ONLY WHERE THAT IS A PROOF, and says null (= ask the sweep, as before) everywhere else:
         · a box any edge reaches, within MARGIN (≫ SAME_EPS, so no tolerance of the sweep is in play)
         · a seam: the area or g outside [−180,180]×[−90,90] shrunk by MARGIN, or g a half-turn wide (so
           unwrapWalk cannot have read it differently from its raw longitudes), or a pole
         · anything that is not plain positions (a GeometryCollection, a non-number)
       ⚠ IT IS NOT A SECOND RULE. It never answers 'boundary' and never reads a tolerance; it can only agree with
       the sweep, and the check tests that (the same pairs asked with it off must give the same verdicts). */
    const FACE_MARGIN = 1e-7;
    const FACE = (typeof WeakMap === 'function') ? new WeakMap() : null;
    function faceInfo(multi) {
      let f = FACE && FACE.get(multi);
      if (f !== undefined) return f;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, n = 0;
      for (const part of multi) for (const ring of part) for (const v of ring) { n++; if (v[0] < x0) x0 = v[0]; if (v[0] > x1) x1 = v[0]; if (v[1] < y0) y0 = v[1]; if (v[1] > y1) y1 = v[1]; }
      const ok = n > 0 && x0 >= -180 + FACE_MARGIN && x1 <= 180 - FACE_MARGIN && y0 >= -90 + FACE_MARGIN && y1 <= 90 - FACE_MARGIN;
      f = ok ? { x0: x0, x1: x1, y0: y0, y1: y1 } : null;
      if (FACE) FACE.set(multi, f);
      return f;
    }
    /* the box of g's raw positions, or null when g is not plain positions inside the safe range */
    const PLAIN_BOX = new WeakMap();

    function plainBox(g) {
      if (!g || typeof g !== 'object') return null;
      if (PLAIN_BOX.has(g)) return PLAIN_BOX.get(g);
      const b = plainBoxRaw(g);
      PLAIN_BOX.set(g, b);
      return b;
    }

    function plainBoxRaw(g) {
      if (!Array.isArray(g.coordinates)) return null;
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, first = null, bad = false;
      const samples = [];
      const take = (pos) => {
        const x = pos[0], y = pos[1];
        if (typeof x !== 'number' || typeof y !== 'number' || !isFinite(x) || !isFinite(y)) { bad = true; return; }
        if (!first) first = [x, y];
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      };
      /* up to 8 positions spread along each run of positions — a ring's first 8 would all sit on one side of it */
      const walk = (c) => {
        if (bad) return;
        if (typeof c[0] === 'number') { take(c); samples.push(c); return; }
        if (Array.isArray(c[0]) && typeof c[0][0] === 'number') {
          for (let i = 0; i < c.length; i++) { if (!Array.isArray(c[i])) { bad = true; return; } take(c[i]); }
          for (let k = 0; k < 8 && k < c.length; k++) samples.push(c[Math.floor(k * c.length / Math.min(8, c.length))]);
          return;
        }
        for (let i = 0; i < c.length; i++) { if (!Array.isArray(c[i])) { bad = true; return; } walk(c[i]); }
      };
      walk(g.coordinates);
      if (bad || !first) return null;
      if (g.type === 'LineString' || g.type === 'MultiLineString') {
        const b = bbox(g);
        if (!b || b[0] > b[2]) return null;
        [x0, y0, x1, y1] = b;
      }
      if (!(x0 >= -180 + FACE_MARGIN && x1 <= 180 - FACE_MARGIN && y0 >= -90 + FACE_MARGIN && y1 <= 90 - FACE_MARGIN && x1 - x0 < 180)) return null;
      return { x0: x0, x1: x1, y0: y0, y1: y1, at: first, samples: samples };
    }
    /* does segment a→b touch the closed rectangle r (already grown by the margin)? A miss is only claimed when both
       ends are beyond the same side, or the four corners are all strictly on one side of the line. */
    function segTouchesBox(ax, ay, bx, by, r) {
      if ((ax < r.x0 && bx < r.x0) || (ax > r.x1 && bx > r.x1) || (ay < r.y0 && by < r.y0) || (ay > r.y1 && by > r.y1)) return false;
      const dx = bx - ax, dy = by - ay;
      const s0 = dx * (r.y0 - ay) - dy * (r.x0 - ax), s1 = dx * (r.y0 - ay) - dy * (r.x1 - ax);
      const s2 = dx * (r.y1 - ay) - dy * (r.x0 - ax), s3 = dx * (r.y1 - ay) - dy * (r.x1 - ax);
      if (s0 > 0 && s1 > 0 && s2 > 0 && s3 > 0) return false;
      if (s0 < 0 && s1 < 0 && s2 < 0 && s3 < 0) return false;
      return true;
    }
    /* 'interior' | 'exterior' of the AREA `area` for the whole of g, or null (ask the sweep) */
    function faceOf(area, g) {
      const multi = toMulti(area);
      if (!multi || !multi.length) return null;
      const zb = faceInfo(multi); if (!zb) return null;
      const gb = plainBox(g); if (!gb) return null;
      const r = { x0: gb.x0 - FACE_MARGIN, x1: gb.x1 + FACE_MARGIN, y0: gb.y0 - FACE_MARGIN, y1: gb.y1 + FACE_MARGIN };
      if (r.x1 < zb.x0 || r.x0 > zb.x1 || r.y1 < zb.y0 || r.y0 > zb.y1) return 'exterior';
      for (const part of multi) for (const ring of part) {
        if (!eachRingEdge(ring, r.x0, r.y0, r.x1, r.y1,
          (a, b) => !segTouchesBox(a[0], a[1], b[0], b[1], r))) return reach(multi, gb);
      }
      return inParts(gb.at[0], gb.at[1], multi) ? 'interior' : 'exterior';
    }
    /* A box an edge reaches decides nothing about the whole of g — but ONE position of g that is clear of every edge
       (by more than the margin) is a fact about that position: it is interior or exterior of the area by the parity
       rule, exactly. 'some' says which of the two were found, so the caller takes only what its predicate can use:
       contains(area, g) is false if any point of g is exterior; intersects is true if any point of g is interior.
       ⚠ A position within the margin of an edge is skipped, never classified. */
    function reach(multi, gb) {
      let inside = false, outside = false;
      for (const q of gb.samples) {
        const px = q[0], py = q[1];
        const m = FACE_MARGIN;
        const away = (a, b) => segDistDeg(q, a, b) > m;
        let near = false;
        for (const part of multi) for (const ring of part) {
          if (!eachRingEdge(ring, px - m, py - m, px + m, py + m, away)) { near = true; break; }
        }
        if (near) continue;
        if (inParts(px, py, multi)) inside = true; else outside = true;
        if (inside && outside) break;
      }
      return { some: true, inside: inside, outside: outside };
    }
    /* the switch the check turns off to compare against the sweep; nothing in the product sets it */
    function faceOn() { try { return !(typeof globalThis !== 'undefined' && globalThis.IntMapGisNoFace); } catch (_) { return true; } }

    function intersectsR(a, b) {
      if (!a || !b) return NO('missing-geometry');
      const ra = arealR(a); if (!ra.ok) return ra;
      const rb = arealR(b); if (!rb.ok) return rb;
      const A = lineEdges(a), B = lineEdges(b);
      if (!A || !B) return NO('edge-antipodal');
      if (faceOn() && available()) {
        const fa = ra.areal ? faceOf(a, b) : null;
        if (fa === 'interior' || (fa && fa.inside)) return OKV(true);
        if (fa === 'exterior') return OKV(false);
        const fb = rb.areal ? faceOf(b, a) : null;
        if (fb === 'interior' || (fb && fb.inside)) return OKV(true);
        if (fb === 'exterior') return OKV(false);
      }
      for (const p of A.isolated) {
        for (const q of B.isolated) if (sameDirection(vecOf(p), vecOf(q))) return OKV(true);
        for (const arc of B.arcs) if (vectorOnArc(vecOf(p), arc)) return OKV(true);
      }
      for (const q of B.isolated) for (const arc of A.arcs) if (vectorOnArc(vecOf(q), arc)) return OKV(true);
      for (const arca of A.arcs) for (const arcb of B.arcs) if (arcsMeet(arca, arcb)) return OKV(true);
      if (rb.areal && partsTouchArea(A, b)) return OKV(true);
      if (ra.areal && partsTouchArea(B, a)) return OKV(true);
      if (ra.areal && rb.areal) {
        /* The sweep line answers 「do the interiors (or one inside the other) share ground」; an edge
           or a corner shared with no area between is the boundaries meeting, which it returns empty. */
        const r = boolOpR('intersection', a, b);
        if (!r.ok) return r;
        if (r.geometry) return OKV(true);
        return OKV(strandsMeet(ringStrands(a), ringStrands(b)));
      }
      return OKV(false);
    }

    function containsR(a, b) {
      if (!a || !b) return NO('missing-geometry');
      const ra = arealR(a); if (!ra.ok) return ra;
      if (!ra.areal) return OKV(false);
      const B = lineEdges(b);
      if (!B) return NO('edge-antipodal');
      /* (gis-scale) before arealR(b): a shape the fast path accepts is a half-turn wide in plain range, which cannot wrap the world, so the refusal arealR(b) would give cannot apply */
      if (faceOn() && available()) {
        const fc = faceOf(a, b);
        if (fc === 'interior') return OKV(true);
        if (fc === 'exterior' || (fc && fc.outside)) return OKV(false);
      }
      const rb = arealR(b); if (!rb.ok) return rb;
      let shared = false;
      if (rb.areal) {
        /* 「what of b is outside a」 is exact for the sweep line; an areal b with nothing outside has
           its interior inside a's interior. */
        const r = boolOpR('difference', b, a);
        if (!r.ok) return r;
        if (r.geometry) return OKV(false);
        shared = true;
      }
      for (const p of B.isolated) {
        const at = locate(p, a);
        if (at === 'exterior') return OKV(false);
        if (at === 'interior') shared = true;
      }
      for (const arc of B.arcs) {
        const at = arcAgainstArea(arc, a);
        if (at === 'exterior') return OKV(false);
        if (at === 'interior') shared = true;
      }
      return OKV(shared);
    }

    function withinR(a, b) { return containsR(b, a); }
    /* ⚠ THE NEGATION CARRIES THE REFUSAL (#R743). `!intersects(a,b)` turned every failure into the
       assertion 「離れている」, which is the one answer a failed computation most resembles. */
    function disjointR(a, b) { const r = intersectsR(a, b); return r.ok ? OKV(!r.value) : r; }

    /* The plain names keep their old shape — a refusal reads as false — over the one rule above. */
    function intersects(a, b) { const r = intersectsR(a, b); return !!(r.ok && r.value); }
    function contains(a, b) { const r = containsR(a, b); return !!(r.ok && r.value); }
    function within(a, b) { return contains(b, a); }
    function disjoint(a, b) { const r = intersectsR(a, b); return r.ok ? !r.value : true; }

    /* ── vectors on the unit sphere — the buffer's edges, and the centroid and hull below ────────── */

    function vecOf(p) { const la = p[1] * D2R, lo = p[0] * D2R, c = Math.cos(la); return [c * Math.cos(lo), c * Math.sin(lo), Math.sin(la)]; }
    function vdot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
    function vcross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
    function vlin(a, sa, b, sb) { return [a[0] * sa + b[0] * sb, a[1] * sa + b[1] * sb, a[2] * sa + b[2] * sb]; }
    function vlen(a) { return Math.hypot(a[0], a[1], a[2]); }
    function vunit(a) { const n = vlen(a); return (n > 0 && isFinite(n)) ? [a[0] / n, a[1] / n, a[2] / n] : null; }
    function vangle(a, b) { return Math.atan2(vlen(vcross(a, b)), vdot(a, b)); }
    /* Below this angle (radians) from the axis a vector IS the pole, and two directions are one:
       SAME_EPS — the width at which two positions are the same position — said in radians. */
    const AXIS_EPS = SAME_EPS * D2R;
    /* A vector as [lon, lat], its longitude put within half a turn of `lonRef` when one is given.
       ⚠ On the axis there is no longitude to read (atan2(0,0) is rounding), so the pole is written at
       the longitude it was asked about. */
    function posOf(v, lonRef) {
      const h = Math.hypot(v[0], v[1]);
      if (h <= AXIS_EPS * vlen(v)) return [(lonRef == null) ? 0 : lonRef, (v[2] > 0) ? 90 : -90];
      let lon = Math.atan2(v[1], v[0]) / D2R;
      if (lonRef != null) { while (lon - lonRef > 180) lon -= 360; while (lonRef - lon > 180) lon += 360; }
      return [lon, Math.atan2(v[2], h) / D2R];
    }
    /* The angle from v to the nearer pole. */
    function arcParameter(v, arc) {
      return Math.atan2(vdot(v, arc.tangent), vdot(v, arc.origin));
    }

    function onArc(t, arc) { return t >= -AXIS_EPS && t <= arc.angle + AXIS_EPS; }

    function pointToArcKm(p, arc) { return vectorToArcKm(vecOf(p), arc); }

    function vectorToArcKm(u, arc) {
      const t = arcParameter(u, arc), R = earthKm();
      if (onArc(t, arc)) {
        const v = arc.at(Math.max(0, Math.min(1, t / arc.angle))).v;
        return R * vangle(u, v);
      }
      return R * Math.min(vangle(u, arc.origin), vangle(u, arc.end));
    }

    const LINE_EDGES = new WeakMap();

    function lineEdges(g) {
      if (LINE_EDGES.has(g)) return LINE_EDGES.get(g);
      const edges = buildLineEdges(g);
      if (g && typeof g === 'object') LINE_EDGES.set(g, edges);
      return edges;
    }

    function buildLineEdges(g) {
      const arcs = [], isolated = pointsOf(g).slice();
      for (const line of linesOf(g)) {
        let hasArc = false;
        for (let i = 1; i < line.length; i++) {
          const arc = edgeCurve(line[i - 1], line[i], 'gc');
          if (arc.antipodal) return null;
          if (arc.degenerate) continue;
          arcs.push(arc); hasArc = true;
        }
        if (!hasArc && line.length) isolated.push(line[0]);
      }
      return { arcs, isolated };
    }

    function sameDirection(a, b) { return vangle(a, b) <= AXIS_EPS; }

    function vectorOnArc(v, arc) {
      return Math.abs(vdot(v, arc.normal)) <= AXIS_EPS && onArc(arcParameter(v, arc), arc);
    }

    function arcsMeet(a, b) {
      const axis = vcross(a.normal, b.normal);
      if (vlen(axis) <= AXIS_EPS) {
        return vectorOnArc(a.origin, b) || vectorOnArc(a.end, b)
          || vectorOnArc(b.origin, a) || vectorOnArc(b.end, a);
      }
      const opposite = axis.map(x => -x);
      return (onArc(arcParameter(axis, a), a) && onArc(arcParameter(axis, b), b))
        || (onArc(arcParameter(opposite, a), a) && onArc(arcParameter(opposite, b), b));
    }

    /* The intersection of a great-circle arc and a coordinate-linear ring edge is a zero
       of n·v(t), where n is the arc's normal. Bound the second derivative to isolate
       every zero, including tangencies, and intersect with the finite arc only at the end. */
    function arcRingCuts(arc, a, b, take) {
      const nx = arc.normal[0], ny = arc.normal[1], nz = arc.normal[2];
      const h = Math.hypot(nx, ny), z = a[1] * D2R, d = a[0] * D2R - Math.atan2(ny, nx);
      const x = (b[0] - a[0]) * D2R, y = (b[1] - a[1]) * D2R;
      const value = (t) => nz * Math.sin(z + y * t) + h * Math.cos(z + y * t) * Math.cos(d + x * t);
      const slope = (t) => {
        const lat = z + y * t, lon = d + x * t;
        return y * (nz * Math.cos(lat) - h * Math.sin(lat) * Math.cos(lon)) - x * h * Math.cos(lat) * Math.sin(lon);
      };
      const root = (t) => {
        const v = vecOf([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
        const at = arcParameter(v, arc);
        return !onArc(at, arc) || take(Math.max(0, Math.min(1, at / arc.angle))) !== false;
      };
      // An edge entirely on the arc's circle can only follow a parallel (the equator or
      // a point at a pole) or a meridian. Include the overlap endpoints in either direction.
      const equator = !y && h <= AXIS_EPS && Math.abs(z) <= AXIS_EPS;
      const pole = !y && Math.abs(Math.cos(z)) <= AXIS_EPS && Math.abs(nz) <= AXIS_EPS;
      const meridian = !x && Math.abs(nz) <= AXIS_EPS && Math.abs(Math.cos(d)) <= AXIS_EPS;
      if (equator || pole || meridian) {
        if (!root(0) || !root(1)) return false;
        const mid = (a[0] + b[0]) / 2;
        if (onSegment(a, b, posOf(arc.origin, mid)) && take(0) === false) return false;
        if (onSegment(a, b, posOf(arc.end, mid)) && take(1) === false) return false;
        return true;
      }
      const second = Math.abs(nz) * y * y + h * (x * x + y * y);
      const tTol = AXIS_EPS / Math.hypot(x, y);
      const stack = [[0, 1, value(0), value(1)]];
      while (stack.length) {
        let [lo, hi, left, right] = stack.pop();
        const mid = (lo + hi) / 2, radius = mid - lo;
        const gradient = slope(mid), spread = second * radius;
        if (Math.abs(gradient) > spread) {
          if (Math.abs(left) <= AXIS_EPS && !root(lo)) return false;
          if (Math.abs(right) <= AXIS_EPS && !root(hi)) return false;
          if (Math.sign(left) === Math.sign(right)) continue;
          while (hi - lo > tTol && (lo + hi) / 2 !== lo && (lo + hi) / 2 !== hi) {
            const t = (lo + hi) / 2, v = value(t);
            if (Math.sign(v) === Math.sign(left)) { lo = t; left = v; } else hi = t;
          }
          if (!root((lo + hi) / 2)) return false;
          continue;
        }
        const val = value(mid), change = (Math.abs(gradient) + spread / 2) * radius;
        if (Math.abs(val) > change + AXIS_EPS) continue;
        if (radius <= tTol || change <= AXIS_EPS) {
          if (!root(mid)) return false;
        } else stack.push([lo, mid, left, val], [mid, hi, val, right]);
      }
      return true;
    }

    function scanArcBoundary(arc, g, take) {
      for (const ring of ringStrands(g)) for (let i = 1; i < ring.length; i++) {
        const a = ring[i - 1], b = ring[i];
        if (!same(a, b) && !arcRingCuts(arc, a, b, take)) return false;
      }
      return true;
    }

    function partsTouchArea(parts, g) {
      const m = toMulti(g);
      const touches = (p) => {
        if (pointInGeometry(p, g)) return true;
        return Math.abs(p[1]) >= 90 ? locate(p, g) !== 'exterior' : onAreaEdge(p, m);
      };
      for (const p of parts.isolated) if (touches(p)) return true;
      for (const arc of parts.arcs) {
        if (touches(arc.a) || touches(arc.b) || !scanArcBoundary(arc, g, () => false)) return true;
      }
      return false;
    }

    function arcAgainstArea(arc, g) {
      let shared = false;
      for (const p of [arc.a, arc.b]) {
        const at = locate(p, g);
        if (at === 'exterior') return 'exterior';
      }
      const ts = [0, 1];
      scanArcBoundary(arc, g, (t) => ts.push(t));
      ts.sort((a, b) => a - b);
      for (let i = 1; i < ts.length; i++) {
        if ((ts[i] - ts[i - 1]) * arc.angle <= AXIS_EPS) continue;
        const at = locate(posOf(arc.at((ts[i] + ts[i - 1]) / 2).v), g);
        if (at === 'exterior') return at;
        if (at === 'interior') shared = true;
      }
      return shared ? 'interior' : 'boundary';
    }

    const DISTANCE_PARTS = new WeakMap();

    function distanceParts(g) {
      if (DISTANCE_PARTS.has(g)) return DISTANCE_PARTS.get(g);
      const { arcs, isolated } = lineEdges(g);
      const pieces = arcs.map(arc => ({ ...curvePiece(arc, 0, 1, arc.origin, arc.end), a: arc.a, b: arc.b }));
      let hasLinear = false;
      for (const ring of ringStrands(g)) for (let i = 1; i < ring.length; i++) {
        const a = ring[i - 1], b = ring[i];
        const isGeodesic = a[0] === b[0] || (a[1] === 0 && b[1] === 0 && Math.abs(b[0] - a[0]) <= 180);
        const gc = isGeodesic ? edgeCurve(a, b, 'gc') : null;
        if (gc && gc.degenerate) continue;
        const curve = gc && !gc.antipodal ? gc : edgeCurve(a, b, 'linear');
        if (curve.degenerate) continue;
        if (!curve.geodesic) hasLinear = true;
        pieces.push({ ...curvePiece(curve, 0, 1, vecOf(a), vecOf(b)), a, b });
      }
      const node = (piece) => ({
        lo: piece.start.map((v, i) => Math.min(v, piece.end[i]) - piece.error),
        hi: piece.start.map((v, i) => Math.max(v, piece.end[i]) + piece.error),
        piece,
      });
      const nodes = pieces.map(node);
      for (const p of isolated) {
        const v = vecOf(p);
        nodes.push(node({ a: p, start: v, end: v, error: 0 }));
      }
      const first = nodes.length ? nodes[0].piece.start : null;
      const parts = { pieces, first, hasLinear, tree: nodes.length ? sphereTree(nodes) : null };
      if (g && typeof g === 'object') DISTANCE_PARTS.set(g, parts);
      return parts;
    }

    function poleAngle(v) { return Math.atan2(Math.hypot(v[0], v[1]), Math.abs(v[2])); }

    /* ── the buffer ───────────────────────────────────────────────────────────────────────────── */

    /* ══ (gis-foundation-refine) WHICH CURVE AN EDGE IS, FOR THE BUFFER ════════════════════════════
       A buffer is the set of points within r of the shape, so it is only defined once 「the shape」
       between two positions is. docs/GIS-CORE.md §2.4 already answers that per quantity, and the
       buffer takes the same answers rather than a third:
         · an edge of a LINE is a great-circle arc — the curve js/gis-ops.js lengthKm measures, so the
           kilometres a reader is told a road has are the kilometres its buffer is built around;
         · an edge of a RING is straight in lon/lat — the curve the sweep line, pointInGeometry and
           every predicate read, so an outward buffer's sleeve hugs the very edge of the body it is
           unioned with (a great-circle sleeve round box(0,60,90,70)'s top edge would leave a gap
           four degrees wide between the body and its own buffer).
       MEASURED before this note: segmentQuad offset BOTH ends of an edge on the bearing at its START.
       Along a long or high-latitude edge the bearing turns — [0,89]→[180,89] leaves northward and
       arrives southward over the pole — so the far end was pushed the wrong way and the quad was a
       twisted bow-tie: a 20 km buffer of that 222 km arc came back 2,497 km² where the capsule is
       10,152. Now every point of the edge is offset on ITS OWN normal (vectors, so the pole has one),
       and an edge is cut wherever a chord between two offset points would stray from the offset
       curve by more than the disks already do (r·(1−cos(π/steps)) — the stated inscribed error).
       ⚠ NEAR A POLE the offset curve passes over the pole or folds back on itself, and no strip of
       quads can be drawn in the plane. Where the pole is within reach of a stretch, that stretch is
       covered by disks spaced so that the scallops between them stay inside the same error, and a
       disk holding a pole is a CAP (below). */
    const BUFFER_MAX_DEPTH = 16;     /* a runaway guard on halving one edge (65,536 pieces), not a quality knob */

    /* One edge as a curve on the sphere: at(t) → { v: the point, left: the unit normal to its left }. */
    function edgeCurve(a, b, kind) {
      if (kind === 'gc') {
        const va = vecOf(a), vb = vecOf(b), w = vangle(va, vb);
        if (!(w > AXIS_EPS)) return { degenerate: true };
        const nrm = vunit(vcross(va, vb));
        if (!nrm || Math.PI - w <= AXIS_EPS) return { antipodal: true };
        const ua = vcross(nrm, va);
        return { a, b, origin: va, end: vb, tangent: ua, normal: nrm, angle: w, geodesic: true, acceleration: w * w,
          at: (t) => ({ v: vlin(va, Math.cos(t * w), ua, Math.sin(t * w)), left: nrm }), span: (t0, t1) => (t1 - t0) * w };
      }
      const dl = (b[0] - a[0]) * D2R, dp = (b[1] - a[1]) * D2R;
      if (Math.abs(dl) <= AXIS_EPS && Math.abs(dp) <= AXIS_EPS) return { degenerate: true };
      const latAt = (t) => (a[1] + (b[1] - a[1]) * t) * D2R;
      return {
        acceleration: (Math.abs(dl) + Math.abs(dp)) ** 2, parallel: dp === 0,
        at: (t) => {
          const lo = (a[0] + (b[0] - a[0]) * t) * D2R, la = latAt(t);
          const cl = Math.cos(la), sl = Math.sin(la), co = Math.cos(lo), so = Math.sin(lo);
          const v = [cl * co, cl * so, sl];
          const T = [-cl * so * dl - sl * co * dp, cl * co * dl - sl * so * dp, cl * dp];
          return { v: v, left: vunit(vcross(v, T)) };
        },
        /* an upper bound on the length of [t0,t1]: the latitude nearest the equator bounds cos φ */
        span: (t0, t1) => { const l0 = latAt(t0), l1 = latAt(t1); const c = (l0 * l1 <= 0) ? 1 : Math.max(Math.cos(l0), Math.cos(l1)); return (t1 - t0) * Math.hypot(dl * c, dp); },
      };
    }

    /* The sleeve of one edge: hexagons [L0, L1, P1, R1, R0, P0] where the pole is out of reach, disk
       centres where it is not. Consecutive pieces share their end chords exactly (the same point
       object, offset by the same normal), so the union has no seam between them. */
    function edgeSleeve(curve, delta, R, tolKm, dMaxKm, hexes, diskAt) {
      const off = (P, s) => vlin(P.v, Math.cos(delta), P.left, s * Math.sin(delta));
      const chordKm = (u, w, m) => { const pu = posOf(u), pw = posOf(w, pu[0]); return vangle(vecOf([(pu[0] + pw[0]) / 2, (pu[1] + pw[1]) / 2]), m) * R; };
      const stack = [[0, curve.at(0), 1, curve.at(1), 0]];
      while (stack.length) {
        const [t0, P0, t1, P1, depth] = stack.pop();
        const len = curve.span(t0, t1);
        const tm = (t0 + t1) / 2;
        const deeper = (Pm) => { stack.push([t0, P0, tm, Pm, depth + 1], [tm, Pm, t1, P1, depth + 1]); };
        if (!P0.left || !P1.left || Math.min(poleAngle(P0.v), poleAngle(P1.v)) - len <= delta) {
          if (len * R <= dMaxKm || depth >= BUFFER_MAX_DEPTH) { diskAt.add(P0); diskAt.add(P1); } else deeper(curve.at(tm));
          continue;
        }
        const L0 = off(P0, 1), L1 = off(P1, 1), R0 = off(P0, -1), R1 = off(P1, -1);
        const Pm = curve.at(tm);
        if (depth < BUFFER_MAX_DEPTH && len * R > tolKm && Pm.left
          && Math.max(chordKm(L0, L1, off(Pm, 1)), chordKm(R0, R1, off(Pm, -1))) > tolKm) { deeper(Pm); continue; }
        const ring = [];
        let ref = null;
        for (const v of [L0, L1, P1.v, R1, R0, P0.v]) { const p = posOf(v, ref); ring.push(p); ref = p[0]; }
        hexes.push(ring);
      }
    }

    /* The union of many small overlapping pieces, as a tree of unions over consecutive runs of them.
       ⚠ A PERFORMANCE CHOICE AND NOTHING ELSE — union is associative, so the answer is the same set.
       MEASURED (node, a 2,000-vertex ring buffered 5 km: 4,001 pieces, 140,064 vertices): the sweep
       line took 26.7 s over all of them in one call and 1.8 s as a tree of 16 — every piece here
       overlaps its neighbours, and one sweep over all of them pays for every overlap at once. The
       pieces arrive in the order they were laid along their edges, so a run is a stretch of sleeve.
       The fan-in only sets the cost; any value answers the same. */
    const UNION_FAN_IN = 16;
    function unionTree(list) {
      if (!list.length) return null;
      let level = list;
      do {
        const next = [];
        for (let i = 0; i < level.length; i += UNION_FAN_IN) {
          const r = PC.union.apply(PC, level.slice(i, i + UNION_FAN_IN));
          if (Array.isArray(r) && r.length) next.push(r);
        }
        level = next;
      } while (level.length > 1);
      return level[0] || null;
    }

    /* The Minkowski sum of a geometry with a disk of `km`, as ONE union. A negative km is the
       inward buffer of an areal shape — the same sum taken off the boundary — and is refused for
       anything without an interior to eat into, because 「点を −5 km 太らせる」 has no meaning. */
    function bufferKm(g, km, steps) { return bufferKmR(g, km, steps).geometry; }

    /* ⚠ NINE REASONS USED TO SHARE ONE null HERE — no clipper, no geodesy, a radius that is not a
       number, a shape with no positions, a sleeve the clipper threw on, a ring that wraps the
       world, an inward buffer asked of something with no interior, a sweep that answered nothing,
       and a final union that threw. js/gis-ops.js names the seventh (`inward-buffer-needs-area`)
       before it calls; the other eight had no name anywhere (#R743).
       ⚠ (gis-foundation-refine) A DISK THAT HOLDS A POLE IS A CAP, AND IS WRITTEN AS ONE. It used to
       be taken from diskFillPolys already cut into [−180,180] and clamped to 89.9999°, and then
       unwrapped again here — which folded the 350° edge each piece runs along the pole the short way.
       MEASURED: a 50 km buffer of a point at 89.9°N was 5,529 km² (π·50² = 7,854) and pointInGeometry
       put both the centre and the pole outside it. Now the ring is js/geodesy.js _diskRing (the same
       walk the map draws), it walks one turn round the pole, and its closing edge runs along the pole
       ITSELF (lat ±90) — the band/cap reading this kernel already has (unwrapRingR). A disk holding
       both poles is the world minus the antipodal disk. Nothing is cut until the union is. */
    function bufferKmR(g, km, steps) {
      const G = geodesy();
      if (!available()) return NO('clipper-unavailable');
      const R = earthKm();
      if (!G || R == null || typeof G._diskRing !== 'function' || typeof G._splitPolyToWindows !== 'function') return NO('geodesy-unavailable');
      if (!isFinite(km) || km === 0) return NO('bad-radius', { radiusKm: km });
      const r = Math.abs(km);
      const n = Math.max(8, Math.min(4096, Math.round(steps || 64)));
      const body = toMulti(g);
      if (body === null) return NO('geometry-wraps-world');
      const delta = r / R;
      const tolKm = r * (1 - Math.cos(Math.PI / n));
      /* two disks of radius r whose centres are d apart leave a scallop of r − √(r² − d²/4) between
         them; this is the d at which that scallop is the same tolerance */
      const dMaxKm = 2 * Math.sqrt(Math.max(0, r * r - (r - tolKm) * (r - tolKm)));
      const parts = [];
      const addDisk = (p) => {
        const d = G._diskRing([p[0], p[1]], r, n);
        const ring = d && d.ring;
        if (!ring || ring.length < 4) return;
        if (d.north && d.south) {
          const anti = G._diskRing([p[0] + 180, -p[1]], Math.PI * R - r, n);
          const holes = splitBack([[anti.ring.slice(0, -1)]]).map((poly) => poly.map(closeRing));
          const world = [[[-180, -90], [180, -90], [180, 90], [-180, 90], [-180, -90]]];
          for (const poly of (holes.length ? PC.difference(world, holes) : [world])) parts.push(poly.map(ringPositions));
          return;
        }
        if (d.north || d.south) {
          const lat = d.north ? 90 : -90, first = ring[0], last = ring[ring.length - 1];
          parts.push([ring.concat([[last[0], lat], [first[0], lat]])]);
          return;
        }
        parts.push([ring.slice(0, -1)]);
      };
      const hexes = [], diskAt = new Set();
      let antipodal = null;
      const addStrand = (pts, kind, notBoundary) => {
        for (let i = 0; i < pts.length; i++) {
          /* a ring's vertex ON a pole is a boundary point only if the pole is (a pie's sector); the
             corners a cap's pole edge is written with are interior, and a disk there would be eaten
             out of an inward buffer */
          if (!(kind === 'plane' && Math.abs(pts[i][1]) >= 90 && locate(pts[i], g) !== 'boundary')) addDisk(pts[i]);
          if (!i || (notBoundary && notBoundary(pts[i - 1], pts[i]))) continue;
          const c = edgeCurve(pts[i - 1], pts[i], kind);
          if (c.degenerate) continue;
          if (c.antipodal) { if (!antipodal) antipodal = [pts[i - 1], pts[i]]; continue; }
          edgeSleeve(c, delta, R, tolKm, dMaxKm, hexes, diskAt);
        }
      };

      let sleeve = null;
      try {
        for (const p of pointsOf(g)) addDisk(p);
        for (const l of linesOf(g)) { const pts = l.filter(isPos); if (pts.length) addStrand(unwrapWalk(pts, false), 'gc'); }
        /* ⚠ AN EDGE THE PLANE NEEDS AND THE SPHERE DOES NOT HAVE IS NOT BOUNDARY, and a sleeve along it
           would eat a slot into an inward buffer: an edge along a pole is one point (its vertices
           already carry its disk), and the two meridian edges a band or a cap is cut along in the
           plane (both at its western limit, a turn apart) have the region on both sides. */
        for (const part of body) for (const ring of part) {
          const lr = lonRange([ring]), periodic = !!lr && (lr[1] - lr[0]) >= 360 - SAME_EPS;
          addStrand(closeRing(ring), 'plane', (a, b) => (Math.abs(a[1]) >= 90 && Math.abs(b[1]) >= 90)
            || (periodic && Math.abs(a[0] - b[0]) <= SAME_EPS && Math.abs((((a[0] - lr[0]) % 360) + 540) % 360 - 180) <= SAME_EPS));
        }
        /* An edge between two antipodal positions is on every great circle through them, so 「the
           points within r of it」 has no one answer. Said by name rather than drawn on a guess. */
        if (antipodal) return NO('edge-antipodal', { edge: antipodal });
        for (const P of diskAt) addDisk(posOf(P.v));
        for (const h of hexes) parts.push([h]);
        /* No position anywhere in the geometry: an empty shape buffered is empty, not a failure. */
        if (!parts.length) return OK(null);
        /* Every piece in the ONE window [−180,180], where each point of the sphere has exactly one
           picture — a cap is as wide as the world, and a long line's pieces could otherwise be laid
           down a turn apart and counted twice. */
        const res = unionTree(parts.map((p) => intoWorldWindow([p])).filter((m) => m.length));
        sleeve = (Array.isArray(res) && res.length) ? res : null;
      } catch (e) { return NO('clipper-failed', { op: 'sleeve', message: (e && e.message) || String(e) }); }
      if (!sleeve) return OK(null);

      /* Outward: the shape plus its sleeve. Inward: the shape minus it. A line or a point has no
         body, so the sleeve IS the buffer, and an inward one has nothing to eat into. */
      if (!body.length) return (km > 0) ? OK(fromMulti(splitBack(sleeve))) : NO('inward-buffer-needs-area');
      try {
        const placed = intoWorldWindow(body);
        const res = (km > 0) ? PC.union(placed, sleeve) : PC.difference(placed, sleeve);
        if (!Array.isArray(res) || !res.length) return OK(null);
        return OK(fromMulti(splitBack(res)));
      } catch (e) { return NO('clipper-failed', { op: (km > 0) ? 'union' : 'difference', message: (e && e.message) || String(e) }); }
    }

    /* ── dissolve ─────────────────────────────────────────────────────────────────────────────── */

    /* One union per group. The caller supplies the grouping, because 「どの列でまとめるか」 is a
       question about the reader's data and not about geometry. */
    function dissolve(geoms) { return union(geoms); }

    /* ── validity, and repair ─────────────────────────────────────────────────────────────────── */

    /* ══ THESE TWO BELONG TO THE GEOMETRY, NOT TO ANY ONE OP (#R752) ══════════════════════════════
     *  Until here a ring that crossed itself, a hole lying outside its shell, a ring that was never
     *  closed, a repeated vertex, a collapsed sliver or a vertex at latitude 95 went STRAIGHT INTO
     *  intersect / union / difference / dissolve. The sweep line was handed a shape that is not a
     *  shape, and whatever came back was reported to the reader as THEIR answer — nothing in the
     *  kernel had measured the input, so nothing could say which of the two, the data or the engine,
     *  a wrong number came from.
     *
     *  ⚠ THE RULE IS ATTACHED TO THE FACT, NOT TO A CALLER (.agents/rules/no-ad-hoc-hardcoding.md
     *  §2-2). validate() answers about any geometry this kernel can read, whatever is about to be
     *  done with it; nothing here knows which op asked, and there is no per-op check anywhere.
     *
     *  ⚠ WHERE, NOT JUST WHAT. Every problem carries `path` — the index path FROM THE GEOMETRY THE
     *  CALLER PASSED IN, so `path.reduce((o,k)=>o[k], geom)` is the very array that is wrong — and
     *  `vertex`, which indexes the RAW ring, not the cleaned copy this file works on. A reader told
     *  「頂点 7 が重複」 has to be able to find vertex 7 in the array they wrote.
     *
     *  ⚠ WINDING IS REPORTED AND NOT FAILED, AND THAT IS A MEASUREMENT OF THIS REPOSITORY RATHER
     *  THAN A READING OF THE RFC. RFC 7946 §3.1.6 asks for an exterior ring counter-clockwise and
     *  its holes clockwise — but NOTHING in this app requires it: pointInRing above is a parity
     *  test, js/gis-ops.js ringAreaKm2 takes |Σ|, and the sweep line reads rings[0] as the shell
     *  whichever way it runs. js/gis-shapefile.js normalises to RFC 7946 on the way in (ESRI states
     *  the opposite convention), and js/gis-geopackage.js deliberately does not — 「a ring's winding
     *  is a statement this reader has no basis to correct」. So a ring that runs the other way is a
     *  NOTE: a true statement about the data, not a defect. Inventing a validity rule the app does
     *  not have would be a rule with no reader. repair() will turn it, and says that it did.
     *
     *  ⚠ AND `ring-wraps-world` IS A NOTE FOR THE REASON THE HEADER GIVES: that refusal is about the
     *  plane, not about the data being wrong.
     *
     *  ⚠ NO LOOSE TWIN. The plain names above (union, intersects…) exist because callers predate
     *  #R743; these two doors are new, so they only exist in the readable shape. Adding a
     *  `validate()` that returns null for both 「問題は無かった」 and 「測れなかった」 would be
     *  rebuilding, in a new door, exactly the defect #R743 removed from all the old ones. */

    /* The shoelace of an OPEN ring in raw degrees; positive is counter-clockwise, which is RFC
       7946's exterior sense. ⚠ NOT a second copy of js/gis-ops.js ringAreaKm2 — that one is
       spherical excess in km² and takes an absolute value, so it cannot answer 「どちら向きか」 at
       all. This number is never reported as an area: it is read for its SIGN and for the collapse
       test below, both of which are planar questions about the ring as drawn. */
    function signedAreaDeg2(pts) {
      let a = 0;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
      return a / 2;
    }

    /* A ring encloses nothing when EVERY vertex lies on one line — the perpendicular distance from
       the ring's longest chord is under the resolution at which two positions are already the same
       position. ⚠ NOT 「signed area is 0」, which was the first thing written here and was WRONG:
       measured, the bow-tie [0,0]→[2,2]→[2,0]→[0,2] has a shoelace of EXACTLY ZERO because its two
       lobes cancel, and it was being reported as a collapsed ring — hiding the self-intersection
       that is the actual defect. A cancelling area is a statement about winding, not about width.
       ⚠ And the tolerance is a WIDTH (degrees), which is what SAME_EPS is; an area threshold in
       degree² would mean one thing for a long thin ring and another for a small round one. */
    function ringCollapsed(pts) {
      let fi = -1, fd = -1;
      for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]); if (d > fd) { fd = d; fi = i; } }
      if (!(fd > 0)) return true;                       /* every vertex is the same position */
      const a = pts[0], b = pts[fi];
      for (const p of pts) if (segmentSide(a, b, p) !== 0) return false;
      return true;
    }

    /* One ring as this kernel reads it, KEEPING THE RAW INDEX of every vertex it kept. `closed` is
       measured on the array as written (does the last position repeat the first) and not on the
       cleaned copy, because that is the statement GeoJSON makes and the one a reader can check. */
    function scanRing(raw) {
      const out = { pts: [], src: [], bad: [], dupes: [], closed: false, length: 0 };
      if (!Array.isArray(raw)) { out.bad.push({ code: 'ring-not-an-array', vertex: null, detail: { got: (raw === null) ? 'null' : typeof raw } }); return out; }
      out.length = raw.length;
      for (let i = 0; i < raw.length; i++) {
        const p = raw[i];
        if (!isPos(p)) { out.bad.push({ code: 'position-not-finite', vertex: i, detail: { got: Array.isArray(p) ? p.slice(0, 2) : ((p === null) ? 'null' : typeof p) } }); continue; }
        if (!(p[1] >= -90 && p[1] <= 90)) out.bad.push({ code: 'latitude-out-of-range', vertex: i, detail: { lat: p[1] } });
        if (!(p[0] >= -180 && p[0] <= 180)) out.bad.push({ code: 'longitude-out-of-range', vertex: i, detail: { lng: p[0] } });
        if (out.pts.length && same(out.pts[out.pts.length - 1], p)) { out.dupes.push(i); continue; }
        out.pts.push([p[0], p[1]]); out.src.push(i);
      }
      const first = raw[0], last = raw[raw.length - 1];
      out.closed = raw.length >= 2 && isPos(first) && isPos(last) && same(first, last);
      /* The repeated closing position is the closure, not a duplicate vertex — dropped here for the
         same reason ringPositions drops it, and NOT reported as `duplicate-point`. */
      while (out.pts.length > 1 && same(out.pts[0], out.pts[out.pts.length - 1])) { out.pts.pop(); out.src.pop(); }
      return out;
    }

    /* Every edge of every ring of ONE polygon part, as bbox-carrying segments the sweep below can
       prune on. `r` is which ring, `i` which edge of it; the ring is closed by (i+1)%n exactly as
       everything else in this file closes one. */
    function ringSegments(rings) {
      const segs = [];
      for (const ring of rings) {
        const pts = ring.pts, n = pts.length;
        for (let i = 0; i < n; i++) {
          const a = pts[i], b = pts[(i + 1) % n];
          segs.push({
            r: ring.r, ring: ring, i: i, n: n, a: a, b: b,
            x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]),
            y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]),
          });
        }
      }
      return segs;
    }

    /* Two edges of the same ring that share a vertex ALWAYS meet at it, which is what a ring is. The
       defect is when they meet anywhere else: the far end of one lying on the other is a spike or a
       zero-angle backtrack, and it is the degeneracy the sweep line turns into an empty result. */
    function adjacentEdges(s, t) { return s.r === t.r && (Math.abs(s.i - t.i) === 1 || Math.abs(s.i - t.i) === s.n - 1); }

    function adjacentDegenerate(s, t) {
      const shared = (same(s.a, t.a) || same(s.a, t.b)) ? s.a : s.b;
      const p = same(s.a, shared) ? s.b : s.a;
      const q = same(t.a, shared) ? t.b : t.a;
      return onSegment(s.a, s.b, q) || onSegment(t.a, t.b, p);
    }

    /* A SWEEP, not the square of the edges. Segments are visited in order of their left end and kept
       in an active list only while their right end is still ahead of it, so a ring of n vertices
       costs O(n log n + k) on map data instead of O(n²) — 3,000 municipal boundaries of 2,000
       vertices each is 6 million edges, and the square of that is not a thing that finishes.
       ⚠ THE WORST CASE IS STILL QUADRATIC (every edge spanning the whole width, e.g. a star) — the
       prune is a prune and not a guarantee, which is why `limit` exists and is reported. */
    function sweepBoxes(items, onPair) {
      const order = items.slice().sort((p, q) => p.x0 - q.x0);
      const active = [];
      for (const s of order) {
        let k = 0;
        for (let i = 0; i < active.length; i++) if (active[i].x1 >= s.x0 - SAME_EPS) active[k++] = active[i];
        active.length = k;
        for (const t of active) {
          if (t.y1 < s.y0 - SAME_EPS || s.y1 < t.y0 - SAME_EPS) continue;
          if (onPair(s, t) === false) return;
        }
        active.push(s);
      }
    }

    /* The edge walk is the box sweep above with one question asked of each surviving pair. ⚠ The
       prune is written ONCE (#R783): the between-parts stage below needs the same active-list walk
       over part bounding boxes, and a second copy of it would be the 「同じ判断を2か所」 this file
       refuses elsewhere — a pair the edge walk prunes and the part walk keeps could then be reported
       by one reader and not the other. */
    function sweepMeetings(segs, onMeet) {
      sweepBoxes(segs, (s, t) => {
        const meets = adjacentEdges(s, t) ? adjacentDegenerate(s, t) : segmentsCross(s.a, s.b, t.a, t.b);
        if (!meets) return true;
        return onMeet(s, t) !== false;
      });
    }

    /* ONE TOPOLOGY WALK WITH TWO READERS (this file's own note on toMulti, applied again): validate()
       reports every meeting with the ring and the vertex it happened at, repair() only needs to know
       whether there was one. Two readers of one rule, never two rules — if the walk and the repair
       could disagree about what a hole outside its shell is, repair would be able to "fix" something
       validate goes on reporting, or leave something it reports unfixed.
       `rings` is [{r, pts}] with pts OPEN, UNWRAPPED and already aligned into one 360° window. */
    function partTopology(rings, report) {
      let crossed = false;
      sweepMeetings(ringSegments(rings), (s, t) => {
        if (s.r === t.r) return report('ring-self-intersects', { ring: s.r, edges: [Math.min(s.i, t.i), Math.max(s.i, t.i)], vertex: s.ring.src[s.i] });
        crossed = true;
        return report('rings-intersect', { rings: [Math.min(s.r, t.r), Math.max(s.r, t.r)], vertex: s.ring.src[s.i] });
      });
      /* Containment only means anything once the boundaries are known not to cross: 「穴が外環の外に
         ある」 and 「穴が外環を跨いでいる」 are different defects, and reporting the second as the
         first would send a reader to the wrong ring. */
      if (crossed || rings.length < 2 || rings[0].r !== 0) return;
      const shell = rings[0];
      const probes = [];
      for (let i = 1; i < rings.length; i++) {
        const h = rings[i];
        /* A vertex of the hole that is not itself ON another ring's boundary — on the boundary the
           parity test answers arbitrarily. ⚠ Cost: the first vertex almost always serves; a hole
           every one of whose vertices lies on the shell is a hole traced along the shell, and only
           that shape makes this walk the product of the two rings. */
        let probe = null;
        for (const v of h.pts) { if (!onBoundary(v, shell.pts)) { probe = v; break; } }
        probes.push(probe);
        if (!probe) { if (report('hole-on-shell-boundary', { ring: h.r }) === false) return; continue; }
        if (!pointInRing(probe[0], probe[1], shell.pts)) { if (report('hole-outside-shell', { ring: h.r, at: probe.slice() }) === false) return; }
      }
      for (let i = 1; i < rings.length; i++) {
        const p = probes[i - 1];
        if (!p) continue;
        for (let j = 1; j < rings.length; j++) {
          if (i === j) continue;
          if (pointInRing(p[0], p[1], rings[j].pts)) { if (report('hole-inside-hole', { ring: rings[i].r, insideOf: rings[j].r, at: p.slice() }) === false) return; }
        }
      }
    }

    function onBoundary(p, pts) {
      for (let i = 0, n = pts.length; i < n; i++) if (onSegment(pts[i], pts[(i + 1) % n], p)) return true;
      return false;
    }

    /* Rings of one part put in one 360° window, so a shell written at +179 and a hole written at
       −179 are compared where they actually are. alignTo is the same one the boolean ops use. */
    function alignPart(rings) {
      if (rings.length < 2) return rings;
      const base = [rings[0].pts];
      for (let i = 1; i < rings.length; i++) rings[i].pts = alignTo([rings[i].pts], base)[0];
      return rings;
    }

    /* ── the third stage: BETWEEN the parts of one MultiPolygon (#R783) ───────────────────────── */

    /* ══ VALIDITY HAS THREE STAGES AND ONLY TWO OF THEM WERE ASKED ════════════════════════════════
     *  scanRing answers about POSITIONS AND RINGS, partTopology answers about the RINGS OF ONE PART,
     *  and until #R783 that was the whole of it: validate() looped `for (i) checkPolygon(a[i])` over
     *  a MultiPolygon and returned `valid: true` whenever every part was faultless ON ITS OWN.
     *  MEASURED on the code as shipped: two squares overlapping in a quarter of their area — the
     *  first example in any account of OGC validity — were VALID, and the area of that geometry is
     *  the sum of two parts that cover the same ground twice. repair() had the same shape one level
     *  down: it cleaned each part and CONCATENATED the results, so a defect that exists only between
     *  parts survived a repair and was not in `remaining` either, because validate() was not looking.
     *  OGC's rule is about the multipolygon: THE INTERIORS OF ITS PARTS MUST NOT INTERSECT.
     *
     *  ⚠ INTERIORS, AND THE WORD IS LOAD-BEARING. Parts of one geometry TOUCHING is not this defect,
     *  and reporting it would condemn the shipped record rather than measure it: the two halves of
     *  one part cut at the antimeridian share the seam edge, and islands meeting at a point are
     *  written by every clipper. So the test asks whether one boundary PASSES THROUGH the other
     *  (crossesTransversally, whose note says why it is not segmentsCross) and whether a point
     *  strictly inside one part is strictly inside the other — never whether two boundaries met.
     *
     *  ⚠ AND THE THREE ANSWERS ARE THREE CODES, because they send a reader to different places:
     *  `parts-overlap` is two parts covering common ground, `part-inside-part` is a part swallowed by
     *  another (GEOS calls it a nested shell — the area is double-counted and nothing looks wrong on
     *  a map), `part-duplicates-part` is the same region written twice. Collapsing them into one
     *  would be [[intmap-restate-the-defect-not-the-fix]] in the vocabulary itself.
     *
     *  ⚠ WHAT THIS STAGE DOES NOT REPORT, STATED RATHER THAN IMPLIED:
     *    · parts that touch, along an edge or at a point — their interiors are disjoint (above);
     *    · an overlap whose boundary intersection is ENTIRELY COLLINEAR (two rectangles sharing the
     *      lines of their top and bottom edges and overlapping in a band) when every interior point
     *      sampled below happens to land on the other part's boundary. There is no transversal
     *      crossing to find, and the parity test cannot answer about a point on a boundary. Deciding
     *      that case needs the sweep-line boolean, and validate() answers WITHOUT it on purpose —
     *      nothing else in validate() depends on the clipper having loaded, and a check that can
     *      only run sometimes would make 「valid」 mean two different things. repair() does have the
     *      clipper, and what it could not resolve comes back in `remaining`;
     *    · the parts of DIFFERENT geometries, and a GeometryCollection's members. Two overlapping
     *      features are a statement about a DATASET, not about a geometry — see the note on the
     *      dataset-wide topology this stage deliberately does not attempt.
     *
     *  ⚠ THE DATASET-WIDE QUESTION IS A DIFFERENT SUBJECT, AND UNTIL #R819 THIS PARAGRAPH SAID IT
     *  WAS NOT ANSWERED HERE. 「地物同士が重ならない」 and 「区域の間に隙間が無い」 (an
     *  administrative or land-cover coverage) are properties of a FEATURE COLLECTION: they need
     *  every feature of a layer at once, a shared precision model, and a gap tolerance somebody
     *  states — a sliver of 1 µm between two municipal boundaries is the float64 the file was
     *  written with, not a hole in the world. All three were right; the conclusion drawn from them
     *  ("it belongs beside js/gis-datasets.js") was not, because THE TOLERANCE IS THE CALLER'S and
     *  so nothing had to be invented here, while the sweep, the boolean and the geodesic distance
     *  the answer is built from are all in this file and in no other. It is now coverage(), below,
     *  and it stays a SEPARATE DOOR: what this stage answers about one geometry does not change. */

    /* All rings of one part in one bounding box. ⚠ Every ring, not the shell alone: a hole drawn
       outside its shell is already reported by partTopology, and a box that does not contain it
       would let this stage prune away a pair whose rings really do meet. */
    function partBounds(rings) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const rg of rings) for (const p of rg.pts) {
        if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0];
        if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1];
      }
      return (x0 === Infinity) ? null : [x0, y0, x1, y1];
    }

    function boxInside(a, b) {
      return !!a && !!b && a[0] >= b[0] - SAME_EPS && a[1] >= b[1] - SAME_EPS && a[2] <= b[2] + SAME_EPS && a[3] <= b[3] + SAME_EPS;
    }

    /* Inside the part, by the parity pointInGeometry reads: an odd number of rings — shell minus its
       holes, which is what GeoJSON means. ⚠ Asked of the SCANNED rings rather than of the geometry,
       because this stage works on the unwrapped, aligned copies. */
    function pointInPart(p, rings) {
      let n = 0;
      for (const rg of rings) if (pointInRing(p[0], p[1], rg.pts)) n++;
      return (n % 2) === 1;
    }

    function onPartBoundary(p, rings) {
      for (const rg of rings) if (onBoundary(p, rg.pts)) return true;
      return false;
    }

    /* Up to `want` points STRICTLY INSIDE a part, each found on a horizontal line that passes
       through no vertex: between two consecutive distinct vertex latitudes every ring crossing is
       transversal, so the crossings sort into an even number of x values whose odd-numbered
       intervals are the inside of the part (holes included, by the same parity as above). The
       midpoint of the widest such interval is as far from every boundary as this walk can put it.
       ⚠ WHY NOT PROBE WITH THE PART'S OWN VERTICES, the way partTopology probes a hole with its
       first off-shell vertex: a vertex is ON its part's boundary, so for the question 「この部分の
       内部は相手の内部と交わるか」 it answers about a point that belongs to neither interior.
       MEASURED: a diamond whose four vertices sit on the mid-points of a square's edges is inside
       that square, crosses it nowhere, and has NO vertex the parity test can answer about — a
       vertex-probing walk reports nothing at all. ⚠ Nothing computed here is ever emitted as
       geometry; these are measurements, not positions the repair writes. */
    function interiorPoints(rings, want) {
      const ys = [];
      for (const rg of rings) for (const p of rg.pts) ys.push(p[1]);
      ys.sort((a, b) => a - b);
      const out = [];
      const gaps = [];
      for (let i = 1; i < ys.length; i++) if (ys[i] - ys[i - 1] > SAME_EPS) gaps.push(i);
      if (!gaps.length) return out;
      /* Spread the scanlines over the part rather than taking the first few: consecutive gaps are
         usually the same sliver of one ring, and a probe near the boundary is the one most likely to
         land ON another part's boundary, where the parity test cannot answer. */
      const step = Math.max(1, Math.floor(gaps.length / want));
      for (let k = Math.floor(step / 2); k < gaps.length && out.length < want; k += step) {
        const i = gaps[k];
        const y = (ys[i - 1] + ys[i]) / 2;
        if (!(y > ys[i - 1] && y < ys[i])) continue;              /* the gap was below float64 here */
        const xs = [];
        for (const rg of rings) {
          const pts = rg.pts, n = pts.length;
          for (let e = 0; e < n; e++) {
            const a = pts[e], b = pts[(e + 1) % n];
            if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]));
          }
        }
        if (xs.length < 2) continue;
        xs.sort((p, q) => p - q);
        let best = null, width = -1;
        for (let e = 0; e + 1 < xs.length; e += 2) { const d = xs[e + 1] - xs[e]; if (d > width) { width = d; best = [(xs[e] + xs[e + 1]) / 2, y]; } }
        if (best && width > SAME_EPS) out.push(best);
      }
      return out;
    }

    /* How many interior probes one part contributes. ⚠ NOT a threshold on correctness — one probe
       decides every configuration in which a boundary is not walked along, and the extra two exist
       because a single probe can land on the OTHER part's boundary, where parity is arbitrary (the
       residual that leaves is stated in the block above). Three keeps the cost of a pair at O(V):
       measured over data/ecoregions_2017.geojson, the whole between-parts stage adds well under a
       second to a 10 MB record whose MultiPolygons hold 39,000 parts. */
    const PART_PROBES = 3;

    function probesOf(part) {
      if (!part.probes) part.probes = interiorPoints(part.rings, PART_PROBES);
      return part.probes;
    }

    /* A point in one interior that is also in the other. Both directions, because one part may be
       far bigger than the other and only the smaller one's probes land inside. */
    function interiorsMeet(A, B) {
      for (const p of probesOf(A)) if (!onPartBoundary(p, B.rings) && pointInPart(p, B.rings)) return p;
      for (const p of probesOf(B)) if (!onPartBoundary(p, A.rings) && pointInPart(p, A.rings)) return p;
      return null;
    }

    /* Is the whole of A inside B. ⚠ Only ever asked of a pair whose interiors have ALREADY been
       found to meet and whose boundaries do not cross — this is the O(Va·Vb) walk, and on valid data
       it never runs. Its job is not detection but DIRECTION: nesting and duplication are the same
       finding until you know which part is which, and a reader told 「part 0 is inside part 1」
       about the OUTER part has been sent to the wrong array.
       ⚠ TWO CONDITIONS, AND THE SECOND ONE IS THE ONE THAT IS EASY TO MISS: every position of A
       lying inside B is not enough, because B's HOLE can lie inside A. Measured on the synthetic
       case ⑤ covers: a square inside a donut's shell, with the donut's hole entirely inside that
       square, has all four of its corners inside the donut and its boundary crosses nothing — and
       it is NOT contained, because it covers the ground the donut left out. A vertex of B strictly
       inside A is exactly that shape, whichever ring of B it belongs to. */
    function containedIn(A, B) {
      if (!boxInside(A.box, B.box)) return false;
      for (const rg of A.rings) for (const p of rg.pts) {
        if (pointInPart(p, B.rings)) continue;
        if (onPartBoundary(p, B.rings)) continue;
        return false;
      }
      for (const rg of B.rings) for (const p of rg.pts) if (!onPartBoundary(p, A.rings) && pointInPart(p, A.rings)) return false;
      return true;
    }

    /* The first place where a boundary of A passes through a boundary of B. The edges of both parts
       go through ONE sweep (the same one the per-part walk uses) and meetings within a part are
       skipped — those are partTopology's finding, reported there with the ring and the vertex. */
    function transversalBetween(A, B) {
      const segs = [];
      for (const s of ringSegments(A.rings)) { s.part = A; segs.push(s); }
      for (const s of ringSegments(B.rings)) { s.part = B; segs.push(s); }
      let hit = null;
      sweepBoxes(segs, (s, t) => {
        if (s.part === t.part) return true;
        if (!crossesTransversally(s.a, s.b, t.a, t.b)) return true;
        const a = (s.part === A) ? s : t, b = (s.part === A) ? t : s;
        hit = {
          rings: [a.ring.r, b.ring.r],
          vertices: [a.ring.src ? a.ring.src[a.i] : null, b.ring.src ? b.ring.src[b.i] : null],
        };
        return false;
      });
      return hit;
    }

    /* Parts put in ONE 360° window, for the reason alignPart does it for the rings of one part: a
       MultiPolygon whose parts sit on opposite sides of the antimeridian is written at +179 and
       −179, and in the plane those are 358° apart. ⚠ A whole-turn shift cannot invent an overlap —
       it either brings two parts to where they really are or leaves them far apart — so the only
       thing a misalignment can cost this stage is a finding, never a false one. */
    function alignParts(parts) {
      if (parts.length < 2) return parts;
      const base = parts[0].rings.map((x) => x.pts);
      for (let i = 1; i < parts.length; i++) {
        const shifted = alignTo(parts[i].rings.map((x) => x.pts), base);
        for (let k = 0; k < parts[i].rings.length; k++) parts[i].rings[k].pts = shifted[k];
      }
      return parts;
    }

    /* [{ i, rings:[{r, pts, src}] }] → the findings, through ONE reader, exactly as partTopology is
       read by both validate() and repair(). `i` is the index in the MultiPolygon the caller wrote,
       so every `part` and `insideOf` below names an array the reader can open. */
    function partsTopology(parts, report) {
      const boxes = [];
      for (const part of alignParts(parts)) {
        /* A part whose first ring was dropped has no known outside — partTopology declines
           containment on the same ground (`rings[0].r !== 0`), and guessing which of the survivors
           is the shell is a statement the file has no basis for. */
        if (!part.rings.length || part.rings[0].r !== 0) continue;
        part.box = partBounds(part.rings);
        if (!part.box) continue;
        boxes.push({ part: part, x0: part.box[0], y0: part.box[1], x1: part.box[2], y1: part.box[3] });
      }
      if (boxes.length < 2) return;
      sweepBoxes(boxes, (s, t) => {
        const A = (s.part.i <= t.part.i) ? s.part : t.part;
        const B = (A === s.part) ? t.part : s.part;
        /* ⚠ A PART WITH NO INTERIOR CANNOT INTERSECT ONE, AND A CROSSING BOUNDARY IS NOT AN
           INTERIOR. interiorPoints finds nothing when no scanline through the part encloses a width
           above SAME_EPS — a spike, a sliver traced out and back, a ring whose positions are all one
           position. MEASURED: this was the stage's ONLY disagreement with the sweep-line over
           data/ecoregions_2017.geojson in the direction of over-reporting. Cape York part 776 is
           eight positions inside 0.01° with three duplicates and two spikes; its boundary really
           does cross part 756's, and the clipper gives their intersection NO AREA, because 776
           encloses nothing. Reporting it as an overlap would be claiming double-counted ground for
           a part that covers none — and the defect it does have (`ring-self-intersects`,
           `duplicate-point`) is already reported against the ring itself by stage two. */
        if (!probesOf(A).length || !probesOf(B).length) return true;
        /* ⚠ A SELF-CROSSING PART IS STILL COMPARED, and that is a decision measured rather than
           assumed. Its interior is READ BY PARITY here and by re-noding in a sweep-line engine, and
           for a bow-tie those two readings differ — so the CLASS below (nested, duplicated, merely
           overlapping) is the parity reading and it is stated as such in `selfCrossing`. What does
           not differ is the finding: the two parts do cover common ground. Excluding them was tried
           and measured first: 355 of the 568 interior intersections the sweep-line finds in
           data/ecoregions_2017.geojson involve a part that crosses itself, and dropping them left
           the reader with no statement at all about most of the record's real overlaps. The residual
           is one pair (Albertine Rift 114 & 118), where 0.027% of a bow-tie's area falls on the
           far side of the two readings and this stage says 「inside」 where the engine says
           「overlapping」. */
        const cross = transversalBetween(A, B);
        const which = [A, B].filter((p) => p.crossed).map((p) => p.i);
        const flag = which.length ? which : null;
        if (cross) return report('parts-overlap', { part: A.i, parts: [A.i, B.i], rings: cross.rings, vertices: cross.vertices, selfCrossing: flag });
        const meet = interiorsMeet(A, B);
        if (!meet) return true;
        const aInB = containedIn(A, B), bInA = containedIn(B, A);
        /* Each inside the other is the same region twice. ⚠ Not 「頂点が同じ」: the same ground
           traced with an extra collinear vertex is the same ground, and a comparison of vertex lists
           would call that two different parts and report the wrong defect. */
        if (aInB && bInA) return report('part-duplicates-part', { part: B.i, duplicateOf: A.i, at: meet.slice(), selfCrossing: flag });
        if (aInB) return report('part-inside-part', { part: A.i, insideOf: B.i, at: meet.slice(), selfCrossing: flag });
        if (bInA) return report('part-inside-part', { part: B.i, insideOf: A.i, at: meet.slice(), selfCrossing: flag });
        return report('parts-overlap', { part: A.i, parts: [A.i, B.i], at: meet.slice(), selfCrossing: flag });
      });
    }

    /* ── validate ─────────────────────────────────────────────────────────────────────────────── */

    /* validate(geom, opts) →
         { ok:true, value: { valid, problems:[{code,path,vertex,detail}], notes:[…], truncated } }
         { ok:false, why:'missing-geometry' }               ← there was nothing to answer about
       opts.limit caps the number of findings (default 200; 0 = every one). A ring that crosses
       itself 40,000 times is one defect to the reader and 40,000 entries to an array, so the cap is
       reported as `truncated` rather than being a silently shorter list. */
    function validate(g, opts) {
      if (!g || typeof g !== 'object') return NO('missing-geometry');
      const limit = (opts && opts.limit != null) ? Math.max(0, opts.limit | 0) : 200;
      const problems = [], notes = [];
      let truncated = false;
      function add(list, code, path, vertex, detail) {
        if (limit && (problems.length + notes.length) >= limit) { truncated = true; return false; }
        list.push({ code: code, path: path.slice(), vertex: (vertex == null) ? null : vertex, detail: detail || null });
        return true;
      }
      const bad = (code, path, vertex, detail) => add(problems, code, path, vertex, detail);
      const note = (code, path, vertex, detail) => add(notes, code, path, vertex, detail);

      function checkPos(p, path, vertex) {
        if (!isPos(p)) return bad('position-not-finite', path, vertex, { got: Array.isArray(p) ? p.slice(0, 2) : ((p === null) ? 'null' : typeof p) });
        if (!(p[1] >= -90 && p[1] <= 90)) bad('latitude-out-of-range', path, vertex, { lat: p[1] });
        if (!(p[0] >= -180 && p[0] <= 180)) bad('longitude-out-of-range', path, vertex, { lng: p[0] });
        return true;
      }

      function checkLine(raw, path) {
        const s = scanRing(raw);
        for (const b of s.bad) bad(b.code, path, b.vertex, b.detail);
        for (const v of s.dupes) bad('duplicate-point', path, v, null);
        /* A LINE MAY CROSS ITSELF and this does not report it: a road that loops under itself is a
           legal LineString and the commonest shape in any street file. Only rings are simple. */
        if (s.pts.length < 2) bad('line-too-few-points', path, null, { distinct: s.pts.length, need: 2 });
      }

      /* → { rings, crossed } — the part's usable rings (scanned, unwrapped, aligned) and whether its
         own boundary was found to cross, so the third stage can compare one part with the next
         WITHOUT scanning or sweeping anything twice. ⚠ Two readers of one walk, never two walks: a
         between-parts stage that read the raw arrays again could disagree with this one about which
         rings a part has, and one that measured self-crossing again could disagree about whether the
         part has an interior at all. */
      function checkPolygon(ringsRaw, path) {
        if (!Array.isArray(ringsRaw) || !ringsRaw.length) { bad('polygon-no-rings', path, null, null); return null; }
        const usable = [];
        for (let r = 0; r < ringsRaw.length; r++) {
          const rp = path.concat([r]);
          const s = scanRing(ringsRaw[r]);
          for (const b of s.bad) bad(b.code, rp, b.vertex, b.detail);
          for (const v of s.dupes) bad('duplicate-point', rp, v, null);
          if (!s.closed) bad('ring-not-closed', rp, null, { positions: s.length });
          if (s.pts.length < 3) { bad('ring-too-few-points', rp, null, { distinct: s.pts.length, need: 3 }); continue; }
          if (ringCollapsed(s.pts)) { bad('ring-zero-area', rp, null, null); continue; }
          const uu = unwrapRingR(s.pts), un = uu.pts;
          const range = lonRange([un]);
          if (wrapsWorld(uu)) { note('ring-wraps-world', rp, null, { lngSpanDeg: range[1] - range[0] }); continue; }
          const ccw = signedAreaDeg2(un) > 0;
          const wantCcw = (r === 0);
          if (ccw !== wantCcw) note('ring-winding-differs-from-rfc7946', rp, null, { role: r ? 'hole' : 'exterior', winding: ccw ? 'ccw' : 'cw', rfc7946: wantCcw ? 'ccw' : 'cw' });
          usable.push({ r: r, pts: un, src: s.src });
        }
        if (usable.length < 1) return null;
        let crossed = false;
        partTopology(alignPart(usable), (code, info) => {
          if (code === 'ring-self-intersects' || code === 'rings-intersect') crossed = true;
          const rp = (info.ring != null) ? path.concat([info.ring]) : path;
          return bad(code, rp, (info.vertex == null) ? null : info.vertex, info);
        });
        return { rings: usable, crossed: crossed };
      }

      function visit(node, path) {
        if (!node || typeof node !== 'object') { bad('unsupported-type', path, null, { type: null }); return; }
        const t = node.type;
        if (t === 'GeometryCollection') {
          if (!Array.isArray(node.geometries)) { bad('unsupported-type', path, null, { type: t }); return; }
          for (let i = 0; i < node.geometries.length; i++) visit(node.geometries[i], path.concat(['geometries', i]));
          return;
        }
        const c = path.concat(['coordinates']);
        if (t === 'Point') { checkPos(node.coordinates, c, null); return; }
        if (t === 'MultiPoint') { const a = node.coordinates; if (!Array.isArray(a)) { bad('unsupported-type', path, null, { type: t }); return; } for (let i = 0; i < a.length; i++) checkPos(a[i], c, i); return; }
        if (t === 'LineString') { checkLine(node.coordinates, c); return; }
        if (t === 'MultiLineString') { const a = node.coordinates || []; for (let i = 0; i < a.length; i++) checkLine(a[i], c.concat([i])); return; }
        if (t === 'Polygon') { checkPolygon(node.coordinates, c); return; }
        if (t === 'MultiPolygon') {
          const a = node.coordinates;
          if (!Array.isArray(a)) { bad('unsupported-type', path, null, { type: t }); return; }
          const parts = [];
          for (let i = 0; i < a.length; i++) {
            const part = checkPolygon(a[i], c.concat([i]));
            if (part) parts.push({ i: i, rings: part.rings, crossed: part.crossed, probes: null, box: null });
          }
          /* The third stage (#R783). Its subject is the MultiPolygon, so it is asked here and
             nowhere else — a Polygon has one part and this loop would have nothing to compare. */
          partsTopology(parts, (code, info) => bad(code, c.concat([info.part]), null, info));
          return;
        }
        /* Not 「不正な形」 — a type this kernel does not read. Said as its own code so a caller can
           tell 「この幾何は壊れている」 from 「この幾何のことは知らない」. */
        bad('unsupported-type', path, null, { type: (typeof t === 'string') ? t : null });
      }

      visit(g, []);
      return { ok: true, value: { valid: problems.length === 0, problems: problems, notes: notes, truncated: truncated } };
    }

    /* ── repair ───────────────────────────────────────────────────────────────────────────────── */

    /* ⚠ A REPAIR IS A CLAIM, SO IT IS ENUMERATED (#R752). repair() never returns a quietly different
       shape: every ring it closed, every vertex it dropped, every ring it turned and every part it
       re-noded is one entry in `changes`, with the same `path` validate() would have used. And what
       it did NOT fix is in `remaining` — the problems validate() still finds in the OUTPUT — because
       a repair that leaves something behind and does not say so is worse than one that refuses.
       ⚠ IT IS NOT buffer(0). A zero-width buffer resolves self-intersection through offset
       arithmetic, which moves every vertex by whatever the offset rounds to; here the only thing
       that computes is the sweep line, which splits edges AT THEIR REAL CROSSINGS and keeps the
       vertices that were already there. Nothing in this function moves a position: it drops
       positions, reverses the order of positions, and shifts longitudes by WHOLE TURNS (which is the
       same point on the sphere, exactly, in float64 as well — 360 is a power of two times 45).
       ⚠ WHAT IT WILL NOT DO IS NAMED AND REFUSED, never guessed:
         · `latitude-out-of-range` — a clamp to ±90 is a claim about where that vertex is, and this
           file does not have one. It poisons everything downstream (the parity test, the area, the
           sweep), so the whole call refuses rather than returning a partly-repaired shape.
         · `geometry-wraps-world` / `clipper-unavailable` / `clipper-failed` — the topology cannot be
           computed, so the topology is not touched. Same three names the ops already use.
         · `unsupported-type` — repair cannot rebuild what it cannot read.
         · A polygon whose FIRST ring is degenerate is dropped whole rather than promoting a hole:
           which ring is the outside is a statement the file made, not one this function may make. */
    function Refusal(why, detail) { this.why = why; this.detail = detail || null; }

    function repair(g, opts) {
      if (!g || typeof g !== 'object') return NO('missing-geometry');
      const o = opts || {};
      const fixWinding = (o.winding !== 'keep');
      const node = (o.node !== false);
      const changes = [];
      const change = (code, path, detail) => { changes.push({ code: code, path: path.slice(), detail: detail || null }); };

      function refusePos(p, path, vertex) {
        if (isPos(p) && !(p[1] >= -90 && p[1] <= 90)) throw new Refusal('latitude-out-of-range', { path: path.slice(), vertex: vertex, lat: p[1] });
      }

      function cleanLine(raw, path) {
        const s = scanRing(raw);
        for (const b of s.bad) {
          if (b.code === 'latitude-out-of-range') throw new Refusal('latitude-out-of-range', { path: path.slice(), vertex: b.vertex, lat: b.detail && b.detail.lat });
          if (b.code === 'position-not-finite') change('dropped-invalid-position', path, { vertex: b.vertex });
        }
        for (const v of s.dupes) change('dropped-duplicate-point', path, { vertex: v });
        /* scanRing drops a repeated FIRST==LAST as a closure; on a line that repetition is a real
           vertex the line came back to, so it is put back. */
        const pts = s.pts.slice();
        if (s.closed && pts.length >= 2) pts.push([pts[0][0], pts[0][1]]);
        if (pts.length < 2) { change('dropped-degenerate-line', path, { distinct: pts.length }); return null; }
        return pts;
      }

      /* One polygon part → a list of parts (noding can turn one self-crossing ring into several, and
         a part that crosses the antimeridian into the pieces splitBack cuts). */
      function cleanPolygon(ringsRaw, path) {
        if (!Array.isArray(ringsRaw) || !ringsRaw.length) { change('dropped-empty-part', path, null); return []; }
        const rings = [];
        for (let r = 0; r < ringsRaw.length; r++) {
          const rp = path.concat([r]);
          const s = scanRing(ringsRaw[r]);
          for (const b of s.bad) {
            if (b.code === 'latitude-out-of-range') throw new Refusal('latitude-out-of-range', { path: rp, vertex: b.vertex, lat: b.detail && b.detail.lat });
            if (b.code === 'position-not-finite') change('dropped-invalid-position', rp, { vertex: b.vertex });
            if (b.code === 'ring-not-an-array') change('dropped-degenerate-ring', rp, b.detail);
          }
          for (const v of s.dupes) change('dropped-duplicate-point', rp, { vertex: v });
          const drop = (code, detail) => {
            change(code, rp, detail || null);
            if (r === 0) { change('dropped-degenerate-polygon', path, { reason: code }); return true; }
            return false;
          };
          if (s.pts.length < 3) { if (drop('dropped-degenerate-ring', { distinct: s.pts.length })) return []; continue; }
          if (ringCollapsed(s.pts)) { if (drop('dropped-zero-area-ring', null)) return []; continue; }
          if (!s.closed) change('closed-ring', rp, null);
          const uu = unwrapRingR(s.pts), un = uu.pts;
          const range = lonRange([un]);
          if (wrapsWorld(uu)) throw new Refusal('geometry-wraps-world', { path: rp, lngSpanDeg: range[1] - range[0] });
          rings.push({ r: r, pts: un, wrapped: s.pts, src: s.src });
        }
        if (!rings.length) return [];
        alignPart(rings);

        /* Ask the ONE topology walk what is wrong, then decide once. */
        let selfCross = false, ringCross = false, holeBad = false;
        if (node) {
          partTopology(rings, (code) => {
            if (code === 'ring-self-intersects') selfCross = true;
            else if (code === 'rings-intersect') ringCross = true;
            else holeBad = true;
            return !(selfCross && ringCross && holeBad);   /* stop once nothing more can be learned */
          });
        }

        /* ⚠ A PART THAT NEEDED NOTHING GOES OUT AS IT CAME IN. The unwrapped copy above exists so
           the topology and the winding can be measured in one plane; it is not an improvement to the
           coordinates. Measured: a perfectly good square written 179 → −179 unwraps to 179 → 181,
           and emitting THAT sends it through splitBack, which cut a valid Polygon into a
           two-part MultiPolygon and called it a repair. Nothing was wrong with it. */
        const noded = (selfCross || ringCross || holeBad);
        const rawRange = lonRange(rings.map((x) => x.wrapped));
        const rawInWindow = !!rawRange && rawRange[0] >= -180 - SAME_EPS && rawRange[1] <= 180 + SAME_EPS;
        let multi = [rings.map((x) => ((!noded && rawInWindow) ? x.wrapped : x.pts))];
        if (noded) {
          if (!available()) throw new Refusal('clipper-unavailable', { path: path.slice() });
          try {
            const res = PC.union(multi);
            multi = (Array.isArray(res) && res.length) ? res.map((poly) => poly.map((r) => ringPositions(r)).filter((p) => p.length >= 3)).filter((p) => p.length) : [];
          } catch (e) { throw new Refusal('clipper-failed', { path: path.slice(), op: 'node', message: (e && e.message) || String(e) }); }
          /* ⚠ The union of a shape WITH NOTHING is a re-noding of that shape: the sweep line splits
             every edge at every real crossing and reassembles the boundary, so a figure-eight comes
             back as the two lobes it draws and a hole outside its shell comes back as a second part.
             The vertices that survive are the ones that were written; the ones that are added sit
             exactly on two edges that were written. */
          if (selfCross) change('resolved-self-intersection', path, null);
          if (ringCross) change('resolved-ring-intersection', path, null);
          /* A hole outside its shell, or inside another hole, subtracts nothing from anything: the
             sweep line drops it. That is not the same event as two boundaries crossing. */
          if (holeBad) change('resolved-hole-placement', path, null);
          if (!multi.length) change('dropped-degenerate-polygon', path, { reason: 'noded-to-nothing' });
        }

        const out = backIntoWindow(multi, path);

        /* Winding last, so it is measured on the rings that are actually going out. */
        const parts = [];
        for (const poly of out) {
          const kept = windAndClose(poly, path);
          if (kept.length) parts.push(kept);
        }
        return parts;
      }

      /* Back inside [-180,180]. A whole-turn shift is exact and keeps the part in one piece; only a
         part that really straddles the seam is handed to the splitter, and that one changes the
         number of parts, so it says so. ⚠ WRITTEN ONCE (#R783) for the same reason windAndClose is:
         the between-parts union below also computes in the unwrapped plane and also has to come
         back, and two copies of this could shift one part and split the other. */
      function backIntoWindow(multi, path) {
        const out = [];
        for (const poly of multi) {
          const range2 = lonRange(poly);
          if (range2 && (range2[0] < -180 - SAME_EPS || range2[1] > 180 + SAME_EPS)) {
            const turns = -Math.round(((range2[0] + range2[1]) / 2) / 360);
            const lo = range2[0] + turns * 360, hi = range2[1] + turns * 360;
            if (turns && lo >= -180 - SAME_EPS && hi <= 180 + SAME_EPS) {
              change('shifted-longitude-into-range', path, { turns: turns });
              out.push(poly.map((r) => r.map((p) => [p[0] + turns * 360, p[1]])));
              continue;
            }
            const cut = splitBack([poly]);
            if (cut.length !== 1) change('split-at-antimeridian', path, { parts: cut.length });
            for (const piece of cut) out.push(piece.map((r) => ringPositions(r)).filter((p) => p.length >= 3));
            continue;
          }
          out.push(poly);
        }
        return out;
      }

      /* One part's OPEN rings → the closed rings that go out, wound as RFC 7946 asks unless the
         caller said `winding:'keep'`. ⚠ WRITTEN ONCE (#R783) because the between-parts stage below
         re-nodes parts AFTER cleanPolygon has finished with them, and a second copy of this loop
         could reverse a ring without saying so — or say so about a ring it did not reverse. */
      function windAndClose(poly, path) {
        const kept = [];
        for (let r = 0; r < poly.length; r++) {
          let pts = poly[r];
          if (pts.length < 3) continue;
          if (fixWinding) {
            /* unwrapRing is idempotent on an already-unwrapped ring and is what makes the sign
               mean anything on a ring written across the seam. */
            const ccw = signedAreaDeg2(unwrapRing(pts)) > 0;
            const wantCcw = (r === 0);
            if (ccw !== wantCcw) { pts = pts.slice().reverse(); change('reversed-ring-winding', path.concat([r]), { role: r ? 'hole' : 'exterior', from: ccw ? 'ccw' : 'cw', to: wantCcw ? 'ccw' : 'cw' }); }
          }
          kept.push(closeRing(pts));
        }
        return kept;
      }

      /* ⚠ THE DEFECT THAT ONLY EXISTS BETWEEN PARTS (#R783). cleanPolygon above repairs ONE part at
         a time and the caller concatenated the results, so two parts covering the same ground came
         out of a repair untouched — and not in `remaining` either, because validate() was not
         looking. Now that it looks, a repair that returned them unchanged would be the thing the
         block at the top of this function refuses: a shape that still fails the check that asked
         for the repair, over a report that says it was repaired.
         ⚠ THE FIX IS THE SAME SWEEP LINE, ASKED THE SAME WAY cleanPolygon asks it. A union of the
         parts with nothing is a re-noding of the whole MultiPolygon: overlapping parts come back as
         the region they cover ONCE, a part swallowed by another comes back inside it, a part written
         twice comes back once, and parts that merely touch are left alone because touching is not
         an overlap. Nothing is moved: the vertices that survive were written, and the ones that are
         added sit on two edges that were written.
         ⚠ AND IT COMPUTES IN THE UNWRAPPED, ALIGNED PLANE, not on the rings as written. MEASURED,
         and the first version of this function got it wrong: a part written across the antimeridian
         (170 → −170, which is what GeoJSON writes and what cleanPolygon deliberately LEAVES ALONE
         when nothing else is wrong with it) is, to a planar sweep, a ring 350° wide. Handing that to
         the union turned a genuine seam-straddling overlap into ONE self-intersecting ring and
         reported `resolved-part-overlap` over it. So both operands are unwrapped and aligned — the
         same plane the stage above detected the overlap in — and the answer comes back through
         backIntoWindow, exactly as cleanPolygon's own union does. */
      function repairBetweenParts(parts, path) {
        if (!node || parts.length < 2) return parts;
        /* `crossed: false` is a fact here rather than an assumption: every part in this array has
           been through cleanPolygon with noding on, so a part whose boundary crossed itself has
           already been re-noded into parts whose boundaries do not. */
        const scan = parts.map((rings, i) => ({
          i: i,
          rings: rings.map((r, k) => ({ r: k, pts: unwrapRing(ringPositions(r)), src: null })).filter((x) => x.pts.length >= 3),
          crossed: false, probes: null, box: null,
        }));
        let overlap = false, nested = false, duplicate = false;
        partsTopology(scan, (code) => {
          if (code === 'parts-overlap') overlap = true;
          else if (code === 'part-inside-part') nested = true;
          else duplicate = true;
          return !(overlap && nested && duplicate);      /* stop once nothing more can be learned */
        });
        if (!(overlap || nested || duplicate)) return parts;
        if (!available()) throw new Refusal('clipper-unavailable', { path: path.slice() });
        /* partsTopology has aligned `scan` into one window — the operands are those rings, because
           the plane the defect was measured in is the plane it has to be resolved in. */
        let multi;
        try { multi = PC.union(scan.map((p) => p.rings.map((r) => r.pts))); }
        catch (e) { throw new Refusal('clipper-failed', { path: path.slice(), op: 'union-parts', message: (e && e.message) || String(e) }); }
        const united = (Array.isArray(multi) ? multi : []).map((poly) => poly.map((r) => ringPositions(r)).filter((p) => p.length >= 3)).filter((p) => p.length);
        const polys = backIntoWindow(united, path);
        const out = [];
        for (let k = 0; k < polys.length; k++) {
          /* The parts are new, so a ring's address is its address in the OUTPUT — and when there is
             only one part left, that output is a Polygon and its rings hang off `coordinates`
             directly, exactly as the type decision below will write it. */
          const kept = windAndClose(polys[k], (polys.length > 1) ? path.concat([k]) : path);
          if (kept.length) out.push(kept);
        }
        /* One entry per KIND of thing that was wrong, the way cleanPolygon enumerates its own three.
           The part counts are in the detail because merging is the one repair here that changes how
           many parts a reader's geometry has. */
        const counts = { from: parts.length, to: out.length };
        if (overlap) change('resolved-part-overlap', path, counts);
        if (nested) change('resolved-part-nesting', path, counts);
        if (duplicate) change('resolved-duplicate-part', path, counts);
        if (!out.length) change('dropped-degenerate-polygon', path, { reason: 'noded-to-nothing' });
        return out;
      }

      function visit(nodeG, path) {
        if (!nodeG || typeof nodeG !== 'object') throw new Refusal('unsupported-type', { path: path.slice(), type: null });
        const t = nodeG.type;
        const c = path.concat(['coordinates']);
        if (t === 'GeometryCollection') {
          if (!Array.isArray(nodeG.geometries)) throw new Refusal('unsupported-type', { path: path.slice(), type: t });
          const subs = [];
          for (let i = 0; i < nodeG.geometries.length; i++) { const s = visit(nodeG.geometries[i], path.concat(['geometries', i])); if (s) subs.push(s); }
          if (!subs.length) { change('dropped-empty-part', path, null); return null; }
          return { type: 'GeometryCollection', geometries: subs };
        }
        if (t === 'Point') {
          const p = nodeG.coordinates;
          refusePos(p, c, null);
          if (!isPos(p)) { change('dropped-invalid-position', c, { vertex: null }); return null; }
          return { type: 'Point', coordinates: [p[0], p[1]] };
        }
        if (t === 'MultiPoint') {
          const a = Array.isArray(nodeG.coordinates) ? nodeG.coordinates : null;
          if (!a) throw new Refusal('unsupported-type', { path: path.slice(), type: t });
          const kept = [];
          for (let i = 0; i < a.length; i++) { refusePos(a[i], c, i); if (isPos(a[i])) kept.push([a[i][0], a[i][1]]); else change('dropped-invalid-position', c, { vertex: i }); }
          if (!kept.length) { change('dropped-empty-part', path, null); return null; }
          return { type: 'MultiPoint', coordinates: kept };
        }
        if (t === 'LineString') { const l = cleanLine(nodeG.coordinates, c); return l ? { type: 'LineString', coordinates: l } : null; }
        if (t === 'MultiLineString') {
          const a = Array.isArray(nodeG.coordinates) ? nodeG.coordinates : [];
          const kept = [];
          for (let i = 0; i < a.length; i++) { const l = cleanLine(a[i], c.concat([i])); if (l) kept.push(l); }
          if (!kept.length) { change('dropped-empty-part', path, null); return null; }
          return { type: 'MultiLineString', coordinates: kept };
        }
        if (t === 'Polygon' || t === 'MultiPolygon') {
          const src = (t === 'Polygon') ? [nodeG.coordinates] : (Array.isArray(nodeG.coordinates) ? nodeG.coordinates : null);
          if (!src) throw new Refusal('unsupported-type', { path: path.slice(), type: t });
          let parts = [];
          for (let i = 0; i < src.length; i++) for (const p of cleanPolygon(src[i], (t === 'Polygon') ? c : c.concat([i]))) parts.push(p);
          if (!parts.length) return null;
          parts = repairBetweenParts(parts, c);
          if (!parts.length) return null;
          /* A Polygon that had to become several is a MultiPolygon, and that is a change to the
             geometry's own type — stated, not slipped in. */
          if (t === 'Polygon' && parts.length > 1) change('type-changed', path, { from: 'Polygon', to: 'MultiPolygon', parts: parts.length });
          if (t === 'MultiPolygon' && parts.length === 1) change('type-changed', path, { from: 'MultiPolygon', to: 'Polygon', parts: 1 });
          return (parts.length === 1) ? { type: 'Polygon', coordinates: parts[0] } : { type: 'MultiPolygon', coordinates: parts };
        }
        throw new Refusal('unsupported-type', { path: path.slice(), type: (typeof t === 'string') ? t : null });
      }

      let out;
      try { out = visit(g, []); }
      catch (e) { if (e instanceof Refusal) return NO(e.why, e.detail); throw e; }
      /* Everything was degenerate: an EMPTY ANSWER (ok:true, geometry:null) and not a failure — the
         same distinction §2.5.1 made for the ops, kept here on purpose. */
      const after = out ? validate(out, { limit: (opts && opts.limit != null) ? opts.limit : 200 }) : null;
      return { ok: true, geometry: out, value: null, changes: changes, remaining: after && after.ok ? after.value.problems : [] };
    }

    /* ── the dataset: what is true BETWEEN features (#R819) ───────────────────────────────────── */

    /* ══ VALIDITY IS ABOUT ONE GEOMETRY. A COVERAGE IS A CLAIM ABOUT A SET ════════════════════════
     *  validate() answers three stages — positions, the rings of one part, the parts of one
     *  MultiPolygon — and the block above it says, in as many words, that the fourth is a different
     *  subject and is not attempted: 「地物同士が重ならない」 and 「区域の間に隙間が無い」 are
     *  properties of a FEATURE COLLECTION, they need every feature of a layer at once, and they need
     *  A TOLERANCE SOMEBODY STATES. That paragraph was right about all three and wrong only about
     *  where the answer goes: the tolerance is stated BY THE CALLER, so the kernel does not have to
     *  invent one, and the predicates the answer is built from (the sweep, the boolean, the geodesic
     *  distance) all live here. So this stage is here, and it takes the statement as an argument.
     *
     *  ⚠ WHAT IT COSTS A READER TO NOT HAVE THIS, WHICH IS THE REASON IT EXISTS: two municipal
     *  polygons that are each perfectly valid ON THEIR OWN can overlap by a hectare, and a
     *  population joined to both counts that hectare's people TWICE; a hectare that falls between
     *  them belongs to nobody and its people are in no total at all. Neither is visible on a map and
     *  neither is a defect of either geometry — the defect exists only in the pair, and until now
     *  nothing in this app could be asked about it.
     *
     *  ⚠⚠⚠ AN OVERLAP IS NOT AUTOMATICALLY AN ERROR, AND THIS DOOR REFUSES TO ASSUME IT IS.
     *  IntMap deliberately draws sets that overlap: two claimants to the same ground in a historical
     *  layer are a DISPUTE, two records of the same place from two sources are a DUPLICATE, and the
     *  join between two surveys is a SEAM — three different things that no measurement can tell
     *  apart (.agents/rules/historical-verification.md §2-5). So the caller says which conditions
     *  are being asserted, in the same three words for each:
     *    · 'forbid' — a violation is a FINDING and the set does not conform;
     *    · 'report' — measure it and return the geometry, but the set still conforms (this is the
     *      historical-dispute case: 「重なりを見たいが、誤りではない」);
     *    · 'allow'  — do not compute it at all (the default for every condition).
     *  A call that asserts nothing is refused (`coverage-nothing-asked`) rather than answered with a
     *  vacuous 「conforms: true」 — a green verdict nobody asked for is the shape
     *  [[intmap-restate-the-defect-not-the-fix]] warns about.
     *
     *  ⚠ THE OUTPUT IS GEOMETRY, NOT A COUNT. 「重複が3件」 sends a reader nowhere. Every finding
     *  carries the overlapping polygon, the gap polygon or the unmatched linework, in [-180,180] and
     *  in the same GeoJSON this kernel's ops take — so `coverage` → `area`, `coverage` → draw, or
     *  `coverage` → `difference` are one step each, and the op layer can register the findings as a
     *  dataset without recomputing anything.
     *
     *  ⚠ WHAT IS MEASURED, AND WITH WHAT:
     *    · overlaps — the pairwise INTERSECTION through boolOpR, the same sweep-line every other op
     *      asks. Features that merely touch intersect in nothing and are not reported, which is the
     *      same 「interiors」 rule the between-parts stage states above.
     *    · gaps — the HOLES of the union of the whole set. A hole in the union is ground the set
     *      encloses and does not cover. ⚠ The space BETWEEN two disconnected groups is not a hole
     *      and is not reported as a gap; that is what `cover` is for. ⚠⚠ NEITHER IS A SLIVER
     *      PINCHED AT BOTH ENDS, and that residual is measured rather than assumed — the note at
     *      stage ② says what was built, what it returned, and which check does find it.
     *    · uncovered — `cover` minus the union, when the caller states the extent the set is
     *      supposed to fill.
     *    · edge mismatches — the analogue of PostGIS ST_CoverageInvalidEdges: an edge of one feature
     *      that lies ALONG an edge of another (collinear, sharing more than a point) without being
     *      the same edge. That is the defect a reader cannot see and cannot fix by hand — one
     *      polygon split its side at a vertex the neighbour does not have, so the two boundaries
     *      agree as lines and disagree as edges, and every re-noding of that set moves the border.
     *      An edge with no collinear neighbour at all is the OUTSIDE of the coverage and is not a
     *      defect.
     *
     *  ⚠ BOTH TOLERANCES ARE DISTANCES IN KILOMETRES AND BOTH ARE THE CALLER'S. A 1 µm sliver
     *  between two municipal boundaries is the float64 the file was written with, not a hole in the
     *  world — but WHICH width stops being float64 and starts being a hole is a statement about the
     *  survey that produced the data, and this file has no basis for it. Default 0 = measure exactly
     *  as written.
     *    · a gap is TOLERATED when eroding it by half the tolerance leaves nothing — i.e. when no
     *      circle of that diameter fits inside it, which is what 「細い」 means for a shape that may
     *      be 10 km long and 1 mm wide. The erosion is bufferKm's own negative buffer, so there is
     *      one offset rule in this file and not two; it is an inscribed approximation (see the
     *      header) and errs by r·(1−cos(π/steps)), 3 m on a 5 km radius, in the direction of eroding
     *      slightly LESS than asked.
     *    · `edgeToleranceKm` is THE DISTANCE WITHIN WHICH TWO BOUNDARIES ARE TAKEN TO BE DESCRIBING
     *      THE SAME BORDER, which is the same thing PostGIS's tolerance is and is NOT only a
     *      forgiveness. It forgives in one direction — two edges whose ends match within it ARE the
     *      same edge, so the metre of rounding between two surveys of one border stops being a
     *      finding — and it widens in the other: two boundaries that run along each other within it
     *      without matching are a disagreement, which is how a sliver pinched at both ends (above)
     *      is found at all. At 0 it means what it says: only an exactly shared line is compared.
     *      ⚠ Measured as GEODESIC distances (haversineKm, pointToLinearKm), never as degrees: a
     *      tolerance in degrees is a different distance at 60°N than at the equator, and the
     *      boundary files this reads are written at both.
     *
     *  ⚠ NO REPAIR, AND THAT IS A DECISION RATHER THAN AN OMISSION. Every fix for these defects is a
     *  CLAIM ABOUT THE DATA that geometry cannot supply: which of a gap's two neighbours should
     *  swallow it, which of two overlapping claimants owns the disputed hectare, which of two
     *  vertices is the surveyed one and which is the slip. repair() above may only do things that
     *  move no position, and none of these qualify — snapping a coverage moves vertices somebody
     *  measured. So the findings come back AS GEOMETRY and the caller applies its own stated rule
     *  with the ops that already exist (difference to cut an overlap out of one side, union to give
     *  a gap to a neighbour). ⚠ If a repair is ever added it must enumerate what it moved and which
     *  feature the ground came from, exactly as repair()'s `changes` does.
     *
     *  ⚠ THE SEAM IS HANDLED PER PAIR, NOT IN ONE GLOBAL PLANE. Aligning every feature to the first
     *  one breaks down for a worldwide set — two neighbours either side of the rounding boundary of
     *  alignTo's `k` land a whole turn apart — so the bounding-box prune canonicalises each box into
     *  [-180,180] AND KEEPS A SECOND COPY of any box that straddles the cut (the cylinder has two
     *  ends and a shape on the seam is at both), and every pair test then aligns its own two
     *  operands. A missed alignment can only cost a finding, never invent one. */

    /* SAME_EPS is a WIDTH IN DEGREES and everything below is a width in KILOMETRES, so it is
       converted ONCE, here, from the same radius every distance in this file uses — 1e-12° is
       1.1e-10 km ≈ 0.1 µm along a meridian. It is the FLOOR under a caller's tolerance and never a
       policy: at tolerance 0 it is what keeps float64 noise on an exactly shared edge from being
       read as a disagreement. */
    function epsKm() { const R = earthKm(); return (R == null) ? null : SAME_EPS * D2R * R; }

    const COVERAGE_MODES = ['forbid', 'report', 'allow'];

    function coverageGeometry(item) {
      if (!item || typeof item !== 'object') return null;
      /* A Feature is accepted because that is what a layer holds, and its properties are NOT read:
         which column names a unit is the dataset layer's question, and a geometry kernel that
         started reading attributes would be answering it in a second place. */
      if (item.type === 'Feature') return (item.geometry && typeof item.geometry === 'object') ? item.geometry : null;
      return item;
    }

    /* One box per part of a multi, in the plane toMulti left it in (rings unwrapped, so a
       seam-crossing part reads 179 → 181). */
    function multiBoxes(multi) {
      const out = [];
      for (const part of (multi || [])) {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const ring of part) for (const p of ring) {
          if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0];
          if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1];
        }
        if (x0 !== Infinity) out.push([x0, y0, x1, y1]);
      }
      return out;
    }

    /* A box moved by whole turns until its centre is inside [-180,180], plus the copy at the other
       end of the cut when it straddles ±180. ⚠ Two entries for one shape is not a duplicate
       finding: every caller below keys what it has already reported on the PAYLOAD, not on the box. */
    function canonBoxes(box, of, out) {
      const k = Math.round(((box[0] + box[2]) / 2) / 360);
      const x0 = box[0] - k * 360, x1 = box[2] - k * 360;
      out.push({ x0: x0, y0: box[1], x1: x1, y1: box[3], of: of });
      if (x0 < -180) out.push({ x0: x0 + 360, y0: box[1], x1: x1 + 360, y1: box[3], of: of });
      else if (x1 > 180) out.push({ x0: x0 - 360, y0: box[1], x1: x1 - 360, y1: box[3], of: of });
    }

    function boxesTouch(a, b) {
      for (const s of a) for (const t of b) {
        if (s.x1 < t.x0 - SAME_EPS || t.x1 < s.x0 - SAME_EPS) continue;
        if (s.y1 < t.y0 - SAME_EPS || t.y1 < s.y0 - SAME_EPS) continue;
        return true;
      }
      return false;
    }

    /* Every pair of DIFFERENT features whose boxes meet, once each, through the one sweep. */
    function coveragePairs(feats, onPair) {
      const boxes = [];
      for (const f of feats) for (const b of multiBoxes(f.multi)) canonBoxes(b, f, boxes);
      const seen = new Set();
      sweepBoxes(boxes, (s, t) => {
        if (s.of === t.of) return true;
        const a = (s.of.i <= t.of.i) ? s.of : t.of;
        const b = (a === s.of) ? t.of : s.of;
        const key = a.i + ':' + b.i;
        if (seen.has(key)) return true;
        seen.add(key);
        return onPair(a, b) !== false;
      });
    }

    /* ── edges: the shared boundary, vertex for vertex ────────────────────────────────────────── */

    function coverageSegments(feats) {
      const segs = [];
      for (const f of feats) for (const part of f.multi) for (let r = 0; r < part.length; r++) {
        const pts = part[r], n = pts.length;
        /* Holes too: the inner boundary of a doughnut is shared with whatever sits in the hole, and
           an enclave whose edges do not match its host is the same defect as any other. */
        for (let e = 0; e < n; e++) segs.push({ f: f, r: r, e: e, a: pts[e], b: pts[(e + 1) % n], bad: false });
      }
      return segs;
    }

    /* `t` written in the 360° window nearest to `s`. Two edges that really lie along each other have
       midpoints less than a degree apart once the right turn is chosen, so the rounding is not
       close; two that do not are left where they are and fail the tests below anyway. */
    function shiftSeg(t, s) {
      const dx = 360 * Math.round((((s.a[0] + s.b[0]) / 2) - ((t.a[0] + t.b[0]) / 2)) / 360);
      return dx ? { a: [t.a[0] + dx, t.a[1]], b: [t.b[0] + dx, t.b[1]] } : t;
    }

    /* Do these two edges lie along each other WITHOUT being the same edge — the coverage defect
       ST_CoverageInvalidEdges names. Returns the overlapping stretch (as it runs on `s`) or null.
       ⚠ The parameter along `s` is computed in the lon/lat plane and CHOOSES points only; every
       distance compared against the tolerance is geodesic, which is the same division of labour
       pointToLinearKm's own note describes. */
    function edgesDisagree(s, t0, tol) {
      const t = shiftSeg(t0, s);
      if ((haversineKm(s.a, t.a) <= tol && haversineKm(s.b, t.b) <= tol)
        || (haversineKm(s.a, t.b) <= tol && haversineKm(s.b, t.a) <= tol)) return null;   /* the same edge */
      const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1];
      const len2 = dx * dx + dy * dy;
      if (!(len2 > 0)) return null;
      const par = (p) => ((p[0] - s.a[0]) * dx + (p[1] - s.a[1]) * dy) / len2;
      let u0 = par(t.a), u1 = par(t.b);
      if (u0 > u1) { const z = u0; u0 = u1; u1 = z; }
      const lo = Math.max(0, u0), hi = Math.min(1, u1);
      if (!(hi > lo)) return null;
      const at = (u) => [s.a[0] + dx * u, s.a[1] + dy * u];
      const p0 = at(lo), p1 = at(hi);
      /* Meeting in at most a point — two boundaries that cross or touch at a corner share no
         stretch, and a stretch shorter than the tolerance is not a stretch the caller can see. */
      if (haversineKm(p0, p1) <= tol) return null;
      /* Both ends of the common stretch lie ON the other edge: asked of the stretch rather than of
         the endpoints, because a short edge lying inside a long one has endpoints nowhere near it
         and a test on those would answer about the wrong pair. */
      if (pointToLinearKm(p0, t.a, t.b) > tol) return null;
      if (pointToLinearKm(p1, t.a, t.b) > tol) return null;
      return [p0, p1];
    }

    /* A 2-position line put back inside [-180,180]: shifted by whole turns, and cut at the meridian
       when it straddles it — the same rule splitBack applies to a ring, for the one case a ring
       splitter cannot be handed (a single edge). The latitude at the cut is the planar interpolation
       _splitPolyToWindows also uses, so an edge and the ring it came from are cut at the same
       latitude. */
    function lineIntoWindow(seg) {
      const k = Math.round(((seg[0][0] + seg[1][0]) / 2) / 360);
      const a = [seg[0][0] - k * 360, seg[0][1]], b = [seg[1][0] - k * 360, seg[1][1]];
      const side = (a[0] > 180) ? 1 : (a[0] < -180) ? -1 : (b[0] > 180) ? 1 : (b[0] < -180) ? -1 : 0;
      if (!side) return [[a, b]];
      const cut = side * 180;
      const span = b[0] - a[0];
      if (!span) return [[a, b]];
      const u = (cut - a[0]) / span;
      if (!(u > 0 && u < 1)) return [[a, b]];
      const lat = a[1] + (b[1] - a[1]) * u;
      const far = (p) => ((p[0] * side > 180) ? [p[0] - side * 360, p[1]] : p);
      return [[far(a), (a[0] * side > 180) ? [-cut, lat] : [cut, lat]],
      [(a[0] * side > 180) ? [cut, lat] : [-cut, lat], far(b)]];
    }

    function linesGeometry(segs) {
      const out = [];
      for (const s of segs) for (const piece of lineIntoWindow(s)) out.push([[piece[0][0], piece[0][1]], [piece[1][0], piece[1][1]]]);
      if (!out.length) return null;
      return (out.length === 1) ? { type: 'LineString', coordinates: out[0] } : { type: 'MultiLineString', coordinates: out };
    }

    /* ── gaps ─────────────────────────────────────────────────────────────────────────────────── */

    /* Which features touch this ring. A gap's vertices come from the union of the set, so each of
       them lies on the boundary of at least one feature — asked that way rather than by distance,
       because 「近い」 needs a threshold and 「この地物の境界の上にある」 does not. */
    function ringNeighbours(ring, feats) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const p of ring) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
      if (x0 === Infinity) return [];
      const rb = [];
      canonBoxes([x0, y0, x1, y1], null, rb);
      const out = [];
      for (const f of feats) {
        if (!boxesTouch(rb, f.boxes)) continue;
        const pts = alignTo([ring], f.multi)[0];
        let hit = false;
        for (const part of f.multi) { for (const r of part) { for (const p of pts) if (onBoundary(p, r)) { hit = true; break; } if (hit) break; } if (hit) break; }
        if (hit) out.push(f.i);
      }
      return out;
    }

    /* Is this piece of ground narrower, everywhere, than the caller's tolerance: eroding it by half
       the tolerance leaves nothing. ⚠ The three answers are three answers — tolerated, not
       tolerated, and NOT MEASURABLE — and the third is reported as itself rather than folded into
       either (.agents/rules/one-pass-or-a-reason.md §5: 「確認できなかった」 is not 「失敗した」). */
    function narrowerThan(geom, tolKm) {
      if (!(tolKm > 0)) return { tolerated: false, erosion: 'not-asked' };
      const r = bufferKmR(geom, -tolKm / 2);
      if (!r.ok) return { tolerated: false, erosion: 'unmeasured', why: r.why };
      return { tolerated: r.geometry == null, erosion: (r.geometry == null) ? 'empty' : 'survives' };
    }

    /* Each part of a geometry on its own, so a finding is one piece of ground rather than a bag. */
    function partsAsPolygons(g) {
      if (!g) return [];
      if (g.type === 'Polygon') return [g];
      if (g.type === 'MultiPolygon') return (g.coordinates || []).map((rings) => ({ type: 'Polygon', coordinates: rings }));
      return [];
    }

    /* ── coverage ─────────────────────────────────────────────────────────────────────────────── */

    /* coverage(features, opts) →
         { ok:true, value: {
             conforms,                       ← nothing the caller FORBADE was found
             asked:     { overlaps, gaps, edges, cover, gapToleranceKm, edgeToleranceKm },
             counts:    { features, areal, overlap, gap, uncovered, edge, tolerated },
             findings:  [{ kind, features:[i…], geometry, detail }],   ← forbidden, and found
             tolerated: [{ … same shape … }],                          ← 'report', or within tolerance
             truncated } }
         { ok:false, why }
       `kind` is one of 'overlap' | 'gap' | 'uncovered' | 'edge-mismatch'; `features` holds INDEXES
       INTO THE ARRAY THE CALLER PASSED (a gap's are its neighbours, an uncovered piece's is empty),
       and `geometry` is GeoJSON in [-180,180] — a Polygon for the first three, a LineString or
       MultiLineString for the fourth. */
    function coverage(items, opts) {
      const list = Array.isArray(items) ? items : null;
      if (!list || !list.length) return NO('missing-geometry');
      const o = opts || {};
      const mode = (v) => ((v == null) ? 'allow' : String(v));
      const wantOverlaps = mode(o.overlaps), wantGaps = mode(o.gaps), wantEdges = mode(o.edges);
      const asked = [['overlaps', wantOverlaps], ['gaps', wantGaps], ['edges', wantEdges]];
      for (const pair of asked) {
        if (COVERAGE_MODES.indexOf(pair[1]) < 0) return NO('coverage-unknown-condition', { condition: pair[0], got: pair[1], expected: COVERAGE_MODES.slice() });
      }
      const cover = (o.cover && typeof o.cover === 'object') ? o.cover : null;
      if (o.cover != null && !cover) return NO('coverage-bad-extent', { got: (o.cover === null) ? 'null' : typeof o.cover });
      if (wantOverlaps === 'allow' && wantGaps === 'allow' && wantEdges === 'allow' && !cover) return NO('coverage-nothing-asked', { expected: ['overlaps', 'gaps', 'edges', 'cover'] });
      const gapTol = (o.gapToleranceKm == null) ? 0 : +o.gapToleranceKm;
      const edgeTol = (o.edgeToleranceKm == null) ? 0 : +o.edgeToleranceKm;
      if (!(isFinite(gapTol) && gapTol >= 0)) return NO('bad-tolerance', { which: 'gapToleranceKm', got: o.gapToleranceKm });
      if (!(isFinite(edgeTol) && edgeTol >= 0)) return NO('bad-tolerance', { which: 'edgeToleranceKm', got: o.edgeToleranceKm });
      if (!available()) return NO('clipper-unavailable');
      const eps = epsKm();
      if (eps == null) return NO('geodesy-unavailable');

      const limit = (o.limit != null) ? Math.max(0, o.limit | 0) : 200;
      const findings = [], tolerated = [];
      const counts = { features: list.length, areal: 0, overlap: 0, gap: 0, uncovered: 0, edge: 0, tolerated: 0 };
      const bucket = { 'overlap': 'overlap', 'gap': 'gap', 'uncovered': 'uncovered', 'edge-mismatch': 'edge' };
      let truncated = false;
      /* Cap retained geometries only. A report-only finding must never hide a forbidden one
         or stop the check; keep forbidden findings first when the two compete for space. */
      function add(keep, kind, feats, geometry, detail) {
        const forbidden = keep === 'forbid';
        counts[forbidden ? bucket[kind] : 'tolerated']++;
        if (limit && (findings.length + tolerated.length) >= limit) {
          truncated = true;
          if (forbidden && tolerated.length) tolerated.pop();
          else return;
        }
        (forbidden ? findings : tolerated).push({ kind, features: feats || [], geometry: geometry || null, detail: detail || null });
      }

      /* Every input converted ONCE, through the same door the ops use. A feature with no interior
         (a point layer, a null geometry) is not a coverage defect and is not an error either — it is
         counted and skipped, and `counts.areal` is what the rest of the answer is about. */
      const feats = [];
      for (let i = 0; i < list.length; i++) {
        const g = coverageGeometry(list[i]);
        if (!g) continue;
        const m = toMulti(g);
        if (m === null) return NO('geometry-wraps-world', { feature: i });
        if (!m.length) continue;
        const boxes = [];
        for (const b of multiBoxes(m)) canonBoxes(b, null, boxes);
        feats.push({ i: i, geom: g, multi: m, boxes: boxes });
      }

      counts.areal = feats.length;
      /* ① overlaps — the pairwise intersection, through the same sweep-line every op asks. */
      if (wantOverlaps !== 'allow' && feats.length > 1) {
        let refusal = null;
        coveragePairs(feats, (a, b) => {
          const r = boolOpR('intersection', a.geom, b.geom);
          if (!r.ok) { refusal = r; return false; }
          if (!r.geometry) return true;                    /* disjoint, or touching: no common interior */
          for (const piece of partsAsPolygons(r.geometry)) add(wantOverlaps, 'overlap', [a.i, b.i], piece, null);
          return true;
        });
        if (refusal) return refusal;
      }

      /* ② and ③ — both need the union of the whole set, so it is computed once. */
      let united = null;
      if (wantGaps !== 'allow' || cover) {
        const u = unionR(feats.map((f) => f.geom));
        if (!u.ok) return u;
        united = u.geometry;
      }

      /* ② gaps — the HOLES of that union: ground the set encloses and does not cover.
         ⚠⚠⚠ AND A PINCHED SLIVER IS NOT A HOLE, WHICH IS MEASURED HERE RATHER THAN ASSUMED. A
         square whose neighbour draws the shared side 5.6 cm into its own ground leaves a lens of
         nobody’s land between them — and because the two boundaries MEET at the two ends of that
         lens, the sweep-line returns the union as two parts touching at two points, with no inner
         ring anywhere. A complement taken against an enclosing frame does not find it either, and
         that was built and measured before this comment was written: `difference(frame, set)`
         comes back as ONE part carrying the two features as holes, because the lens is connected
         to the outside THROUGH those two points. Any construction that asks a boolean engine
         「which components are enclosed」 gets the same answer, so that machinery was removed
         rather than kept for the shape of it.
         ⇒ THE PINCHED CASE IS FOUND BY THE EDGE CHECK, at a matching distance the caller states:
         the two boundaries run along each other within that distance and are not the same edge.
         A reader who wants slivers asks `edges` with `edgeToleranceKm`, and this note is here so
         that 「gaps: forbid が 0 件」 is not read as 「隙間は無い」.
         ⚠ The space BETWEEN two disconnected groups is not a hole either, and that one is what
         `cover` is for. */
      if (wantGaps !== 'allow' && united) {
        for (const part of partsAsPolygons(united)) {
          const rings = part.coordinates || [];
          for (let r = 1; r < rings.length; r++) {
            const ring = ringPositions(rings[r]);
            if (ring.length < 3) continue;
            const hole = { type: 'Polygon', coordinates: [closeRing(ring)] };
            const narrow = narrowerThan(hole, gapTol);
            const detail = { toleranceKm: gapTol, erosion: narrow.erosion };
            if (narrow.why) detail.why = narrow.why;
            add(narrow.tolerated ? 'report' : wantGaps, 'gap', ringNeighbours(ring, feats), hole, detail);
          }
        }
      }

      /* ③ uncovered — the extent the caller says the set fills, minus what it fills. */
      if (cover) {
        const d = united ? boolOpR('difference', cover, united) : OK(cover);
        if (!d.ok) return d;
        if (d.geometry) {
          for (const piece of partsAsPolygons(d.geometry)) {
            const narrow = narrowerThan(piece, gapTol);
            const detail = { toleranceKm: gapTol, erosion: narrow.erosion };
            if (narrow.why) detail.why = narrow.why;
            add(narrow.tolerated ? 'report' : 'forbid', 'uncovered', [], piece, detail);
          }
        }
      }

      /* ④ edge mismatches — collected per feature, because the linework a reader has to go and fix
         belongs to one polygon's boundary even though the defect is in the pair. */
      if (wantEdges !== 'allow' && feats.length > 1) {
        const tol = Math.max(edgeTol, eps);
        const segs = coverageSegments(feats);
        const boxes = [];
        for (const s of segs) canonBoxes([Math.min(s.a[0], s.b[0]), Math.min(s.a[1], s.b[1]), Math.max(s.a[0], s.b[0]), Math.max(s.a[1], s.b[1])], s, boxes);
        const perFeature = new Map();
        sweepBoxes(boxes, (p, q) => {
          const s = p.of, t = q.of;
          if (s.f === t.f) return true;                     /* one feature's own edges are validate()'s subject */
          if (!edgesDisagree(s, t, tol)) return true;
          for (const seg of [s, t]) {
            if (seg.bad) continue;
            seg.bad = true;
            if (!perFeature.has(seg.f.i)) perFeature.set(seg.f.i, []);
            perFeature.get(seg.f.i).push([seg.a, seg.b]);
          }
          return true;
        });
        const order = Array.from(perFeature.keys()).sort((x, y) => x - y);
        for (const fi of order) {
          const lines = perFeature.get(fi);
          add(wantEdges, 'edge-mismatch', [fi], linesGeometry(lines), { edges: lines.length, toleranceKm: edgeTol });
        }
      }

      return {
        ok: true,
        value: {
          conforms: counts.overlap + counts.gap + counts.uncovered + counts.edge === 0,
          asked: { overlaps: wantOverlaps, gaps: wantGaps, edges: wantEdges, cover: !!cover, gapToleranceKm: gapTol, edgeToleranceKm: edgeTol },
          counts: counts,
          findings: findings,
          tolerated: tolerated,
          truncated: truncated,
        },
      };
    }

    /* ══ (gis-foundation-refine) THE MEASURES A SHAPE HAS OF ITSELF ══════════════════════════════════
       bbox, centroid, a point on the surface, the convex hull and a simplification were not in this
       kernel, so every reader that needed one wrote its own: MEASURED in js/ at the time of writing,
       about fifteen bounding boxes, six centroids and three Douglas–Peuckers, nearly all of them on raw
       degrees — a box across ±180 that is the whole world, a centroid of Fiji in the Atlantic. These are
       the kernel's, on the kernel's own seam and pole rules, so a reader can ask instead of copying.
       Each one is a door in the readable shape (`attempt`) and a plain name that answers its value or
       null. */

    /* [w, s, e, n]. Longitude is the complement of the widest gap across all
       pieces. Coordinate-linear rings take their vertex extent and great-circle
       line segments include their latitude extrema. At an arc's pole every
       longitude describes the same point, so retain the full longitude range. */
    function bboxR(g) {
      if (!g || typeof g !== 'object') return NO('missing-geometry');
      const multi = toMulti(g);
      if (multi === null) return NO('geometry-wraps-world');
      const lines = lineEdges(g);
      if (!lines) return NO('edge-antipodal');
      const spans = [];
      let s = Infinity, n = -Infinity;
      const take = (pts) => {
        const r = lonRange(pts);
        if (!r) return;
        spans.push(r);
        for (const p of pts) { s = Math.min(s, p[1]); n = Math.max(n, p[1]); }
      };
      for (const p of lines.isolated) take([p]);
      for (const arc of lines.arcs) {
        take(unwrapWalk([arc.a, arc.b], false));
        const zMax = Math.atan2(arc.tangent[2], arc.origin[2]);
        const zMin = zMax > 0 ? zMax - Math.PI : zMax + Math.PI;
        for (const t of [zMax, zMin]) if (onArc(t, arc)) {
          const lat = posOf(arc.at(Math.max(0, Math.min(1, t / arc.angle))).v)[1];
          if (Math.abs(lat) >= 90) spans.push([-180, 180]);
          s = Math.min(s, lat); n = Math.max(n, lat);
        }
      }
      for (const part of multi) for (const ring of part) take(ring);
      if (!spans.length) return OKV(null);
      const ivs = [];
      let full = false;
      for (const r of spans) {
        if (r[1] - r[0] >= 360 - SAME_EPS) { full = true; break; }
        const lo = ((((r[0] + 180) % 360) + 360) % 360) - 180;
        ivs.push([lo, lo + (r[1] - r[0])]);
      }
      if (!full) {
        ivs.sort((x, y) => x[0] - y[0]);
        const merged = [];
        for (const iv of ivs) { const last = merged[merged.length - 1]; if (last && iv[0] <= last[1] + SAME_EPS) last[1] = Math.max(last[1], iv[1]); else merged.push(iv.slice()); }
        /* the last interval can run past +180 into the first */
        while (merged.length > 1 && merged[merged.length - 1][1] >= merged[0][0] + 360 - SAME_EPS) { merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], merged[0][1] + 360); merged.shift(); }
        if (merged.some((iv) => iv[1] - iv[0] >= 360 - SAME_EPS)) full = true;
        else {
          let best = -1, w = 0, e = 0;
          for (let i = 0; i < merged.length; i++) {
            const next = (i + 1 < merged.length) ? merged[i + 1][0] : merged[0][0] + 360;
            const gap = next - merged[i][1];
            if (gap > best) { best = gap; e = merged[i][1]; w = next; }
          }
          if (best <= SAME_EPS) full = true;
          else {
            while (w >= 180) w -= 360; while (w < -180) w += 360;
            while (e > 180) e -= 360; while (e <= -180) e += 360;
            return OKV([w, s, e, n]);
          }
        }
      }
      return OKV([-180, s, 180, n]);
    }
    function bbox(g) { const r = bboxR(g); return r.ok ? r.value : null; }

    /* ── the centroid ─────────────────────────────────────────────────────────────────────────── */

    /* ∫₀¹ sin(α+βt) dt and ∫₀¹ cos(α+βt) dt, exactly (the sinc form has no cancellation at small β). */
    function sincHalf(b) { const x = b / 2; return (Math.abs(x) < 1e-4) ? 1 - x * x / 6 : Math.sin(x) / x; }
    function intSin(a, b) { return Math.sin(a + b / 2) * sincHalf(b); }
    function intCos(a, b) { return Math.cos(a + b / 2) * sincHalf(b); }
    /* ∫₀¹ t·sin(α+βt) dt and ∫₀¹ t·cos(α+βt) dt. The closed form divides by β², so below |β| = 0.1 the
       series Σ βᵏ/(k!(k+2))·f⁽ᵏ⁾(α) is used (eleven terms: the next is below 1e-19). */
    function intTSinCos(a, b) {
      if (Math.abs(b) >= 0.1) {
        const s1 = Math.sin(a + b), c1 = Math.cos(a + b), s0 = Math.sin(a), c0 = Math.cos(a);
        return [(-c1 * b + s1 - s0) / (b * b), (s1 * b + c1 - c0) / (b * b)];
      }
      const ds = [Math.sin(a), Math.cos(a), -Math.sin(a), -Math.cos(a)];
      let ts = 0, tc = 0, bk = 1, fact = 1;
      for (let k = 0; k <= 10; k++) {
        if (k) { bk *= b; fact *= k; }
        const w = bk / (fact * (k + 2));
        ts += w * ds[k % 4]; tc += w * ds[(k + 1) % 4];
      }
      return [ts, tc];
    }

    /* One ring's ∬ p·dA and ∬ dA over the region it bounds IN THE KERNEL'S PLANE (edges straight in
       lon/lat — the region pointInGeometry and the sweep line read), where p is the unit vector and
       dA = cos φ dλ dφ: Green's theorem with Q = ∫ f dλ, integrated along each straight edge in
       closed form. Signed by the ring's direction. ⚠ Every term but two is periodic in λ, and those
       two (λ·cos φ, λ·sin 2φ / 2) integrate to 0 round any closed ring when λ is shifted by a turn —
       so a ring written at +179 or at −181 gives the same vector, and a band or cap stated one turn
       wide integrates as the ground it is. */
    function ringMoments(pts) {
      let X = 0, Y = 0, Z = 0, A = 0;
      for (let i = 0, n = pts.length; i < n; i++) {
        const a = pts[i], b = pts[(i + 1) % n];
        const l0 = a[0] * D2R, p0 = a[1] * D2R, dl = (b[0] - a[0]) * D2R, dp = (b[1] - a[1]) * D2R;
        if (dp === 0) continue;
        /* cos²φ sinλ = sinλ/2 + [sin(λ+2φ) + sin(λ−2φ)]/4, and the same with cos for −cos²φ cosλ */
        X += dp * (intSin(l0, dl) / 2 + (intSin(l0 + 2 * p0, dl + 2 * dp) + intSin(l0 - 2 * p0, dl - 2 * dp)) / 4);
        Y -= dp * (intCos(l0, dl) / 2 + (intCos(l0 + 2 * p0, dl + 2 * dp) + intCos(l0 - 2 * p0, dl - 2 * dp)) / 4);
        const tz = intTSinCos(2 * p0, 2 * dp), ta = intTSinCos(p0, dp);
        Z += dp * (l0 * intSin(2 * p0, 2 * dp) + dl * tz[0]) / 2;
        A += dp * (l0 * intCos(p0, dp) + dl * ta[1]);
      }
      return { v: [X, Y, Z], area: A };
    }

    /* The areal parts of g, each ring aligned into its shell's window and weighed: [{ rings, area, v }]. */
    function arealParts(multi) {
      const out = [];
      for (const part of multi) {
        const rings = part.map((r, i) => (i ? alignTo([r], [part[0]])[0] : r));
        let area = 0, v = [0, 0, 0];
        for (let i = 0; i < rings.length; i++) {
          const m = ringMoments(rings[i]);
          const sgn = ((m.area < 0) ? -1 : 1) * (i ? -1 : 1);
          area += sgn * m.area; v = vlin(v, 1, m.v, sgn);
        }
        out.push({ rings: rings, area: area, v: v });
      }
      return out;
    }

    /* Spherical, in the highest dimension present: an area-weighted mean of the unit vector over
       the region (holes subtract), else a length-weighted one along the lines' great-circle edges
       (the curve lengthKm measures: an arc a→b contributes (a + b)·tan(θ/2)), else the mean of the
       points' unit vectors. Projected back to the sphere. ⚠ REFUSED BY NAME WHEN THE VECTORS CANCEL
       (`centroid-undefined`) — two antipodal points, a band symmetric about the equator: the mean
       has no direction, and any point named would be a guess. */
    function centroidR(g) {
      if (!g || typeof g !== 'object') return NO('missing-geometry');
      const multi = toMulti(g);
      if (multi === null) return NO('geometry-wraps-world');
      let v = null, weight = 0, dimension = null;
      if (multi.length) {
        dimension = 2; v = [0, 0, 0];
        for (const p of arealParts(multi)) { v = vlin(v, 1, p.v, 1); weight += p.area; }
      }
      if (!v || !(weight > 0)) {
        const lines = linesOf(g).map((l) => l.filter(isPos)).filter((l) => l.length > 1);
        let lv = [0, 0, 0], len = 0;
        for (const l of lines) for (let i = 1; i < l.length; i++) {
          const a = vecOf(l[i - 1]), b = vecOf(l[i]), th = vangle(a, b);
          if (!(th > AXIS_EPS)) continue;
          if (Math.PI - th <= AXIS_EPS) return NO('edge-antipodal', { edge: [l[i - 1], l[i]] });
          lv = vlin(lv, 1, vlin(a, 1, b, 1), Math.tan(th / 2)); len += th;
        }
        if (len > 0) { v = lv; weight = len; dimension = 1; }
      }
      if (!v || !(weight > 0)) {
        const pts = pointsOf(g).concat(...linesOf(g).map((l) => l.filter(isPos)));
        if (!pts.length) return NO('geometry-empty');
        v = [0, 0, 0];
        for (const p of pts) v = vlin(v, 1, vecOf(p), 1);
        weight = pts.length; dimension = 0;
      }
      if (!(vlen(v) > AXIS_EPS * weight)) return NO('centroid-undefined', { dimension: dimension });
      return { ok: true, geometry: { type: 'Point', coordinates: posOf(v) }, dimension: dimension };
    }
    function centroid(g) { return centroidR(g).geometry; }

    /* A position GUARANTEED to be in the shape — what a label or a 「この区域の代表点」 needs, and what
       a centroid is not (the centroid of a C or of a ring with a hole lies in the gap):
         · areal: on a scanline through the part with the most area, between two vertex latitudes,
           at the middle of the widest stretch the parity calls inside (interiorPoints — the same walk
           the validity stage probes with); and it is CHECKED against pointInGeometry before it is
           returned, so the guarantee is the door's and not an argument;
         · lineal: an interior vertex of a line, the one nearest the centroid (as GEOS does); a line of
           two positions gives an end — every candidate is a position of the line itself;
         · points: the member nearest the centroid. */
    function pointOnSurfaceR(g) {
      if (!g || typeof g !== 'object') return NO('missing-geometry');
      const multi = toMulti(g);
      if (multi === null) return NO('geometry-wraps-world');
      const wrap = (p, dimension) => { let x = p[0]; while (x > 180) x -= 360; while (x < -180) x += 360; return { ok: true, geometry: { type: 'Point', coordinates: [x, p[1]] }, dimension: dimension }; };
      if (multi.length) {
        const parts = arealParts(multi).sort((x, y) => Math.abs(y.area) - Math.abs(x.area));
        for (const part of parts) {
          for (const p of interiorPoints(part.rings.map((pts) => ({ pts: pts })), 16)) {
            const cand = wrap(p, 2);
            if (pointInGeometry(cand.geometry.coordinates, g)) return cand;
          }
        }
        return NO('geometry-empty', { dimension: 2, interior: false });
      }
      const c = centroidR(g);
      const cv = c.ok ? vecOf(c.geometry.coordinates) : null;
      const nearest = (cands) => { let best = null, bd = Infinity; for (const p of cands) { const d = cv ? vangle(cv, vecOf(p)) : 0; if (d < bd) { bd = d; best = p; } } return best; };
      const lines = linesOf(g).map((l) => l.filter(isPos)).filter((l) => l.length > 1);
      if (lines.length) {
        const inner = [];
        for (const l of lines) for (let i = 1; i < l.length - 1; i++) inner.push(l[i]);
        const ends = [];
        for (const l of lines) ends.push(l[0], l[l.length - 1]);
        return wrap(nearest(inner.length ? inner : ends), 1);
      }
      const pts = pointsOf(g).concat(...linesOf(g).map((l) => l.filter(isPos)));
      if (!pts.length) return NO('geometry-empty');
      return wrap(nearest(pts), 0);
    }
    function pointOnSurface(g) { return pointOnSurfaceR(g).geometry; }

    /* ── the convex hull ──────────────────────────────────────────────────────────────────────── */

    /* The largest relative error the sphere itself carries against WGS 84 (0.561 %, measured —
       docs/GIS-CORE.md §2.4.1). ⚠ The same number is js/gis-voronoi.js SPHERE_REL_ERR (its canonical
       home, published as sphereRelError()); it is restated here because this factory is shipped to
       the other thread as its own source and can read nothing beside it. Expires when this layer
       measures on the ellipsoid. A great-circle edge written as lon/lat chords is cut until each chord
       strays from the arc by less than this fraction of half the arc — finer is precision the
       surface does not have. */
    const SPHERE_REL_ERR = 0.0056;

    /* One great-circle arc u→w as positions with continuous longitude (from `ref`), u included and w
       excluded, cut until every chord is within SPHERE_REL_ERR of half its arc. */
    function arcPositions(u, w, ref, out, where) {
      const stack = [[u, w, 0]];
      const pending = [];
      while (stack.length) {
        const [a, b, depth] = stack.pop();
        const m = vunit(vlin(a, 1, b, 1));
        const th = vangle(a, b);
        const pa = posOf(a, ref), pb = posOf(b, pa[0]);
        const dev = m ? vangle(vecOf([(pa[0] + pb[0]) / 2, (pa[1] + pb[1]) / 2]), m) : 0;
        if (!m || depth >= BUFFER_MAX_DEPTH || dev <= SPHERE_REL_ERR * th / 2) { pending.push(a); continue; }
        stack.push([m, b, depth + 1], [a, m, depth + 1]);
      }
      for (const v of pending) { const p = where(v, ref); out.push(p); ref = p[0]; }
      return ref;
    }

    /* The spherical convex hull: the smallest spherically convex set holding every position — the
       hull of their unit vectors' cone. Incremental: a triangle, then each position either inside
       (skipped) or seen from outside by one contiguous run of edges, which it replaces.
       ⚠ IT EXISTS ONLY IN AN OPEN HEMISPHERE (Gordan: otherwise the origin is in the vectors' convex
       hull and the cone is the whole space), and a position whose antipode is in the hull so far is
       exactly the one that breaks it — refused by name (`hull-not-in-hemisphere`), not drawn as
       something smaller. Degenerate input answers in its own dimension: one position is a Point,
       positions on one great circle (within a half-turn) a LineString of its two ends. The edges are
       great-circle arcs, written as lon/lat chords cut finely enough (SPHERE_REL_ERR); a hull round a
       pole is closed along the pole, as a cap is. */
    function convexHullR(g) {
      if (!g || typeof g !== 'object') return NO('missing-geometry');
      const multi = toMulti(g);
      if (multi === null) return NO('geometry-wraps-world');
      const vs = [];
      /* the hull's vertices are written as the positions they were given, not as their vectors read
         back (which differ in the last bits); only the points cut into an edge are computed */
      const given = new Map();
      /* one entry per place on the sphere (a seam or a pole spelled twice is one place); positions
         closer than AXIS_EPS but not equal are kept and read as one by the tolerances below */
      const seen = new Set();
      const add = (p) => {
        const key = (Math.abs(p[1]) >= 90) ? 'pole' + Math.sign(p[1]) : ((((p[0] % 360) + 540) % 360) - 180) + ',' + p[1];
        if (seen.has(key)) return;
        seen.add(key);
        const v = vecOf(p); vs.push(v); given.set(v, [p[0], p[1]]);
      };
      const where = (v, ref) => {
        const p = given.get(v);
        if (!p) return posOf(v, ref);
        let lon = p[0];
        if (ref != null && Math.abs(p[1]) < 90) { while (lon - ref > 180) lon -= 360; while (ref - lon > 180) lon += 360; }
        return [lon, p[1]];
      };
      for (const p of pointsOf(g)) add(p);
      for (const l of linesOf(g)) for (const p of l) if (isPos(p)) add(p);
      for (const part of multi) for (const r of part) for (const p of r) add(p);
      if (!vs.length) return NO('geometry-empty');
      const pt = (v) => { const p = where(v, null); return { ok: true, geometry: { type: 'Point', coordinates: p }, vertices: 1 }; };
      const det = (a, b, c) => vdot(vcross(a, b), c);
      const a = vs[0];
      const b = vs.find((v) => vlen(vcross(a, v)) > AXIS_EPS);
      if (!b) { if (vs.some((v) => vdot(a, v) < 0)) return NO('hull-not-in-hemisphere'); return pt(a); }
      const c = vs.find((v) => Math.abs(det(a, b, v)) > AXIS_EPS);
      if (!c) {
        /* every position on one great circle: an arc, if they fit in less than half a turn of it */
        const nrm = vunit(vcross(a, b)), ua = vcross(nrm, a);
        const ang = vs.map((v) => ({ v: v, t: Math.atan2(vdot(v, ua), vdot(v, a)) })).sort((x, y) => x.t - y.t);
        let gap = -1, at = 0;
        for (let i = 0; i < ang.length; i++) { const nx = (i + 1 < ang.length) ? ang[i + 1].t : ang[0].t + 2 * Math.PI; if (nx - ang[i].t > gap) { gap = nx - ang[i].t; at = i; } }
        if (!(gap > Math.PI + AXIS_EPS)) return NO('hull-not-in-hemisphere');
        const from = ang[(at + 1) % ang.length].v, to = ang[at].v;
        const coords = [];
        const ref = arcPositions(from, to, null, coords, where);
        coords.push(where(to, ref));
        return { ok: true, geometry: { type: 'LineString', coordinates: coords }, vertices: 2 };
      }
      let hull = (det(a, b, c) > 0) ? [a, b, c] : [a, c, b];
      for (const v of vs) {
        if (v === a || v === b || v === c) continue;
        const s = hull.map((h, i) => det(h, hull[(i + 1) % hull.length], v));
        if (s.every((x) => x >= -AXIS_EPS)) continue;
        if (s.every((x) => x <= AXIS_EPS)) return NO('hull-not-in-hemisphere');
        const k = hull.length;
        let i0 = -1;
        for (let i = 0; i < k; i++) if (s[i] < -AXIS_EPS && !(s[(i - 1 + k) % k] < -AXIS_EPS)) { i0 = i; break; }
        if (i0 < 0) return NO('hull-not-in-hemisphere');
        let i1 = i0;
        while (s[(i1 + 1) % k] < -AXIS_EPS && (i1 + 1) % k !== i0) i1 = (i1 + 1) % k;
        /* keep h[i1+1] … h[i0] (going round), then v */
        const next = [];
        for (let j = (i1 + 1) % k; ; j = (j + 1) % k) { next.push(hull[j]); if (j === i0) break; }
        next.push(v);
        hull = next;
      }
      /* the antipode of a position found later can still sit inside: Gordan's test, once more, whole */
      for (const v of vs) { const m = [-v[0], -v[1], -v[2]]; if (hull.every((h, i) => det(h, hull[(i + 1) % hull.length], m) >= -AXIS_EPS)) return NO('hull-not-in-hemisphere'); }
      const ring = [];
      let ref = null;
      for (let i = 0; i < hull.length; i++) ref = arcPositions(hull[i], hull[(i + 1) % hull.length], ref, ring, where);
      /* Counter-clockwise from outside, so the interior is on the left: a walk that gains a turn east
         went round the north pole, one that loses a turn went round the south. */
      const back = where(hull[0], ring[ring.length - 1][0]);
      const turn = Math.round((back[0] - ring[0][0]) / 360);
      if (turn) {
        const lat = (turn > 0) ? 90 : -90, endLon = ring[0][0] + 360 * turn;
        ring.push([endLon, back[1]], [endLon, lat], [ring[0][0], lat]);
      }
      return { ok: true, geometry: fromMulti(splitBack([[ring]])), vertices: hull.length };
    }
    function convexHull(g) { return convexHullR(g).geometry; }

    /* ── simplification ───────────────────────────────────────────────────────────────────────── */

    /* Douglas–Peucker on one open polyline with continuous longitudes: keep[i] for each position. The
       distance from a position to a chord is pointToLinearKm — the kernel's own, measured on the
       real geodesic — so the tolerance is kilometres everywhere, not degrees that shrink with cos φ. */
    function dpKeep(pts, tolKm, from, to, keep, greatCircle = false) {
      const stack = [[from, to]];
      while (stack.length) {
        const [i, j] = stack.pop();
        if (j - i < 2) continue;
        let best = -1, at = -1;
        const arc = greatCircle ? edgeCurve(pts[i], pts[j], 'gc') : null;
        if (arc && arc.antipodal) {
          const mid = Math.floor((i + j) / 2);
          keep[mid] = true;
          stack.push([i, mid], [mid, j]);
          continue;
        }
        for (let k = i + 1; k < j; k++) {
          const d = !arc ? pointToLinearKm(pts[k], pts[i], pts[j])
            : arc.degenerate ? haversineKm(pts[k], pts[i]) : pointToArcKm(pts[k], arc);
          if (d == null || d <= best) continue;
          best = d; at = k;
        }
        if (at < 0 || best <= tolKm) continue;
        keep[at] = true;
        stack.push([i, at], [at, j]);
      }
    }

    /* One ring (as written) simplified at tolKm: the positions it keeps, closed. ⚠ A RING KEEPS THREE
       DISTINCT POSITIONS AT LEAST (four with the closing one): it is anchored at its first position
       and at the one farthest from it, and if both halves fold flat the third is the position
       farthest from that chord. Every kept position is one of the ring's own — nothing moves. */
    function simplifyRing(raw, tolKm) {
      const pts = ringPositions(raw);
      if (pts.length < 4 || !(tolKm > 0)) return closeRing(pts);
      const u = unwrapWalk(pts, false);
      const n = u.length, keep = new Array(n + 1).fill(false);
      let far = 1, fd = -1;
      for (let k = 1; k < n; k++) { const d = haversineKm(u[0], u[k]); if (d != null && d > fd) { fd = d; far = k; } }
      const loop = u.concat([u[0]]);
      keep[0] = keep[far] = keep[n] = true;
      dpKeep(loop, tolKm, 0, far, keep);
      dpKeep(loop, tolKm, far, n, keep);
      if (keep.slice(0, n).filter(Boolean).length < 3) {
        let third = -1, td = -1;
        for (let k = 1; k < n; k++) { if (k === far) continue; const d = pointToLinearKm(u[k], u[0], u[far]); if (d != null && d > td) { td = d; third = k; } }
        if (third >= 0) keep[third] = true;
      }
      const out = [];
      for (let k = 0; k < n; k++) if (keep[k]) out.push(pts[k]);
      return closeRing(out);
    }

    function simplifyLine(raw, tolKm) {
      const pts = (raw || []).filter(isPos).map((p) => [p[0], p[1]]);
      if (pts.length < 3 || !(tolKm > 0)) return pts;
      const u = unwrapWalk(pts, false), keep = new Array(u.length).fill(false);
      keep[0] = keep[u.length - 1] = true;
      dpKeep(u, tolKm, 0, u.length - 1, keep, true);
      return pts.filter((_, k) => keep[k]);
    }

    /* The ring indices validate() names in its problems (a Polygon's path is ['coordinates', ring];
       a MultiPolygon's is ['coordinates', part, ring], and the between-parts findings name parts). */
    function implicated(problems, keys) {
      const out = new Set();
      for (const p of problems) {
        const path = p.path || [], d = p.detail || {};
        if (typeof path[1] === 'number') out.add(path[1]);
        for (const k of keys) { const x = d[k]; if (typeof x === 'number') out.add(x); else if (Array.isArray(x)) for (const y of x) if (typeof y === 'number') out.add(y); }
      }
      return out;
    }

    /* Douglas–Peucker with a tolerance in KILOMETRES on every line and every ring, answered as
       { ok, geometry, toleranceKm, positionsBefore, positionsAfter, ringsBackedOff, topology }.
       ⚠ EVERY ANSWER PASSES validate(). A ring simplified into a self-crossing, a hole pushed out of
       its shell, two parts made to overlap — each is caught by the kernel's own validity walk and
       that ring (or part) is simplified again at half the tolerance, down to its original positions
       if need be; `ringsBackedOff` counts the rings that had to give way. An input that is invalid
       before it is touched is refused (`geometry-invalid`): no tolerance could make a promise about it.
       ⚠ IT IS PER FEATURE (`topology: 'per-feature'`). Two neighbouring districts simplified one at a
       time each keep their own positions along the edge they share, so the shared edge is no longer
       one edge — slivers and gaps appear between them. Keeping shared edges identical needs the whole
       coverage at once, which this door does not take. */
    function simplifyR(g, toleranceKm) {
      if (!g || typeof g !== 'object') return NO('missing-geometry');
      if (earthKm() == null) return NO('geodesy-unavailable');
      if (!(typeof toleranceKm === 'number' && isFinite(toleranceKm) && toleranceKm >= 0)) return NO('bad-tolerance', { toleranceKm: toleranceKm });
      const v0 = validate(g, { limit: 0 });
      if (!v0.ok) return v0;
      if (!v0.value.valid) return NO('geometry-invalid', { problems: v0.value.problems.slice(0, 20) });
      let backed = 0;
      const count = (c) => (isPos(c) ? 1 : (Array.isArray(c) ? c.reduce((s, x) => s + count(x), 0) : 0));
      /* one polygon's rings at per-ring tolerances, backed off until validate() accepts the part */
      const polygon = (rings, tols, backedSet) => {
        for (let round = 0; ; round++) {
          const out = rings.map((r, i) => simplifyRing(r, tols[i]));
          const v = validate({ type: 'Polygon', coordinates: out }, { limit: 0 });
          if (v.ok && v.value.valid) return out;
          let ids = implicated(v.value.problems, ['rings', 'ring']);
          if (!ids.size || ![...ids].some((i) => tols[i] > 0)) ids = new Set(rings.map((_, i) => i));
          let moved = false;
          for (const i of ids) if (tols[i] > 0) { tols[i] = (round > 50) ? 0 : tols[i] / 2; backedSet.add(i); moved = true; }
          if (!moved) return rings.map((r) => closeRing(ringPositions(r)));
        }
      };
      const visit = (node) => {
        if (!node || typeof node !== 'object') return node;
        const t = node.type;
        if (t === 'GeometryCollection') return { type: t, geometries: (node.geometries || []).map(visit) };
        if (t === 'LineString') return { type: t, coordinates: simplifyLine(node.coordinates, toleranceKm) };
        if (t === 'MultiLineString') return { type: t, coordinates: (node.coordinates || []).map((l) => simplifyLine(l, toleranceKm)) };
        if (t === 'Polygon') {
          const rings = node.coordinates || [], set = new Set();
          const out = polygon(rings, rings.map(() => toleranceKm), set);
          backed += set.size;
          return { type: t, coordinates: out };
        }
        if (t === 'MultiPolygon') {
          const polys = node.coordinates || [];
          const tols = polys.map((rings) => rings.map(() => toleranceKm)), sets = polys.map(() => new Set());
          for (let round = 0; ; round++) {
            const out = polys.map((rings, i) => polygon(rings, tols[i], sets[i]));
            const v = validate({ type: t, coordinates: out }, { limit: 0 });
            if ((v.ok && v.value.valid) || round > 60) { for (const s of sets) backed += s.size; return { type: t, coordinates: out }; }
            let ids = implicated(v.value.problems, ['parts', 'part', 'insideOf', 'duplicateOf']);
            if (!ids.size) ids = new Set(polys.map((_, i) => i));
            for (const i of ids) if (tols[i]) tols[i] = tols[i].map((x, k) => { if (x > 0) sets[i].add(k); return (round > 50) ? 0 : x / 2; });
          }
        }
        return node;
      };
      const out = visit(g);
      const check = validate(out, { limit: 0 });
      if (!check.ok || !check.value.valid) return NO('geometry-invalid', { problems: check.ok ? check.value.problems.slice(0, 20) : null, stage: 'output' });
      return {
        ok: true, geometry: out, toleranceKm: toleranceKm,
        positionsBefore: count(g.coordinates || (g.geometries || []).map((x) => x.coordinates)),
        positionsAfter: count(out.coordinates || (out.geometries || []).map((x) => x.coordinates)),
        ringsBackedOff: backed, topology: 'per-feature',
      };
    }
    /* Simplify each noded boundary shared by two members once. Only vertices inside
       a shared arc can move out of the topology. Exterior edges and junctions are kept. */
    function sharedBoundaryGraph(geometries) {
      const points = new Map(), edges = new Map(), rings = [];
      const keyOf = ([x, y]) => String(Math.abs(x) >= 180 ? ((x % 360) + 540) % 360 - 180 : x) + ':' + y;
      const recordRing = (raw, feature) => {
        const ring = { raw, feature, keys: raw.slice(0, -1).map(keyOf) };
        rings.push(ring);
        for (let i = 0; i < ring.keys.length; i++) {
          const a = ring.keys[i], b = ring.keys[(i + 1) % ring.keys.length];
          const edgeKey = a < b ? a + '/' + b : b + '/' + a;
          let edge = edges.get(edgeKey);
          if (!edge) { edge = { a, b, rings: [] }; edges.set(edgeKey, edge); }
          edge.rings.push(ring);
          if (!points.has(a)) points.set(a, { pos: raw[i], edges: [], exterior: false });
        }
        return ring;
      };
      const parts = geometries.map((g, i) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates)
        .map(p => p.map(ring => recordRing(ring, i))));
      for (const edge of edges.values()) {
        const a = points.get(edge.a), b = points.get(edge.b);
        // A full-width edge or a seam vertex may belong to the planar cut. Preserve it.
        const seam = Math.abs(a.pos[0]) >= 180 || Math.abs(b.pos[0]) >= 180;
        if (seam || edge.rings.length !== 2 || edge.rings[0].feature === edge.rings[1].feature) {
          a.exterior = b.exterior = true;
        } else { a.edges.push(edge); b.edges.push(edge); }
      }
      const canContinue = (k) => {
        const p = points.get(k);
        return !p.exterior && p.edges.length === 2 && p.edges[0].rings.every(r => p.edges[1].rings.includes(r));
      };
      const visited = new Set(), chains = [];
      const walk = (edge, key) => {
        const keys = [key], owners = edge.rings;
        let next = edge;
        while (next && !visited.has(next)) {
          visited.add(next);
          key = next.a === key ? next.b : next.a;
          keys.push(key);
          next = canContinue(key) ? points.get(key).edges.find(e => e !== next) : null;
        }
        if (keys.length > 2) chains.push({ keys, owners });
      };
      for (const [key, p] of points) if (!canContinue(key)) for (const edge of p.edges) walk(edge, key);
      for (const [key, p] of points) for (const edge of p.edges) if (!visited.has(edge)) walk(edge, key);
      return { points, rings, parts, chains };
    }

    function simplifySharedChains(graph, geometries, toleranceKm) {
      const removed = new Map();
      for (const { keys, owners } of graph.chains) {
        const pts = keys.map(key => graph.points.get(key).pos);
        const keep = new Array(keys.length).fill(false);
        if (keys[0] === keys[keys.length - 1]) {
          const kept = new Set(simplifyRing(pts, toleranceKm).map(p => String(p[0]) + ':' + p[1]));
          for (let i = 0; i < pts.length; i++) keep[i] = kept.has(String(pts[i][0]) + ':' + pts[i][1]);
        } else {
          keep[0] = keep[keep.length - 1] = true;
          dpKeep(unwrapWalk(pts, false), toleranceKm, 0, keep.length - 1, keep);
        }
        for (const owner of owners) {
          if (!removed.has(owner)) removed.set(owner, new Set());
          const drop = removed.get(owner);
          for (let i = 1; i < keys.length - 1; i++) if (!keep[i]) drop.add(keys[i]);
        }
      }
      let positionsAfter = 0;
      const simplified = graph.parts.map((polygons, i) => {
        const coords = polygons.map(p => p.map(ring => {
          const drop = removed.get(ring);
          if (!drop || !drop.size) { positionsAfter += ring.raw.length; return ring.raw; }
          const kept = ring.raw.slice(0, -1).filter((_, j) => !drop.has(ring.keys[j]));
          if (kept.length) kept.push(kept[0].slice());
          positionsAfter += kept.length;
          return kept;
        }));
        return { ...geometries[i], coordinates: geometries[i].type === 'Polygon' ? coords[0] : coords };
      });
      return { geometries: simplified, positionsAfter };
    }

    function simplifyCoverage(geometries, toleranceKm, opts) {
      if (!Array.isArray(geometries) || !geometries.length) return NO('missing-geometry');
      if (!Number.isFinite(toleranceKm) || toleranceKm < 0) return NO('bad-tolerance', { toleranceKm });
      const validateEach = (list) => {
        for (let i = 0; i < list.length; i++) {
          const g = list[i];
          if (!g || (g.type !== 'Polygon' && g.type !== 'MultiPolygon')) return NO('geometry-invalid', { operand: i });
          const v = validate(g, { limit: 20 });
          if (!v.ok) return v;
          if (!v.value.valid) return NO('geometry-invalid', { operand: i, problems: v.value.problems });
        }
        return OKV(true);
      };
      const conditions = { overlaps: 'forbid', edges: 'forbid', cover: opts && opts.cover, limit: 20 };
      const valid = validateEach(geometries);
      if (!valid.ok) return valid;
      const before = coverage(geometries, conditions);
      if (!before.ok) return before;
      if (!before.value.conforms) return NO('geometry-invalid', { coverage: before.value });
      const graph = sharedBoundaryGraph(geometries);
      const positionsBefore = graph.rings.reduce((n, ring) => n + ring.raw.length, 0);
      const stats = { ok: true, topology: 'shared-coverage', toleranceKm, positionsBefore };
      let toleranceUsedKm = toleranceKm, backedOff = 0;
      let footprint = null;
      while (toleranceUsedKm > 0 && graph.chains.length) {
        const result = simplifySharedChains(graph, geometries, toleranceUsedKm);
        if (result.positionsAfter === positionsBefore) break;
        const afterValid = validateEach(result.geometries);
        if (!afterValid.ok && afterValid.why !== 'geometry-invalid') return afterValid;
        if (afterValid.ok) {
          const after = coverage(result.geometries, conditions);
          if (!after.ok) return after;
          if (after.value.conforms) {
            if (!footprint) footprint = unionR(geometries);
            if (!footprint.ok) return footprint;
            const next = unionR(result.geometries);
            if (!next.ok) return next;
            const gap = boolOpR('difference', footprint.geometry, next.geometry);
            if (!gap.ok) return gap;
            const spill = boolOpR('difference', next.geometry, footprint.geometry);
            if (!spill.ok) return spill;
            if (!gap.geometry && !spill.geometry) return { ...stats, ...result, toleranceUsedKm, backedOff };
          }
        }
        toleranceUsedKm /= 2;
        backedOff++;
        // Below the coordinate equality width the coverage is already at its original precision.
        if (toleranceUsedKm <= epsKm()) break;
      }
      return { ...stats, geometries: geometries.slice(), positionsAfter: positionsBefore, toleranceUsedKm: 0, backedOff };
    }

    function simplify(g, toleranceKm) { return simplifyR(g, toleranceKm).geometry; }

    /* ── what this kernel can be ASKED FOR BY NAME, and what each asking needs (#R819) ──────────
       ⚠ ONE ENTRY DISPATCHES AND DECLARES. The function in `fn` is THE function the door above
       exposes — the same object, not a second spelling of it — and `needs` names the borrowed
       things that call may consult. Splitting the two apart is the shape
       .agents/rules/no-ad-hoc-hardcoding.md forbids: a list beside the dispatcher goes out of step
       the first time an operation is added, and the one that goes stale is always the list.
       ⚠ `needs` IS CONSERVATIVE AND SAYS SO. `intersects` reaches the sweep line only when BOTH
       operands are areal, and `repair` only when parts have to be re-noded — but whether this call
       is that call is a property of the DATA, and a door that answered 「運べる」 and then refused
       in the other thread would have spent a thread to say it. What is verified rather than
       asserted is the other direction: tests/gis-geometry-portable-checks drives every entry
       through a kernel built with the dep withheld and requires the refusal this table predicts,
       so a wrong `needs` is a red test and not a silent claim.
       ⚠ THE READABLE DOORS ARE THE ONES DISPATCHED. A refusal has to survive the trip — the loose
       twins answer `null` for 「答えは空だった」 and 「答えられなかった」 alike (#R743), and a null
       arriving through postMessage is exactly the 「該当なし」 that defect was about. */
    const OPS = {
      union: { fn: unionR, needs: ['clipper'] },
      intersection: { fn: (a, b) => boolOpR('intersection', a, b), needs: ['clipper'] },
      difference: { fn: (a, b) => boolOpR('difference', a, b), needs: ['clipper'] },
      dissolve: { fn: unionR, needs: ['clipper'] },
      bufferKm: { fn: bufferKmR, needs: ['clipper', 'geodesy'] },
      intersects: { fn: intersectsR, needs: ['clipper'] },
      contains: { fn: containsR, needs: ['clipper'] },
      within: { fn: withinR, needs: ['clipper'] },
      disjoint: { fn: disjointR, needs: ['clipper'] },
      distanceKm: { fn: distanceKmR, needs: ['clipper', 'geodesy'] },
      areal: { fn: arealR, needs: [] },
      /* Ray casting and the topology walks, which are arithmetic over the positions themselves —
         these are the ones that travel today, and `validate` is the expensive one (the header's own
         「6 million edges」 is this walk). */
      pointInGeometry: { fn: pointInGeometry, needs: [] },
      validate: { fn: validate, needs: [] },
      repair: { fn: repair, needs: ['clipper'] },
      coverage: { fn: coverage, needs: ['clipper', 'geodesy'] },
      /* (gis-foundation-refine) the measures a shape has of itself — arithmetic on unit vectors and
         positions, so they travel; simplify measures its tolerance in km, on the app's one radius. */
      bbox: { fn: bboxR, needs: [] },
      centroid: { fn: centroidR, needs: [] },
      pointOnSurface: { fn: pointOnSurfaceR, needs: [] },
      convexHull: { fn: convexHullR, needs: [] },
      simplify: { fn: simplifyR, needs: ['geodesy'] },
    };

    function opNames() { return Object.keys(OPS); }
    function hasDep(dep) { return (dep === 'clipper') ? available() : !!geodesy(); }
    /* The borrowed things THIS kernel was not given, for one operation. Asked of the kernel the
       other thread builds (`PORTABLE` below), it is the answer to 「その演算はあちらで走るのか」 —
       derived by the code that would run it rather than predicted by a list. */
    function unmet(op) {
      const rec = Object.prototype.hasOwnProperty.call(OPS, String(op)) ? OPS[String(op)] : null;
      return rec ? rec.needs.filter((d) => !hasDep(d)) : null;
    }

    /* ⚠ THE VOCABULARY OF THE REFUSALS IS js/gis-worker.js's OWN, not a second one: that file
       answers `geometry-op-unavailable` (with the set that WAS there) and `geometry-args-invalid`
       for the same two facts about the same call, and two spellings of one fact is the drift this
       repository keeps paying for. Nothing here adds a code a reader has no sentence for. */
    function callOp(spec) {
      const op = (spec && spec.op != null) ? String(spec.op) : '';
      const rec = (op && Object.prototype.hasOwnProperty.call(OPS, op)) ? OPS[op] : null;
      if (!rec) return { ok: false, why: 'geometry-op-unavailable', detail: { op: op || null, have: opNames() } };
      const args = (spec && Array.isArray(spec.args)) ? spec.args : null;
      if (!args) return { ok: false, why: 'geometry-args-invalid', detail: { op: op, got: (spec && spec.args === undefined) ? 'undefined' : typeof (spec && spec.args) } };
      const out = rec.fn.apply(null, args);
      /* A refusal the operation wrote travels as that refusal. Everything else — a geometry, a
         boolean, a report, `repair`'s {geometry, changes, remaining} — travels WHOLE: reading one
         field out of it here would be this door deciding which half of somebody else's answer the
         other thread is allowed to see. */
      if (out && typeof out === 'object' && out.ok === false) return out;
      return { ok: true, value: out };
    }

    /* ══ (gis-worker-columnar) A BLOCK OF PAIRS, ASKED AS ONE QUESTION ═════════════════════════════════
       js/gis-ops.js `spatialJoin` asks one predicate per (left row, candidate) pair. The pair is where the time
       goes, and a loop of them on the page's thread cannot be stopped or shared, so the whole block is asked here:
       `relateBlock(rights, lefts, cands, predicate, maxKm)`.
       ⚠ THIS IS THE ONLY PLACE THE PAIR PREDICATE IS WRITTEN. The page reaches it through the same `API` it reaches
       everything through, and src/gis-buffer-worker.js reaches it on the kernel built the way the other thread builds
       one (`geomKernel(deps)`), so a block answers the same on either thread and no second copy of the rule exists.
       · rights — the right-hand geometries, indexed by row
       · lefts  — the block's left geometries (null for a row that states no place)
       · cands  — per left row, the right rows the page's index handed over (in right-row order)
       → { hits: [[right row, …] per left row], dist: [[km, …] per left row] | null (nearer-than only), failed, why, detail }
       ⚠ A pair that could not be computed is COUNTED and is never a hit: `failed` and the first `why` are what the
       caller replays into its ledger, so a lost pair is reported and not read as 「該当なし」.
       Not in OPS on purpose: OPS is what `call` dispatches by name with a refusal table; this takes arrays of
       geometries and is asked only by the two callers above. */
    function relateBlock(rights, lefts, cands, predicate, maxKm) {
      const near = predicate === 'nearer-than';
      const hits = new Array(lefts.length), dist = near ? new Array(lefts.length) : null;
      let failed = 0, why = null, detail = null;
      for (let i = 0; i < lefts.length; i++) {
        const g = lefts[i], c = cands[i] || [], h = [], d = near ? [] : null;
        hits[i] = h; if (near) dist[i] = d;
        if (!g) continue;
        for (let k = 0; k < c.length; k++) {
          const w = rights[c[k]];
          let r;
          if (predicate === 'intersects') { r = intersectsR(g, w); if (r.ok) r = { ok: true, d: r.value ? 0 : null }; }
          else if (predicate === 'within') { r = withinR(g, w); if (r.ok) r = { ok: true, d: r.value ? 0 : null }; }
          else if (predicate === 'contains') { r = containsR(g, w); if (r.ok) r = { ok: true, d: r.value ? 0 : null }; }
          else if (near) {
            r = distanceKmR(g, w);
            if (!r.ok) { if (r.why === 'no-comparable-parts') r = { ok: true, d: null }; }
            else r = { ok: true, d: (r.value != null && r.value <= maxKm) ? r.value : null };
          } else r = { ok: false, why: 'unknown-predicate', detail: { predicate: predicate } };
          if (!r.ok) { failed++; if (why == null) { why = r.why || 'geometry-failed'; detail = r.detail || null; } continue; }
          if (r.d == null) continue;
          h.push(c[k]); if (near) d.push(r.d);
        }
      }
      return { hits: hits, dist: dist, failed: failed, why: why, detail: detail };
    }

    const KERNEL = {
      available,
      union, intersection, difference, dissolve, bufferKm,
      intersects, contains, within, disjoint, distanceKm,
      distanceAccuracy: () => DISTANCE_ACCURACY,
      pointInGeometry,
      relateBlock,
      /* (gis-foundation-refine) see the block above bboxR — plain names answer the value or null. */
      bbox, centroid, pointOnSurface, convexHull, simplify,
      /* ⚠ VALIDITY IS A FACT ABOUT A GEOMETRY, SO IT LIVES BESIDE THE OPERATIONS AND NOT INSIDE ONE
         (#R752). Both doors already return the readable shape, so neither has a loose twin above and
         neither is repeated inside `attempt` — one name, one place. See the block above for what is
         reported, what is refused by name, and why a ring's winding is a note and not a defect. */
      validate, repair,
      /* ⚠ AND THE FOURTH STAGE IS ABOUT A SET, SO IT TAKES A SET AND THE CONDITIONS SOMEBODY
         ASSERTS ABOUT IT (#R819). validate() answers 「この幾何は幾何か」 and cannot answer
         「この区域群は区分か」 — see the block above coverage() for what is measured, why an
         overlap is not automatically an error, and why no repair is offered. Readable shape
         only, for the same reason validate and repair have no loose twin. */
      coverage,
      /* ⚠ (#R819) 条件の語は、それを受理する側が publish する。A caller — js/gis-ops.js's
         `coverage` op, and the panel that draws its parameters — has to offer 'forbid' / 'report' /
         'allow' to a reader, and a set retyped there is the copy that refuses the fourth word the
         day this kernel grows one (.agents/rules/no-ad-hoc-hardcoding.md §1). ⚠ AND IT IS THE SET
         coverage() ITSELF TESTS AGAINST, not a second spelling of it: the same array the refusal
         `coverage-unknown-condition` hands back as `expected`, copied only so a caller cannot edit
         the kernel's own. */
      coverageModes: () => COVERAGE_MODES.slice(),
      /* ⚠ THE SAME OPERATIONS, ASKED SO THAT A REFUSAL CAN BE READ (#R743). Not a second engine and
         not a second rule: the plain names above are one line each over these. A caller that must
         not report success over a computation that did not happen — which is every runner in
         js/gis-ops.js — asks here and gets `{ ok:false, why }` instead of a null it would have read
         as 「該当なし」. docs/GIS-CORE.md §1.2 holds the vocabulary. */
      attempt: {
        union: unionR, intersection: (a, b) => boolOpR('intersection', a, b), difference: (a, b) => boolOpR('difference', a, b),
        dissolve: unionR, dissolveAsync, bufferKm: bufferKmR,
        intersects: intersectsR, contains: containsR, within: withinR, disjoint: disjointR,
        distanceKm: distanceKmR, areal: arealR,
        bbox: bboxR, centroid: centroidR, pointOnSurface: pointOnSurfaceR, convexHull: convexHullR, simplify: simplifyR, simplifyCoverage,
      },
      /* exposed because js/gis-ops.js converts the same way and the checks measure the same
         conversion — two readers of one rule, not two rules */
      toMulti, fromMulti, unwrapRing, ringsOf, linesOf, pointsOf, hasArea, multiBoxes,
      /* (#R819) what can be asked by name, what that asking borrows, and what THIS kernel is
         missing for it — the three questions the worker door asks of a dep-less kernel. */
      ops: opNames, requires: (op) => { const r = Object.prototype.hasOwnProperty.call(OPS, String(op)) ? OPS[String(op)] : null; return r ? r.needs.slice() : null; }, unmet: unmet,
      call: callOp,
    };

    /* The other thread arrives here and nowhere else (see the note on `call` above the factory). */
    if (call != null) return callOp(call);
    return KERNEL;
    }

    /* ── one kernel per (clipper, geodesy) pair ─────────────────────────────────────────────────
       ⚠ REBUILT ONLY WHEN THE BORROWED THINGS THEMSELVES CHANGE, which happens at most twice in a
       session (the sweep line resolves; js/geodesy.js publishes). Rebuilding per call would throw
       away the toMulti memo on every question — the header's 150-million-walk note — and reading
       window once at construction would freeze a `null` that arrived early. */
    let INST = null, INST_PC = null, INST_G = null;
    function K() {
      const g = geodesy();
      if (!INST || INST_PC !== PC || INST_G !== g) { INST = geomKernel({ clipper: PC, geodesy: g }); INST_PC = PC; INST_G = g; }
      return INST;
    }

    /* ⚠ THE KERNEL AS THE OTHER THREAD BUILDS IT: no clipper, no geodesy. It is what `worker.ops()`
       and `worker.ready()` ask, so 「あちらで走るか」 is answered by the same code that would run it
       — and it is also the object the public door's shape is READ from, so an operation added
       inside the kernel cannot be missing outside it. */
    const PORTABLE = geomKernel(null);

    /* Every name the kernel publishes, delegating to the CURRENT kernel. Derived, never listed:
       a hand-written façade is the list that silently drops whatever is added next. */
    function bindTo(path) {
      return function () {
        let t = K();
        for (let i = 0; i < path.length - 1; i++) t = t[path[i]];
        return t[path[path.length - 1]].apply(t, arguments);
      };
    }
    function delegated(node, path) {
      const out = {};
      for (const name of Object.keys(node)) {
        const v = node[name];
        if (typeof v === 'function') out[name] = bindTo(path.concat([name]));
        else if (v && typeof v === 'object') out[name] = delegated(v, path.concat([name]));
      }
      return out;
    }

    /* ══ (#R819) THE SAME KERNEL, IN THE OTHER THREAD ═════════════════════════════════════════════
       What is handed over is `geomKernel` ITSELF — js/gis-worker.js `provide()` evaluates its own
       source text there, so the bytes that answer in the worker are the bytes that answer here.
       ⚠ THE ARGUMENTS ARE THE FACTORY'S OWN: `[deps, call]`, with `deps` null because nothing this
       kernel borrows survives postMessage (see the header). `request()` is the only place that
       shape is written, so no caller writes it twice. */
    const WORKER_OP = 'kernel';

    function workerOps() { return PORTABLE.ops().filter((op) => !PORTABLE.unmet(op).length); }

    function workerReady(w, op) {
      const name = (typeof op === 'string') ? op : '';
      const provided = (w && typeof w.geometryReady === 'function') ? w.geometryReady(WORKER_OP) : null;
      if (!provided || !provided.ok) return provided || { ok: false, why: 'geometry-op-unavailable', detail: { op: WORKER_OP, have: [] } };
      const need = PORTABLE.unmet(name);
      if (need === null) return { ok: false, why: 'geometry-op-unavailable', detail: { op: name || null, have: workerOps() } };
      /* ⚠ NAMED BEFORE A POLYGON IS COPIED, in the kernel's own vocabulary — the refusal a caller
         would otherwise have received after a spawn, a clone and a sweep that never started
         (.agents/rules/one-pass-or-a-reason.md §4). */
      if (need.length) return { ok: false, why: (need[0] === 'clipper') ? 'clipper-unavailable' : 'geodesy-unavailable', detail: { op: name, needs: PORTABLE.requires(name), missing: need } };
      return { ok: true, op: name };
    }

    function workerRequest(op, args) { return { op: WORKER_OP, args: [null, { op: (typeof op === 'string') ? op : '', args: args }] }; }

    /* Provided ONCE, and ASKED rather than remembered: js/gis-worker.js counts a registry change as
       a revision and retires idle workers built from an older one, so providing on every call would
       spawn a fresh thread per call. */
    function workerInstall(w) {
      for (const k of ['provideGeometry', 'geometryOps', 'geometryReady']) {
        if (!w || typeof w[k] !== 'function') return { ok: false, reason: 'worker-door-invalid', detail: { missing: k } };
      }
      try {
        if (w.geometryOps().indexOf(WORKER_OP) < 0) {
          const r = w.provideGeometry(WORKER_OP, geomKernel);
          if (!r || !r.ok) return { ok: false, reason: (r && r.why) || 'library-not-provided', detail: (r && r.detail) || null };
        }
        return { ok: true, op: WORKER_OP, ops: workerOps() };
      } catch (e) {
        return { ok: false, reason: 'worker-door-invalid', detail: { message: String((e && e.message) || e) } };
      }
    }

    /* ⚠ (#R749) THE VERSION OF THIS KERNEL. Same reason and same keeper as js/gis-ops.js
       KERNEL_VERSION — the boolean engine is where #R743's union defect actually lived, so a saved
       recipe that replays through a different geometry kernel can land on different numbers.
       scripts/gis-kernel-versions.mjs holds the sha256 that keeps this honest. */
    /* (#R783) geom-1 -> geom-2: A REPLAYED STEP NOW GETS A DIFFERENT ANSWER, in both doors, and the
       choice this gate exists to force is not a close one. `validate` answers `valid: false` for a
       MultiPolygon whose parts cover common ground — two squares overlapping in a quarter of their
       area were VALID before today — so a saved `validate` step re-runs to different columns, and
       measured on data/ecoregions_2017.geojson that is 126 of its 635 MultiPolygons. `repair` unions
       parts that overlap, nest or repeat, so a saved `repair` step replays to a geometry with fewer
       parts and LESS AREA than the one it produced last week. Both differences are corrections, and
       both are exactly the kind of thing a reader comparing two loads of one project is entitled to
       have announced.
       ⚠ AND THE THIRD DIFFERENCE IS THE LARGEST, because it is a wrong number becoming a right one
       rather than a new statement: alignTo was reading a MultiPolygon as a list of rings (see its
       note), so `intersection`, `difference`, `union` and `bufferKm` between operands written a
       whole turn apart were computed 360° apart in the plane. Measured: an intersection of 72,561
       km² came back EMPTY, a union of 362,769 km² came back 435,331 km², and a 5 km buffer came back
       437,364 km² where the shape's own perimeter caps it at 348,513. Every saved step that ever
       crossed that case replays to a different — correct — answer. */
    /* ⚠ (#R819) NOT RAISED, AND THE CHOICE IS THE ONE THIS GATE EXISTS TO FORCE. The round wrapped
       the arithmetic in a factory and added a door to the other thread; it did not change one rule
       of meaning — same precedence of the seam, same refusals, same tolerances, same sweep — so a
       recipe saved last week replays to the same numbers. New capability is not a changed answer.
       (The hash in scripts/gis-kernel-versions.mjs does change, and is re-recorded there.) */
    /* (wave4-refine) geom-2 -> geom-3: A REPLAYED STEP NOW GETS A DIFFERENT ANSWER. A ring that states
       a band or a polar cap the way GeoJSON writers state one — the whole parallel walked east,
       −180 → 180 (box(−180,−10,180,10); Antarctica's [−180,−90] → [180,−90]) — was folded at the seam
       into a zero-width line (every intersection with it 「succeeded」 empty, every point was outside
       it) or refused as `geometry-wraps-world`. It is now the band or the cap it states (unwrapRingR,
       onePlane). And a ring that goes round a pole WITHOUT saying which (its closing edge unwrapped
       is more than half a turn) is now refused by name where it used to be accepted with that edge
       swept backwards across the plane. Both are corrections a saved recipe replays differently. */
    /* (gis-foundation-refine) geom-3 -> geom-4: A REPLAYED STEP NOW GETS A DIFFERENT ANSWER, in four
       places, and each is a wrong answer becoming a right one.
       · bufferKm round a pole: a disk holding a pole is built as a cap closed along the pole itself
         (it was cut, clamped to 89.9999° and its 350° pole edge folded the short way): 50 km at
         89.9°N was 5,529 km² and is now π·50² within the stated inscribed error, with the centre and
         the pole inside. Answers are no longer clamped to ±89.9999° at all.
       · bufferKm of a long or high-latitude edge: each point of an edge is offset on its own normal
         (a line's edge is the great circle lengthKm measures; a ring's is the lon/lat edge the body
         has), and long edges are cut until the chords are within the inscribed error. [0,89]→[180,89]
         at 20 km was 2,497 km² and is now the capsule's 10,152. Ordinary short edges move by
         rounding only. An edge between antipodal positions is refused (`edge-antipodal`).
       · intersects / disjoint / contains / within are DE-9IM on closed sets (see the predicates
         block): two polygons sharing only an edge now intersect, and a position on a polygon's
         boundary is no longer within it on its west/south edges. A saved `relate` or `aggregate`
         step that met a boundary replays to a different row set.
       · every written edge is at most a quarter-turn of longitude (writeRing): a band's or a cap's
         long parallel comes back with vertices on it — the same ground, more positions.
       pointInGeometry (the assignment rule zonal / rasterize read) is unchanged except AT a pole,
       where a position is now inside the cap that holds it. New doors (bbox, centroid,
       pointOnSurface, convexHull, simplify) are new capability, not a changed answer. */
    // geom-5 measures the same antimeridian edge with or without explicit seam vertices.
    // geom-6 uses the spherical distance to each edge model and a length-scaled boundary test.
    const KERNEL_VERSION = 'geom-6';
    const API = Object.assign(delegated(PORTABLE, []), {
      /* (#R749) see KERNEL_VERSION above — js/gis-project.js records which engine answered. */
      version: () => KERNEL_VERSION,
      distanceAccuracy: () => K().distanceAccuracy(),
      /* The dynamic import of the sweep line, which is this side's business and not the kernel's. */
      ready,
      /* (#R819) the other thread. `install` provides the kernel itself; `ops` is what a dep-less
         kernel can complete, `ready` refuses by name before a shape is copied, and `request` is the
         one place the payload shape is written. */
      worker: {
        install: workerInstall,
        op: WORKER_OP,
        ops: workerOps,
        ready: workerReady,
        request: workerRequest,
        /* The function itself, so a caller that assembles its own door ships the same bytes. */
        kernelFunction: () => geomKernel,
      },
    });
    try { window.IntMapGisGeometry = API; } catch (_) { }
    return API;
  })();
}
