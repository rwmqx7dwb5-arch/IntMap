#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const GOVERNANCE = {
  'data/hist-admin-archival-regions.js': {
    period: { start: '1937', end: '1937' },
    extent: 'Closed and independently assigned first-level regions of Madagascar in the 1937 snapshot',
    method: 'Join reviewed interior lines between historically attested regions to an independent physical coastline. District membership follows the 1932 organization as supported by the contemporary map and the available district snapshot. Uncertain regional boundaries are left open.',
    resolution: 'Unsmoothed shared archival lines, an independent Natural Earth 1:10,000,000 coast, and the documented joins between them',
    completeness: 'The island of Madagascar and verified coastal islands only. Includes closed regional areas with a unique historical assignment. The unverified western junction and other unassigned ground await further evidence.',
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

function assemble({ directory, field, level, decimals }, built) {
  const feats = [], rings = [], dates = {}, sources = {}, ids = new Set(), ringIds = new Map();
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
    const { country, year, source, [field]: units } = readJson(join(inputDir, input));
    const record = country + '-' + year;
    assert.match(country, /^[A-Z]{3}$/u);
    assert.ok(Number.isInteger(year) && !sources[record] && units.length);
    sources[record] = source;
    for (const { id, names, polygons, region } of units) {
      assert.ok(!ids.has(id) && names.en && names.ja && polygons.length, 'Invalid or repeated unit ' + id);
      dates[feats.length] = {
        start: { raw: String(year), precision: 'year' },
        end: { raw: String(year + 1), precision: 'year', derived: true, basis: 'end of the documented snapshot year' },
        line: { certainty: 'approximate', note: source.precisionNote },
        ...(region ? { parentRegion: region } : {}),
      };
      feats.push([names.en, level, year, 1, 1, year + 1, 1, 1, polygons.map(polygon => polygon.map(pool)),
        names, record, id, country]);
      ids.add(id);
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
  };
}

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
