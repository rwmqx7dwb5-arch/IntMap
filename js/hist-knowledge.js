/* ============================================================================
 *  hist-knowledge.js — WHAT THE MAP KNOWS, DRAWN ON THE MAP  (hist-coverage)
 * ----------------------------------------------------------------------------
 *  「Every year of the world, on one map」 is the product's first promise, and the record
 *  under it is uneven: measured 2026-10-03 with scripts/hist-fidelity.mjs, the share of the
 *  land inside a polity that carries a first-level subdivision is 0.0% in 500 BC, 1.1% in
 *  1000, 4.9% in 1500, 25.4% in 1800, 47.5% in 1900 and 64.6% in 2019. In 1900, 82 polities
 *  carry none and 29 carry some.
 *
 *  ⚠⚠⚠ WHAT THE READER SAW OF THAT WAS NOTHING. A polity with no subdivision line looks
 *  exactly like a polity that had no subdivisions — the empty ground reads as calm, as
 *  settled, as «nothing to say here». The only place the map admitted the gap was a tooltip
 *  on the layer row. A gap that is invisible is a claim (CONSTITUTION「偽物・ハリボテ禁止」).
 *  ⇒ The ground the record is silent about is drawn AS SILENCE: hatched, and named.
 *
 * The world measure counts overlapping land once. The drawable question is
 * local: which part of this particular shape has no active subdivision record?
 * A record under an overlapping shape answers that question for both shapes.
 *
 *  ══ THE MEASURE ═══════════════════════════════════════════════════════════════
 *  A 0.25° grid. The denominator is the land the map itself puts inside a polity that year
 *  (the cell's centre lies inside the polity), the numerator the part of it a first-level
 *  unit in force covers. A cell belongs to the LAST polity drawn over it — the order the
 *  records list them in — which is how the gate has always counted, so the recorded numbers
 *  stay comparable. Every cell is also weighted by cos(latitude) (`pctArea`), because a 0.25°
 *  cell at 60° N is half the ground of one at the equator and «被覆は面積で» means ground.
 *  Status of a polity: NONE below 1% of its cells, FULL at 95% and above, PARTIAL between —
 *  the 5% slack is the resolution difference between a polity outline and a subdivision
 *  outline (#R719 measured the same quantity at 20% for a single unit inside a country; a
 *  whole country has far fewer edge cells in proportion).
 *
 * The hatch subtracts the active polygons from each target shape and reports
 * its covered surface area. Only the text anchor is placed on a local grid.
 * ========================================================================== */

import area from '@turf/area';
import booleanPointInPolygon from '@turf/boolean-point-in-polygon';
import { difference as preciseDifference } from '@turf/turf';
import preciseUnion from '@turf/union';
import polygonClipping from 'polygon-clipping';

export const KNOW = Object.freeze({ res: 0.25, fineRes: 0.1, nonePct: 1, fullPct: 95 });

/** the grid's dimensions and its cell centres, for a resolution in degrees */
export function grid(res) {
  const NX = Math.round(360 / res), NY = Math.round(180 / res);
  return { res, NX, NY, latC: (j) => -90 + (j + 0.5) * res, lonC: (i) => -180 + (i + 0.5) * res };
}

/* even-odd scanline fill over a lon/lat window: every ring of a polygon is crossed on the row's own
   latitude, so a hole subtracts itself and no point-in-polygon test is run per cell.
   `win` = { x0, y0, res, NX, NY } — the whole world, or one polity's box. */
/* ⚠ (hist-coverage) EDGE-BUCKETED, BECAUSE THE PAGE RUNS IT NOW. The first form walked every edge of
   every ring once per ROW — rows × vertices — which the gate could afford and a date change in a browser
   cannot: measured in node on 1900 (150 polities, 688 units), 550 ms of a 770 ms pass was this loop.
   Each edge now visits only the rows it crosses. The crossing rule is unchanged — a row's centre `y`
   is crossed by an edge when exactly one end lies at or below it — so every cell is decided exactly as
   before, and the recorded coverage numbers do not move. */
export function scan(win, rings, cb) {
  let minY = 90, maxY = -90;
  for (const r of rings) for (const p of r) { if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1]; }
  const R = win.res;
  const j0 = Math.max(0, Math.floor((minY - win.y0) / R - 0.5)), j1 = Math.min(win.NY - 1, Math.ceil((maxY - win.y0) / R));
  if (j1 < j0) return;
  const rows = new Array(j1 - j0 + 1);
  for (const r of rings) for (let k = 0, n = r.length; k < n; k++) {
    const a = r[k], b = r[(k + 1) % n];
    if (a[1] === b[1]) continue;
    const lo = a[1] < b[1] ? a[1] : b[1], hi = a[1] < b[1] ? b[1] : a[1];
    /* the rows whose centre may lie in [lo, hi), widened by one on each side and then asked exactly */
    const ja = Math.max(j0, Math.floor((lo - win.y0) / R - 0.5)), jb = Math.min(j1, Math.ceil((hi - win.y0) / R - 0.5));
    for (let j = ja; j <= jb; j++) {
      const y = win.y0 + (j + 0.5) * R;
      if ((a[1] <= y) === (b[1] <= y)) continue;
      const xs = rows[j - j0] || (rows[j - j0] = []);
      xs.push(a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
    }
  }
  for (let j = j0; j <= j1; j++) {
    const xs = rows[j - j0];
    if (!xs || xs.length < 2) continue;
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const i0 = Math.ceil((xs[k] - win.x0) / R - 0.5), i1 = Math.floor((xs[k + 1] - win.x0) / R - 0.5);
      if (i1 < 0 || i0 > win.NX - 1) continue;
      cb(j, Math.max(0, i0), Math.min(win.NX - 1, i1));
    }
  }
}

/** a GeoJSON geometry → polygons of rings (the shape every function here takes) */
export function polysOf(geom) {
  if (!geom) return [];
  if (geom.type === 'Polygon') return [geom.coordinates];
  if (geom.type === 'MultiPolygon') return geom.coordinates;
  return [];
}
function bboxOf(polys) {
  const b = [180, 90, -180, -90];
  for (const poly of polys) for (const p of (poly[0] || [])) {
    if (p[0] < b[0]) b[0] = p[0]; if (p[1] < b[1]) b[1] = p[1]; if (p[0] > b[2]) b[2] = p[0]; if (p[1] > b[3]) b[3] = p[1];
  }
  return b;
}
export function status(pct) { return pct < KNOW.nonePct ? 'none' : pct < KNOW.fullPct ? 'partial' : 'full'; }

/* the coarse pass is held between calls: a date change on the page re-runs it, and a fresh 1M-cell
   pair of arrays per date change is garbage the reader pays for in jank */
const _buf = new Map();
function buffers(G) {
  let b = _buf.get(G.res);
  if (!b) { b = { cid: new Int32Array(G.NX * G.NY), cov: new Uint8Array(G.NX * G.NY) }; _buf.set(G.res, b); }
  b.cid.fill(-1); b.cov.fill(0);
  return b;
}

/**
 * The measure. `polities` = [{ nm, polys }], `units` = [{ polys }] (polys = polygons of rings).
 * Returns the world share, per-polity rows in descending size, and the per-cell arrays
 * used by the audit (valid until the next call at the same resolution).
 */
export function measure(polities, units, res = KNOW.res) {
  const G = grid(res), win = { x0: -180, y0: -90, res, NX: G.NX, NY: G.NY };
  const { cid, cov } = buffers(G);
  polities.forEach((c, ix) => {
    for (const poly of c.polys) scan(win, poly, (j, i0, i1) => { const base = j * G.NX; for (let i = i0; i <= i1; i++) cid[base + i] = ix; });
  });
  for (const u of units) for (const poly of u.polys) scan(win, poly, (j, i0, i1) => { const base = j * G.NX; for (let i = i0; i <= i1; i++) cov[base + i] = 1; });
  const tot = new Float64Array(polities.length), hit = new Float64Array(polities.length);
  const at = new Float64Array(polities.length), ah = new Float64Array(polities.length);
  let T = 0, H = 0, TA = 0, HA = 0;
  for (let j = 0; j < G.NY; j++) {
    const w = Math.cos(G.latC(j) * Math.PI / 180), base = j * G.NX;
    for (let i = 0; i < G.NX; i++) {
      const c = cid[base + i]; if (c < 0) continue;
      T++; TA += w; tot[c]++; at[c] += w;
      if (cov[base + i]) { H++; HA += w; hit[c]++; ah[c] += w; }
    }
  }
  const per = [];
  for (let c = 0; c < polities.length; c++) if (tot[c]) per.push({ ix: c, nm: polities[c].nm, cells: tot[c], hit: hit[c], pct: 100 * hit[c] / tot[c], pctArea: 100 * ah[c] / at[c] });
  per.sort((a, b) => b.cells - a.cells);
  return { res, pct: T ? 100 * H / T : 0, pctArea: TA ? 100 * HA / TA : 0, units: units.length, polities: per.length,
    zero: per.filter((p) => status(p.pct) === 'none').length,
    partial: per.filter((p) => status(p.pct) === 'partial').length,
    full: per.filter((p) => status(p.pct) === 'full').length, per,
    /* the per-cell arrays themselves (which polity, covered or not) — valid until the next call at this
       resolution; scripts/hist-fidelity.mjs reads them to say what lies under a hole */
    cells: { cid, cov, NX: G.NX, NY: G.NY } };
}

const overlaps = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
const multi = coordinates => ({ type: 'MultiPolygon', coordinates });

function subtractKnown(polys, records) {
  const cuts = records.map(record => record.polygon);
  try {
    const land = polygonClipping.union(polys);
    let missing;
    try { missing = polygonClipping.difference(land, ...cuts); }
    catch (_) { missing = polygonClipping.difference(land, polygonClipping.union(...cuts)); }
    return { land, missing };
  } catch (_) {
    // Coincident and nearly collinear historic edges can defeat the floating
    // point sweep. Repeat the same operation with Turf's decimal clipper.
    const feature = geometry => ({ type: 'Feature', properties: {}, geometry });
    const collection = features => ({ type: 'FeatureCollection', features });
    const subject = feature(multi(polys));
    const land = preciseUnion(collection([subject, subject]));
    if (!land) return { land: [], missing: [] };
    const cut = preciseDifference(collection([land, ...records.map(record =>
      feature({ type: 'Polygon', coordinates: record.polygon }))]));
    return { land: polysOf(land.geometry), missing: polysOf(cut?.geometry) };
  }
}


/** Place a label strictly inside the actual missing surface. */
function gapLabel(polygons, resolution) {
  let longest = 0, bestOffset = Infinity, label = null;
  for (const polygon of polygons) {
    const [x0, y0, east, north] = bboxOf([polygon]);
    const width = east - x0, height = north - y0;
    if (width < longest || height <= 0) continue;
    const res = Math.max(height / 128, Math.min(width / 8, height / 8, resolution));
    const win = { x0, y0, res, NX: Math.ceil(width / res), NY: Math.ceil(height / res) };
    const geometry = { type: 'Polygon', coordinates: polygon };
    scan(win, polygon, (row, first, last) => {
      const span = (last - first + 1) * res;
      const y = y0 + (row + 0.5) * res;
      const offset = Math.abs(y - (y0 + north) / 2) / height;
      if (span < longest || (span === longest && offset >= bestOffset)) return;
      const point = [x0 + (first + last + 1) * res / 2, y];
      if (booleanPointInPolygon(point, geometry, { ignoreBoundary: true })) {
        longest = span;
        bestOffset = offset;
        label = point;
      }
    });
  }
  return label;
}

/**
 * Exact missing ground for each displayed target. The percentage is the
 * covered share of that target's area, even where multiple targets overlap.
 * The separately returned world measure retains exclusive cell ownership.
 */
export function unknownGround(polities, units, opts = {}) {
  const m = measure(polities, units, opts.res || KNOW.res);
  const resolution = opts.fineRes || KNOW.fineRes;
  const records = units.flatMap(unit => unit.polys.map(polygon => ({ polygon, box: bboxOf([polygon]) })));
  const areas = [], labels = [];
  for (const pol of polities) {
    if (!pol.polys.length) continue;
    const boxes = pol.polys.map(polygon => bboxOf([polygon]));
    const covered = records.filter(record => boxes.some(box => overlaps(box, record.box)));
    let missing = pol.polys, fraction = 0;
    if (covered.length) {
      const result = subtractKnown(pol.polys, covered);
      missing = result.missing;
      if (!missing.length) continue;
      const total = area(multi(result.land));
      if (total > 0) fraction = Math.min(1, Math.max(0, 1 - area(multi(missing)) / total));
    }
    const kind = fraction > Number.EPSILON ? 'partial' : 'none';
    const percent = fraction * 100;
    const edge = Math.min(percent, 100 - percent);
    const decimals = edge > 0 && edge < 0.05 ? 1 - Math.floor(Math.log10(edge)) : 1;
    const pct = Number(percent.toFixed(decimals));
    const properties = { kind, nm: pol.nm || '', pct };
    areas.push({ type: 'Feature', geometry: multi(missing), properties });
    const label = gapLabel(missing, resolution);
    if (label) labels.push({ type: 'Feature', geometry: { type: 'Point', coordinates: label }, properties });
  }
  return { measure: m, areas: { type: 'FeatureCollection', features: areas }, labels: { type: 'FeatureCollection', features: labels } };
}
