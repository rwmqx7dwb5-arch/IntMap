/**
 * A profile describes how an issuing administration used a provider's raw levels.
 * The sovereign geometry and date come from the same map snapshot as the boundary.
 * Unknown assignments keep the source fallback. A neighbouring country never
 * inherits a profile just because its tile also contains the profiled country.
 */
const PROFILES = {
  osm: [
    { code: 'JPN', levels: { 7: 2 } },
    { code: 'CHN', levels: { 6: 3 } },
  ],
  ohm: [
    // OHM's dated admin_level=3 records for Wikidata Q27306. The record
    // already supplies the dates and geometry, including changes to Prussia.
    { relations: [2693579, 2693613, 2745229, 2745230, 2959352], levels: { 4: 2, 5: 3, 6: 3 } },
    { gw: 365, from: 19221230, until: 19911226, levels: { 4: 2, 5: 2, 6: 3 } },
  ],
};

// Keep the same containment result while avoiding projecting a continental
// polygon for every small line. The larger overlapping windows handle
// features near a window edge; features that span windows use the full shape.
const STROKE_WINDOWS = new WeakMap();
let polygonClipping = null, clippingLoad = null;
const windowsUseful = (geometries, ground) => geometries.length === 1 &&
  ground.coordinates.flat().reduce((n, ring) => n + ring.length, 0) >= 2000;
function strokeContainment(geometries, ground) {
  const exact = ['within', ground];
  if (!polygonClipping || !windowsUseful(geometries, ground)) return exact;
  if (STROKE_WINDOWS.has(geometries[0])) return STROKE_WINDOWS.get(geometries[0]);
  const polygons = ground.coordinates.map(polygon => {
    let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
    for (const [x, y] of polygon[0]) {
      w = Math.min(w, x); s = Math.min(s, y); e = Math.max(e, x); n = Math.max(n, y);
    }
    return { polygon, w, s, e, n };
  });
  const rectangle = (w, s, e, n) => [[[w, s], [e, s], [e, n], [w, n], [w, s]]];
  // Order the windows with land in them first so view after view over a
  // profiled territory reaches a small exact test before the empty windows.
  const occupied = [], empty = [];
  for (let lon = -180; lon < 180; lon += 30) {
    for (let lat = -90; lat < 90; lat += 20) {
      const w = Math.max(-180, lon - 4), s = Math.max(-90, lat - 4);
      const e = Math.min(180, lon + 34), n = Math.min(90, lat + 24);
      const bounds = rectangle(w, s, e, n);
      const overlapping = polygons.filter(p => p.w < e && p.s < n && p.e > w && p.n > s);
      let coordinates;
      try { coordinates = overlapping.length ? polygonClipping.intersection(overlapping.map(p => p.polygon), bounds) : []; }
      catch (_) { continue; }
      const guard = ['within', { type: 'Polygon', coordinates: bounds }];
      if (coordinates.length) occupied.push(guard, ['within', { type: 'MultiPolygon', coordinates }]);
      else empty.push(guard, false);
    }
  }
  const result = occupied.length ? ['case', ...occupied, ...empty, exact] : exact;
  STROKE_WINDOWS.set(geometries[0], result);
  return result;
}

function applicableTerritories(source, countries, day, subdivisions) {
  const result = [];
  for (const profile of PROFILES[source] || []) {
    if (profile.from != null && !(profile.from <= day && day < profile.until)) continue;
    const records = profile.relations ? subdivisions : countries;
    const candidates = (records?.features || []).filter(feature => {
      if (profile.relations) return profile.relations.some(id => feature.properties?._ck === 'r' + id);
      if (profile.gw != null) {
        return Number(feature.properties?._gw) === profile.gw && !feature.properties?._coastSnap;
      }
      return String(feature.properties?.__code ?? feature.id) === profile.code;
    });
    const geometries = candidates.map(feature => feature.geometry).filter(geometry =>
      geometry?.type === 'Polygon' || geometry?.type === 'MultiPolygon');
    const coordinates = geometries.flatMap(geometry =>
      geometry?.type === 'Polygon' ? [geometry.coordinates] :
      geometry?.type === 'MultiPolygon' ? geometry.coordinates : []);
    if (coordinates.length) {
      const ground = { type: 'MultiPolygon', coordinates };
      result.push({ levels: profile.levels, ground, geometries });
    }
  }
  return result;
}

export function prepareHistoricalDisplayGeometry(countries, day, subdivisions) {
  if (polygonClipping || !applicableTerritories('ohm', countries, day, subdivisions)
    .some(({ geometries, ground }) => windowsUseful(geometries, ground))) return;
  return clippingLoad ||= import('polygon-clipping').then(m => {
    polygonClipping = m.default ?? m;
  }, () => { clippingLoad = null; });
}

export function administrativeDisplayRules(source, countries, day, subdivisions) {
  return applicableTerritories(source, countries, day, subdivisions).map(({ levels, ground, geometries }) => ({
    levels, ground, within: source === 'ohm' ? strokeContainment(geometries, ground) : ['within', ground],
  }));
}

function sourceDisplayLevel(raw) {
  return raw <= 4 ? 1 : raw <= 6 ? 2 : 3;
}

/** Use an applicable territorial profile or the existing source-level display group. */
export function displayLevelExpression(rules, raw = ['get', 'admin_level'], fallback, knownLevel = null) {
  const source = ['to-number', raw, 0];
  const base = fallback ?? ['case', ['<=', source, 4], 1, ['<=', source, 6], 2, 3];
  const result = ['case'];
  for (const { levels, ground, within } of rules) {
    for (const [level, display] of Object.entries(levels)) {
      if (knownLevel && sourceDisplayLevel(+level) !== knownLevel) continue;
      if (display === (fallback ?? sourceDisplayLevel(+level))) continue;
      result.push(['all', ['==', source, +level], within ?? ['within', ground]], display);
    }
  }
  return result.length > 1 ? [...result, base] : base;
}

/** A renderer's within expression cannot test a polygon. Labels use an interior point. */
export function displayLevelAt(rules, raw, coordinate, contains) {
  for (const { levels, ground } of rules) {
    if (levels[raw] && contains(coordinate, ground)) return levels[raw];
  }
  return sourceDisplayLevel(raw);
}


/** Pick a stable interior point without computing a pole for every unit on the main thread. */
export function administrativeAnchor(rings) {
  let south = Infinity, north = -Infinity;
  for (const [, latitude] of rings[0] || []) {
    south = Math.min(south, latitude);
    north = Math.max(north, latitude);
  }
  let point = null, width = 0;
  for (const fraction of [0.5, 0.35, 0.65, 0.2, 0.8]) {
    const y = south + (north - south) * fraction;
    const crossings = [];
    for (const ring of rings) {
      for (let i = 1; i < ring.length; i++) {
        const [ax, ay] = ring[i - 1], [bx, by] = ring[i];
        if ((ay > y) !== (by > y)) crossings.push(ax + (bx - ax) * (y - ay) / (by - ay));
      }
    }
    crossings.sort((a, b) => a - b);
    for (let i = 1; i < crossings.length; i += 2) {
      const span = crossings[i] - crossings[i - 1];
      if (span > width) {
        width = span;
        point = [(crossings[i] + crossings[i - 1]) / 2, y];
      }
    }
  }
  return point;
}
