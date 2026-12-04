/* ==========================================================================
 * scripts/histrecon/sample-points.mjs   (hist-reconstruction · the lattice sample, by scanline)
 *
 * The same points scripts/build-hist-admin-fill.mjs `samplePoints` returns — the cells of a GRID lattice over the
 * unit's box whose centres lie inside it, capped to MAX_SAMPLE by an even stride, else the unit's own vertices —
 * decided by ONE even-odd scanline pass over the same accumulated lattice instead of one ray cast per cell.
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
    /* ⚠ (hist-region-mena-turkey, 2026-12-04) THE ROW AND THE COLUMN ARE THE ACCUMULATED xs[i] / ys[j], AND THE
       CROSSING IS inRing's OWN EXPRESSION. The first version asked js/hist-knowledge.js `scan`, which puts a row
       at y0 + (j + 0.5)·R and a crossing into a column by ceil/floor of (x − x0)/R − 0.5. Those are the lattice
       in exact arithmetic but not in floats: Atsinanana (Madagascar, 2009) has a vertical edge at x = 48.529 and
       the accumulated column centre is 48.52900000000001 — inRing says outside, the index arithmetic said inside
       of the neighbouring span, and two cells differed (191 vs 189). A cell is inside a pair of crossings
       [c0, c1) exactly when inRing's ray from it crosses an odd number of edges: c0 <= x < c1. */
    const inside = new Uint8Array(xs.length * ys.length);
    const NYc = ys.length, y0 = ys[0];
    for (const p of polys) {
      const mask = new Uint8Array(xs.length * ys.length);
      const rows = new Array(NYc);
      for (const r of p) for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
        const xi = r[a][0], yi = r[a][1], xj = r[b][0], yj = r[b][1];
        if (yi === yj) continue;
        const lo = Math.min(yi, yj), hi = Math.max(yi, yj);
        const ja = Math.max(0, Math.floor((lo - y0) / GRID) - 1), jb = Math.min(NYc - 1, Math.ceil((hi - y0) / GRID) + 1);
        for (let j = ja; j <= jb; j++) {
          const y = ys[j];
          if ((yi > y) === (yj > y)) continue;
          (rows[j] || (rows[j] = [])).push((xj - xi) * (y - yi) / (yj - yi) + xi);
        }
      }
      for (let j = 0; j < NYc; j++) {
        const cs = rows[j]; if (!cs || cs.length < 2) continue;
        cs.sort((u, v) => u - v);
        for (let k = 0; k + 1 < cs.length; k += 2) {
          let i = lowerBound(xs, cs[k]);
          for (; i < xs.length && xs[i] < cs[k + 1]; i++) mask[i * NYc + j] = 1;
        }
      }
      for (let k = 0; k < mask.length; k++) if (mask[k]) inside[k] = 1;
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

/* the first index whose value is >= v (xs is increasing) */
function lowerBound(xs, v) {
  let lo = 0, hi = xs.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (xs[m] < v) lo = m + 1; else hi = m; }
  return lo;
}
