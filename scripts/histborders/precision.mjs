/* Re-cut geometry without re-deciding an identity, label, date or coverage window. */
export const geometryOf = (data, feature) => feature[8].map(poly => poly.map(i => data.rings[i]));
export const identityOf = feature => JSON.stringify(feature.slice(0, 8));

export function previousPrecision(data, tolerance, decimals) {
  const p = data?.precision;
  return {
    tolerance: Number.isFinite(p?.targetTolerance) && p.targetTolerance >= 0 ? p.targetTolerance : tolerance,
    decimals: Number.isInteger(p?.decimals) && p.decimals >= 0 ? p.decimals : decimals,
  };
}

/* ══ (hist-line-precision) THE SAME OUTLINE AT A COARSER PRECISION ══════════════════════════════════════════
   A row whose shipped geometry equals neither the old build nor the new one may still be the very shape the new
   build cuts, only cut coarser: that is what a corrected-then-re-cut record looks like when the correction (a
   reviewed ledger, re-applied on every build) is applied on BOTH sides. Measured 2026-12-02 on data/cshapes.js:
   the Ottoman Empire 1886-1920 (7 rows), Khiva 1886-1920 and Russia 1920 kept 155 rings at the legacy 0.008° /
   3 decimals although every vertex lay within 1 km of the reviewed source cut — only because exact equality
   was the test. A corrected shape is a DIFFERENT shape: the hand-made German rows of #R145/#R146 lie up to
   34 km away and fail this by four orders of magnitude.
   Ring for ring, in order: every vertex of each side lies within `within` degrees (planar, the units the
   simplifier works in) of the other side's ring. `within` is the old cut's own bound — its tolerance plus half a
   rounding cell on the diagonal — so it can admit nothing the old cut could not have produced from the new one. */
const segDeg = (p, a, b) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
  const t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};
/* every vertex of A within `within` of an edge of B (B closed); a bounding-box prune keeps it near linear */
const ringWithin = (A, B, within) => {
  const n = B.length;
  for (const p of A) {
    let ok = false;
    for (let i = 0; i < n && !ok; i++) { const a = B[i], b = B[(i + 1) % n];
      if (p[0] < Math.min(a[0], b[0]) - within || p[0] > Math.max(a[0], b[0]) + within
        || p[1] < Math.min(a[1], b[1]) - within || p[1] > Math.max(a[1], b[1]) + within) continue;
      ok = segDeg(p, a, b) <= within; }
    if (!ok) return false;
  }
  return true;
};
export function sameOutlineWithin(a, b, within) {
  if (!(within > 0) || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].length !== b[i].length) return false;
    for (let j = 0; j < a[i].length; j++) if (!ringWithin(a[i][j], b[i][j], within) || !ringWithin(b[i][j], a[i][j], within)) return false;
  }
  return true;
}
/* the farthest a cut at (tolerance, decimals) can put a vertex from the line it was cut from, in degrees */
export const cutBound = (tolerance, decimals) => tolerance + 0.5 * 10 ** -decimals * Math.SQRT2;

export const generatedPrecision = (targetTolerance, decimals, count) => ({
  targetTolerance, decimals, refined: count, retained: 0,
  semantics: 'build target; every record generated from source at this precision; no retained corrections',
});

export function repoolGeometry(data, replacement) {
  const rings = [], pool = new Map();
  let refined = 0, retained = 0;
  const put = ring => {
    const key = JSON.stringify(ring);
    if (!pool.has(key)) { pool.set(key, rings.length); rings.push(ring); }
    return pool.get(key);
  };
  const feats = data.feats.map((feature, index) => {
    const next = replacement(feature, index);
    const before = geometryOf(data, feature);
    const ringCount = polys => polys.reduce((n,p) => n + p.length, 0);
    const polys = next && next.length >= before.length && ringCount(next) >= ringCount(before)
      && ringCount(next) - next.length >= ringCount(before) - before.length
      && next.every(p => p.length && p.every(r => r.length >= 4))
      ? (refined++, next) : (retained++, before);
    const row = feature.slice();
    row[8] = polys.map(poly => poly.map(put));
    return row;
  });
  return { data: { ...data, rings, feats }, refined, retained };
}
