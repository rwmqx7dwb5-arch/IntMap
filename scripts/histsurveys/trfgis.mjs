/* ============================================================================
 *  IntMap · HARVESTER — TRF-GIS «Départements (1870–1940)» (Victor Gay, TSE-IAST)
 *  the départements of metropolitan France, one shapefile per year from 1870 to 1940.
 * ----------------------------------------------------------------------------
 *  UPSTREAM (read 2026-12-02)
 *    dataset  https://doi.org/10.7910/DVN/ULQYM5  (Harvard Dataverse, version 2.4, released 2022-01-15)
 *    API      https://dataverse.harvard.edu/api/datasets/:persistentId/?persistentId=doi:10.7910/DVN/ULQYM5
 *    files    DEPARTEMENTS_<YYYY>.zip (polygons, one per year 1870–1940) and COG_DEPARTEMENTS_<YYYY>.txt
 *             (the year's nomenclature: code, name in capitals, PROPER name with accents, chef-lieu).
 *             The LIMITES_ files are the same lines as vectors and are not read.
 *    CRS      RGF93 Lambert-93 (the .prj says so; harvest() refuses any other) → WGS84 with proj4.
 *    paper    Gay, Victor. 2021. «Mapping the Third Republic. A Geographic Information System of France
 *             (1870–1940)». Historical Methods 54(4).
 *
 *  LICENCE EVIDENCE (Dataverse API latestVersion.termsOfUse and README_DEPARTEMENTS.txt, 2026-12-02)
 *    termsOfUse «Attribution 4.0 International (CC BY 4.0)»; the README: «This work is under the following license: Attribution 4.0
 *    International (CC BY 4.0) … Adapt — remix, transform, and build upon the material for any purpose,
 *    even commercially.» fetchRaw() records the terms it read, and harvest() refuses to run
 *    if the record it was fetched under no longer says CC BY 4.0.
 *
 *  WHAT UPSTREAM STATES (and what this module does not add)
 *    · ONE OUTLINE PER DÉPARTEMENT PER YEAR. There is no day: a file is «the départements in year Y».
 *      Each row is therefore Y-01-01 → (Y+1)-01-01 at YEAR precision, and the builder's collapse()
 *      joins the years whose outline is byte-identical into one span. Measured 2026-12-02: the series
 *      has three layouts — 1870 (89 départements, Meurthe, Moselle, Bas-Rhin and Haut-Rhin French),
 *      1871–1918 (87: Meurthe-et-Moselle and the Territoire de Belfort after the Treaty of Frankfurt,
 *      10 May 1871) and 1919–1940 (90: Moselle, Bas-Rhin and Haut-Rhin restored).
 *    · THE SERIES' OWN EDGES ARE NOT EVENTS. 1870 is where the publisher starts, not when a département
 *      was created (they date from 1790); 1940 is where it stops, not when one ended. So a span that
 *      touches either edge carries startDerived / endDerived with the reason, and the popup never says
 *      a département began in 1870 or ended in 1941.
 *    · A span whose end is a change inside the series is the publisher's statement by absence: the
 *      next year's file draws a different outline. Year precision says exactly that much.
 *    · Every row is a département of the French state (sovereign FRA); the series is metropolitan
 *      France only. Names are the publisher's proper names (dep_name_prop, ISO-8859-1 in the files).
 *
 *  Usage:  node scripts/histsurveys/trfgis.mjs --fetch      (network; fills the cache)
 *          node scripts/histsurveys/trfgis.mjs --summary    (cache only)
 * ==========================================================================*/
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import proj4 from 'proj4';
import { zipEntries, shapefileParts, readShp, readDbf } from '../lib/elections-geo.mjs';

const DOI = 'doi:10.7910/DVN/ULQYM5';
const API = `https://dataverse.harvard.edu/api/datasets/:persistentId/?persistentId=${DOI}`;
const FILE = (id) => `https://dataverse.harvard.edu/api/access/datafile/${id}`;

export const SOURCE = {
  key: 'trfgis',
  publisher: 'Victor Gay, TRF-GIS (Toulouse School of Economics and IAST)',
  title: 'TRF-GIS Départements (1870–1940)',
  url: 'https://doi.org/10.7910/DVN/ULQYM5',
  download: API,
  licence: 'CC BY 4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
  licenceStatedAt: API,
  retrievedAt: '2026-12-02',   /* the day the files were read (.agents/rules/data-licence-policy.md §2-1) */
  citation: 'Gay, Victor. 2021. «TRF-GIS Départements (1870–1940)». Harvard Dataverse, https://doi.org/10.7910/DVN/ULQYM5, CC BY 4.0. '
    + 'Companion paper: Gay, Victor. 2021. «Mapping the Third Republic. A Geographic Information System of France (1870–1940)». Historical Methods. '
    + 'IntMap reprojects the outlines from Lambert-93 to WGS84, joins identical consecutive years into one span, and simplifies them for the overview.',
};

const CACHE = path.join(os.tmpdir(), 'intmap-histsurveys-cache', 'trfgis');
const META = path.join(CACHE, 'dataset.json');
/* the publisher's coverage, read from the file names at fetch time and recorded in META */
const shpName = (y) => `DEPARTEMENTS_${y}.zip`;
const cogName = (y) => `COG_DEPARTEMENTS_${y}.txt`;

async function getBuf(url) {
  let last;
  for (let i = 0; i < 2; i++) {            /* retry only after an observed failure */
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(180000) });
      if (!r.ok) throw new Error(`HTTP ${r.status} for ${url}`);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) { last = e; await new Promise((res) => setTimeout(res, 3000 * (i + 1))); }
  }
  throw last;
}

export async function fetchRaw() {
  if (fs.existsSync(META)) {
    const m = JSON.parse(fs.readFileSync(META, 'utf8'));
    if (m.years && m.years.every((y) => fs.existsSync(path.join(CACHE, shpName(y))) && fs.existsSync(path.join(CACHE, cogName(y))))) return CACHE;
  }
  fs.mkdirSync(CACHE, { recursive: true });
  const meta = JSON.parse((await getBuf(API)).toString('utf8'));
  const v = meta.data.latestVersion;
  const files = new Map(v.files.map((f) => [f.label, f.dataFile]));
  /* the years are what the publisher ships, not a range typed here */
  const years = [...files.keys()].map((l) => /^DEPARTEMENTS_(\d{4})\.zip$/.exec(l)).filter(Boolean).map((m) => +m[1]).sort((a, b) => a - b);
  if (!years.length) throw new Error('trfgis: no DEPARTEMENTS_<YYYY>.zip in ' + API);
  for (const y of years) {
    for (const label of [shpName(y), cogName(y)]) {
      const df = files.get(label);
      if (!df) throw new Error(`trfgis: ${label} missing from the dataset`);
      const out = path.join(CACHE, label);
      if (fs.existsSync(out)) continue;
      const buf = await getBuf(FILE(df.id));
      /* Dataverse serves .tab-ingested files re-encoded; the .zip and .txt are the originals. The checksum
         the record declares is of the original upload — check it whenever the record carries one. */
      const ck = df.checksum, alg = (ck?.type || '').toLowerCase().replace('-', '');
      if (ck && ['md5', 'sha1', 'sha256'].includes(alg) && crypto.createHash(alg).update(buf).digest('hex') !== ck.value) {
        throw new Error(`trfgis: ${ck.type} of ${label} does not match the dataset record`);
      }
      fs.writeFileSync(out + '.part', buf); fs.renameSync(out + '.part', out);
    }
  }
  fs.writeFileSync(META, JSON.stringify({
    fetched: new Date().toISOString().slice(0, 10), version: `${v.versionNumber}.${v.versionMinorNumber}`,
    termsOfUse: v.termsOfUse || null, licence: v.license?.name || null, years,
  }));
  return CACHE;
}

/* RGF93 / Lambert-93 (IGNF:LAMB93 = EPSG:2154), as the publisher's .qmd states it */
const LAMB93 = '+proj=lcc +lat_0=46.5 +lon_0=3 +lat_1=44 +lat_2=49 +x_0=700000 +y_0=6600000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs';
const toWgs = proj4(LAMB93, 'EPSG:4326');
const r5 = (n) => Math.round(n * 1e5) / 1e5;
function ringClean(ring) {
  const out = [];
  for (const c of ring) {
    const [x, y] = toWgs.forward([c[0], c[1]]);
    const p = [r5(x), r5(y)]; const q = out[out.length - 1];
    if (!q || q[0] !== p[0] || q[1] !== p[1]) out.push(p);
  }
  if (out.length && (out[0][0] !== out[out.length - 1][0] || out[0][1] !== out[out.length - 1][1])) out.push(out[0].slice());
  return out.length >= 4 ? out : null;
}
function toMulti(g) {
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  return polys.map((poly) => poly.map(ringClean)).filter((poly) => poly[0]).map((poly) => poly.filter(Boolean));
}

/* the year's nomenclature: code → proper name (the files are ISO-8859-1) */
function nomenclature(y) {
  const text = fs.readFileSync(path.join(CACHE, cogName(y))).toString('latin1');
  const [head, ...lines] = text.split(/\r?\n/).filter(Boolean);
  const cols = head.split(',');
  const iDep = cols.indexOf('dep'), iProp = cols.indexOf('dep_name_prop'), iCap = cols.indexOf('dep_name');
  if (iDep < 0 || iProp < 0) throw new Error(`trfgis: ${cogName(y)} has no dep / dep_name_prop column`);
  const m = new Map();
  for (const l of lines) { const c = l.split(','); m.set(+c[iDep], { prop: c[iProp], cap: c[iCap] }); }
  return m;
}

const iso = (y) => `${y}-01-01`;

export async function harvest() {
  if (!fs.existsSync(META)) throw new Error('trfgis cache missing — run with --fetch first');
  const meta = JSON.parse(fs.readFileSync(META, 'utf8'));
  if (!/Attribution 4\.0 International \(CC BY 4\.0\)/.test(meta.termsOfUse || '')) {
    throw new Error('trfgis: the dataset record read at fetch time no longer says CC BY 4.0 — re-read the licence before using the data');
  }
  const years = meta.years, first = years[0], last = years[years.length - 1];
  for (let i = 1; i < years.length; i++) if (years[i] !== years[i - 1] + 1) throw new Error(`trfgis: the annual series has a hole before ${years[i]}`);
  const units = [], dropped = [];
  for (const y of years) {
    const p = shapefileParts(zipEntries(fs.readFileSync(path.join(CACHE, shpName(y)))), '');
    if (!p.shp || !p.dbf) throw new Error(`trfgis ${y}: .shp/.dbf not found`);
    const prj = p.prj ? p.prj.toString('latin1') : '';
    if (!/Lambert_93/i.test(prj) || !/RGF/i.test(prj)) throw new Error(`trfgis ${y}: .prj is not RGF93 Lambert-93: ` + prj.slice(0, 120));
    const enc = p.cpg ? p.cpg.toString('latin1').trim().toLowerCase().replace('-', '') : 'utf8';
    const rows = readDbf(p.dbf, enc === 'utf8' ? 'utf8' : 'latin1');
    const geoms = readShp(p.shp);
    if (geoms.length !== rows.length) throw new Error(`trfgis ${y}: shp/dbf disagree`);
    const nom = nomenclature(y);
    if (nom.size !== rows.length) throw new Error(`trfgis ${y}: the nomenclature lists ${nom.size} départements, the shapefile ${rows.length}`);
    rows.forEach((r, i) => {
      const code = +r.dep_id, n = nom.get(code);
      const id = `trfgis:${String(code).padStart(2, '0')}:${y}`;
      if (!n) { dropped.push({ id, name: r.dep_name, reason: 'code absent from the year\'s nomenclature' }); return; }
      if (n.cap !== r.dep_name) { dropped.push({ id, name: r.dep_name, reason: 'shapefile and nomenclature name disagree' }); return; }
      const coords = geoms[i] ? toMulti(geoms[i]) : [];
      if (!coords.length) { dropped.push({ id, name: n.prop, reason: 'no usable polygon geometry' }); return; }
      units.push({
        id, name: n.prop, names: { fr: n.prop },
        start: iso(y), startPrecision: 'year',
        ...(y === first ? { startDerived: true, startBasis: `the publisher's annual series begins with ${first}; the département is older` } : {}),
        end: iso(y + 1), endPrecision: 'year',
        ...(y === last ? { endDerived: true, endBasis: `the publisher's annual series ends with ${last}; this is not a statement that the département ceased` } : {}),
        sovereign: 'FRA', kind: 'département', coords: { type: 'MultiPolygon', coordinates: coords },
        code: String(code).padStart(2, '0'),
      });
    });
  }
  return { source: SOURCE, units, dropped };
}

/* every row is a département — the first-level division of metropolitan France in 1870–1940 */
export function admits() { return true; }

/* ── CLI ── */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.includes('--fetch')) console.log('cached:', await fetchRaw());
  if (args.includes('--summary')) {
    const { units, dropped } = await harvest();
    const byYear = new Map(); for (const u of units) { const y = u.start.slice(0, 4); byYear.set(y, (byYear.get(y) || 0) + 1); }
    const layouts = []; let prev = null;
    for (const [y, n] of byYear) { const names = units.filter((u) => u.start.startsWith(y)).map((u) => u.name + JSON.stringify(u.coords)).sort().join('|'); if (names !== prev) layouts.push(`${y}: ${n}`); prev = names; }
    console.log('rows:', units.length, ' dropped:', dropped.length, JSON.stringify(dropped.slice(0, 5)));
    console.log('layouts (first year: départements):', layouts.join(' · '));
    const bb = [180, 90, -180, -90];
    for (const u of units) for (const p of u.coords.coordinates) for (const [x, y] of p[0]) { bb[0] = Math.min(bb[0], x); bb[1] = Math.min(bb[1], y); bb[2] = Math.max(bb[2], x); bb[3] = Math.max(bb[3], y); }
    console.log('extent:', bb.join(', '));
  }
}
