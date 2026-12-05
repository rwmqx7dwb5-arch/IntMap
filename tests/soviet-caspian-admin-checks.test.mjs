import assert from 'node:assert/strict';
import test from 'node:test';
import { area } from '@turf/area';
import { ptInPoly } from '../js/routing-ops.js';
import {
  guryevAdmin1938, locateBuzachi, locateGuryev, navalChart38,
  sourceAdministrativeArea, reviewedAreaWithAdditionalLand,
} from '../scripts/histadmin/caspian-survey-plates.mjs';

test('the 1950 naval chart recovers dry land inside the observed historical coast', () => {
  const republic = sourceAdministrativeArea(2697958);
  const coast = locateBuzachi();
  const checked = reviewedAreaWithAdditionalLand(republic, coast.geometry);
  assert.equal(coast.geometry.type, 'MultiPolygon');
  assert.deepEqual(coast.closure[0], coast.coast.at(-1));
  assert.deepEqual(coast.closure.at(-1), coast.coast[0]);
  assert.ok(area(checked.added) / 1e6 > 7700);
  assert.ok(area(checked.added) / 1e6 < 7725);
  const publishedOblast = sourceAdministrativeArea(2739572);
  const atlasOblast = locateGuryev();
  const observedOblast = reviewedAreaWithAdditionalLand(atlasOblast, coast.geometry).geometry;
  const { confirmedCentres } = navalChart38.landReview;
  assert.equal(confirmedCentres.length, 14);
  for (const point of confirmedCentres) {
    assert.ok(!ptInPoly(point, republic));
    assert.ok(!ptInPoly(point, publishedOblast));
    assert.ok(ptInPoly(point, checked.added));
    assert.ok(ptInPoly(point, checked.geometry));
    assert.ok(ptInPoly(point, observedOblast));
  }
  const openCaspian = [52.3, 46.35];
  assert.ok(!ptInPoly(openCaspian, checked.geometry));
  assert.ok(!ptInPoly(openCaspian, observedOblast));
});

test('the 1944 official atlas puts both Mangyshlak and Guryev under Guryev Oblast', () => {
  const current = sourceAdministrativeArea(2739572);
  const map = locateGuryev();
  for (const p of [[50.26, 44.52], [55.955, 45.316]]) {
    assert.ok(!ptInPoly(p, current));
    assert.ok(ptInPoly(p, map));
  }
  assert.ok(ptInPoly([51.91, 47.1], map));
  assert.ok(!ptInPoly([52.3, 46.35], map));
});

test('the December 1938 state atlas places the original Guryev Oblast on both shores of the bay', () => {
  const { geometry, source, registration } = guryevAdmin1938;
  assert.equal(source.observedAt, '1938-12-01');
  assert.equal(source.scale, 12500000);
  assert.ok(Math.abs(registration.estimatedMainlandAreaKm2 / registration.declaredOblastAreaKm2 - 1) < 0.03);
  assert.ok(ptInPoly([51.91, 47.23], geometry), 'the inland side of Guryev lies in its oblast');
  assert.ok(ptInPoly([50.26, 44.52], geometry), 'Fort Aleksandrovsk is inside Guryev Oblast');
  assert.ok(!ptInPoly([51.37, 51.23], geometry), 'Uralsk remains in West Kazakhstan');
  assert.ok(!ptInPoly([57.18, 50.28], geometry), 'Aktobe is outside');
  assert.ok(!ptInPoly([52.3, 46.35], geometry), 'the open Caspian is outside');
});
