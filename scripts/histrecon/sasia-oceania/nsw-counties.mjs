#!/usr/bin/env node
/* ==========================================================================
 * scripts/histrecon/sasia-oceania/nsw-counties.mjs  (hist-region-sasia · the counties of colonial New South Wales)
 *
 * Writes scripts/histrecon/dossiers/sasia-oceania/AUS-nsw-counties-1829.json from
 *   · nsw-county-years.json — each county's year of erection (en.wikipedia, pinned revision) and its Japanese reading,
 *   · the atom set «au-cadastre» (NSW Spatial Services' 141 county polygons) — the atom ids,
 *   · Wikidata QIDs of the counties' articles (looked up once and kept in nsw-county-years.json as `wikidata`).
 * A dossier is data with citations; this file only spares typing 141 units by hand. Run it again when
 * nsw-county-years.json changes:  node scripts/histrecon/sasia-oceania/nsw-counties.mjs
 *
 * THE DATES:
 *   · the Nineteen Counties: Government Order No. 50, Sydney Gazette 17 October 1829 (Darling's division of the
 *     settlement into nineteen counties). The five older counties (Cumberland 1788, Northumberland 1804,
 *     Camden 1805, Westmoreland 1814, Argyle 1821) were redrawn in that division — «the early counties took up
 *     land which was in 1834 assigned to other counties» — so their present outlines are claimed only from
 *     1829-10-17 too (the scope starts there).
 *   · every later county: from the year of erection the source states, at year precision (no day is made up).
 *   · the end: 1 January 1901, federation — the colony became a State and its counties a second level under it
 *     (the States are drawn by AUS.json from that day).
 *   · before its erection a county's ground lay in the squatting districts (1839–) and land districts beyond the
 *     limits of location, which no atom carries: listed as unresolved, not drawn.
 * ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { catalogue, LAYERS } from '../atoms/au-cadastre.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const YEARS = path.join(HERE, 'nsw-county-years.json');
const OUT = path.join(HERE, '..', 'dossiers', 'sasia-oceania', 'AUS-nsw-counties-1829.json');
const T = JSON.parse(fs.readFileSync(YEARS, 'utf8'));
const LAYER = LAYERS.find((l) => l.group === 'NSW');
const ACCESSED = '2026-12-02';

/* QIDs of the county articles, fetched once (they are the units' identity, not their names) */
if (T.counties.some((c) => !('wikidata' in c))) {
  const titles = T.counties.map((c) => c.link);
  for (let i = 0; i < titles.length; i += 50) {
    const batch = titles.slice(i, i + 50);
    const u = 'https://en.wikipedia.org/w/api.php?action=query&prop=pageprops&ppprop=wikibase_item&redirects=1&format=json&titles=' + encodeURIComponent(batch.join('|'));
    /* an observed refusal (HTTP 429 «too many requests») is waited out and asked again, at most 3 times, each printed */
    let j = null;
    for (let attempt = 1; !j; attempt++) {
      const r = await fetch(u, { headers: { 'user-agent': 'IntMap-histrecon/1.0 (https://github.com/rwmqx7dwb5-arch/IntMap)' } });
      if (r.ok) { j = await r.json(); break; }
      console.error('  wikipedia pageprops: attempt ' + attempt + ' HTTP ' + r.status);
      if (attempt >= 3 || (r.status !== 429 && r.status < 500)) throw new Error('wikipedia pageprops HTTP ' + r.status);
      await new Promise((res) => setTimeout(res, 10000 * attempt));
    }
    const redir = new Map((j.query.redirects || []).map((r) => [r.from, r.to]));
    const norm = new Map((j.query.normalized || []).map((r) => [r.from, r.to]));
    const byTitle = new Map(Object.values(j.query.pages).map((p) => [p.title, p.pageprops && p.pageprops.wikibase_item]));
    for (const c of T.counties.filter((x) => batch.includes(x.link))) {
      let t = norm.get(c.link) || c.link; t = redir.get(t) || t;
      c.wikidata = byTitle.get(t) || null;
    }
  }
  fs.writeFileSync(YEARS, JSON.stringify(T, null, 1) + '\n');
}

const cat = (await catalogue()).AUS.filter((a) => a.group === 'NSW');
const key = (s) => s.toUpperCase().replace(/[^A-Z]/g, '');
const atomOf = new Map(cat.map((a) => [key(a.name), a.id]));

const S_TABLE = { url: T.source.url, title: 'Lands administrative divisions of New South Wales (en.wikipedia, revision 1388384471), table «Counties»',
  says: 'New South Wales is divided into 141 counties; the table gives each county\'s year of erection, and the counties have been the same since the 19th century.', accessed: ACCESSED };
const S_ORDER = { url: 'https://en.wikipedia.org/w/index.php?title=Nineteen_Counties&oldid=1388385004', title: 'Nineteen Counties (en.wikipedia, revision 1388385004), citing Government Order No. 50, Sydney Gazette, 17 October 1829',
  says: 'Darling proclaimed the division of the settlement into nineteen counties in the Sydney Gazette of 17 October 1829; the rest of NSW was likewise divided, 141 counties by the end of the 19th century.', accessed: ACCESSED };
const S_LINE = { url: LAYER.url, title: LAYER.title + ' — ' + LAYER.publisher + ', ' + LAYER.licence + ' (' + LAYER.attribution + ')',
  says: 'The county polygons as the NSW survey office publishes them (fetched ' + LAYER.fetched + '); drawn as the historical line because no source records a change to a county boundary after erection.', accessed: LAYER.fetched };

const START = '1829-10-17', END = '1901-01-01';
const fromOf = (c) => (+c.erected <= 1829 ? START : c.erected);
const units = T.counties.map((c) => {
  const atom = atomOf.get(key(c.name));
  if (!atom) throw new Error('no atom for ' + c.name);
  const from = fromOf(c);
  return {
    id: 'AUS:NSW-county:' + c.name.replace(/ /g, '_'),
    names: { en: 'County of ' + c.name, ja: c.ja },
    ...(c.wikidata ? { wikidata: c.wikidata } : {}),
    spans: [{ from, precision: from.length === 4 ? 'year' : 'day', to: END, atoms: [atom],
      sources: from === START ? [S_ORDER, S_TABLE, S_LINE] : [S_TABLE, S_LINE],
      dateNote: (from === START
        ? (+c.erected < 1829 ? 'Erected ' + c.erected + ' with another extent; drawn from the 1829 division of the settlement into nineteen counties, in which its present outline was set.' : 'One of the counties of the 1829 division (Government Order No. 50).')
        : 'Erected ' + c.erected + ' (year only in the source, so the span begins on 1 January of that year).')
        + ' Ends at federation (1 January 1901), when the colony became a State and its counties a second-level division.' }],
  };
});

/* the ground of counties not yet erected, per year of erection */
const byYear = new Map();
for (const c of T.counties) { const f = fromOf(c); if (f === START) continue; if (!byYear.has(f)) byYear.set(f, []); byYear.get(f).push(c); }
const unresolved = [...byYear].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([y, cs]) => ({
  what: 'Ground of the counties erected in ' + y + ' (' + cs.map((c) => c.name).join(', ') + ') before their erection',
  atoms: cs.map((c) => atomOf.get(key(c.name))), from: START, to: y,
  reason: 'stated-otherwise',
  searched: [{ source: S_TABLE.title, url: S_TABLE.url, states: 'these counties were erected in ' + y + '; before then their ground lay outside the counties, beyond the limits of location (squatting districts from 22 May 1839)' }],
  why: 'The counties did not exist before ' + y + '; the ground was in the colony\'s squatting and land districts, which are a different division.',
}));

/* dossier-check asks what was checked; it is the sources named in `searched` */
for (const u of unresolved) if (!u.checked) u.checked = (u.searched || []).map((x) => x.source + ' — ' + x.url);
const D = {
  country: 'AUS', atomSet: 'au-cadastre@2026-12-02', atomGroups: ['NSW'],
  scope: { from: START, to: '1900-12-31' },
  polityNote: 'The counties of the Colony of New South Wales (the era map draws the colony itself as the polity, OpenHistoricalMap 1788–1885 and CShapes 1886–1900), from the 1829 division into nineteen counties to federation on 1 January 1901. Atoms: the 141 county polygons of NSW Spatial Services (today\'s present-day NSW, which the colony equalled from 6 July 1863). The land of today\'s ACT and Jervis Bay Territory (in the counties of Murray, Cowley and St Vincent until 1911/1915) is not in the NSW layer and is not drawn; nor are the counties of the Port Phillip District (Victoria, to 1 July 1851) and of the Moreton district (Queensland, to 10 December 1859), which belong to those colonies\' layers.',
  units,
  events: [],
  counts: [{ date: '1900-12-31', n: 141, sources: [S_ORDER, S_TABLE] }],
  atomsOutside: [],
  unresolved,
};
fs.writeFileSync(OUT, JSON.stringify(D, null, 1) + '\n');
console.log('wrote ' + path.relative(process.cwd(), OUT) + ': ' + units.length + ' units, ' + unresolved.length + ' unresolved groups');
