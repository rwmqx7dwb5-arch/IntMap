#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { heavyEntry } from './heavy-lock.mjs';
import { norm } from './histrecon/dossier-check.mjs';

export const GOVERNANCE = {
  'data/hist-admin-archival-regions.js': {
    period: { start: '1937', end: '1952-01-01' },
    extent: 'First-level regions of Madagascar in 1937 and the five provinces documented in 1947–1952',
    method: 'Join reviewed interior lines between historically attested units to an independent physical coastline. Use the contemporary gazettes for membership, and distinguish the 1932 organization from the provinces established in 1947.',
    resolution: 'Shared archival lines at the scale of each source and the independent Natural Earth 1:10,000,000 coast',
    completeness: 'Madagascar and the verified coastal islands. In 1937, only closed regions with a unique historical assignment are included. The later provinces cover the principal island, Nossi-Bé and Sainte-Marie.',
    upstreams: [
      {
        publisher: 'Carl Müller-Crepon, via Harvard Dataverse',
        url: 'https://doi.org/10.7910/DVN/9JI06R',
        licence: 'CC0 1.0',
        licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
        attribution: false,
        creditRequired: false,
      },
      {
        publisher: 'Service géographique de Madagascar, Bibliothèque nationale de France',
        url: 'https://gallica.bnf.fr/ark:/12148/btv1b530668346',
        licence: 'Public domain',
        attribution: false,
        creditRequired: false,
      },
      {
        publisher: 'Natural Earth',
        url: 'https://www.naturalearthdata.com/about/terms-of-use/',
        licence: 'Public domain',
        attribution: false,
        creditRequired: false,
      },
      {
        publisher: 'US National Archives and Records Administration, CIA Map Branch',
        url: 'https://catalog.archives.gov/id/159082231',
        licence: 'Public domain',
        attribution: false,
        creditRequired: false,
      },
    ],
    cadence: 'static',
    cadenceBasis: {
      kind: 'derived',
      observed: 'pinned editions of an archival map, official notices and the physical coastline',
      expires: 'when a reviewed archive dossier changes',
      canon: 'scripts/histrecon/archival-regions',
    },
  },
  'data/hist-admin-districts.js': {
    period: { start: '1937', end: '1937' },
    extent: 'Reviewed districts of Madagascar in the 1937 snapshot',
    method: 'Read published district borders that close on shared interior lines and match the historical district names in dated official records. The source footprint and its coastline contribute no coordinates. The date is the documented snapshot year.',
    resolution: 'Full reviewed interior coordinates as stored, with no further simplification. The source digitization remains approximate.',
    completeness: 'Only districts whose names, tier and closed outlines have been independently reviewed are included.',
    upstreams: [
      {
        publisher: 'Carl Müller-Crepon, via Harvard Dataverse',
        url: 'https://doi.org/10.7910/DVN/9JI06R',
        licence: 'CC0 1.0',
        licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
        attribution: false,
        creditRequired: false,
      },
      {
        publisher: 'Journal officiel de Madagascar et dépendances',
        url: 'https://www.rfnum.org/ark:/12148/bpt6k64953890/f7.item',
        licence: 'Public domain',
        attribution: false,
        creditRequired: false,
      },
    ],
    cadence: 'static',
    cadenceBasis: {
      kind: 'derived',
      observed: 'pinned editions of an archival map and official notices',
      expires: 'when the reviewed archive dossier changes',
      canon: 'scripts/histrecon/districts',
    },
  },
};

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const bundles = [
  { directory: 'archival-regions', field: 'regions', file: 'hist-admin-archival-regions.js',
    global: '__HISTADMARCHIVALREGIONS', level: 4, decimals: 12 },
  { directory: 'districts', field: 'districts', file: 'hist-admin-districts.js',
    global: '__HISTADMDISTRICTS', level: 6, decimals: 6 },
];
const readJson = path => JSON.parse(readFileSync(path, 'utf8'));

function effectiveDates(year, span) {
  if (!span) {
    return {
      start: { raw: String(year), precision: 'year' },
      end: { raw: String(year + 1), precision: 'year', derived: true, basis: 'end of the documented snapshot year' },
    };
  }
  const { from, to, endBasis } = span;
  for (const day of [from, to]) {
    assert.match(day, /^\d{4}-\d{2}-\d{2}$/u);
    const date = new Date(day + 'T00:00:00Z');
    assert.ok(Number.isFinite(+date) && date.toISOString().slice(0, 10) === day, 'Invalid archival date ' + day);
  }
  assert.ok(from < to && from < (year + 1) + '-01-01' && to > year + '-01-01' && endBasis?.trim(), 'Invalid archival span');
  return {
    start: { raw: from, precision: 'day' },
    end: { raw: to, precision: 'day', derived: true, basis: endBasis },
  };
}

const ringEdges = ring => ring.slice(1).map((next, index) => [ring[index].join(','), next.join(',')].sort().join('|'));

function interiorRuns(edges, edgeCounts) {
  const runs = [];
  for (const [index, edge] of edges.entries()) {
    if (edgeCounts.get(edge) !== 2) continue;
    if (runs.at(-1)?.[1] === index) runs.at(-1)[1]++;
    else runs.push([index, index + 1]);
  }
  return runs.length ? runs : 0;
}

function assemble({ directory, field, level, decimals }, built) {
  const feats = [], rings = [], dates = {}, sources = {}, ids = new Set(), ringIds = new Map();
  const reviewedInteriorRuns = {};
  function pool(ring) {
    assert.ok(ring.length >= 4 && ring[0].every((n, i) => n === ring.at(-1)[i]), 'The district ring is open');
    assert.ok(ring.every(([lon, lat]) => Math.abs(lon) <= 180 && Math.abs(lat) <= 90), 'The district ring leaves the globe');
    const key = JSON.stringify(ring);
    if (!ringIds.has(key)) ringIds.set(key, rings.push(ring) - 1);
    return ringIds.get(key);
  }
  const inputDir = join(ROOT, 'scripts', 'histrecon', directory);
  const inputs = readdirSync(inputDir).filter(name => name.endsWith('.json')).sort();
  assert.ok(inputs.length, 'No archival dossiers in ' + directory);
  for (const input of inputs) {
    const { country, year, source, span, sharedInteriorEdges, [field]: units } = readJson(join(inputDir, input));
    const record = country + '-' + year;
    assert.match(country, /^[A-Z]{3}$/u);
    assert.ok(Number.isInteger(year) && !sources[record] && units.length);
    sources[record] = source;
    const effective = effectiveDates(year, span);
    const tuple = [effective.start, effective.end].flatMap(({ raw }) => norm(raw).split('-').map(Number));
    const usedRings = new Set();
    for (const { id, names, polygons, region } of units) {
      assert.ok(!ids.has(id) && names.en && names.ja && polygons.length, 'Invalid or repeated unit ' + id);
      dates[feats.length] = {
        ...effective,
        line: { certainty: 'approximate', note: source.precisionNote },
        ...(region ? { parentRegion: region } : {}),
      };
      const pooled = polygons.map(polygon => polygon.map(pool));
      pooled.flat().forEach(index => usedRings.add(index));
      feats.push([names.en, level, ...tuple, pooled,
        names, record, id, country]);
      ids.add(id);
    }
    if (sharedInteriorEdges) {
      const byRing = [...usedRings].map(index => [index, ringEdges(rings[index])]);
      const counts = new Map();
      for (const [, edges] of byRing) for (const edge of edges) counts.set(edge, (counts.get(edge) ?? 0) + 1);
      assert.ok([...counts.values()].every(count => count <= 2), 'Ambiguous shared archival edge in ' + input);
      assert.ok([...counts.values()].some(count => count === 2), 'No shared archival edge in ' + input);
      for (const [index, edges] of byRing) reviewedInteriorRuns[index] = interiorRuns(edges, counts);
    }
  }
  const terms = [...new Set(Object.values(sources).map(source => source.licence))];
  return {
    v: 1,
    src: 'IntMap archival reconstruction from reviewed interior lines and contemporary official records. Source terms: ' + terms.join(' · '),
    built,
    tolerance: 0,
    decimals,
    precision: { targetTolerance: 0, decimals },
    levels: [level],
    dateSemantics: 'exclusive-end',
    sources, dates, rings, feats,
    ...(Object.keys(reviewedInteriorRuns).length ? { reviewedInteriorRuns } : {}),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await heavyEntry(import.meta.url);
  for (const spec of bundles) {
    const output = join(ROOT, 'data', spec.file);
    const encode = data => 'window.' + spec.global + '=' + JSON.stringify(data) + ';\n';
    if (process.argv.includes('--check')) {
      const actual = readFileSync(output, 'utf8');
      const bundle = JSON.parse(actual.slice(actual.indexOf('=') + 1, actual.lastIndexOf(';')));
      assert.match(bundle.built, /^\d{4}-\d{2}-\d{2}$/u);
      assert.equal(actual, encode(assemble(spec, bundle.built)), spec.file + ' differs from the reviewed dossiers');
      console.log('✓ ' + spec.file + ' — ' + bundle.feats.length + ' reviewed rows');
    } else {
      const bundle = assemble(spec, new Date().toISOString().slice(0, 10));
      writeFileSync(output, encode(bundle));
      console.log('· wrote ' + spec.file + ' — ' + bundle.feats.length + ' reviewed rows');
    }
  }
}
