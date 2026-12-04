import fs from 'node:fs';
const S = process.argv[2];
const v = JSON.parse(fs.readFileSync(S + '/vic-tas/vic-counties.json', 'utf8'));
const areas = JSON.parse(fs.readFileSync(S + '/vic-tas/vic-areas.json', 'utf8'));
const feats = ['0', '1000', '2000'].flatMap((o) => JSON.parse(fs.readFileSync(S + '/vic-tas/vp-' + o + '.geojson', 'utf8')).features);
const K = (s) => s.toUpperCase().replace(/[^A-Z]/g, '');
const P = new Map(feats.map((f) => [K(f.properties.parish_name), f]));
const lev = (a, b) => { const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; };
const keys = [...P.keys()];
const of = new Map(); const straddle = new Map(); const fuzzy = []; const notParish = [];
for (const c of v.counties) for (const p of c.parishes) {
  let k = K(p);
  if (!P.has(k)) {
    const near = keys.filter((x) => lev(x, k) <= 2);
    if (near.length === 1) { fuzzy.push(c.name + ':' + p + '→' + near[0]); k = near[0]; } else { notParish.push(c.name + ':' + p + (near.length ? ' ?' + near.join('/') : '')); continue; }
  }
  const note = (c.parish_notes || {})[p] || '';
  if (/also in/i.test(note)) { if (!straddle.has(k)) straddle.set(k, new Set()); straddle.get(k).add(c.name); continue; }
  if (of.has(k) && of.get(k) !== c.name) { if (!straddle.has(k)) straddle.set(k, new Set([of.get(k)])); straddle.get(k).add(c.name); of.delete(k); continue; }
  if (straddle.has(k)) { straddle.get(k).add(c.name); continue; }
  of.set(k, c.name);
}
// adjacency by shared vertices (rounded 1e-5)
const vk = (x, y) => Math.round(x * 1e5) + ',' + Math.round(y * 1e5);
const verts = new Map();
for (const [k, f] of P) { const g = f.geometry; const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  for (const poly of polys) for (const [x, y] of poly[0]) { const q = vk(x, y); if (!verts.has(q)) verts.set(q, new Set()); verts.get(q).add(k); } }
const adj = new Map([...P.keys()].map((k) => [k, new Map()]));
for (const s of verts.values()) if (s.size > 1) for (const a of s) for (const b of s) if (a !== b) adj.get(a).set(b, (adj.get(a).get(b) || 0) + 1);
// iterative fill: unassigned parish whose (≥2-shared-vertex) neighbours all lie in one county
let changed = true, inferred = [];
while (changed) { changed = false;
  for (const k of P.keys()) { if (of.has(k) || straddle.has(k)) continue;
    const nb = [...adj.get(k)].filter(([, n]) => n >= 2).map(([b]) => b);
    const cs = new Set(nb.map((b) => of.get(b) || (straddle.has(b) ? '#straddle' : (adj.get(b) ? '#none' : '#none'))));
    const real = [...cs].filter((x) => !x.startsWith('#'));
    if (real.length === 1 && !cs.has('#straddle') && nb.every((b) => of.has(b) || !straddle.has(b))) {
      const unknown = nb.filter((b) => !of.has(b));
      if (unknown.length === 0) { of.set(k, real[0]); inferred.push(k + '→' + real[0]); changed = true; }
    } } }
// areas (equal-area: spherical excess approx via planar on lon*cos(lat))
const R = 6371.0088; const rad = Math.PI / 180;
const ringArea = (r) => { let s = 0; for (let i = 0; i < r.length - 1; i++) { const [x1, y1] = r[i], [x2, y2] = r[i + 1]; s += (x2 - x1) * rad * (2 + Math.sin(y1 * rad) + Math.sin(y2 * rad)); } return Math.abs(s * R * R / 2); };
const fArea = (f) => { const g = f.geometry; const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates; let a = 0; for (const p of polys) { a += ringArea(p[0]); for (const h of p.slice(1)) a -= ringArea(h); } return a; };
const res = {};
for (const c of v.counties) {
  const ps = [...of].filter(([, n]) => n === c.name).map(([k]) => k);
  const a = ps.reduce((s, k) => s + fArea(P.get(k)), 0);
  const touchesStraddle = [...straddle].some(([, set]) => set.has(c.name));
  res[c.name] = { parishes: ps.length, area: Math.round(a), stated: areas[c.name].area, ratio: +(a / areas[c.name].area).toFixed(3), straddle: touchesStraddle };
}
const left = [...P.keys()].filter((k) => !of.has(k) && !straddle.has(k));
fs.writeFileSync(S + '/vic-tas/vic-assign.json', JSON.stringify({ of: Object.fromEntries(of), straddle: Object.fromEntries([...straddle].map(([k, s]) => [k, [...s]])), inferred, fuzzy, notParish, left, res }, null, 1));
console.log('assigned', of.size, 'straddle', straddle.size, 'inferred', inferred.length, 'fuzzy', fuzzy.length, 'notParish', notParish.length, 'left', left.length);
for (const [n, r] of Object.entries(res)) console.log(n.padEnd(14), r.parishes, r.area, r.stated, r.ratio, r.straddle ? 'STRADDLE' : '');
console.log('left:', left.join(', '));
