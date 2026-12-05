/* tests/hist-reconstruction-checks.test.mjs — IntMap's own reconstruction of historical first-level divisions
   (scripts/build-hist-admin-recon.mjs, scripts/histrecon/, docs/HIST-RECONSTRUCTION.md).

   The machine half of the review must REFUSE what the method forbids — a gap, a double claim, a count the
   sources contradict, a span without a source — and the shipped record must yield and be yielded to in the
   stated order. Each refusal is exercised by mutating a dossier that passes. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkDossier, norm } from '../scripts/histrecon/dossier-check.mjs';
import * as reconBuild from '../scripts/build-hist-admin-recon.mjs';
import { HIST_ADMIN_GAPS } from '../js/border-coast.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = [{ url: 'https://example.org/law', says: 'the law creates the units', accessed: '2026-10-05' }];
const CAT = { XXA: [{ id: 'A1', name: 'a1' }, { id: 'A2', name: 'a2' }, { id: 'A3', name: 'a3' }] };
/* a passing dossier: A3 split from A2 on 2000-01-01; before it, the parent is A2 ∪ A3 */
const good = () => ({
  country: 'XXA', atomSet: 'test', scope: { from: '1990-01-01', to: '2019-12-31' },
  units: [
    { id: 'u1', names: { en: 'One', ja: '一' }, spans: [{ from: '1990-01-01', precision: 'day', to: null, atoms: ['A1'], sources: src }] },
    { id: 'u2', names: { en: 'Two', ja: '二' }, spans: [
      { from: '1990-01-01', precision: 'day', to: '2000-01-01', atoms: ['A2', 'A3'], sources: src },
      { from: '2000-01-01', precision: 'day', to: null, atoms: ['A2'], sources: src }] },
    { id: 'u3', names: { en: 'Three', ja: '三' }, spans: [{ from: '2000-01-01', precision: 'day', to: null, atoms: ['A3'], sources: src }] },
  ],
  counts: [{ date: '1995-06-01', n: 2, sources: src }, { date: '2005-06-01', n: 3, sources: src }],
});

test('① a dossier that states a partition, its counts and a source per span passes', () => {
  const r = checkDossier(good(), CAT);
  assert.deepEqual(r.err, []);
});

test('authored names reject appended parents and written dates while source names stay intact', () => {
  const dossier = { ...good(), country: 'NGA', polityNote: 'The counties of the Colony of Victoria' };
  const cats = { NGA: CAT.XXA };
  for (const [language, name] of [
    ['en', 'County of Bourke (Victoria)'], ['ja', '西部州（ナイジェリア）'],
    ['en', 'Central State (1991–94)'], ['ja', '中部州（1991–94年）'],
    ['en', 'Atacora (department/province, before the 1999 split)'],
    ['ja', 'アタコラ県（1999年分割前）'],
  ]) {
    const u = dossier.units[0];
    u.names = { en: 'One', ja: '一', [language]: name };
    assert.ok(checkDossier(dossier, cats).err.some(e => e.includes('names.' + language)), name);
  }
  dossier.units[0].names = { en: 'District of Aran (Anran)', ja: 'アラン郡', local: 'Distrikt Aran (1991–94)' };
  assert.deepEqual(checkDossier(dossier, cats).err, []);
});

test('② ③ ④ every forbidden shape is refused — gap, double claim, contradicted count, missing source, overlap, unknown atom', () => {
  const cases = {
    gap: (d) => { d.units[2].spans[0].from = '2001-01-01'; d.units[2].spans[0].precision = 'day'; },
    double: (d) => { d.units[0].spans[0].atoms.push('A3'); },
    count: (d) => { d.counts[1].n = 4; },
    source: (d) => { d.units[1].spans[1].sources = []; },
    overlap: (d) => { d.units[1].spans[0].to = '2001-01-01'; },
    unknown: (d) => { d.units[0].spans[0].atoms = ['A9']; },
    precision: (d) => { d.units[0].spans[0].from = '1990'; d.units[0].spans[0].precision = 'day'; },
  };
  for (const [name, mutate] of Object.entries(cases)) {
    const d = good(); mutate(d);
    assert.ok(checkDossier(d, CAT).err.length > 0, name + ' must be refused');
  }
});

test('③ an atom withheld for a window is accepted only when an unresolved entry names it, the window and what was checked', () => {
  const d = good();
  d.units[2].spans[0].from = '2001-01-01';
  d.unresolved = [{ what: 'A3 2000', atoms: ['A3'], from: '2000-01-01', to: '2001-01-01', why: 'the day of the split is not settled', checked: ['the law', 'the gazette'] }];
  d.counts[1].date = '2005-06-01';
  assert.deepEqual(checkDossier(d, CAT).err, []);
  delete d.unresolved[0].checked;
  assert.ok(checkDossier(d, CAT).err.some((m) => /checked/.test(m)));
});

test('documented polity evidence is confined to one whole atom, a dated span and its cited documents', () => {
  const fixture = () => {
    const d = structuredClone(good());
    const span = d.units[2].spans[0];
    span.to = '2010-01-01';
    d.units[2].spans.push({ ...span, from: span.to, to: null });
    span.polityEvidence = { atom: 'A3', gw: 123, sourceUrls: [src[0].url] };
    return { d, span };
  };
  assert.deepEqual(checkDossier(fixture().d, CAT).err, []);
  const invalid = [
    (s) => { s.polityEvidence.atom = 'A1'; },
    (s) => { s.atoms.push('A1'); },
    (s) => { s.to = null; },
    (s) => { s.from = '2000-02-30'; },
    (s) => { s.polityEvidence.gw = '123'; },
    (s) => { s.polityEvidence.sourceUrls = []; },
    (s) => { s.polityEvidence.sourceUrls = ['https://example.org/unlisted']; },
    (s) => { s.clipBounds = [0, 0, 1, 1]; },
  ];
  for (const change of invalid) {
    const { d, span } = fixture();
    change(span);
    assert.ok(checkDossier(d, CAT).err.some((m) => m.includes('polityEvidence')));
  }
});

test('documented polity evidence answers only within its span, without direct or nearby era observations', () => {
  const interval = { from: 19910812, to: 19911101 };
  const evidence = { ...interval, gw: 816 };
  const era = [{ rec: 'cs', gw: 816, s: 19750501, e: 20191231 }];
  const observed = { ...interval, located: 0, nearby: 0 };
  const admits = (query, rows = era, proof = evidence) => reconBuild.documentedPolityAt(proof, rows, query);
  assert.equal(admits(observed), true);
  for (const outside of [{ from: 19910811 }, { to: 19911102 }, { located: 1 }, { nearby: 1 }, { nearby: 2 }]) {
    assert.equal(admits({ ...observed, ...outside }), false);
  }
  assert.equal(admits(observed, [{ ...era[0], gw: 811 }]), false);
  assert.equal(admits(observed, [{ ...era[0], e: 19911031 }]), false);
  assert.equal(admits(observed, [], null), false);
});

test('dates: a year-precision date means its first day and never a day nobody stated', () => {
  assert.equal(norm('1984'), '1984-01-01');
  assert.equal(norm('1984-02'), '1984-02-01');
  assert.throws(() => norm('1984-2-4'));
});

test('precedence: the reconstruction is derived, is yielded to by the present-day carry-back, and yields to every record that is not derived', async () => {
  const g = HIST_ADMIN_GAPS.find((x) => x.reconstructed);
  assert.ok(g && g.derived === true && g.file === 'data/hist-admin-recon.js');
  const fill = fs.readFileSync(path.join(ROOT, 'scripts', 'build-hist-admin-fill.mjs'), 'utf8');
  assert.match(fill, /g\.derived === false \|\| g\.reconstructed/, 'recordFiles() must hand the reconstruction to the fill as a record it yields to');
  const recon = fs.readFileSync(path.join(ROOT, 'scripts', 'build-hist-admin-recon.mjs'), 'utf8');
  /* (hist-recon-regions) …in any region's file: every reconstructed gap entry is left out of what it yields to */
  assert.match(recon, /recordFiles\(\)\.filter\(\(f\) => !RECON_GAPS\.some\(\(g\) => g\.file === f\)\)/, 'the reconstruction must never yield to its own previous build, in any region');
});

test('the committed dossiers pass and every shipped row lies inside a span its dossier states (check:histrecon)', () => {
  const out = execFileSync(process.execPath, ['scripts/build-hist-admin-recon.mjs', '--check'], { cwd: ROOT, encoding: 'utf8' });
  assert.match(out, /✓ check:histrecon/);
});

test('the shipped rows carry a date record, an English name and a dossier source; a year is never written as a day', () => {
  const file = path.join(ROOT, 'data', 'hist-admin-recon.js');
  if (!fs.existsSync(file)) return;
  const w = {}; vm.runInNewContext(fs.readFileSync(file, 'utf8'), { window: w });
  const d = w.__HISTADMRECON;
  assert.equal(d.reconstructed, true);
  /* the first build shipped every coordinate as null (a guessed precision of −Infinity) and passed every other test */
  for (const [k, r] of d.rings.entries()) { assert.ok(r.length >= 4, 'ring ' + k + ' has at least 4 points'); for (const c of r) assert.ok(Number.isFinite(c[0]) && Number.isFinite(c[1]) && Math.abs(c[0]) <= 360 && Math.abs(c[1]) <= 90, 'ring ' + k + ' carries a finite, on-earth coordinate'); }
  d.feats.forEach((f, i) => {
    assert.ok(f[9] && f[9].en, 'row ' + i + ' has an English name');
    assert.ok(d.sources[f[10]] && /^https:\/\//.test(d.sources[f[10]].url), 'row ' + i + ' names a dossier source');
    const s = d.dates[i].start;
    assert.ok(s && s.raw && s.precision, 'row ' + i + ' has a start');
    if (!s.derived) assert.equal(String(s.raw).length, s.precision === 'year' ? 4 : s.precision === 'month' ? 7 : 10, 'row ' + i + ' writes its start at the precision it was stated');
  });
});

test('the Naya separates the two documented coastal departments up to the 1910 reorganisation', async () => {
  const { shapesAt } = await import('../js/border-provenance.js');
  function bundle(file, key) {
    const scope = { window: {} };
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'data', file), 'utf8'), scope);
    return scope[key] || scope.window[key];
  }
  function observed(bundle, property, id) {
    const row = bundle.feats.find(feature => feature[property] === id);
    assert.ok(row, id);
    return {
      from: row[2] * 10000 + row[3] * 100 + row[4],
      until: row[5] * 10000 + row[6] * 100 + row[7],
      feature: { geometry: { type: 'MultiPolygon', coordinates: row[8].map(part => part.map(ref => bundle.rings[ref])) } },
    };
  }
  const reconstruction = bundle('hist-admin-recon.js', '__HISTADMRECON');
  const ohm = bundle('hist-admin1.js', '__HISTADM1');
  const original = [
    observed(reconstruction, 11, 'COL:CaliDepartment@1908'),
    observed(reconstruction, 11, 'COL:PopayanDepartment@1908-Pacific'),
  ];
  const succession = [observed(ohm, 10, 2898414), observed(ohm, 10, 2898587)];
  for (const record of original) {
    assert.equal(record.from, 19081001);
    assert.equal(record.until, 19100501);
  }
  for (const record of succession) assert.equal(record.from, 19100501);
  for (const [lng, lat, side] of [
    [-77.0296, 3.8801, 0], // Buenaventura
    [-77.2465, 2.8466, 1], // López de Micay
    [-77.6655, 2.7734, 1], // Timbiquí
    [-77.8869, 2.5717, 1], // Guapi
  ]) {
    const position = { lng, lat };
    for (const [index, record] of original.entries()) assert.equal(shapesAt([record.feature], position, 0).length, Number(side === index));
    for (const [index, record] of succession.entries()) assert.equal(shapesAt([record.feature], position, 0).length, Number(side === index));
  }
});
