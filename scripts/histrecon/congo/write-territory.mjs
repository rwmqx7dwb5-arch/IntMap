import fs from 'node:fs';
import { INLAND_KM, markRing, water } from '../../build-border-coast.mjs';
import { archivalEdgeKey } from '../../../js/hist-archival-territory.js';
import { territory } from '../../histsurveys/congo.mjs';

export const GOVERNANCE = {
  'data/hist-congo-territory.json': {
    period: { start: '1888-08-01', end: '1960-06-30' },
    extent: 'Dated exterior outlines of the Congo Free State and Belgian Congo',
    method: 'Share the digitized exterior from the dated archival map between the national and subdivision layers.',
    resolution: 'Unabbreviated digitized source trace. The scale and georeferencing controls are held with the source.',
    completeness: 'Only dated and documented outlines. The separately leased Lado Enclave is outside the Congo Free State footprint.',
    upstreams: [
      {
        "publisher": "A.-J. Wauters, Le Mouvement géographique",
        "url": "https://libcatalog.ugent.be/view/iiif/presentation/32RUG_INST/12295196860009161/canvas/13295196070009161?iiifVersion=3",
        "licence": "unknown",
        "licenceUrl": "https://libcatalog.ugent.be/view/iiif/presentation/32RUG_INST/12295196860009161/canvas/13295196070009161?iiifVersion=3",
        "attribution": false,
        "creditRequired": false,
        "paidBy": "A.-J. Wauters — Carte de l’État indépendant du Congo (1889)"
      },
      {
        "publisher": "A.-J. Wauters, Le Mouvement géographique",
        "url": "https://research.dial.uclouvain.be/server/api/core/bitstreams/42dd30f6-e4d3-4c15-bdc0-486f4e2b6b14/content#page=56",
        "licence": "Public domain",
        "licenceUrl": "https://creativecommons.org/publicdomain/mark/1.0/",
        "attribution": false,
        "creditRequired": false,
        "paidBy": "A.-J. Wauters — Croquis politique de l’État indépendant du Congo (1895)"
      },
      {
        "publisher": "J.-L. Goffart",
        "url": "https://www.dekamer.be/FLWB/PDF/digidoc/DPS/K3040/K30400005/K30400005.pdf#page=176",
        "licence": "Public domain",
        "licenceUrl": "https://creativecommons.org/publicdomain/mark/1.0/",
        "attribution": false,
        "creditRequired": false,
        "paidBy": "J.-L. Goffart — Carte politique de l’État indépendant du Congo (1907)"
      },
      {
        "publisher": "Hector d’Espouy, Royal Museum for Central Africa",
        "url": "https://www.bimcc.org/mih66",
        "licence": "unknown",
        "licenceUrl": "https://www.bimcc.org/mih66",
        "attribution": false,
        "creditRequired": false,
        "paidBy": "Hector d’Espouy — Congo Belge, Carte Politique (1910)"
      },
      {
        "publisher": "Belgian Chamber of Representatives",
        "url": "https://www.dekamer.be/digidoc/DPS/K3049/K30490656/K30490656.pdf#page=33",
        "licence": "Public domain",
        "licenceUrl": "https://creativecommons.org/publicdomain/mark/1.0/",
        "attribution": false,
        "creditRequired": false,
        "paidBy": "Belgian Chamber of Representatives — Ruzizi–Kivu frontier map (1910–1911)",
        "role": "geometry-limit"
      },
      {
        "publisher": "J. Dosseray, Royal Museum for Central Africa",
        "url": "https://www.enseignons.be/media/app/uploads/BELvue_dossier_-_La_colonisation_belge_en_Afrique_centrale_4.pdf#page=28",
        "licence": "unknown",
        "licenceUrl": "https://www.enseignons.be/media/app/uploads/BELvue_dossier_-_La_colonisation_belge_en_Afrique_centrale_4.pdf#page=28",
        "attribution": false,
        "creditRequired": false,
        "paidBy": "J. Dosseray — Nouvelle carte officielle du Congo belge (1912)"
      },
      {
        "publisher": "Belgian Ministry of Colonies, Cartographic Service",
        "url": "https://collections.lib.uwm.edu/digital/collection/agdm/id/34222",
        "licence": "unknown",
        "licenceUrl": "https://collections.lib.uwm.edu/digital/collection/agdm/id/34222",
        "attribution": false,
        "creditRequired": false,
        "paidBy": "Belgian Ministry of Colonies — Congo belge, four sheets (1926)"
      },
      {
        "publisher": "Belgian Ministry of Colonies, Cartographic Service",
        "url": "https://hdl.handle.net/2268.1/2707",
        "licence": "Public domain",
        "licenceUrl": "https://creativecommons.org/publicdomain/mark/1.0/",
        "attribution": false,
        "creditRequired": false,
        "paidBy": "Belgian Ministry of Colonies — Congo belge, carte politique et administrative (1940)"
      },
      {
        "publisher": "Belgian Ministry of Colonies, Cartographic Service",
        "url": "https://donum.uliege.be/handle/2268.1/10600?locale=en",
        "licence": "Public domain",
        "licenceUrl": "https://creativecommons.org/publicdomain/mark/1.0/",
        "attribution": false,
        "creditRequired": false,
        "paidBy": "Belgian Ministry of Colonies — Le Congo belge, Les transports publics (1957 base map)"
      },
      {
        "publisher": "U.S. Department of Agriculture, Foreign Agriculture Service",
        "url": "https://esmis.nal.usda.gov/sites/default/release-files/jq085j963/sf2688339/z603r1764/ERSF-03-07-1962_The_Agricultural_Economy_of_the_Belgian_Congo_and_Ruanda-Urundi.pdf#page=5",
        "licence": "Public domain",
        "licenceUrl": "https://creativecommons.org/publicdomain/mark/1.0/",
        "attribution": false,
        "creditRequired": false,
        "paidBy": "U.S. Department of Agriculture — Belgian Congo and Ruanda-Urundi (1960)"
      }
    ],
    accuracy: 'The boundary follows each source at its resolution. Coastline and segments withheld by the source review are omitted from the national and subdivision strokes.',
    cadence: 'static',
    cadenceBasis: { kind: 'measured', observed: 'archival outlines and their documented dates checked on 2026-12-05', expires: 'when a finer dated exterior becomes available', canon: 'scripts/histsurveys/congo.mjs territory' },
    retrievedAt: '2026-12-05', generatedAt: '2026-12-05', asOf: '1888–1960',
    schema: 'scripts/histrecon/congo/topology.mjs',
    priority: { rank: 'dated archival map', over: 'The 1910 parliamentary map limits uncertain territory without supplying a national boundary stroke.' },
    quality: { rows: 13, missing: 0, outOfRange: 0, duplicates: 0 },
    builtBy: 'scripts/histrecon/congo/write-territory.mjs',
  },
};

const result = territory();
const sea = water();
for (const epoch of result.epochs) {
  const withheld = new Set((epoch.withheld || []).map(([a,b]) => archivalEdgeKey(a,b)));
  epoch.strokeOmissions = [];
  epoch.coords.forEach((polygon, p) => polygon.forEach((ring, r) => {
    const cuts = withheld.size ? ring.slice(1).flatMap((b,i) => withheld.has(archivalEdgeKey(ring[i],b)) ? [i] : []) : null;
    const mark = markRing(sea, ring, INLAND_KM, cuts);
    if (mark === 1) return;
    const runs = mark || [];
    for (let i = 0; i < ring.length - 1; i++) {
      if (!runs.some(([a,b]) => i >= a && i < b)) epoch.strokeOmissions.push([p,r,i]);
    }
  }));
}
const output = new URL('../../../data/hist-congo-territory.json', import.meta.url);
fs.writeFileSync(output, JSON.stringify({
  src: result.source.title,
  ...GOVERNANCE['data/hist-congo-territory.json'],
  ...result,
}) + '\n');
console.log(`Congo territorial archive: ${result.epochs.length} dated outlines`);
