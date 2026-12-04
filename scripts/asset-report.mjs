#!/usr/bin/env node
/**
 * IntMap · asset-report — WHAT IS IN dist/, AND WHO ASKED FOR IT  (#R322)
 * =============================================================================================
 *  scripts/build-report.mjs weighs what Rollup produced. That is the smaller half: MEASURED on this
 *  build, JavaScript is 12.5 MB of a 106 MB deploy and `data/` alone is 55.8 MB, none of which
 *  passes through the bundler — vite.config.js copies the directory whole. So the build report can
 *  say a chunk grew and cannot say that a 5.6 MB file nobody fetches is being published.
 *
 *  ⚠ THE CLASSIFICATION IS DERIVED, NOT DECLARED. A hand-written list of "files we ship" is a second
 *  source of truth, and this repository has been bitten by those (#R220, #R274). So every dist file
 *  is matched against the STRINGS THE SOURCE ACTUALLY CONTAINS:
 *
 *    exact      some file in js/ src/ *.html sw.js names it outright — 'data/basins_mrb.json'
 *    prefix     the name is COMPUTED and only its directory or stem is literal —
 *               `'data/planets/' + id + '.jpg'`, `preview_${key}.png`. Recorded as its own class,
 *               never as "unreferenced": a grep that cannot see a concatenation must say so rather
 *               than report an absence it did not establish.
 *    build      only scripts/ names it — a generator's INPUT, not a visitor's download
 *    test       only tests/ names it
 *    doc        only *.md names it
 *    orphan     nothing in the repository contains the string at all
 *
 *  `--check` fails on an orphan, on a duplicate payload outside the allowlist, and on a file bigger
 *  than the per-file ceiling that no one has accepted — and (data-outside-git) on a dataset data-assets.json
 *  names that dist/ does not hold as exactly those bytes. Everything else prints.
 *
 *  Usage
 *    node scripts/asset-report.mjs               the table
 *    node scripts/asset-report.mjs --check       the gate (used by npm run check:assets)
 *    node scripts/asset-report.mjs --json <p>    the whole classification, per file
 */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { readFileSync, readdirSync, statSync, lstatSync, existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, relative, dirname, extname, basename, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { readManifest, digestOf } from './data-assets.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const argv = process.argv.slice(2);
const has = (f) => argv.includes(f);
const val = (f, d) => { const i = argv.indexOf(f); return i >= 0 ? argv[i + 1] : d; };

/* ── what counts as a source that can ASK for an asset ────────────────────── */
const SOURCE_DIRS = [
  { dir: 'js', role: 'runtime' }, { dir: 'src', role: 'runtime' },
  { dir: 'css', role: 'runtime' }, { dir: 'scripts', role: 'build' },
  { dir: 'tests', role: 'test' }, { dir: 'docs', role: 'doc' },
];
const ROOT_SOURCES = ['index.html', 'admin.html', 'science.html', 'sources.html', 'privacy.html', 'terms.html', 'sw.js'];

/* ⚠ (#R322) THE ALLOWLIST IS FOR REASONS, NOT FOR NAMES. Every entry says why the tree is allowed
   to carry the thing, and a name with no reason is not an entry. */
const ALLOW = {
  /* Rollup emits the same helper into more than one entry; the duplicate is the bundler's, and
     de-duplicating it would mean giving two entries a shared chunk they both then wait for. */
  duplicateHash: [
    /* ⚠ EVERY ENTRY HERE IS «TWO PAGES, TWO WAYS IN», NOT «WE DID NOT GET ROUND TO IT». index.html
       is bundled and reaches its assets by content hash; privacy / science / sources / terms are
       shells copied verbatim and reach theirs by plain relative URL. Neither can use the other's
       copy, so the pair is the price of having pages that are not the app. MEASURED: 67 duplicate
       groups, 2,276,921 B, and after this round exactly none of them is avoidable. */
    { match: /^assets\/KaTeX_/, why: 'typeset fonts: the bundle reaches them by hash, dist/katex/katex.min.css (loaded lazily by js/page-i18n.js for science.html) reaches them by relative name' },
    { match: /^katex\/fonts\//, why: 'the other half of the pair above — the standalone-page copy' },
    { match: /^assets\/(inter|pretendard)-/i, why: 'the UI typeface: bundled for index.html, raw for the four shells that <link> dist/css/fonts.css' },
    { match: /^fonts\/(inter|pretendard)/i, why: 'the other half of the pair above' },
    { match: /^assets\/IntMap\.Icon-/, why: 'the app icon: bundled CSS reaches it by hash, the four shells load ./IntMap.Icon.png directly' },
    { match: /^IntMap\.Icon\.png$/, why: 'the other half of the pair above' },
    { match: /^(ja\/)?history\/polities\/[^/]+\/index\.html$/, why: 'a polity name that is another name of one Wikidata item keeps its old address: scripts/polity-pages.mjs writes the item\'s page there with the canonical, hreflang and og:url on the item\'s (`aliases`), so a link made before the merge still opens the page — the pair is the old address and the item\'s, not a second dataset' },
    { match: /^assets\//, why: "bundler output — chunk identity is Rollup's to decide, not this gate's" },
  ],
  /* served verbatim because a page that is NOT part of the app bundle loads it with a plain
     <script src> — vite.config.js STATIC_ASSETS says the same thing, from the other side. */
  orphan: [
    { match: /^google[0-9a-f]+\.html$/, why: 'Google Search Console site verification — fetched by Google, named by nobody' },
    { match: /^(robots\.txt|sitemap\.xml|favicon\.ico|manifest\.webmanifest|\.nojekyll)$/, why: 'served by convention at a fixed URL' },
    { match: /^assets\//, why: 'bundler output — index.html references it by hashed name at build time' },
    { match: /^katex\//, why: 'KaTeX ships its own stylesheet and font tree; dist/katex/katex.min.css names the faces by relative URL and js/page-i18n.js loads the stylesheet, so the individual faces are named inside a file that is itself an asset (#R221)' },
    { match: /^fonts\/Inter (Regular|Bold)\//, why: 'SDF glyph atlas — the range is computed from the map view (js/app-body.js transformRequest)' },
    /* (hist-vector-tiles) the historical records cut by time. No string names them: js/hist-bundles.js
       DERIVES each index from its record's own name (`tilesOf`: data/<name>.js → data/hvt/<name>.idx.json)
       and reads the archive the index names — and scripts/build-hist-tiles.mjs asks the door for the same
       name, so the pair cannot drift. Every one of them exists because a record under data/ does.
       (place-through-time) …and the box file beside each index, named from the same record name by `boxesOf`, read only
       when a place's history is asked (js/hist-bundles.js `contains`). */
    { match: /^data\/hvt\/[^/]+\.(idx\.json|jsonl\.gz|box\.json)$/, why: 'the historical records as time-cut tiles — the index and box names are derived from the record (js/hist-bundles.js tilesOf / boxesOf) and the archive is named by its index (scripts/build-hist-tiles.mjs)' },
    { match: /^cesium\//, why: "the Cesium SDK's own runtime tree (workers, shaders, IAU2006 tables, widget CSS). The SDK builds these URLs from CESIUM_BASE_URL at run time, so no string in this repository names any of them — which is exactly why vite.config.js cesiumAssets() copies the directory whole rather than listing it." },
  ],
  /* a production file larger than this needs a reason of its own */
  sizeCeiling: 6 * 1024 * 1024,
  bigFile: [
    /* (hist-reconstruction) IntMap's own reconstructed first-level divisions: 2,005 dated rows from 87 cited dossiers and
       the Meiji record, simplified to the first tier's tolerance (0.004°, 4 decimals) — the same as the publisher records
       beside it. One file is the record (data/hist-admin-recon.js, 6.8 MB measured 2026-10-05); the app reads it as
       time-cut tiles (data/hvt/, by Range) and the full-precision outlines only when zoomed in (data/border-detail). */
    { match: /^data\/hist-admin-recon(-[a-z][a-z0-9-]*)?\.js$/, why: 'IntMap reconstructed historical divisions (one file per region of the record, RECON_REGIONS in js/border-coast.js) — dated rows at the simplification of the first tier; read as time-cut tiles (data/hvt/, by Range), never at start-up (docs/HIST-RECONSTRUCTION.md)' },
    /* (hist-vector-tiles) an archive is never fetched whole: js/hist-bundles.js reads the gzip members an
       instant needs with Range requests (1900 reads 0.96 MB of the cshapes archive and 1.34 MB of the
       first-tier one — dev-notes/2026-10-01-hist-vector-tiles.md). Its size is the record's, cut, not a
       transfer anybody pays. */
    { match: /^data\/hvt\/[^/]+\.jsonl\.gz$/, why: 'a historical record cut into gzip members by time — read by Range, one instant\'s chunks at a time, never whole (js/hist-bundles.js)' },
    { match: /^data\/cshapes\.js$/, why: 'day-exact historical country borders: source-matched records retain source geometry at zero simplification tolerance while corrected records remain intact; loaded separately from the startup bundle, with measured size and vertex counts in DEV-NOTES.md R711 — the app reads it as time-cut tiles (data/hvt/, by Range); the whole file is read only where no tiles are served (js/hist-bundles.js)' },
    { match: /^data\/ecoregions_2017\.geojson$/, why: 'the WWF terrestrial ecoregions layer — one file is the dataset (#R311 removed its duplicate)' },
    /* (#R530) the admin-1 twin of data/cshapes.js (5.3 MB), and it is over the ceiling for the same
       reason that one is near it: one file IS the dataset — 4,820 dated subdivisions with the days
       they were in force, ring-pooled so neighbours share their common line. It was priced against
       the country bundle rather than accepted at whatever it came out at: 0.008° / 4 decimals built
       15.46 MB, and 0.02° / 3 decimals builds this, which is the coarsest step that still keeps every
       unit (0.025° drops 13 of them under MIN_AREA). ⚠ It is NOT on the boot path and not in any
       chunk: js/time-admin1.js injects it as a <script> at idle, and skips even that on a phone or
       Data Saver, exactly as #R192/#R201 settled for CShapes. */
    { match: /^data\/hist-admin1\.js$/, why: 'the dated first-level subdivisions (OpenHistoricalMap, CC0) — one file is the dataset, fetched at idle by js/time-admin1.js and never bundled (#R530) — the app reads it as time-cut tiles (data/hvt/, by Range); the whole file is read only where no tiles are served (js/hist-bundles.js)' },
    /* (#R679) THE ERA SNAPSHOTS, AND THE REASON IS THE ROUND ITSELF. Below 1850 this file is the
       ONLY country answer there is, and until this round that answer came over the wire from
       raw.githubusercontent and, failing that, two public CORS proxies — a century that exists
       only while three third parties are up. It is 54 snapshots, seventeen of them before the
       common era, ring-pooled like the two bundles above it.
       ⚠ THE SIZE WAS PRICED, NOT ACCEPTED. Measured across the whole corpus: unsimplified is
       12.3 MB (712,070 points), and every coarser tolerance saves ~5.7 MB by throwing away 339k
       points of coastline. The unsimplified form ALREADY fits the budget, so a coarser one buys
       nothing worth having — the tolerance is therefore derived (one cell of the storage grid,
       10^-DEC) and the minimum-area filter is zero: nothing is dropped for being small.
       ⚠ IT IS NOT ON THE BOOT PATH AND NOT IN ANY CHUNK: js/time-borders.js injects it as a
       <script> the first time the clock asks for a year only it can answer. Measured after:
       eager requests 6/6 and eager modules 295/295, both unchanged. */
    { match: /^data\/hist-eras\.js$/, why: 'the era snapshots, 54 of them incl. 17 before the common era (aourednik/historical-basemaps, GPL-3.0) — below 1850 this file is the only country answer, and it replaced a runtime dependency on two public CORS proxies. Injected as a <script> only when the clock asks; eager cost unchanged. — the app reads it as time-cut tiles (data/hvt/, by Range); the whole file is read only where no tiles are served (js/hist-bundles.js)' },
    /* (#R564) …and the DEEPER tier of the same record. It is bigger than the first level and it is
       also the one nobody pays for unless they ask: js/time-admin1.js does not fetch it until the
       camera passes z6, where a county is a shape rather than a smudge, and it is not in the idle
       warm-up at all (that would be a speculative copy of a speculative copy). It was priced the same
       way its twin was, on the same extract: 0.02°/3 dec built 6.27 MB but lost 183 units under
       MIN_AREA, 0.008°/4 dec built 13.99 MB, and 0.012°/4 dec — 1.3 km, finer than the first tier,
       because this one is only ever read zoomed IN — builds this and loses 82. */
    { match: /^data\/hist-admin2\.js$/, why: 'the dated second-level subdivisions (OpenHistoricalMap, CC0) — one file is the dataset, and js/time-admin1.js fetches it only once the camera passes z6 (#R564) — the app reads it as time-cut tiles (data/hvt/, by Range); the whole file is read only where no tiles are served (js/hist-bundles.js)' },
    /* ⚠ (#R690) THE COUNTRY RECORD CROSSED THE CEILING BECAUSE IT STOPPED BEING A 36-YEAR WINDOW.
       #R518 built data/hist-borders.js for 1850–1885 and it came out at 5.3 MB, just under. The
       source was never a 19th-century dataset though: 2,101 of OpenHistoricalMap's 3,985
       admin_level=2 relations END before 1850, so 53% of what it publishes sat below the window and
       every year of it was answered by a snapshot series that is 100 years apart below AD 1000. The
       bundle now runs 1689–1885 — 1,411 records against 494, 881 transition dates against 216.
       ⚠ THE SIZE WAS PRICED, NOT ACCEPTED, and unusually the answer was to KEEP the tolerance rather
       than take the saving. Re-swept on the widened download: 0.008° builds 18.14 MB, 0.012° builds
       13.28 MB, 0.015° 11.13 MB, 0.020° 8.82 MB — and every one of those keeps all 1,411 records, so
       #R530's usual rule («the coarsest step that loses no unit») would say 0.020° and save 4.46 MB.
       It does not apply here, and the reason is the handover: a reader can step across 1885→1886 one
       DAY at a time, and at 0.020° the coastline of 1885 would visibly coarsen at that step while the
       borders of 1886 (data/cshapes.js, 0.012°) stayed fine. The two records are read as one, so they
       are simplified as one.
       ⚠ IT IS NOT ON THE BOOT PATH AND NOT IN ANY CHUNK: js/time-borders.js injects it as a <script>
       the first time the clock asks for a year only it can answer, exactly as #R192/#R201 settled for
       CShapes and #R679 for the era snapshots. */
    /* ⚠⚠⚠ (#R700) …AND THE SAME QUESTION AT THE OTHER END OF THIS RECORD HAS THE OPPOSITE ANSWER,
       BECAUSE THE NEIGHBOUR THERE IS NOT A TOLERANCE, IT IS AN UPSTREAM. The argument above — «a
       reader steps across the handover one DAY at a time, so the two records are simplified as one»
       — was put to 1688→1689, where this record hands over to data/hist-eras.js, and it does not
       reach. Measured through js/time-borders.js's own dispatch on the shipped bundles (Iberia
       −10..3°E / 36..44°N and Japan 129..146°E / 30..46°N, every shipped ring edge, an edge two
       polygons share counted once):
           1688-07-01  era sheet 1700   4.19 vertices/100 km, median segment 20.8 km  (Japan 5.41 / 16.6 km)
           1689-07-01  THIS record     11.88                                6.6 km  (Japan 11.26 /  7.1 km)
       — a 2.83× step (Japan 2.08×) in one day, against 0.77× (Japan 0.83×) at 1885→1886 where the
       two tolerances already match. ⚠ EQUAL TOLERANCES DO NOT MAKE EQUAL DENSITY: #R690 equalized
       what WE contribute, and 0.77× is what is left of the two upstreams under it.
       ⚠ THE COARSE SIDE IS ALREADY UPSTREAM'S OWN, so no tolerance of ours can close this one. The
       raw aourednik world_1700.geojson measures 4.36 / 6.15 in those same two windows: the bundle
       ships 96% / 88% of the vertices upstream drew, and its tolerance is not a taste but the
       storage grid (10^-DEC — scripts/build-hist-eras.mjs), whose own sweep puts the whole corpus
       unsimplified at 712,070 points against the 607,558 shipped. Making our simplification finer
       cannot put vertices into a record that never had them.
       ⚠ SO THE STEP CANNOT BE REMOVED, ONLY MOVED — and moving it costs the handover #R690 bought.
       Re-simplifying THIS record alone (scripts/histborders/geom.mjs, the build's own function) at
       0.020° pulls 1688→1689 down to 1.90× and pushes 1885→1886 from 0.77× to 1.15×, sign reversed;
       at 0.050° the pair becomes 0.82× and 2.67×. Coarsening to MEET the era sheet means being
       coarser than data/cshapes.js — the fidelity reduction AGENTS.md §3-1 does not allow without
       asking — and interpolating across the handover would invent vertices no record holds
       (CONSTITUTION「偽物・ハリボテ禁止」). The tolerance therefore stays at 0.012°, and the step is
       STATED rather than hidden: docs/MAP-LAYERS.md §7.13 carries the measurement, and
       tests/history-era-borders-checks.test.mjs (#R700) holds the property behind it (the step sits ON the
       record boundary, and moving our simplification on one side alone changes its size or its sign).
       ⚠ ITS POSITION IS NOT CHOSEN EITHER: 1689 is derived from coverage by
       scripts/build-hist-borders.mjs, so the step moves down the moment OHM fills in below it. */
    /* (hist-coverage-expansion) the composition's layers below the day-exact records: Cliopatria's polities
       (CC BY 4.0) less the ground OpenHistoricalMap and CShapes state, and the era sheets less the ground those
       state at each sheet's year. Each is one record, read only when the clock asks, and the app reads both as
       time-cut tiles by Range — an instant reads its own rows (measured: 1250 needs 126 Cliopatria rows). */
    { match: /^data\/hist-clio\.js$/, why: 'Cliopatria (Seshat Global History Databank, CC BY 4.0), 3400 BC–2019, year by year, less the ground OpenHistoricalMap and CShapes state on their own dates (scripts/build-hist-clio.mjs) — the app reads it as time-cut tiles (data/hvt/, by Range); the whole file is read only where no tiles are served (js/hist-bundles.js)' },
    { match: /^data\/hist-eras-rest\.js$/, why: 'the era sheets less the ground OpenHistoricalMap, Cliopatria and CShapes state on every day each sheet is drawn, a polygon split where those records move (aourednik/historical-basemaps, GPL-3.0; scripts/build-hist-clio.mjs) — read one sheet at a time as time-cut tiles (data/hvt/, by Range); the whole file only where no tiles are served (js/hist-bundles.js)' },
    /* (coast-snap-gaps) the land a record's coast left out, under the one polity that bounds it — drawn with its parent */
    { match: /^data\/hist-coast-snap\.js$/, why: 'the land between a record\'s copy of the coast and Natural Earth 1:10m\'s coast (public domain), drawn under the one polity whose row bounds it, at each instant of the composition (scripts/build-hist-clio.mjs --coast-snap) — read as time-cut tiles (data/hvt/, by Range) beside the records it extends; the whole file only where no tiles are served (js/hist-bundles.js)' },
    { match: /^data\/hist-borders\.js$/, why: 'the day-exact country borders below CShapes, 1689–1885 (OpenHistoricalMap, CC0) — one file is the dataset, injected as a <script> only when the clock asks, retaining source-matched finer geometry and existing territorial corrections, with measured cost in DEV-NOTES.md R710 — the app reads it as time-cut tiles (data/hvt/, by Range); the whole file is read only where no tiles are served (js/hist-bundles.js)' },
  ],
};

const walk = (d, base = d, out = []) => {
  if (!existsSync(d)) return out;
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const f = join(d, e.name);
    /* (data-outside-git) a LINKED directory is walked like a real one: data/border-detail is a link into the
       data store outside git, and a Dirent says «symlink», not «directory», for it */
    if (e.isDirectory() || (e.isSymbolicLink() && statSync(f).isDirectory())) walk(f, base, out);
    else out.push(relative(base, f).split(sep).join('/'));
  }
  return out;
};

/* ── the strings the source actually contains ─────────────────────────────── */
function sourceCorpus() {
  const corpus = [];
  for (const { dir, role } of SOURCE_DIRS) {
    const d = join(ROOT, dir);
    if (!existsSync(d)) continue;
    for (const rel of walk(d)) {
      if (!/\.(m?js|ts|html|css|json|md|mjs)$/.test(rel)) continue;
      if (rel.includes('node_modules/')) continue;
      /* ⚠ NOT THIS FILE. The allowlist above spells out `KaTeX_` and `IntMap.Icon` in order to say
         WHY those are allowed, and a corpus that includes this script therefore reports every KaTeX
         face as 「named by scripts/asset-report.mjs」 — the check hitting its own comment, which this
         repository has done eight times (see [[intmap-recurring-lessons]]). It was done a ninth
         time while writing this file, and caught by reading the output. */
      if (dir === 'scripts' && rel === 'asset-report.mjs') continue;
      corpus.push({ path: dir + '/' + rel, role, text: readFileSync(join(d, rel), 'utf8') });
    }
  }
  for (const f of ROOT_SOURCES) {
    const p = join(ROOT, f);
    if (existsSync(p)) corpus.push({ path: f, role: 'runtime', text: readFileSync(p, 'utf8') });
  }
  /* ⚠ (installable-app) A WEB APP MANIFEST IS A CONSUMER TOO — the browser fetches every icon it names,
     and nothing else in the tree has to. DISCOVERED from the pages above (`<link rel="manifest" href>`),
     not listed: without it the 512 px icon was attributed to the script that generates it (`build`),
     which is true and says the opposite of what it means — the same shape as the data/ manifests below. */
  for (const f of ROOT_SOURCES) {
    const p = join(ROOT, f);
    if (!existsSync(p)) continue;
    for (const m of readFileSync(p, 'utf8').matchAll(/<link\b[^>]*\brel="manifest"[^>]*>/gi)) {
      const href = (/\bhref="([^"#?]+)"/.exec(m[0]) || [])[1];
      if (!href || /^[a-z]+:|^\/\//i.test(href)) continue;
      const rel = href.replace(/^\.\//, '');
      if (existsSync(join(ROOT, rel)) && !corpus.some((c) => c.path === rel)) corpus.push({ path: rel, role: 'runtime', text: readFileSync(join(ROOT, rel), 'utf8') });
    }
  }
  for (const f of walk(ROOT).filter((x) => /^[^/]+\.md$/.test(x))) {
    corpus.push({ path: f, role: 'doc', text: readFileSync(join(ROOT, f), 'utf8') });
  }
  /* ⚠ (#R322) A MANIFEST IS A CONSUMER. Several of the largest rasters are never named in
     JavaScript at all — js/precip-annual.js:62 reads `mercator.file` out of data/precip-mm.json,
     js/vs30-mask.js:66 reads `phone.file` out of data/vs30.json. Without the small JSON files in
     the corpus, precip_mercator_1981-2010.png (3.82 MB) is attributed to whichever TEST happens to
     name it, which is true and says the opposite of what it means. Only the small ones: the payload
     files are megabytes of coordinates and cannot name anything. */
  const dataDir = join(ROOT, 'data');
  if (existsSync(dataDir)) {
    for (const rel of walk(dataDir)) {
      if (!rel.endsWith('.json')) continue;
      const p = join(dataDir, rel);
      if (statSync(p).size > 262144) continue;
      /* File references in JSON are quoted strings. Keep every such token, including
         keys, but do not repeatedly search millions of numeric coordinates when a
         detailed geometry dataset is split into small files. This preserves the
         same reference evidence without treating small payloads as large manifests. */
      const text = (readFileSync(p, 'utf8').match(/"(?:[^"\\]|\\.)*"/g) || []).join(' ');
      corpus.push({ path: 'data/' + rel, role: 'runtime', text });
    }
  }
  return corpus;
}

/* Rank of certainty: an exact name beats a computed one, and a runtime consumer beats a build one. */
const RANK = { exact: 3, prefix: 2, none: 0 };
const ROLE_RANK = { runtime: 4, build: 3, test: 2, doc: 1 };
/* ⚠ a locale file that NAMES a data file is describing it to the reader, not fetching it — the
   Sources page lists what the app downloads. Attributing data/tle/catalogue.tle to
   js/locales/pages.de.js is true and useless, so a real consumer outranks a mention. */
const isProse = (p) => /\/locales\//.test(p) || /reference-data\.js$/.test(p);
/* Thousands of content-addressed fragments share the same directory and name
   prefixes. Cache these invariant membership tests; exact-name evidence still
   gets the same ranking. A hashed basename cannot occur without its prefix. */
const prefixMemo = new WeakMap();
function mentionsPrefix(source, prefix) {
  let memo = prefixMemo.get(source);
  if (!memo) { memo = new Map(); prefixMemo.set(source, memo); }
  if (!memo.has(prefix)) memo.set(prefix, source.text.includes(prefix));
  return memo.get(prefix);
}

function classify(distRel, corpus) {
  const name = basename(distRel);
  const hashPrefix = /^(.*-)[a-f0-9]{8,64}\.[^.]+$/i.exec(name)?.[1];
  const stem = name.replace(/\.[^.]+$/, '');
  const dir = dirname(distRel);
  /* the two shapes a computed name takes here: a directory prefix, and a stem prefix before a
     variable — `preview_${key}.png` is written as the literal 'preview_' plus an expression. */
  const dirPrefix = dir === '.' ? null : dir + '/';
  const stemPrefix = /^([a-z0-9]+[_-])/i.exec(stem) ? /^([a-z0-9]+[_-])/i.exec(stem)[1] : null;

  let best = { how: 'none', role: null, where: null };
  for (const s of corpus) {
    if (s.path.startsWith('dist/')) continue;
    let how = null;
    if ((!hashPrefix || mentionsPrefix(s, hashPrefix)) && (s.text.includes(distRel) || s.text.includes(name))) how = 'exact';
    else if (dirPrefix && mentionsPrefix(s, dirPrefix)) how = 'prefix';
    else if (stemPrefix && stemPrefix.length >= 5 && mentionsPrefix(s, stemPrefix)) how = 'prefix';
    if (!how) continue;
    const score = RANK[how] * 10 + (ROLE_RANK[s.role] || 0) - (isProse(s.path) ? 3 : 0);
    const bestScore = RANK[best.how] * 10 + (ROLE_RANK[best.role] || 0) - (best.where && isProse(best.where) ? 3 : 0);
    if (score > bestScore) best = { how, role: s.role, where: s.path };
    if (best.how === 'exact' && best.role === 'runtime' && !isProse(best.where)) break;
  }
  if (best.how === 'none') return { klass: 'orphan', how: 'none', where: null };
  const klass = best.role === 'runtime' ? (best.how === 'exact' ? 'exact' : 'prefix') : best.role;
  return { klass, how: best.how, where: best.where };
}

const allow = (list, rel) => list.find((e) => e.match.test(rel));

/* (ci-critical-path) THE CLASSIFICATION IS A PURE FUNCTION OF (file, corpus) AND EACH FILE IS INDEPENDENT, SO IT RUNS ON ALL
   THE CORES. MEASURED 2026-11-25 on CI run 45572764375: this gate took 522.8 s on a 4-core runner — the longest single task in
   the run, with nothing else in its job — because it scanned the corpus for each of 8,321 files on one thread. Each worker
   builds the same corpus (the sources are read, not changed, between the workers) and classifies an interleaved slice, and the
   rows come back in the order of `files`, so every verdict below is exactly the one the single-threaded loop reached. */
function rowsOf(files, corpus) {
  return files.map((rel) => {
    const abs = join(DIST, rel);
    const bytes = statSync(abs).size;
    const sha = createHash('sha256').update(readFileSync(abs)).digest('hex');
    return { path: rel, bytes, sha, ext: extname(rel).slice(1) || '-', ...classify(rel, corpus) };
  });
}

function workerRows(files, workers) {
  const n = Math.max(1, Math.min(workers, files.length));
  if (n === 1) return Promise.resolve(rowsOf(files, sourceCorpus()));
  const slices = Array.from({ length: n }, (_, k) => files.filter((_f, i) => i % n === k));
  return Promise.all(slices.map((slice) => new Promise((ok, fail) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { slice } });
    w.once('message', ok); w.once('error', fail);
    w.once('exit', (c) => { if (c) fail(new Error('asset-report worker exited ' + c)); });
  }))).then((parts) => {
    const out = new Array(files.length);
    parts.forEach((rows, k) => rows.forEach((r, j) => { out[k + j * n] = r; }));
    return out;
  });
}

async function main() {
  if (!existsSync(DIST)) {
    console.error('asset-report: no dist/ — run `npm run build` first.');
    process.exit(1);
  }
  const files = walk(DIST).sort();
  const rows = await workerRows(files, +(val('--workers', null) || Math.min(availableParallelism(), 8)));
  const byHash = new Map();
  for (const r of rows) (byHash.get(r.sha) || byHash.set(r.sha, []).get(r.sha)).push(r.path);

  const dupes = [...byHash.entries()]
    .filter(([, ps]) => ps.length > 1)
    .map(([sha, ps]) => ({ sha, paths: ps, bytes: rows.find((r) => r.path === ps[0]).bytes }))
    .filter((d) => !d.paths.every((p) => allow(ALLOW.duplicateHash, p)));

  const orphans = rows.filter((r) => r.klass === 'orphan' && !allow(ALLOW.orphan, r.path));
  const big = rows.filter((r) => r.bytes > ALLOW.sizeCeiling && !allow(ALLOW.bigFile, r.path));

  const total = rows.reduce((a, r) => a + r.bytes, 0);
  const group = {};
  for (const r of rows) {
    const g = group[r.klass] || (group[r.klass] = { n: 0, bytes: 0 });
    g.n++; g.bytes += r.bytes;
  }

  const kb = (n) => (n / 1048576).toFixed(2) + ' MB';
  console.log('\nIntMap · production assets                 files        bytes');
  console.log('  ─────────────────────────────────────────────────────────────');
  for (const k of ['exact', 'prefix', 'build', 'test', 'doc', 'orphan']) {
    if (!group[k]) continue;
    console.log(`  ${k.padEnd(10)} ${String(group[k].n).padStart(6)}   ${kb(group[k].bytes).padStart(12)}`);
  }
  console.log(`  ${'TOTAL'.padEnd(10)} ${String(rows.length).padStart(6)}   ${kb(total).padStart(12)}`);

  const top = rows.filter((r) => r.path.startsWith('data/')).sort((a, b) => b.bytes - a.bytes).slice(0, 20);
  if (top.length) {
    console.log('\n  largest data/ files');
    for (const r of top) console.log(`    ${kb(r.bytes).padStart(10)}  ${r.klass.padEnd(7)} ${r.path}${r.where ? '   ← ' + r.where : ''}`);
  }

  const errors = [];
  if (orphans.length) {
    console.log('\n  ⚠ nothing in the repository names these:');
    for (const r of orphans) console.log(`    ${kb(r.bytes).padStart(10)}  ${r.path}`);
    errors.push(`${orphans.length} production file(s) that no source, script, test or document mentions. Either something fetches them by a name this cannot see — say so in ALLOW.orphan with the reason — or they should not be copied into dist/ (vite.config.js).`);
  }
  if (dupes.length) {
    console.log('\n  ⚠ the same bytes, more than once:');
    for (const d of dupes) console.log(`    ${kb(d.bytes).padStart(10)}  ${d.paths.join('  ==  ')}`);
    errors.push(`${dupes.length} duplicate payload(s) outside the allowlist — one dataset, one file (#R311).`);
  }
  if (big.length) {
    console.log('\n  ⚠ over the per-file ceiling with no reason recorded:');
    for (const r of big) console.log(`    ${kb(r.bytes).padStart(10)}  ${r.path}`);
    errors.push(`${big.length} file(s) over ${kb(ALLOW.sizeCeiling)} that nobody has accepted. Add the reason to ALLOW.bigFile or make it smaller.`);
  }

  /* ⚠ (data-outside-git) WHAT IS ABSENT CANNOT BE JUDGED, SO IT HAS TO BE ASKED FOR BY NAME. Everything above
     judges the files dist/ HAS; a build made in a checkout without the outside-git datasets simply
     has thousands fewer files to judge, and passed. data-assets.json says what must ship, and here
     each set is required in dist/ as exactly the content it names. */
  for (const [id, set] of Object.entries(readManifest(ROOT)?.sets || {})) {
    const at = join(DIST, ...set.path.split('/'));
    let got = null;
    try { got = existsSync(at) ? digestOf(at, set.kind) : null; } catch { got = null; }
    const fix = 'Run `npm run data:pull`, then `npm run build`.';
    /* a LINK in dist/ would pass the digest (it is followed) and publish a path on the builder's disk */
    if (got && lstatSync(at).isSymbolicLink()) errors.push(`dist/${set.path} is a link, not the bytes — vite.config.js must copy it with \`dereference\` (data-outside-git).`);
    else if (!got) errors.push(`dist/${set.path} is missing — «${id}» lives outside git (data-assets.json). ${fix}`);
    else if (got.sha256 !== set.sha256) errors.push(`dist/${set.path} is not the content data-assets.json names for «${id}» (${got.sha256.slice(0, 12)} ≠ ${set.sha256.slice(0, 12)}). ${fix}`);
  }

  const out = val('--json', null);
  if (out) {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, JSON.stringify({ total, group, rows, dupes, orphans: orphans.map((r) => r.path) }, null, 2));
    console.log(`\n  → ${out}`);
  }

  if (has('--check')) {
    if (errors.length) { console.error('\nasset-report:\n  · ' + errors.join('\n  · ')); process.exit(1); }
    console.log('\n✓ every production asset has a consumer, and no payload is shipped twice.');
  }
}

if (isMainThread) await main();
else parentPort.postMessage(rowsOf(workerData.slice, sourceCorpus()));
