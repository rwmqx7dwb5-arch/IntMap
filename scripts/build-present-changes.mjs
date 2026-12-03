#!/usr/bin/env node
/* ============================================================================
 *  IntMap · every change after CShapes' last year, from three records   (present-changes-2020)
 * ----------------------------------------------------------------------------
 *  From 2020 the map draws today's lines (js/time-borders.js `modernAt`: CShapes ends with 2019). That
 *  is a decision (dev-notes/2026-12-04-present-changes-2020.md, option A), and it holds only while every
 *  change after 2019 is CAUGHT and judged: a line that moved, a claim declared, control that changed
 *  hands, a unit merged or split. One record alone misses them — measured 2026-12-04, OpenHistoricalMap
 *  holds neither the 2022 annexation declarations nor the Artsakh provinces Wikidata states, and
 *  Wikipedia's ISO 3166-2 tables lag the 2024 Norwegian split Wikidata already has.
 *
 *  Readers (all live; each finding names its record):
 *    · ISO 3166-2 — the OBP change rows of each «ISO 3166-2:XX» Wikipedia page (the ISO 3166/MA's own
 *      announcements, dated and linked to the Online Browsing Platform there);
 *    · Wikidata — P571 / P576 of countries, states with limited recognition and first-level units;
 *    · OpenHistoricalMap — admin_level 2-4 relations whose start_date or end_date is after 2019.
 *  Every finding is grouped by country and day (`key` = «CC|YYYY-MM-DD»), and every group must carry a
 *  reviewed verdict in data/present-changes.json `reviewed` — the gate is scripts/present-changes.mjs.
 *
 *  node scripts/build-present-changes.mjs        refresh `found` (network), keep `reviewed`
 * ==========================================================================*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WIKIDATA, OPENHISTORICALMAP } from './lib/upstream-cadence.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const FILE = 'data/present-changes.json';
export const FROM = '2020-01-01';
const UA = 'IntMap/build-present-changes (+https://github.com/rwmqx7dwb5-arch/IntMap)';
const WDQS = 'https://query.wikidata.org/sparql';
const OHM = 'https://overpass-api.openhistoricalmap.org/api/interpreter';
const WP = 'https://en.wikipedia.org/w/api.php';

/* ⚠ (upstream-liveness) 出自は値である — js/data-governance.js read(), npm run check:datagov */
export const GOVERNANCE = {
  [FILE]: {
    publisher: 'Wikidata · OpenHistoricalMap · ISO 3166/MA (via Wikipedia)',
    url: WDQS,
    licence: 'CC0 1.0 (Wikidata, OpenHistoricalMap) · CC BY-SA 4.0 (Wikipedia change tables, facts only)',
    licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    attribution: false,
    paidBy: 'Wikidata (CC0) · OpenHistoricalMap (CC0) · Wikipedia',
    ...WIKIDATA,
    builtBy: 'scripts/build-present-changes.mjs',
  },
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url, init = {}, tries = 5) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { ...init, headers: { 'User-Agent': UA, ...(init.headers || {}) } });
      if (r.status === 429 || r.status >= 500) { await sleep(4000 * (i + 1)); continue; }
      if (!r.ok) throw new Error(url.slice(0, 80) + ' → HTTP ' + r.status);
      return await r.json();
    } catch (e) { last = e; await sleep(3000 * (i + 1)); }
  }
  throw last;
}
const sparql = (q) => get(WDQS + '?format=json&query=' + encodeURIComponent(q), { headers: { Accept: 'application/sparql-results+json' } });
const day = (v) => String(v || '').slice(0, 10);

/* the alpha-2 of every country Wikidata gives one — the ISO pages to read and the country of a finding */
async function alpha2() {
  const j = await sparql('SELECT ?c ?a WHERE { ?c wdt:P297 ?a . }');
  const m = new Map();
  for (const b of j.results.bindings) m.set(b.c.value.split('/').pop(), b.a.value);
  return m;
}

export async function wikidataFound(A2) {
  const q = `SELECT DISTINCT ?i ?iLabel ?p ?d ?c ?kind WHERE {
    { ?i wdt:P31/wdt:P279? wd:Q10864048 . BIND("unit" AS ?kind) }
    UNION { ?i wdt:P31 wd:Q6256 . BIND("country" AS ?kind) } UNION { ?i wdt:P31 wd:Q3624078 . BIND("country" AS ?kind) }
    UNION { ?i wdt:P31 wd:Q15634554 . BIND("limited" AS ?kind) }
    ?i ?pp ?d . VALUES (?pp ?p) { (wdt:P571 "P571") (wdt:P576 "P576") }
    FILTER(?d >= "${FROM}T00:00:00Z"^^xsd:dateTime && ?d <= NOW())
    OPTIONAL { ?i wdt:P17 ?c0 } OPTIONAL { ?i wdt:P131 ?up . ?up wdt:P17 ?c1 }
    BIND(COALESCE(?c0, ?c1) AS ?c)
    SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }`;
  const j = await sparql(q), out = [];
  for (const b of j.results.bindings) {
    const q = b.i.value.split('/').pop(), c = b.c ? b.c.value.split('/').pop() : null;
    out.push({ src: 'wikidata', cc: A2.get(q) || (c && A2.get(c)) || null, date: day(b.d.value),
      what: (b.p.value === 'P571' ? 'inception' : 'dissolution') + ' of ' + b.kind.value + ' «' + b.iLabel.value + '»',
      ref: q + ' ' + b.p.value });
  }
  return out;
}

/* the country of an OpenHistoricalMap relation: its own `wikidata` item's alpha-2, else that item's country's */
async function ccOfItems(qs, A2) {
  const m = new Map(), list = [...new Set(qs)].filter((q) => /^Q\d+$/.test(q));
  for (let k = 0; k < list.length; k += 200) {
    const j = await sparql('SELECT ?i ?c WHERE { VALUES ?i { ' + list.slice(k, k + 200).map((q) => 'wd:' + q).join(' ') + ' } OPTIONAL { ?i wdt:P17 ?c } }');
    for (const b of j.results.bindings) { const i = b.i.value.split('/').pop(); if (m.has(i)) continue; const c = b.c ? b.c.value.split('/').pop() : null; const a = A2.get(i) || (c && A2.get(c)); if (a) m.set(i, a); }
  }
  return m;
}

export async function ohmFound(A2) {
  const re = '^20([2-9][0-9])';
  const j = await get(OHM, { method: 'POST', headers: { 'Content-Type': 'text/plain' },
    body: `[out:json][timeout:300];(relation["boundary"="administrative"]["admin_level"~"^(2|3|4)$"]["start_date"~"${re}"];relation["boundary"="administrative"]["admin_level"~"^(2|3|4)$"]["end_date"~"${re}"];);out tags;` });
  const out = [], els = j.elements || [];
  const byItem = A2 ? await ccOfItems(els.map((r) => (r.tags || {}).wikidata), A2) : new Map();
  for (const r of els) {
    const t = r.tags || {}, nm = t['name:en'] || t.name || ('r' + r.id), cc = (t['ISO3166-1:alpha2'] || t['ISO3166-1'] || '').slice(0, 2) || byItem.get(t.wikidata) || null;
    for (const edge of ['start', 'end']) {
      const d = day(t[edge + '_date']);
      if (/^\d{4}-\d\d-\d\d$/.test(d) ? d >= FROM : (d && d.slice(0, 4) >= FROM.slice(0, 4)))
        out.push({ src: 'ohm', cc, date: d, what: (edge === 'start' ? 'start' : 'end') + ' of admin_level ' + t.admin_level + ' «' + nm + '»', ref: 'r' + r.id });
    }
  }
  return out;
}

/* the OBP rows of «ISO 3166-2:XX»: a row's day cell, then the change it lists */
export function isoRows(wikitext) {
  const i = wikitext.indexOf('==Changes'); if (i < 0) return [];
  const table = wikitext.slice(i, wikitext.indexOf('|}', i) + 2), rows = table.split(/\n\|-\s*\n/), out = [];
  const plain = (s) => s.replace(/\{\{mono\|([^}]*)\}\}/g, '$1').replace(/\{\{nowrap\|([^}]*)\}\}/g, '$1').replace(/\[\[(?:[^|\]]*\|)?([^\]]*)\]\]/g, '$1')
    .replace(/'''?/g, '').replace(/<br\s*\/?>/g, '; ').replace(/style="[^"]*"\s*\|/g, '').replace(/\{\{[^}]*\}\}/g, '').replace(/\s+/g, ' ').trim();
  for (const r of rows) {
    const cells = r.split(/\n\|\s*/).map((c) => c.trim()).filter(Boolean);
    const di = cells.findIndex((c) => /^(\{\{nowrap\|)?\d{4}-\d\d-\d\d/.test(c.replace(/^\|\s*/, '')));
    if (di < 0) continue;
    const d = /\d{4}-\d\d-\d\d/.exec(cells[di])[0];
    if (d < FROM) continue;
    out.push({ date: d, what: plain(cells.slice(di + 1).join(' ')).slice(0, 600) });
  }
  return out;
}

export async function isoFound(codes) {
  const out = [];
  const list = [...codes].sort();
  for (let k = 0; k < list.length; k += 40) {
    const part = list.slice(k, k + 40), titles = part.map((c) => 'ISO 3166-2:' + c);
    const j = await get(WP + '?action=query&prop=revisions&rvprop=content&rvslots=main&format=json&formatversion=2&titles=' + encodeURIComponent(titles.join('|')));
    for (const p of (j.query && j.query.pages) || []) {
      const txt = p.revisions && p.revisions[0] && p.revisions[0].slots.main.content; if (!txt) continue;
      const cc = p.title.slice(-2);
      for (const r of isoRows(txt)) out.push({ src: 'iso', cc, date: r.date, what: 'ISO 3166-2 change: ' + r.what, ref: 'https://www.iso.org/obp/ui/#iso:code:3166:' + cc });
    }
    await sleep(500);
  }
  return out;
}

export const keyOf = (f) => (f.cc || f.ref) + "|" + f.date;   /* a finding no record places in a country is its own group */

async function main() {
  const p = path.join(ROOT, FILE);
  const old = fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : {};
  const A2 = await alpha2();
  const [wd, ohm, iso] = [await wikidataFound(A2), await ohmFound(A2), await isoFound(new Set(A2.values()))];
  const found = [...wd, ...ohm, ...iso].sort((a, b) => keyOf(a).localeCompare(keyOf(b)) || a.src.localeCompare(b.src) || a.what.localeCompare(b.what));
  const seen = new Set(), uniq = found.filter((f) => { const k = f.src + keyOf(f) + f.what; if (seen.has(k)) return false; seen.add(k); return true; });
  const out = { v: 1, note: 'Every change after CShapes\' last year (2019) that three records state, grouped by country and day, and the reviewed verdict on each group — scripts/build-present-changes.mjs, gate scripts/present-changes.mjs',
    from: FROM, retrievedAt: new Date().toISOString().slice(0, 10), gov: { ...GOVERNANCE[FILE] },
    counts: { wikidata: wd.length, ohm: ohm.length, iso: iso.length }, found: uniq, reviewed: old.reviewed || [] };
  fs.writeFileSync(p, JSON.stringify(out, null, 1) + '\n');
  const groups = new Set(uniq.map(keyOf));
  console.error('· ' + FILE + ': ' + uniq.length + ' finding(s) in ' + groups.size + ' group(s) — wikidata ' + wd.length + ', ohm ' + ohm.length + ', iso ' + iso.length + '; ' + (out.reviewed.length) + ' reviewed');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error('FAILED', e); process.exit(1); });
