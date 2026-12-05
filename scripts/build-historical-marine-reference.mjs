import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import polygonClipping from 'polygon-clipping';
import { difference, intersect } from '@turf/turf';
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

export function marineDifference(referencePart, exteriorLand) {
  if (!exteriorLand.length) return null;
  const subject = [referencePart];
  try {
    if (!polygonClipping.intersection(subject, exteriorLand).length) return null;
    const cut = polygonClipping.difference(subject, exteriorLand);
    return cut.length ? polygon(cut) : null;
  } catch (_) {
    const input = pair(subject, exteriorLand);
    if (!intersect(input)) return null;
    const cut = difference(input);
    return cut?.geometry ? cut : null;
  }
}

export function marineExteriors(polys) {
  return polys.map(({p,b}) => ({p:[p[0]],b}));
}

function build() {
  // Fill enclosed water before identifying ocean. The dated surface evidence
  // handles changes to lakes and inland seas separately from this reference.
  const outside = splitTiles(marineExteriors(readOSMLand()));
  const reference = new Land('ne');
  const features = [];
  for (const [key, exterior] of outside) {
    const x = Math.round(key/1000), y = key - x*1000;
    if (fullTile(exterior,[x,y,x+1,y+1])) continue;
    for (const part of reference.tile(x,y) || []) {
      // Keep a coarse island if the independent coast has no matching land.
      const water = marineDifference(part,exterior);
      if (!water) continue;
      water.properties.surface = 'water';
      features.push(water);
    }
  }
  const baseline = createHash('sha256').update(readFileSync(new URL(NE_LAND,root))).digest('hex');
  const document = {version:1,source:{
    publisher:'OpenStreetMap contributors',
    attribution:'OpenStreetMap contributors (ODbL 1.0), via osmdata.openstreetmap.de and @geo-maps/earth-lands-10m ' + OSM_LAND.version,
    url:'https://osmdata.openstreetmap.de/data/land-polygons.html',
    licence:'ODbL 1.0',
    sha256:OSM_LAND.sha256,
  },baseline,features};
  const bytes = gzipSync(JSON.stringify(document),{level:9});
  writeFileSync(output,bytes);
  console.log(`historical marine reference: ${features.length} pieces, ${bytes.length} bytes`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) build();
