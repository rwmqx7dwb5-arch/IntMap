#!/usr/bin/env node
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import polygonClipping from 'polygon-clipping';
import { measureQuality } from '../js/data-governance.js';
import { areaKm2 } from '../js/year-book.js';
import { ringMarkerForBundle } from './build-border-coast.mjs';
import { annexPolys } from './histrecon/annex.mjs';
import { datasetOf } from './histrecon/atoms/geoboundaries.mjs';
import { GOVERNANCE } from './histrecon/districts/governance.mjs';
import { DISTRICT_GOVERNANCE_FACTS } from './histrecon/districts/governance-facts.mjs';
import { heavyEntry } from './heavy-lock.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const [option, input, target] = process.argv.slice(2);
if (option !== '--check' && option !== '--refresh-governance') await heavyEntry(import.meta.url);
if (option === '--check' && !input) {
  for (const name of readdirSync(resolve(root, 'scripts/histrecon/districts')).filter(file => file.endsWith('.json')).sort()) {
    execFileSync(process.execPath, [fileURLToPath(import.meta.url), '--check', name.slice(0, -5)], { stdio: 'inherit' });
  }
  process.exit(0);
}
const date = /^\d{4}-\d{2}-\d{2}$/u;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const read = file => readFileSync(resolve(root, file));
const namesFor = (region, tier) => ({
  file: 'data/hist-admin-recon-' + region + '-a' + tier + '.js',
  global: '__HISTADMRECON_' + region.toUpperCase().replaceAll('-', '_') + '_A' + tier,
});
const unpack = (bytes, global) => JSON.parse(bytes.toString('utf8').slice(global.length + 8).replace(/;\s*$/u, ''));
const tierOf = level => level <= 4 ? 1 : level <= 6 ? 2 : 3;
const loadRegion = region => {
  assert.match(region, /^[a-z]+(?:-[a-z]+)*$/u, 'Pass a historical district region slug');
  const file = 'scripts/histrecon/districts/' + region + '.json';
  const bytes = read(file);
  const facts = JSON.parse(bytes);
  const tiers = [...new Set(facts.districts.map(district => tierOf(district.level)))].sort();
  return { facts, tiers, sha256: digest(bytes) };
};

const governanceFactsFile = 'scripts/histrecon/districts/governance-facts.mjs';
const recorded = { ...DISTRICT_GOVERNANCE_FACTS };

function measuredGovernance({ feats, dates, sources, rings }, observed) {
  assert.match(observed.generatedAt, date, 'Record the UTC build day for these published rows');
  assert.ok(feats.length, 'An empty district bundle has no date coverage to report');
  const rows = feats.map((row, i) => ({
    name: row[0],
    start: dates[i]?.start?.raw,
    end: dates[i]?.end?.raw,
    country: row[12],
    source: row[10],
    unit: row[11],
    sourceMissing: sources[row[10]] ? 0 : 1,
    nonPositiveSpan: dates[i]?.start?.raw < dates[i]?.end?.raw ? 0 : 1,
    invalidRingReferences: row[8].flat().filter(index => !Number.isInteger(index) || !rings[index] || rings[index].length < 4).length,
  }));
  const start = rows.map(row => row.start).sort()[0];
  const excludedEnd = rows.map(row => row.end).sort().at(-1);
  dateParts(start);
  dateParts(excludedEnd);
  const end = new Date(Date.parse(excludedEnd + 'T00:00:00Z') - 86_400_000).toISOString().slice(0, 10);
  const zero = { min: 0, max: 0 };
  const quality = measureQuality(rows, {
    fields: {
      name: {}, start: {}, end: {}, country: {}, source: {}, unit: {},
      sourceMissing: zero, nonPositiveSpan: zero, invalidRingReferences: zero,
    },
    key: ['source', 'unit', 'start', 'end'],
  });
  return {
    generatedAt: observed.generatedAt,
    asOf: end,
    period: { start, end },
    quality,
  };
}

function governanceFor(file, facts) {
  assert.ok(GOVERNANCE[file], 'Missing source declaration for ' + file);
  const { generatedAt, asOf, period, quality, ...source } = GOVERNANCE[file];
  return { ...source, ...facts };
}

function writeGovernanceFacts() {
  const sorted = Object.fromEntries(Object.entries(recorded).sort(([a], [b]) => a.localeCompare(b)));
  const header = '/* Measured from the district reconstruction bundles by build-hist-admin-districts.mjs. */\n';
  writeFileSync(resolve(root, governanceFactsFile), header + 'export const DISTRICT_GOVERNANCE_FACTS = '
    + JSON.stringify(sorted, null, 2) + ';\n');
}

function refreshGovernance(region) {
  const { tiers } = loadRegion(region);
  return tiers.map(tier => {
    const { file, global } = namesFor(region, tier);
    const text = read(file).toString('utf8');
    const bundle = unpack(text, global);
    const facts = measuredGovernance(bundle, recorded[file] || {});
    const gov = governanceFor(file, facts);
    recorded[file] = facts;
    const payloadStart = 'window.' + global + '={'
      + (bundle.gov ? '"gov":' + JSON.stringify(bundle.gov) + ',' : '');
    assert.ok(text.startsWith(payloadStart), 'Unexpected district bundle header in ' + file);
    return { file, text: 'window.' + global + '={"gov":' + JSON.stringify(gov) + ',' + text.slice(payloadStart.length) };
  });
}

if (option === '--refresh-governance') {
  const regions = input ? [input] : readdirSync(resolve(root, 'scripts/histrecon/districts'))
    .filter(file => file.endsWith('.json')).sort().map(file => file.slice(0, -5));
  const updates = regions.flatMap(refreshGovernance);
  for (const { file, text } of updates) writeFileSync(resolve(root, file), text);
  writeGovernanceFacts();
  process.exit(0);
}

function dateParts(value) {
  assert.match(value, date);
  const day = new Date(value + 'T00:00:00Z');
  assert.equal(day.toISOString().slice(0, 10), value);
  return value.split('-').map(Number);
}

function dateClaim(raw, basis, basisJp) {
  return { raw, precision: 'day', ...(basis ? { derived: true, basis, ...(basisJp ? { basisJp } : {}) } : {}) };
}

function rowFor(district, indexRing) {
  assert.ok(district.names.en && district.names.ja && district.id && [3, 4, 5, 6, 7].includes(district.level));
  assert.ok(district.from < district.to);
  assert.ok(district.evidence.length && district.evidence.every(citation => citation.title && /^https:\/\//u.test(citation.url)));
  const start = dateParts(district.from);
  const end = dateParts(district.to);
  const row = [district.names.en, district.level, ...start, ...end,
    district.polys.map(poly => poly.map(indexRing)), district.names, district.source, district.id, district.country];
  const dates = {
    start: dateClaim(district.from, district.startBasis, district.startBasisJp),
    end: dateClaim(district.to, district.endBasis, district.endBasisJp),
    references: district.evidence,
    ...(district.note ? { note: district.note } : {}),
    ...(district.noteJp ? { noteJp: district.noteJp } : {}),
  };
  return { row, dates };
}

function geometryConvention(source) {
  const declared = datasetOf(source.iso, source.level);
  assert.equal(declared.commit, source.commit);
  assert.equal(declared.url, source.url);
  assert.equal(declared.licence, source.licence);
  return {
    publisher: 'IntMap',
    licence: source.licence,
    licenceUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
    title: source.title,
    titleJp: source.titleJp,
    url: source.url,
    citation: source.citation,
    citationJp: source.citationJp,
    offeredUnder: [source.licence],
    parts: [{ dataset: 'geoBoundaries ' + source.iso + ' ' + source.level, url: source.url,
      source: declared.source, year: declared.year, licence: declared.licence }],
  };
}

function islandRows(source, districts, features) {
  const annexFile = JSON.parse(read(source.annex));
  const verifiedArea = annexFile.annex.find(entry => entry.id === source.id);
  assert.ok(verifiedArea, 'The source has no reviewed set of whole islands');
  const parts = annexPolys(verifiedArea, features);
  const claims = new Map();
  const coast = [{ properties: { shapeName: source.id }, geometry: { type: 'MultiPolygon', coordinates: parts } }];
  const rows = districts.map(district => {
    const polys = annexPolys({ id: district.id, atoms: { names: [source.id] }, within: district.within }, coast);
    for (const poly of polys) {
      const key = JSON.stringify(poly);
      assert.ok(!claims.has(key), 'The same island was assigned to two districts');
      claims.set(key, district.id);
    }
    return { ...district, polys };
  });
  const unplaced = parts.filter(poly => !claims.has(JSON.stringify(poly)));
  assert.equal(unplaced.length, source.unplacedPolygons, 'A source island has no reviewed district');
  return rows;
}

function coastDistricts(source, districts, features) {
  const attribution = { ...geometryConvention(source), editionSha256: source.sha256 };
  const selected = source.annex ? islandRows(source, districts, features) : districts.map(district => ({
    ...district,
    polys: annexPolys({ id: district.id, atoms: source.atoms, within: district.within }, features),
  }));
  return selected.map(district => ({ ...district, attribution }));
}

function polygonsOf(features) {
  return features.flatMap(({ geometry: { type, coordinates } }) => {
    assert.ok(type === 'Polygon' || type === 'MultiPolygon', 'A district geometry must be polygonal');
    return type === 'Polygon' ? [coordinates] : coordinates;
  });
}

function geometricRows(facts, input) {
  const consecutive = new Map();
  for (const district of facts.districts) {
    assert.ok(facts.geometry[district.geometry], district.id + ' is missing a geometry source');
    const known = consecutive.get(district.id);
    if (known) assert.ok(known.to <= district.from, 'Overlapping periods for ' + district.id);
    consecutive.set(district.id, district);
  }
  const editions = new Map();
  function edition(key) {
    const source = facts.geometry[key];
    assert.ok(source, key + ' is not a named geometry source');
    if (!editions.has(source.sha256)) {
      const sourceBytes = source.path ? read(source.path) : readFileSync(resolve(input, source.sha256 + '.geojson'));
      assert.equal(digest(sourceBytes), source.sha256, 'The ' + key + ' geometry is a different edition');
      editions.set(source.sha256, JSON.parse(sourceBytes).features);
    }
    return editions.get(source.sha256);
  }
  const rows = Object.entries(facts.geometry).flatMap(([key, source]) => {
    const targets = facts.districts.filter(district => district.geometry === key);
    if (!targets.length) return [];
    const features = edition(key);
    if (source.annex || source.atoms) return coastDistricts(source, targets, features);
    return targets.map(district => {
      const selected = district.features || (district.feature == null ? null : [district.feature]);
      const matches = selected ? selected.map(id => {
        const found = features.filter(feature => feature.properties?.[source.key] === id);
        assert.equal(found.length, 1, district.id + ' must identify one feature for ' + id);
        return found[0];
      }) : features;
      assert.ok(matches.length && (!selected ? matches.length === 1 : new Set(matches).size === matches.length));
      const attribution = { ...source.attribution, editionSha256: source.sha256 };
      const polys = matches.length === 1 ? polygonsOf(matches)
        : polygonClipping.union(...matches.map(feature => polygonsOf([feature])));
      return { ...district, polys, attribution };
    });
  });
  return rows.map(row => {
    const supplements = row.supplements || [];
    if (!supplements.length) return row;
    const parts = supplements.map(key => facts.geometry[key].attribution);
    assert.ok(parts.every(part => part.licenceUrl === row.attribution.licenceUrl), 'A coast supplement has a different licence');
    return {
      ...row,
      polys: row.polys.concat(...supplements.map(key => polygonsOf(edition(key)))),
      attribution: {
        ...row.attribution,
        parts: row.attribution.parts.concat(parts),
        citation: [row.attribution.citation, ...parts.map(part => part.citation)].join(' '),
        citationJp: [row.attribution.citationJp, ...parts.map(part => part.citationJp)].filter(Boolean).join(' '),
      },
    };
  });
}

function bundle(facts, factsSha256, districts) {
  const rings = [], byRing = new Map();
  const indexRing = ring => {
    assert.ok(ring.length >= 4);
    assert.deepEqual(ring[0], ring.at(-1));
    const key = JSON.stringify(ring);
    if (!byRing.has(key)) byRing.set(key, rings.push(ring) - 1);
    return byRing.get(key);
  };
  const feats = [], dates = {}, sources = {};
  const metrics = [];
  for (const district of districts) {
    const record = rowFor(district, indexRing);
    dates[feats.length] = record.dates;
    feats.push(record.row);
    const attribution = { ...district.attribution, administrativeSources: district.evidence };
    if (sources[district.source]) assert.deepEqual(sources[district.source], attribution);
    sources[district.source] = attribution;
    metrics.push({ district: district.id, parts: district.polys.length,
      squareKilometres: Math.round(areaKm2({ type: 'MultiPolygon', coordinates: district.polys })) });
  }
  return {
    v: 1,
    src: [...new Set(districts.map(row => row.attribution.citation))].join(' · '),
    levels: [...new Set(feats.map(row => row[1]))].sort((a, b) => a - b),
    tolerance: 0,
    boundaryPolicy: 'shared-land-edges',
    dateSemantics: 'exclusive-end',
    sourceSha256: Object.fromEntries([...new Set(districts.flatMap(row => [row.geometry, ...(row.supplements || [])]))].map(key => [key, facts.geometry[key].sha256])),
    factsSha256,
    sources, dates, metrics, rings, feats,
  };
}

function landMarksFor(distinct, allDistricts, tier) {
  const current = distinct.get(tier);
  const known = new Map(), marks = {};
  const markRing = (ring, mark) => {
    assert.ok(Number.isSafeInteger(ring) && current.rings[ring]);
    if (Object.hasOwn(marks, ring)) assert.deepEqual(marks[ring], mark);
    marks[ring] = mark;
  };
  for (const district of allDistricts.filter(d => tierOf(d.level) === tier)) {
    const claimed = current.feats.find(row => samePeriod(row, district));
    assert.ok(claimed);
    for (const { part, ring, runs } of district.landEdges || []) markRing(claimed[8][part]?.[ring], runs);
    if (!district.boundaryFrom) continue;
    const parent = allDistricts.find(d => d.id === district.boundaryFrom && d.from === district.from && d.to === district.to);
    assert.ok(parent && tierOf(parent.level) < tier, district.id + ' needs a contemporaneous enclosing-tier boundary');
    const enclosing = tierOf(parent.level);
    const source = distinct.get(enclosing);
    if (!known.has(enclosing)) known.set(enclosing, ringMarkerForBundle(source));
    const draw = known.get(enclosing);
    const documented = source.feats.find(row => samePeriod(row, parent));
    assert.ok(documented);
    const positions = documented[8].flat();
    const claim = claimed[8].flat();
    assert.equal(claim.length, positions.length, district.id + ' has a different outline');
    for (const [i, ring] of claim.entries()) {
      const proof = positions[i];
      assert.deepEqual(current.rings[ring], source.rings[proof], district.id + ' has a different ring');
      markRing(ring, draw(proof));
    }
  }
  return Object.keys(marks).length ? marks : undefined;
}

function samePeriod(row, district) {
  return row[11] === district.id && row.slice(2, 5).join('-') === dateParts(district.from).join('-')
    && row.slice(5, 8).join('-') === dateParts(district.to).join('-');
}

const region = (option === '--check' ? input : target) || 'east-asia';
const { facts, tiers, sha256: factsSha256 } = loadRegion(region);
if (option === '--check') {
  const prior = new Map();
  for (const tier of tiers) {
    const { file, global } = namesFor(region, tier);
    const shipped = unpack(read(file), global);
    assert.equal(shipped.factsSha256, factsSha256);
    const measured = measuredGovernance(shipped, recorded[file] || {});
    assert.deepEqual(recorded[file], measured, 'Measured district provenance is stale for ' + file);
    assert.equal(Object.keys(shipped)[0], 'gov', 'District provenance must be readable from the file head');
    assert.deepEqual(shipped.gov, governanceFor(file, measured), 'Shipped district provenance is stale for ' + file);
    assert.equal(shipped.boundaryPolicy, 'shared-land-edges');
    const expected = facts.districts.filter(district => tierOf(district.level) === tier);
    assert.equal(shipped.feats.length, expected.length);
    for (const district of expected) {
      for (const key of [district.geometry, ...(district.supplements || [])]) {
        const source = facts.geometry[key];
        assert.equal(shipped.sourceSha256[key], source.sha256);
        if (source.path) assert.equal(digest(read(source.path)), source.sha256);
      }
      const index = shipped.feats.findIndex(row => samePeriod(row, district));
      assert.ok(index >= 0, 'Missing shipped district period for ' + district.id);
      const { row, dates } = rowFor({ ...district, polys: shipped.feats[index][8] }, ring => ring);
      assert.deepEqual(shipped.feats[index], row);
      assert.deepEqual(shipped.dates[index], dates);
      assert.deepEqual(shipped.sources[district.source]?.administrativeSources, district.evidence);
      assert.ok(shipped.feats[index][8].flat().every(ring => shipped.rings[ring]?.length >= 4));
    }
    prior.set(tier, shipped);
    assert.deepEqual(shipped.landEdgeMarks, landMarksFor(prior, facts.districts, tier));
    if (shipped.landEdgeMarks) ringMarkerForBundle(shipped);
  }
} else {
  assert.ok(['--fetch', '--source'].includes(option) && input, 'Use --fetch <cache directory> [region], --source <cache directory> [region], --check [region], or --refresh-governance [region]');
  if (option === '--fetch') {
    mkdirSync(input, { recursive: true });
    const editions = new Map(Object.values(facts.geometry).filter(source => !source.path).map(source => [source.sha256, source]));
    await Promise.all([...editions].map(async ([sha256, source]) => {
      const response = await fetch(source.url, { signal: AbortSignal.timeout(120_000) });
      assert.ok(response.ok, 'The pinned source ' + source.url + ' returned HTTP ' + response.status);
      const bytes = Buffer.from(await response.arrayBuffer());
      assert.equal(digest(bytes), sha256, 'The published geometry ' + source.url + ' is a different edition');
      writeFileSync(resolve(input, sha256 + '.geojson'), bytes);
    }));
  }
  const rows = geometricRows(facts, input);
  const prior = new Map();
  const observed = { generatedAt: new Date().toISOString().slice(0, 10) };
  for (const tier of tiers) {
    const { file, global } = namesFor(region, tier);
    const output = bundle(facts, factsSha256, rows.filter(district => tierOf(district.level) === tier));
    prior.set(tier, output);
    output.landEdgeMarks = landMarksFor(prior, facts.districts, tier);
    if (output.landEdgeMarks) ringMarkerForBundle(output);
    const measured = measuredGovernance(output, observed);
    const gov = governanceFor(file, measured);
    recorded[file] = measured;
    writeFileSync(resolve(root, file), 'window.' + global + '=' + JSON.stringify({ gov, ...output }) + ';\n');
    console.log(JSON.stringify(output.metrics));
  }
  writeGovernanceFacts();
}
