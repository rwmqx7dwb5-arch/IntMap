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
import { cellErased, hasLabel, judge, sweepYears, SWEEP_FROM, SWEEP_TO, OTHER_INSTRUMENTS, LEDGER } from '../scripts/hist-region-cover.mjs';
import { collectBundles, evaluate, BUILDER_REASONS, REFUSED_REASONS, ALLOWED_REASONS } from '../scripts/hist-not-drawn.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('a cell under the same polity as Now, in a present unit, undrawn, with no later founding, is erased', () => {
  assert.equal(cellErased({ same: true, unit: true, drawn: false, inception: null, year: 1900 }), true);
  /* no recorded founding is evidence of continuity, not an exemption */
  assert.equal(cellErased({ same: true, unit: true, drawn: false, inception: undefined, year: 1900 }), true);
  assert.equal(cellErased({ same: true, unit: true, drawn: false, inception: 18500101, year: 1900 }), true);
});

test('a recorded change exempts the cell: another polity, a later founding, or the unit is drawn', () => {
  assert.equal(cellErased({ same: false, unit: true, drawn: false, inception: null, year: 1900 }), false);
  assert.equal(cellErased({ same: true, unit: true, drawn: false, inception: 19491001, year: 1900 }), false);
  assert.equal(cellErased({ same: true, unit: true, drawn: true, inception: null, year: 1900 }), false);
  assert.equal(cellErased({ same: true, unit: false, drawn: false, inception: null, year: 1900 }), false);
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

test('bundle readers: refused and holes in a data/hist* bundle are read as not-drawn entries; a source-stated absence lacks nothing', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'histnd-'));
  try {
    fs.mkdirSync(path.join(tmp, 'data'));
    fs.writeFileSync(path.join(tmp, 'data', 'hist-x.js'), 'window.X = ' + JSON.stringify({ refused: { 'AAA/Unit one': ['no-identifier'], BB: 'withheld' } }) + ';\n');
    fs.writeFileSync(path.join(tmp, 'data', 'hist-holes.json'), JSON.stringify({ years: [{ year: 1900, holes: [['Qing', 50, 1, [['CN', 40, 'before-formation', 18860101], ['JP', 20, 'before-own-date', 18881203], ['*', 10, 'mixed']]]] }] }));
    fs.writeFileSync(path.join(tmp, 'data', 'hist-y.js.gz'), 'not read');
    fs.writeFileSync(path.join(tmp, 'data', 'histXjs'), '{"refused":{"ZZ":"withheld"}}');
    const got = collectBundles(tmp);
    assert.deepEqual(got.map((x) => x.field + ':' + (x.field === 'holes' ? x.pointer.split('/').slice(-2, -1)[0] : x.entry.what)).sort(), ['holes:CN', 'holes:JP', 'refused:AAA/Unit one', 'refused:BB']);
    /* a unit a source states did not exist yet (before-own-date → stated-otherwise) is a claim, not a blank */
    assert.deepEqual(got.find((x) => x.pointer.includes('/JP/')).lacks, []);
    assert.ok(got.filter((x) => !x.pointer.includes('/JP/')).every((x) => x.lacks.length), 'every other builder blank is red until it names its sources');
    const ev = evaluate(got, [], '2026-12-03');
    assert.ok(ev.red.length >= 2);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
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
