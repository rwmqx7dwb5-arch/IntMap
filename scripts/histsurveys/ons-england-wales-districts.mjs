import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { convertOnsInputs, fetchOnsInputs, SOURCE as COUNTY_SOURCE } from './ons-england-wales-counties.mjs';

const EDITION = new URL('./ons-england-wales-district-edition.json', import.meta.url);
const edition = JSON.parse(readFileSync(EDITION, 'utf8'));
const inputs = [edition.referenceGrid, edition.geometry];
const legalBasis = 'Local Government Act 1972 and the England and Wales district orders, checked against the Ordnance Survey register of changes and the 1981 Census boundary edition.';

export const SOURCE = {
  ...COUNTY_SOURCE,
  key: 'ons-england-wales-districts',
  title: 'Historical districts of England and Wales at the 1981 Census and the period stated by the boundary orders',
  url: 'https://www.data.gov.uk/dataset/5a4103a9-a9e7-4c5f-9840-a6ff9c8f1b8b/districts-1981-boundaries-ew',
  citation: 'Source: Office for National Statistics licensed under the Open Government Licence v.3.0. Contains OS data © Crown copyright and database right 2026. Digitised 1981 district boundaries, with district dates and names checked against the Local Government Acts and the Ordnance Survey register of changes.',
};

export const fetchRaw = () => fetchOnsInputs(inputs);

export async function harvest() {
  const {units, extent} = convertOnsInputs(inputs, EDITION, '--districts');
  const records = units.flatMap(({id, name, coordinates}) => {
    const [earliest, changeEvidence] = edition.earliest[id] ?? [edition.start, null];
    const [before, changed, after = name] = edition.names[id] ?? [];
    const base = {sovereign: 'GBR', peerLevels: [7], sovereignBounds: extent, coords: coordinates};
    const row = (localName, start, end, startBasis, endBasis) => ({
      ...base, id: id + ':' + start, name: localName, names: {en: localName},
      start, startRaw: start, startPrecision: 'day', startDerived: true, startBasis,
      end, endRaw: end, endPrecision: 'day', endDerived: true, endBasis,
    });
    const startBasis = changeEvidence ? legalBasis + ' Latest territorial change: ' + changeEvidence + '.' : legalBasis;
    const nameBasis = 'District name changed as recorded in the statutory or council registers.';
    const finishBasis = 'The next round of boundary orders began on 1 April 1982.';
    return changed && changed > earliest
      ? [row(before, earliest, changed, startBasis, nameBasis), row(after, changed, edition.end, nameBasis, finishBasis)]
      : [row(after, earliest, edition.end, startBasis, finishBasis)];
  });
  return {units: records, dropped: [
    'The Isles of Scilly are independently administered and are already represented at the county tier.',
    'The 1981 geometry is withheld before a district-specific territorial change when the previous outline has not been established.',
    'This England and Wales dataset does not include Scotland or Northern Ireland.',
  ]};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv.includes('--fetch')) {
  await fetchRaw();
}
