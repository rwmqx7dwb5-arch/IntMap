/* Dated territorial rings transcribed from a historical map. The matching
 * subdivision collection uses the same exterior coordinates. */
import { withoutCorroboratedOverlap } from './border-same-place.js';

const ARCHIVES = [
  { id:'congo-territory', file:'data/hist-congo-territory.json',
    reach:[18880801,19600630], bounds:[11,-14,34,7], owners:[490,'Q76048'],
    subdivisionSet:'histadmsurveycongo' },
];

export const ARCHIVAL_TERRITORY = 'archival-territory';

export function archivalEdges(rows) {
  const precision = new Map();
  for (const { from, to, precision: start, endPrecision } of rows) {
    for (const [edge, stated] of [[from,start],[to,endPrecision || start]]) {
      // The edge of a year-only map is a render key, even when the adjoining
      // outline was dated by a different instrument.
      if (stated === 'year' || (stated === 'month' && precision.get(edge) !== 'year') || !precision.has(edge))
        precision.set(edge,stated || 'day');
    }
  }
  return [...precision].sort(([a],[b]) => a-b);
}

export function archivalTerritories(load) {
  const pending = new Map();
  function read(entry) {
    if (!pending.has(entry)) {
      const request = Promise.resolve().then(() => load(entry.file)).then(data => {
        if (!data?.source?.title || !data.source.url || !Array.isArray(data.epochs))
          throw new Error('Invalid archival territory: ' + entry.file);
        return data.epochs.map(epoch => {
          const {from,to,gw,coords} = epoch;
          const source = epoch.source || data.source;
          if (!Number.isInteger(gw) || !Number.isInteger(from) || !Number.isInteger(to) ||
              to <= from || !coords?.length || !source.title || !source.url)
            throw new Error('Invalid archival territory epoch: ' + entry.file);
          return { ...epoch, source,
            geometry:{type:'MultiPolygon',coordinates:coords} };
        });
      }).catch(error => { pending.delete(entry); throw error; });
      pending.set(entry,request);
    }
    return pending.get(entry);
  }
  return {
    at: (day, owners) => ARCHIVES.filter(({reach:[start,end],owners:carriers}) =>
      day >= start && day < end && (!owners || carriers.some(owners)))
      .map(entry => ({ ...entry, read:read(entry) })),
    near: (lng,lat) => ARCHIVES.filter(({bounds:[w,s,e,n]}) => lng >= w && lng <= e && lat >= s && lat <= n)
      .map(entry => ({ ...entry, read:read(entry) })),
  };
}

export function archivalStroke(feature, epoch) {
  const omitted = new Set(epoch.strokeOmissions?.map(mark => mark.join(',')));
  const lines = [];
  epoch.geometry.coordinates.forEach((polygon,p) => polygon.forEach((ring,r) => {
    let run = null;
    for (let j=0; j<ring.length-1; j++) {
      if (omitted.has(`${p},${r},${j}`)) {
        run = null;
        continue;
      }
      if (!run) { run = [ring[j]]; lines.push(run); }
      run.push(ring[j+1]);
    }
  }));
  return { type:'Feature', geometry:{type:'MultiLineString',coordinates:lines},
    properties:{_gw:feature.properties._gw,_rec:ARCHIVAL_TERRITORY,BORDERPRECISION:1} };
}

const linePaths = ({ geometry }) => geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates;
export const archivalEdgeKey = (a,b) => {
  const left = a.join(','), right = b.join(',');
  return left < right ? left+'|'+right : right+'|'+left;
};

/* A neighbour can still carry the old copy of the same frontier. Identify
 * it by the common vertices in the replaced national supply. A nearby
 * archival line alone cannot establish that two frontiers are the same. */
export function archivalFrontiers(features, replacements) {
  let ordinary = features;
  for (const { legacy, stroke } of replacements) {
    const replaced = new Set();
    let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
    for (const path of legacy.flatMap(linePaths)) {
      for (const [x,y] of path) {
        west = Math.min(west,x); south = Math.min(south,y);
        east = Math.max(east,x); north = Math.max(north,y);
      }
      for (let i=1; i<path.length; i++) replaced.add(archivalEdgeKey(path[i-1],path[i]));
    }
    if (!replaced.size) continue;
    const shares = (a,b) => b[0] >= west && b[0] <= east && b[1] >= south && b[1] <= north && replaced.has(archivalEdgeKey(a,b));
    const retained = [];
    for (const feature of ordinary) {
      const paths = linePaths(feature);
      if (!paths.some(path => path.some((b,i) => i > 0 && shares(path[i-1],b)))) {
        retained.push(feature);
        continue;
      }
      const matching = [], untouched = [];
      for (const path of paths) {
        let run, last;
        for (let i=1; i<path.length; i++) {
          const shared = shares(path[i-1],path[i]);
          if (shared !== last) {
            run = [path[i-1]];
            (shared ? matching : untouched).push(run);
            last = shared;
          }
          run.push(path[i]);
        }
      }
      const copy = coordinates => ({ ...feature, geometry:{ type:'MultiLineString',coordinates } });
      const candidate = copy(matching);
      // Use the check:histlineprecision band only after identifying the copy.
      const overlap = [candidate];
      const remaining = withoutCorroboratedOverlap(overlap, [stroke], 25);
      if (remaining === overlap) { retained.push(feature); continue; }
      if (untouched.length) retained.push(copy(untouched));
      retained.push(...remaining);
    }
    ordinary = retained;
  }
  return ordinary;
}
