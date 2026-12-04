import fs from 'node:fs';
const S = process.argv[2];
const v = JSON.parse(fs.readFileSync(S + '/vic-tas/vic-counties.json', 'utf8'));
const out = {};
for (const c of v.counties) {
  const u = 'https://en.wikipedia.org/w/index.php?title=' + encodeURIComponent(c.article) + '&action=raw';
  let t = null;
  for (let a = 1; a <= 3 && t == null; a++) {
    const r = await fetch(u, { headers: { 'user-agent': 'IntMap-histrecon/1.0 (https://github.com/rwmqx7dwb5-arch/IntMap)' } });
    if (r.ok) t = await r.text(); else { console.error(c.name, r.status); await new Promise((z) => setTimeout(z, 15000)); }
  }
  const m = /\|\s*area(?:_km2|)\s*=\s*([\d,.]+)/i.exec(t || '');
  out[c.name] = { area: m ? +m[1].replace(/,/g, '') : null, line: m ? m[0].trim() : null };
  await new Promise((z) => setTimeout(z, 1500));
}
fs.writeFileSync(S + '/vic-tas/vic-areas.json', JSON.stringify(out, null, 1));
console.log(Object.entries(out).map(([k, x]) => k + ':' + x.area).join(' '));
