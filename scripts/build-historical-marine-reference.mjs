import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import polygonClipping from 'polygon-clipping';
import { intersect } from '@turf/turf';
import preciseUnion from '@turf/union';
import { Land, NE_LAND, OSM_LAND, readOSMLand, splitTiles } from './histclio/coast-snap.mjs';

const root = new URL('../', import.meta.url);
const output = new URL('data/historical-marine-reference.json.gz', root);
const polygon = coordinates => ({type:'Feature',properties:{},geometry:{type:'MultiPolygon',coordinates}});
const pair = (a,b) => ({type:'FeatureCollection',features:[polygon(a),polygon(b)]});

function fullTile(parts, [west,south,east,north]) {
  if (parts.length !== 1 || parts[0].length !== 1) return false;
  const ring = parts[0][0];
  return ring.every(([x,y],i) => {
    const [a,b] = ring[(i+1) % ring.length];
    return (x === a && (x === west || x === east)) || (y === b && (y === south || y === north));
  }) &&
    [[west,south],[west,north],[east,south],[east,north]]
      .every(([x,y]) => ring.some(point => point[0] === x && point[1] === y));
}

export function refineMarineReference(referencePart, exteriorLand) {
  const subject = [referencePart];
  if (!exteriorLand.length) return subject;
  try {
    const land = polygonClipping.intersection(subject, exteriorLand);
    return land.length ? land : subject;
  } catch (_) {
    const land = intersect(pair(subject, exteriorLand))?.geometry;
    return !land ? subject : land.type === 'Polygon' ? [land.coordinates] : land.coordinates;
  }
}

export function marineExteriors(polys) {
  return polys.map(({p,b}) => ({p:[p[0]],b}));
}

function build() {
  // Fill enclosed water before identifying ocean. The dated surface evidence
  // handles changes to lakes and inland seas separately from this reference.
  const outside = splitTiles(marineExteriors(readOSMLand()));
  const reference = splitTiles(new Land('ne').polys);
  const polygons = [];
  for (const [key, parts] of reference) {
    const x = Math.round(key/1000), y = key - x*1000;
    const tile = [x,y,x+1,y+1];
    const exterior = outside.get(key);
    let land = parts;
    if (!fullTile(parts,tile)) {
      try { land = polygonClipping.union(parts); }
      catch (_) {
        const exact = preciseUnion(pair(parts,parts))?.geometry;
        land = !exact ? [] : exact.type === 'Polygon' ? [exact.coordinates] : exact.coordinates;
      }
    }
    if (!exterior || fullTile(exterior,tile)) polygons.push(...land);
    else for (const part of land) polygons.push(...refineMarineReference(part,exterior));
  }
  const baseline = createHash('sha256').update(readFileSync(new URL(NE_LAND,root))).digest('hex');
  const document = {version:2,source:{
    publisher:'OpenStreetMap contributors',
    attribution:'OpenStreetMap contributors (ODbL 1.0), via osmdata.openstreetmap.de and @geo-maps/earth-lands-10m ' + OSM_LAND.version,
    url:'https://osmdata.openstreetmap.de/data/land-polygons.html',
    licence:'ODbL 1.0',
    sha256:OSM_LAND.sha256,
  },baseline,polygons};
  const bytes = gzipSync(JSON.stringify(document),{level:9});
  writeFileSync(output,bytes);
  console.log(`historical marine reference: ${polygons.length} pieces, ${bytes.length} bytes`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) build();
