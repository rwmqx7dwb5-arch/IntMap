#!/usr/bin/env node
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { open, readFile, mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import { createGzip } from 'node:zlib';
import { readShpArea } from './lib/elections-geo.mjs';
import { SOURCE, readCountyRows } from './histsurveys/newberry-counties.mjs';

const PARTS = {
  'County': 'counties', 'Parish': 'parishes', 'District': 'judicial-districts',
};
const dateParts = iso => iso.split('-').map(Number);
const slug = name => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

function sourceShard(row) {
  return [slug(row.parent), PARTS[row.countyType]].join('-');
}

function ringRefs(geometry, pool) {
  return (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates)
    .map(poly => poly.map(ring => pool.add(ring)));
}

function ringPool() {
  const rings = [], byContent = new Map();
  return {
    rings,
    add(ring) {
      const key = createHash('sha256').update(JSON.stringify(ring)).digest('hex');
      const index = byContent.get(key);
      if (index !== undefined) return index;
      byContent.set(key, rings.length);
      rings.push(ring);
      return rings.length - 1;
    },
  };
}

async function shapeFor(file, index, indexBytes) {
  const offset = indexBytes.readUInt32BE(100 + 8 * index) * 2;
  const size = indexBytes.readUInt32BE(104 + 8 * index) * 2;
  const bytes = Buffer.alloc(8 + size);
  if ((await file.read(bytes, 0, bytes.length, offset)).bytesRead !== bytes.length
      || bytes.readUInt32BE(0) !== index + 1 || bytes.readUInt32BE(4) * 2 !== size) {
    throw new Error('SHP and SHX disagree at source row ' + index);
  }
  return readShpArea(bytes, 8);
}

function includeBBox(acc, geometry) {
  const parts = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  for (const poly of parts) for (const ring of poly) for (const [x, y] of ring) {
    if (!Number.isFinite(x) || x < -180 || x > 180 || !Number.isFinite(y) || y < -90 || y > 90) {
      throw new Error('WGS84 longitude or latitude outside the coordinate domain');
    }
    if (x < acc[0]) acc[0] = x;
    if (y < acc[1]) acc[1] = y;
    if (x > acc[2]) acc[2] = x;
    if (y > acc[3]) acc[3] = y;
  }
}

function writeShard(out, file, data, compressed) {
  if (!compressed) return writeFile(join(out, file), data);
  return pipeline(Readable.from(data), createGzip(), createWriteStream(join(out, file + '.gz')));
}

export async function buildCountyShards({ dbf, shp, shx, out, archiveSha256, allowPreview = false, selected, compressed = false }) {
  if (!/^[a-f\d]{64}$/.test(archiveSha256)) throw new Error('The verified original archive SHA-256 is required');
  if (!allowPreview && archiveSha256 !== SOURCE.archiveSha256) throw new Error('The source does not match the pinned Newberry ZIP');
  const [rawRows, indexBytes] = await Promise.all([readFile(dbf), readFile(shx)]);
  const sourceRows = readCountyRows(rawRows);
  if (indexBytes.length !== 100 + 8 * sourceRows.length || indexBytes.readInt32BE(0) !== 9994) {
    throw new Error('Original SHX index does not match the DBF rows');
  }
  const partition = new Map();
  sourceRows.forEach((row, index) => {
    if (row.category !== 'county-equivalent') return;
    const shard = sourceShard(row);
    if (selected && !selected.has(shard)) return;
    if (!partition.has(shard)) partition.set(shard, []);
    partition.get(shard).push({ row, index });
  });
  if (selected && [...selected].some(shard => !partition.has(shard))) throw new Error('Requested shard is outside the candidate directory');
  if (!partition.size) throw new Error('No county versions to generate');

  const manifest = { v: 1, source: SOURCE, archiveSha256, candidateOnly: allowPreview, compression: compressed ? 'gzip' : null, shards: [] };
  await mkdir(out, { recursive: true });
  const shapeFile = await open(shp);
  try {
    for (const [shard, versions] of [...partition].sort(([a], [b]) => a.localeCompare(b, 'en'))) {
      const bbox = [Infinity, Infinity, -Infinity, -Infinity];
      const pool = ringPool();
      const dates = {}, facts = {}, feats = [];
      let start = '9999', end = '0000';
      for (const { row, index } of versions) {
        const geometry = await shapeFor(shapeFile, index, indexBytes);
        if (!geometry) throw new Error('County row without a mappable shape: ' + row.idNum);
        includeBBox(bbox, geometry);
        const id = String(row.idNum);
        dates[feats.length] = {
          start: { raw: row.start, precision: 'day' },
          end: {
            raw: row.lastDay, precision: 'day',
            ...(row.coverageEdge ? { basis: 'end of Newberry’s observation period' } : {}),
          },
        };
        facts[id] = row;
        feats.push([row.name, 6, ...dateParts(row.start), ...dateParts(row.end),
          ringRefs(geometry, pool), { en: row.name }, SOURCE.key, id]);
        if (row.start < start) start = row.start;
        if (row.end > end) end = row.end;
      }
      const stem = 'hist-newberry-' + shard, global = '__HISTNEWBERRY_' + shard.toUpperCase().replaceAll('-', '_');
      const file = stem + '.js';
      const record = {
        v: 1, src: SOURCE.publisher + ' · ' + SOURCE.title,
        sources: { [SOURCE.key]: SOURCE }, dates,
        rings: pool.rings, feats,
      };
      const data = 'window.' + global + '=' + JSON.stringify(record) + ';\n';
      const factsFile = stem + '.facts.json';
      const factsBytes = JSON.stringify(facts) + '\n';
      await Promise.all([writeShard(out, file, data, compressed), writeShard(out, factsFile, factsBytes, compressed)]);
      manifest.shards.push({
        file, global, bbox, start, end, features: feats.length,
        parent: versions[0].row.parent, countyType: versions[0].row.countyType,
        sha256: createHash('sha256').update(data).digest('hex'),
        factsFile, factsSha256: createHash('sha256').update(factsBytes).digest('hex'),
      });
    }
  } finally {
    await shapeFile.close();
  }
  await writeFile(join(out, 'newberry-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  return manifest;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [prefix, out, archiveSha256, ...filters] = process.argv.slice(2);
  if (!prefix || !out || !archiveSha256 || !filters.length) {
    throw new Error('Usage: node scripts/build-newberry-county-shards.mjs <original SHP/DBF/SHX path without extension> <output directory> <source ZIP SHA-256> <shard ... or --all> [--preview]');
  }
  const allowPreview = filters.includes('--preview');
  const selected = filters.includes('--all') ? null : new Set(filters.filter(arg => arg !== '--preview'));
  const manifest = await buildCountyShards({ dbf: prefix + '.dbf', shp: prefix + '.shp', shx: prefix + '.shx', out, archiveSha256, allowPreview, selected });
  console.log(`${manifest.shards.length} shards, ${manifest.shards.reduce((n, part) => n + part.features, 0)} county versions`);
}
