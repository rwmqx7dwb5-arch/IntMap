import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOURCE } from './newberry-counties.mjs';

const certificate = 'https://www.commerce.alaska.gov/web/Portals/4/pub/LBC/Municipal_Certificates/Boroughs/Lake_and_Peninsula.pdf';
const corrections = 'https://www2.census.gov/geo/pdfs/reference/bndrychange/alaska.pdf#page=16';
const source = {
  ...SOURCE,
  additionalSource: { label: 'Alaska’s certificate of incorporation', url: certificate },
  basis: {
    en: 'Newberry’s unsimplified 1990 and 2000 census outlines represent the borough. The certificate establishes the borough on 24 April 1989. The Census Bureau records a correction effective 1 January 2000.',
    jp: 'Newberryの1990年・2000年国勢調査の原形を使用しています。州の設立証明書は1989年4月24日の設立を記録しています。米国国勢調査局は2000年1月1日付の境界訂正を記録しています。',
  },
};

export const GOVERNANCE = {
  'data/hist-admin-newberry-counties.js': {
    period: { start: '1990', end: '2000' },
    extent: 'Lake and Peninsula Borough, Alaska, in the 1990 and 2000 source versions',
    method: 'Include county-equivalent versions reviewed against the Newberry original and a dated public record where the existing second-tier geometry has no matching boundary.',
    resolution: 'The selected Newberry release coordinates, without simplification. The original positional uncertainty is unstated.',
    completeness: 'Only individually reviewed legal county-equivalent gaps; borough boundaries outside the supported dates are unknown here.',
    upstreams: [{ publisher: 'The Newberry Library', url: 'https://publications.newberry.org/ahcb/pages/United_States.html',
      licence: 'CC0 1.0', licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/', attribution: false, creditRequired: false,
      paidBy: 'The Newberry Library — Atlas of Historical County Boundaries (CC0 1.0)' }],
    cadence: 'static',
    cadenceBasis: { kind: 'measured', observed: '2026-12-04: Newberry 2.0 original and reviewed census gap',
      expires: 'when a source version or corroborating dated evidence changes', canon: 'scripts/histsurveys/newberry-county-gaps.mjs' },
  },
};

const alaska = Object.freeze({
  parent: 'Alaska', stateIndex: 'AK',
  geometrySha256: '03f31627a0ab44ffc5a17a208374907729b1580423a6b489473af64b47d6ca36',
  factsSha256: '852063c4deb6f91b7d7add0232feca9547642251d8dc1bb1b8420143ad0fdb65',
  versions: {
    90: { name: 'Lake and Peninsula Borough', form: 'borough', end: '2000-01-01',
      endBasis: `Day before the federal county boundary correction took effect. ${corrections}` },
    91: { name: 'Lake and Peninsula Borough', form: 'borough', end: '2001-01-01', endBasis: 'End of the Newberry atlas observation period.' },
  },
});

function verified(bytes, expected) {
  if (createHash('sha256').update(bytes).digest('hex') !== expected) throw new Error('The Newberry shard differs from the reviewed cloud output');
  return bytes.toString('utf8');
}

export function countyGaps(shardBytes, factBytes, review = alaska) {
  const text = verified(shardBytes, review.geometrySha256);
  const raw = JSON.parse(text.slice(text.indexOf('=') + 1).trimEnd().replace(/;$/, ''));
  const original = JSON.parse(verified(factBytes, review.factsSha256));
  const rings = [], feats = [], dates = {}, byOldRing = new Map();
  const ringOf = ref => {
    if (!byOldRing.has(ref)) {
      byOldRing.set(ref, rings.length);
      rings.push(raw.rings[ref]);
    }
    return byOldRing.get(ref);
  };
  for (const [index, row] of raw.feats.entries()) {
    const id = row[11], selected = review.versions[id];
    if (!selected) continue;
    const fact = original[id];
    if (fact?.category !== 'county-equivalent' || fact.parent !== review.parent) throw new Error(`Unsupported administrative version ${id}`);
    const lastMappedDay = new Date(Date.parse(selected.end) - 86400000).toISOString().slice(0, 10);
    dates[feats.length] = { ...raw.dates[index], end: { raw: lastMappedDay, precision: 'day', basis: selected.endBasis },
      newberry: { id: fact.idNum, version: fact.version, parent: fact.parent, type: fact.countyType, category: fact.category,
        form: selected.form, through: fact.lastDay, citation: fact.citation, change: fact.change, stateIndex: review.stateIndex } };
    feats.push([selected.name, ...row.slice(1, 5), ...selected.end.split('-').map(Number),
      row[8].map(poly => poly.map(ringOf)), { en: selected.name }, SOURCE.key, id]);
  }
  if (feats.length !== Object.keys(review.versions).length) throw new Error('Missing a reviewed Newberry version');
  return { v: 1, src: `${SOURCE.publisher} · ${SOURCE.title} · ${SOURCE.licence}`, dateSemantics: 'inclusive-end',
    levels: [6], sources: { [SOURCE.key]: source }, dates, rings, feats };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [shard, facts, output] = process.argv.slice(2);
  if (!shard || !facts || !output) throw new Error('Usage: newberry-county-gaps.mjs <verified region JS> <verified legal facts> <output>');
  const bundle = countyGaps(await readFile(shard), await readFile(facts));
  await writeFile(output, 'window.__HISTNEWBERRYCOUNTIES=' + JSON.stringify(bundle) + ';\n');
}
