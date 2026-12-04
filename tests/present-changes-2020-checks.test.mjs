/* (present-changes-2020) from 2020 the map draws today's lines; every change after 2019 that ISO 3166/MA, Wikidata
   or OpenHistoricalMap states must be caught and judged — scripts/build-present-changes.mjs, scripts/present-changes.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import { problems, read, keyOf } from '../scripts/present-changes.mjs';
import { isoRows } from '../scripts/build-present-changes.mjs';

const { doc, courses } = read();
const verdict = (k) => (doc.reviewed || []).find((r) => r.keys.includes(k));

test('① the shipped ledger passes: every group of findings after 2019 is judged, sourced and explained', () => {
  assert.deepEqual(problems(doc, courses), []);
  const srcs = new Set(doc.found.map((f) => f.src));
  for (const s of ['wikidata', 'ohm', 'iso']) assert.ok(srcs.has(s), 'no finding from ' + s + ' — a reader went silent');
});

test('② the changes the decision named are caught, and judged as what they are', () => {
  /* the 2022 annexation declarations: a claim, not a moved line */
  for (const k of ['RU|2022-09-30', 'RU|2022-10-04', 'UA|2022-09-30', 'UA|2022-10-04']) assert.equal(verdict(k)?.kind, 'claim', k);
  /* the 2020 Nagorno-Karabakh war: de facto control, caught from Wikidata although OpenHistoricalMap's country relations hold nothing */
  const art = doc.found.filter((f) => /Hadrut|Shahumyan|Kashatagh/.test(f.what));
  assert.equal(art.length, 3);
  for (const f of art) assert.equal(verdict(keyOf(f))?.kind, 'control');
  /* a line that really moved (Hans Island, 2023-12-19) is a boundary, and it says whether the map draws its earlier course */
  const hans = verdict('CA|2023-12-19');
  assert.equal(hans?.kind, 'boundary');
  assert.ok(hans.drawnBy || hans.pending);
});

test('③ the gate refuses what is not judged, a verdict whose finding vanished, and a moved line with no drawing', () => {
  const extra = { ...doc, found: [...doc.found, { src: 'wikidata', cc: 'XX', date: '2030-01-01', what: 'inception of unit «Test»', ref: 'Q1 P571' }] };
  assert.ok(problems(extra, courses).some(([t]) => t === 'present-unjudged'));
  const dead = { ...doc, reviewed: [...doc.reviewed, { keys: ['XX|1999-01-01'], kind: 'rename', history: 'x'.repeat(50), sources: [{ cite: 'x' }] }] };
  assert.ok(problems(dead, courses).some(([t]) => t === 'present-dead'));
  const bare = { ...doc, reviewed: doc.reviewed.map((r) => (r.kind === 'boundary' ? { ...r, pending: undefined, drawnBy: undefined } : r)) };
  assert.ok(problems(bare, courses).some(([t]) => t === 'present-undrawn'));
});

test('④ the ISO reader takes the OBP rows after 2019 and nothing before', () => {
  const wt = `==Changes==
{| class="wikitable"
|-
! Publication
! Date issued
! Changes made
|-
| rowspan="2" | [https://www.iso.org/obp/ui/#iso:code:3166:NO Online Browsing<br />Platform (OBP)]
| 2019-04-09
| '''Code change:'''<br />[[Trøndelag]]: {{mono|NO-23}} → {{mono|NO-50}}
|-
| 2020-11-24
| style="white-space:nowrap" | '''Subdivisions deleted:'''<br />{{mono|NO-01}} [[Østfold]]
|}`;
  const rows = isoRows(wt);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].date, '2020-11-24');
  assert.match(rows[0].what, /NO-01 Østfold/);
});
