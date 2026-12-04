#!/usr/bin/env node
/* ============================================================================
 *  build-hist-admin-continuity.mjs — WHICH SOURCE TRACKS WHICH GROUND, FROM WHEN  (hist-admin-continuity)
 * ----------------------------------------------------------------------------
 *  利用者の規則（2026-12-02・(C)）: 「変更の記録が無い」を連続の根拠にしてよいのは、その資料が変更を記録して
 *  いたはずの期間の中だけ。資料が対象にしていない時代では、記録が無いことは「分からない」。その期間より前に
 *  今の区分の線を描くには、その単位（または制度）が当時すでに今の形で在ったことを史実で確かめる。
 *
 *  Writes data/hist-admin-continuity.json, read by js/time-admin1.js (through js/admin-continuity.js) and by
 *  scripts/hist-continuity.mjs. Three tracking sources, keyed to the present-day first-level units of
 *  data/admin1-world.json.gz (Natural Earth admin-1, by ISO 3166-2 code and ISO3 country):
 *    iso      ISO 3166-2's own change history (the ISO Online Browsing Platform and newsletters, as collected by
 *             the iso3166-updates dataset, MIT) — tracks every country from the standard's first edition. A change
 *             that alters the SET (a unit added, removed or re-parented) means the country's present set did not
 *             stand before that date; a spelling, romanisation, language, category or code-only change does not.
 *    units    Wikidata's stated inception (P571) of each present-day unit, as data/hist-admin-fill.js carries it.
 *    systems  scripts/histadmin/systems.json — the researched date from which a country's present set stands, with
 *             its citation (the fact of the institution, never derived from siblings).
 *  Run:  node scripts/build-hist-admin-continuity.mjs            fetch the ISO history (pinned commit) and write
 *        node scripts/build-hist-admin-continuity.mjs --check    re-derive from the committed inputs, offline
 * ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { heavyEntry } from './heavy-lock.mjs';
await heavyEntry(import.meta.url);   /* queue with every other session's heavy work (scripts/heavy-lock.mjs) */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = 'data/hist-admin-continuity.json', RAW = 'scripts/histadmin/iso3166-changes.json';
/* the dataset, pinned: a moving branch would make the build depend on the day it ran */
const ISO_REPO = 'amckenna41/iso3166-updates', ISO_COMMIT = '8af92811d5e4521d84c84628eb0d51eb87c0c23e';
const ISO_URL = `https://raw.githubusercontent.com/${ISO_REPO}/${ISO_COMMIT}/iso3166_updates/iso3166-updates.json`;
/* ⚠ THE FIRST EDITION, WITH ITS THREE FACTS (.agents/rules/no-ad-hoc-hardcoding.md §4)
   OBSERVATION: ISO 3166-2:1998 was published on 1998-12-15 (ISO catalogue, «ISO 3166-2:1998 — Withdrawn»); from then
     every change to the coded subdivisions is published (newsletters, later the OBP). Entries the dataset dates earlier
     describe the standard's preparation, not tracked changes.
   EXPIRES: never for this edition; a source tracking earlier is a source of its own here.
   OWNER: this file; the ledger carries it as `isoFirst`. */
const ISO_FIRST = '1998-12-15';

export const GOVERNANCE = {
  [OUT]: {
    publisher: 'IntMap, from ISO 3166-2 change history (iso3166-updates, MIT), Wikidata (CC0) and cited historical facts',
    url: `https://github.com/${ISO_REPO}`,
    licence: 'iso3166-updates: MIT; Wikidata: CC0; the system dates are historical facts with their citations',
    attribution: true,
    retrievedAt: '2026-12-02', generatedAt: '2026-12-02',
    upstreams: [
      { publisher: 'iso3166-updates (amckenna41) — ISO 3166-2 changes collected from the ISO Online Browsing Platform and newsletters', url: `https://github.com/${ISO_REPO}`, licence: 'MIT', retrievedAt: '2026-12-02', attribution: true, fields: 'per country: date issued and the text of each change to ISO 3166-2' },
      { publisher: 'Wikidata', url: 'https://www.wikidata.org/', licence: 'CC0', attribution: false, fields: 'inception (P571) of present-day first-level units, as data/hist-admin-fill.js carries it' },
    ],
    cadence: 'static',
    licenceUrl: 'https://github.com/amckenna41/iso3166-updates/blob/main/LICENSE',
    asOf: '2026-07-20',
    schema: 'countries[ISO3] = { iso2, isoFrom (YYYY-MM-DD), isoChanges: [[date, why, codes, ISO text]], system? }; inception[ISO 3166-2 code] = YYYYMMDD',
    period: { start: ISO_FIRST, note: 'ISO 3166-2 tracks from its first edition; researched system dates and Wikidata inceptions reach earlier' },
    extent: 'every country of the present-day first-level outline set (data/admin1-world.json.gz) that ISO 3166-2 codes',
    resolution: 'per country (ISO 3166-2) and per present-day first-level unit (Wikidata inception)',
    completeness: 'every ISO 3166-2 change the dataset holds from 1998-12-15; researched system dates for the countries scripts/histadmin/systems.json names; Wikidata inceptions only where data/hist-admin-fill.js carries them',
    accuracy: 'the ISO issue date lags the legal change it records; a change is read from ISO’s wording, conservatively (any change to the set ends continuity for the whole country before it)',
    cadenceBasis: { kind: 'measured', observed: `measured 2026-12-02: the dataset at commit ${ISO_COMMIT} (last commit 2026-07-20)`, expires: 'when ISO publishes a change; rebuild to move the pin', canon: 'scripts/build-hist-admin-continuity.mjs' },
    builtBy: 'scripts/build-hist-admin-continuity.mjs',
    method: 'per present-day country, the date from which its first-level set is tracked (ISO 3166-2 first edition, or the latest change to the set after it) and, where research establishes it, the date the set stands since; per unit, the inception Wikidata states',
  },
};

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const ymd = (s) => { const m = /^(-?\d{1,4})(?:-(\d\d))?(?:-(\d\d))?/.exec(String(s)); return m ? (+m[1]) * 10000 + (+(m[2] || 1)) * 100 + (+(m[3] || 1)) : null; };
const iso = (n) => { const y = Math.trunc(n / 10000), m = Math.trunc(n / 100) % 100, d = n % 100; return String(y).padStart(4, '0') + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'); };

/** today's first-level units: code → ISO3, from the outline set the page reads */
export function todayUnits() {
  const ne = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'data', 'admin1-world.json.gz'))));
  const codes = new Map();
  for (const f of ne.f) {
    const code = String(f.n || '').split('|').find((p) => /^[A-Z]{2}-[A-Z0-9]{1,3}$/.test(p));
    if (code) codes.set(code, f.i);
  }
  return codes;
}

/* ══ WHICH CHANGES ALTER THE SET ═══════════════════════════════════════════════════════════════════════
   The text is ISO's own wording, so the reading is of its vocabulary, not of any country: a change that ADDS, REMOVES
   or RE-PARENTS subdivisions alters the set; a change of spelling, romanisation, language, name, category, remark or
   code alone does not. An addition counts when the added code is one of today's first-level units (an addition at
   another level — a city with county rights, a sub-unit — does not move a first-level line); a removal always counts
   (the removed unit's ground went somewhere, and the history does not say where). Old codes are carried forward
   through the «A -> B» code changes the history itself states. */
const CODE = /\b[A-Z]{2}-[A-Z0-9]{1,3}\b/g;
/* ISO's structured phrasing: «Subdivisions added: …», «Codes removed: …», «Parent changes: …» — the clause runs to the
   next «Xxx yyy:» heading or the end */
const CLAUSE = /\b(Subdivisions?|Codes?)\s+(added|deleted|removed)\s*:([^:]*?)(?=\b[A-Z][a-z]+(?:\s+[a-z]+)*\s*:|$)|\bParent changes?\s*:([^:]*?)(?=\b[A-Z][a-z]+(?:\s+[a-z]+)*\s*:|$)/g;
/* the older free text: «Addition of province XX-YY», «Deletion of region XX-YY» — an addition or deletion that names a
   code directly. What it adds or deletes FROM a code (an asterisk, a name form, a remark) is not a unit: the words between
   «of» and the code then carry a preposition or an attribute */
const ATTRIBUTE = /\b(from|to|for|as|asterisk|names?|name form|transliteration|romani[sz]ation|remarks?|language|spelling|footnote|variation)\b/i;
export function classify(text, todayCodes, forward) {
  const t = String(text || '');
  const hits = [];   /* [why, codes] */
  for (const m of t.matchAll(CLAUSE)) {
    if (m[4] != null) hits.push(['re-parented', m[4].match(CODE) || []]);
    else hits.push([/added/i.test(m[2]) ? 'added' : 'removed', m[3].match(CODE) || []]);
  }
  for (const m of t.matchAll(/\b(Addition|Deletion|Removal)\s+of\s+/gi)) {
    const rest = t.slice(m.index + m[0].length), c = /\b[A-Z]{2}-[A-Z0-9]{1,3}\b/.exec(rest);
    if (!c || ATTRIBUTE.test(rest.slice(0, c.index)) || /[;.]/.test(rest.slice(0, c.index))) continue;
    hits.push([/^add/i.test(m[1]) ? 'added' : 'removed', [c[0]]]);
  }
  if (/\b(merged|merger|split)\b/i.test(t)) hits.push(['removed', t.match(CODE) || []]);
  if (!hits.length) return null;
  let why = null; const codes = new Set();
  for (const [w, cs] of hits) {
    const fw = cs.map((c) => forward(c));
    /* an addition, or a change of parent, at another level does not move a first-level line */
    if ((w === 'added' || w === 're-parented') && !fw.some((c) => todayCodes.has(c))) continue;
    why = why === 'removed' ? why : w; fw.forEach((c) => codes.add(c));
  }
  return why ? { codes: [...codes], why } : null;
}

export function build(isoData, prior) {
  const units = todayUnits();
  const iso3Of = new Map(); for (const [code, i3] of units) iso3Of.set(code.slice(0, 2), i3);
  const countries = {};
  for (const [a2, entries] of Object.entries(isoData)) {
    const i3 = iso3Of.get(a2); if (!i3) continue;
    /* code changes the history states, oldest first, so an old code is read as today's */
    const map = new Map();
    for (const e of [...entries].sort((x, y) => String(x['Date Issued']).localeCompare(String(y['Date Issued'])))) {
      for (const m of String(e.Change || '').matchAll(/\b([A-Z]{2}-[A-Z0-9]{1,3})\s*->\s*([A-Z]{2}-[A-Z0-9]{1,3})\b/g)) map.set(m[1], m[2]);
    }
    const forward = (c) => { let k = c, n = 0; while (map.has(k) && n++ < 10) k = map.get(k); return k; };
    const changes = [];
    for (const e of entries) {
      const at = ymd(e['Date Issued']); if (!at || at < ymd(ISO_FIRST)) continue;
      const k = classify(e.Change, units, forward);
      if (k) changes.push([iso(at), k.why, k.codes, String(e.Change || e['Description of Change']).slice(0, 300)]);
    }
    changes.sort((x, y) => x[0].localeCompare(y[0]));
    const last = changes.length ? changes.at(-1)[0] : null;
    countries[i3] = { iso2: a2, isoFrom: last && last > ISO_FIRST ? last : ISO_FIRST, isoChanges: changes };
  }
  /* Wikidata's stated inception of today's units (data/hist-admin-fill.js `inception`) */
  const fill = (() => { const t = read('data/hist-admin-fill.js'); return JSON.parse(t.slice(t.indexOf('=') + 1).replace(/;\s*$/, '')); })();
  const inception = {};
  for (const [code, d] of Object.entries(fill.inception || {})) if (units.has(code)) inception[code] = d;
  /* the researched systems — refused if ISO 3166-2 records a change to the set after `since`, or Wikidata states a unit
     of the country began after it */
  const S = JSON.parse(read('scripts/histadmin/systems.json'));
  const problems = [];
  for (const s of S.systems) {
    const c = countries[s.country] || (countries[s.country] = { iso2: null, isoFrom: ISO_FIRST, isoChanges: [] });
    const later = c.isoChanges.filter((x) => x[0] > s.since);
    if (later.length) problems.push(`${s.country}: the system is said to stand since ${s.since}, but ISO 3166-2 records a change to the set on ${later[0][0]} (${later[0][3]})`);
    const late = Object.entries(inception).filter(([code, d]) => units.get(code) === s.country && d > ymd(s.since));
    if (late.length) problems.push(`${s.country}: the system is said to stand since ${s.since}, but Wikidata states ${late[0][0]} began ${late[0][1]}`);
    if (!s.source || !s.url) problems.push(`${s.country}: a system date without its citation`);
    c.system = { since: s.since, institution: s.institution, source: s.source, url: s.url };
  }
  return { problems, data: { v: 1, built: prior?.built || new Date().toISOString().slice(0, 10), isoFirst: ISO_FIRST,
    sources: { iso: { url: `https://github.com/${ISO_REPO}`, commit: ISO_COMMIT, licence: 'MIT' }, units: 'Wikidata P571 via data/hist-admin-fill.js `inception`', systems: 'scripts/histadmin/systems.json' },
    countries: Object.fromEntries(Object.entries(countries).sort((a, b) => a[0].localeCompare(b[0]))),
    inception: Object.fromEntries(Object.entries(inception).sort((a, b) => a[0].localeCompare(b[0]))) } };
}

async function main() {
  const check = process.argv.includes('--check');
  let prior = null; try { prior = JSON.parse(read(OUT)); } catch (_) {}
  let isoData;
  if (check) {
    try { isoData = JSON.parse(read(RAW)).countries; } catch (_) { console.error('✗ ' + RAW + ' is missing'); process.exit(1); }
  } else {
    const r = await fetch(ISO_URL); if (!r.ok) throw new Error('ISO history: HTTP ' + r.status);
    const raw = await r.json();
    /* only the fields the classification reads — the rest of the dataset is not redistributed */
    isoData = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, v.map((e) => ({ 'Date Issued': e['Date Issued'], Change: e.Change, 'Description of Change': e['Description of Change'] }))]));
  }
  const { problems, data } = build(isoData, prior);
  if (problems.length) { console.error('✗ hist-admin-continuity:'); for (const p of problems) console.error('  ' + p); process.exit(1); }
  if (check) {
    const same = JSON.stringify({ ...data, built: null }) === JSON.stringify({ ...prior, built: null });
    if (!same) { console.error('✗ ' + OUT + ' is not what its inputs derive — run node scripts/build-hist-admin-continuity.mjs'); process.exit(1); }
    console.log(`✓ ${OUT}: ${Object.keys(data.countries).length} countries tracked by ISO 3166-2 from ${ISO_FIRST} (or their latest change to the set), ${Object.values(data.countries).filter((c) => c.system).length} by a researched system date, ${Object.keys(data.inception).length} units by Wikidata's inception`);
    return;
  }
  fs.writeFileSync(path.join(ROOT, RAW), JSON.stringify({ note: 'The ISO 3166-2 change history as the iso3166-updates dataset (MIT, ' + ISO_URL + ') states it: only the date and the text of each change, the fields scripts/build-hist-admin-continuity.mjs reads. A build input, kept so --check re-derives offline.', countries: isoData }) + '\n');
  fs.writeFileSync(path.join(ROOT, OUT), JSON.stringify(data) + '\n');
  console.log('wrote ' + OUT + ' — ' + Object.keys(data.countries).length + ' countries');
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main().catch((e) => { console.error(e); process.exit(1); });
