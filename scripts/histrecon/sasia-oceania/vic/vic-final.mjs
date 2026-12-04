import fs from 'node:fs';
const S = process.argv[2];
const m = JSON.parse(fs.readFileSync(S + '/vic-tas/vic-map-membership.json', 'utf8'));
const A = JSON.parse(fs.readFileSync(S + '/vic-tas/vic-assign.json', 'utf8'));
const areas = JSON.parse(fs.readFileSync(S + '/vic-tas/vic-areas.json', 'utf8'));
const feats = ['0', '1000', '2000'].flatMap((o) => JSON.parse(fs.readFileSync(S + '/vic-tas/vp-' + o + '.geojson', 'utf8')).features);
const K = (s) => s.toUpperCase().replace(/[^A-Z]/g, '');
const R = 6371.0088, rad = Math.PI / 180;
const ringArea = (r) => { let s = 0; for (let i = 0; i < r.length - 1; i++) { const [x1, y1] = r[i], [x2, y2] = r[i + 1]; s += (x2 - x1) * rad * (2 + Math.sin(y1 * rad) + Math.sin(y2 * rad)); } return Math.abs(s * R * R / 2); };
const fArea = (f) => { const g = f.geometry; const ps = g.type === 'Polygon' ? [g.coordinates] : g.coordinates; let a = 0; for (const p of ps) { a += ringArea(p[0]); for (const h of p.slice(1)) a -= ringArea(h); } return a; };
const areaOf = new Map(feats.map((f) => [f.properties.parish_name, fArea(f)]));
const top = (v) => { const e = Object.entries(v.by).sort((a, b) => b[1] - a[1]); const t = e.reduce((s, x) => s + x[1], 0); return e.length ? [e[0][0], e[0][1] / t] : [null, 0]; };
const assign = {}, why = {}, left = [];
for (const [n, v] of Object.entries(m)) {
  const list = A.of[K(n)] || null, dbl = A.straddle[K(n)] || null;
  const [mc, sh] = top(v);
  if (list && mc === list) { assign[n] = list; why[n] = 'list+map'; }
  else if (!list && mc && sh >= 0.9 && (!dbl || dbl.includes(mc))) { assign[n] = mc; why[n] = dbl ? 'map(one of listed)' : 'map'; }
  else left.push({ n, list, dbl, map: mc, share: +sh.toFixed(2), km2: Math.round(areaOf.get(n)) });
}
const byC = {};
for (const [n, c] of Object.entries(assign)) (byC[c] ||= []).push(n);
const leftKm = left.reduce((s, x) => s + x.km2, 0);
console.log('assigned', Object.keys(assign).length, 'left', left.length, 'left km2', leftKm);
for (const c of Object.keys(areas).sort()) {
  const a = (byC[c] || []).reduce((s, n) => s + areaOf.get(n), 0);
  const lc = left.filter((x) => x.map === c || x.list === c).reduce((s, x) => s + x.km2, 0);
  console.log(c.padEnd(14), (byC[c] || []).length, Math.round(a), areas[c].area, (a / areas[c].area).toFixed(3), 'left-near', lc);
}
fs.writeFileSync(S + '/vic-tas/vic-final.json', JSON.stringify({ assign, why, left }, null, 1));
