#!/usr/bin/env node
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, open, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import pointInPolygon from '@turf/boolean-point-in-polygon';
import { readShpArea } from './lib/elections-geo.mjs';
import { SOURCE, readCountyRows } from './histsurveys/newberry-counties.mjs';
import { buildCountyShards } from './build-newberry-county-shards.mjs';

const ZIP_BYTES = 515_518_205;
const LAST_MODIFIED = 'Thu, 15 Dec 2016 06:08:01 GMT';
const MIRROR = 'https://github.com/rwmqx7dwb5-arch/IntMap/releases/download/source-newberry-counties-' +
  SOURCE.archiveSha256.slice(0, 12) + '/US_AtlasHCB_Counties.zip';
const normalizeDate = date => +date.replaceAll('-', '');
const active = (row, date) => normalizeDate(row.start) <= date && date <= normalizeDate(row.lastDay);
const WITNESSES = [
  { date: 17750701, point: [-78.638, 35.779], parent: 'North Carolina Colony', id: 'ncs_wake' },
  { date: 17750701, point: [-71.10, 42.31], parent: 'Massachusetts Colony', id: 'mas_suffolk' },
  { date: 17750701, point: [-75.164, 39.950], parent: 'Pennsylvania Colony', id: 'pas_philadelphia' },
  { date: 17880727, point: [-81.454, 39.419], parent: 'Northwest Territory', id: 'ohs_washington' },
  { date: 17900104, point: [-84.513, 39.104], parent: 'Northwest Territory', id: 'ohs_hamilton' },
];

function member(names, extension) {
  const candidates = names.filter(name => name.toLowerCase().endsWith(extension));
  if (candidates.length !== 1) throw new Error('Expected one Newberry ZIP member matching ' + extension);
  return candidates[0];
}

async function extract(zip, name, output) {
  const child = spawn('unzip', ['-p', zip, name], { stdio: ['ignore', 'pipe', 'inherit'] });
  await Promise.all([
    pipeline(child.stdout, createWriteStream(output, { flags: 'wx' })),
    new Promise((accept, reject) => {
      child.once('error', reject);
      child.once('close', code => code === 0 ? accept() : reject(new Error('unzip exited ' + code)));
    }),
  ]);
}

async function digest(file) {
  const h = createHash('sha256');
  for await (const data of createReadStream(file)) h.update(data);
  return h.digest('hex');
}

async function download(zip) {
  // Match the publisher's exact ZIP. The GitHub runner could not open Newberry's HTTPS endpoint.
  const response = await fetch(MIRROR, { signal: AbortSignal.timeout(8 * 60 * 1000) });
  if (!response.ok) throw new Error('Newberry original ZIP cache returned HTTP ' + response.status);
  await pipeline(Readable.fromWeb(response.body), createWriteStream(zip, { flags: 'wx' }));
  if ((await stat(zip)).size !== ZIP_BYTES) throw new Error('Newberry archive byte count changed');
  const sha = await digest(zip);
  if (sha !== SOURCE.archiveSha256) throw new Error('Newberry source SHA-256 changed: ' + sha);
  return sha;
}

function stateAudit(rows, stateReference) {
  const byParent = Object.groupBy(rows.filter(row => row.category === 'county-equivalent'), row => row.parent);
  const stateNames = stateReference.features.map(f => f.properties.NAME ?? f.properties.name);
  if (stateNames.length !== 51 || new Set(stateNames).size !== 51 || stateNames.some(name => !name)) {
    throw new Error('The modern state reference must identify 50 states and the District of Columbia');
  }
  const coverage = Object.fromEntries(stateNames.sort().map(name => {
    const versions = byParent[name] ?? [];
    const current = versions.filter(row => active(row, 20001231));
    if (current.length === 0 && name !== 'District of Columbia') throw new Error('No 2000 candidate for ' + name);
    return [name, {
      versions: versions.length,
      inForceAtSourceEnd: current.length,
      sumOfSourcePolygonSqMiAtEnd: +current.reduce((sum, row) => sum + row.upstreamAreaSqMi, 0).toFixed(2),
    }];
  }));
  return coverage;
}

async function geometryAudit(shp, offsets, rows) {
  if (offsets.readInt32BE(0) !== 9994 || offsets.length !== 100 + rows.length * 8) {
    throw new Error('SHX cannot identify exactly one shape for each DBF row');
  }
  const file = await open(shp);
  try {
    const header = Buffer.alloc(100);
    if ((await file.read(header, 0, header.length, 0)).bytesRead !== 100 || header.readInt32BE(0) !== 9994
        || header.readInt32LE(32) !== 5 || header.readInt32BE(24) * 2 !== (await file.stat()).size) {
      throw new Error('Expected an intact Esri Polygon shapefile');
    }
    const record = Buffer.alloc(52);
    let next = 100;
    let vertices = 0;
    const witnesses = new Map();
    for (let i = 0; i < rows.length; i++) {
      const offset = offsets.readInt32BE(100 + i * 8) * 2;
      const length = offsets.readInt32BE(104 + i * 8) * 2;
      if (offset !== next || length < 44 || (await file.read(record, 0, record.length, offset)).bytesRead !== 52
          || record.readInt32BE(0) !== i + 1 || record.readInt32BE(4) * 2 !== length || record.readInt32LE(8) !== 5) {
        throw new Error('Inconsistent DBF/SHP/SHX at polygon ' + rows[i].idNum);
      }
      const rings = record.readInt32LE(44);
      const points = record.readInt32LE(48);
      if (rings < 1 || points < rings * 4 || 44 + rings * 4 + points * 16 !== length) {
        throw new Error('Unexpected ring structure at polygon ' + rows[i].idNum);
      }
      const row = rows[i];
      for (const witness of WITNESSES) {
        if (row.category !== 'county-equivalent' || row.id !== witness.id || row.parent !== witness.parent || !active(row, witness.date)) continue;
        const bytes = Buffer.alloc(length);
        if ((await file.read(bytes, 0, length, offset + 8)).bytesRead !== length) throw new Error('Incomplete witness geometry');
        const geometry = readShpArea(bytes);
        if (!pointInPolygon(witness.point, geometry)) throw new Error('Witness lies outside ' + witness.id + ' on ' + witness.date);
        witnesses.set(witness, { ...witness, name: row.name, version: row.version, citation: row.citation });
      }
      vertices += points;
      next = offset + 8 + length;
    }
    if (next !== header.readInt32BE(24) * 2) throw new Error('SHP has unindexed bytes');
    if (witnesses.size !== WITNESSES.length) throw new Error('Could not locate every dated witness in the archive');
    return { polygons: rows.length, vertices, witnesses: [...witnesses.values()] };
  } finally {
    await file.close();
  }
}

const temporary = await mkdtemp(join(tmpdir(), 'intmap-newberry-audit-'));
try {
  const [mode, output] = process.argv.slice(2);
  if (mode && (mode !== '--shards' || !output)) throw new Error('Select --shards <candidate directory> or omit arguments for the audit only');
  const zip = join(temporary, 'counties.zip');
  const sha = await download(zip);
  const files = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).trim().split('\n');
  const attributeBytes = execFileSync('unzip', ['-p', zip, member(files, '.dbf')], { maxBuffer: 32 * 1024 * 1024 });
  const offsets = execFileSync('unzip', ['-p', zip, member(files, '.shx')]);
  const projection = execFileSync('unzip', ['-p', zip, member(files, '.prj')], { encoding: 'utf8' });
  if (!/WGS_1984/i.test(projection) || /PROJCS/i.test(projection)) throw new Error('Expected geographic WGS84');
  const rows = readCountyRows(attributeBytes);
  const shp = join(temporary, 'counties.shp');
  const stateReference = JSON.parse(await readFile(new URL('../data/us-states.json', import.meta.url), 'utf8'));
  await extract(zip, member(files, '.shp'), shp);
  const shapes = await geometryAudit(shp, offsets, rows);
  const categories = Object.fromEntries(Object.entries(Object.groupBy(rows, r => r.category)).map(([key, values]) => [key, values.length]));
  console.log(JSON.stringify({ edition: SOURCE.edition, archive: { sha256: sha, bytes: ZIP_BYTES, lastModified: LAST_MODIFIED },
    shapes, categories, byStateAtSourceEnd: stateAudit(rows, stateReference) }, null, 2));
  if (output) {
    const dbf = join(temporary, 'counties.dbf'), shx = join(temporary, 'counties.shx');
    await Promise.all([extract(zip, member(files, '.dbf'), dbf), extract(zip, member(files, '.shx'), shx)]);
    const result = await buildCountyShards({ dbf, shp, shx, out: output, archiveSha256: sha, compressed: true });
    if (result.shards.reduce((n, part) => n + part.features, 0) !== categories['county-equivalent']) {
      throw new Error('The candidate shards omit county-equivalent versions');
    }
    console.log('Wrote ' + result.shards.length + ' verified jurisdiction and unit-type candidate shards.');
  }
} finally {
  await rm(temporary, { recursive: true, force: true });
}
