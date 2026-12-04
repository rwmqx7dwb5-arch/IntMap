import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { sameLandClaims } from '../scripts/build-hist-admin-recon.mjs';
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
});
