import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const dossiers = [
  'FRA-departements-1943',
  'FRA-aisne-marne-1976',
  'FRA-calvados-manche-1976',
].map(name => JSON.parse(readFileSync(new URL('../scripts/histrecon/dossiers/' + name + '.json', import.meta.url), 'utf8')));

function assignedTo(atom, day) {
  return dossiers.filter(dossier => day >= dossier.scope.from && day <= dossier.scope.to)
    .flatMap(dossier => dossier.units.flatMap(unit =>
      unit.spans.filter(span => span.from <= day && (span.to === null || day < span.to) && span.atoms.includes(atom))
        .map(span => ({ department: unit.names.en, sources: span.sources }))));
}

test('French commune polygons belong to one department on each side of a stated transfer', () => {
  for (const [atom, before, previous, effective, next] of [
    ['02285', '1973-08-31', 'Aisne', '1973-09-01', 'Nord'],
    ['52210', '1974-06-30', 'Haute-Marne', '1974-07-01', 'Haute-Saône'],
    ['51494', '1974-12-31', 'Marne', '1975-01-01', 'Haute-Marne'],
    ['51664', '1975-12-31', 'Aisne', '1976-01-01', 'Aisne'],
    ['14513', '1975-12-31', 'Calvados', '1976-01-01', 'Calvados'],
  ]) {
    for (const [day, department] of [[before, previous], [effective, next]]) {
      const found = assignedTo('FRA-IGN-' + atom, day);
      assert.deepEqual(found.map(row => row.department), [department], atom + ' on ' + day);
      assert.ok(found[0].sources.some(source => source.title.includes('IGN ADMIN EXPRESS')));
    }
  }
});

test('the Gernicourt and Pont-Farcy windows end on the published dates of transfer', () => {
  for (const [atom, eve, department, nextDay, authority] of [
    ['51664', '2016-12-30', 'Aisne', '2016-12-31', 'JORFTEXT000033724076'],
    ['14513', '2017-12-31', 'Calvados', '2018-01-01', 'JORFTEXT000036266882'],
  ]) {
    const previous = assignedTo('FRA-IGN-' + atom, eve);
    assert.deepEqual(previous.map(row => row.department), [department]);
    assert.ok(previous[0].sources.some(source => source.url.endsWith(authority)));
    assert.deepEqual(assignedTo('FRA-IGN-' + atom, nextDay), []);
  }
});
