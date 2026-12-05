/* tests/hist-region-cover-checks.test.mjs — check:histregioncover (scripts/hist-region-cover.mjs) and the bundle
   readers of check:histnotdrawn (scripts/hist-not-drawn.mjs collectBundles).
   Written against the defect, not the fix: ground that is the same as Now and is left blank in a past year must be
   counted, a new erasure must be red, an expired loan must be red, a drawn unit with no label must be red; and a
   blank a shipped bundle declares (refused / holes / unplaced) must be read by the not-drawn gate like a record. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cellErased, hasLabel, judge, measureAll, sweepYears, SWEEP_FROM, SWEEP_TO, OTHER_INSTRUMENTS, LEDGER } from '../scripts/hist-region-cover.mjs';
import { holes, neGrid } from '../scripts/hist-fidelity.mjs';
import { collectBundles, evaluate, BUILDER_REASONS, REFUSED_REASONS, ALLOWED_REASONS } from '../scripts/hist-not-drawn.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('an undrawn cell under the same polity is counted unless sources state the unit or piece was absent', () => {
  const cell = { same: true, unit: true, drawn: false };
  assert.equal(cellErased(cell), true);
  for (const reason of ['withheld', 'before-formation']) assert.equal(cellErased({ ...cell, reason }), true, reason);
  for (const reason of ['before-own-date', 'after-own-end', 'part-absent']) assert.equal(cellErased({ ...cell, reason }), false, reason);
  assert.equal(cellErased({ ...cell, same: false }), false);
  assert.equal(cellErased({ ...cell, drawn: true }), false);
  assert.equal(cellErased({ ...cell, unit: false }), false);
});

test('a unit named only in another language still has a label; one named in none does not', () => {
  assert.equal(hasLabel(['', 4, 1868, 1, 1, 1920, 1, 1, 0, { ru: 'Тургайская область' }]), true);
  assert.equal(hasLabel(['Stockholm', 4]), true);
  assert.equal(hasLabel(['', 4, 1868, 1, 1, 1920, 1, 1, 0, { ru: ' ' }]), false);
  assert.equal(hasLabel(['', 4]), false);
});

test('the map reader shows the source label when the reader language and English are missing (evaluated)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'js', 'time-admin1.js'), 'utf8');
  const grab = (name) => { const i = src.indexOf('function ' + name + '('); assert.ok(i >= 0, name); let d = 0, j = src.indexOf('{', i); for (let k = j; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) return src.slice(i, k + 1); } throw new Error(name); };
  const make = new Function('HOST', 'IntMapLang', grab('anyLabel') + '\n' + grab('nameOf') + '\nreturn nameOf;');
  const nameOf = make({ lang: 'ja' }, { htmlTag: (l) => l });
  assert.equal(nameOf(['', 4, 0, 0, 0, 0, 0, 0, 0, { ru: 'Тургайская область' }]), 'Тургайская область');
  assert.equal(nameOf(['Turgay', 4, 0, 0, 0, 0, 0, 0, 0, { ja: 'トゥルガイ州', ru: 'x' }]), 'トゥルガイ州');
  assert.equal(nameOf(['Turgay', 4, 0, 0, 0, 0, 0, 0, 0, { ru: 'x' }]), 'Turgay');
});

test('the sweep covers the polity window at both ends', () => {
  const ys = sweepYears();
  assert.equal(ys[0], SWEEP_FROM);
  assert.equal(ys[ys.length - 1], SWEEP_TO);
  assert.ok(ys.length >= 20);
});

const rows = [{ year: 1900, erasedKm2: 100, nameless: 0 }, { year: 1950, erasedKm2: 0, nameless: 0 }];

test('the gate: within the loan is green; more than lent, or an unlent year, is red', () => {
  const ledger = { expires: '2099-01-01', years: { 1900: 100 } };
  assert.deepEqual(judge(rows, ledger, '2026-12-03', ROOT), []);
  assert.ok(judge([{ year: 1900, erasedKm2: 101, nameless: 0 }], ledger, '2026-12-03', ROOT).some((p) => /new erasure/.test(p)));
  assert.ok(judge([{ year: 1910, erasedKm2: 1, nameless: 0 }], ledger, '2026-12-03', ROOT).some((p) => /lends this year nothing/.test(p)));
});

test('the backlog requiring date research is also guarded and expires with the original loan', () => {
  const ledger = { expires: '2026-12-17', years: { 1900: 100 }, unverifiedDates: { 1900: 10 } };
  const measured = { year: 1900, erasedKm2: 0, unverifiedDatesKm2: 10 };
  assert.deepEqual(judge([measured], ledger, '2026-12-16', ROOT), []);
  assert.match(judge([{ ...measured, unverifiedDatesKm2: 11 }], ledger, '2026-12-16', ROOT).join(), /previously missing/);
  assert.match(judge([measured], ledger, '2026-12-17', ROOT).join(), /expired.*10 km²/);
});

test('the gate: an expired loan with erasure left is red; a nameless drawn unit is red', () => {
  const ledger = { expires: '2026-12-17', years: { 1900: 100 } };
  assert.ok(judge(rows, ledger, '2026-12-17', ROOT).some((p) => /expired/.test(p)));
  assert.ok(judge([{ year: 1950, erasedKm2: 0, nameless: 1 }], ledger, '2026-12-03', ROOT).some((p) => /without a name/.test(p)));
});

test('the gate: the border and basemap facets fail when their instrument is gone', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'histcont-'));
  try {
    fs.writeFileSync(path.join(tmp, 'package.json'), '{"scripts":{}}');
    const p = judge([], { years: {} }, '2026-12-03', tmp);
    for (const o of OTHER_INSTRUMENTS) assert.ok(p.some((x) => x.startsWith(o.facet + ':')), o.facet);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  assert.deepEqual(judge([], { years: {} }, '2026-12-03', ROOT), []);
});

test('the shipped ledger lends a date, a reason, and every swept year', () => {
  const l = JSON.parse(fs.readFileSync(LEDGER, 'utf8'));
  assert.match(l.expires, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(l.why.length > 20);
  for (const y of sweepYears()) assert.ok(Number.isFinite(l.years[y]), String(y));
});

test('the 1951 sweep counts tracked present divisions the map already draws', async () => {
  const [row] = await measureAll([1951]);
  const ledger = JSON.parse(fs.readFileSync(LEDGER, 'utf8'));
  assert.deepEqual(judge([row], ledger, ledger.measured), []);
});

test('bundle readers distinguish recorded absence from undrawn ground', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'histnd-'));
  try {
    fs.mkdirSync(path.join(tmp, 'data'));
    fs.writeFileSync(path.join(tmp, 'data', 'hist-x.js'), 'window.X = ' + JSON.stringify({ refused: { 'AAA/Unit one': ['no-identifier'], BB: 'withheld' } }) + ';\n');
    fs.writeFileSync(path.join(tmp, 'data', 'hist-holes.json'), JSON.stringify({ years: [{ year: 1900, holes: [['Qing', 50, 1, [['CN', 40, 'before-formation', 18860101], ['CN', 30, 'withheld'], ['CN', 10, 'before-own-date', 18951025], ['JP', 10, 'before-own-date', 18881203], ['*', 10, 'mixed']]]] }] }));
    fs.writeFileSync(path.join(tmp, 'data', 'hist-y.js.gz'), 'not read');
    fs.writeFileSync(path.join(tmp, 'data', 'histXjs'), '{"refused":{"ZZ":"withheld"}}');
    const got = collectBundles(tmp);
    assert.deepEqual(got.map((x) => x.field + ':' + (x.field === 'holes' ? x.pointer.split('/').at(-1) : x.entry.what)).sort(), ['holes:CN', 'holes:JP', 'refused:AAA/Unit one', 'refused:BB']);
    /* a unit a source states did not exist yet (before-own-date → stated-otherwise) is a claim, not a blank */
    assert.deepEqual(got.find((x) => x.pointer.endsWith('/JP')).lacks, []);
    const cn = got.find((x) => x.pointer.endsWith('/CN'));
    assert.equal(cn.lacks.length, 2);
    assert.match(cn.lacks[0], /before-formation/);
    assert.match(cn.lacks[1], /withheld/);
    assert.match(cn.entry.what, /10% before-own-date/);
    assert.ok(got.filter((x) => !x.pointer.endsWith('/JP')).every((x) => x.lacks.length), 'every other builder blank is red until it names its sources');
    const ev = evaluate(got, [], '2026-12-03');
    assert.ok(ev.red.length >= 2);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('absence reasons below the share threshold survive when their country qualifies', () => {
  const { ucell, units } = neGrid();
  const cid = new Int32Array(ucell.length).fill(-1);
  const cov = new Uint8Array(ucell.length);
  for (const [code, n] of [['US-CA', 92], ['JP-20', 4], ['JP-21', 4]]) {
    let left = n;
    for (let k = 0; k < ucell.length && left; k++) {
      if ((units[ucell[k]]?.code ?? null) !== code) continue;
      cid[k] = 0;
      left--;
    }
    assert.equal(left, 0, String(code));
  }
  const sample = { cells: { cid, cov }, per: [{ ix: 0, nm: 'Example', cells: 100, hit: 0, pct: 0 }] };
  const fill = [{ file: 'data/hist-admin-fill.js', b: { inception: { 'JP-20': 20000101 } } }];
  const reasons = holes(fill, 1950, sample)[0][3].filter(([country]) => country === 'JPN');
  assert.deepEqual(reasons, [['JPN', 4, 'before-own-date', 20000101], ['JPN', 4, 'withheld']]);
});

test('every builder code is classified, and each class is a refused reason or names no source', () => {
  for (const [code, r] of Object.entries(BUILDER_REASONS)) assert.ok(r === null || r in REFUSED_REASONS || r in ALLOWED_REASONS, code);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'histnd-'));
  try {
    fs.mkdirSync(path.join(tmp, 'data'));
    fs.writeFileSync(path.join(tmp, 'data', 'hist-z.json'), JSON.stringify({ refused: { AA: 'a-new-code' } }));
    assert.match(collectBundles(tmp)[0].lacks[0], /not classified/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});
