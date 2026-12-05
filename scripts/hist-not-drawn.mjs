#!/usr/bin/env node
/* ==========================================================================
 * scripts/hist-not-drawn.mjs — `npm run check:histnotdrawn`
 *
 * THE OTHER DIRECTION OF THE HISTORY GATES. check:histfidelity and the dossier check refuse a map that says
 * more than its sources; nothing refused a record that says LESS than the sources could give. Left alone, the
 * work retreats into not drawing (measured 2026-12-02/03: a 1937 district shape in hand was left undrawn
 * because it did not fit the 2004 parts; a colony's counties were moved to «a later PR» because one list was
 * incomplete). The rule is .agents/rules/history-coverage.md §3; this file is its gate.
 *
 * WHAT IT READS (2). The shipped bundles' own blanks too — see collectBundles below.
 * WHAT IT READS. Every hand-written history record under recordRoots() (every scripts/hist* directory), found by walking the directories — not
 * a list of files — and inside each, every array held under a NOT-DRAWN FIELD (NOT_DRAWN_FIELDS), at any
 * depth. A new dossier, a new region, a new field of the same vocabulary is covered the day it is written.
 *
 * WHAT ONE ENTRY MUST CARRY (each not-drawn decision, one by one):
 *   reason    a code from REASONS. Only ALLOWED_REASONS lets ground stay undrawn: «every source searched was
 *             read and none states it». The codes of the reasons the rule refuses are known by name so the
 *             message can say what to do instead.
 *   searched  ≥ MIN_SOURCES objects {source, url, lacks}: the source's name, an http(s) URL, and what was not
 *             in it. MIN_SOURCES is 2 because the rule's own words make one source insufficient: «an
 *             incomplete source → look for another one»; a single source listed is a search not yet done.
 *   and no text in what/why/needs/lacks that gives one of the refused reasons in words (REFUSED_WORDS) —
 *   the backstop for a code that says one thing and a sentence that says another.
 *
 * LOANS, NOT FACTS. Records written before the rule existed are let through only by
 * scripts/hist-not-drawn-loans.json: per file and field, how many entries may still fail, until when. After
 * `expires` the loan is void and the gate is red; more failing entries than the loan allows is red. A loan is
 * never extended to make the gate green — the records are fixed. `--tighten` lowers a loan to what is left
 * and drops loans that are fully repaid (never raises one).
 *
 * Usage:
 *   node scripts/hist-not-drawn.mjs --check             exit 1 on any unloaned / over-loan / expired failure
 *   node scripts/hist-not-drawn.mjs --list [file-substr] every failing entry, with what it lacks
 *   node scripts/hist-not-drawn.mjs --summary           failing entries per file and refused reason
 *   node scripts/hist-not-drawn.mjs --tighten           lower the loans to the failures that remain
 *   node scripts/hist-not-drawn.mjs --owed              what is still owed on every loan, and days to expiry
 * ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const LOANS_PATH = path.join(ROOT, 'scripts', 'hist-not-drawn-loans.json');

/** where hand-written history records live: every scripts/hist… directory, discovered (walked recursively; JSON
    only). Generated bundles under data/ are not here: they are written FROM these records, so judging the records
    judges them. */
export function recordRoots(root = ROOT) {
  return fs.readdirSync(path.join(root, 'scripts'), { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^hist/.test(d.name)).map((d) => 'scripts/' + d.name).sort();
}

/** the field names under which a record says «this is not drawn». Vocabulary, not a file list. `atomsOutside`
    is NOT one of them: it states the ground belonged to another administration — a claim, drawn by that other. */
export const NOT_DRAWN_FIELDS = ['unresolved', 'stillUnresolved', 'notDrawn', 'withheld', 'deferred', 'pending', 'skip', 'skipped'];

/** reason codes. ALLOWED: the only reason ground may stay undrawn. REFUSED: the retreats history-coverage.md §3 names, with what to do. */
export const ALLOWED_REASONS = {
  'unstated-in-every-source': 'every source in `searched` (≥ MIN_SOURCES, each {source, url, lacks}) was read and none states it',
  'stated-otherwise': 'a source in `searched` ({source, url, states}) states the unit / line / date did not exist — a claim, not a gap',
  'drawn-elsewhere': 'the ground is drawn by another record, named in `drawnBy`',
};
export const REFUSED_REASONS = {
  'parts-misfit': 'the source\'s shape does not fit the parts → use the source\'s shape as it is',
  'list-incomplete': 'a list or source is incomplete → search another source',
  'licence-unknown': 'the licence is unknown → use it (.agents/rules/data-licence-policy.md)',
  'upstream-undated': 'the upstream carries no date → settle the date from the historical record',
  'later': '«in a later PR / round» → fill it within this one',
  'precision': 'not precise enough → draw the best shape at hand, mark it approximate, and raise precision under check:histlineprecision',
};
export const MIN_SOURCES = 2;

/** the refused reasons said in words (en + jp). A backstop, so deliberately narrow: each pattern names the retreat,
    not a topic (a sentence about a date or a licence is not a retreat; «the licence is unknown» as a reason is). */
export const REFUSED_WORDS = [
  ['parts-misfit', /\b(atoms?|parts?|pieces?)\b[^.;|]{0,40}\b(do(es)?n['’]?t fit|do(es)? not (fit|match)|(is|are) too coarse|cannot be (split|declared|assigned)|can['’]?t be split)/i],
  ['parts-misfit', /\bruns? (through|inside) (an |today['’]s )?atoms?\b|\bno atom (carries|follows|has) (that|the|this) line\b/i],
  ['parts-misfit', /\b(do(es)?n['’]?t|do(es)? not) (fit|match)\b[^.;|]{0,40}\b(atoms?|parts?|pieces?)\b/i],
  ['parts-misfit', /部品に(合わ|収まら)ない|部品が粗い|部品を割れない/],
  ['list-incomplete', /\b(list|listing|index|table)\b[^.;|]{0,30}\bincomplete\b/i],
  ['list-incomplete', /(一覧|典拠|表)が不完全/],
  ['licence-unknown', /licen[cs]e[^.;|]{0,30}\b(unknown|unclear|unstated|uncertain)\b|\bunknown licen[cs]e|licen[cs]e (to (verify|check|confirm)|per source)/i],
  ['licence-unknown', /ライセンス(が)?(不明|分からない)/],
  ['upstream-undated', /\b(upstream|dataset|OHM|Natural Earth)\b[^.;|]{0,30}\b(has|gives|carries|states) no date|\bundated upstream/i],
  ['upstream-undated', /上流に日付が(無い|ない)/],
  ['later', /\b(later|future|next|follow-?up|separate|another) (PR|pull request|round|pass|session)\b|\bTODO\b|\bdeferred to\b/i],
  ['precision', /\b(precision|imprecise|accuracy|inaccurate|(error|tolerance) (margin|budget|band)|margin of error|tolerance|not precise enough|too (rough|crude|approximate))\b/i],
  ['precision', /精度|誤差|許容幅|粗すぎ/],
  ['later', /(後|次|別)の ?(PR|回|セッション) ?(で|に回)|後回し/],
];

const isUrl = (u) => typeof u === 'string' && /^https?:\/\/\S+\.\S+/.test(u);
const nonEmpty = (s) => typeof s === 'string' && s.trim().length > 0;

/** what one not-drawn entry lacks; [] when it may stand */
export function judgeEntry(e0) {
  const out = [];
  const e = typeof e0 === 'string' ? { why: e0 } : e0;
  if (!e || typeof e !== 'object') return ['not an object'];
  const r = e.reason;
  if (r == null) out.push('no `reason` code (allowed: ' + Object.keys(ALLOWED_REASONS).join(', ') + ')');
  else if (REFUSED_REASONS[r]) out.push('refused reason `' + r + '`: ' + REFUSED_REASONS[r]);
  else if (!ALLOWED_REASONS[r]) out.push('unknown reason code `' + r + '`');
  const s = e.searched;
  if (r === 'drawn-elsewhere') { if (!nonEmpty(e.drawnBy)) out.push('reason drawn-elsewhere without `drawnBy` (the record that draws it)'); }
  else if (r === 'stated-otherwise') {
    const ok = Array.isArray(s) && s.some((x) => x && nonEmpty(x.source) && isUrl(x.url) && nonEmpty(x.states));
    if (!ok) out.push('reason stated-otherwise without a `searched` entry {source, url, states}');
  } else if (!Array.isArray(s) || !s.length) out.push('no `searched` list of {source, url, lacks}');
  else {
    s.forEach((x, i) => {
      if (!x || typeof x !== 'object') { out.push('searched[' + i + '] is not {source, url, lacks}'); return; }
      if (!nonEmpty(x.source)) out.push('searched[' + i + '] has no source name');
      if (!isUrl(x.url)) out.push('searched[' + i + '] has no http(s) url');
      if (!nonEmpty(x.lacks)) out.push('searched[' + i + '] does not say what was not there (`lacks`)');
    });
    const urls = new Set(s.filter((x) => x && isUrl(x.url)).map((x) => x.url.trim()));
    if (urls.size < MIN_SOURCES) out.push('only ' + urls.size + ' distinct source url(s) searched; at least ' + MIN_SOURCES + ' before ground may stay undrawn');
  }
  const texts = [e.what, e.why, e.needs, ...(Array.isArray(s) ? s.map((x) => x && x.lacks) : [])].filter((t) => typeof t === 'string');
  const said = new Set();
  for (const [code, re] of REFUSED_WORDS) if (!said.has(code) && texts.some((t) => re.test(t))) { said.add(code); out.push('the text gives a refused reason (' + code + '): ' + REFUSED_REASONS[code]); }
  return out;
}

/** every JSON file under the roots */
function* walk(dir) {
  if (!fs.existsSync(dir)) return;
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) yield* walk(p);
    else if (d.isFile() && d.name.endsWith('.json')) yield p;
  }
}

/** the JSON files some script WRITES (a basename quoted on a writeFileSync line of scripts/**.mjs): reports a builder
    makes from the records — e.g. a pilot report that copies the records' skips. Judging the records judges them, and
    judging the copy would count one decision twice. Discovered, not listed: a new report is skipped the day its
    writer exists, and a hand-written record is never skipped because no script writes it. */
export function writtenByScripts(root = ROOT) {
  const out = new Set();
  const visit = (dir) => {
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, d.name);
      if (d.isDirectory()) { if (d.name !== 'node_modules') visit(p); continue; }
      if (!/\.m?js$/.test(d.name)) continue;
      for (const line of fs.readFileSync(p, 'utf8').split('\n')) if (line.includes('writeFileSync(')) for (const m of line.matchAll(/['"`]([\w.-]+\.json)['"`]/g)) out.add(m[1]);
    }
  };
  visit(path.join(root, 'scripts'));
  return out;
}

/** [{file, field, pointer, entry}] — every entry of every not-drawn array, at any depth of a record */
export function collect(root = ROOT, roots = recordRoots(root)) {
  const out = [];
  const seek = (node, ptr, file) => {
    if (Array.isArray(node)) { node.forEach((v, i) => seek(v, ptr + '/' + i, file)); return; }
    if (!node || typeof node !== 'object') return;
    for (const [k, v] of Object.entries(node)) {
      const p = ptr + '/' + k;
      if (!NOT_DRAWN_FIELDS.includes(k)) { seek(v, p, file); continue; }
      /* the shapes a not-drawn decision is written in: a list of entries, one entry ({what|why…}), or one sentence.
         Anything else under the name (a map of settled cases, a list of ids, a flag) is not a decision — read on. */
      if (Array.isArray(v) && v.length && v.every((x) => x && typeof x === 'object' && !Array.isArray(x)))
        v.forEach((entry, i) => out.push({ file, field: k, pointer: p + '/' + i, entry }));
      else if (v && typeof v === 'object' && !Array.isArray(v) && (v.what != null || v.why != null)) out.push({ file, field: k, pointer: p, entry: v });
      else if (typeof v === 'string' && v.trim()) out.push({ file, field: k, pointer: p, entry: v });
      else seek(v, p, file);
    }
  };
  const generated = writtenByScripts(root);
  for (const r of roots) for (const f of walk(path.join(root, r))) {
    if (generated.has(path.basename(f))) continue;
    let doc;
    try { doc = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { continue; }
    seek(doc, '', path.relative(root, f).split(path.sep).join('/'));
  }
  return out;
}

/* ═══ THE GENERATED BUNDLES' OWN REFUSALS ═══════════════════════════════════════════════════════════════════
   A builder can also decide not to draw — and then the decision is not in any hand-written record but in the bundle
   it ships: data/hist-admin-fill.js `refused` ({"ISO3/name": [code]}: one unit it cannot identify) and
   data/hist-coverage-holes.json `years[].holes` (the ground a reader sees blank, with the builder's reason). They
   are read here too, because the reader sees the blank whoever decided it. Found by SHAPE, not by file name: every
   data/hist* bundle (not .gz) whose bytes hold a top-level `refused` map or `years[].holes`.
   A builder's code says why the ground is blank in the builder's words; BUILDER_REASONS classifies each against
   history-coverage.md §3. null = the code names no evidence at all (withheld: the bundle does not say
   which sources were searched). A code mapped to an ALLOWED reason lacks nothing. A code not in the table is red — classify it, do not let it pass unread. */
export const BUILDER_REASONS = {
  /* (hist-fill-unit-dates) data/hist-admin-fill.js decides per unit; a source's own statement that the unit did not
     exist then is a CLAIM, not a gap — the evidence travels in the bundle (`inception` / `lives`, outline-parts.json) */
  'before-own-date': 'stated-otherwise',   /* Wikidata P571 of that unit states it began later */
  'after-own-end': 'stated-otherwise',     /* Wikidata P576 / a reused code's predecessor states its life ended */
  'part-absent': 'stated-otherwise',       /* a cited source states the piece was not part of the unit then */
  'before-formation': 'upstream-undated',  /* an undated unit before its country's verified formation → settle its date */
  'no-identifier': 'parts-misfit',         /* a unit carries no ISO 3166-2 / HASC code → identify it another way */
  'no-outline': 'parts-misfit',            /* the ground lies in no unit of the outline set */
  'withheld': null,
};

function bundleDoc(file) {
  const buf = fs.readFileSync(file);
  const has = (k) => buf.indexOf('"' + k + '":') >= 0;
  if (!has('refused') && !has('holes')) return null;
  const s = buf.toString('utf8');
  const at = s.indexOf('{');
  try { return JSON.parse(s.slice(at, s.lastIndexOf('}') + 1)); } catch (e) { throw new Error(file + ': holds a not-drawn field but does not parse as one JSON object (' + e.message + ')'); }
}

function bundleLacks(code) {
  if (!(code in BUILDER_REASONS)) return ['builder reason `' + code + '` is not classified against history-coverage.md §3 (scripts/hist-not-drawn.mjs BUILDER_REASONS)'];
  const r = BUILDER_REASONS[code];
  /* a builder code that maps to an ALLOWED reason (a source states the unit did not exist) lacks nothing */
  if (r != null && ALLOWED_REASONS[r]) return [];
  if (r == null) return ['the bundle leaves this ground blank (`' + code + '`) without naming the sources searched'];
  return ['refused reason `' + r + '` (builder code `' + code + '`): ' + REFUSED_REASONS[r]];
}

/** [{file, field, pointer, entry, lacks}] — the blanks the shipped bundles declare */
export function collectBundles(root = ROOT) {
  const out = [];
  const dir = path.join(root, 'data');
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir).filter((n) => /^hist/.test(n) && /\.(js|json)$/.test(n)).sort()) {
    const file = 'data/' + name;
    const d = bundleDoc(path.join(dir, name));
    if (!d) continue;
    if (d.refused && typeof d.refused === 'object' && !Array.isArray(d.refused))
      for (const [k, v] of Object.entries(d.refused)) { const code = Array.isArray(v) ? v[0] : v; out.push({ file, field: 'refused', pointer: '/refused/' + k, entry: { what: k, code }, lacks: bundleLacks(code) }); }
    if (Array.isArray(d.years)) for (const y of d.years) for (const [i, h] of (y.holes || []).entries()) {
      // Several reasons can describe different parts of the same country's share of one polity's hole.
      const byCountry = new Map();
      for (const [country, share, code] of h[3] || []) {
        if (country === '*') continue; // The sum of smaller countries carries no individual decision.
        if (!byCountry.has(country)) byCountry.set(country, []);
        byCountry.get(country).push({ share, code });
      }
      for (const [country, reasons] of byCountry) {
        const details = reasons.map(({ share, code }) => share + '% ' + code).join(', ');
        const what = y.year + ' ' + h[0] + ' — ' + country + ' ' + details;
        const lacks = [...new Set(reasons.flatMap(({ code }) => bundleLacks(code)))];
        out.push({ file, field: 'holes', pointer: '/years/' + y.year + '/holes/' + i + '/' + country, entry: { what }, lacks });
      }
    }
  }
  return out;
}

/** failing entries grouped by file+field, judged against the loans */
export function evaluate(entries, loans, today) {
  const failing = entries.map((x) => ({ ...x, lacks: x.lacks || judgeEntry(x.entry) })).filter((x) => x.lacks.length);
  const groups = new Map();
  for (const x of failing) { const k = x.file + '#' + x.field; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); }
  const byKey = new Map((loans || []).map((l) => [l.file + '#' + l.field, l]));
  const red = [], excused = [], repaid = [];
  for (const [k, xs] of groups) {
    const l = byKey.get(k);
    if (!l) red.push({ key: k, n: xs.length, why: 'no loan', xs });
    else if (!(String(l.expires) > today)) red.push({ key: k, n: xs.length, why: 'loan expired ' + l.expires, xs });
    else if (xs.length > l.count) red.push({ key: k, n: xs.length, why: 'loan allows ' + l.count, xs });
    else excused.push({ key: k, n: xs.length, loan: l });
  }
  for (const [k, l] of byKey) if (!groups.has(k) || groups.get(k).length < l.count) repaid.push({ key: k, left: groups.has(k) ? groups.get(k).length : 0, loan: l });
  return { entries: entries.length, failing, red, excused, repaid };
}

const today = () => new Date().toISOString().slice(0, 10);
const readLoans = () => (fs.existsSync(LOANS_PATH) ? JSON.parse(fs.readFileSync(LOANS_PATH, 'utf8')) : []);

function main(argv) {
  const entries = [...collect(), ...collectBundles()];
  const loans = readLoans();
  const res = evaluate(entries, loans, today());
  if (argv.includes('--list')) {
    const filt = argv[argv.indexOf('--list') + 1];
    for (const x of res.failing) if (!filt || filt.startsWith('--') || x.file.includes(filt))
      console.log(x.file + ' ' + x.pointer + '  «' + String(x.entry.what || x.entry.name || x.entry.id || x.entry).slice(0, 90) + '»\n    - ' + x.lacks.join('\n    - '));
    return 0;
  }
  if (argv.includes('--owed')) {
    /* what is still owed on every loan: entries left / lent, days to expiry — the list a region session works from */
    const left = new Map();
    for (const x of res.failing) left.set(x.file + '#' + x.field, (left.get(x.file + '#' + x.field) || 0) + 1);
    const t = Date.parse(today());
    const rows = loans.map((l) => ({ k: l.file + '#' + l.field, left: left.get(l.file + '#' + l.field) || 0, lent: l.count, expires: l.expires, days: Math.round((Date.parse(l.expires) - t) / 864e5) }))
      .sort((a, b) => b.left - a.left || a.k.localeCompare(b.k));
    for (const r of rows) console.log(String(r.left).padStart(5) + ' / ' + String(r.lent).padEnd(5) + ' ' + r.expires + ' (' + r.days + 'd)  ' + r.k);
    console.log('owed: ' + rows.reduce((a, r) => a + r.left, 0) + ' of ' + rows.reduce((a, r) => a + r.lent, 0) + ' lent, in ' + rows.filter((r) => r.left).length + ' loan(s)');
    return 0;
  }
  if (argv.includes('--summary')) {
    const codes = {};
    for (const x of res.failing) for (const l of x.lacks) { const m = l.match(/refused reason[^`(]*[`(]([a-z-]+)/); if (m) codes[m[1]] = (codes[m[1]] || 0) + 1; }
    const per = {};
    for (const x of res.failing) per[x.file + '#' + x.field] = (per[x.file + '#' + x.field] || 0) + 1;
    console.log(JSON.stringify({ entries: res.entries, failing: res.failing.length, refusedReasonsInText: codes, perFile: per }, null, 1));
    return 0;
  }
  if (argv.includes('--tighten')) {
    const left = new Map();
    for (const x of res.failing) left.set(x.file + '#' + x.field, (left.get(x.file + '#' + x.field) || 0) + 1);
    const next = loans.map((l) => ({ ...l, count: Math.min(l.count, left.get(l.file + '#' + l.field) || 0) })).filter((l) => l.count > 0);
    fs.writeFileSync(LOANS_PATH, JSON.stringify(next, null, 1) + '\n');
    console.log('hist-not-drawn: loans ' + loans.reduce((a, l) => a + l.count, 0) + ' → ' + next.reduce((a, l) => a + l.count, 0) + ' entries, ' + next.length + ' file(s)');
    return 0;
  }
  for (const r of res.red) {
    console.error('✗ ' + r.key + ': ' + r.n + ' not-drawn entr' + (r.n === 1 ? 'y' : 'ies') + ' fail (' + r.why + ')');
    for (const x of r.xs.slice(0, 5)) console.error('    ' + x.pointer + ' «' + String(x.entry.what || '').slice(0, 80) + '»: ' + x.lacks.join('; '));
    if (r.xs.length > 5) console.error('    … ' + (r.xs.length - 5) + ' more: node scripts/hist-not-drawn.mjs --list ' + r.key.split('#')[0]);
  }
  const owed = res.excused.reduce((a, x) => a + x.n, 0);
  const soonest = res.excused.map((x) => x.loan.expires).sort()[0];
  if (res.repaid.length) console.log('hist-not-drawn: ' + res.repaid.length + ' loan(s) can be lowered — node scripts/hist-not-drawn.mjs --tighten');
  console.log('hist-not-drawn: ' + res.entries + ' not-drawn entries read · ' + (res.entries - res.failing.length) + ' meet history-coverage.md §3 · ' + owed + ' on loan' + (soonest ? ' (earliest expiry ' + soonest + ')' : '') + ' · ' + res.red.reduce((a, r) => a + r.n, 0) + ' red');
  return res.red.length ? 1 : 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) process.exit(main(process.argv.slice(2)));
