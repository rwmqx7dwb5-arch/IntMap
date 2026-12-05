#!/usr/bin/env node
/* Current precision: unsimplified source geometry / five digits. --precision-only preserves every
   existing identity and unreproducible correction. The reproduction measurements
   in the historical notes below refer to the former 0.008° / three-digit file. */
/* ============================================================================
 *  IntMap · data/cshapes.js — the day-exact borders of 1886–2019   (#R700)
 * ----------------------------------------------------------------------------
 *  ══ WHY THIS FILE EXISTS ═══════════════════════════════════════════════════════════════════════
 *  data/cshapes.js is the committed record the time machine answers with for
 *  the whole of 1886–2019, it is the outline the two world-war layers are cut from, and it is the
 *  yardstick scripts/build-hist-borders.mjs asks «is this a world?» of — and until this round it was
 *  THE ONLY ONE OF THE THREE BORDER RECORDS THAT COULD NOT SAY WHERE ITS BYTES CAME FROM. The other
 *  five bundles beside it (hist-borders, hist-eras, hist-admin1, kuni, border-coast) each have a
 *  build script and a `--check` gate; this one had neither, so nothing measured it, nothing could
 *  re-derive it, and — the reason this round was opened — NOTHING SAID WHAT IT COSTS TO SHIP IT.
 *
 *  ══ ⚠⚠⚠ THE LICENCE IS CC BY-NC-SA 4.0, AND IT IS A VALUE HERE RATHER THAN A SENTENCE ══════════
 *  Read 2026-09-11 off the publisher's own page, verbatim: «CShapes by Schvitz, Rüegger, Girardin,
 *  Cederman, Weidmann, Gleditsch is licensed under a Creative Commons Attribution-NonCommercial-
 *  ShareAlike 4.0 International License.» Attribution is therefore a CONDITION OF REDISTRIBUTION,
 *  and IntMap redistributes this record as committed bytes, not as a live call.
 *  ⚠ #R689 is the reason this is a `LIC()` value and not a paragraph: 739 Pleiades cities shipped
 *  under CC BY 3.0 with the obligation written as prose in a generated file's header, and no
 *  reader-facing page named Pleiades at all. Prose is addressed to whoever reads the file next, and
 *  whoever reads the file next is not a program. `--check` below asks js/reference-data.js whether
 *  the credit is paid, the same way scripts/build-hist-cities.mjs does, from the same LIC() value.
 *
 *  ══ ⚠⚠⚠ THE COMMITTED FILE IS NOT A PURE FUNCTION OF THE UPSTREAM, AND THAT IS WHY NOTHING HERE
 *     WRITES IT ════════════════════════════════════════════════════════════════════════════════
 *  Measured this round, feature by feature: 705 of the 710 records rebuild from CShapes 2.0. The
 *  other five — «German Federal Republic» ×3 and «German Democratic Republic» ×2, covering
 *  1945-05-08 to 2019-12-31 — DO NOT. #R145/#R146 rebuilt them from the authoritative modern
 *  Bundesländer (deutschlandGeoJSON, © GeoBasis-DE / BKG) because CShapes' inner-German border was
 *  measured 8.1 km out on average and 31.2 km at worst, and #R142 added the West Berlin ring that
 *  CShapes has no polygon for at all. Their rings are the twelve at the tail of the pool, carrying
 *  four decimals where the rest of the file carries three — which is how they are still visible.
 *  ⚠ SO A REBUILD FROM THE UPSTREAM ALONE WOULD SILENTLY REVERT TWO ROUNDS OF CORRECTION. That is
 *  a change to shipped geometry, which is a decision for a round that takes the German rebuild with
 *  it — not a side effect of running a script. The default mode therefore builds the whole record
 *  IN MEMORY and holds it against the committed bytes, and writes nothing.
 *
 *  ══ THE SIMPLIFICATION PARAMETERS ARE RE-DERIVED HERE, NOT COPIED FROM THE PROSE ═══════════════
 *  DEV-NOTES-ARCHIVE says «0.008° / 3 digits» and the shipped file disagrees with it on its face —
 *  2,900 of its coordinates carry four decimals. Both are true: the four-decimal ones are the
 *  German patch above, and the CShapes half of the file really is 0.008°/3. That was established by
 *  rebuilding and comparing, not by reading:
 *      tol 0.001 → 70 pts   0.004 → 46   0.006 → 37   0.008 → 33   0.010 → 31     (Puerto Rico 1886,
 *      and the committed ring is 33 points, byte-identical at 0.008 and at no other step)
 *  and over the whole record, at tol 0.008 / 3 decimals / drop rings under 0.0001 deg²:
 *      1,991 rings against the committed 1,991 · 334,134 points against 334,140 ·
 *      1,985 of 1,991 rings BYTE-IDENTICAL AT THE SAME POOL INDEX (99.70%)
 *  ⚠ AND THE LAST PIECE WAS THE ROUNDING, WHICH IS NOT toFixed. 117 rings differed by one digit in
 *  a handful of vertices — every one of them at a coordinate that is EXACTLY a half (26.0625,
 *  -162.5625: dyadic fractions, exactly representable). V8's toFixed breaks those ties away from
 *  zero; the writer that made this file broke them TO EVEN, the way a C `printf("%.3f")` does. Ties
 *  are therefore resolved on the double's own decimal expansion (`toFixed(20)`, correctly rounded)
 *  rather than by multiplying by 1000 — the multiplication turns -74.2325, which is NOT a half, into
 *  one, and rounding that to even moves 684 rings instead of 117.
 *  ⚠ The six rings that still differ each keep one extra vertex the rebuild drops, at a deviation
 *  sitting on the tolerance. `>=` instead of `>` at the threshold, taking the last farthest point
 *  instead of the first, and unclamped perpendicular distance were all measured: none of them closes
 *  the six and two of them open dozens more. It is recorded rather than papered over.
 *
 *      node scripts/build-cshapes.mjs --fetch    # download CShapes 2.0 into the cache (26.3 MB)
 *      node scripts/build-cshapes.mjs            # rebuild from the cache and compare — writes nothing
 *      node scripts/build-cshapes.mjs --check    # verify the COMMITTED file's invariants (offline)
 *      node scripts/build-cshapes.mjs --measure  # print the tolerance sweep and write nothing
 *      node scripts/build-cshapes.mjs --review   # apply scripts/cshapes/review.json to the committed file (idempotent)
 *      node scripts/build-cshapes.mjs --effective # ask Wikidata which change days have a later effective date → scripts/cshapes/effective.json
 *      node scripts/build-cshapes.mjs --regions  # derive the regions review.json cuts along → scripts/cshapes/regions.json (network; --refresh re-derives those already photographed)
 *
 *  ⚠ `--check` IS THE ONLY MODE CI CAN RUN, and it deliberately re-derives nothing: the upstream is
 *  26.3 MB from a university web server that refused three of this round's connections outright, and
 *  a gate that needs it is a gate that goes red for the weather. So `--check` proves what the
 *  committed bytes must satisfy for the app to be able to draw them, and — the part that is not
 *  structural — re-asks the neighbouring bundle the question the neighbour asks of this one.
 * ==========================================================================*/
import { readFileSync, writeFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { LIC } from './histcities/lang.mjs';
import { geometryOf, identityOf, repoolGeometry, previousPrecision, generatedPrecision } from './histborders/precision.mjs';
import { changeDays, askedDays, effectiveQuery, candidatesOf, effectiveProblems, NEAR } from './cshapes/effective.mjs';
import { cutPolygon, overlapsRegion, receive, roundMP, unionAll, bboxOf, mpArea, deriveRegion, regionProblems, DECIMALS as CUT_DECIMALS } from './cshapes/cuts.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'data', 'cshapes.js');
const HB = join(ROOT, 'data', 'hist-borders.js');
const REF = join(ROOT, 'js', 'reference-data.js');
const TB = join(ROOT, 'js', 'time-borders.js');
const CACHE = process.env.INTMAP_CSHAPES_CACHE || join(tmpdir(), 'intmap-cshapes-cache');
const GEOJSON = join(CACHE, 'CShapes-2.0.geojson');
const URL_GEOJSON = 'https://icr.ethz.ch/data/cshapes/CShapes-2.0.geojson';

/* ⚠ THE ONE PLACE THAT SAYS WHAT SHIPPING THIS RECORD COSTS. `paidBy` is not a label, it is the
   exact `n` of the js/reference-data.js row that pays the credit — the check below compares the
   two, so the obligation cannot be satisfied by a row that merely looks similar.
   ⚠⚠⚠ (#729) AND THE LITERALS MOVED HERE, RATHER THAN A SECOND COPY BEING WRITTEN BESIDE THEM.
   The shared vocabulary (js/data-governance.js) is what `npm run check:datagov` reads, and it reads
   it STATICALLY — a declaration assembled out of identifiers is one the gate has to answer
   「読めなかった」 about, which is a different thing from 「述べていない」 but just as unverified. So the
   strings live in GOVERNANCE, which is the literal, and LICENCE is BUILT FROM IT below. The
   direction matters: two spellings of one obligation is the defect this whole round exists to
   remove, and inverting it here costs nothing because LIC() still validates every field.
   ⚠ THE FIELDS ARE MAPPED, NOT HANDED OVER WHOLE. LIC()'s `source` means 「the row that PAYS」 while
   the shared vocabulary's `source` group means 「where the data came from」 — two different facts
   wearing one word. Handing the object over whole would read the paying row as a URL and leave
   `paidBy` silent, which is the one obligation this bundle exists to record. */
export const CSHAPES_SOURCE = {
    publisher: 'Schvitz, Rüegger, Girardin, Cederman, Weidmann, Gleditsch (ICR, ETH Zürich)',
    url: 'https://icr.ethz.ch/data/cshapes/',
    licence: 'CC BY-NC-SA 4.0',
    licenceUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
    attribution: true,
    paidBy: 'CShapes 2.0 (Schvitz et al., ETH Zürich)',
    /* (sales-pro-audiences) the citation the publisher asks for, as a value the open-data catalogue passes on (CITATION
       below is built from it, not spelled a second time) */
    cite: 'Schvitz, Guy, Seraina Rüegger, Luc Girardin, Lars-Erik Cederman, Nils Weidmann, and Kristian Skrede Gleditsch. 2022. "Mapping The International System, 1886-2017: The CShapes 2.0 Dataset." Journal of Conflict Resolution 66(1): 144–61.',
    retrievedAt: '2026-09-11',
    /* ⚠ `static` IS A FRESHNESS ANSWER, NOT THE ABSENCE OF ONE. CShapes 2.0 is a published,
       finished dataset covering 1886-2019; there is no next edition for this copy to be behind.
       Saying nothing would make the gate answer `unknown`, which sends a reader after a refresh
       that does not exist. EXPIRES: if ETH Zürich publishes a CShapes 3.0. */
    cadence: 'static',
    cadenceBasis: {
      kind: 'stated',
      observed: 'CShapes 2.0 (Schvitz et al. 2022) is a published, finished dataset covering 1886-2019; ETH Zurich distributes one release',
      expires: 'if ETH Zurich publishes a CShapes 3.0 or a revised 2.x release',
      canon: 'this record (the only builder that reads CShapes)',
    },
    builtBy: 'scripts/build-cshapes.mjs',
  };
export const GOVERNANCE = (() => {
  const own = CSHAPES_SOURCE;
  /* (cshapes-review-cuts) part of the shipped outlines is cut along OpenHistoricalMap relations (scripts/cshapes/review.json
     `cuts`, each relation pinned by version in scripts/cshapes/regions.json), so the record names that upstream beside
     CShapes — CC0 makes no credit a condition, but the declared upstreams must be what the bytes are made of. The
     CShapes entry is built from `own`, never spelled a second time. */
  const cshapes = { publisher: own.publisher, url: own.url, licence: own.licence, attribution: own.attribution, paidBy: own.paidBy, cite: own.cite };
  const ohm = { publisher: 'OpenHistoricalMap', url: 'https://www.openhistoricalmap.org/', licence: 'CC0 1.0',
    licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/', attribution: false, contributes: 'outline' };
  const nlsc = { publisher: 'National Land Surveying and Mapping Center, Ministry of the Interior',
    url: 'https://data.gov.tw/en/datasets/7442', licence: 'Open Government Data License, version 1.0 (Taiwan)',
    licenceUrl: 'https://data.gov.tw/en/license', attribution: true, retrievedAt: '2026-12-04',
    paidBy: 'National Land Surveying and Mapping Center (Taiwan) — county and city boundaries',
    cite: 'National Land Surveying and Mapping Center, Ministry of the Interior (2020). Direct-controlled municipality, county and city boundaries (TWD97 longitude and latitude), COUNTY_MOI_1090820. Available under the Open Government Data License, version 1.0.',
    contributes: 'the outlines of selected islands in Kinmen and Matsu (COUNTY_MOI_1090820)' };
  const codh = { publisher: 'ROIS-DS Center for Open Data in the Humanities (CODH)',
    url: 'https://geoshape.ex.nii.ac.jp/city/', licence: 'CC BY-SA 4.0',
    licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/', attribution: true,
    paidBy: 'CODH — Historical Administrative Areas Dataset Beta',
    cite: 'ROIS-DS Center for Open Data in the Humanities, Historical Administrative Areas Dataset Beta, doi:10.20676/00000447.',
    contributes: 'independently licensed Habomai land polygons from the 1924-12-31 and 1920-01-01 editions' };
  return {
  'data/cshapes.js': { ...own, upstreams: [cshapes, ohm, nlsc, codh],
    /* (describes.*) what the publisher's page (icr.ethz.ch/data/cshapes, read 2026-11-20) states, and the span MEASURED on the
       committed bundle (first start 1886-01-01, last end 2019-12-31). The page gives no positional accuracy, scale or resolution, so none is declared. */
    period: { start: '1886-01-01', end: '2019-12-31', note: 'the publisher states 1886 to 2019 (1816 for CShapes-Europe, which this bundle does not carry); measured on the bundle: first start 1886-01-01, last end 2019-12-31' },
    asOf: '2019-12-31',
    completeness: { records: 744, polityCodes: 254, note: 'Each geometry applies only during its recorded interval. Unmapped places and dates have no territorial assignment from this bundle.' },
    extent: 'the borders of independent states and dependent territories (publisher statement); 744 records in the committed bundle (measured)',
    method: 'border changes coded from published sources: the Territorial Change Dataset (Tir et al. 1998), with the boundary encyclopedias of Biger (1995) and Brownlie (1979) named by the publisher',
    /* which record's line stands where both speak: CShapes everywhere, except the regions a reviewed cut names */
    priority: { rank: ['CShapes 2.0', 'OpenHistoricalMap', 'National Land Surveying and Mapping Center', 'CODH'],
      over: 'CShapes 2.0 supplies the general outlines. Reviewed cuts in scripts/cshapes/review.json use OpenHistoricalMap, NLSC, or CODH outlines for the places and spans stated in the review.' } },
  };
})();

/* The same statement in the shape the histcities record loader and its gate already speak — built
   from the values above, never spelled a second time. */
export const LICENCE = LIC({
  publisher: GOVERNANCE['data/cshapes.js'].publisher,
  licence: GOVERNANCE['data/cshapes.js'].licence,
  url: GOVERNANCE['data/cshapes.js'].url,
  attribution: GOVERNANCE['data/cshapes.js'].attribution,
  source: GOVERNANCE['data/cshapes.js'].paidBy,
  read: GOVERNANCE['data/cshapes.js'].retrievedAt,
});
/* ⚠ (#R717) THE BUNDLE'S OWN `src` LINE, ASSEMBLED FROM THE LICENCE VALUE ABOVE rather than
   spelled a second time — the rights have to travel with the data (#R689), and a second spelling
   is how the data and the record of its terms part company. */
export const SRC = 'CShapes 2.0 (Schvitz et al. 2022, icr.ethz.ch/data/cshapes) · ' + LICENCE.licence;

/* the citation the publisher asks for, in the publisher's own words and spelling — NOT translated,
   because a bibliographic reference and a licence name are the source's, not the reader's */
export const CITATION = GOVERNANCE['data/cshapes.js'].cite;

/* ── the simplification, measured above ─────────────────────────────────────*/
const LEGACY_TOL = 0.008;   /* Old reconstruction, only for detecting corrections. */
const TOL = 0;          /* Measured precision default; see precisionOnly(). */
const MIN_AREA = 0.0001;    /* drop a simplified ring smaller than this (deg²) — 1,992 rings without it, 1,991 with */
const DEC = 3;              /* coordinate decimals */

/* ⚠⚠ (#R716) THE ALLOWANCE HAD OUTLIVED THE THING IT ALLOWED. #R700 measured six unreferenced
   rings (1,569 points, 0.46% of 337,697) — the four CShapes German rings #R146 replaced and the
   two West Berlin rings #R142 wrote before it — and wrote «re-measure, do not raise» against the
   day the pool was rebuilt. The pool WAS re-pooled by #R711/#R712's precision work, which carried
   those six away, and the ratchet was not re-measured: it went on offering 1,569 points of slack
   to a file that had none. A reverse ratchet is only a ratchet while it touches the metal, so this
   one is measured, not remembered — `check()` counts the orphans and the allowance is what the
   committed bundle actually holds, which is zero.
   · observation — the committed data/cshapes.js, 2026-09-14, counted by `check()` itself:
     0 unreferenced rings, 0 points
   · expires — the moment the bundle is rebuilt or re-pooled; re-measure, do not raise
   · canon — this constant; nothing else holds a copy */
const ORPHAN_POINTS = 0;

const ymd = (y, m, d) => y * 10000 + m * 100 + d;

/* ── geometry ───────────────────────────────────────────────────────────────*/
/* Douglas-Peucker with both ends anchored. The bundle stores CLOSED rings (first point repeated at
   the end — all 2,005 of them, measured), which is the opposite of data/hist-borders.js's
   convention, so the ring is simplified as a PATH and the closure looks after itself. */
function dp(pts, tol) {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    if (b - a < 2) continue;
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, dd = dx * dx + dy * dy;
    let best = -1, bi = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = pts[i];
      let e;
      if (dd === 0) e = (px - ax) ** 2 + (py - ay) ** 2;
      else { let t = ((px - ax) * dx + (py - ay) * dy) / dd; t = t < 0 ? 0 : t > 1 ? 1 : t;
             e = (px - ax - t * dx) ** 2 + (py - ay - t * dy) ** 2; }
      if (e > best) { best = e; bi = i; }
    }
    if (best > tol * tol) { keep[bi] = 1; stack.push([a, bi], [bi, b]); }
  }
  const out = []; for (let i = 0; i < pts.length; i++) if (keep[i]) out.push(pts[i]);
  return out;
}

/* ⚠ TIES GO TO EVEN, AND THE TIE IS FOUND IN THE DOUBLE'S OWN DECIMAL EXPANSION — see the header.
   `x * 1000 % 1 === 0.5` is not the same question: it says yes for -74.2325, whose double is not a
   half at all, and answering the wrong question there moves 684 rings instead of 117. */
function dec3(x) {
  const s = x.toFixed(20);                     /* correctly rounded, so the digits after DEC are the double's */
  const neg = s[0] === '-', body = neg ? s.slice(1) : s;
  const dot = body.indexOf('.');
  const keep = body.slice(0, dot) + body.slice(dot + 1, dot + 1 + DEC), rest = body.slice(dot + 1 + DEC);
  let up;
  if (rest[0] > '5') up = 1;
  else if (rest[0] < '5') up = 0;
  else up = /[1-9]/.test(rest.slice(1)) ? 1 : ((+keep[keep.length - 1]) % 2 === 0 ? 0 : 1);
  const t = (BigInt(keep) + BigInt(up)).toString().padStart(DEC + 1, '0');
  const v = +(t.slice(0, t.length - DEC) + '.' + t.slice(t.length - DEC));
  return neg ? -v : v;
}
const round = r => r.map(p => [dec3(p[0]), dec3(p[1])])
  .filter((p, i, a) => i === 0 || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]);

const ringArea = r => { let s = 0;
  for (let i = 0, n = r.length; i < n; i++) { const p = r[i], q = r[(i + 1) % n]; s += p[0] * q[1] - q[0] * p[1]; }
  return s / 2; };
/* the land a set of polygons speaks about, deg² — shell positive, holes negative. Overlap between
   two records is counted twice, exactly as scripts/build-hist-borders.mjs counts it, because the
   two numbers are compared with each other. */
const polyArea = polys => { let a = 0;
  for (const p of polys) p.forEach((ring, k) => { a += (k === 0 ? 1 : -1) * Math.abs(ringArea(ring)); });
  return a; };

/* ── the committed bundles ──────────────────────────────────────────────────*/
const evaluate = (file, global) => { const w = {};
  new Function('window', readFileSync(file, 'utf8'))(w); return w[global]; };

/* ⚠ THE WINDOW IS THE APP'S, NOT A NUMBER TYPED TWICE. js/time-borders.js decides which years this
   record is asked for; if the bundle and that decision disagree, the years in between are drawn by
   nobody. Read from the app rather than restated here — and if it cannot be read, that is a failure
   and not a default (#R488: a check that silently loses its subject goes green for ever). */
function appWindow() {
  const m = /const\s+CS_MIN\s*=\s*(\d{4})\s*,\s*CS_MAX\s*=\s*(\d{4})/.exec(readFileSync(TB, 'utf8'));
  if (!m) throw new Error('js/time-borders.js no longer declares CS_MIN/CS_MAX, so the window this record must fill cannot be read');
  return [+m[1], +m[2]];
}

/* the world a record draws on 15 June of each year of a window, deg², one area per record */
function coverage(d, lo, hi, exclusiveEnd) {
  const area = d.feats.map(f => polyArea(f[8].map(poly => poly.map(ri => d.rings[ri]))));
  const out = [];
  for (let y = lo; y <= hi; y++) {
    const t = ymd(y, 6, 15);
    let a = 0, n = 0;
    d.feats.forEach((f, i) => {
      const s = ymd(f[2], f[3], f[4]), e = ymd(f[5], f[6], f[7]);
      if (s <= t && (exclusiveEnd ? e > t : e >= t)) { a += area[i]; n++; }
    });
    out.push({ y, covered: a, n });
  }
  return out;
}

/* ── fetch ──────────────────────────────────────────────────────────────────
   ⚠ RETRIES ARE NOT DECORATION. Measured this round: three of the first five connections to
   icr.ethz.ch timed out at undici's 10 s connect ceiling and the fourth delivered all 26,344,671
   bytes. A one-shot download would have reported the dataset as gone. */
async function fetchUpstream() {
  mkdirSync(CACHE, { recursive: true });
  for (let i = 0; i < 8; i++) {
    try {
      const r = await fetch(URL_GEOJSON);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const b = Buffer.from(await r.arrayBuffer());
      if (b.length < 1e7) throw new Error('only ' + b.length + ' bytes — not the whole dataset');
      writeFileSync(GEOJSON, b);
      return b.length;
    } catch (e) {
      console.error('  attempt ' + (i + 1) + ': ' + ((e.cause && e.cause.code) || e.message));
      await new Promise(s => setTimeout(s, 3000 * (i + 1)));
    }
  }
  throw new Error('could not fetch ' + URL_GEOJSON);
}

/* ── build (in memory) ──────────────────────────────────────────────────────
   The pool is filled in the upstream's own feature order, which is the order the committed file is
   in — measured: all 710 identity tuples (name, gwcode, start, end) match position for position. */
export function cutCShapesRing(ring, tol = TOL, decimals = 5) {
  return decimals === 3 ? round(dp(ring, tol)) : dp(ring, tol).map(p => p.map(v => +v.toFixed(decimals)))
    .filter((p,i,a) => !i || p[0] !== a[i-1][0] || p[1] !== a[i-1][1]);
}

function build(tol = TOL, minArea = MIN_AREA, decimals = 5) {
  if (!existsSync(GEOJSON)) throw new Error('no cached upstream at ' + GEOJSON + ' — run `node scripts/build-cshapes.mjs --fetch` first');
  const up = JSON.parse(readFileSync(GEOJSON, 'utf8'));
  const rings = [], pool = new Map();
  const put = r => { const k = JSON.stringify(r); let i = pool.get(k);
    if (i === undefined) { i = rings.length; rings.push(r); pool.set(k, i); } return i; };
  const feats = [];
  for (const f of up.features) {
    const p = f.properties, g = f.geometry;
    const polys = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).map(poly => {
      const out = [];
      for (const ring of poly) {
        const s = cutCShapesRing(ring, tol, decimals);
        if (s.length < 4) continue;                       /* a closed ring needs three distinct corners */
        if (Math.abs(ringArea(s)) < minArea) continue;
        out.push(put(s));
      }
      return out;
    }).filter(poly => poly.length);
    feats.push([p.cntry_name, p.gwcode, p.gwsyear, p.gwsmonth, p.gwsday, p.gweyear, p.gwemonth, p.gweday, polys]);
  }
  return { v: 2, src: SRC, rings, feats,
    precision: generatedPrecision(tol, decimals, feats.length) };
}

/* ── default mode: rebuild and hold it against the shipped bytes ────────────*/
function compare() {
  /* (cshapes-review-findings) the upstream WITH the reviewed findings applied — the ledger the committed file carries */
  const made = applyReview(build(), readReview()).data;
  const have = evaluate(OUT, '__CSHAPES');
  const pts = a => a.reduce((n, r) => n + r.length, 0);
  console.log(`rebuilt  ${made.feats.length} records  ${made.rings.length} rings  ${pts(made.rings)} points`);
  console.log(`shipped  ${have.feats.length} records  ${have.rings.length} rings  ${pts(have.rings)} points  ${statSync(OUT).size} bytes`);

  let idEq = 0;
  for (let i = 0; i < Math.min(made.feats.length, have.feats.length); i++)
    if (made.feats[i].slice(0, 8).join('|') === have.feats[i].slice(0, 8).join('|')) idEq++;
  console.log(`identities (name, gwcode, span) matching position for position: ${idEq}/${have.feats.length}`);

  let same = 0;
  for (let i = 0; i < Math.min(made.rings.length, have.rings.length); i++)
    if (JSON.stringify(made.rings[i]) === JSON.stringify(have.rings[i])) same++;
  console.log(`rings byte-identical at the same pool index: ${same}/${made.rings.length}`);

  const differ = [];
  for (let i = 0; i < have.feats.length; i++)
    if (JSON.stringify(made.feats[i][8]) !== JSON.stringify(have.feats[i][8])) differ.push(i);
  console.log(`records whose polygons the upstream does not reproduce: ${differ.length}`
    + (differ.length ? ' — ' + differ.map(i => `${have.feats[i][0]} ${have.feats[i][2]}-${have.feats[i][5]}`).join(', ') : ''));
  console.log('⚠ nothing was written. The shipped bundle carries #R145/#R146\'s German geometry, which is not in the upstream;');
  console.log('  replacing it is a change to shipped geometry and belongs to a round that takes that rebuild with it.');
}

/* ── measure: the sweep that chose the tolerance, and nothing written ───────*/
function measure() {
  const have = evaluate(OUT, '__CSHAPES');
  const target = new Set(); for (let i = 0; i < have.rings.length; i++) target.add(JSON.stringify(have.rings[i]));
  console.log('shipped: ' + have.rings.length + ' rings, ' + have.rings.reduce((n, r) => n + r.length, 0) + ' points');
  console.log('  tol     rings    points   byte-identical rings');
  for (const tol of [0.002, 0.004, 0.006, 0.008, 0.01, 0.012, 0.015]) {
    const made = build(tol, MIN_AREA, 3);
    let hit = 0; for (const r of made.rings) if (target.has(JSON.stringify(r))) hit++;
    console.log(`  ${String(tol).padEnd(7)} ${String(made.rings.length).padStart(5)} ${String(made.rings.reduce((n, r) => n + r.length, 0)).padStart(9)}   ${hit}`);
  }
}

/* The old survey remains the identity/metadata owner. Only shapes which the old
   build reproduces exactly may be replaced: corrected records are never reverted. */
export function refineCShapes(have, baseline, finer) {
  const old = new Map(baseline.feats.map(f => [identityOf(f), f]));
  const fine = new Map(finer.feats.map(f => [identityOf(f), f]));
  return repoolGeometry(have, f => {
    const b = old.get(identityOf(f)), n = fine.get(identityOf(f));
    if (!b || !n) return null;
    const current = JSON.stringify(geometryOf(have, f));
    if (current !== JSON.stringify(geometryOf(baseline, b)) && current !== JSON.stringify(geometryOf(finer, n))) return null;
    return geometryOf(finer, n);
  });
}

/* ══ (cshapes-review-findings) THE REVIEWED FINDINGS, APPLIED TO THE COMMITTED BUNDLE ═════════════════════
   scripts/cshapes/review.json judges findings against the treaty or instrument that made a change, and this
   applies the verdicts that act on the map. Three kinds, each a FACT with its span — never a branch in a reader:
     · `edges`  — the day a change is drawn on moves to the day it took effect (consecutive rows of one code,
                  the boundary between them moved; the outline of each row is kept);
     · `ground` — whole polygons move from one record to another for a span. A polygon moves only when every
                  vertex of its outer ring is inside `within`; a polygon of the source record that is PARTLY
                  inside throws, so a selector that would cut land fails the build instead of drawing a cut;
                  a record that does not exist must be declared in `units`;
     · `cuts`   — (cshapes-review-cuts) a PART of an outline moves to another record for a span, cut along a
                  boundary the ledger derives from a cited record (`regions`, photographed in
                  scripts/cshapes/regions.json by `--regions`); scripts/cshapes/cuts.mjs says how a cut treats
                  the slivers two records' lines leave between them. Applied after `edges` and `ground`, in order;
                  a recipient that has no row on some day of the span must be declared in `units`;
     · `notes`  — what the reader is told on the outline's card, copied whole into the bundle (`review.notes`),
                  which travels in the head js/hist-bundles.js hands to the page, tiled or whole.
   ⚠ IT IS IDEMPOTENT, AND check() HOLDS IT TO THAT: applied to its own output it changes nothing (a polygon
   already moved is no longer in the source record; a boundary already moved is already at its day). So the
   committed bundle can be checked offline by re-applying the ledger to it. Rows are split where a span begins
   or ends and never merged — a split that already exists is not made twice. */
const REVIEW = join(ROOT, 'scripts', 'cshapes', 'review.json');
export const readReview = (file = REVIEW) => JSON.parse(readFileSync(file, 'utf8'));
/* (cshapes-review-cuts) the photograph of the regions the cuts are made along — written by `--regions`, read offline */
const REGIONS = join(ROOT, 'scripts', 'cshapes', 'regions.json');
export const readRegions = (file = REGIONS) => (existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null);
const unymd = (k) => [Math.floor(k / 10000), Math.floor(k / 100) % 100, k % 100];
const byStart = (a, b) => ymdA(rowS(a)) - ymdA(rowS(b));
const ymdA = (a) => ymd(a[0], a[1], a[2]);
const dayShift = (a, n) => { const t = new Date(Date.UTC(a[0], a[1] - 1, a[2] + n)); return [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()]; };
const rowS = (f) => [f[2], f[3], f[4]], rowE = (f) => [f[5], f[6], f[7]];
const withSpan = (f, s, e) => { const g = f.slice(); [g[2], g[3], g[4]] = s; [g[5], g[6], g[7]] = e; g[8] = f[8].map((p) => p.slice()); return g; };
/* even-odd point in one ring (closed or not) */
const inRing = (ring, x, y) => { let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; }
  return c; };
/** how much of a polygon's outer ring lies inside `within`: 'all', 'none' or 'part' */
export function polyInside(rings, poly, within) {
  let inn = 0, out = 0;
  for (const [x, y] of rings[poly[0]]) { if (inRing(within, x, y)) inn++; else out++; if (inn && out) return 'part'; }
  return inn ? 'all' : 'none';
}
/* split every row of `gw` that strictly contains the day `at` into [.., at-1] and [at, ..] (in place, in order) */
function splitAt(feats, gw, at) {
  const t = ymdA(at);
  for (let i = 0; i < feats.length; i++) { const f = feats[i];
    if (f[1] !== gw || !(ymdA(rowS(f)) < t && t <= ymdA(rowE(f)))) continue;
    feats.splice(i, 1, withSpan(f, rowS(f), dayShift(at, -1)), withSpan(f, at, rowE(f))); i++; }
}
const polyKey = (p) => p.join(',');
export function applyReview(data, review, photo = (review.cuts || []).length ? readRegions() : null) {
  const feats = data.feats.map((f) => withSpan(f, rowS(f), rowE(f)));
  const units = review.units || {}, report = { edges: [], ground: [], cuts: [] };
  for (const ed of review.edges || []) {
    const lo = Math.min(ymdA(ed.upstream), ymdA(ed.at)), hi = Math.max(ymdA(ed.upstream), ymdA(ed.at));
    const rows = feats.filter((f) => f[1] === ed.gw).sort((a, b) => ymdA(rowS(a)) - ymdA(rowS(b)));
    /* the code's ONE change between the two days: a boundary between two of its rows, or (hist-findings-sweep) the
       first day of its first row when the code begins there (a colony CShapes starts on the signing day — Taiwan
       1895, Hawaii 1898), or the last day of its last row when it ends there. The ground the code does not hold
       in between is the ground of whatever records stand under CShapes there (the composition is rebuilt on it) */
    const pairs = [];
    for (let i = 0; i + 1 < rows.length; i++) { const b = ymdA(rowS(rows[i + 1]));
      if (ymdA(dayShift(rowE(rows[i]), 1)) === b && b >= lo && b <= hi) pairs.push([rows[i], rows[i + 1]]); }
    const first = rows.length && ymdA(rowS(rows[0])) >= lo && ymdA(rowS(rows[0])) <= hi ? rows[0] : null;
    const last = rows.length && ymdA(dayShift(rowE(rows[rows.length - 1]), 1)) >= lo && ymdA(dayShift(rowE(rows[rows.length - 1]), 1)) <= hi ? rows[rows.length - 1] : null;
    const n = pairs.length + (first ? 1 : 0) + (last ? 1 : 0);
    if (n !== 1) throw new Error(`review edge ${ed.id}: ${n} changes of code ${ed.gw} between ${ed.upstream.join('-')} and ${ed.at.join('-')}, not one`);
    let before;
    if (pairs.length) {
      const [A, B] = pairs[0]; before = rowS(B).join('-');
      [A[5], A[6], A[7]] = dayShift(ed.at, -1); [B[2], B[3], B[4]] = ed.at;
      if (ymdA(rowE(A)) < ymdA(rowS(A)) || ymdA(rowE(B)) < ymdA(rowS(B))) throw new Error(`review edge ${ed.id}: moving the boundary to ${ed.at.join('-')} empties a row`);
    } else if (first) {
      before = rowS(first).join('-'); [first[2], first[3], first[4]] = ed.at;
      if (ymdA(rowE(first)) < ymdA(rowS(first))) throw new Error(`review edge ${ed.id}: moving the start to ${ed.at.join('-')} empties a row`);
    } else {
      before = dayShift(rowE(last), 1).join('-'); [last[5], last[6], last[7]] = dayShift(ed.at, -1);
      if (ymdA(rowE(last)) < ymdA(rowS(last))) throw new Error(`review edge ${ed.id}: moving the end to ${ed.at.join('-')} empties a row`);
    }
    report.edges.push({ id: ed.id, from: before, to: ed.at.join('-') });
  }
  for (const g of review.ground || []) {
    const S = ymdA(g.s), E = ymdA(g.e), after = dayShift(g.e, 1);
    for (const gw of [g.from, g.to]) { splitAt(feats, gw, g.s); splitAt(feats, gw, after); }
    /* what each source row inside the span gives up, by its own ring indices (rows of one record can carry
       different copies of the same island — the retained coarse 1920 Soviet row does) */
    const moved = []; let inside = 0;
    for (const f of feats) {
      if (f[1] !== g.from || ymdA(rowS(f)) < S || ymdA(rowE(f)) > E) continue;
      inside++;
      const keep = [], take = [];
      for (const p of f[8]) { const w = polyInside(data.rings, p, g.within);
        if (w === 'part') throw new Error(`review ground ${g.id}: a polygon of «${f[0]}» ${rowS(f).join('-')} lies partly inside \`within\` — the selector would cut land`);
        (w === 'all' ? take : keep).push(p); }
      if (!take.length) continue;
      if (!keep.length) throw new Error(`review ground ${g.id}: every polygon of «${f[0]}» ${rowS(f).join('-')} would move`);
      f[8] = keep; moved.push({ s: rowS(f), e: rowE(f), polys: take });
    }
    moved.sort((a, b) => ymdA(a.s) - ymdA(b.s));
    /* ⚠ THE GROUND IS ONE GROUND FOR THE WHOLE SPAN. A verdict states that this land belonged to `to` from `s` to
       `e`; the source record splits its rows there for its OTHER borders, and some of its rows carry a coarser copy
       of the same islands (the retained 1920 Soviet row: 10-19 vertices an island against 11-52). Handing each
       row's own copy over would redraw the receiving record twice in 1920 for no event — and data/on-this-day.json
       would publish «Empire of Japan redrawn» on 2 February and 2 September 1920. So the receiving record takes
       ONE copy — the one with the most vertices — for the whole span, and a source whose rows inside the span do
       not all give up the same number of polygons is not one ground: the ledger has to be split, and this throws. */
    const sizes = new Set(moved.map((m) => m.polys.length));
    if (moved.length && moved.length !== inside) throw new Error(`review ground ${g.id}: ${inside - moved.length} of the ${inside} source rows inside the span hold nothing inside \`within\` — not one ground; split the verdict`);
    if (sizes.size > 1) throw new Error(`review ground ${g.id}: the source rows inside the span give up ${[...sizes].join(' / ')} polygons — not one ground; split the verdict`);
    const verts = (m) => m.polys.reduce((n, p) => n + data.rings[p[0]].length, 0);
    const rep = moved.reduce((a, m) => (!a || verts(m) > verts(a) ? m : a), null);
    const runs = [];
    for (const m of moved) { const r = runs[runs.length - 1];
      if (r && ymdA(dayShift(r.e, 1)) === ymdA(m.s)) r.e = m.e; else runs.push({ s: m.s, e: m.e, polys: rep.polys }); }
    let n = 0;
    for (const r of runs) {
      splitAt(feats, g.to, r.s); splitAt(feats, g.to, dayShift(r.e, 1));
      const into = feats.filter((f) => f[1] === g.to && ymdA(rowS(f)) >= ymdA(r.s) && ymdA(rowE(f)) <= ymdA(r.e));
      let covered = 0;
      for (const f of into) { const have = new Set(f[8].map(polyKey));
        for (const p of r.polys) if (!have.has(polyKey(p))) f[8].push(p.slice());
        covered++; }
      if (!covered) {
        const u = units[String(g.to)];
        if (!u) throw new Error(`review ground ${g.id}: code ${g.to} has no row from ${r.s.join('-')} and is not declared in \`units\``);
        feats.push([u.name, g.to, ...r.s, ...r.e, r.polys.map((p) => p.slice())]);
      }
      n += r.polys.length;
    }
    report.ground.push({ id: g.id, polygons: n, rows: moved.length });
  }
  /* ══ (cshapes-review-cuts) `cuts` — a PART of an outline moves to another record for a span ═══════════════════════
     Each source row inside the span gives up what the region takes of it (scripts/cshapes/cuts.mjs cutPolygon), and
     the recipient takes ONE copy of it for the whole span (below). A day of the span on which no source row draws the
     region (CShapes draws nobody in the Czech lands from 3 to 10 November 1918) is the recipient's all the same: the
     verdict says the ground was the recipient's from `s` to `e`. A row a cut split and left the same on both sides is
     joined again (a split is not an event). New rings join the pool, shared by content, never written twice. */
  const pool = data.rings.slice();
  let poolIdx = null;
  const put = (ring) => {
    if (!poolIdx) { poolIdx = new Map(); pool.forEach((r, i) => { const k = JSON.stringify(r); if (!poolIdx.has(k)) poolIdx.set(k, i); }); }
    const k = JSON.stringify(ring); let i = poolIdx.get(k);
    if (i === undefined) { i = pool.length; pool.push(ring); poolIdx.set(k, i); }
    return i; };
  const coordsOf = (p) => p.map((ri) => pool[ri]);
  /* a row a cut split, and that is the same on both sides afterwards, is one row again — a split is not an event */
  const fresh = new Set();
  const splitHere = (gw, at) => { const t = ymdA(at);
    if (feats.some((f) => f[1] === gw && ymdA(rowS(f)) < t && t <= ymdA(rowE(f)))) fresh.add(gw + '|' + t);
    splitAt(feats, gw, at); };
  const indexOf = (poly) => poly.map(put);
  for (const c of review.cuts || []) {
    const reg = photo && photo.regions && photo.regions[c.region];
    if (!reg) throw new Error(`review cut ${c.id}: region ${c.region} is not in the photograph scripts/cshapes/regions.json — node scripts/build-cshapes.mjs --regions`);
    const R = reg.geometry, rb = bboxOf(R), froms = [].concat(c.from), S = ymdA(c.s), E = ymdA(c.e);
    for (const gw of [...froms, c.to]) { splitHere(gw, c.s); splitHere(gw, dayShift(c.e, 1)); }
    const memo = new Map(), runs = [], copies = new Map(); let fragments = 0, rowsCut = 0;
    for (const f of feats.filter((x) => froms.includes(x[1]) && ymdA(rowS(x)) >= S && ymdA(rowE(x)) <= E).sort(byStart)) {
      const next = [], pieces = [];
      for (const p of f[8]) {
        const key = p.join(',');
        if (!memo.has(key)) memo.set(key, cutPolygon(coordsOf(p), R, rb, { lines: reg.lines, keeps: c.keeps, minArea: MIN_AREA, label: `review cut ${c.id}: «${f[0]}» ${rowS(f).join('-')}` }));
        const r = memo.get(key);
        if (!r) { next.push(p); continue; }
        for (const q of roundMP(r.rest, MIN_AREA)) next.push(indexOf(q));
        pieces.push(r.piece); fragments += r.fragments.length;
      }
      if (!pieces.length) continue;
      if (!next.length) throw new Error(`review cut ${c.id}: every polygon of «${f[0]}» ${rowS(f).join('-')} would move — that is \`ground\`, or the region is wrong`);
      f[8] = next; rowsCut++;
      const piece = roundMP(unionAll(pieces), MIN_AREA), k = JSON.stringify(piece);
      if (!copies.has(k)) copies.set(k, piece);
    }
    /* ⚠ ONE GROUND, ONE COPY, FOR THE WHOLE SPAN — the rule `ground` states above, for the same reason. MEASURED on the
       first run: Russia's rows of 1905-1945 carry three copies of Sakhalin (127, 222 and 464 vertices — rows the
       precision work retained), so handing each row's own piece over split Southern Sakhalin's record twice for no
       event. The verdict says the region was the recipient's from `s` to `e`: it receives the copy with the most
       vertices for all of it, and a day no source row draws the region is covered too. */
    /* An independent outline supplies land missing from the source bundle. Its dated assignment
       is stated in the ledger, and the gate checks that other rows do not overlap it. */
    if (c.absent) {
      if (froms.length) throw new Error(`review cut ${c.id}: absent land cannot name a donor`);
      copies.set(JSON.stringify(R), R);
    }
    if (copies.size) {
      const verts = (mp) => mp.reduce((n, p) => n + p.reduce((m, r) => m + r.length, 0), 0);
      const piece = [...copies.values()].reduce((a, p) => (!a || verts(p) > verts(a) ? p : a), null);
      runs.push({ s: c.s, e: c.e, piece, k: JSON.stringify(piece) });
    }
    const rmemo = new Map(); let created = 0;
    for (const r of runs) {
      splitHere(c.to, r.s); splitHere(c.to, dayShift(r.e, 1));
      const into = feats.filter((f) => f[1] === c.to && ymdA(rowS(f)) >= ymdA(r.s) && ymdA(rowE(f)) <= ymdA(r.e)).sort(byStart);
      let cur = ymdA(r.s); const gaps = [];
      for (const f of into) {
        if (ymdA(rowS(f)) > cur) gaps.push([unymd(cur), dayShift(rowS(f), -1)]);
        cur = ymdA(dayShift(rowE(f), 1));
        const key = JSON.stringify(f[8]) + '|' + r.k;
        if (!rmemo.has(key)) {
          if (c.absent) {
            const present = new Set(f[8].map((p) => JSON.stringify(coordsOf(p))));
            const missing = r.piece.filter((p) => !present.has(JSON.stringify(p)));
            rmemo.set(key, missing.length ? [...f[8], ...missing.map(indexOf)] : null);
          } else {
            const got = receive(f[8].map(coordsOf), r.piece, MIN_AREA);
            rmemo.set(key, got && [...f[8].filter((_, i) => !got.hit.includes(i)), ...roundMP(got.merged, MIN_AREA).map(indexOf)]);
          }
        }
        const nx = rmemo.get(key); if (nx) f[8] = nx.map((p) => p.slice());
      }
      if (cur <= ymdA(r.e)) gaps.push([unymd(cur), r.e]);
      if (gaps.length) {
        const u = units[String(c.to)];
        if (!u) throw new Error(`review cut ${c.id}: code ${c.to} has no row from ${gaps[0][0].join('-')} to ${gaps[0][1].join('-')} and is not declared in \`units\``);
        for (const [gs, ge] of gaps) { feats.push([u.name, c.to, ...gs, ...ge, r.piece.map(indexOf)]); created++; }
      }
    }
    report.cuts.push({ id: c.id, rows: rowsCut, copies: copies.size, fragments, created, deg2: runs.map((r) => +mpArea(r.piece).toFixed(4)) });
  }
  for (const key of fresh) {
    const [gw, t] = key.split('|').map(Number), before = ymdA(dayShift(unymd(t), -1));
    const A = feats.find((f) => f[1] === gw && ymdA(rowE(f)) === before), B = feats.find((f) => f[1] === gw && ymdA(rowS(f)) === t);
    if (A && B && A[0] === B[0] && JSON.stringify(A[8]) === JSON.stringify(B[8])) { [A[5], A[6], A[7]] = rowE(B); feats.splice(feats.indexOf(B), 1); }
  }
  /* a ring no row references any more (the coarse copy a source row gave up while the receiving record took the
     finer one) is dropped and the pool renumbered in its own order — ORPHAN_POINTS is 0, and a ring nobody draws is
     weight shipped for nothing. ⚠ data/border-coast.js marks rings BY POOL INDEX: a renumbering is a rebuild of it
     (node scripts/build-border-coast.mjs), which `npm run check:bordercoast` demands */
  const used = new Set(); for (const f of feats) for (const p of f[8]) for (const ri of p) used.add(ri);
  let rings = pool;
  if (used.size !== pool.length) {
    const map = new Map(); rings = [];
    pool.forEach((r, i) => { if (used.has(i)) { map.set(i, rings.length); rings.push(r); } });
    for (const f of feats) f[8] = f[8].map((p) => p.map((ri) => map.get(ri)));
    report.droppedRings = pool.length - rings.length;
  }
  const notes = (review.notes || []).map((x) => ({ about: x.about, gw: x.gw, s: x.s, e: x.e, en: x.en, jp: x.jp }));
  /* the precision record counts rows (refined + retained = rows). A row the review adds — a split piece, or a unit
     CShapes does not have — has no identity in the upstream, so a precision re-cut retains it: it is counted as
     retained (0 on a re-application, which adds no row) */
  const added = feats.length - data.feats.length;
  const precision = data.precision && added ? { ...data.precision, retained: data.precision.retained + added } : data.precision;
  return { data: { ...data, rings, feats, ...(precision ? { precision } : {}), review: { src: 'scripts/cshapes/review.json', notes } }, report };
}
/* what the committed bundle must show for every verdict — measured on the bundle, not on the ledger's word.
   Exported so tests/cshapes-review-findings-checks.test.mjs evaluates the same judgement the gate makes. */
export function reviewProblems(d, review, photo = (review.cuts || []).length || review.regions ? readRegions() : null) {
  const out = [], say = (m) => out.push(m);
  const ids = new Set();
  for (const x of [...(review.ground || []), ...(review.edges || []), ...(review.cuts || [])]) {
    if (!x.id || ids.has(x.id)) say('review entry without a unique id: ' + JSON.stringify(x.id)); ids.add(x.id);
    if (!(typeof x.history === 'string' && x.history.length > 40)) say(`review ${x.id} states no history — a verdict without the event it rests on is not a verdict`);
    if (!(Array.isArray(x.sources) && x.sources.length && x.sources.every((s) => s && typeof s.cite === 'string' && s.cite.length > 10))) say(`review ${x.id} cites no source`);
  }
  for (const x of review.examined || []) if (!(x.id && x.finding && x.verdict && typeof x.why === 'string' && x.why.length > 40)) say(`examined finding ${x.id} has no verdict with a reason`);
  /* the bundle IS the ledger applied: re-applying changes nothing */
  let again = null;
  if ((review.cuts || []).length || review.regions) for (const m of regionProblems(review, photo)) say(m);
  try { again = applyReview(d, review, photo).data; } catch (e) { say('scripts/cshapes/review.json cannot be applied to the committed bundle: ' + e.message); }
  if (again && JSON.stringify(again) !== JSON.stringify(d)) say('data/cshapes.js does not carry scripts/cshapes/review.json — node scripts/build-cshapes.mjs --review');
  const rowsOf = (gw) => d.feats.filter((f) => f[1] === gw).sort((a, b) => ymdA(rowS(a)) - ymdA(rowS(b)));
  for (const g of review.ground || []) {
    const S = ymdA(g.s), E = ymdA(g.e);
    for (const f of rowsOf(g.from)) {
      if (ymdA(rowE(f)) < S || ymdA(rowS(f)) > E) continue;
      const hit = f[8].map((p) => polyInside(d.rings, p, g.within)).filter((w) => w !== 'none');
      if (hit.length) say(`review ${g.id}: «${f[0]}» ${rowS(f).join('-')} still draws ${hit.length} polygon(s) inside the ground it gave up`);
    }
    const into = rowsOf(g.to).filter((f) => !(ymdA(rowE(f)) < S || ymdA(rowS(f)) > E));
    let cur = S;
    for (const f of into) {
      if (ymdA(rowS(f)) > cur) break;
      if (!f[8].some((p) => polyInside(d.rings, p, g.within) === 'all')) say(`review ${g.id}: code ${g.to} ${rowS(f).join('-')} draws nothing inside the ground it received`);
      cur = Math.max(cur, ymdA(dayShift(rowE(f), 1)));
    }
    if (cur <= E) say(`review ${g.id}: code ${g.to} does not hold the ground from ${String(cur)} to ${g.e.join('-')}`);
    const u = review.units && review.units[String(g.to)];
    if (u && into.some((f) => f[0] !== u.name)) say(`review ${g.id}: code ${g.to} is declared as «${u.name}» and drawn under another name`);
  }
  /* (cshapes-review-cuts) a cut, measured on the bundle: no source row inside the span draws land inside the region
     (the floor the cut itself uses), and the recipient draws land inside it on every day of the span */
  for (const c of review.cuts || []) {
    const reg = photo && photo.regions && photo.regions[c.region];
    if (!reg) continue;   /* said by regionProblems */
    const R = reg.geometry, rb = bboxOf(R), S = ymdA(c.s), E = ymdA(c.e), memo = new Map();
    const coords = (p) => p.map((ri) => d.rings[ri]);
    /* A squared coordinate cell is the overlap floor for explicitly sourced small islands. */
    const overlapFloor = c.absent ? 10 ** (-2 * CUT_DECIMALS) : MIN_AREA;
    const inside = (p) => { const k = p.join(',');
      if (!memo.has(k)) memo.set(k, overlapsRegion(coords(p), R, rb, overlapFloor));
      return memo.get(k); };
    const expected = c.absent ? new Set(R.map((p) => JSON.stringify(p))) : null;
    const give = c.absent ? d.feats.filter((f) => f[1] !== c.to) : [].concat(c.from).flatMap(rowsOf);
    for (const f of give) {
      if (ymdA(rowE(f)) < S || ymdA(rowS(f)) > E) continue;
      const hit = f[8].filter(inside);
      if (hit.length) say(`review ${c.id}: «${f[0]}» ${rowS(f).join('-')} still draws ${hit.length} polygon(s) inside the region assigned to code ${c.to}`);
    }
    let cur = S;
    for (const f of rowsOf(c.to).filter((x) => !(ymdA(rowE(x)) < S || ymdA(rowS(x)) > E))) {
      if (ymdA(rowS(f)) > cur) break;
      if (expected) {
        const missing = new Set(expected);
        for (const p of f[8]) {
          if (!missing.delete(JSON.stringify(coords(p))) && inside(p)) {
            say(`review ${c.id}: code ${c.to} ${rowS(f).join('-')} draws the island region twice`);
          }
        }
        if (missing.size) say(`review ${c.id}: code ${c.to} ${rowS(f).join('-')} is missing ${missing.size} sourced island polygon(s)`);
      } else if (!f[8].some(inside)) {
        say(`review ${c.id}: code ${c.to} ${rowS(f).join('-')} draws nothing inside the region it received`);
      }
      cur = Math.max(cur, ymdA(dayShift(rowE(f), 1)));
    }
    if (cur <= E) say(`review ${c.id}: code ${c.to} does not hold the region from ${unymd(cur).join('-')} to ${c.e.join('-')}`);
    const u = review.units && review.units[String(c.to)];
    if (u && rowsOf(c.to).some((f) => f[0] !== u.name)) say(`review ${c.id}: code ${c.to} is declared as «${u.name}» and drawn under another name`);
    if (reg.lines === 'ohm' && !(Array.isArray(c.keeps) && c.keeps.length)) say(`review ${c.id}: its region's lines are another record's, so it must name the places the source keeps (\`keeps\`)`);
  }
  for (const ed of review.edges || []) {
    const rows = rowsOf(ed.gw), at = ymdA(ed.at), before = ymdA(dayShift(ed.at, -1));
    /* a boundary: a row ends the day before and the next begins on it; a first row: it begins on it; a last row: it ends the day before */
    if (!rows.some((f) => ymdA(rowS(f)) === at) && !rows.some((f) => ymdA(rowE(f)) === before)) say(`review ${ed.id}: code ${ed.gw} does not change on ${ed.at.join('-')}`);
    if (rows.some((f) => ymdA(rowS(f)) === ymdA(ed.upstream)) || rows.some((f) => ymdA(rowE(f)) === ymdA(dayShift(ed.upstream, -1)))) say(`review ${ed.id}: code ${ed.gw} still changes on the upstream day ${ed.upstream.join('-')}`);
  }
  const about = new Set();
  for (const n of review.notes || []) {
    const ab = Array.isArray(n.about) ? n.about : [];
    if (!ab.length) say('a note says nothing about which review entry it discloses (`about`)');
    for (const id of ab) { about.add(id); if (!ids.has(id)) say(`a note names «${id}», which is no review entry`); }
    if (!(typeof n.en === 'string' && n.en.length > 40 && typeof n.jp === 'string' && n.jp.length > 20)) say(`the note on ${ab.join('+')} / ${n.gw} is not written in both en and jp`);
    if (!rowsOf(n.gw).some((f) => !(ymdA(rowE(f)) < ymdA(n.s) || ymdA(rowS(f)) > ymdA(n.e)))) say(`the note on ${ab.join('+')} names code ${n.gw}, which draws nothing from ${n.s.join('-')} to ${n.e.join('-')}`);
  }
  for (const id of ids) if (!about.has(id)) say(`review ${id} changes the map and tells the reader nothing — every derivation carries a note the card shows`);
  return out;
}
function writeBundle(data) {
  const body = 'window.__CSHAPES=' + JSON.stringify(data) + ';\n';
  writeFileSync(OUT, body);
  return Buffer.byteLength(body);
}
function reviewMode() {
  const have = evaluate(OUT, '__CSHAPES');
  const { data, report } = applyReview(have, readReview());
  const bytes = writeBundle(data);
  console.log(JSON.stringify({ bytes, records: data.feats.length, ...report }));
}

/* (hist-findings-sweep) THE CHANGES THAT MAY BE DRAWN ON THE SIGNING DAY — scripts/cshapes/effective.mjs finds, review.json
   judges. Writes the photograph scripts/cshapes/effective.json (network: Wikidata Query Service); `--check` then holds
   every candidate in it to a verdict, offline. Batches of BATCH days keep one query under the service's 60 s limit
   (observed 2026-10-07: 368 change days × 7 asked days in 26 batches, each answered in a few seconds). */
const EFFECTIVE = join(ROOT, 'scripts', 'cshapes', 'effective.json');
const WDQS = 'https://query.wikidata.org/sparql';
async function effectiveMode() {
  const d = evaluate(OUT, '__CSHAPES'), days = changeDays(d, readReview()), ask = askedDays(days), BATCH = 100, rows = [];
  for (let i = 0; i < ask.length; i += BATCH) {
    const q = effectiveQuery(ask.slice(i, i + BATCH));
    let r = null;
    for (let t = 0; t < 4 && !(r && r.ok); t++) {
      if (t) await new Promise((res) => setTimeout(res, 5000 * t));
      r = await fetch(WDQS + '?query=' + encodeURIComponent(q), { headers: { Accept: 'application/sparql-results+json', 'User-Agent': 'IntMap/build-cshapes (+https://github.com/rwmqx7dwb5-arch/IntMap)' } }).catch(() => null);
    }
    if (!r || !r.ok) throw new Error('Wikidata Query Service did not answer batch ' + (i / BATCH + 1) + (r ? ' (HTTP ' + r.status + ')' : ''));
    rows.push(...(await r.json()).results.bindings);
  }
  const candidates = candidatesOf(rows, days);
  const photo = { note: 'Every Wikidata item with a day-precise point in time (P585 — for a treaty, the signing day) within ' + NEAR + ' days of a day data/cshapes.js changes a polity, and a day-precise effective date (P7588, or P580 on a treaty) later than it. CShapes codes the signing day; scripts/cshapes/review.json judges each candidate (edges with wd: the change moved to the day the ground changed hands; examined with wds: kept, with the reason). Written by node scripts/build-cshapes.mjs --effective; read offline by --check (scripts/cshapes/effective.mjs).',
    retrievedAt: new Date().toISOString().slice(0, 10), changeDays: days.length, candidates };
  writeFileSync(EFFECTIVE, JSON.stringify(photo, null, 1) + '\n');
  console.log(JSON.stringify({ changeDays: days.length, asked: ask.length, rows: rows.length, candidates: candidates.length }));
  for (const c of candidates) console.log(c.signed + ' → ' + c.effective + ' (+' + c.days + ' d)  ' + c.wd + ' ' + c.label + '  ·  ' + c.changes.map((x) => x.day + ' ' + x.rows.map((r) => r.kind + ' ' + r.name + '(' + r.gw + ')').join(', ')).join(' | '));
}

/* (cshapes-review-cuts) THE REGIONS THE CUTS ARE MADE ALONG — derived from the records review.json names and written as a
   photograph (scripts/cshapes/regions.json), so `--review` and `--check` never need the network. Network: the
   OpenHistoricalMap Overpass API (a relation with its version and timestamp, and any boundary sub-relation it has);
   the upstream CShapes file (the cache `--fetch` fills) for {cshapes} leaves, cut at the bundle's own precision.
   ⚠ ONE PASS, OR A REASON (.agents/rules/one-pass-or-a-reason.md §5): a relation is asked again only after an OBSERVED
   failure (a thrown network error or a 5xx), at most 3 times, each attempt printed; a 4xx is final. */
const OHM_API = 'https://overpass-api.openhistoricalmap.org/api/interpreter';
async function ohmRelation(id) {
  for (let attempt = 1; ; attempt++) {
    let why;
    try {
      const r = await fetch(OHM_API, { method: 'POST', body: new URLSearchParams({ data: `[out:json][timeout:180];rel(${id});out meta geom;` }),
        headers: { 'User-Agent': 'IntMap/build-cshapes (+https://github.com/rwmqx7dwb5-arch/IntMap)' } });
      if (r.ok) { const el = (await r.json()).elements.find((e) => e.type === 'relation' && e.id === id); if (!el) throw Object.assign(new Error('OpenHistoricalMap has no relation ' + id), { final: true }); return el; }
      if (r.status < 500) throw Object.assign(new Error('OpenHistoricalMap HTTP ' + r.status + ' for relation ' + id), { final: true });
      why = 'HTTP ' + r.status;
    } catch (e) { if (e.final) throw e; why = (e.cause && e.cause.code) || e.message; }
    console.error(`  OpenHistoricalMap relation ${id}: attempt ${attempt} failed (${why})`);
    if (attempt >= 3) throw new Error(`OpenHistoricalMap relation ${id}: ${why} after ${attempt} attempts`);
    await new Promise((res) => setTimeout(res, 2000 * attempt));
  }
}
/* NLSC's geographic TWD97 (EPSG:3824) county archive has degree coordinates. Use
   it only for island geometry, and keep the exact source bytes identifiable in the photograph. */
const NLSC_COUNTIES = {
  publisher: 'National Land Surveying and Mapping Center, Ministry of the Interior',
  url: 'https://data.gov.tw/en/datasets/7442',
  download: 'https://maps.nlsc.gov.tw/download/縣市界線(TWD97經緯度).zip',
  licence: 'Open Government Data License, version 1.0',
  licenceUrl: 'https://data.gov.tw/en/license',
  crs: 'EPSG:3824',
};
async function nlscCounties() {
  const { zipEntries, shapefileToGeoJSON } = await import('./lib/elections-geo.mjs');
  const res = await fetch(NLSC_COUNTIES.download);
  if (!res.ok) throw new Error(`NLSC county download failed: HTTP ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const entries = zipEntries(bytes);
  const shapes = [...entries.keys()].filter((name) => /\.shp$/i.test(name));
  if (shapes.length !== 1) throw new Error(`NLSC county archive contains ${shapes.length} shapefiles, expected one`);
  const version = shapes[0].slice(0, -4);
  const { features } = shapefileToGeoJSON(entries, { stem: version, encoding: 'utf-8' });
  return { features, sha256, version, retrievedAt: new Date().toISOString().slice(0, 10) };
}
function archivedGeojson({ path, feature, sha256 }) {
  if (!/^scripts\/histrecon\/districts\/[a-z0-9-]+\.geojson$/.test(path) ||
      !/^[A-Za-z0-9-]+$/.test(feature) || !/^[a-f0-9]{64}$/.test(sha256)) {
    throw new Error('An archived region needs a repository GeoJSON path, feature ID and SHA-256');
  }
  const bytes = readFileSync(resolve(ROOT, path));
  if (createHash('sha256').update(bytes).digest('hex') !== sha256) {
    throw new Error(`Archived region ${path} does not match its pinned bytes`);
  }
  const edition = JSON.parse(bytes);
  const matches = edition.features.filter(item => item.properties.id === feature);
  const shape = matches[0]?.geometry;
  if (matches.length !== 1 || (shape?.type !== 'Polygon' && shape?.type !== 'MultiPolygon')) {
    throw new Error(`Archived region ${path} needs one polygonal feature ${feature}`);
  }
  if (!edition.source?.url || !edition.source.licence) throw new Error(`An archived region needs source terms: ${path}`);
  return { mp: shape.type === 'Polygon' ? [shape.coordinates] : shape.coordinates,
    source: { ...edition.source, path, feature, archiveSha256: sha256,
      ...(edition.shorelineRevision ? { shorelineRevision: edition.shorelineRevision } : {}) } };
}

async function regionsMode() {
  const review = readReview();
  const { ringsOf } = await import('./build-hist-borders.mjs');
  let up = null, countyArchive;
  const upstream = () => { if (!up) { if (!existsSync(GEOJSON)) throw new Error('no cached upstream at ' + GEOJSON + ' — node scripts/build-cshapes.mjs --fetch'); up = JSON.parse(readFileSync(GEOJSON, 'utf8')); } return up; };
  const leaf = async (x) => {
    if (x.ohm != null) {
      const el = await ohmRelation(x.ohm), nested = new Map();
      for (const m of el.members || []) if (m.type === 'relation' && !m.role) nested.set(m.ref, await ohmRelation(m.ref));
      const { polys, dropped } = ringsOf(el, (ref) => nested.get(ref) || null, 0);
      if (dropped) throw new Error(`OpenHistoricalMap relation ${x.ohm}: ${dropped} outline(s) do not close — the region would be a guess`);
      const t = el.tags || {};
      return { mp: polys, source: { ohm: x.ohm, version: el.version, timestamp: el.timestamp, name: t.name || null, nameEn: t['name:en'] || null, start: t.start_date || null, end: t.end_date || null } };
    }
    if (x.cshapes) {
      const t = ymd(...x.cshapes.on);
      const f = upstream().features.find((g) => { const p = g.properties; return p.gwcode === x.cshapes.gw && ymd(p.gwsyear, p.gwsmonth, p.gwsday) <= t && t <= ymd(p.gweyear, p.gwemonth, p.gweday); });
      if (!f) throw new Error(`CShapes 2.0 has no row of code ${x.cshapes.gw} on ${x.cshapes.on.join('-')}`);
      const g = f.geometry, p = f.properties;
      const mp = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates)
        .map((poly) => poly.map((r) => cutCShapesRing(r, TOL, CUT_DECIMALS)).filter((r) => r.length >= 4 && Math.abs(ringArea(r)) >= MIN_AREA))
        .filter((poly) => poly.length);
      return { mp, source: { cshapes: x.cshapes, name: p.cntry_name, s: [p.gwsyear, p.gwsmonth, p.gwsday], e: [p.gweyear, p.gwemonth, p.gweday] } };
    }
    if (x.line) return { mp: [[x.line]], source: null };
    if (x.nlscCounty) {
      const { features, sha256, version, retrievedAt } = await (countyArchive ??= nlscCounties());
      const matches = features.filter((f) => f.properties.COUNTYCODE === x.nlscCounty);
      if (matches.length !== 1) throw new Error(`NLSC county code ${x.nlscCounty} matched ${matches.length} features, expected one`);
      const { geometry, properties } = matches[0];
      return {
        mp: geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates,
        source: { ...NLSC_COUNTIES, countyCode: x.nlscCounty, name: properties.COUNTYENG, sha256, version, retrievedAt },
      };
    }
    if (x.geojson) return archivedGeojson(x.geojson);
    throw new Error('a region leaf is none of ohm / cshapes / line / nlscCounty / geojson: ' + JSON.stringify(x));
  };
  const regions = {};
  /* (hist-polity-gaps) a region whose expression the photograph already holds is kept as photographed — its sources are
     pinned there (an OpenHistoricalMap relation by version) — unless `--refresh` asks for every region again. MEASURED
     2026-12-03: adding one region re-fetched all fourteen, and the OpenHistoricalMap Overpass server answered every
     geometry query with «runtime error: open64 … Dispatcher_Client» while it answered metadata queries — so no region
     could be added at all while a server unrelated to it was down. */
  const old = readRegions(), refresh = process.argv.includes('--refresh');
  for (const [id, spec] of Object.entries(review.regions || {})) {
    const h = old && old.regions && old.regions[id];
    if (!refresh && h && JSON.stringify(h.of) === JSON.stringify(spec.of) && JSON.stringify(h.containing || null) === JSON.stringify(spec.containing || null)) { regions[id] = h; continue; }
    regions[id] = await deriveRegion({ id, ...spec }, leaf, MIN_AREA);
    console.log(`${id}: ${regions[id].lines} lines, ${regions[id].geometry.length} polygon(s), ${regions[id].geometry.reduce((n, p) => n + p.reduce((m, r) => m + r.length, 0), 0)} vertices`);
  }
  /* compact geometry, one region a line pair — the file is read by a program and diffed by a person */
  const head = { about: 'The regions scripts/cshapes/review.json cuts along (`regions`), derived from the records each names and photographed here so the ledger applies offline. Written by node scripts/build-cshapes.mjs --regions; read by --review and --check (scripts/cshapes/cuts.mjs). Coordinates at the bundle\'s precision. The cut ring floor applies to historical cut lines; independent source outlines keep small rings.', derivedOn: new Date().toISOString().slice(0, 10) };
  const body = Object.entries(regions).map(([id, r]) => ' ' + JSON.stringify(id) + ': ' + JSON.stringify(r)).join(',\n');
  writeFileSync(REGIONS, JSON.stringify(head, null, 1).replace(/\n}$/, ',\n "regions": {\n' + body + '\n }\n}\n'));
}

function precisionOnly() {
  /* R711: 0.002 degrees removed bends up to 211.4 m from the cached Swiss outline.
     Keeping every source bend and five decimal digits reduces that deviation to 0.63 m.
     The corrected bundle is 12,955,788 bytes / 638,922 vertices, with 696 source
     records refined and 14 corrected records retained. This is source fidelity,
     not a claim that the historical survey itself has metre accuracy. */
  const have = evaluate(OUT, '__CSHAPES');
  const finer = build();
  const prior = previousPrecision(have, LEGACY_TOL, 3);
  const result = refineCShapes(have, build(prior.tolerance, MIN_AREA, prior.decimals), finer);
  result.data.precision = { targetTolerance: TOL, decimals: 5, refined: result.refined, retained: result.retained,
    semantics: 'build target; retained corrected or unreproducible shapes keep their existing precision' };
  /* (cshapes-review-findings) a reviewed row has no identity in the upstream, so it is retained above; the ledger
     is re-applied all the same (it is idempotent), so a re-cut can never drop a verdict */
  const reviewed = applyReview(result.data, readReview()).data;
  const bytes = writeBundle(reviewed);
  console.log(JSON.stringify({ bytes, points: reviewed.rings.reduce((n,r)=>n+r.length,0), refined: result.refined, retained: result.retained }));
}

/* ── check (offline) ────────────────────────────────────────────────────────
   ⚠ RE-DERIVES NOTHING FROM THE SOURCE — see the header. What it proves is that the committed bytes
   are drawable, that they fill the window the app asks them for, that the record is internally one
   record per polity per span, that the credit CC BY-NC-SA makes a condition is actually paid on a
   reader-facing page, and that the NEIGHBOUR built on this file is still standing on it. */
function check() {
  const bad = [];
  const ok = (c, m) => { if (!c) bad.push(m); };
  let d;
  try { d = evaluate(OUT, '__CSHAPES'); } catch (e) { fail(['data/cshapes.js does not evaluate: ' + e.message]); return; }

  ok(d && d.v === 2, 'v must be 2');
  ok(d && typeof d.src === 'string' && d.src.length > 10, 'src missing');
  ok(d && Array.isArray(d.rings) && d.rings.length > 0, 'rings missing');
  ok(d && Array.isArray(d.feats) && d.feats.length > 0, 'feats missing');
  /* ⚠ THE UPSTREAM HAS TO NAME ITSELF IN THE FILE, the way data/hist-borders.js's `src` names
     OpenHistoricalMap and CC0 — AND SO DOES THE LICENCE. (#R717) Until this round every historical
     bundle but this one named its terms in its own `src`, and the one that did not was the ONLY one
     whose licence makes attribution a CONDITION of redistribution: a reader who has these 13.0 MB
     and not the repository could not see whose work it is or on what terms. #R716 read the omission
     as needing AGENTS.md §3-1 approval; §3-1 governs REMOVING or narrowing a feature, and naming a
     licence adds one, so this round wrote it. ⚠ THE STRING IS NOT SPELLED TWICE: the check reads the
     builder's own LICENCE value, so a change of terms upstream cannot leave the bundle asserting the
     old ones. The general rule — every shipped data bundle's `src` names its licence — is
     scripts/data-governance.mjs's `bundle-licence`, whose universe is discovered from data/.
     ⚠⚠⚠ (#729) AND UNTIL #729 THAT SENTENCE POINTED AT NOTHING. It named
     scripts/doc-facts.mjs, and MEASURED: the spelling `bundle-licen` occurred in exactly one
     tracked file — this comment — while doc-facts.mjs had no such rule and never had one. So the
     repository's only statement of the cross-cutting rule was a pointer to an implementation
     nobody wrote, and the cost was visible the moment anybody counted: the gate that replaced the
     sentence finds 130 subjects under data/ that state not one governance facet. A general rule written as prose is a rule with no reader
     ([[intmap-licence-must-be-a-value]], [[intmap-refusal-that-becomes-implementation]]). The gate
     now exists, `npm test` runs it, and tests/data-governance-checks ⑪ fails if this sentence
     ever again names a place that does not implement it. */
  ok(d && /CShapes/i.test(d.src), 'src must name CShapes');
  ok(d && /ethz/i.test(d.src), 'src must name the publisher (ethz)');
  ok(d && d.src.includes(LICENCE.licence), 'src must name the licence «' + LICENCE.licence + '»');
  if (bad.length) { fail(bad); return; }

  /* rings: closed, on the globe, big enough to be a ring at all */
  d.rings.forEach((r, i) => {
    if (!Array.isArray(r) || r.length < 4) { bad.push('ring ' + i + ' has ' + (r && r.length) + ' points'); return; }
    if (r.some(p => !Array.isArray(p) || p.length !== 2 || !isFinite(p[0]) || !isFinite(p[1]) ||
                    p[0] < -180.001 || p[0] > 180.001 || p[1] < -90.001 || p[1] > 90.001))
      bad.push('ring ' + i + ' leaves the globe');
    else if (r[0][0] !== r[r.length - 1][0] || r[0][1] !== r[r.length - 1][1])
      bad.push('ring ' + i + ' is not closed — this bundle stores closed rings and js/time-borders.js draws them as such');
  });

  /* records: nine slots, a name, a code, an ordered span inside the window the app asks for */
  const [Y_MIN, Y_MAX] = appWindow();
  const T_LO = ymd(Y_MIN, 1, 1), T_HI = ymd(Y_MAX, 12, 31);
  const used = new Set();
  const byCode = new Map(), nameOf = new Map(), codeOf = new Map();
  d.feats.forEach((f, i) => {
    if (!Array.isArray(f) || f.length !== 9) { bad.push('feat ' + i + ' has ' + (f && f.length) + ' slots, not 9'); return; }
    const [nm, gw] = f;
    if (typeof nm !== 'string' || !nm.trim()) bad.push('feat ' + i + ' has no name');
    if (!Number.isInteger(gw)) bad.push('feat ' + i + ' (' + nm + ') has no Gleditsch-Ward code');
    for (const k of [3, 6]) if (!(f[k] >= 1 && f[k] <= 12)) bad.push('feat ' + i + ' (' + nm + ') has month ' + f[k]);
    for (const k of [4, 7]) if (!(f[k] >= 1 && f[k] <= 31)) bad.push('feat ' + i + ' (' + nm + ') has day ' + f[k]);
    const s = ymd(f[2], f[3], f[4]), e = ymd(f[5], f[6], f[7]);
    if (!(s <= e)) bad.push('feat ' + i + ' (' + nm + ') ends before it starts');
    if (!(s >= T_LO && e <= T_HI)) bad.push('feat ' + i + ' (' + nm + ') runs ' + s + '-' + e + ', outside the ' + Y_MIN + '-' + Y_MAX + ' js/time-borders.js asks this record for');
    if (!Array.isArray(f[8]) || !f[8].length) bad.push('feat ' + i + ' (' + nm + ') has no polygons');
    else for (const poly of f[8]) for (const ri of poly) {
      if (!(Number.isInteger(ri) && ri >= 0 && ri < d.rings.length)) bad.push('feat ' + i + ' (' + nm + ') points at ring ' + ri);
      else used.add(ri);
    }
    /* ⚠ ONE CODE IS ONE POLITY AND ONE POLITY IS IN ONE PLACE AT A TIME — the same rule
       scripts/build-hist-borders.mjs enforces on its own record, measured to hold here: 252 codes,
       252 names, a perfect pairing, and not one pair of spans on the same code that overlap. A
       rebuild that breaks either draws two flags on one country on the day they cross. */
    if (typeof nm === 'string' && Number.isInteger(gw)) {
      if (nameOf.has(gw) && nameOf.get(gw) !== nm) bad.push('code ' + gw + ' is both «' + nameOf.get(gw) + '» and «' + nm + '»');
      if (codeOf.has(nm) && codeOf.get(nm) !== gw) bad.push('«' + nm + '» is both code ' + codeOf.get(nm) + ' and ' + gw);
      nameOf.set(gw, nm); codeOf.set(nm, gw);
      const arr = byCode.get(gw); if (arr) arr.push(f); else byCode.set(gw, [f]);
    }
  });
  for (const [gw, arr] of byCode) {
    arr.sort((a, b) => ymd(a[2], a[3], a[4]) - ymd(b[2], b[3], b[4]));
    for (let i = 0; i + 1 < arr.length; i++)
      if (ymd(arr[i][5], arr[i][6], arr[i][7]) >= ymd(arr[i + 1][2], arr[i + 1][3], arr[i + 1][4]))
        bad.push('code ' + gw + ' («' + arr[i][0] + '») is drawn twice across ' + arr[i + 1][2] + '-' + arr[i + 1][3] + '-' + arr[i + 1][4]);
  }
  if (bad.length) { fail(bad); return; }

  /* (cshapes-review-findings) the reviewed findings are in the bundle, and each is visible on it */
  /* A root with no ledger has reviewed nothing — and then the bundle must not claim it has (a deleted ledger
     beside a bundle that still carries its verdicts is a record whose reasons are gone). */
  let review = null;
  if (!existsSync(REVIEW)) { if (d.review) bad.push('data/cshapes.js carries reviewed verdicts (`review`) and scripts/cshapes/review.json, which states their reasons, is gone'); }
  else try { review = readReview(); } catch (e) { bad.push('scripts/cshapes/review.json does not parse: ' + e.message); }
  if (review) for (const m of reviewProblems(d, review)) bad.push(m);
  /* (hist-findings-sweep) every change Wikidata says took effect after its signing day is judged — scripts/cshapes/effective.mjs */
  if (review) { let photo = null; try { photo = JSON.parse(readFileSync(EFFECTIVE, 'utf8')); } catch (e) { /* reported below */ } for (const m of effectiveProblems(photo, review)) bad.push(m); }
  if (bad.length) { fail(bad); return; }

  /* orphans — allowed, counted, ratcheted (see ORPHAN_POINTS) */
  let orphanRings = 0, orphanPts = 0;
  for (let i = 0; i < d.rings.length; i++) if (!used.has(i)) { orphanRings++; orphanPts += d.rings[i].length; }
  ok(orphanPts <= ORPHAN_POINTS, orphanPts + ' points sit in rings nothing references, over the ' + ORPHAN_POINTS
     + ' this file is measured to carry — a rebuild should not be adding dead weight');

  /* ⚠⚠ AND THE PART THAT IS NOT STRUCTURAL: THE RECORD NEXT DOOR IS STANDING ON THIS FILE ────────
     scripts/build-hist-borders.mjs derives its floor by asking THIS bundle how much land a world
     is: bar = min(CShapes) − (max − min), and the earliest year its own record clears that bar
     continuously is the floor it declares in data/hist-borders.js `window[0]`. That makes the two
     files one decision. Re-derive it here from both committed bundles: a re-simplified or truncated
     CShapes that moves min/max moves the neighbour's floor, and every structural invariant above
     still holds while it happens. */
  let hb = null;
  try { hb = evaluate(HB, '__HISTB'); } catch (_) { bad.push('data/hist-borders.js does not evaluate, so the floor it derives from this file cannot be re-checked'); }
  if (hb) {
    const mine = coverage(d, Y_MIN, Y_MAX, false);
    let min = Infinity, max = 0;
    for (const r of mine) { if (r.covered < min) min = r.covered; if (r.covered > max) max = r.covered; }
    const bar = min - (max - min);
    const theirs = coverage(hb, hb.window[0], hb.window[1], true);
    let floor = hb.window[1] + 1;
    for (let i = theirs.length - 1; i >= 0; i--) { if (theirs[i].covered < bar) break; floor = theirs[i].y; }
    ok(floor === hb.window[0], 'this file now puts data/hist-borders.js\'s floor at ' + floor + ', and that bundle declares '
       + hb.window[0] + ' — the neighbour derives its window from this record and has to be rebuilt with it');

    /* ⚠ AND THE SYMMETRIC BAR, asked of the neighbour the way the neighbour asks it of this file.
       ⚠ THE TIGHTER READING WAS MEASURED AND REJECTED: «the world does not shrink at the handover»
       fails on today's bytes — data/hist-borders.js draws 14,159 deg² on 15 June 1885 and this file
       draws 12,895 on 15 June 1886, because CShapes' first frame holds 128 polities against the
       181 it ends with. That gap is a fact about two records meeting, not about a rebuild, so the
       bar is the neighbour's own smallest world allowed one neighbour-spread of slack. It is loose
       — today's smallest year clears it by half again — and it is the honest shape: it catches a
       record that stopped being a world, not a record that disagrees with its neighbour. */
    let hmin = Infinity, hmax = 0;
    for (const r of theirs) { if (r.covered < hmin) hmin = r.covered; if (r.covered > hmax) hmax = r.covered; }
    const theirBar = hmin - (hmax - hmin);
    for (const r of mine) {
      if (!r.n) bad.push(r.y + ' has no polities in force at all');
      else if (r.covered < theirBar) bad.push(r.y + ' covers only ' + r.covered.toFixed(0) + ' deg², under the ' + theirBar.toFixed(0) + ' a world takes');
    }
  }

  /* ⚠⚠⚠ THE CREDIT CC BY-NC-SA MAKES A CONDITION OF REDISTRIBUTION IS ACTUALLY PAID (#R689) ──────
     Same gate as scripts/build-hist-cities.mjs, same LIC() value, and it asks for the LICENCE TEXT
     too — because #R689's failure was not a missing row, it was a row that named the publisher and
     never said what shipping their data costs. */
  const reg = readFileSync(REF, 'utf8');
  const arr = /const DATA_SOURCES=\[[\s\S]*?\n  \];/.exec(reg);
  if (!arr) bad.push('js/reference-data.js no longer holds DATA_SOURCES as one array literal, so the credit this record owes cannot be proven paid');
  else {
    ok(arr[0].includes(LICENCE.source), 'js/reference-data.js has no DATA_SOURCES row «' + LICENCE.source
       + '» to pay the attribution ' + LICENCE.licence + ' makes a condition of redistribution');
    ok(arr[0].includes(LICENCE.licence), 'js/reference-data.js names this source and never says it is '
       + LICENCE.licence + ' — a reader who redistributes IntMap\'s copy would not know what it costs');
    ok(arr[0].includes(CITATION), 'js/reference-data.js does not carry the citation the publisher asks for');
  }

  if (bad.length) { fail(bad); return; }
  console.log(`cshapes ok — ${d.feats.length} records, ${codeOf.size} polities, ${d.rings.length} rings `
    + `(${orphanRings} unreferenced, ${orphanPts} points), ${Y_MIN}-${Y_MAX}, ${LICENCE.licence}`
    + (review ? `, ${(review.ground || []).length + (review.edges || []).length + (review.cuts || []).length} reviewed finding(s) applied, ${(review.examined || []).length} examined and kept` : ''));
}

function fail(bad) {
  console.error('cshapes: ' + bad.length + ' problem(s)');
  for (const b of bad.slice(0, 25)) console.error('  ' + b);
  process.exitCode = 1;
}

/* ⚠ THE CLI RUNS ONLY WHEN THIS FILE IS THE ONE NODE WAS ASKED TO RUN. tests/history-cshapes-gate-checks.test.mjs (#R700)
   imports LICENCE and CITATION from here — the licence is a value, and a value has to be readable
   without also starting a 26 MB rebuild. */
const arg = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)
  ? process.argv.slice(2) : null;
if (!arg) { /* imported for its values */ }
else if (arg.includes('--check')) check();
else if (arg.includes('--fetch')) console.error('fetched ' + await fetchUpstream() + ' bytes into ' + CACHE);
else if (arg.includes('--measure')) measure();
else if (arg.includes('--precision-only')) precisionOnly();
else if (arg.includes('--review')) reviewMode();
else if (arg.includes('--effective')) await effectiveMode();
else if (arg.includes('--regions')) await regionsMode();
else compare();
