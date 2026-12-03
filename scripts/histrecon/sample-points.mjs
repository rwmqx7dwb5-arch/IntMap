/* ==========================================================================
 * scripts/histrecon/sample-points.mjs   (hist-reconstruction · the lattice sample, by scanline)
 *
 * The same points scripts/build-hist-admin-fill.mjs `samplePoints` returns — the cells of a GRID lattice over the
 * unit's box whose centres lie inside it, capped to MAX_SAMPLE by an even stride, else the unit's own vertices —
 * decided by ONE scanline pass per ring (ringMask below) instead of one ray cast per cell.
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
    const NXs = xs.length;
    const inside = new Uint8Array(NXs * ys.length);
    for (const poly of polys) {
      const outer = ringMask(poly[0], xs, ys, mny);
      for (let k = 1; k < poly.length; k++) {
        const hole = ringMask(poly[k], xs, ys, mny);
        for (let m = 0; m < outer.length; m++) if (hole[m]) outer[m] = 0;
      }
      for (let m = 0; m < outer.length; m++) if (outer[m]) inside[m] = 1;
    }
    for (let i = 0; i < NXs; i++) for (let j = 0; j < ys.length; j++) if (inside[j * NXs + i]) out.push([xs[i], ys[j], i, j]);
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

/* one ring's even-odd answer for every lattice cell, by the SAME predicate as build-hist-admin-fill.mjs inRing:
   an edge crosses the row at y when (yi > y) !== (yj > y), at xint = (xj - xi) * (y - yi) / (yj - yi) + xi, and a
   cell centre x is counted against every crossing with x < xint. Rows are the accumulated ys (not y0 + (j+.5)·res),
   holes are subtracted per polygon as inPolys does (not folded into one even-odd count). Cells are j-major. */
function ringMask(r, xs, ys, mny) {
  const NX = xs.length, NY = ys.length, mask = new Uint8Array(NX * NY), rows = new Array(NY);
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const xi = r[i][0], yi = r[i][1], xj = r[j][0], yj = r[j][1];
    if (yi === yj) continue;
    const lo = yi < yj ? yi : yj, hi = yi < yj ? yj : yi;
    const ja = Math.max(0, Math.floor((lo - mny) / GRID - 0.5) - 2), jb = Math.min(NY - 1, Math.ceil((hi - mny) / GRID - 0.5) + 2);
    for (let q = ja; q <= jb; q++) {
      const y = ys[q];
      if ((yi > y) === (yj > y)) continue;
      (rows[q] || (rows[q] = [])).push((xj - xi) * (y - yi) / (yj - yi) + xi);
    }
  }
  for (let q = 0; q < NY; q++) {
    const xc = rows[q];
    if (!xc) continue;
    xc.sort((u, v) => u - v);
    /* crossings strictly right of x: walk the cells left to right, dropping crossings at or left of x */
    let k = 0;
    for (let i = 0; i < NX; i++) {
      while (k < xc.length && !(xs[i] < xc[k])) k++;
      if ((xc.length - k) & 1) mask[q * NX + i] = 1;
    }
  }
  return mask;
}
