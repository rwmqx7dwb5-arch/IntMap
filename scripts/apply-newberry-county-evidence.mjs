#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCountyRows, SOURCE } from './histsurveys/newberry-counties.mjs';

// A source ID can be retained on an OHM split whose outline actually reflects
// the next version. This review only admits rows checked against both polygons.
const reviewedTransitions = JSON.parse(readFileSync(new URL('./histsurveys/newberry-county-reviewed-transitions.json', import.meta.url), 'utf8'));
const DBF_DIGEST = 'f27c21271836030f0d9f1fc155b84de8a665fa4b5b131d9c00cf7864d785dd6f';
const OHM_DIGEST = 'b292357f8add152c349fa9d025eee76e1027b1b90d95ae38ee9e9ea307589a8b';
const OHM_QUERY = 'https://overpass-api.openhistoricalmap.org/api/interpreter?data=%5Bout%3Ajson%5D%5Btimeout%3A60%5D%3Brel%5B%22nl_ahcb%3Aid%22%5D%5B%22boundary%22%3D%22administrative%22%5D%3Bout%20tags%3B';
const BUNDLE_PREFIX = 'window.__HISTADM2=';
const OLD_SOURCE = 'https://publications.newberry.org/nl_ahcbp/downloads/united_states.html';
const COVERAGE_END = '2000-12-31';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const edge = iso => iso.split('-').map(Number);
const successor = iso => {
  const next = new Date(iso + 'T00:00:00Z');
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
};

function storeEvidence(bundle, row, evidence, stats) {
  const dates = bundle.dates[row[10]];
  dates.newberry = evidence;
  if (evidence.reviewedStart) {
    const {effective, law} = evidence.reviewedStart;
    row.splice(2, 3, ...edge(effective));
    dates.start = { ...dates.start, raw: effective, upstreamRaw: dates.start.upstreamRaw || dates.start.raw, basis: law };
  }
  if (evidence.corrected) {
    const end = edge(successor(evidence.through));
    if (end.some((part, i) => part !== row[5 + i])) {
      row.splice(5, 3, ...end);
      stats.adjustedEndpoints++;
    }
  }
  stats.linked++;
  if (evidence.corrected) stats.includedLastDay++;
  if (evidence.category !== 'county-equivalent') stats.otherAreas++;
}

export function carryReviewedCountyEvidence(bundle, previous) {
  if (!previous?.newberry) return;
  const stats = { ...previous.newberry, linked: 0, includedLastDay: 0, adjustedEndpoints: 0, otherAreas: 0 };
  for (const row of bundle.feats) {
    const id = row[10], was = previous.dates[id], now = bundle.dates[id];
    if (!was?.newberry || !now || now.start?.raw !== (was.start?.upstreamRaw || was.start?.raw) || now.end?.raw !== was.end?.raw) continue;
    storeEvidence(bundle, row, was.newberry, stats);
  }
  bundle.newberry = stats;
}

// An OpenHistoricalMap import tag names a specific version in the national
// Newberry DBF. Reuse the relation's rings and preserve every reported OHM tag.
// Newberry's END_N is the final day of that version. The geometry selector
// expects the first excluded day, so copying END_N loses one valid day.
export function applyCountyEvidence(bundle, rows, relations) {
  const official = new Map(rows.map(row => [row.idNum, row]));
  const imports = new Map(relations.elements.filter(r => r.type === 'relation' && r.tags?.source === OLD_SOURCE)
    .map(r => [r.id, r.tags]));
  const seen = new Set();
  const result = { source: SOURCE, ohmSource: OHM_QUERY, ohmSnapshot: relations.osm3s.timestamp_osm_base,
    dbfSha256: DBF_DIGEST, ohmSha256: OHM_DIGEST, linked: 0, includedLastDay: 0, adjustedEndpoints: 0, otherAreas: 0 };
  const reviewed = new Map(reviewedTransitions.map(review => [review.relation, review]));
  for (const row of bundle.feats) {
    const relation = row[10], tags = imports.get(relation), dates = bundle.dates[relation];
    if (!tags || seen.has(relation) || !dates?.start) continue;
    const imported = official.get(+tags['nl_ahcb:id']);
    if (!imported || imported.id !== tags['nl_ahcb:id_text'] || imported.version !== +tags['nl_ahcb:version']) continue;
    const review = reviewed.get(relation);
    const replacement = review && official.get(review.successorId);
    const matchesReview = replacement?.category === 'county-equivalent' && imported.idNum === review.importedId &&
      imported.id === replacement.id && replacement.version === imported.version + 1 &&
      tags.start_date === imported.lastDay && dates.start.raw === imported.lastDay &&
      tags.end_date === review.upstreamEnd && dates.end?.raw === review.upstreamEnd &&
      replacement.start === imported.end;
    if (matchesReview) {
      seen.add(relation);
      storeEvidence(bundle, row, {
        id: replacement.idNum, version: replacement.version, parent: replacement.parent,
        type: replacement.countyType, category: replacement.category,
        through: replacement.lastDay, citation: replacement.citation, change: replacement.change,
        stateIndex: review.stateIndex, reviewedStart: { effective: replacement.start, law: review.law, url: review.lawSource },
      }, result);
      continue;
    }
    const source = imported;
    if (tags.start_date !== source.start || dates.start.raw !== source.start) continue;
    const verifiedEnd = tags.end_date === source.lastDay && dates.end?.raw === source.lastDay;
    const ongoingAtSourceEnd = !tags.end_date && !dates.end?.raw && source.lastDay === COVERAGE_END;
    if (!verifiedEnd && !ongoingAtSourceEnd) continue;
    seen.add(relation);
    const county = source.category === 'county-equivalent';
    const corrected = county && verifiedEnd;
    const startingSourceSet = /_([A-Z]{2})_Historical_Counties$/.exec(source.crossRef);
    const evidence = {
      id: source.idNum, version: source.version, parent: source.parent, type: source.countyType,
      category: source.category, through: source.lastDay, citation: source.citation, change: source.change,
      ...(source.form ? { form: source.form } : {}),
      ...(corrected ? { corrected } : {}),
      ...(startingSourceSet ? { stateIndex: startingSourceSet[1] } : {}),
    };
    storeEvidence(bundle, row, evidence, result);
  }
  if (!result.linked) throw new Error('No OpenHistoricalMap relations are supported by the pinned Newberry edition');
  bundle.newberry = result;
  return result;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [input, dbf, relationFile, output] = process.argv.slice(2);
  if (!input || !dbf || !relationFile || !output) {
    throw new Error('Usage: apply-newberry-county-evidence.mjs <existing hist-admin2.js> <original DBF> <fixed OHM metadata JSON> <output>');
  }
  const attributes = readFileSync(dbf), metadata = readFileSync(relationFile);
  if (digest(attributes) !== DBF_DIGEST || digest(metadata) !== OHM_DIGEST) {
    throw new Error('One of the reviewed Newberry or OpenHistoricalMap source files has changed');
  }
  const record = readFileSync(input, 'utf8');
  if (!record.startsWith(BUNDLE_PREFIX)) throw new Error('Expected the existing second-level historical administrative bundle');
  const bundle = JSON.parse(record.slice(BUNDLE_PREFIX.length).trimEnd().replace(/;$/, ''));
  const result = applyCountyEvidence(bundle, readCountyRows(attributes), JSON.parse(metadata));
  writeFileSync(output, BUNDLE_PREFIX + JSON.stringify(bundle) + ';\n');
  console.log(JSON.stringify(result, null, 2));
}
