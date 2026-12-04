import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const dossier = name => JSON.parse(readFileSync(new URL('../scripts/histrecon/dossiers/' + name + '.json', import.meta.url)));
const early = dossier('CHL-provinces-1928');
const late = dossier('CHL');
const active = (spans, date) => spans.find(span => span.from <= date && (!span.to || date < span.to));
const firstLevelAt = (date, atom) => early.units.find(unit => active(unit.spans, date)?.atoms.includes(atom))?.id;

test('Chile restores the provinces on the respective dates of publication', () => {
  const starts = Object.fromEntries(early.units.map(unit => [unit.id, unit.spans[0].from]));
  assert.equal(starts['CHL:Valparaiso@1928'], '1936-11-26');
  assert.equal(starts['CHL:Curico@1928'], '1936-12-10');
  assert.equal(starts['CHL:Linares@1928'], '1936-12-10');
});

test('Regionalisation switches Guaitecas, San Pedro and Alhué on their own dates', () => {
  const guaitecas = 'CHL-ADM3-31580391B25445680924192';
  const sanPedro = 'CHL-ADM3-31580391B97834622040490';
  const alhue = 'CHL-ADM3-31580391B26249790717390';
  assert.equal(firstLevelAt('1975-11-03', guaitecas), 'CHL:Chiloe@1928');
  assert.equal(firstLevelAt('1975-11-04', guaitecas), 'CHL:RegionXI@1974');
  assert.equal(firstLevelAt('1976-01-01', guaitecas), 'CHL:RegionXI@1974');
  for (const atom of [sanPedro, alhue]) {
    assert.equal(firstLevelAt('1976-01-06', atom), 'CHL:RegionAM@1974');
    assert.equal(firstLevelAt('1976-01-07', atom), 'CHL:RegionVI@1974');
  }
});

test('Aysén continues on both sides of the final award and only its earlier outline carries the claim caveat', () => {
  const aysen = late.units.find(unit => unit.id === 'CHL:Aysen@1979');
  const before = active(aysen.spans, '1995-10-12');
  const after = active(aysen.spans, '1995-10-13');
  assert.deepEqual(before.atoms, after.atoms);
  assert.match(before.line.note, /valley Chile claimed/);
  assert.match(after.line.note, /Southern Patagonian Ice Field/);
});
