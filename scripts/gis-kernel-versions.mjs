/* ============================================================================
 *  IntMap · どの実装が答えを出したのか (#R749 · 台帳を発見される集合にした #R752)
 * ----------------------------------------------------------------------------
 *  js/gis-project.js saves a derived dataset as its RECIPE — op, inputs, params — and replays it on
 *  load, because a recipe replays and a stored answer goes stale the moment its input changes
 *  (docs/GIS-CORE.md §4). That is the right design and it has a consequence that went unstated for
 *  the life of the feature: THE SAME RECIPE IS NOT THE SAME ANSWER ACROSS IMPLEMENTATIONS.
 *
 *  MEASURED: #R743 changed what js/gis-geometry.js's union RETURNS (disjoint parts had been dropped
 *  entirely; overlapping land had been double-counted) and what js/gis-ops.js's distance prefilter
 *  KEEPS (true pairs off the equator were discarded before any distance was measured). A project
 *  saved the week before reopens today with different numbers in it. Nothing in the record said so,
 *  and nothing could: there was no version to record.
 *
 *  So each kernel declares one — KERNEL_VERSION, published as version() — and js/gis-project.js
 *  writes it into every op step it saves.
 *
 *  ⚠ A DECLARED VERSION IS A CLAIM, AND A CLAIM NEEDS A KEEPER. A hand-maintained number drifts the
 *  first time somebody edits a kernel and forgets it, and a drifted one is WORSE than none: it tells
 *  a reader 「同じエンジンです」 about an engine that has changed. So this file records the hash of
 *  each kernel beside the version it was declaring, and tests/shell-gis-upload-raster-checks.test.mjs (#R749) fails
 *  when the code moved and the version did not.
 *
 *  ⚠⚠⚠ AND #R752 FOUND THE KEEPER ITSELF WAS A HAND-WRITTEN LIST — the exact shape
 *  .agents/rules/no-ad-hoc-hardcoding.md forbids: 「手で並べた一覧は、次に足されたものを黙って落とす」.
 *  KERNELS held two entries. It had been wrong since the hour it was written: THE SAME ROUND that
 *  introduced it introduced js/gis-raster.js and js/gis-warp.js, and neither was in it. So the
 *  sampling rule behind every `sample`, `zonal` and resample step could change and this gate stayed
 *  green; js/gis-expr.js could change what `compute` computes; js/gis-index.js is the prefilter
 *  #R743 caught DISCARDING TRUE PAIRS, which is an answer changing.
 *
 *  ⇒ THE MEMBERSHIP IS NOW DISCOVERED, AND EVERY GIS MODULE MUST BE IN EXACTLY ONE OF TWO SETS:
 *    · it declares KERNEL_VERSION → it is recorded here, hash and version, and the gate compares;
 *    · it is named in NOT_A_KERNEL with a STATED REASON → it cannot change a number.
 *  A file in js/gis-*.js that is in neither fails the gate. That is the difference between an
 *  omission and a decision: adding js/gis-something.js tomorrow cannot silently be neither.
 *
 *  ⚠ WHEN THE HASH GATE FAILS THERE ARE EXACTLY TWO HONEST FIXES, and choosing between them is the
 *  whole point of the gate:
 *    · the edit can change an ANSWER (a different result, a different refusal, a different
 *      tolerance) → raise the version here AND in the kernel, then record the new hash;
 *    · the edit cannot (a comment, a rename, a faster walk over the same arithmetic) → record the
 *      new hash and leave the version alone.
 *  ⚠ THE HASH IS OF LINE-ENDING-NORMALISED TEXT. This repository is checked out with CRLF on
 *  Windows and LF in CI, and a gate whose verdict depends on which machine ran it is the failure
 *  [[intmap-gate-verdict-must-not-depend-on-the-runner]] records — measured there on AGENTS.md,
 *  green in CI and red on the author's machine for 415 bytes of carriage returns. The subject here
 *  is the code, not the bytes on disk.
 *
 *  何を測っているか: docs/TESTING.md ／ 版そのものの意味: docs/GIS-CORE.md §4.
 * ==========================================================================*/

import { createHash } from 'node:crypto';

/* file → the version it declared when this hash was recorded. ⚠ MEMBERSHIP IS NOT DECIDED HERE — it
   is decided by the source declaring KERNEL_VERSION. This map is the ledger of what was recorded,
   and the gate reports a declaring file that is missing from it as an unrecorded kernel. */
export const KERNELS = {
  /* ⚠ (#R752) `ops-1` IS DELIBERATELY NOT RAISED, and the choice is the one this gate exists to
     force. The round added eight ops and moved `sample`'s method list from a copy here to the kernel
     that owns it — but no recipe that ran before produces a different number now: the arithmetic of
     filter, buffer, clip, overlay, relate, aggregate, sample and zonal is untouched, and a saved step
     naming `nearest` still resamples with nearest. New capability is not a changed answer. */
  /* (#R756) ops-1 -> ops-2: `rasterize` burned the whole bounding box of every point, line and
     Multi geometry (a diagonal across a 16x16 lattice lit all 256 cells) and now burns the cells
     the feature actually touches. A project saved before today replays to a DIFFERENT GRID, which
     is the one thing this version exists to announce. */
  /* (#R759) ops-2 -> ops-3: A REPLAYED STEP NOW REGISTERS A DIFFERENT RECORD, and every part of the
     difference is a statement the old one was not making. Its `coverage` is inherited from the
     inputs (a derived record used to carry none, so a partial acquisition became invisible one step
     downstream); a grid made from two grids whose epochs differ is stamped with the SPAN rather than
     with the first input's date; and a column that kept its name keeps the unit somebody stated
     about it. ⚠ The arithmetic of every op is untouched — the numbers in the cells are the same
     numbers — but what the record SAYS about them is not, and a reader comparing two loads of one
     project is entitled to know which of the two told them. */
  /* (#R763) ops-3 -> ops-4: A REPLAYED STEP AGAIN REGISTERS A DIFFERENT RECORD, in three places, and
     one of them is a corrected number rather than a new statement. `resample` no longer lets the grid
     it borrowed a LATTICE from vote on the answer's epoch — 2020 年の格子を 2025 年の格子へ合わせた
     記録は 2020 年であって 2020–2025 ではなく、格子を貸した側が時点を述べていなければ、こちらの日付
     はもう消えない。A join that PREFIXES its columns carries the unit onto the new name. And a run that
     could not compute part of itself records that in its own coverage, so a record made out of
     complete inputs no longer calls itself complete after losing rows. ⚠ The arithmetic in the cells
     is untouched; what changed is which of two dates a replayed project shows, which is exactly the
     thing a reader comparing two loads is entitled to be told. */
  /* (#R764) ops-4 -> ops-5: EVERY ZONAL ROW GAINED A COLUMN, and it had to. `zonal` can now be asked
     for a different boundary rule, so two answers over the same zone and the same grid can differ —
     and a column of areas whose rule lives only in a stats line the reader saw once is a number
     nobody can check later. `_boundary` rides on the row itself, which is what gets joined, exported
     and compared months afterwards. ⚠ THE DEFAULT ANSWER DID NOT MOVE: a recipe saved before today
     names no boundary, replays as `center`, and produces the same numbers to the bit. What changed is
     that the record now says which rule produced them. */
  /* ⚠ (#R765) ops-5 IS DELIBERATELY NOT RAISED, and the line this draws is worth stating. The round
     added `provenance.engine` to every op output — the record now says WHICH ENGINE COMPUTED IT,
     stamped as it ran, instead of leaving a later reader to ask the kernels a question about today.
     That is a statement about the COMPUTATION, not about the data: no number moves, no refusal
     changes, no tolerance changes, and nothing a replayed recipe produces differs.
     ⚠ CONTRAST WITH #R763 AND #R764, WHICH DID RAISE IT. Those changed what the record says about
     THE NUMBERS — which of two dates a grid is stamped with, whether a column keeps the unit
     somebody stated, whether an answer computed out of complete inputs still calls itself complete,
     which boundary rule produced an area. A reader comparing two loads would read a different claim
     about their data. Here they read the same claims, plus a note about the machinery. */
  /* (#R774) ops-5 -> ops-6: THREE ANSWERS MOVED, and each of them is what this number exists to
     announce. ⑴ `areaKm2` reads a ring that states a seam crossing undivided (an edge of more than
     180° and less than 360°) on js/gis-geometry.js's unwrapping, so 179°E→179°W × 0°–1° replays as
     24,727 km² where it replayed as 4,426,211 km² — every `_areaKm2` on a buffer, clip, overlay,
     dissolve and zonal row over the antimeridian moves with it. ⚠ The 360° closing edge a full-width
     band writes is untouched, so the polar disk is byte-identical. ⑵ `compute` refuses an expression
     that adds two columns stating different units (`unit-mismatch`) — a step that ran yesterday can
     refuse today. ⑶ `compute`'s output column now CARRIES the unit it derived, and `rasterCalc`'s
     band does too when the reader named none. */
    /* (#R783) ops-6 -> ops-8: FOUR NEW OPS AND TWO ANSWERS THAT MOVED. ops-7 added spatialJoin /
     nearestJoin / timeJoin / convert (a join whose cardinality is REQUIRED, a half-open time
     window, and a conversion that asks js/gis-units.js for the transform instead of writing a
     factor), and made aggregate and zonal read units.aggregation() — a step that ran yesterday can
     REFUSE today when the quantity it declares does not allow that summary, and the stat
     `areaWeightedMean` went from bad-param to a number. ops-8 then added `tolerance`: a recipe that
     states one replays to a REFUSAL (crs-accuracy-outside-tolerance) where ops-7 gave a figure, and
     surface 'ellipsoid' went from bad-param to a number. ⚠ A call that declares neither a quantity
     nor a tolerance is bit-identical, measured over the existing suite. */
  /* (#R819) ops-8 -> ops-9: A SAVED RECIPE CAN REFUSE TODAY WHERE IT ANSWERED YESTERDAY, and
     that is the whole of it. `aggregate` and `zonal` used to learn what a column MEANS only when
     the caller said so in the step; now, when the caller says nothing, they read the quantity the
     COLUMN declares. A step saved over a column since declared as a density replays into
     `aggregation-needs-weight` instead of a plain mean — the refusal js/gis-units.js has always
     had, reaching a call that could not previously trigger it. ⚠ NO ARITHMETIC MOVED: a column
     that declares nothing is bit-identical, `weightBy` defaults to the member area this file has
     always weighted by, and the four ops this round added (coverage / profile / compareZones /
     reach) cannot change a recipe that predates them. What moved is which of two answers — a
     number or a named refusal — a replayed step produces, and a reader comparing two loads is
     entitled to know that. */
  /* (gis-scale) ops-11 HASH ONLY: a result estimated above 8 M positions is held as chunks and a few ops run over it group by group. Every size that answered before takes the path it took and answers byte for byte (tests/gis-scale-checks.test.mjs compares the two); what is new is a representation and two named refusals for sizes that used to run out of memory. */
  /* (gis-scale-spill) HASH ONLY, ops and geometry: a chunked result's positions may be written to OPFS / IndexedDB and read back a chunk at a time, and intersects / contains / within decide a pair by the face its box lies in (the shape's box touching no edge of the area, or one position clear of every edge) before asking the sweep line. No answer moves: tests/gis-scale-spill-checks.test.mjs asks >10,000 pairs both ways (IntMapGisNoFace turns the shortcut off) and compares the verdicts, refusals included. */
  /* (gis-network) HASH ONLY: two new ops (`network`, `networkDisrupt`) that no saved recipe names, a call-time read of the kernel they
     need, and one line in vectorOutTime (rule 'none') that only they reach. Every op that existed replays to the same numbers and refusals. */
  /* (voronoi) HASH ONLY: a new op (`voronoi`) that no saved recipe names, and a call-time read of the
     kernel it needs. Every op that existed replays to the same numbers and the same refusals. */
  /* (wave4-refine) ops-9 -> ops-10: `voronoi` checks that the clipped cells cover the window (summed planar area
     against the window's, tolerance 1e-9 — the largest gap over 60 random runs was 7.6e-15) and, when they do not,
     records the loss and refuses to name a farthest point instead of answering «0 cells, no farthest place». A
     window over the whole ring of longitudes (box(-180,…,180,…)) used to be exactly that silent empty answer. */
  /* (gis-buffer-worker) HASH ONLY: `buffer` may be computed on another thread, by the same `bufferKmR`, and a replayed step
     registers the same rows byte for byte (tests/gis-buffer-worker-checks.test.mjs measures that at tolerance 0). The one
     addition a reader sees is `stats.worker`, a note about which thread did the work. */
  /* (time-spatial-base) ops-11 -> ops-12: `intersect` / `union` register the overlap / the bracket of the two inputs' constant periods
     (or none, when an input never stated one or the periods never meet) where ops-11 registered the first input's. Geometry and
     columns are unchanged; the recipe now also records `inputTimes`, `timeRule` and `recordedAt` (js/gis-ops.js vectorOutTime). */
  /* (gov-gis-terms) ops-12 -> ops-13: a REPLAYED STEP NOW REGISTERS A RECORD THAT SAYS MORE — `provenance.upstreams` carries each
     input's publisher, licence, credit, retrieval time and as-of (inheritTerms). No number in any cell or geometry changes (the
     arithmetic is untouched), but what the record states does, the same reason #R759 raised the version for inherited coverage. */
  /* (spatiotemporal-join) ops-13 -> ops-14: the period a join / spatialJoin / nearestJoin / timeJoin / aggregate result states is now derived from BOTH inputs (it was the first input's), a row-wise input gives the output two derived period columns, and the record carries `warnings` and `geoBasis`. No existing geometry or cell changes; what the record states about WHEN does. */
  /* (data-facts) ops-14 HASH ONLY: a multi-input op also states `provenance.timeMismatch` (js/data-governance.js temporalMismatch) when its inputs' stated periods do not overlap — a record that states more; no cell, geometry or refusal changes. */
  /* (gis-worker-columnar) ops-14 HASH ONLY (over the time kit): a spatialJoin's pairs may be asked on worker threads (the same relateBlock the page asks), and an op may be run by a registered engine when the caller names one — by default nothing is registered and every run is this GIS. Same rows, same refusals (tests/gis-worker-columnar-checks.test.mjs holds the carried run against the in-thread run). */
  /* (duckdb-equivalence) ops-14 HASH ONLY: the API also exposes `engineDomain` (js/gis-engine-domain.js) for a registered engine's `accepts` to ask; nothing is registered by default, so every run, row and refusal is unchanged. */
  /* (atlas-completion-verdict) ops-14 HASH ONLY: run() states the inputs it read (`datasetsRead`: id, version, op, ok) beside the result it already returned — no value of the result changes */
  /* (atlas-gis-coordinate-integrity) Mosaic chooses a wrapped union and preserves aligned values by direct placement, with sampled integrity on registered results. */
  /* ops-19 preserves attribute filtering, quantities, time and column lineage and reuses the right input of staged relate/aggregate. ops-20 adds original join rows, partitioned spatial operations and coverage conditions. */
  'js/gis-ops.js': { version: 'ops-20', sha256: 'afdf465bb639c713533b640bdcd68bc970796802a5ceb36e1d9b956a225fa215' },
  /* `geom-1` likewise: validate() and repair() are new doors, and the boolean engine behind union,
     intersection and difference was measured unchanged over 800,000 pairs. */
    /* (#R783) geom-1 -> geom-2: MultiPolygon validity grew its THIRD stage (parts-overlap /
     part-inside-part / part-duplicates-part), so validate() answers false where it answered true
     — measured on data/ecoregions_2017.geojson: 126 of 635 records really do put the same ground in
     twice, and an independent sweep-line confirmed 568 of 568. repair() resolves between parts and
     states what it could not. ⚠ AND alignTo stopped deciding the depth of what it was handed:
     boolean ops over two shapes written a turn of longitude apart used to come back EMPTY. 15 of
     720 replayed answers move; every union keeps its area to the bit, and the one buffer that
     changed was geometrically impossible before (63,867 km² inside a ceiling of 34,603 km²). */
  /* (#R819) HASH ONLY. The arithmetic was WRAPPED, not rewritten: the kernel moved into a
     self-contained factory so a worker can be handed the same bytes (js/gis-expr.js did this
     first), and `coverage()` is a new door about a SET of shapes that no saved recipe names.
     Measured before recording: 33 probes — union / intersection / difference / a seam crossing /
     three buffers / distance / five predicates / three validates / two repairs / two refusals —
     run against HEAD and against this file in one process, byte-identical on every one. */
  /* HASH ONLY again: three comments renamed the regression files they cite (tests/r819-gis-* → tests/gis-*) when
     round numbers stopped being names. Comment text only — no statement changed.
     HASH ONLY once more (deps-runtime-majors): the header paragraph about where polygon-clipping's
     bytes arrive was re-measured after Turf 7 (it is its own async chunk now) and says so. Comment
     text only — the dynamic import and every statement are unchanged. */
  /* (wave4-refine) geom-2 -> geom-3: a ring with an edge of exactly 360° of longitude (one that runs along a whole
     parallel, as box(-180,s,180,n) does) was read as an antimeridian crossing and collapsed to a zero-width band —
     intersection and clip returned an EMPTY success. Such a ring is now read as the band / polar cap it is; a ring
     that circles a pole without saying which is refused by name (geometry-wraps-world) instead of being accepted
     as a wrong shape. Answers over ordinary rings are unchanged (the existing suite). */
  /* (gis-foundation-refine) geom-3 -> geom-4: buffers round a pole are caps closed along the pole and are no
     longer clamped to ±89.9999° (50 km at 89.9°N: 5,529 → π·50² km²); a buffer's long or high-latitude edge is
     offset point by point (a line's edge on its great circle, a ring's on its lon/lat edge — [0,89]→[180,89] at
     20 km: 2,497 → 10,152 km²); intersects / disjoint / contains / within are DE-9IM on closed sets (shapes that
     share only an edge now intersect; a boundary position is never within); every written edge is at most a
     quarter-turn of longitude. pointInGeometry is unchanged except at a pole. bbox / centroid / pointOnSurface /
     convexHull / simplify are new doors. Measured in tests/gis-foundation-refine-geometry-checks.test.mjs. */
  /* (gis-worker-columnar) geom-4 HASH ONLY: `relateBlock` asks a block of pairs through the predicates that already exist; no predicate, tolerance or refusal changed. */
  /* geom-6: consistent distance edges, scale-aware predicates, bounded dissolve and shared coverage topology. */
  'js/gis-geometry.js': { version: 'geom-6', sha256: '899a141cf2ff9cb8764eeb0ee58e8bae28cee3c0285f519acaddad4f19711e69' },
  /* The five below are FIRST declarations, not bumps — they are the kernels #R749 built and never
     recorded, plus the two that were older than the record and outside it. There is nothing to
     compare them against in a project saved before today, which is why a load of such a project
     now answers `unknown` for them rather than `same`. */
  /* (#R756) HASH ONLY, VERSION LEFT ALONE -- 'a faster walk over the same arithmetic'. The pixel
     loops of mask/diff/combine/merge/zonal were folded into one paced walk so a long run can be
     cancelled; not one operation changed, and tests/r754-gis-raster-cancel-checks measures a run
     with a never-cancelling ctx against the same run with no ctx at all, pixel for pixel. */
  /* (#R759) HASH ONLY AGAIN, AND THE CHOICE IS THE INTERESTING PART. `diff` now runs its pixel loop
     on the GIS worker when its caller hands over a door — a different THREAD, not a different answer:
     there is one implementation of the per-pixel rule (the job function), both arms call it, and
     tests/geo-gis-cancellation-checks.test.mjs (#R759) measures the two outputs byte for byte against an independently
     written fixture over NaN, infinities, declared sentinels and bands that declare none. A saved
     recipe replays to the same grid whether or not this browser has workers, which is exactly the
     condition for leaving the version where it is. */
  /* ⚠ (#R763) raster-1 IS DELIBERATELY NOT RAISED, and this is the distinction the version exists to
     draw. fromSamplerAsync stopped counting a pixel that THREW as `empty` as well as `failed`, so the
     two counters are disjoint and a caller can tell 「答えたが値が無かった」 from 「訊けなかった」
     (js/gis-sources.js region() splits its refusal on exactly that). Not one cell's value moves: the
     grid a saved recipe replays to is byte-for-byte the grid it replayed to yesterday. A changed
     DIAGNOSTIC is not a changed answer. */
  /* (#R764) raster-1 -> raster-2, AND THE CONTRAST WITH #R763 IS THE POINT. That round changed what
     this kernel REPORTED (failed apart from empty) and left the version alone, because no cell moved.
     This one changes what it can COMPUTE: a boundary pixel may now carry a fractional weight, so the
     same grid and the same zone can answer with a different area than raster-1 could produce. The
     default is untouched and a saved recipe replays identically — but 「同じレシピは、実装が違えば
     同じ答えではない」 is exactly the claim this number exists to make, and an engine that gained an
     answer it could not give before has changed.
     ⚠ ALSO: the answer names its rule (`boundary`) and two refusals are new
     (`boundary-rule-unknown`, `fraction-needs-area-rule`). */
  /* (#R774) raster-2 -> raster-3: `diff` and `merge` ask js/gis-units.js whether the two bands
     measure the same quantity before they do any arithmetic. A recipe over two grids that stated
     convertible units replays to a DIFFERENT NUMBER (1000 m − 1 km replayed as 999 and now replays
     as 0, in metres); one over incompatible or unreadable spellings replays to a REFUSAL
     (`unit-mismatch`) where it used to produce a grid. Grids that state no unit, or the same
     spelling, are untouched. */
    /* (#R783) raster-3 -> raster-4: coverOf stopped believing four corners and a centre. A concave
     pixel reported 1 where the spherical closed form says 0.92000389922 — measured +701.66 km²
     (0.44%) over a 4°×4° grid with 40 notches, so every fractional area, area integral, class area
     and area-weighted mean over a notched, bayed or holed zone moves with it. The new short cut
     fires only when no edge of the zone CAN touch the pixel box (all 360° of wrap), and it is
     4.8-17.6× faster than the wrong one. ⚠ Also new, and additive: zonal takes an explicit `total`
     rule and a band may declare its quantity — every existing call answers as it did. */
  /* (#R819) HASH ONLY. `sampleCellForms()` declares that a cell may also arrive as a ring, so
     js/gis-warp.js can hand over an exact footprint instead of its bounding box — but the caller
     has to ASK (`footprint:"exact"`), and the aggregation, the void rule, the apportioning and
     the mode tie-break are the same code deciding the same way. A recipe that names no footprint
     replays through the box, bit for bit. */
  /* (gis-chain-audit) HASH ONLY. samplerGrid() carries a band's stated `quantity` (a supplier's statement of
     what a cell means — js/population-grid.js says density) onto the band it builds; a band that states none
     is built exactly as before, so every recipe replays bit for bit. */
  /* (#W4) raster-4 -> raster-5: `sample` reads a longitude in the grid's own frame and treats the outer
     east/south edges as closed, so positions that answered `outside` now answer a value. */
  /* (atlas-gis-coordinate-integrity) The raster kernel keeps pixel and projected axes non-periodic and preserves band declarations through masks and compatible merges. */
  /* Component windows let the same split zone answer with pixels where its raw envelope was refused. */
  'js/gis-raster.js': { version: 'raster-8', sha256: 'b08d33058f78452e02fd522d30306ff36ce2eb8dca629508ddcac6fb964cde6f' },
  /* (#R774) A FIRST DECLARATION. js/gis-units.js decides whether two quantities may be combined and
     what the conversion is; every caller above asks it, so a change to the table or to the
     expression walk changes what a replayed recipe answers or refuses. */
    /* (#R783) units-1 -> units-2: the expression walk stopped returning `unit: null` for four
     different facts. abs / round / min / max / coalesce / number dropped the unit of a column that
     stated one; `len/len` could not say it was dimensionless; `len*dist` could not say it did not
     know. Now min/max/if/coalesce/% REFUSE m against km (unit-mismatch) and exact cancellation
     derives `1` — both change what a recipe replays to. The quantity vocabulary (kind / space /
     time / period, and which aggregations are allowed) is new and refuses nothing by itself: an
     undeclared quantity stays undeclared, which is not permission. */
  /* (#R819) HASH ONLY. `quantity()` now carries `denominator` — the NAME of the column a ratio is
     a ratio of — and publishes `specFields` so the supplying side and the panel read one list.
     It is carried, never resolved here: this kernel knows nothing about datasets. Measured: all
     nine aggregation methods answer the same verdict for the same quantity as before. */
  /* (#W4) units-2 -> units-3: an affine conversion is computed in exact integers (0 °C is 32 °F, not
     31.999999999999986) and ftUS / tsubo / mmHg / inHg are new spellings. */
  /* units-5 compares declared ratio populations and numerator identities. */
  'js/gis-units.js': { version: 'units-7', sha256: 'b7fb81dca756282d1230a82fad5c759aca5168fca24450f79f15daae170febd3' },
  /* (#R756) Hash only, for the same reason: the output-pixel loop now yields through the same
     paced walk, and the per-row cancel that had been unreachable code since #R749 is reached. */
    /* (#R783) HASH ONLY: the inverse mapping and the areal footprint boxes may now be computed in the
     GIS worker in budget-sized row blocks. One implementation (invAt / boxOf) runs on both threads,
     and tests/history-gis-warp-worker-budget-checks.test.mjs (#R783) measures the blocked grid, the unblocked grid and the grid
     of a declined door byte for byte. Not one pixel changes. */
  /* (#R819) HASH ONLY, AND THE THING NOT RAISED IS WORTH NAMING. The round gave this file a
     memory budget it reports against, a sink that writes the output a window at a time instead
     of holding the whole grid, and an exact-footprint road with a stated tolerance. All three
     are reached only by a caller that states them; a recipe that states none takes the same
     path. ⚠ Measured against #R783 ① — six methods, on-thread and off — byte for byte. */
  /* (atlas-gis-coordinate-integrity) Wide inverse sampling no longer repeats source columns. Geographic warps handle the longitude seam before converting to pixels. */
  'js/gis-warp.js': { version: 'warp-4', sha256: '39d54f4be04c69c34d35f7736aeb8c5058fe8fe1bf056fa4cd6a33daa5a9d58f' },
    /* (#R783) HASH ONLY: every function in FUNCS now declares what it does to a unit (keeps /
     dimensionless / no-unit / changes) so js/gis-units.js can ASK instead of guessing. The
     evaluator is untouched — the same expression over the same rows returns the same numbers. */
  /* (#R819) HASH ONLY. The evaluator was wrapped in `exprKernel()` so a worker can evaluate the
     SAME function rather than a copy of the rules, and `portable()` answers before a run whether
     a tree can travel. The parser, the numeric coercion and every function are the same bytes in
     a closure; the tests evaluate one expression on both sides and require identity. */
  'js/gis-expr.js': { version: 'expr-1', sha256: 'e046c9d1c9d0862816793e095a3633662db2c065ee5b51638b5cafaf2a0ccc3f' },
  /* (#R819) HASH ONLY, AND THE CHOICE IS DELIBERATE. The index can now build tiers instead of one
     grid, and it keeps counters (candidates / delivered / retained) so a caller can see what the
     prefilter saved. ⚠ A DIFFERENT CANDIDATE SET IS NOT A DIFFERENT ANSWER: every road hands the
     same predicate a superset of the same pairs, and the tests compare the delivered set against
     an unindexed sweep of the same data, and the default grid against a digest taken from the
     PREVIOUS version of this file. ⚠ If a tier ever dropped a true pair, this would be a raised
     version and a defect — which is why the falsification is measured rather than argued. */
  'js/gis-index.js': { version: 'index-1', sha256: '2b30c8888536ca03369682edb0d23baad162c31b35cbbdeac42db8e9dcb582b8' },
  /* (#R756) crs-1 -> crs-2: a refusal became an answer. The azimuthal equidistant plane was
     implemented and unreachable (it holds no EPSG code, and `measure` takes its plane as text), so
     `planeSpec()` now reads the spellings out of the PLANES table itself -- 'aeqd:<lon0>,<lat0>'
     and 'mollweide:<lon0>' name planes that were refused yesterday. A saved recipe naming one of
     those replays to a number where it used to replay to a refusal. */
    /* (#R783) crs-2 -> crs-3: no path that already produced a number moves (buildUtm.metric was
     factored out and measured bit-identical), but certify() and `tolerance` are new answers — a
     recipe that STATES a tolerance replays to a refusal plus the surfaces that can hold it, where
     crs-2 had no way to state one. The measurement behind it: EPSG:3857 area is +311% at 60°N and
     +10744% at 84°N; the datum term nobody had measured is +0.449% at the equator on this app's own
     sphere; and `exact: true` was a claim about a surface's OWN datum, not about the ground. */
  /* (voronoi) voronoi-1: the first version. The spherical nearest-site diagram (hull neighbours,
     octant clipping on the true positions, densification to the sphere's own error against WGS-84)
     and the branch-and-bound search for the farthest place. Raise it when a replayed `voronoi` step
     would draw a different border or name a different farthest place. */
  'js/gis-voronoi.js': { version: 'voronoi-1', sha256: '2ca8a32a3066960fd9e2c3a393359db9cc279da71158affc844755e9dee2acc3' },
  /* (gis-network) network-1: the first version. Graph construction (3-D grid snapping, endpoint or vertex nodes), Brandes
     betweenness, harmonic closeness, Dinic max flow with the min cut, Yen's k loop-free routes and the intact-versus-damaged
     comparison of a disruption. Raise it when a replayed `network` / `networkDisrupt` step would name a different node,
     a different cut, a different route or a different loss. */
  /* Explicit connector IDs or exact coordinates by default, bounded opt-in snapping, and feature-wide cost allocation. */
  'js/gis-network.js': { version: 'network-2', sha256: '623191322c266e191d0982abc62c25684aded14e88c77b9774a776b97526f823' },
  /* Karney inverse provides WGS 84 geodesic distances and azimuths for near-antipodes. */
  'js/gis-crs.js': { version: 'crs-4', sha256: 'e8047f4248c16a3e231bfbfd60555de589eff53b6bfef901d486733a378f9ecd' },
  /* Source-map document decoding, affine calibration and extraction are independently versioned in the dataset recipe. */
  'js/gis-map-source.js': { version: 'map-source-8', sha256: '5ec77378530585b964116c94874fb41970c32a80e9007e413c83db155a8fceab' },
  'js/gis-map-registration.js': { version: 'map-registration-7', sha256: '9eb99022dd535c77cd6d84409adcb98acde62510e1e1a1ba83a3a6e37d8581ab' },
  'js/gis-map-overlay.js': { version: 'map-overlay-1', sha256: 'cce8c07e548225d7b83da23015be4022254751184ac2234dc1266e45116eccd5' },
  'js/gis-map-raster-linework.js': { version: 'map-raster-linework-1', sha256: '30c9b5a3c496bad7116609a53348ae971116f87176eebef8d2f121db3ccee1bd' },
  'js/gis-map-linework.js': { version: 'map-linework-3', sha256: 'bb9024ed97c32ba9b92a1bd5246aeb393b2248b3d9fcf4461ee4034ffc6864cc' },
};

/* ⚠ THE OTHER HALF, AND IT IS THE HALF THAT MAKES THE FIRST ONE A RULE. A GIS module that is not a
   kernel must say WHY it cannot change a number, here, once. A reason is reviewable; an absence is
   not — and an absence is what let four answer-bearing kernels sit outside the ledger for a whole
   round. ⚠ 「まだ版を付けていない」 is not a reason. If it can change an answer it declares a version. */
export const NOT_A_KERNEL = {
  'js/gis-pipeline.js': 'a ledger of what stage each discovered dataset reached, and inspectors that LOOK at what a reader measured; it computes no value a recipe replays and writes no dataset — a saved recipe never replays through it',
  'js/gis-catalog-search.js': 'ranks and filters records a catalogue stated; it reads nothing and produces no value a saved recipe replays',
  'js/gis-fetch.js': 'chooses WHICH road a request takes (direct, the data relay, a signed address) and keeps the bytes it was given; it reads no value, so it cannot change a number — the same bytes arrive by every road, and a saved recipe replays by its recorded provenance',
  'js/gis-http.js': 'names why a remote read failed from the response (CORS, the words the server sent, a sign-in page); it reads no value and produces no answer a saved recipe replays',
  'js/gis-packed.js': 'a lossless codec (unpack(pack(g)) is g, number for number — tests/gis-scale-checks.test.mjs) and a store that keeps results in input order; it decides nothing about a shape and a saved recipe never replays through it',
  'js/gis-recovery.js': 'stores immutable dataset versions and reconstructs their lossless parts without computing a value that a saved recipe replays',
  'js/gis-engine-domain.js': 'states only where a planar engine may answer (coordinates inside lon ±180 / lat ±90 and no connected segment crosses the seam) and computes no number; inputs outside it stay on the geographic kernel (tests/duckdb-equivalence-checks.test.mjs)',
  'js/gis-core.js': 'mounts the modules and draws a dataset on the map; computes nothing',
  /* (#R783) the assembly, not the arithmetic: it decides what plays the part of the scope and what
     was handed over, mounts through js/gis-core.js, and computes nothing a saved recipe replays. */
  'js/gis-runtime.js': 'decides what plays the part of the scope and what was handed over; mounts through js/gis-core.js and computes nothing itself',
  'js/gis-panel.js': 'draws the screen out of the declarations; no arithmetic of its own',
  'js/gis-export.js': 'a writer of bytes — it reads no recipe and produces no answer a saved project replays; a re-export is a new file, not a replay',
  'js/gis-project.js': 'stores and replays recipes — it is the READER of these versions',
  'js/gis-atlas.js': 'the Atlas-facing surface; resolves refs and forwards to the ops',
  'js/gis-semantics.js': 'states what a dataset and its columns MEAN and warns before a step; it changes no result (check returns warnings, never refuses unless the caller passes strict), so no saved recipe replays differently',
  'js/gis-datasets.js': 'the registry and the column-typing contract, not an answer to a step',
  'js/gis-sources.js': 'where data is acquired FROM; what it served is reported in `coverage`, which travels with the answer rather than in the engine record',
  'js/gis-layers.js': 'the bridge to what the renderer holds; same reason as js/gis-sources.js',
  'js/gis-overture.js': 'where Overture Maps data is read FROM (a window of a GeoParquet release); same reason as js/gis-remote.js — the coverage verdict is js/gis-sources.js coverageOf() and travels with the dataset, and it computes nothing a saved recipe replays (the recipe is the window and conditions, in provenance.recipe)',
  'js/gis-analysis-pipeline.js': 'a recipe of recipes — it holds which gis step uses the region and which feeds which, and runs each step through the `gis` door; every number is an op answer already recorded by its own kernel version, and it does no arithmetic of its own',
  'js/gis-forecast.js': 'where model output is acquired FROM (Open-Meteo flood and weather forecasts); the datasets it makes are bodies with their own provenance (source, terms, fetchedAt), not an op a saved project replays, and it computes only a peak and a threshold comparison',
  'js/gis-map-source-store.js': 'stores original bytes, checkpoints and verified feature bodies without changing their geometry',
  'js/gis-remote.js': 'where data is acquired FROM (catalogues of the world, a remote COG); same reason as js/gis-sources.js — the coverage verdict is js/gis-sources.js coverageOf() and travels with the dataset, and it computes nothing a saved recipe replays',
  'js/gis-shapefile.js': 'a reader of bytes — what it decoded is the dataset, and a re-import is a new import, not a replay',
  'js/gis-geopackage.js': 'a reader of bytes; same reason as js/gis-shapefile.js',
  'js/gis-pmtiles.js': 'a reader of bytes and ranges; same reason as js/gis-shapefile.js',
  'js/gis-ogcapi.js': 'a reader of a feature service at a URL: the features are the server own, and what it could not say travels in `coverage`; the dataset it feeds replays by its recorded provenance, not a recipe',
  'js/gis-cog.js': 'a window of a file at a URL: the values are js/gis-geotiff.js and js/gis-warp.js; what it could not answer travels in `coverage`, and the dataset it feeds replays by its recorded provenance, not a recipe',
  'js/gis-geotiff.js': 'a reader of bytes; same reason as js/gis-shapefile.js',
  'js/gis-worker.js': 'moves work off the main thread; the arithmetic it runs belongs to the kernel that registered it',
};

/* The hash the gate compares. ⚠ One implementation, called by the recorder and by the check — two
   spellings of 「この版のハッシュ」 would disagree the first time either was touched. */
export function kernelHash(text) {
  return createHash('sha256').update(String(text).split('\r\n').join('\n'), 'utf8').digest('hex');
}

/* The version a kernel's source DECLARES, read out of the source itself rather than imported: the
   check must be able to compare the file on disk against this ledger without evaluating a module
   that reaches for `window`. Returns null when the declaration is absent, which the gate reports as
   a missing declaration rather than as a match. */
export function declaredVersion(text) {
  const m = /const\s+KERNEL_VERSION\s*=\s*'([^']+)'/.exec(String(text));
  return m ? m[1] : null;
}

/* ⚠ (#R752) THE POPULATION, AND IT IS COUNTED RATHER THAN LISTED. `read(rel)` hands back the source
   of one repo-relative path; this walks the GIS modules and sorts each into declaring / not. The
   gate then has three things to check and none of them is 「誰かが思いついた一覧」:
     · a declaring file with no ledger row      → unrecorded
     · a ledger row whose file no longer declares → stale
     · a file in neither set                    → undecided
   ⚠ `files` IS THE CALLER'S, because this module must not know how the repository is walked (it is
   imported by a test that already has the checkout in its hands). */
export function classifyKernels(files, read) {
  const declaring = [], silent = [], undecided = [], unrecorded = [], stale = [];
  for (const rel of files) {
    const version = declaredVersion(read(rel));
    const recorded = Object.prototype.hasOwnProperty.call(KERNELS, rel);
    const excused = Object.prototype.hasOwnProperty.call(NOT_A_KERNEL, rel);
    if (version) {
      declaring.push(rel);
      if (!recorded) unrecorded.push(rel);
      /* ⚠ A file cannot be both. Declaring a version and being excused from having one is two
         statements about the same module, and the gate must not pick one. */
      if (excused) undecided.push(rel);
    } else {
      if (recorded) stale.push(rel);
      else if (excused) silent.push(rel);
      else undecided.push(rel);
    }
  }
  return { declaring, silent, undecided, unrecorded, stale };
}
