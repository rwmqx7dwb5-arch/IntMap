/* ==========================================================================
 * scripts/histrecon/sample-points.mjs   (hist-reconstruction · the lattice sample, by scanline)
 *
 * The same points scripts/build-hist-admin-fill.mjs `samplePoints` returns — the cells of a GRID lattice over the
 * unit's box whose centres lie inside it, capped to MAX_SAMPLE by an even stride, else the unit's own vertices —
 * decided by ONE even-odd pass per lattice row (the crossings of each ring, sorted once) instead of one ray cast per cell.
 *
 * WHY: MEASURED 2026-10-06 (hist-recon-expand) — a full reconstruction build ran past two hours. Indonesia alone
 * spent 218 s of 295 s in samplePoints → inPolys: regencies of tens of thousands of vertices, every lattice cell of
 * their box ray-cast against every ring. The scanline visits each edge once per row it crosses.
 *
 * ⚠ IT MUST RETURN THE SAME POINTS, IN THE SAME ORDER — the cap is a stride over the list, and tests 3 and 4 read
 *   shares off it. The crossing rule is the same (an edge crosses a row's centre when exactly one end lies at or
 *   below it; a cell is inside between pairs of crossings), the cells are walked x-major as samplePoints walks
 *   them, and the x/y of each point are accumulated the same way. A point exactly on an edge could in principle be
 *   decided differently; tests/hist-recon-expand-checks.test.mjs compares the two on real units and requires
 *   identity. The fill keeps its own function (its rows are not rebuilt by this change).
 * ========================================================================== */
import { GRID, MAX_SAMPLE } from '../build-hist-admin-fill.mjs';

/* ⚠ (hist-region-americas) THE ROW IS DECIDED WITH THE FILL'S OWN ARITHMETIC, NOT js/hist-knowledge.js `scan`.
   MEASURED 2026-12-04 on the shipped data/hist-admin-recon.js: 4 of 3,639 rows came back different from
   samplePoints (RUE:Irkutsk@1851 twice, UGA:Lira@1997 60 vs 61 points, MDG:Atsinanana@2009 191 vs 189). `scan`
   places a row at y0 + (j + 0.5)·res and a cell boundary at ceil((x − x0)/res − 0.5), while samplePoints walks
   ACCUMULATED centres (x += GRID) and asks inRing's strict `x < crossing`; a centre within rounding of an edge
   fell on different sides. The test sampled every ⌊n/400⌋-th row, so which rows it saw depended on how many
   rows the bundle had — main passed by not landing on them. So each row here is asked at the same accumulated
   y, each edge crosses by the same predicate ((yi > y) !== (yj > y)) and at the same expression
   ((xj − xi)·(y − yi)/(yj − yi) + xi, with j the previous vertex), and a cell is inside a ring when an odd
   number of crossings lie strictly to its right — inRing's count, sorted once per row instead of per cell. */
function rowCrossings(r, y) {
  const out = [];
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const xi = r[i][0], yi = r[i][1], xj = r[j][0], yj = r[j][1];
    if ((yi > y) !== (yj > y)) out.push((xj - xi) * (y - yi) / (yj - yi) + xi);
  }
  return out.sort((a, b) => a - b);
}
/* how many of the sorted crossings lie strictly right of x (inRing toggles on x < crossing) */
function rightOf(cs, x) { let lo = 0, hi = cs.length; while (lo < hi) { const m = (lo + hi) >> 1; if (cs[m] > x) hi = m; else lo = m + 1; } return cs.length - lo; }

export function samplePointsFast(polys) {
  const rings = polys.map((p) => p[0]);
  let mnx = Infinity, mny = Infinity, mxx = -Infinity, mxy = -Infinity;
  for (const r of rings) for (const p of r) { if (p[0] < mnx) mnx = p[0]; if (p[0] > mxx) mxx = p[0]; if (p[1] < mny) mny = p[1]; if (p[1] > mxy) mxy = p[1]; }
  /* the lattice exactly as samplePoints walks it (accumulated, not multiplied) */
  const xs = []; for (let x = mnx + GRID / 2; x <= mxx; x += GRID) xs.push(x);
  const ys = []; for (let y = mny + GRID / 2; y <= mxy; y += GRID) ys.push(y);
  const NX = Math.max(1, xs.length), NY = Math.max(1, ys.length);
  let out = [];
  if (xs.length && ys.length) {
    const inside = new Uint8Array(xs.length * ys.length);
    const pb = polys.map((p) => { let a = Infinity, b = -Infinity; for (const q of p[0]) { if (q[1] < a) a = q[1]; if (q[1] > b) b = q[1]; } return [a, b]; });
    for (let j = 0; j < ys.length; j++) {
      const y = ys[j];
      for (let k = 0; k < polys.length; k++) {
        if (y < pb[k][0] || y > pb[k][1]) continue;
        const poly = polys[k], outer = rowCrossings(poly[0], y);
        if (!outer.length) continue;
        const holes = poly.slice(1).map((h) => rowCrossings(h, y)).filter((h) => h.length);
        for (let i = 0; i < xs.length; i++) {
          if (inside[i * ys.length + j] || !(rightOf(outer, xs[i]) & 1)) continue;
          if (holes.some((h) => rightOf(h, xs[i]) & 1)) continue;
          inside[i * ys.length + j] = 1;
        }
      }
    }
    for (let i = 0; i < xs.length; i++) for (let j = 0; j < ys.length; j++) if (inside[i * ys.length + j]) out.push([xs[i], ys[j], i, j]);
  }
  const win = { x0: mnx, y0: mny, res: GRID, NX, NY };
  let vertex = false;
  if (!out.length) { for (const r of rings) for (const p of r) out.push([p[0], p[1], -1, -1]); vertex = true; }
  if (out.length > MAX_SAMPLE) {
    const step = out.length / MAX_SAMPLE, cut = [];
    for (let i = 0; i < MAX_SAMPLE; i++) cut.push(out[Math.floor(i * step)]);
    out = cut;
  }
  out.win = win;
  if (vertex) out.vertex = true;
  return out;
}
