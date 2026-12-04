import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const dossier = JSON.parse(readFileSync(new URL('../scripts/histrecon/dossiers/FRA-departements-1943.json', import.meta.url), 'utf8'));

function spanAt(department, date) {
  if (date < dossier.scope.from || date > dossier.scope.to) return;
  const unit = dossier.units.find((candidate) => candidate.id === 'FRA:' + department + '@1943');
  return unit?.spans.find((span) => span.from <= date && (span.to === null || date < span.to));
}

test('French department outlines disclose the remaining differences at commune transfers', () => {
  const aisneBefore = spanAt('aisne', '1973-08-31');
  const aisneAfter = spanAt('aisne', '1973-09-01');
  const nordBefore = spanAt('nord', '1973-08-31');
  const nordAfter = spanAt('nord', '1973-09-01');
  const marneBefore = spanAt('marne', '1974-12-31');
  const marneAfter = spanAt('marne', '1975-01-01');

  for (const span of [aisneBefore, aisneAfter, nordBefore, marneBefore, marneAfter]) {
    assert.equal(span.line.certainty, 'approximate');
  }
  assert.match(aisneBefore.line.note, /Escaufourt and Gernicourt/);
  assert.match(aisneAfter.line.note, /omits Gernicourt/);
  assert.match(nordBefore.line.note, /includes Escaufourt/);
  assert.equal(nordAfter.line, undefined);
  assert.match(marneBefore.line.note, /omits Sainte-Livière/);
  assert.match(marneAfter.line.note, /includes Gernicourt/);
  assert.doesNotMatch(marneAfter.line.note, /Sainte-Livière/);

  for (const date of [dossier.scope.from, dossier.scope.to]) {
    const calvados = spanAt('calvados', date);
    const manche = spanAt('manche', date);
    assert.equal(calvados.line.certainty, 'approximate');
    assert.equal(manche.line.certainty, 'approximate');
    assert.match(calvados.line.note, /omits the 13\.45 km² of Pont-Farcy/);
    assert.match(manche.line.note, /includes the 13\.45 km² of Pont-Farcy/);
  }
  assert.equal(spanAt('calvados', '1942-12-31'), undefined);
  assert.equal(spanAt('manche', '1976-01-01'), undefined);
});
