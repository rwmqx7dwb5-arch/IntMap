/*
 * The metropolitan departments retain the IDs and outlines of the pinned geoBoundaries FRA ADM2
 * dataset (gb-adm2@2026-10-06, commit 9469f09). Five dated commune transfers are independent atoms,
 * so the dossier can assign their land by date. Other administrative transfers are not inferred.
 *
 * Four communes come from the 2026 IGN ADMIN EXPRESS COG WFS. Pont-Farcy comes from the 2017
 * ADMIN EXPRESS COG archive, where its commune still existed before the 2018 transfer.
 * The snapshots keep their INSEE codes and WGS84 geometry at 1e-7° like the base atoms.
 * Only land within the base departments' combined footprint is used.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pc from 'polygon-clipping';
import { catalogue as baseCatalogue, geometries as baseGeometries } from './gb-adm2.mjs';

export const SET = 'fra-dated-transfers@2026-12-04';
export const GB_PARTS = [{ iso: 'FRA', level: 'ADM2' }];
export const RECORD_GB_PARTS = GB_PARTS;

export const SOURCE = {
  publisher: "Institut national de l'information géographique et forestière (IGN)",
  title: 'ADMIN EXPRESS COG 2026 and 2017 — boundaries of five transferred communes',
  url: 'https://www.data.gouv.fr/datasets/admin-express-admin-express-cog-admin-express-cog-carto-admin-express-cog-carto-pe-admin-express-cog-carto-plus-pe',
  licence: 'Licence Ouverte / Open Licence 2.0',
  licenceUrl: 'https://www.data.gouv.fr/pages/legal/licences/etalab-2-0',
  attribution: true,
  creditRequired: true,
  creditRow: 'IGN — ADMIN EXPRESS COG: dated commune transfers',
  retrievedAt: '2026-12-04',
  evidence: {
    service: 'https://data.geopf.fr/wfs',
    layer: 'ADMINEXPRESS-COG.2026:commune_associee_ou_deleguee',
    retrievedAt: '2026-12-04T18:05:11.239Z',
    sourceCRS: 'EPSG:2154',
    rawSHA256: 'c8003055e0094de476dd470918688bc11c49c2777e77eedb9c176d1ae211a5a4',
    snapshot: 'scripts/histrecon/atoms/data/fra-ign-commune-transfers-2026.geojson',
    snapshotSHA256: '007b6f4b420a4394d2997b6b90b10d55316045dfce5600208f01cf546d5f6f5b',
  },
  evidence2017: {
    url: 'https://www.data.gouv.fr/datasets/admin-express-cog-2017-2018-france-entiere',
    archive: 'https://static.data.gouv.fr/resources/admin-express-cog-2017-2018-france-entiere/20260827-145633/2017.zip',
    edition: 2017,
    consolidation: 'La Manufacture des lamas',
    layer: 'COMMUNE',
    codeInsee: '14513',
    sourceCRS: 'EPSG:4326',
    shpRecordSHA256: '13a35794412cec7987629de8b27a04c24dc9da925fd6bb76cc1376d27d88f5d3',
    dbfRecordSHA256: '2940d22828e0a7b48477ed85cc29421e28ba58789c0e67f90e9e8c888296828e',
    lambert93SHA256: '8f711f2f4bc3037711d1f9cc1469cdceb5c77087a12d1bb3b6e65fdbd9048d93',
    snapshot: 'scripts/histrecon/atoms/data/fra-ign-pont-farcy-2017.geojson',
    snapshotSHA256: 'b42f4e02153101f5312de3e8c0a4e986bdfdf9591382eeea90a467b4d505beaf',
  },
};

const ZONES = [
  { code: '02285', id: 'FRA-IGN-02285', name: 'Escaufourt', group: 'Nord' },
  { code: '14513', id: 'FRA-IGN-14513', name: 'Pont-Farcy', group: 'Calvados' },
  { code: '51494', id: 'FRA-IGN-51494', name: 'Sainte-Livière', group: 'Marne' },
  { code: '51664', id: 'FRA-IGN-51664', name: 'Gernicourt', group: 'Aisne' },
  { code: '52210', id: 'FRA-IGN-52210', name: 'Frettes', group: 'Haute-Marne' },
];
const DEPARTMENTS = ['Aisne', 'Nord', 'Marne', 'Haute-Marne', 'Haute-Saône', 'Calvados', 'Manche'];
const wantsFrance = (countries) => !countries?.length || countries.includes('FRA');

function readTransferPolygons(evidence) {
  const bytes = readFileSync(new URL('../../../' + evidence.snapshot, import.meta.url));
  const sha = createHash('sha256').update(bytes).digest('hex');
  if (sha !== evidence.snapshotSHA256) throw new Error(SET + ': IGN transfer snapshot SHA-256 differs: ' + evidence.snapshot);
  return JSON.parse(bytes).features.map((feature) => [feature.properties.code_insee, feature.geometry.coordinates]);
}

export async function catalogue(countries) {
  if (!wantsFrance(countries)) return {};
  const { FRA } = await baseCatalogue(['FRA']);
  return { FRA: [
    ...FRA.map((row) => ({ ...row, group: row.name.trim() })),
    ...ZONES.map(({ id, name, group }) => ({ id, name, group, iso: null })),
  ] };
}

export async function geometries(countries) {
  if (!wantsFrance(countries)) return new Map();
  const { FRA } = await baseCatalogue(['FRA']);
  const result = await baseGeometries(['FRA']);
  const affected = DEPARTMENTS.map((name) => {
    const row = FRA.find((entry) => entry.name === name);
    const polys = row && result.get(row.id);
    if (!polys?.length) throw new Error(SET + ': missing base department ' + name);
    return { id: row.id, polys };
  });

  // Clip each new atom to the original footprint before cutting it out of the old atoms.
  // Intersecting each department first keeps the union operation local to the transferred area.
  const ign = new Map([...readTransferPolygons(SOURCE.evidence), ...readTransferPolygons(SOURCE.evidence2017)]);
  const transfers = ZONES.map(({ id, code }) => {
    const parts = affected.map(({ polys }) => pc.intersection(ign.get(code), polys)).filter((part) => part.length);
    if (!parts.length) throw new Error(SET + ': transfer outside the base footprint ' + id);
    return { id, polys: pc.union(...parts) };
  });
  const masks = transfers.map(({ polys }) => polys);
  for (const { id, polys } of affected) {
    const kept = pc.difference(polys, ...masks);
    if (!kept.length) throw new Error(SET + ': transfer would remove department ' + id);
    result.set(id, kept);
  }
  for (const { id, polys } of transfers) result.set(id, polys);
  return result;
}
