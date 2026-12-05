import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { internalPartitionBoundary, locateOnGraticule, partitionDatedLand } from './histadmin/partition-record.mjs';
import sakhalin from './histadmin/northern-sakhalin-districts.json' with { type: 'json' };

const output = new URL('../data/hist-admin-districts.js', import.meta.url);
const dossier = 'scripts/histadmin/northern-sakhalin-districts.json';
const publisherKey = 'northern-sakhalin-military-districts';
const sourceDocument = sakhalin.sources[0];
const sourceBundle = new URL('../data/hist-admin-recon-siberia.js', import.meta.url);
const dateParts = iso => iso.split('-').map(Number);
const isoDate = parts => parts.map(value => String(value).padStart(2, '0')).join('-');

export const GOVERNANCE = {
  'data/hist-admin-districts.js': {
    period: { start: '1920-09-01', end: '1925-05-14' },
    extent: 'Territory of the two Japanese military administration offices on Northern Sakhalin',
    method: 'Trace the district line on the original geographic grid, then intersect each side with the dated occupation polygons.',
    resolution: 'Approximate internal boundary from a 1:1,250,000 map and the independently dated island perimeter',
    completeness: 'Two district offices on the island',
    publisher: 'IntMap reconstruction from Ichikawa Yōichirō and contemporary administrative records',
    url: 'https://ndlsearch.ndl.go.jp/books/R100000002-I000000564298',
    licence: 'Public Domain Mark 1.0 (map) and CC0 1.0 (RISTAT source geometry)',
    licenceUrl: 'https://creativecommons.org/publicdomain/mark/1.0/',
    attribution: true, creditRequired: false,
    paidBy: 'Ichikawa Yōichirō — Sakhalin administrative map (1920, public domain)',
    priority: { rank: 'source-based reconstruction', over: 'supplies the second administrative tier of the Japanese occupation separately from sovereignty' },
    cadence: 'static',
    cadenceBasis: { kind: 'measured', observed: '1920 map and 1925 records reviewed 2026-12-05', expires: 'when an earlier or more precise district survey is identified', canon: 'scripts/histadmin/northern-sakhalin-districts.json' },
    retrievedAt: '2026-12-05', generatedAt: '2026-12-05', asOf: '1920–1925',
    accuracy: 'The paper scan georeferences within several kilometers at two coastal controls.',
    schema: 'node scripts/build-hist-admin-districts.mjs --check',
    quality: { rows: 11, missing: 0, outOfRange: 0, duplicates: 0 },
    builtBy: 'scripts/build-hist-admin-districts.mjs',
  },
};

export function militaryDistrictBundle(parent) {
  const { map, level, districts, firstFullMonth, organizationMonth } = sakhalin;
  const locate = locateOnGraticule(map.gridIntersections, map.primeMeridian);
  const trace = [map.extensionsPixels[0], ...map.districtLinePixels, map.extensionsPixels[1]].map(locate);
  const rings = [], ringIndexes = new Map(), feats = [], dates = {};
  const pool = ring => {
    const key = JSON.stringify(ring);
    if (!ringIndexes.has(key)) ringIndexes.set(key, rings.push(ring) - 1);
    return ringIndexes.get(key);
  };
  const line = {
    certainty: 'approximate',
    basis: 'historical-map',
    note: 'Traced from the 1920 survey map. Coast and handover edges follow the dated Northern Sakhalin record.',
  };
  for (const [index, row] of parent.feats.entries()) {
    if (row[11] !== sakhalin.parent) continue;
    const originalFrom = isoDate(row.slice(2, 5));
    const to = isoDate(row.slice(5, 8));
    if (to <= firstFullMonth) continue;
    const from = originalFrom < firstFullMonth ? firstFullMonth : originalFrom;
    const partition = partitionDatedLand(row[8].map(polygon => polygon.map(i => parent.rings[i])), trace);
    const parentDates = parent.dates[index];
    const active = districts.filter(district => !district.to || from < district.to);
    const internalBoundary = active.length === districts.length ? internalPartitionBoundary(partition) : [];
    for (const district of active) {
      const polygons = partition[district.side];
      if (!polygons.length) continue;
      const until = district.to && district.to < to ? district.to : to;
      const authorities = parentDates.authorities.map(authority => authority.role !== 'administration' ? authority : {
        ...authority,
        areaName: { en: district.names.en, jp: district.names.ja },
        source: sourceDocument.title, url: sourceDocument.url,
      });
      dates[feats.length] = {
        start: from === firstFullMonth ? { raw: organizationMonth, precision: 'month', derived: true,
          basis: 'two offices established in August 1920; display from the first fully supported month' } : parentDates.start,
        end: until === to ? parentDates.end : { raw: until, precision: 'day' },
        authorities, line, internalBoundary,
      };
      feats.push([district.names.en, level, ...dateParts(from), ...dateParts(until),
        polygons.map(polygon => polygon.map(pool)), district.names, publisherKey, district.id, 'RUS']);
    }
  }
  if (!feats.length) throw new Error('The published Northern Sakhalin military-administration parent is missing');
  const sources = {
    [publisherKey]: {
      publisher: 'IntMap', title: 'Northern Sakhalin military administration districts',
      url: 'https://github.com/rwmqx7dwb5-arch/IntMap/blob/main/' + dossier,
      citation: map.title + ' / ' + sourceDocument.title,
      licence: map.licence,
      parts: [{ title: map.title, url: map.url, licence: map.licence }, ...sakhalin.sources],
    },
  };
  return { v: 1, src: sources[publisherKey].citation + ' · Public Domain Mark 1.0 / RISTAT CC0 1.0', levels: [level], dateSemantics: 'exclusive-end',
    tolerance: 0, reconstructed: true, borderDrawing: 'internal-boundaries', sources, dates, rings, feats };
}

export function readDistrictParent() {
  const window = {};
  new Function('window', readFileSync(sourceBundle, 'utf8'))(window);
  return window.__HISTADMRECON_SIBERIA;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const bundle = militaryDistrictBundle(readDistrictParent());
  const bytes = 'window.__HISTADMDISTRICTS=' + JSON.stringify(bundle) + ';\n';
  if (process.argv.includes('--check')) {
    if (readFileSync(output, 'utf8') !== bytes)
      throw new Error('Administrative district records do not match the dated parent and source trace');
  } else writeFileSync(output, bytes);
  console.log('Northern Sakhalin military administration districts: ' + bundle.feats.length + ' dated rows');
}
