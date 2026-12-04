#!/usr/bin/env node
/* ============================================================================
 *  IntMap · the gate on changes after 2019   (present-changes-2020)
 * ----------------------------------------------------------------------------
 *  data/present-changes.json `found` is every change after CShapes' last year three records state
 *  (scripts/build-present-changes.mjs). The map draws today's lines from 2020 (js/time-borders.js
 *  `modernAt`); that is true only while every one of those changes is judged:
 *    boundary    a drawn land line moved — `drawnBy` names how the map draws the earlier line (a
 *                data/cshapes-continuity.json localCourses id), or `pending` says why it is not yet drawn
 *    claim       a declared annexation or claim no state recognises — the drawn line is the recognised one
 *    control     de facto control changed hands — the map draws borders, not front lines or control
 *    rename      a name or code changed, no line moved
 *    maritime    a sea boundary — the map draws land boundaries only
 *    subdivision a first-level unit changed — drawn by the subdivision layers, or said why not
 *  A group (`key` «CC|YYYY-MM-DD», or «<record>|<day>» where no record names a country) unjudged, a
 *  verdict with no `history` or no source, a verdict naming a group that no longer exists, or a
 *  `boundary` naming a drawing that does not exist, fails.
 *
 *  node scripts/present-changes.mjs --check     the gate (offline)
 * ==========================================================================*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const FILE = 'data/present-changes.json';
export const KINDS = ['boundary', 'claim', 'control', 'rename', 'maritime', 'subdivision'];
export const keyOf = (f) => (f.cc || f.ref) + '|' + f.date;

export function problems(doc, courses) {
  const out = [];
  const groups = new Map();
  for (const f of doc.found || []) { const k = keyOf(f); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(f); }
  const judged = new Map();
  for (const r of doc.reviewed || []) {
    const tag = '[' + (r.keys || []).join(', ') + ']';
    if (!Array.isArray(r.keys) || !r.keys.length) { out.push(['present-malformed', 'a verdict names no group']); continue; }
    if (!KINDS.includes(r.kind)) out.push(['present-kind', tag + ': kind «' + r.kind + '» is not one of ' + KINDS.join(', ')]);
    if (!(typeof r.history === 'string' && r.history.length >= 40)) out.push(['present-unreviewed', tag + ': say what happened (`history`)']);
    if (!(Array.isArray(r.sources) && r.sources.length && r.sources.every((s) => s && s.cite))) out.push(['present-unsourced', tag + ': cite the sources']);
    if (r.kind === 'boundary') {
      const ok = r.drawnBy && courses.has(r.drawnBy);
      if (!ok && !(typeof r.pending === 'string' && r.pending.length >= 40)) out.push(['present-undrawn', tag + ': a moved line names the localCourses entry that draws its earlier course (`drawnBy`), or says why it is not drawn yet (`pending`)']);
      if (r.drawnBy && !courses.has(r.drawnBy)) out.push(['present-undrawn', tag + ': drawnBy «' + r.drawnBy + '» is not a localCourses id']);
    }
    for (const k of r.keys) {
      if (!groups.has(k)) out.push(['present-dead', k + ' is judged, but no record states it any more — re-judge or remove it']);
      if (judged.has(k)) out.push(['present-twice', k + ' is judged twice']);
      judged.set(k, r);
    }
  }
  for (const [k, fs_] of groups) if (!judged.has(k)) out.push(['present-unjudged', k + ': ' + fs_.map((f) => f.src + ' ' + f.what).join(' · ').slice(0, 300)]);
  return out;
}

export function read(root = ROOT) {
  const doc = JSON.parse(fs.readFileSync(path.join(root, FILE), 'utf8'));
  const cont = JSON.parse(fs.readFileSync(path.join(root, 'data/cshapes-continuity.json'), 'utf8'));
  return { doc, courses: new Set((cont.localCourses || []).map((c) => c.id)) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { doc, courses } = read();
  const bad = problems(doc, courses);
  for (const [t, m] of bad) console.error('✗ ' + t + ': ' + m);
  const by = {}; for (const r of doc.reviewed || []) by[r.kind] = (by[r.kind] || 0) + r.keys.length;
  const pend = (doc.reviewed || []).filter((r) => r.kind === 'boundary' && !r.drawnBy).length;
  if (bad.length) { console.error('✗ present-changes: ' + bad.length + ' problem(s)'); process.exit(1); }
  console.log('✓ present-changes: ' + (doc.found || []).length + ' finding(s) after 2019 from ' + Object.keys(doc.counts || {}).join(' · ') + ', every group judged — '
    + Object.entries(by).map(([k, n]) => k + ' ' + n).join(', ') + (pend ? '; ' + pend + ' moved line(s) not drawn yet (pending, stated)' : ''));
}
