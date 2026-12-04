#!/usr/bin/env node
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { areaKm2 } from '../js/year-book.js';
import { annexPolys } from './histrecon/annex.mjs';
import { datasetOf } from './histrecon/atoms/geoboundaries.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const factsFile = 'scripts/histrecon/districts/east-asia.json';
const date = /^\d{4}-\d{2}-\d{2}$/u;
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const read = file => readFileSync(resolve(root, file));
const namesFor = tier => ({
  file: 'data/hist-admin-recon-east-asia-a' + tier + '.js',
  global: '__HISTADMRECON_EAST_ASIA_A' + tier,
});
const unpack = (bytes, global) => JSON.parse(bytes.toString('utf8').slice(global.length + 8).replace(/;\s*$/u, ''));
const tierOf = level => level <= 6 ? 2 : 3;

function dateParts(value) {
  assert.match(value, date);
  const day = new Date(value + 'T00:00:00Z');
  assert.equal(day.toISOString().slice(0, 10), value);
  return value.split('-').map(Number);
}

function rowFor(district, indexRing) {
  assert.ok(district.names.en && district.names.ja && district.id && [5, 6, 7].includes(district.level));
  assert.ok(district.from < district.to);
  assert.ok(district.evidence.length && district.evidence.every(citation => citation.title && /^https:\/\//u.test(citation.url)));
  const start = dateParts(district.from);
  const end = dateParts(district.to);
  const row = [district.names.en, district.level, ...start, ...end,
    district.polys.map(poly => poly.map(indexRing)), district.names, district.source, district.id, district.country];
  const dates = {
    start: { raw: district.from, precision: 'day', ...(district.startBasis ? { derived: true, basis: district.startBasis } : {}) },
    end: { raw: district.to, precision: 'day', ...(district.endBasis ? { derived: true, basis: district.endBasis } : {}) },
    references: district.evidence,
    ...(district.note ? { note: district.note } : {}),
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
    url: source.url,
    citation: source.citation,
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
      const matches = district.feature == null ? features : features.filter(feature => feature.properties?.[source.key] === district.feature);
      assert.equal(matches.length, 1, district.id + ' must identify one source feature');
      const attribution = { ...source.attribution, editionSha256: source.sha256 };
      return { ...district, polys: polygonsOf(matches), attribution };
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
      },
    };
  });
}

function bundle(facts, districts) {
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
    factsSha256: digest(read(factsFile)),
    sources, dates, metrics, rings, feats,
  };
}

const facts = JSON.parse(read(factsFile));
const [option, input] = process.argv.slice(2);
const tiers = [...new Set(facts.districts.map(district => tierOf(district.level)))].sort();
if (option === '--check') {
  for (const tier of tiers) {
    const { file, global } = namesFor(tier);
    const shipped = unpack(read(file), global);
    assert.equal(shipped.factsSha256, digest(read(factsFile)));
    assert.equal(shipped.boundaryPolicy, 'shared-land-edges');
    const expected = facts.districts.filter(district => tierOf(district.level) === tier);
    assert.equal(shipped.feats.length, expected.length);
    for (const district of expected) {
      for (const key of [district.geometry, ...(district.supplements || [])]) {
        const source = facts.geometry[key];
        assert.equal(shipped.sourceSha256[key], source.sha256);
        if (source.path) assert.equal(digest(read(source.path)), source.sha256);
      }
      const index = shipped.feats.findIndex(row => row[11] === district.id && row[2] * 10000 + row[3] * 100 + row[4] === Number(district.from.replaceAll('-', '')));
      assert.ok(index >= 0, 'Missing shipped district period for ' + district.id);
      const { row, dates } = rowFor({ ...district, polys: shipped.feats[index][8] }, ring => ring);
      assert.deepEqual(shipped.feats[index], row);
      assert.deepEqual(shipped.dates[index], dates);
      assert.ok(shipped.feats[index][8].flat().every(ring => shipped.rings[ring]?.length >= 4));
    }
  }
} else {
  assert.ok(['--fetch', '--source'].includes(option) && input, 'Use --fetch <cache directory> or --source <cache directory>');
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
  for (const tier of tiers) {
    const { file, global } = namesFor(tier);
    const output = bundle(facts, rows.filter(district => tierOf(district.level) === tier));
    writeFileSync(resolve(root, file), 'window.' + global + '=' + JSON.stringify(output) + ';\n');
    console.log(JSON.stringify(output.metrics));
  }
}
