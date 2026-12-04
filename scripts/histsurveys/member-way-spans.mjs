import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const equal = (left, right) => left[0] === right[0] && left[1] === right[1];
const key = position => position.join(',');
const wrap = (index, length) => ((index % length) + length) % length;

export function ringWaySpans(polygons, members) {
  const vertices = new Map();
  polygons.forEach((polygon, polygonIndex) => {
    polygon.forEach((ring, ringIndex) => {
      if (ring.length < 4 || !equal(ring[0], ring.at(-1))) throw new Error('Expected a closed boundary ring');
      for (let vertex = 0; vertex < ring.length - 1; vertex++) {
        const id = key(ring[vertex]);
        if (!vertices.has(id)) vertices.set(id, []);
        vertices.get(id).push([polygonIndex, ringIndex, vertex]);
      }
    });
  });
  return members.map(({ ref, geometry }) => {
    const points = geometry?.map(({ lon, lat }) => [lon, lat]);
    if (!points || points.length < 2) throw new Error(`Way ${ref} has no line geometry`);
    const matches = [];
    for (const [polygon, ringIndex, start] of vertices.get(key(points[0])) || []) {
      const ring = polygons[polygon][ringIndex];
      for (const direction of [1, -1]) {
        if (points.every((point, index) => equal(point, ring[wrap(start + index * direction, ring.length - 1)]))) {
          matches.push([ref, polygon, ringIndex, start, points.length * direction]);
        }
      }
    }
    if (matches.length !== 1) throw new Error(`Way ${ref} has ${matches.length} exact occurrences in the boundary rings`);
    return matches[0];
  });
}

export function makeWaySpans(record, snapshot) {
  const byId = new Map(snapshot.elements.map(element => [element.id, element]));
  return Object.fromEntries(record.rows.map(({ id, geometry }) => {
    const relation = byId.get(id);
    if (!relation || relation.type !== 'relation') throw new Error(`Relation ${id} is missing from the snapshot`);
    return [`relation/${id}`, ringWaySpans(geometry, relation.members.filter(member => member.type === 'way'))];
  }));
}

function main([snapshotPath]) {
  if (!snapshotPath) throw new Error('Usage: node scripts/histsurveys/member-way-spans.mjs <reviewed Overpass snapshot>');
  const snapshot = readFileSync(snapshotPath);
  const ledgerPath = new URL('../../data/hist-admin-member-ways.json', import.meta.url);
  const ledger = JSON.parse(readFileSync(ledgerPath));
  if (createHash('sha256').update(snapshot).digest('hex') !== ledger.sources['ohm-rsfsr'].snapshotSha256) {
    throw new Error('Overpass snapshot does not match the reviewed input');
  }
  const record = JSON.parse(readFileSync(new URL('./ohm-rsfsr-record.json', import.meta.url)));
  ledger.sources['ohm-rsfsr'].claims = makeWaySpans(record, JSON.parse(snapshot));
  writeFileSync(ledgerPath, JSON.stringify(ledger, null, 2) + '\n');
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) main(process.argv.slice(2));
