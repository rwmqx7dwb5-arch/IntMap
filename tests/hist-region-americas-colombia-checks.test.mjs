import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { sameLandClaims } from '../scripts/build-hist-admin-recon.mjs';
import { applySpans, spanLines, spanProblems } from '../scripts/histadmin/spans.mjs';
import { checkDossier } from '../scripts/histrecon/dossier-check.mjs';

const scope = { from: '1905-06-15', to: '1908-09-30' };
const atoms = [{ id: 'a', group: 'all' }, { id: 'b', group: 'all' }];
const makeDossier = (atomSet, atomIds, parts) => ({
  country: 'COL',
  atomSet,
  atomIds,
  scope,
  units: [{
    id: 'unit',
    names: { en: 'Department', ja: '県' },
    spans: [{
      from: scope.from,
      atoms: parts,
      sources: [{ url: 'https://example.org/record', says: 'Scope validation fixture.' }]
    }]
  }]
});

test('explicit atom scope checks the partition and refuses invalid scope or ownership', () => {
  const D = makeDossier('adm2', ['a'], ['a']);
  const errors = (dossier) => checkDossier(dossier, { COL: atoms }).err.join('\n');
  assert.equal(errors(D), '');
  assert.match(errors(makeDossier('adm2', ['a', 'b'], ['a'])), /atom b .* belongs to no unit/);
  assert.match(errors(makeDossier('adm2', ['a'], ['b'])), /unknown atom b/);
  assert.match(errors(makeDossier('adm2', ['a', 'unknown'], ['a'])), /atomIds: unknown atom unknown/);
  assert.match(errors(makeDossier('adm2', ['a', 'a'], ['a'])), /duplicate ids/);
  assert.match(errors(makeDossier('adm2', [], ['a'])), /nonempty list/);
  assert.match(errors({ ...D, atomGroups: ['all'] }), /cannot be combined/);
});

test('dated dossiers on one atom set can cover disjoint places on the same date', () => {
  const first = { file: 'one', D: makeDossier('adm2', ['a'], ['a']), atoms };
  const checkPair = (set, ids) => sameLandClaims([first, { file: 'two', D: makeDossier(set, ids, ids), atoms }]);
  assert.deepEqual(checkPair('adm2', ['b']), []);
  assert.match(checkPair('adm2', ['a']).join('\n'), /atom a .* overlapping scope/);
  assert.match(checkPair('adm1', ['b']).join('\n'), /overlapping scopes on different atom sets/);
});

test('the historical Huila boundary admits the former Cauca strip on 1 January 1908', () => {
  const dossier = (slug) => JSON.parse(readFileSync(new URL('../scripts/histrecon/dossiers/COL-' + slug + '.json', import.meta.url), 'utf8'));
  const westBank = dossier('atlantico-1905');
  const before = dossier('huila-1905');
  const after = dossier('huila-1908');
  assert.deepEqual(westBank.scope, scope);
  assert.equal(westBank.atomIds.length, 23);
  assert.equal(westBank.units[0].spans[0].to, '1908-10-01');
  assert.equal(before.atomIds.length, 32);
  assert.equal(after.atomIds.length, 37);
  assert.equal(before.units[0].spans[0].to, '1908-01-01');
  assert.equal(after.units[0].spans[0].from, '1908-01-01');
  assert.equal(after.units[0].spans[0].to, '1908-10-01');
  assert.ok(before.atomIds.every((id) => after.atomIds.includes(id)));
  const neiva = after.units[1];
  assert.equal(neiva.names.en, 'Neiva Department');
  assert.equal(neiva.spans[0].from, '1908-10-01');
  assert.equal(neiva.spans[0].to, '1910-05-01');
  assert.deepEqual(neiva.spans[0].atoms, after.units[0].spans[0].atoms);
});

test('the restored Huila outline starts in May 1910 in both the area and the observed tile calendar', () => {
  const path = new URL('../data/hist-admin-edges.json', import.meta.url);
  const spans = JSON.parse(readFileSync(path, 'utf8')).spans.filter(review => review.id === 2898350);
  assert.equal(spans.length, 1);
  const ledger = { spans };
  const b = { feats:[['Huila', 4, 1905, 1, 1, 9999, 12, 31, [[0]], {}, 2898350]],
    dates:{ 2898350:{ start:{ raw:'1905' } } } };
  applySpans([{ file:'data/hist-admin1.js', data:b }], ledger);
  assert.deepEqual(b.feats[0].slice(2, 5), [1910, 5, 1]);
  assert.equal(b.dates[2898350].start.raw, '1905');
  assert.equal(b.dates[2898350].start.corrected.at, '1910-05-01');
  assert.deepEqual(spanProblems([{ file:'data/hist-admin1.js', b }], ledger, (text, year) => text.includes(String(year))), []);
  assert.deepEqual(spanLines([4], ledger), [{
    id:2898350, edge:'start', raw:'1905-01-01', at:'1910-05-01', ways:spans[0].ways, level:4, opposite:null,
  }]);
});

test('the archipelago changes administrations on the three legal effective dates', () => {
  const load = file => JSON.parse(readFileSync(new URL('../scripts/histrecon/dossiers/' + file, import.meta.url), 'utf8'));
  const early = load('COL-departments-1910.json');
  const late = load('COL.json');
  const span = (dossier, id) => dossier.units.find(unit => unit.id === id).spans[0];
  const intendancy = span(early, 'COL:SanAndres@1912');
  const special = span(early, 'COL:SanAndresSpecial@1972');
  const continuing = span(late, 'COL:SanAndresSpecial@1972');
  const department = span(late, 'COL:SanAndres@1977');
  const bolivar = early.units.find(unit => unit.id === 'COL:Bolivar@1910');
  const oldBolivar = bolivar.spans.find(period => period.to === '1913-01-01');
  const newBolivar = bolivar.spans.find(period => period.from === '1913-01-01');
  assert.equal(intendancy.from, oldBolivar.to);
  assert.ok(intendancy.atoms.every(id => oldBolivar.atoms.includes(id) && !newBolivar.atoms.includes(id)));
  assert.equal(intendancy.to, '1972-02-08');
  assert.equal(special.from, intendancy.to);
  assert.deepEqual(special.atoms, intendancy.atoms);
  assert.equal(continuing.from, late.scope.from);
  assert.equal(continuing.to, '1991-07-07');
  assert.equal(department.from, continuing.to);
  assert.deepEqual(department.atoms, continuing.atoms);
});
