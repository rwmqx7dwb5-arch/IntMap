#!/usr/bin/env node
/* ==========================================================================
 * scripts/build-hist-admin-recon.mjs   (hist-reconstruction)
 *
 * data/hist-admin-recon.js — FIRST-LEVEL UNITS INTMAP RECONSTRUCTS ITSELF, where no published record
 * (OpenHistoricalMap, a publisher's dated atlas) answers and the present-day outline cannot simply be
 * carried back (data/hist-admin-fill.js refuses: «undated», «before-set-floor», a layout that no longer
 * exists).
 *
 * ══ THE METHOD (approved on the Meiji pilot, scripts/histrecon/build-meiji-v2.mjs) ════════════════════
 *   A unit on a span is a UNION OF ATOMS — finer units whose boundaries are the historical lines — and
 *   every membership is a stated fact with a citation. Nothing is drawn by hand, smoothed, interpolated
 *   or guessed. The facts live in one dossier per country (scripts/histrecon/dossiers/<ISO3>.json,
 *   format in docs/HIST-RECONSTRUCTION.md); scripts/histrecon/dossier-check.mjs refuses a dossier unless
 *     ③ every atom belongs to exactly one unit at every instant (or is named outside / unresolved),
 *     ② the number of units equals what the sources state on their dates,
 *     ④ every span cites a source,
 *   and this file measures what needs geometry:
 *     · test 3 (the SAME test data/hist-admin-fill.js applies, imported, not copied): the ground must lie
 *       in a polity the era map draws on that date, and not straddle two — the dossier's claim about the
 *       country is checked against the map the reader sees;
 *     · test 4: a span yields to OpenHistoricalMap and to every publisher's record (answeredSpans, the
 *       shared yield) — a reconstruction is the weaker claim wherever a dated record states the unit.
 *   What a test withholds is reported with its reason; nothing disappears silently.
 *
 * ══ PRECEDENCE ═══════════════════════════════════════════════════════════════════════════════════════
 *   OpenHistoricalMap > publishers' records > THIS RECORD > the present-day outline carried back.
 *   The fill yields to this record (recordFiles() in build-hist-admin-fill.mjs reads HIST_ADMIN_GAPS'
 *   `reconstructed` flag): a cited timeline outranks «Wikidata says the name was founded in D».
 *
 * ══ PRECISION ════════════════════════════════════════════════════════════════════════════════════════
 *   Atoms are read at the precision their publisher released (Natural Earth 10m at full precision, not the
 *   0.01° data/admin1-world.json.gz). The bundle is simplified to data/hist-admin1.js's tolerance for the
 *   overview only; data/border-detail serves the unsimplified union when the reader zooms in.
 *
 * Usage:  node scripts/build-hist-admin-recon.mjs [--region <region>|top-level] [--only ISO3] [--report <file.json>]
 *           (a region's dossiers are scripts/histrecon/dossiers/<region>/*.json; its file data/hist-admin-recon-<region>.js)
 *         node scripts/build-hist-admin-recon.mjs --check      verify dossiers + every committed bundle, offline (atom ids from the catalogue locks)
 *         node scripts/build-hist-admin-recon.mjs --region <region> --records-only   produce the regional bundle and lock without merging the local withheld cache
 *         node scripts/build-hist-admin-recon.mjs --lock [--region <region>]   rewrite only the catalogue lock(s) (reads the atom sets)
 *         node scripts/build-hist-admin-recon.mjs --refresh-governance [--region <region>]   restamp existing regional bundles without rebuilding shapes
 * ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { cacheDir } from './histrecon/atoms/ne-admin1.mjs';
import { withheldFile, withheldPartFile } from './histrecon/withheld-file.mjs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import pc from 'polygon-clipping';
import turfUnion from '@turf/union';
import { simplifyGeoJSON } from './lib/elections-geo.mjs';
import { HIST_ADMIN_GAPS, RECON_REGIONS } from '../js/border-coast.js';
import { surveyedOutline } from '../js/hist-country-courses.js';
import { measureQuality } from '../js/data-governance.js';
import { REGION_GOVERNANCE_FACTS } from './histrecon/region-governance-facts.mjs';
import { checkDossier, norm, atomCountriesOf, catalogueView, scopedAtoms, clipBoundsProblem } from './histrecon/dossier-check.mjs';
import { datasetOf, MANIFEST } from './histrecon/atoms/geoboundaries.mjs';
import { hitMask, answeredSpans, eraIndex, recordUnits, recordFiles, LOCATED_MIN, STRADDLE_MAX, OVERLAP_MIN } from './build-hist-admin-fill.mjs';
import { applyAnnex, annexProblems } from './histrecon/annex.mjs';   /* (hist-findings-sweep) ground an assembler's atoms do not hold — scripts/histrecon/annex/<KEY>.json */
import { samplePointsFast as samplePoints } from './histrecon/sample-points.mjs';   /* the fill's samplePoints, by scanline — identical points (scripts/histrecon/sample-points.mjs) */
import { heavyEntry } from './heavy-lock.mjs';
import { topShards, topCountryJob, shardFile } from './histrecon/top-shards.mjs';
// A metadata refresh only reads the small regional payloads and never builds geometry.
if (!process.argv.includes('--refresh-governance')) await heavyEntry(import.meta.url);

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOSSIERS = path.join(ROOT, 'scripts', 'histrecon', 'dossiers');
const ATOMS = path.join(ROOT, 'scripts', 'histrecon', 'atoms');
const args = process.argv.slice(2);
const argOf = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const ONLY = argOf('--only', null);
const SCOPE_OUT = argOf('--scope-out', null);
const SCOPE_WITHHELD = argOf('--scope-withheld', null);
const SHARD = argOf('--top-shard', null);
const SHARD_COUNTRIES = SHARD ? new Set(topCountryJob(SHARD)?.countries ?? []) : null;
const includesCountry = country => (!ONLY || country === ONLY) && (!SHARD_COUNTRIES || SHARD_COUNTRIES.has(country));
const RECORDS_ONLY = args.includes('--records-only');
/* ══ ONE FILE PER REGION (hist-recon-regions) ════════════════════════════════════════════════════════════════
   The dossiers of a region live in scripts/histrecon/dossiers/<region>/ and build data/hist-admin-recon-<region>.js
   (its entry in HIST_ADMIN_GAPS, js/border-coast.js RECON_REGIONS); the top-level dossiers build the record without a
   region, data/hist-admin-recon.js. `--region <region>` (or `--region top-level`) builds and writes ONE of them, so
   the sessions working on different parts of the world each rebuild, review and merge their own file — measured
   2026-12-02: the single record was 18.7 MB and a full build of its 142 dossiers ran for more than an hour.
   What stays global: --check judges every dossier together (the same land on the same day in two regions is refused
   there, by sameLandClaims), a dossier's basename is its record key in every bundle and must be unique across
   regions, and the withheld ground is one file merged from each region's part (scripts/histrecon/withheld-file.mjs). */
const TOP = 'top-level';
const REGION_DIR = /^[a-z][a-z0-9-]*$/;
const REGION_ARG = argOf('--region', null);
const PART_ONLY = args.includes('--part-only');
const buildDate = () => process.env.INTMAP_HISTRECON_BUILD_DATE || new Date().toISOString().slice(0, 10);
const RECON_GAPS = HIST_ADMIN_GAPS.filter((g) => g.reconstructed);
/** the gap entry a region builds into (null / 'top-level' → the record without a region) */
export const gapOfRegion = (r) => RECON_GAPS.find((g) => (g.region || null) === (r == null || r === TOP ? null : r)) || null;
const G = gapOfRegion(null);
const LEVEL = 4;
const REPO = 'https://github.com/rwmqx7dwb5-arch/IntMap/blob/main/';

/* ── geoBoundaries datasets in use, read from the dossiers. The licence is per dataset (public domain, CC BY,
   CC BY IGO, ODbL, CC BY-SA …). LICENSE §5: a record derived from a share-alike source is offered under THAT
   licence — so each record's sources entry names its datasets and their licences, and the governance record
   lists one upstream per licence. ─────────────────────────────────────────────────────────────────────── */
const LICENCE_URL = [
  [/Open Database License/i, 'https://opendatacommons.org/licenses/odbl/1-0/'],
  [/Public Domain Dedication and License|PDDL/i, 'https://opendatacommons.org/licenses/pddl/1-0/'],
  [/CC0/i, 'https://creativecommons.org/publicdomain/zero/1.0/'],
  [/ShareAlike 4.0/i, 'https://creativecommons.org/licenses/by-sa/4.0/'],
  [/ShareAlike 3.0/i, 'https://creativecommons.org/licenses/by-sa/3.0/'],
  [/ShareAlike 2.0/i, 'https://creativecommons.org/licenses/by-sa/2.0/'],
  [/3.0 Intergovernmental|3.0 IGO/i, 'https://creativecommons.org/licenses/by/3.0/igo/'],
  [/Attribution 4.0/i, 'https://creativecommons.org/licenses/by/4.0/'],
  [/Attribution 3.0/i, 'https://creativecommons.org/licenses/by/3.0/'],
  [/Attribution 2.5 India/i, 'https://creativecommons.org/licenses/by/2.5/in/'],
  [/Attribution 2.5/i, 'https://creativecommons.org/licenses/by/2.5/'],
  [/Open Government Licence v3/i, 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/'],
  [/Open Government Canada/i, 'https://open.canada.ca/en/open-government-licence-canada'],
  [/Etalab/i, 'https://www.etalab.gouv.fr/licence-ouverte-open-licence/'],
  [/Data license Germany/i, 'https://www.govdata.de/dl-de/by-2-0'],
  [/swisstopo/i, 'https://www.swisstopo.admin.ch/en/terms-of-use-free-geodata-and-geoservices'],
  [/ShareAlike 4.0/i, 'https://creativecommons.org/licenses/by-sa/4.0/'],
];
export function licenceUrlOf(licence) { for (const [re, u] of LICENCE_URL) if (re.test(licence)) return u; return null; }
const isPublicDomain = (l) => /^Public Domain$|CC0|PDDL|Public Domain Dedication/i.test(l);
export const isShareAlike = (l) => /Open Database License|ShareAlike/i.test(l);
/** [{ iso, level, …manifest entry }] for the geoBoundaries inputs a dossier uses. */
export function gbDatasetsOf(D) {
  const m = /^gb-(adm[123])@/.exec(D.atomSet || '');
  const inputs = m
    ? atomCountriesOf(D).map((iso) => ({ iso, level: m[1].toUpperCase() }))
    : ATOM_MODULES.find((module) => module.SET === D.atomSet)?.RECORD_GB_PARTS || [];
  return inputs.map(({ iso, level }) => ({ iso, level, ...(datasetOf(iso, level) || {}) })).filter((d) => d.licence);
}
/* the one js/reference-data.js row that credits every geoBoundaries dataset: it links to the list of each dataset's original
   publisher and licence (the manifest, and each record's sources entry) — CC BY 4.0 §3(a)(1) allows credit by such a URI */
export const GB_ROW = 'geoBoundaries (William & Mary geoLab) — national boundary datasets used as parts of the reconstructed historical divisions';
/* the atom modules and the dossiers, read once: an atom set that is neither Natural Earth, RISTAT nor geoBoundaries
   states its own credit (SOURCE.creditRow) and the geoBoundaries datasets it reads (GB_PARTS). ⚠ GOVERNANCE below
   must stay pure data (scripts/data-governance.mjs evaluates it sliced out of this file — a call is «unreadable»,
   measured 2026-10-06), so these derivations are what tests/hist-recon-expand-checks.test.mjs compares that literal
   with: every credit row and every licence the dossiers actually use must be declared. */
const ATOM_MODULES = await Promise.all(fs.readdirSync(ATOMS).filter((n) => n.endsWith('.mjs')).sort().map((n) => import(pathToFileURL(path.join(ATOMS, n)).href)));
const DOSSIERS_BY_URL = new Map(dossierFiles().map((f) => [REPO + path.relative(ROOT, f).split(path.sep).join('/'), JSON.parse(fs.readFileSync(f, 'utf8'))]));
const SETS_USED = new Set([...DOSSIERS_BY_URL.values()].map((D) => D.atomSet));
/* (hist-region-sasia) a module whose layers come from several publishers declares one credit per publisher (`CREDITS`,
   each shaped like SOURCE); the others state the one credit of SOURCE */
const creditsOf = (m) => (Array.isArray(m.CREDITS) ? m.CREDITS : m.SOURCE && m.SOURCE.creditRow ? [m.SOURCE] : []);
const OWN_CREDIT_MODULES = ATOM_MODULES.filter((m) => m.SET && SETS_USED.has(m.SET) && creditsOf(m).length);
export function moduleUpstreams() {
  return OWN_CREDIT_MODULES.flatMap((m) => creditsOf(m).map((c) => ({ publisher: c.publisher, url: c.url, licence: c.licence, licenceUrl: c.licenceUrl,
    attribution: !!c.attribution, creditRequired: !!c.creditRequired, paidBy: c.creditRow })));
}
export function gbUpstreams() {
  const byLic = new Map();
  const add = (d) => { if (!d || !d.licence) return; if (!byLic.has(d.licence)) byLic.set(d.licence, new Set()); byLic.get(d.licence).add(d.iso + ' ' + d.level); };
  for (const D of DOSSIERS_BY_URL.values()) for (const d of gbDatasetsOf(D)) add(d);
  for (const m of OWN_CREDIT_MODULES) for (const p of m.GB_PARTS || []) add({ iso: p.iso, level: p.level, ...(datasetOf(p.iso, p.level) || {}) });
  return [...byLic].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([licence, ds]) => ({
    publisher: 'geoBoundaries (William & Mary geoLab) — gbOpen datasets under ' + licence, url: 'https://www.geoboundaries.org/',
    licence, licenceUrl: licenceUrlOf(licence) || 'https://www.geoboundaries.org/', attribution: !isPublicDomain(licence), creditRequired: !isPublicDomain(licence),
    datasets: [...ds].sort(), offeredUnder: isShareAlike(licence) ? licence : null,
    paidBy: GB_ROW,
  }));
}

/* ⚠ 出自は値である（js/data-governance.js の read() と npm run check:datagov が読む）。 */
/* ⚠ ONE RECORD IN SEVERAL FILES: every region's file (RECON_REGIONS, js/border-coast.js) is the same reconstruction —
   the same method, upstreams and cadence — split by where its dossiers sit, so they share one declaration and say
   which dossiers they carry. */
export const GOVERNANCE = (() => {
  const rec = {
    /* (describes.*) The method in this file's header and docs/HIST-RECONSTRUCTION.md, and the committed bundle measured.
       ⚠ THIS IS IntMap'S OWN RECONSTRUCTION and the method says so; no accuracy figure is stated because none has been
       measured across the whole record (the dossiers are checked for internal consistency, not scored against a survey). */
    period: { start: '1727', end: '2020' },
    extent: '3,940 first-level unit rows from 140 top-level reconstruction dossiers and two assembled records. The earliest row starts in 1727 and the latest ends in 2020 (measured on the bundle).',
    method: 'Reconstruction by IntMap, not a surveyed record: a unit on a span is a union of finer atoms (Natural Earth admin-1, RISTAT 1897 uyezds, geoBoundaries, Japanese N03 1920 and e-Stat 2020 areas, Amasyali kazas, colonial Australian county layers) that carry the line for the period, with unverified geometry marked approximate. Each membership is a stated fact with a citation in a dossier; nothing is drawn by hand, smoothed or interpolated. A span draws ground in one polity of the era map on that date, or records the documented affiliation of an island outside its polygons under the cited evidence; it yields to OpenHistoricalMap and to every publisher\'s dated record',
    resolution: 'the precision of each atom set as its publisher released it, simplified to a 0.004 degree tolerance with four decimals for the overview; spans are dated to the day, with exclusive ends',
    completeness: 'Only units whose membership could be established from cited facts on atoms with a documented basis for the line; a line no supported atom carries is not drawn and is listed as unresolved in the dossier, and a span withheld by a test is reported with its reason, so absence here is not a statement that the unit did not exist',
    upstreams: [
      { publisher: 'Natural Earth', url: 'https://www.naturalearthdata.com/', licence: 'Public domain',
        licenceUrl: 'https://www.naturalearthdata.com/about/terms-of-use/', attribution: false, creditRequired: false,
        paidBy: 'Natural Earth' },
      { publisher: 'IntMap', url: 'https://github.com/rwmqx7dwb5-arch/IntMap/tree/main/scripts/histrecon', licence: 'IntMap licence (LICENSE)',
        licenceUrl: 'https://github.com/rwmqx7dwb5-arch/IntMap/blob/main/LICENSE', attribution: false, creditRequired: false,
        paidBy: 'IntMap — reconstructed historical first-level divisions: dossiers of cited facts' },
      { publisher: 'Electronic Repository of Russian Historical Statistics (RISTAT)', url: 'https://doi.org/10.34894/NQOASN', licence: 'CC0 1.0 with a request for attribution',
        licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/', attribution: true, creditRequired: false,
        paidBy: 'Electronic Repository of Russian Historical Statistics (RISTAT) — Russian Empire Historical GIS Maps, 1897 (CC0 1.0)' },
      { publisher: '国土交通省 国土数値情報（行政区域データ N03, 1920）', url: 'https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N03-2015.html',
        licence: '国土数値情報ダウンロードサイトコンテンツ利用規約（旧国土情報利用約款準拠版）', licenceUrl: 'https://nlftp.mlit.go.jp/ksj/other/agreement_02.html', attribution: true, creditRequired: true,
        paidBy: '国土交通省 国土数値情報 行政区域データ（N03・1920 年 1 月 1 日時点）— 明治の府県の復元の部品' },
      { publisher: '政府統計の総合窓口(e-Stat)', url: 'https://www.e-stat.go.jp/gis', licence: '政府標準利用規約（第2.0版）',
        licenceUrl: 'https://www.e-stat.go.jp/terms-of-use', attribution: true, creditRequired: true,
        paidBy: '政府統計の総合窓口（e-Stat）国勢調査 2020 年 小地域（町丁・字等別）境界データ — 明治の府県の復元で旧村を切り分ける部品' },
      { publisher: 'NSW Spatial Services (State of New South Wales)', url: 'https://portal.spatial.nsw.gov.au/server/rest/services/NSW_Administrative_Boundaries_Theme/FeatureServer/11', licence: 'CC BY 4.0',
        licenceUrl: 'https://www.spatial.nsw.gov.au/copyright', attribution: true, creditRequired: true,
        paidBy: 'NSW Spatial Services — NSW Administrative Boundaries: County, parts of the reconstructed colonial counties' },
      { publisher: 'the LIST (State of Tasmania)', url: 'https://services.thelist.tas.gov.au/arcgis/rest/services/Public/CadastreAndAdministrative/MapServer/22', licence: 'CC BY 3.0 AU',
        licenceUrl: 'https://creativecommons.org/licenses/by/3.0/au/', attribution: true, creditRequired: true,
        paidBy: 'the LIST (State of Tasmania) — ASSIST Land Districts, parts of the reconstructed colonial counties' },
      { publisher: 'athomas3_UOM (ArcGIS Online; University of Melbourne affiliated account)', url: 'https://services6.arcgis.com/wNUCgbZ3TmLukLnT/arcgis/rest/services/Counties_of_Victoria_WFL1/FeatureServer/0', licence: 'unknown',
        licenceUrl: 'https://www.arcgis.com/home/item.html?id=7fa4ac730d1746c4bc45ea5741ec891a', attribution: true, creditRequired: true,
        paidBy: 'athomas3_UOM — Counties of Victoria (ArcGIS Online)' },
      { publisher: 'geoBoundaries (William & Mary geoLab)', url: 'https://www.geoboundaries.org/',
        licence: 'per dataset, as each publisher states (public domain, CC0, CC BY, CC BY IGO, ODbL 1.0, CC BY-SA, OGL …) — scripts/histrecon/atoms/geoboundaries-manifest.json; a record derived from a share-alike dataset is offered under that licence (LICENSE §5)',
        licenceUrl: 'https://github.com/rwmqx7dwb5-arch/IntMap/blob/main/scripts/histrecon/atoms/geoboundaries-manifest.json', attribution: true, creditRequired: true,
        paidBy: GB_ROW },
      { publisher: 'Emre Amasyalı (McGill University)', url: 'https://github.com/emreamasyali/ottoman-anatolia-schooling-hgis', licence: 'CC BY 4.0',
        licenceUrl: 'https://creativecommons.org/licenses/by/4.0/', attribution: true, creditRequired: true,
        paidBy: 'Emre Amasyalı (McGill University) — Ottoman Anatolia Schooling HGIS: kaza boundaries c. 1893 (CC BY 4.0), parts of the reconstructed Ottoman provinces' },
    ],
    priority: { rank: 'per-dossier',
      over: 'IntMap states the dossier facts (membership, dates); the other upstreams are geometry atom sets, one per dossier, and two dossiers on the same land and day are refused (sameLandClaims), so atom sets do not compete; for an optional clipTo edge toward a foreign country the whole-world edge set (Natural Earth) wins, the dossier atoms win interior lines and coast' },
    cadence: 'static',
    cadenceBasis: { kind: 'measured', observed: 'on 2026-10-05 every atom set is pinned (Natural Earth commit ca96624, RISTAT version 3, N03 1920, e-Stat 2020); the record changes only when the research in a dossier changes', expires: 'when a dossier is revised or an atom set is re-pinned', canon: 'scripts/histrecon/atoms/*.mjs SET and scripts/histrecon/dossiers/[<region>/]*.json' },
    builtBy: 'scripts/build-hist-admin-recon.mjs',
  };
  const out = {
    'data/hist-admin-recon.js': {
      ...rec,
      resolution: rec.resolution + '. Reviewed cuts against dated claims retain up to nine decimals at calculated intersections.',
      upstreams: [...rec.upstreams, {
        publisher: "Institut national de l'information géographique et forestière (IGN)",
        url: 'https://www.data.gouv.fr/datasets/admin-express-admin-express-cog-admin-express-cog-carto-admin-express-cog-carto-pe-admin-express-cog-carto-plus-pe',
        licence: 'Licence Ouverte / Open Licence 2.0', licenceUrl: 'https://www.data.gouv.fr/pages/legal/licences/etalab-2-0',
        attribution: true, creditRequired: true,
        paidBy: 'IGN — ADMIN EXPRESS COG: dated commune transfers',
      }],
    },
  };
  for (const r of RECON_REGIONS) {
    const file = 'data/hist-admin-recon-' + r + '.js';
    out[file] = {
      ...rec,
      schema: 'scripts/build-hist-admin-recon.mjs --check (source record, unit, and dated span)',
      accuracy: 'The unit and its dates are checked against the cited dossier or assembler. Positional accuracy varies by source and has no independent survey estimate. Approximate outlines carry their line note on the row.',
      paidBy: 'IntMap — reconstructed historical first-level divisions: dossiers of cited facts',
      ...REGION_GOVERNANCE_FACTS[file],
    };
  }
  return out;
})();

const ymd = (iso) => { const [y, m, d] = iso.split('-').map(Number); return y * 10000 + m * 100 + d; };
const isoOf = (v) => { const y = Math.floor(v / 10000), m = Math.floor(v / 100) % 100, d = v % 100; return String(y).padStart(4, '0') + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'); };
const addDay = (iso) => new Date(Date.parse(iso + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10);
/* the era outlines' resolution: data/hist-borders.js and CShapes as shipped carry ~19.4 vertices per degree
   (measured by scripts/build-hist-admin-fill.mjs's own comment, #R719) — a vertex every ~0.05°; twice that */
const ERA_RES = 0.1;
const SHIFTS = [[ERA_RES, 0], [-ERA_RES, 0], [0, ERA_RES], [0, -ERA_RES], [ERA_RES, ERA_RES], [ERA_RES, -ERA_RES], [-ERA_RES, ERA_RES], [-ERA_RES, -ERA_RES]];

/* a record unit's sample points do not change during a build — computed once per unit.
   MEASURED 2026-10-06: Belarus 1991 (5 rows) took 6,135 s, 99 % inside samplePoints: every seam test re-sampled the
   record unit beside it, and beside Belarus stand continent-sized units (a 0.1° lattice over their whole box). */
const SAMPLED = new WeakMap();
const samplesOf = (r) => { let p = SAMPLED.get(r); if (!p) { p = samplePoints(r.polys); SAMPLED.set(r, p); } return p; };
/** the smaller of: the share of this unit's sample points the other units cover, and the share of theirs this covers */
function sameUnit(polys, pts, others) {
  let a = 0; const m = new Uint8Array(pts.length);
  for (const r of others) { const h = hitMask(r.polys, pts); for (let i = 0; i < h.length; i++) if (h[i]) m[i] = 1; }
  for (let i = 0; i < m.length; i++) a += m[i];
  let b = 0, n = 0;
  for (const r of others) { const op = samplesOf(r); const h = hitMask(polys, op); n += op.length; for (let i = 0; i < h.length; i++) b += h[i]; }
  return Math.min(pts.length ? a / pts.length : 0, n ? b / n : 0);
}
const dayOf = (v) => Date.parse(isoOf(v) + 'T00:00:00Z') / 864e5;

/** every dossier: the top-level ones, then each region's (scripts/histrecon/dossiers/<region>/) */
export function dossierFiles() {
  if (!fs.existsSync(DOSSIERS)) return [];
  const pick = (dir) => fs.readdirSync(dir).filter((n) => /^[A-Z]{3}(-[a-z0-9-]+)?\.json$/.test(n)).sort().map((n) => path.join(dir, n));
  return pick(DOSSIERS).concat(...regionDirs().map((r) => pick(path.join(DOSSIERS, r))));
}
/** the region directories under scripts/histrecon/dossiers/ */
export function regionDirs() {
  if (!fs.existsSync(DOSSIERS)) return [];
  return fs.readdirSync(DOSSIERS, { withFileTypes: true }).filter((e) => e.isDirectory() && REGION_DIR.test(e.name)).map((e) => e.name).sort();
}
/** a dossier's region: the directory it sits in under scripts/histrecon/dossiers/, or null at the top level */
export function regionOf(file) { const d = path.dirname(path.resolve(file)); return d === path.resolve(DOSSIERS) ? null : path.basename(d); }
const spanRegion = (file, span) => span.delivery || regionOf(file);
const dossierDeliversTo = (file, dossier, region) => regionOf(file) === region ||
  (dossier.units || []).some(unit => (unit.spans || []).some(span => spanRegion(file, span) === region));
/** what the region layout must satisfy — a region directory needs its file in RECON_REGIONS (else its rows would be built
    into no bundle), a declared region needs its directory, and a record key (a dossier's basename) names one dossier only */
export function regionProblems(files = dossierFiles(), regions = RECON_REGIONS, dirs = regionDirs()) {
  const bad = [];
  for (const d of dirs) if (!regions.includes(d)) bad.push('scripts/histrecon/dossiers/' + d + '/ has no file: add \'' + d + '\' to RECON_REGIONS (js/border-coast.js)');
  for (const r of regions) if (!dirs.includes(r)) bad.push('RECON_REGIONS names \'' + r + '\' but scripts/histrecon/dossiers/' + r + '/ does not exist');
  /* the gap entries are spelled out one per region (the page readers name their files) — they must be exactly RECON_REGIONS,
     each with the file, global and coast-mark key the region's name gives */
  const entries = HIST_ADMIN_GAPS.filter((g) => g.reconstructed && g.region);
  for (const r of regions) {
    const g = entries.find((x) => x.region === r), global = '__HISTADMRECON_' + r.toUpperCase().replace(/-/g, '_');
    if (!g) bad.push('RECON_REGIONS names \'' + r + '\' but HIST_ADMIN_GAPS has no entry for it (js/border-coast.js)');
    else if (g.file !== 'data/hist-admin-recon-' + r + '.js' || g.global !== global || g.set !== global.slice(2).toLowerCase() || !g.derived) bad.push('the HIST_ADMIN_GAPS entry of ' + r + ' must be { file: \'data/hist-admin-recon-' + r + '.js\', global: \'' + global + '\', set: \'' + global.slice(2).toLowerCase() + '\', derived: true, reconstructed: true, region: \'' + r + '\' }');
  }
  for (const g of entries) if (!regions.includes(g.region)) bad.push('HIST_ADMIN_GAPS has a region entry ' + g.region + ' that RECON_REGIONS does not name');
  const seen = new Map();
  for (const f of files) {
    const k = path.basename(f, '.json');
    if (seen.has(k)) bad.push('record key ' + k + ' is used by two dossiers: ' + seen.get(k) + ' and ' + path.relative(ROOT, f));
    else seen.set(k, path.relative(ROOT, f));
  }
  return bad;
}
/** reconstructions that hand over finished shapes (scripts/histrecon/assembled/*.mjs: KEY, COUNTRY, candidates()) */
/* an assembler names its region with `export const REGION`; without one it belongs to the record without a region.
   `region` undefined → every assembler */
async function assemblers(region) {
  const dir = path.join(ROOT, 'scripts', 'histrecon', 'assembled');
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.mjs')).sort()) out.push(await import(pathToFileURL(path.join(dir, f)).href));
  return region === undefined ? out : out.filter((m) => (m.REGION || null) === (region === TOP ? null : region));
}
async function atomModule(set) {
  for (const f of fs.readdirSync(ATOMS).filter((n) => n.endsWith('.mjs'))) {
    const m = await import(pathToFileURL(path.join(ATOMS, f)).href);
    if (m.SET === set) return m;
  }
  throw new Error('no atom module declares SET = ' + set);
}

/** no two dossiers may describe the same land on the same day. On one atom set that is the same atom in
    overlapping scopes (scoped by groups or explicit atom ids); across atom sets it is
    the same present-day country in overlapping scopes — a 1967 dossier on geoBoundaries districts must end where
    the Natural Earth one begins, or the map would carry two answers with seams between them.
    entries: [{ file, D, atoms: the catalogue rows D draws on }] → the refusals, as sentences */
export function sameLandClaims(entries) {
  const bad = [];
  const win = (D) => [norm(D.scope.from), D.scope.to ? addDay(norm(D.scope.to)) : '9999-12-31'];
  const meet = (p, q) => p[0] < q[1] && q[0] < p[1];
  const claim = new Map();
  for (const { file, D, atoms } of entries) {
    const w = win(D);
    for (const x of scopedAtoms(D, atoms)) {
      const k = D.atomSet + '|' + x.id;
      for (const prev of claim.get(k) || []) if (meet(prev.w, w)) bad.push(file + ': atom ' + x.id + ' is also covered by ' + prev.file + ' in an overlapping scope');
      if (!claim.has(k)) claim.set(k, []);
      claim.get(k).push({ w, file });
    }
  }
  for (let i = 0; i < entries.length; i++) for (let j = i + 1; j < entries.length; j++) {
    const P = entries[i].D, Q = entries[j].D;
    if (P.atomSet === Q.atomSet) continue;
    const shared = atomCountriesOf(P).filter((c) => atomCountriesOf(Q).includes(c));
    if (shared.length && meet(win(P), win(Q))) bad.push(entries[i].file + ' and ' + entries[j].file + ' both describe ' + shared.join(',') + ' in overlapping scopes on different atom sets');
  }
  return bad;
}

/** the dossiers, each checked; a dossier that fails ③②④ stops the build */
/* ══ THE ATOM CATALOGUE, LOCKED — so that the gate never downloads the atoms ══════════════════════════════════
   ③ (each atom of a country in exactly one unit) needs the list of a country's atoms, not their shapes. The full
   build reads it from the atom sets (Natural Earth, RISTAT, geoBoundaries — gigabytes: the Philippines' ADM3 alone is
   532 MB) and writes the ids it read here; `--check` — which CI runs on every push — reads only this file.
   MEASURED 2026-10-06: `--check` reading the sets ran out of memory at node's default heap on this machine, and on
   CI it would have fetched every country's dataset. If a dossier names a set or country the lock lacks, the gate
   fails and says to run the build — it never falls back to the network. */
export const CATALOGUE_LOCK = path.join(ROOT, 'scripts', 'histrecon', 'atoms', 'catalogue-lock.json');
/* (hist-recon-regions) one lock per region beside the top-level one — catalogue-lock-<region>.json — written by that
   region's build, so two regions never rewrite the same file; the gate reads them all together */
export const lockFileOf = (region) => (region == null || region === TOP ? CATALOGUE_LOCK : path.join(ATOMS, 'catalogue-lock-' + region + '.json'));
function readLock() {
  const files = [CATALOGUE_LOCK, ...regionDirs().map(lockFileOf)].filter((f) => fs.existsSync(f));
  if (!files.length) return null;
  const out = {};
  for (const file of files) {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const [set, byCountry] of Object.entries(j.sets)) {
      out[set] ??= {};
      for (const [c, rows] of Object.entries(byCountry)) out[set][c] ??= rows.map((r) => (Array.isArray(r) ? { id: r[0], group: r[1] } : { id: r }));
    }
  }
  return out;
}
function catalogueSets(mods) {
  const sets = {};
  for (const [set, { cat, countries }] of [...mods].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    sets[set] = {};
    for (const c of countries.slice().sort()) if (cat[c]) sets[set][c] = cat[c].map((a) => (a.group != null && a.group !== c ? [a.id, a.group] : a.id)).sort((p, q) => (String(p) < String(q) ? -1 : 1));
  }
  return sets;
}

function writeLock(sets, region = null) {
  const CATALOGUE_LOCK = lockFileOf(region);
  fs.writeFileSync(CATALOGUE_LOCK, JSON.stringify({ note: 'The atom ids (and their group where a dossier selects by it) of every atom set and country the dossiers name — written by the full build of scripts/build-hist-admin-recon.mjs, read by its --check (the gate never downloads atoms).', sets }) + '\n');
  console.error('· wrote ' + path.relative(ROOT, CATALOGUE_LOCK) + ' ' + (fs.statSync(CATALOGUE_LOCK).size / 1e6).toFixed(2) + ' MB');
}

/* `region` undefined → every dossier (the gate); a region key or TOP → that region's dossiers only (its build) */
export async function loadDossiers({ fromLock = false, region } = {}) {
  const out = [], mods = new Map(), bad = [];
  const lock = fromLock ? readLock() : null;
  if (fromLock && !lock) bad.push(path.relative(ROOT, CATALOGUE_LOCK) + ' is missing — run node scripts/build-hist-admin-recon.mjs');
  if (region === undefined) bad.push(...regionProblems());
  const want = region === undefined ? null : (region === TOP ? null : region);
  const read = dossierFiles().map((f) => ({ f, D: JSON.parse(fs.readFileSync(f, 'utf8')) }))
    .filter(({ f, D }) => includesCountry(D.country) && (region === undefined || dossierDeliversTo(f, D, want)));
  /* an atom set is asked only for the countries its dossiers name (geoBoundaries has 459 datasets) */
  const countriesOf = new Map();
  for (const { D } of read) { if (!countriesOf.has(D.atomSet)) countriesOf.set(D.atomSet, new Set()); for (const c of atomCountriesOf(D)) countriesOf.get(D.atomSet).add(c); }
  /* a dossier's edge set (clipTo) is read too — its own country's ids go into the lock, so the gate can judge `edge` */
  for (const { D } of read) if (D.clipTo && D.clipTo.atomSet) { if (!countriesOf.has(D.clipTo.atomSet)) countriesOf.set(D.clipTo.atomSet, new Set()); countriesOf.get(D.clipTo.atomSet).add(D.clipTo.country); }
  for (const [set, cs] of countriesOf) {
    if (fromLock) {
      const cat = (lock && lock[set]) || {};
      for (const c of cs) if (!cat[c]) bad.push('the catalogue lock has no ' + set + ' atoms for ' + c + ' — run node scripts/build-hist-admin-recon.mjs to refresh it');
      mods.set(set, { m: null, countries: [...cs], cat });
    } else { const m = await atomModule(set); mods.set(set, { m, countries: [...cs], cat: await m.catalogue([...cs]) }); }
  }
  if (fromLock && bad.length) return { dossiers: [], mods, bad };
  for (const { f, D } of read) {
    const r = checkDossier(D, mods.get(D.atomSet).cat);
    if (r.err.length) bad.push(path.basename(f) + ': ' + r.err.slice(0, 5).join(' | '));
    for (const u of D.units) for (const span of u.spans) {
      if (span.delivery !== undefined && !RECON_REGIONS.includes(span.delivery)) bad.push(u.id + ': unknown delivery region ' + span.delivery);
    }
    for (const p of edgeProblems(D, (set) => (mods.get(set) || {}).cat)) bad.push(path.basename(f) + ': ' + p);
    out.push({ file: f, D });
  }
  bad.push(...sameLandClaims(out.map(({ file, D }) => ({ file: path.basename(file), D, atoms: catalogueView(D, mods.get(D.atomSet).cat)[D.country] || [] }))));
  return { dossiers: out, mods, bad };
}

/** the union of atoms. polygon-clipping can throw on large unions of many small polygons.
    MEASURED 2026-10-06: «Infinite loop when putting segment endpoints in a priority queue» on 5 of 12 Bangladesh
    division unions of 34–163 upazilas (geoBoundaries ADM3), and «Unable to complete output ring» on 9 of 19 Ottoman
    vilayets. Snapping the coordinates did NOT cure Bangladesh; unioning PAIRWISE (a balanced tree of two-way unions)
    did, and gave the same area as polyclip-ts's one-shot union to the fourth decimal of a square degree for all 12.
    British India's Bengal (the same upazilas among 400+ atoms) failed even pairwise; @turf/union (a declared
    dependency, built on polyclip-ts, the maintained successor of polygon-clipping) completes it.
    So: one-shot → pairwise tree → @turf/union → pairwise on a 1e-9° (≈ 0.1 mm) and then 1e-8° grid — far below any
    surveyed line's precision and the overview's 0.004° — and the step used is reported. Expires if the union library
    is replaced. */
function turfUnionOf(gs) {
  const fc = { type: 'FeatureCollection', features: gs.map((g) => ({ type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: g } })) };
  const u = turfUnion(fc);
  if (!u) return [];
  return u.geometry.type === 'Polygon' ? [u.geometry.coordinates] : u.geometry.coordinates;
}
export function robustUnion(gs, label, log = console.error, union = (...g) => pc.union(...g), whole = turfUnionOf) {
  if (gs.length === 1) return gs[0];
  const tree = (xs) => { while (xs.length > 1) { const n = []; for (let i = 0; i < xs.length; i += 2) n.push(i + 1 < xs.length ? union(xs[i], xs[i + 1]) : xs[i]); xs = n; } return xs[0]; };
  let e0;
  try { return union(...gs); } catch (e) { e0 = e; }
  try { const u = tree(gs.slice()); log('    union of ' + label + ' computed pairwise (' + e0.message.slice(0, 60) + ')'); return u; } catch { /* next */ }
  try { const u = whole(gs); log('    union of ' + label + ' computed by @turf/union (' + e0.message.slice(0, 60) + ')'); return u; } catch { /* next */ }
  for (const k of [1e9, 1e8]) {
    const snap = (g) => g.map((poly) => poly.map((ring) => {
      const out = [];
      for (const [x, y] of ring) { const p = [Math.round(x * k) / k, Math.round(y * k) / k]; const q = out[out.length - 1]; if (!q || q[0] !== p[0] || q[1] !== p[1]) out.push(p); }
      if (out.length && (out[0][0] !== out[out.length - 1][0] || out[0][1] !== out[out.length - 1][1])) out.push(out[0].slice());
      return out;
    }).filter((r) => r.length >= 4)).filter((p) => p.length);
    try { const u = tree(gs.map(snap)); log('    union of ' + label + ' recomputed pairwise on a ' + (1 / k) + '° grid (' + e0.message.slice(0, 60) + ')'); return u; } catch { /* next grid */ }
  }
  throw new Error('union of ' + label + ' failed even pairwise on a 1e-8° grid: ' + e0.message);
}

/* a union of pinned atoms is the same bytes every build — kept on disk outside the repository, keyed by the atom
   set, the sorted atoms and a digest of their geometry (so a re-pinned or edited atom never reuses a stale union).
   The assembler and fineUnits (data/border-detail) share it. MEASURED 2026-10-06: the unions of Indonesia's and the
   Philippines' regencies took ~55 s and ~900 s per build. */
/* ⚠ (hist-region-americas-arg-territories) THE MEMO IS PER RECORD, NOT PER RUN. MEASURED 2026-12-02/03: the full build
   kept every record's unions here and died of heap exhaustion at 4 GB (after ~140 dossiers) and again at 10 GB (at IRL,
   ~110 min) — the unions are already on disk, so build() clears this after each record (`clearUnionMemo`). */
const unionMemo = new Map();
export function clearUnionMemo() { unionMemo.clear(); }
export function cachedUnion(set, atoms, geom) {
  const sorted = atoms.slice().sort();
  const key = set + '|' + sorted.join(',');
  if (unionMemo.has(key)) return unionMemo.get(key);
  const gs = sorted.map((a) => geom.get(a));
  if (gs.some((g) => !g)) throw new Error('atom without geometry in ' + key.slice(0, 200));
  const h = createHash('sha256').update(key);
  for (const g of gs) h.update(JSON.stringify(g));
  const dir = path.join(cacheDir(), 'recon-unions');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, h.digest('hex').slice(0, 40) + '.json');
  let u;
  if (fs.existsSync(file)) u = JSON.parse(fs.readFileSync(file, 'utf8'));
  else { u = robustUnion(gs, key.slice(0, 120)); fs.writeFileSync(file, JSON.stringify(u)); }
  unionMemo.set(key, u);
  return u;
}

function bboxOf(polys) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const p of polys) for (const [x, y] of p[0]) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; }
  return [a, b, c, d];
}

const withUsableRings = (polys) => polys.map((p) => p.filter((r) => r.length >= 4)).filter((p) => p.length);

/* ══ THE NATIONAL EDGE, DERIVED (`clipTo` + span `edge`) ════════════════════════════════════════════════════════
   (hist-colonial-units) A precise atom set can carry interior lines exactly and still be wrong on the national
   border: geoBoundaries' Chinese counties (OpenStreetMap, 2017) draw the PRC's CLAIM — Cona, Mêdog, Zayü and Lhünzê
   reach ~65,000 km² into Indian-administered Arunachal Pradesh — while the Natural Earth record they replace drew the
   administered line. MEASURED 2026-11-17: switching China's provinces from Natural Earth to these counties for
   2008–2019 would have lost Tibet for eleven years, and Guangdong, Guangxi and Yunnan for shorter spells.
   ⇒ a dossier may declare a second, whole-world atom set as the source of its NATIONAL edge:
       "clipTo": { "atomSet": "ne-admin1@ca96624", "country": "CHN", "why": "…" }
     and a span opts in with
       "edge": { "atoms": [ids of that set — the unit's own features there], "keep": [ISO3 …] }
   The span's shape is then
       (union of its atoms − every feature of the edge set that belongs to another country, except `keep`)
     ∪ (its edge atoms − every atom of this dossier's set), keeping of that remainder only
         · the pieces that touch another country's feature (share a vertex with it — Natural Earth's admin-1 is
           topological: neighbouring features share their border vertices), i.e. the strips between the atoms'
           border and the edge set's border, and
         · whole polygons of an edge atom that no atom of this set touches (islands the atom set does not carry).
   So the line toward a foreign country is the edge set's line, every line between the dossier's own units is the
   atom set's line, and the coast is the atom set's coast (a strip of the edge set's coarser coast that touches no
   foreign feature is NOT taken). `keep` names the neighbours toward which a dated fact shows the edge set wrong and
   the atoms right (China 2008-10-14: the new Russia line, which Natural Earth does not draw).
   ⚠ ONE SET PER INSTANT STILL HOLDS INSIDE THE COUNTRY: no line between two of the dossier's units comes from the
     edge set. The derivation adds no overlap — the cut parts lie inside the atoms, the taken strips lie outside every
     atom, and two spans in force together may not name the same edge atom (edgeProblems refuses it) — and it opens
     no seam that the atom set does not already have between its own units.
   Expires if a dossier's edge set stops being topological (shared border vertices) — the strips would then be dropped,
   and the drawn outline would fall back to the atoms' own border inside the edge set's line. */
const pcSafe = (op, a, rest, label) => {
  try { return pc[op](a, ...rest); } catch (e0) {
    const snap = (g) => g.map((poly) => poly.map((ring) => {
      const out = [];
      for (const [x, y] of ring) { const p = [Math.round(x * 1e9) / 1e9, Math.round(y * 1e9) / 1e9]; const q = out[out.length - 1]; if (!q || q[0] !== p[0] || q[1] !== p[1]) out.push(p); }
      if (out.length && (out[0][0] !== out[out.length - 1][0] || out[0][1] !== out[out.length - 1][1])) out.push(out[0].slice());
      return out;
    }).filter((r) => r.length >= 4)).filter((p) => p.length);
    try { const u = pc[op](snap(a), ...rest.map(snap)); console.error('    ' + op + ' for ' + label + ' recomputed on a 1e-9° grid (' + e0.message.slice(0, 60) + ')'); return u; }
    catch { throw new Error(op + ' for ' + label + ' failed: ' + e0.message); }
  }
};
const meetBox = (p, q) => p[0] <= q[2] && q[0] <= p[2] && p[1] <= q[3] && q[1] <= p[3];
const planarArea = (polys) => { let s = 0; for (const p of polys) p.forEach((r, i) => { let a = 0; for (let j = 0; j + 1 < r.length; j++) a += r[j][0] * r[j + 1][1] - r[j + 1][0] * r[j][1]; s += (i ? -1 : 1) * Math.abs(a) / 2; }); return s; };
const vkey = (x, y) => x.toFixed(7) + ',' + y.toFixed(7);

/** the problems of a dossier's edge declaration, judged on catalogues only (the gate runs it from the lock) */
export function edgeProblems(D, catOf) {
  const bad = [];
  const spans = (D.units || []).flatMap((u) => (u.spans || []).map((s, k) => ({ u, s, k })));
  const withEdge = spans.filter((x) => x.s.edge);
  if (!D.clipTo) { if (withEdge.length) bad.push(withEdge[0].u.id + ': a span has `edge` but the dossier declares no clipTo'); return bad; }
  const c = D.clipTo;
  if (!c.atomSet || !c.country || !c.why) bad.push('clipTo needs atomSet, country and why');
  if (c.atomSet === D.atomSet) bad.push('clipTo names the dossier\'s own atom set');
  const cat = catOf(c.atomSet) || {};
  const own = new Set((cat[c.country] || []).map((a) => a.id));
  if (!own.size) bad.push('clipTo: no ' + c.atomSet + ' atoms for ' + c.country);
  const scopeEnd = addDay(norm(D.scope.to));
  const use = [];
  for (const { u, s, k } of withEdge) {
    const tag = u.id + ' span ' + k;
    if (!Array.isArray(s.edge.atoms) || !s.edge.atoms.length) { bad.push(tag + ': edge.atoms missing'); continue; }
    for (const id of s.edge.atoms) if (!own.has(id)) bad.push(tag + ': edge atom ' + id + ' is not a ' + c.country + ' atom of ' + c.atomSet);
    for (const iso of s.edge.keep || []) if (!/^[A-Z]{3}$/.test(iso) || iso === c.country) bad.push(tag + ': edge.keep ' + iso + ' is not another country');
    use.push({ tag, a: norm(s.from), b: s.to != null ? norm(s.to) : scopeEnd, ids: s.edge.atoms });
  }
  for (let i = 0; i < use.length; i++) for (let j = i + 1; j < use.length; j++) {
    const p = use[i], q = use[j];
    if (!(p.a < q.b && q.a < p.b)) continue;
    const dup = p.ids.filter((x) => q.ids.includes(x));
    if (dup.length) bad.push(p.tag + ' and ' + q.tag + ' both take edge atom ' + dup.join(',') + ' at the same time');
  }
  return bad;
}

/** what the derivation needs, once per dossier: the edge set's features by country, and the dossier's own atoms */
function edgeContext(D, geomOf, catOf) {
  const c = D.clipTo;
  const eg = geomOf.get(c.atomSet), cat = catOf(c.atomSet);
  /* the foreign side must be there: an edge set read for one country only would cut nothing and take nothing */
  if (Object.keys(cat || {}).length < 2) throw new Error(D.country + ': clipTo ' + c.atomSet + ' must be a whole-world atom set (its catalogue names ' + Object.keys(cat || {}).length + ' country)');
  const isoOf = new Map();
  for (const [iso, rows] of Object.entries(cat)) for (const r of rows) isoOf.set(r.id, iso);
  const foreign = [];
  for (const [id, polys] of eg) { const iso = isoOf.get(id); if (iso && iso !== c.country) foreign.push({ id, iso, polys, box: bboxOf(polys) }); }
  const ag = geomOf.get(D.atomSet);
  const all = (catalogueView(D, catOf(D.atomSet))[D.country] || []).map((a) => ({ id: a.id, polys: ag.get(a.id) })).filter((a) => a.polys).map((a) => ({ ...a, box: bboxOf(a.polys) }));
  const verts = new Map();
  const vertsOf = (f) => { let s = verts.get(f.id); if (!s) { s = new Set(); for (const p of f.polys) for (const r of p) for (const [x, y] of r) s.add(vkey(x, y)); verts.set(f.id, s); } return s; };
  return { D, eg, foreign, all, vertsOf, memo: new Map() };
}

/** a span's shape under its dossier's edge declaration (see above); `own` is the union of the span's atoms */
export function edgePolys(own, s, ctx) {
  const key = JSON.stringify([s.atoms.slice().sort(), s.edge]);
  if (ctx.memo.has(key)) return ctx.memo.get(key);
  const keep = new Set(s.edge.keep || []);
  const label = s.edge.atoms.join('+');
  const box = bboxOf(own);
  const F = ctx.foreign.filter((f) => !keep.has(f.iso) && meetBox(f.box, box));
  let cut = F.length ? pcSafe('difference', own, F.map((f) => f.polys), label) : own;
  const taken = [];
  for (const id of s.edge.atoms) {
    for (const P of ctx.eg.get(id) || []) {
      const pb = bboxOf([P]);
      const near = ctx.all.filter((a) => meetBox(a.box, pb));
      const rest = near.length ? pcSafe('difference', [P], [cachedUnion(ctx.D.atomSet, near.map((a) => a.id), new Map(near.map((a) => [a.id, a.polys])))], label) : [P];
      if (!rest.length) continue;
      if (planarArea(rest) >= 0.999 * planarArea([P])) { taken.push(P); continue; }   // an island no atom carries
      const Fn = ctx.foreign.filter((f) => !keep.has(f.iso) && meetBox(f.box, pb));
      for (const q of rest) {
        const touches = q.some((r) => r.some(([x, y]) => Fn.some((f) => ctx.vertsOf(f).has(vkey(x, y)))));
        if (touches) taken.push(q);
      }
    }
  }
  const out = taken.length ? robustUnion([cut, ...taken.map((q) => [q])], 'edge of ' + label) : cut;
  const res = withUsableRings(out);
  ctx.memo.set(key, res);
  return res;
}

/** Keep the part of a span inside the limits stated by its sources, after any edge derivation. */
export function clipSpanBounds(polys, bounds, label) {
  if (bounds === undefined) return polys;
  const problem = clipBoundsProblem(bounds);
  if (problem) throw new Error(label + ': ' + problem);
  const [west, south, east, north] = bounds;
  const mask = [[[[west, south], [east, south], [east, north], [west, north], [west, south]]]];
  const clipped = pcSafe('intersection', withUsableRings(polys), [mask], label + ' clipBounds');
  if (!clipped.length) throw new Error(label + ': clipBounds leaves no polygon area');
  return clipped;
}

/* A dated disputed area already has a first-level record. Reserve exactly that ground
   when the dossier cites it, while still drawing the rest of the contemporary unit. */
let OHM_CLAIMS;
export function yieldToDatedClaims(outline, span, label, claimDetail) {
  if (!span.yieldToRelations) return outline;
  if (!OHM_CLAIMS) {
    const window = {};
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'data/hist-admin1.js'), 'utf8'), { window });
    OHM_CLAIMS = window.__HISTADM1;
  }
  const from = ymd(norm(span.from)), to = span.to == null ? Infinity : ymd(norm(span.to));
  const claimAreas = span.yieldToRelations.map((id) => {
    const row = OHM_CLAIMS.feats.find((f) => f[10] === id &&
      f[2] * 10000 + f[3] * 100 + f[4] <= from && f[5] * 10000 + f[6] * 100 + f[7] >= to);
    if (!row) throw new Error(label + ': no first-level OHM relation ' + id + ' covers this span');
    const overview = row[8].map(poly => poly.map(i => OHM_CLAIMS.rings[i]));
    return withUsableRings(claimDetail ? claimDetail(id, overview, OHM_CLAIMS.tolerance, OHM_CLAIMS.decimals) : overview);
  });
  const remaining = pcSafe('difference', withUsableRings(outline), claimAreas, label + ' dated claims');
  if (!remaining.length) throw new Error(label + ': dated claims remove the whole outline');
  return remaining;
}

export function datedClaimOverview(outline, span, label) {
  const coarse = overviewPolys(outline, OVERVIEW.tol, OVERVIEW.dec);
  if (!span.yieldToRelations) return coarse;
  // Simplifying the result of the cut can move the shared line back into the claim.
  // Keep the claim's own vertices and quantize only the computed intersections at tile precision.
  return yieldToDatedClaims(coarse, span, label).map(poly => poly.map(ring =>
    ring.map(point => point.map(value => Math.round(value * 1e9) / 1e9))));
}

let reviewedCourses;
function applySurveyedCourse(outline, span, label) {
  if (!span.surveyedCourse) return outline;
  reviewedCourses ??= JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/cshapes/review.json'), 'utf8'));
  const review = reviewedCourses.localCourses.find(c => c.id === span.surveyedCourse);
  const continuation = reviewedCourses.sharedCourses.find(c => c.id === review?.continuationOf);
  const since = continuation?.effective ?? review?.since;
  const until = continuation ? Infinity : review?.until;
  const spanStart = ymd(norm(span.from));
  const spanEnd = span.to == null ? Infinity : ymd(norm(span.to));
  if (!review?.stable || !Number.isInteger(since) || !(since < until) || !Number.isFinite(review.subdivisionJoinDegrees) ||
      review.subdivisionJoinDegrees <= 0 || spanStart < since || spanEnd > until) {
    throw new Error(label + ': the reviewed boundary course does not cover this span');
  }
  const revised = surveyedOutline({type:'MultiPolygon',coordinates:outline}, review.bbox, review.stable, review.subdivisionJoinDegrees);
  if (!revised) throw new Error(label + ': cannot join the surveyed course to the original outline');
  return revised.coordinates;
}

export function spanOutline(span, union, label, applyEdge = polys => polys) {
  if (!span.clipAtoms) return clipSpanBounds(applyEdge(withUsableRings(union(span.atoms))), span.clipBounds, label);
  const selected = new Set(span.clipAtoms);
  const keep = span.atoms.filter(id => !selected.has(id));
  const clipped = clipSpanBounds(union(span.clipAtoms), span.clipBounds, label);
  const outline = keep.length ? robustUnion([clipped, union(keep)], label) : clipped;
  return applyEdge(withUsableRings(outline));
}

/* the era map and the records the reconstruction yields to, read once however many regions one run builds */
let ERA = null, REC = null;

/* A source can place omitted ground inside a polity only while that polity is in force. Direct or
   nearby era observations take precedence, even if those observations do not resolve the ground. */
export function documentedPolityAt(evidence, rows, { from, to, located, nearby }) {
  return !!evidence && from >= evidence.from && to <= evidence.to && from < to && located === 0 && nearby === 0 &&
    rows.some((r) => r.rec === 'cs' && r.gw === evidence.gw && r.s <= from && r.e >= to);
}

async function build(region = TOP) {
  const regionKey = region === TOP ? null : region;
  const gap = gapOfRegion(region);
  const { dossiers, mods, bad } = await loadDossiers({ region });
  const layout = regionProblems();
  if (bad.length || layout.length) { console.error('✖ dossiers refused:\n  ' + bad.concat(layout).join('\n  ')); process.exit(1); }
  if (!ONLY && !SHARD) writeLock(catalogueSets(mods), region);
  console.error('· region ' + region + ': ' + dossiers.length + ' dossier(s)');
  const geomOf = new Map();
  for (const [set, { m, countries }] of mods) geomOf.set(set, await m.geometries(countries));
  const era = (ERA ??= eraIndex());
  /* the records it yields to — never the reconstruction itself, in any region's file (a region's rows and another's
     never share ground: sameLandClaims) */
  const rec = (REC ??= recordUnits(recordFiles().filter((f) => !RECON_GAPS.some((g) => g.file === f))));
  console.error('· record units consulted for the yield: ' + rec.length);

  /* a union of pinned atoms is the same bytes every build — kept on disk outside the repository, keyed by the
     atom set, the sorted atoms and a digest of their geometry (so a re-pinned or edited atom never reuses a stale
     union). MEASURED 2026-10-06: the unions of Indonesia's and the Philippines' regencies took ~55 s and ~900 s. */
  const unionOf = (set, atoms) => cachedUnion(set, atoms, geomOf.get(set));

  /* ── the candidates: one per (unit, span) — from dossiers (unions of atoms) and from the assemblers in
     scripts/histrecon/assembled/ (a reconstruction that needs more than a union, e.g. Meiji's partly moved
     villages cut with ōaza — it runs its own criteria and hands over finished shapes) ─────────────────── */
  const groups = [];
  for (const { file, D } of dossiers) {
    const scopeEnd = addDay(norm(D.scope.to));
    const list = [];
    let ectx = null;
    for (const u of D.units) for (const [k, s] of u.spans.entries()) {
      if (spanRegion(file, s) !== regionKey) continue;
      list.push({ unit: u, span: s, k, from: ymd(norm(s.from)), to: ymd(s.to != null ? norm(s.to) : scopeEnd),
        polys: () => spanOutline(s, ids => unionOf(D.atomSet, ids), u.id + ' span ' + k,
          s.edge ? polys => edgePolys(polys, s, ectx ??= edgeContext(D, geomOf, (set) => mods.get(set).cat)) : undefined) });
    }
    groups.push({ key: path.basename(file, '.json'), country: D.country, file: path.relative(ROOT, file).split(path.sep).join('/'), units: D.units.length, unresolved: (D.unresolved || []).length, list, parts: gbDatasetsOf(D), edge: D.clipTo ? D.clipTo.atomSet : null });
  }
  for (const m of await assemblers(region)) {
    if (!includesCountry(m.COUNTRY)) continue;
    const g = await m.candidates({ log: (x) => console.error('    ' + x) });
    const list = await applyAnnex(m.KEY, g.list, (x) => console.error('    ' + x));
    groups.push({ key: m.KEY, country: m.COUNTRY, file: g.file, units: g.units, unresolved: g.unresolved, list: list.map((c) => ({ ...c, polys: () => c.polys })) });
  }

  const rows = [], report = { built: buildDate(), records: {} };
  let eraPolities;
  for (const grp of groups) {
    const t0 = Date.now();
    const R = report.records[grp.key] = { country: grp.country, file: grp.file, units: grp.units, spans: 0, drawn: 0, withheld: [], yielded: 0, unresolved: grp.unresolved };
    for (const c of grp.list) {
      R.spans++;
      const { unit: u, span: s, k, from, to } = c;
      const original = c.polys();
      const label = u.id + ' span ' + k;
      const polys = applySurveyedCourse(yieldToDatedClaims(original, s, label), s, label);
      const pts = samplePoints(polys);
      const box = bboxOf(polys);
      /* test 3 — the era map must place this ground in one polity on the span */
      const near = era.meeting(box);
      const evidence = s.polityEvidence ? { ...s.polityEvidence, from, to } : null;
      const wideBox = [box[0] - ERA_RES, box[1] - ERA_RES, box[2] + ERA_RES, box[3] + ERA_RES];
      let nearWide = evidence ? era.meeting(wideBox) : null;
      const documentaryRows = evidence ? (eraPolities ??= era.meeting([-180, -90, 180, 90]))
        .filter((r) => r.rec === 'cs' && r.gw === evidence.gw) : [];
      const hits = near.map((eu) => { const m = hitMask(eu.polys, pts); let n = 0; for (let i = 0; i < m.length; i++) n += m[i]; return { n, m }; });
      /* the same points moved by the era outline's own resolution — asked only where the era map places none of
         this ground (below) */
      const shifted = new Map();
      const movedPts = SHIFTS.map(([dx, dy]) => Object.assign(pts.map((p) => [p[0] + dx, p[1] + dy, p[2]]), { vertex: pts.vertex }));
      const nearBy = (q) => {
        if (!shifted.has(q)) shifted.set(q, movedPts.some((mp) => hitMask(nearWide[q].polys, mp).some((h) => h)));
        return shifted.get(q);
      };
      const bps = new Set();
      for (const eu of [...(nearWide || near), ...documentaryRows]) {
        if (eu.s > from && eu.s < to) bps.add(eu.s);
        if (eu.e > from && eu.e < to) bps.add(eu.e);
      }
      if (era.present > from && era.present < to) bps.add(era.present);
      let alive = [], cur = from, last = null;
      const documentaryWindows = [];
      for (const stop of [...bps].sort((p, q) => p - q).concat([to])) {
        const present = cur >= era.present;
        let located = 0, best = 0;
        const claimed = new Uint8Array(pts.length);
        for (let q = 0; q < near.length; q++) {
          if (!(near[q].s <= cur && near[q].e > cur && hits[q].n)) continue;
          let own = 0; const m = hits[q].m;
          for (let i = 0; i < pts.length; i++) if (m[i]) { own++; if (!claimed[i]) { claimed[i] = 1; located++; } }
          if (own > best) best = own;
        }
        let answered = present || (located > 0 && (pts.vertex || located / pts.length >= LOCATED_MIN));
        let ok = present ? true : answered ? (located - best) / located <= STRADDLE_MAX : (last ?? false);
        /* ⚠ GROUND THE ERA OUTLINE LEAVES IN THE SEA BY ITS OWN COARSENESS IS NOT GROUND NO POLITY HELD.
           MEASURED 2026-10-05 on the first full build: Conakry, Labuan, San Andrés, Batanes, Cotabato City, Lapu-Lapu
           City and Jervis Bay — capitals, islands and coastal cities the dossiers place with laws — were withheld as
           «no polity on this ground», because the era outlines carry ~19.4 points per degree and their coast passes
           seaward of a peninsula or misses a small island. ⇒ where the era map places NONE of the unit's points, the
           points moved by ERA_RES (twice the era outline's vertex spacing) in eight directions are asked; if exactly
           one polity in force answers, the ground is read as that polity's. Two answering is not resolved this way:
           a unit the coarse lines put between two polities stays withheld (straddle is decided only on real hits). */
        let nearby = 0;
        if (!present && located === 0) {
          const by = new Set();
          nearWide ??= era.meeting(wideBox);
          for (let q = 0; q < nearWide.length; q++) if (nearWide[q].s <= cur && nearWide[q].e > cur && nearBy(q)) by.add(nearWide[q].id);
          nearby = by.size;
          if (nearby === 1) { answered = true; ok = true; }
        }
        if (answered) last = ok;
        else if (documentedPolityAt(evidence, documentaryRows, { from: cur, to: stop, located, nearby })) {
          ok = true;
          const previous = documentaryWindows.at(-1);
          if (previous?.[1] === cur) previous[1] = stop;
          else documentaryWindows.push([cur, stop]);
        }
        if (ok) alive.push([cur, stop]);
        else R.withheld.push({ unit: u.id, span: k, from: isoOf(cur), to: isoOf(stop), why: answered ? 'the era map divides this ground between polities (straddle ' + Math.round((located - best) / located * 100) + '%)' : 'the era map places no polity on this ground', test: 3 });
        cur = stop;
      }
      alive = alive.reduce((acc, iv) => { const l = acc[acc.length - 1]; if (l && l[1] === iv[0]) l[1] = iv[1]; else acc.push(iv.slice()); return acc; }, []);
      /* test 4 — yield to the dated records */
      const administrator = s.authorities?.find(a => a.role === 'administration');
      // A sovereignty polygon cannot answer who administered the land under occupation.
      const peers = administrator ? rec.filter(candidate => candidate.level === LEVEL &&
        candidate.authorities?.some(a => a.role === administrator.role && a.state.en === administrator.state.en)) : rec;
      const ans = answeredSpans(pts, box, peers, from, to, administrator ? 0.9 : OVERLAP_MIN);
      for (const iv of ans.spans) {
        const before = alive.reduce((acc, x) => acc + x[1] - x[0], 0);
        alive = alive.flatMap(([p, q]) => (iv[1] <= p || iv[0] >= q) ? [[p, q]] : [[p, iv[0]], [iv[1], q]].filter((x) => x[1] > x[0]));
        if (alive.reduce((acc, x) => acc + x[1] - x[0], 0) !== before) R.yielded++;
      }
      /* ⚠ A LEFTOVER SHORTER THAN A YEAR BESIDE AN ANSWERED SPAN IS A DATE DISAGREEMENT ONLY IF THE RECORD BESIDE IT
         IS THE SAME UNIT. build-hist-admin-surveys.mjs drops every such piece; for a reconstruction that is wrong.
         MEASURED 2026-10-05 on the Meiji record: OpenHistoricalMap's 滋賀県 begins 1872-09-28 — the day 犬上県 was
         merged into it — with the whole of present Shiga, and the rule dropped the seven months before it in which
         滋賀県 was the southern half and 犬上県 the northern: two real units nobody else states, not a seam.
         ⇒ a piece is a seam when the record's unit in force just before or just after it IS this unit: each covers
         at least 1 − OVERLAP_MIN of the other's sample points (the same share answeredSpans uses for «answers»,
         read both ways). ⚠ Not an area ratio: the first version compared areas and read OHM's 滋賀県 (Lake Biwa
         inside) against the 1920 survey's (lake outside) as 1.2 — two outlines of one unit, judged different.
         Otherwise the piece is a different configuration and is kept.
         ⚠ The 1872 case also shows OHM writing a pre-1873 Japanese date in the lunisolar calendar as if Gregorian
         (明治5年9月28日 is 1872-10-30; OHM states 1872-09-28) — this record yields to it by precedence and the
         month is reported, not corrected here. */
      if (ans.spans.length) {
        alive = alive.filter(([p, q]) => {
          if (dayOf(q) - dayOf(p) >= 366) return true;
          /* the record's units in force just before and just after the piece — a seam if EITHER side is this unit */
          const sides = [ans.spans.some((iv) => iv[1] === p) ? p - 1 : null, ans.spans.some((iv) => iv[0] === q) ? q : null].filter((t) => t != null);
          if (!sides.length) return true;
          let ratio = 0, seam = false;
          for (const t of sides) {
            const beside = ans.who.filter((r) => r.s <= t && r.e > t);
            if (!beside.length) continue;
            const x = sameUnit(polys, pts, beside);
            ratio = Math.max(ratio, x);
            if (x >= 1 - OVERLAP_MIN) { seam = true; break; }
          }
          if (seam) R.withheld.push({ unit: u.id, span: k, from: isoOf(p), to: isoOf(q), why: 'a sliver beside a dated record of the same unit (mutual cover ' + ratio.toFixed(2) + '): the two records disagree on the date by < 1 year', test: 4 });
          return !seam;
        });
      }
      /* the overview outline, simplified once here so the full-precision union is not held until write() (see unionMemo) */
      const shown = alive.length ? (gap.fullGeometry ? polys :
        applySurveyedCourse(datedClaimOverview(original, s, label), s, label)) : null;
      for (const [p, q] of alive) {
        const polityEvidence = documentaryWindows.filter(([a, b]) => a < q && b > p).map(([a, b]) => ({
          atom: evidence.atom, gw: evidence.gw, sourceUrls: evidence.sourceUrls, from: isoOf(Math.max(a, p)), to: isoOf(Math.min(b, q)),
        }));
        if (polityEvidence.length) (R.polityEvidence ??= []).push({ unit: u.id, span: k, evidence: polityEvidence });
        rows.push({ country: grp.country, key: grp.key, unit: u, span: s, k, a: p, b: q, polys: shown, dossier: grp.file, parts: grp.parts || [], edge: s.edge ? grp.edge : null, dates: c.dates || null, startStated: p === from, endStated: q === to && s.to != null,
          ...(polityEvidence.length ? { polityEvidence } : {}) });
        R.drawn++;
      }
    }
    clearUnionMemo();
    console.error('  ' + grp.key + ': ' + R.units + ' units, ' + R.spans + ' spans → ' + R.drawn + ' rows · yielded ' + R.yielded + ' · withheld ' + R.withheld.length + ' · unresolved ' + R.unresolved + ' · ' + ((Date.now() - t0) / 1000).toFixed(0) + 's');
  }
  /* ── the ground the dossiers researched and could not settle (`unresolved` with atoms and a window): not drawn,
     but written to G.withheld so the present-day outline carried back yields to it (js/border-coast.js `withheld`).
     MEASURED 2026-10-06 (hist-recon-expand): without it the fill drew today's Almaty, East Kazakhstan and Kostanay
     regions across 1991–97 — before the 1997 mergers that made those shapes — exactly where the KAZ dossier had
     found the old lines cut through today's districts; the same for Georgia's regions from 1995-01-01 (the last of
     them was created 1995-12-19) and Moldova's raioane from 2003-01-01 (in force 2003-03-21). */
  const withheld = [];
  for (const { file, D } of dossiers) {
    if (regionOf(file) !== regionKey) continue;
    const scopeFrom = norm(D.scope.from), scopeEnd = addDay(norm(D.scope.to));
    for (const u of D.unresolved || []) {
      if (!Array.isArray(u.atoms) || !u.atoms.length) continue;
      let a = u.from != null ? norm(u.from) : scopeFrom, b = u.to != null ? norm(u.to) : scopeEnd;
      if (a < scopeFrom) a = scopeFrom;
      if (b > scopeEnd) b = scopeEnd;
      if (!(a < b)) continue;
      const atoms = u.atoms.filter((x) => geomOf.get(D.atomSet).has(x));
      if (!atoms.length) continue;
      withheld.push({ key: path.basename(file, '.json'), from: ymd(a), to: ymd(b), what: String(u.what || u.unit || '').slice(0, 200),
        /* the atoms side by side, not their union: the fill only asks which of its lattice points lie inside, and a union
           of an enclave belt failed even pairwise (Bangladesh, measured 2026-10-06) */
        polys: atoms.flatMap((x) => geomOf.get(D.atomSet).get(x)).map((p) => p.filter((r) => r.length >= 4)).filter((p) => p.length) });
    }
  }
  return { rows, report, withheld, catalogue: SHARD ? catalogueSets(mods) : null };
}

/** the withheld ground, simplified as the overview is (it is compared with the fill's lattice, never drawn) */
function writeWithheld(withheld, file, tol, dec) {
  /* each atom on its own: an islet the overview's tolerance would erase is kept unsimplified (rounded to the same
     decimals) — this ground is only asked «which lattice points lie inside», never drawn */
  const k = 10 ** dec, round = (polys) => polys.map((p) => p.map((r) => r.map(([x, y]) => [Math.round(x * k) / k, Math.round(y * k) / k])));
  const one = (poly) => {
    try {
      const fc = simplifyGeoJSON({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: poly } }] }, { tolerance: tol, decimals: dec });
      const g = fc.features[0].geometry;
      return g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    } catch { return round([poly]); }
  };
  const out = withheld.map((w) => ({ key: w.key, s: w.from, e: w.to, what: w.what, polys: w.polys.flatMap(one) })).sort((p, q) => p.s - q.s || (p.key < q.key ? -1 : p.key > q.key ? 1 : 0));
  fs.writeFileSync(file, JSON.stringify({ note: 'Ground the reconstruction dossiers researched and could not settle (their unresolved entries with atoms), per window [s, e) as YYYYMMDD. Never drawn; the present-day outline carried back (scripts/build-hist-admin-fill.mjs) yields to it. Written by scripts/build-hist-admin-recon.mjs.', built: buildDate(), tolerance: tol, decimals: dec, units: out }) + '\n');
  console.error('· wrote ' + file + ' ' + (fs.statSync(file).size / 1e6).toFixed(2) + ' MB | ' + out.length + ' withheld windows');
}

/** (hist-recon-regions) the one withheld file the readers open = every region's part. A part that is missing is a
    region never built on this machine: the merge refuses rather than write a file that silently lacks its ground
    (the fill would then draw today's lines where that region's research found the line unknown). */
function mergeWithheld() {
  const parts = [null, ...regionDirs()].map((r) => ({ r, f: withheldPartFile(r) }));
  const missing = parts.filter((p) => !fs.existsSync(p.f));
  if (missing.length) throw new Error('withheld ground not merged: no part for ' + missing.map((p) => p.r || TOP).join(', ') + ' — run node scripts/build-hist-admin-recon.mjs --region <region> for each (or the full build once)');
  const all = parts.map((p) => JSON.parse(fs.readFileSync(p.f, 'utf8')));
  const units = all.flatMap((j) => j.units).sort((p, q) => p.s - q.s || (p.key < q.key ? -1 : p.key > q.key ? 1 : 0));
  const file = withheldFile();
  fs.writeFileSync(file, JSON.stringify({ ...all[0], built: all.map((j) => j.built).sort().pop(), parts: parts.map((p) => path.basename(p.f)), units }) + '\n');
  console.error('· merged ' + parts.length + ' withheld part(s) into ' + file + ' | ' + units.length + ' windows');
}

/** the full-precision outlines of one record (a dossier's basename or an assembler's KEY), for
    scripts/build-border-detail.mjs: [{ id: unit id, coords: MultiPolygon }] — every span's union, so the
    detail builder can take the one whose simplification IS the shipped row (its byte-for-byte proof). */
export async function fineUnits(recordKey, claimDetail) {
  const out = [];
  for (const f of dossierFiles()) {
    if (path.basename(f, '.json') !== recordKey) continue;
    const D = JSON.parse(fs.readFileSync(f, 'utf8'));
    const geom = await (await atomModule(D.atomSet)).geometries(atomCountriesOf(D));
    /* the same edge derivation as the build, so the detail outline is the shipped row's unsimplified self */
    let ectx = null;
    if (D.clipTo) {
      const em = await atomModule(D.clipTo.atomSet), am = await atomModule(D.atomSet);
      const geomOf = new Map([[D.atomSet, geom], [D.clipTo.atomSet, await em.geometries([D.clipTo.country])]]);
      const cats = new Map([[D.atomSet, await am.catalogue(atomCountriesOf(D))], [D.clipTo.atomSet, await em.catalogue([D.clipTo.country])]]);
      ectx = edgeContext(D, geomOf, (set) => cats.get(set));
    }
    for (const u of D.units) for (const [k, s] of u.spans.entries()) {
      if (gapOfRegion(spanRegion(f, s))?.fullGeometry) continue;
      const label = u.id + ' span ' + k;
      const original = spanOutline(s, ids => cachedUnion(D.atomSet, ids, geom), label,
        s.edge && ectx ? polys => edgePolys(polys, s, ectx) : undefined);
      const coords = applySurveyedCourse(yieldToDatedClaims(original, s, label, claimDetail), s, label);
      const overview = s.yieldToRelations || s.surveyedCourse
        ? applySurveyedCourse(datedClaimOverview(original, s, label), s, label) : null;
      out.push({ id: u.id, coords, ...(overview && { overview }) });
    }
  }
  for (const m of await assemblers()) {
    if (m.KEY !== recordKey) continue;
    for (const c of await applyAnnex(m.KEY, (await m.candidates()).list)) out.push({ id: c.unit.id, coords: c.polys });
  }
  return out;
}

/* the overview's simplification is the first tier's: its tolerance, and its decimals where it states them — else 4,
   the same fallback build-hist-admin-surveys.mjs applies to the same bundle.
   ⚠ (hist-reconstruction) MEASURED 2026-10-05: the first version GUESSED the decimals from the first coordinates
   in the file's head; the head is now all `dates`, the guess was Math.max() of nothing = −Infinity, and every
   shipped coordinate came out null (2,005 rows, 458 «distinct» rings that were all [null,null]). */
function readTol() {
  const head = fs.readFileSync(path.join(ROOT, 'data', 'hist-admin1.js'), 'utf8').slice(0, 4000);
  const tol = Number(/"tolerance":([0-9.]+)/.exec(head)[1]);
  const m = /"decimals":(\d+)/.exec(head);
  const dec = m ? Number(m[1]) : 4;
  if (!(tol > 0) || !Number.isInteger(dec)) throw new Error('data/hist-admin1.js: no usable tolerance/decimals (' + tol + ', ' + dec + ')');
  return { tol, dec };
}

/** the overview outline of one union — the same simplification the bundle has always had (tolerance 0 = as is) */
function overviewPolys(polys, tol, dec) {
  if (!(tol > 0)) return polys;
  const fc = simplifyGeoJSON({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'MultiPolygon', coordinates: polys } }] }, { tolerance: tol, decimals: dec });
  const g = fc.features[0].geometry;
  return g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
}
let OVERVIEW_MEMO = null;
const OVERVIEW = { get tol() { return (OVERVIEW_MEMO ??= readTol()).tol; }, get dec() { return (OVERVIEW_MEMO ??= readTol()).dec; } };

const REGION_FACTS_FILE = path.join(ROOT, 'scripts', 'histrecon', 'region-governance-facts.mjs');
const REGION_FACTS_PREFIX = '/* Measured from the regional reconstruction bundles by build-hist-admin-recon.mjs. */\nexport const REGION_GOVERNANCE_FACTS = ';
const REGION_FACTS = { ...REGION_GOVERNANCE_FACTS };

/** Acquisition dates come from the declared atom snapshots and source catalogue entries. */
function regionalAcquisitions(sources) {
  const inputs = Object.values(sources);
  const sets = new Set(inputs.map((s) => DOSSIERS_BY_URL.get(s.url)?.atomSet));
  const read = ATOM_MODULES.filter((m) => sets.has(m.SET)).flatMap(m => m.CREDITS || [m.SOURCE].filter(Boolean))
    .filter((s) => s.retrievedAt).map((s) => ({ source: s.publisher, date: s.retrievedAt }));
  if (inputs.some((s) => s.parts?.length)) read.push({ source: 'geoBoundaries gbOpen release catalogue', date: MANIFEST.read });
  return read.sort((a, b) => a.date.localeCompare(b.date));
}

/** The dated rows, rather than the full span of the dossiers, say which ground this file describes. */
function regionFacts(data, gap) {
  const { built, dates, feats, rings, sources } = data;
  const range = { min: 0, max: 0 };
  const rows = feats.map((f, i) => {
    const start = f[2] * 10000 + f[3] * 100 + f[4], end = f[5] * 10000 + f[6] * 100 + f[7];
    return {
      name: f[0], start, end, country: f[12], source: f[10], unit: f[11],
      dateEvidence: dates[i]?.start && dates[i]?.end ? true : null,
      sourceMissing: sources[f[10]] ? 0 : 1,
      nonPositiveSpan: start < end ? 0 : 1,
      invalidRingReferences: f[8].flat().filter((r) => !Number.isInteger(r) || r < 0 || r >= rings.length).length,
    };
  });
  if (!rows.length) throw new Error(gap.file + ' has no dated rows from which to derive a period');
  const start = isoOf(Math.min(...rows.map((r) => r.start)));
  const stop = isoOf(Math.max(...rows.map((r) => r.end)));
  const end = new Date(Date.parse(stop + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10);
  const countries = [...new Set(rows.map((r) => r.country))].sort().join(', ');
  const quality = measureQuality(rows, {
    fields: {
      name: {}, start: {}, end: {}, country: {}, source: {}, unit: {}, dateEvidence: {},
      sourceMissing: range, nonPositiveSpan: range, invalidRingReferences: range,
    },
    key: ['source', 'unit', 'start', 'end'],
  });
  const acquisitions = regionalAcquisitions(sources);
  if (!acquisitions.length) throw new Error(gap.file + ' has no documented acquisition date for its pinned sources');
  const regionalDossiers = 'scripts/histrecon/dossiers/' + gap.region + '/';
  const citedRoutes = Object.values(sources).some(s => DOSSIERS_BY_URL.has(s.url) && !s.url.startsWith(REPO + regionalDossiers));
  return {
    generatedAt: built,
    retrievedAt: acquisitions.at(-1).date,
    retrievalBasis: { kind: 'latest documented acquisition among the pinned inputs', acquisitions },
    asOf: end,
    period: { start, end },
    extent: 'First-level reconstruction in ' + countries + ' from ' + regionalDossiers + ' and its assemblers' +
      (citedRoutes ? ', including spans delivered from other cited dossiers.' : '.'),
    quality,
  };
}

function stampRegion(data, gap, facts) {
  const { gov, ...payload } = data;
  const nextGov = { ...GOVERNANCE[gap.file], ...facts };
  const prior = REGION_GOVERNANCE_FACTS[gap.file] || {};
  for (const field of Object.keys(prior)) if (!Object.hasOwn(facts, field)) delete nextGov[field];
  // Keep the provenance near the front so readers of the file head do not need to read geometry.
  return { gov: nextGov, ...payload };
}

function writeRegionFacts() {
  const sorted = Object.fromEntries(Object.keys(REGION_FACTS).sort().map((file) => [file, REGION_FACTS[file]]));
  fs.writeFileSync(REGION_FACTS_FILE, REGION_FACTS_PREFIX + JSON.stringify(sorted, null, 2) + ';\n');
}

function refreshRegionGovernance() {
  const gaps = RECON_GAPS.filter((g) => g.region && (!REGION_ARG || g.region === REGION_ARG));
  if (!gaps.length) throw new Error('no reconstruction region named ' + REGION_ARG);
  for (const gap of gaps) {
    const file = path.join(ROOT, gap.file);
    const w = {};
    vm.runInNewContext(fs.readFileSync(file, 'utf8'), { window: w });
    const data = w[gap.global];
    const facts = regionFacts(data, gap);
    REGION_FACTS[gap.file] = facts;
    fs.writeFileSync(file, 'window.' + gap.global + '=' + JSON.stringify(stampRegion(data, gap, facts)) + ';\n');
  }
  writeRegionFacts();
}

function write(rows, file, tol, dec, gap = G) {
  rows = rows.slice().sort((p, q) => p.a - q.a || (p.country < q.country ? -1 : p.country > q.country ? 1 : p.unit.id < q.unit.id ? -1 : 1));
  const rings = [], ringKey = new Map(), feats = [], dates = {}, sources = {};
  const pool = (r) => { const k = JSON.stringify(r); let i = ringKey.get(k); if (i == null) { i = rings.push(r) - 1; ringKey.set(k, i); } return i; };
  if (tol !== OVERVIEW.tol || dec !== OVERVIEW.dec) throw new Error('write(): rows were simplified at ' + OVERVIEW.tol + '/' + OVERVIEW.dec + ', asked to write at ' + tol + '/' + dec);
  rows.forEach((r, i) => {
    const polys = r.polys;   /* already the overview outline (build() → overviewPolys) */
    const key = 'recon:' + r.key;
    if (!sources[key]) {
      const parts = (r.parts || []).map((d) => ({ dataset: 'geoBoundaries ' + d.iso + ' ' + d.level, url: d.url, year: d.year, source: d.source, licence: d.licence }));
      const sa = [...new Set(parts.map((p) => p.licence).filter(isShareAlike))];
      sources[key] = { publisher: 'IntMap', title: 'Reconstructed first-level divisions — ' + r.key + ' (one cited fact per membership)', url: REPO + r.dossier,
        citation: 'IntMap reconstruction from cited facts (' + r.dossier + ')' + (parts.length ? '; parts: ' + parts.map((p) => p.dataset + ' (' + p.source + ', ' + p.licence + ')').join('; ') : '') + '.'
          + (rows.some((x) => x.key === r.key && x.edge) ? ' Where a span declares it, the edge toward other countries is derived from ' + rows.find((x) => x.key === r.key && x.edge).edge + ' (Natural Earth, public domain) — docs/HIST-RECONSTRUCTION.md §1.' : ''),
        ...(parts.length ? { parts } : {}), ...(sa.length ? { offeredUnder: sa } : {}) };
    }
    const [sy, sm, sd] = isoOf(r.a).split('-').map(Number), [ey, em, ed] = isoOf(r.b).split('-').map(Number);
    const names = { en: r.unit.names.en, ...(r.unit.names.ja ? { ja: r.unit.names.ja } : {}), ...(r.unit.names.local ? { local: r.unit.names.local } : {}) };
    feats.push([r.unit.names.en, LEVEL, sy, sm, sd, ey, em, ed, polys.map((p) => p.map(pool)), names, key, r.unit.id, r.country]);
    const prec = r.span.precision || (String(r.span.from).length === 4 ? 'year' : String(r.span.from).length === 7 ? 'month' : 'day');
    dates[i] = r.dates && r.startStated && r.endStated ? r.dates : {
      start: r.startStated ? { raw: String(r.span.from), precision: prec } : { raw: isoOf(r.a), precision: 'day', derived: true, basis: 'the era map or a dated record changes on this day' },
      end: r.endStated ? { raw: String(r.span.to), precision: String(r.span.to).length === 10 ? 'day' : String(r.span.to).length === 7 ? 'month' : 'year' }
        : { raw: isoOf(r.b), precision: 'day', derived: true, basis: r.span.to == null ? 'the dossier\'s scope ends' : 'the era map or a dated record changes on this day' },
      ...(r.unit.wikidata ? { wikidata: r.unit.wikidata } : {}),
      ...(r.unit.iso ? { iso: r.unit.iso } : {}),
      /* (hist-coverage-approx-line) the span declared its outline approximate: carried to the reader and to Atlas as data */
      ...(r.span.line ? { line: { certainty: r.span.line.certainty, note: r.span.line.note } } : {}),
      ...(r.polityEvidence ? { polityEvidence: r.polityEvidence } : {}),
      ...(r.span.authorities ? { authorities: r.span.authorities } : {}),
    };
  });
  const data = { v: 1, src: 'IntMap reconstruction: first-level units as unions of finer units — Natural Earth admin-1 (public domain), RISTAT 1897 uyezds (CC0 1.0), geoBoundaries (per dataset: public domain, CC0, CC BY, CC BY IGO, ODbL 1.0, CC BY-SA), Amasyalı kazas (CC BY 4.0), N03 and e-Stat for Japan (CC BY 4.0 compatible) — one cited fact per membership (scripts/histrecon/dossiers); a record derived from a share-alike source is offered under that licence, named in its sources entry (LICENSE §5) · assembled by scripts/build-hist-admin-recon.mjs',
    built: buildDate(), tolerance: gap.fullGeometry ? 0 : tol, ...(gap.fullGeometry ? {} : { decimals: dec }),
    levels: [LEVEL], dateSemantics: 'exclusive-end', reconstructed: true, sources, dates, rings, feats };
  const stamp = gap.region ? regionFacts(data, gap) : null;
  if (stamp) REGION_FACTS[gap.file] = stamp;
  fs.writeFileSync(file, 'window.' + gap.global + '=' + JSON.stringify(stamp ? stampRegion(data, gap, stamp) : data) + ';\n');
  console.error('· wrote ' + path.relative(ROOT, file) + ' ' + (fs.statSync(file).size / 1e6).toFixed(2) + ' MB | rows ' + feats.length + ' | rings ' + rings.length);
  return data;
}

function recordDigest(rows, withheld, key) {
  return createHash('sha256')
    .update(JSON.stringify(rows.filter(row => row.key === key)))
    .update('\n').update(JSON.stringify(withheld.filter(window => window.key === key))).digest('hex');
}

async function joinTopShards(directory) {
  if (!directory) throw new Error('--join-top-shards needs the verified shard directory');
  const rows = [], withheld = [], recordHashes = new Map(), merged = new Map();
  const dossiers = dossierFiles().filter(file => regionOf(file) === null);
  const owners = new Map(dossiers.map(file => [path.basename(file, '.json'), JSON.parse(fs.readFileSync(file, 'utf8')).country]));
  for (const module of await assemblers(TOP)) owners.set(module.KEY, module.COUNTRY);
  for (const { name, countries } of topShards()) {
    const part = JSON.parse(fs.readFileSync(shardFile(directory, name), 'utf8'));
    for (const [key, sha] of Object.entries(part.records)) {
      if (recordHashes.has(key) || !countries.includes(owners.get(key)) || sha !== recordDigest(part.rows, part.withheld, key)) {
        throw new Error('Invalid or duplicate reconstruction record in ' + name + ': ' + key);
      }
      recordHashes.set(key, sha);
    }
    if (part.rows.some(row => !countries.includes(row.country) || !Object.hasOwn(part.records, row.key)) ||
        part.withheld.some(window => !Object.hasOwn(part.records, window.key))) {
      throw new Error('A reconstruction record was returned by the wrong shard: ' + name);
    }
    for (const row of part.rows) rows.push(row);
    for (const window of part.withheld) withheld.push(window);
    for (const [set, countries] of Object.entries(part.catalogue)) {
      if (!merged.has(set)) merged.set(set, new Map());
      const sorted = merged.get(set);
      for (const [country, entries] of Object.entries(countries)) {
        if (sorted.has(country) && JSON.stringify(sorted.get(country)) !== JSON.stringify(entries)) {
          throw new Error('Inconsistent atom catalogue for ' + set + ' / ' + country);
        }
        sorted.set(country, entries);
      }
    }
  }
  const expected = [...owners.keys()];
  const positions = new Map(expected.map((key, index) => [key, index]));
  withheld.sort((a, b) => positions.get(a.key) - positions.get(b.key));
  for (const key of expected) {
    if (!recordHashes.has(key)) throw new Error('Missing top-level reconstruction record: ' + key);
  }
  const { tol, dec } = readTol();
  const sets = Object.fromEntries([...merged.keys()].sort().map(set => [
    set, Object.fromEntries([...merged.get(set).keys()].sort().map(country => [country, merged.get(set).get(country)])),
  ]));
  writeLock(sets, TOP);
  write(rows, path.join(ROOT, gapOfRegion(TOP).file), tol, dec, gapOfRegion(TOP));
  writeWithheld(withheld, withheldPartFile(null), tol, dec);
  console.log('Verified ' + recordHashes.size + ' top-level reconstruction record hashes');
}

/* ── --check: the committed dossiers and bundle, offline ───────────────────────────────────────── */
async function check() {
  let fail = 0;
  const F = (m) => { console.log('  ✖ ' + m); fail++; };
  const { dossiers, bad } = await loadDossiers({ fromLock: true });
  for (const b of bad) F('dossier ' + b);
  /* (hist-findings-sweep) the annex ledgers — scripts/histrecon/annex/<KEY>.json, offline */
  const asmAll = await assemblers();
  const asmSpans = new Map();
  for (const m of asmAll) if (typeof m.statedSpans === 'function') asmSpans.set(m.KEY, m.statedSpans());
  for (const m of asmAll) for (const p of annexProblems(m.KEY, asmSpans.get(m.KEY))) F(p);
  for (const n of (fs.existsSync(path.join(ROOT, 'scripts', 'histrecon', 'annex')) ? fs.readdirSync(path.join(ROOT, 'scripts', 'histrecon', 'annex')) : []))
    if (!asmSpans.has(n.replace(/\.json$/, ''))) F('scripts/histrecon/annex/' + n + ' names no assembler KEY');
  /* every file of the record — the one without a region and each region's — against the dossiers of ITS region only:
     a row in the wrong region's file is as wrong as a row outside its span */
  for (const gap of RECON_GAPS) {
    const region = gap.region || null;
    const mine = dossiers.filter(({ file, D }) => dossierDeliversTo(file, D, region));
    const file = path.join(ROOT, gap.file);
    if (!fs.existsSync(file)) { if (mine.length) F(gap.file + ' missing while ' + mine.length + ' dossier(s) of its region exist'); continue; }
    const w = {}; vm.runInNewContext(fs.readFileSync(file, 'utf8'), { window: w });
    const d = w[gap.global];
    if (!d) { F(gap.file + ' does not assign window.' + gap.global); continue; }
    if (gap.region) {
      const facts = regionFacts(d, gap);
      if (JSON.stringify(facts) !== JSON.stringify(REGION_GOVERNANCE_FACTS[gap.file])
          || JSON.stringify(d.gov) !== JSON.stringify(stampRegion(d, gap, facts).gov)) {
        F(gap.file + ' governance is out of date — run node scripts/build-hist-admin-recon.mjs --refresh-governance --region ' + gap.region);
      }
    }
    /* a row names its record by its source key «recon:<record>» — a dossier's basename (one polity may have
       several: RUE-north, RUE-west…) or an assembler's KEY, which states its own units and their spans */
    const byKey = new Map(mine.map(({ file, D }) => [path.basename(file, '.json'), { file, D }]));
    const asm = new Map(asmAll.filter((m) => (m.REGION || null) === region && asmSpans.has(m.KEY)).map((m) => [m.KEY, asmSpans.get(m.KEY)]));
    const before = fail;
    d.feats.forEach((f, i) => {
      const key = String(f[10] || '').replace(/^recon:/, '');
      const a = f[2] * 10000 + f[3] * 100 + f[4], b = f[5] * 10000 + f[6] * 100 + f[7];
      if (!d.dates[i] || !d.dates[i].start) F('row ' + i + ' has no date record');
      let spans, scopeEnd;
      const dossier = byKey.get(key);
      if (dossier) {
        const { file, D } = dossier;
        if (D.country !== f[12]) return F('row ' + i + ' names country ' + f[12] + ' but its record ' + key + ' is ' + D.country);
        const u = D.units.find((x) => x.id === f[11]);
        if (!u) return F('row ' + i + ' names unit ' + f[11] + ' which ' + key + ' does not have');
        spans = u.spans.filter(s => spanRegion(file, s) === region);
        scopeEnd = ymd(addDay(norm(D.scope.to)));
      } else if (asm.has(key)) {
        const st = asm.get(key);
        spans = st.units.get(f[11]);
        if (!spans) return F('row ' + i + ' names unit ' + f[11] + ' which the assembler ' + key + ' does not state');
        scopeEnd = ymd(st.scopeEnd);
      } else return F(gap.file + ' row ' + i + ' names record ' + key + ' which no dossier or assembler of its region (' + (region || TOP) + ') is');
      const inside = spans.some((s) => ymd(norm(s.from)) <= a && (s.to == null ? scopeEnd : ymd(norm(s.to))) >= b);
      if (!inside) F('row ' + i + ' (' + f[11] + ' ' + a + '…' + b + ') lies outside every span its record states');
    });
    if (fail === before) console.log('  ✓ ' + gap.file + ': ' + d.feats.length + ' rows, each inside a span its dossier states');
  }
  console.log(fail ? '✖ check:histrecon — ' + fail + ' failure(s)' : '✓ check:histrecon');
  process.exit(fail ? 1 : 0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!G) { console.error('HIST_ADMIN_GAPS has no `reconstructed` record (js/border-coast.js)'); process.exit(2); }
  if (PART_ONLY && (!REGION_ARG || ONLY)) throw new Error('--part-only requires a complete named region');
  if (PART_ONLY && RECORDS_ONLY) throw new Error('--part-only and --records-only produce different outputs');
  if (SHARD && (!SHARD_COUNTRIES.size || ONLY || REGION_ARG || PART_ONLY || RECORDS_ONLY || SCOPE_OUT || SCOPE_WITHHELD || !argOf('--shard-file', null))) {
    throw new Error('--top-shard requires a valid shard and --shard-file');
  }
  if (SHARD) {
    const { rows, report, withheld, catalogue } = await build(TOP);
    const records = {};
    for (const key of Object.keys(report.records)) {
      records[key] = recordDigest(rows, withheld, key);
    }
    fs.writeFileSync(argOf('--shard-file', null), JSON.stringify({ rows, withheld, catalogue, records }) + '\n');
  }
  else if (args.includes('--join-top-shards')) await joinTopShards(argOf('--join-top-shards', null));
  else if (args.includes('--check')) await check();
  else if (args.includes('--assemble-parts')) {
    if (REGION_ARG || ONLY || PART_ONLY) throw new Error('--assemble-parts requires all regions');
    mergeWithheld();
    if (RECON_REGIONS.length) refreshRegionGovernance();
  }
  else if (args.includes('--refresh-governance')) refreshRegionGovernance();
  else if (args.includes('--lock')) {
    for (const r of REGION_ARG ? [REGION_ARG] : [TOP, ...regionDirs()]) {
      const { mods, bad } = await loadDossiers({ region: r });
      if (bad.length) { for (const b of bad) console.error(b); process.exit(1); }
      writeLock(catalogueSets(mods), r);
    }
  }
  else {
    /* every region, or the one named — each writes its own file, lock and withheld part */
    const regions = REGION_ARG ? [REGION_ARG] : [TOP, ...regionDirs()];
    if ((SCOPE_OUT || SCOPE_WITHHELD) && (!ONLY || !REGION_ARG)) throw new Error('Scoped output requires --only and --region');
    for (const r of regions) if (r !== TOP && !gapOfRegion(r)) { console.error('✖ no file for region ' + r + ' — add it to RECON_REGIONS (js/border-coast.js)'); process.exit(2); }
    const { tol, dec } = readTol();
    const report = { built: buildDate(), records: {} };
    for (const r of regions) {
      const { rows, report: rep1, withheld } = await build(r);
      Object.assign(report.records, rep1.records);
      if (!ONLY) write(rows, path.join(ROOT, gapOfRegion(r).file), tol, dec, gapOfRegion(r));
      if (SCOPE_OUT) write(rows, SCOPE_OUT, tol, dec, gapOfRegion(r));
      if (!ONLY && !RECORDS_ONLY) writeWithheld(withheld, withheldPartFile(r === TOP ? null : r), tol, dec);
      if (SCOPE_WITHHELD) writeWithheld(withheld, SCOPE_WITHHELD, tol, dec);
    }
    if (!ONLY && !PART_ONLY) {
      if (regions.some((r) => r !== TOP)) writeRegionFacts();
      if (!RECORDS_ONLY) mergeWithheld();
    }
    const rep = argOf('--report', null);
    if (rep) fs.writeFileSync(rep, JSON.stringify(report, null, 1));
  }
}
