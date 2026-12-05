import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [beforeRoot, afterRoot, output] = process.argv.slice(2);
assert.ok(beforeRoot && afterRoot && output);
const open = (root, file) => import(pathToFileURL(path.join(root, file)).href);
const hash = (root, file) => createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex');
const NE = 'data/admin1-world.json.gz';
assert.equal(hash(beforeRoot, NE), hash(afterRoot, NE), 'the modern outline source must have identical bytes');

const [before, beforeContinuity, after, afterContinuity, coverage, knowledge] = await Promise.all([
  open(beforeRoot, 'scripts/hist-fidelity.mjs'),
  open(beforeRoot, 'scripts/hist-continuity.mjs'),
  open(afterRoot, 'scripts/hist-fidelity.mjs'),
  open(afterRoot, 'scripts/hist-continuity.mjs'),
  open(afterRoot, 'scripts/hist-region-cover.mjs'),
  open(afterRoot, 'js/hist-knowledge.js'),
]);

const baselineBundles = before.bundles();
const candidateBundles = after.bundles();
const datedBundles = baselineBundles.filter(({ file }) => !file.endsWith('/hist-admin-fill.js'));
const rawDates = candidateBundles.find(({ file }) => file.endsWith('/hist-admin-fill.js')).b.wikidata.inception;
const { G, ucell, units } = after.neGrid();
const current = after.politiesAt(coverage.SWEEP_TO);
const currentOwners = knowledge.measure(current, [], G.res).cells.cid.slice();
const priorLedger = JSON.parse(fs.readFileSync(path.join(beforeRoot, 'scripts/hist-region-cover-ledger.json')));
const rows = [];

for (const year of coverage.sweepYears()) {
  const day = year * 10000 + 701;
  // Apply the same eligibility and date evidence to both versions, alongside
  // the geometry and continuity that each version actually supplied.
  const polity = after.politiesAt(year);
  const baseline = knowledge.measure(polity, before.firstLevelAt(baselineBundles, year), G.res).cells.cov.slice();
  const dated = knowledge.measure(polity, before.firstLevelAt(datedBundles, year), G.res).cells.cov.slice();
  const candidate = knowledge.measure(polity, after.firstLevelAt(candidateBundles, year), G.res).cells;
  const oldGround = beforeContinuity.continuityAt(baselineBundles, day).r;
  const newGround = afterContinuity.continuityAt(candidateBundles, day).r;
  const absence = after.holeWhy(candidateBundles, year);
  const oldMissing = { erasedKm2: 0, unverifiedDatesKm2: 0 };
  const newMissing = { erasedKm2: 0, unverifiedDatesKm2: 0 };
  const losses = {};
  let eligibleKm2 = 0;

  for (let j = 0; j < G.NY; j++) {
    const lat = G.latC(j);
    const weight = Math.cos(lat * Math.PI / 180) * (111.32 * G.res) ** 2;
    for (let i = 0; i < G.NX; i++) {
      const index = j * G.NX + i;
      const unit = ucell[index], owner = candidate.cid[index], currentOwner = currentOwners[index];
      if (unit < 0 || owner < 0 || currentOwner < 0 || polity[owner].nm !== current[currentOwner].nm) continue;
      if (!coverage.cellErased({ same: true, unit: true, drawn: false, reason: absence(unit)[0] })) continue;
      eligibleKm2 += weight;
      const { code, iso3 } = units[unit];
      const field = code && rawDates[code] > day ? 'unverifiedDatesKm2' : 'erasedKm2';
      const lon = G.lonC(i);
      const oldDrawn = baseline[index] || oldGround.todayAt(lon, lat);
      const newDrawn = candidate.cov[index] || newGround.todayAt(lon, lat);
      if (!oldDrawn) oldMissing[field] += weight;
      if (!newDrawn) newMissing[field] += weight;
      if (oldDrawn && !newDrawn) {
        const key = iso3 + '/' + (code || '');
        const loss = losses[key] ??= { datedKm2: 0, fillKm2: 0, continuityKm2: 0 };
        const source = dated[index] ? 'datedKm2' : baseline[index] ? 'fillKm2' : 'continuityKm2';
        loss[source] += weight;
      }
    }
  }
  const round = totals => Object.fromEntries(Object.entries(totals).map(([key, area]) => [key, Math.round(area)]));
  rows.push({
    year, eligibleKm2: Math.round(eligibleKm2), priorErasureLimit: priorLedger.years[year],
    baseline: round(oldMissing), candidate: round(newMissing),
    losses: Object.fromEntries(Object.entries(losses).sort().map(([key, totals]) => [key, round(totals)])),
  });
  console.log(year, rows.at(-1).baseline, rows.at(-1).candidate);
}

function inputs(root, bundles) {
  const tracked = [
    NE, 'data/cshapes.js', 'data/hist-borders.js', 'data/hist-eras.js', 'data/hist-clio.js', 'data/hist-eras-rest.js',
    'data/hist-admin-continuity.json', 'js/admin-continuity.js', 'scripts/hist-fidelity.mjs', 'scripts/hist-continuity.mjs',
    'scripts/hist-region-cover.mjs', 'scripts/hist-region-cover-ledger.json', 'scripts/histadmin/outline-parts.json',
    ...bundles.map(({ file }) => file),
  ];
  return {
    revision: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
    files: Object.fromEntries([...new Set(tracked)].sort().filter(file => fs.existsSync(path.join(root, file)))
      .map(file => [file, hash(root, file)])),
  };
}

fs.writeFileSync(output, JSON.stringify({
  request: process.env.REQUEST, workflow: process.env.WORKFLOW_REVISION,
  baseline: inputs(beforeRoot, baselineBundles), candidate: inputs(afterRoot, candidateBundles),
  gridDegrees: G.res, rows,
}, null, 1) + '\n');
