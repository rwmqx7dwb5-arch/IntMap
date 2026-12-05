#!/usr/bin/env node
/* Compile closed first-tier faces from fixed OpenHistoricalMap relation extracts.
   An outline is used only if the overview's own simplifier reproduces its exact
   coordinates and the source tags agree with the edition being refined. */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';
import { IntMapBorderCoast } from '../js/border-coast.js';
import { detailPolys, sourcePolys } from './build-hist-admin1.mjs';
import { HISTORICAL_COVERAGE_FACES_FACTS } from './lib/historical-coverage-faces-facts.mjs';
import { coverageFaceBounds } from '../js/historical-coverage-faces.js';

export const GOVERNANCE = {
  'data/historical-coverage-faces/index.json': HISTORICAL_COVERAGE_FACES_FACTS,
};

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const day = ([y,m,d]) => y * 10000 + m * 100 + d;

function dateLabel(key) {
  const year = Math.floor(key / 10000), remainder = key - year * 10000;
  const date = new Date(0);
  date.setUTCFullYear(year, Math.floor(remainder / 100) - 1, remainder % 100);
  return date.toISOString().split('T')[0];
}
const fullFace = polys => ({
  type: polys.length === 1 ? 'Polygon' : 'MultiPolygon',
  coordinates: polys.length === 1 ? polys[0] : polys,
});

export function compileCoverageFaces(bundle, extracts) {
  const byId = new Map();
  for (const row of bundle.feats) {
    const id = row[10];
    if (!Number.isInteger(id)) continue;
    if (!byId.has(id)) byId.set(id, []);
    byId.get(id).push(row);
  }
  const matched = new Map(), refused = [];
  for (const extract of extracts) for (const relation of extract.elements || []) {
    if (relation.type !== 'relation' || !byId.has(relation.id)) continue;
    const tags = relation.tags || {};
    const licence = tags.license || 'CC0';
    // Separately licensed records need their own reviewed attribution path.
    if (!/^CC0(?:[ -]?1\.0)?$/i.test(licence)) {
      refused.push({ id: relation.id, reason: 'source-licence' });
      continue;
    }
    const fine = sourcePolys(relation);
    if (!fine.length || !fine.every(poly => poly.every(ring => ring.every(([lng, lat]) =>
      Number.isFinite(lng) && Math.abs(lng) <= 180 && Number.isFinite(lat) && Math.abs(lat) <= 90)))) {
      refused.push({ id: relation.id, reason: 'invalid-source-geometry' });
      continue;
    }
    const simplified = JSON.stringify(detailPolys(relation, bundle.tolerance, bundle.decimals, fine));
    const rawDates = bundle.dates?.[relation.id];
    let accepted = false;
    for (const row of byId.get(relation.id)) {
      if (row[1] !== Number(tags.admin_level) ||
          (tags.start_date || '') !== (rawDates?.start?.raw || '') ||
          (tags.end_date || '') !== (rawDates?.end?.raw || '')) continue;
      const current = row[8].map(poly => poly.map(index => bundle.rings[index]));
      if (JSON.stringify(current) !== simplified || JSON.stringify(fine) === simplified) continue;
      const meta = {
        id: relation.id, level: row[1], from: day(row.slice(2, 5)), until: day(row.slice(5, 8)),
        coarse: IntMapBorderCoast.geometryKey(current),
        source: { publisher: 'OpenHistoricalMap', relation: relation.id, licence,
          sha256: digest(JSON.stringify(relation)), observedAt: extract.osm3s?.timestamp_osm_base || null,
          start: tags.start_date || null, end: tags.end_date || null },
      };
      const key = [meta.id, meta.from, meta.until, meta.coarse].join('/');
      const other = matched.get(key);
      if (other && JSON.stringify(other.geometry) !== JSON.stringify(fullFace(fine)))
        throw new Error('Distinct originals reproduce the same overview. Use one reviewed source edition for ' + key);
      matched.set(key, { ...meta, geometry: fullFace(fine) });
      accepted = true;
    }
    if (!accepted) refused.push({ id: relation.id, reason: 'different-or-already-exact-edition' });
  }
  const entries = [...matched.values()].sort((a,b) => a.from - b.from || a.id - b.id || a.until - b.until);
  return { entries, refused };
}

/* Same pre-compression member budget as build-border-detail.mjs. Order by
   effective start so nearby dates can reuse downloads; one large face is legal. */
const MEMBER_BYTES = 256 * 1024;

function provenance(entries, refused, generatedAt, retrievedAt) {
  const observed = entries.map(entry => entry.source.observedAt).filter(Boolean).sort();
  if (!observed.length) throw new Error('The source extracts must include their OpenHistoricalMap snapshot time');
  const period = entries.reduce(({ start, end }, row) => ({
    start: Math.min(start, row.from), end: Math.max(end, row.until),
  }), { start: Infinity, end: -Infinity });
  return {
    publisher: 'OpenHistoricalMap contributors',
    url: 'https://overpass-api.openhistoricalmap.org/api/interpreter',
    licence: 'CC0 1.0',
    licenceUrl: 'https://www.openhistoricalmap.org/copyright',
    attribution: false,
    retrievedAt,
    generatedAt,
    asOf: observed.at(-1),
    builtBy: 'scripts/build-historical-coverage-faces.mjs',
    cadence: 'static',
    cadenceBasis: { kind: 'derived', observed: 'Pinned relation extracts are identified by snapshot times and SHA-256 values',
      expires: 'when a new, individually checked source extract is packaged', canon: 'data/historical-coverage-faces/index.json' },
    schema: 'historical-coverage-faces v1: edition fingerprint, dated original Polygon or MultiPolygon and source receipt',
    quality: { rows: entries.length, missing: 0, outOfRange: 0, duplicates: 0 },
    period: { start: dateLabel(period.start), end: dateLabel(period.end) },
    extent: 'World sample of first-tier administrative boundary relations from the supplied extracts',
    method: 'Reuse OpenHistoricalMap member coordinates only when the overview simplifier, relation, tier and source date tags agree',
    resolution: 'Original WGS84 source coordinates retained at their supplied precision',
    completeness: 'Only reproducible first-tier source editions in the supplied extracts are packaged (' +
      entries.length + ' retained; ' + refused.length + ' refused)',
    accuracy: 'Overview matching is exact. The compiler does not estimate historical surveying accuracy.',
  };
}

export function writeCoverageFaces(entries, refused, outDir, generatedAt, retrievedAt) {
  mkdirSync(outDir, { recursive: true });
  const index = { version: 1, ...provenance(entries, refused, generatedAt, retrievedAt), entries: [] };
  let group = [], bytes = 0;
  function flush() {
    if (!group.length) return;
    const archive = gzipSync(JSON.stringify({ version: 1, entries: group }), { level: 9 });
    archive[9] = 255;
    const file = digest(archive) + '.json.gz';
    writeFileSync(resolve(outDir, file), archive);
    for (const { geometry, ...info } of group) index.entries.push({ ...info, file, bounds:coverageFaceBounds(geometry) });
    group = [];
    bytes = 0;
  }
  for (const entry of entries) {
    const weight = Buffer.byteLength(JSON.stringify(entry));
    if (bytes + weight > MEMBER_BYTES) flush();
    group.push(entry);
    bytes += weight;
  }
  flush();
  const target = resolve(outDir, 'index.json'), pending = target + '.tmp';
  writeFileSync(pending, JSON.stringify(index) + '\n');
  renameSync(pending, target);
  return index;
}

function* extracts(paths, observedAt) {
  for (const input of paths) {
    if (!statSync(input).isDirectory()) {
      const json = JSON.parse(readFileSync(input, 'utf8'));
      if (json.type === 'relation' && !observedAt) throw new Error('Cached relations require --source-observed-at');
      yield json.type === 'relation' ? { osm3s: { timestamp_osm_base: observedAt }, elements: [json] } : json;
      continue;
    }
    if (!observedAt) throw new Error('A relation cache requires --source-observed-at');
    const cache = existsSync(resolve(input, 'rel')) ? resolve(input, 'rel') : input;
    // build-hist-admin1 and build-border-detail already use this cache.
    for (const name of readdirSync(cache).sort()) {
      if (!/^\d+\.json$/.test(name)) continue;
      const relation = JSON.parse(readFileSync(resolve(cache, name), 'utf8'));
      if (Number(name.slice(0, -5)) !== relation.id) throw new Error('Relation ID differs from cache path: ' + name);
      yield { osm3s: { timestamp_osm_base: observedAt }, elements: [relation] };
    }
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    output: { type: 'string', default: 'data/historical-coverage-faces' },
    bundle: { type: 'string', default: 'data/hist-admin1.js' },
    'generated-at': { type: 'string' },
    'retrieved-at': { type: 'string' },
    'source-observed-at': { type: 'string' },
  } });
  if (!positionals.length) throw new Error('Supply fixed OHM relation extracts or the first-tier relation cache');
  const generatedAt = values['generated-at'], retrievedAt = values['retrieved-at'];
  for (const [flag, value] of [['generated-at', generatedAt], ['retrieved-at', retrievedAt]]) {
    if (!value || new Date(value).toJSON()?.replace('.000Z', 'Z') !== value)
      throw new Error('Supply the pinned time as --' + flag + ' YYYY-MM-DDTHH:MM:SSZ');
  }
  const text = readFileSync(values.bundle, 'utf8');
  const bundle = JSON.parse(text.slice(text.indexOf('=') + 1, text.lastIndexOf(';')));
  const sourceObservedAt = values['source-observed-at'];
  if (sourceObservedAt && new Date(sourceObservedAt).toJSON()?.replace('.000Z', 'Z') !== sourceObservedAt)
    throw new Error('Supply the cache source snapshot as --source-observed-at YYYY-MM-DDTHH:MM:SSZ');
  const result = compileCoverageFaces(bundle, extracts(positionals, sourceObservedAt));
  if (!result.entries.length) throw new Error('No same-edition detailed face: ' + JSON.stringify(result.refused));
  const { version, entries, ...facts } = writeCoverageFaces(result.entries, result.refused, values.output, generatedAt, retrievedAt);
  if (resolve(values.output) === resolve('data/historical-coverage-faces'))
    writeFileSync(new URL('./lib/historical-coverage-faces-facts.mjs', import.meta.url),
      '/* Generated by scripts/build-historical-coverage-faces.mjs. */\nexport const HISTORICAL_COVERAGE_FACES_FACTS = ' +
      JSON.stringify(facts, null, 2) + ';\n');
  console.log(JSON.stringify({ built: result.entries.length, refused: result.refused }));
}
