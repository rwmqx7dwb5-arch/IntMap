/* Ownership of a shared frontier is decided from both active historical sources.
 * An exterior guide identifies the same boundary; it supplies no historical ink. */
import { samePlace, withoutCorroboratedOverlap } from './border-same-place.js';

const NSW_COUNTIES = { set: 'histadmrecon_sasia_oceania', source: 'recon:AUS-nsw-counties-1829' };
const VICTORIA_COUNTIES = { ...NSW_COUNTIES, source: 'recon:AUS-vic-counties-1849' };
const COLONIAL_PERIOD = { from: 18860101, until: 19010101, exhaustiveLandFrontiers: true };
const PORT_PHILLIP = { ...VICTORIA_COUNTIES, record: 'ohm', exhaustiveLandFrontiers: true };
const COLONIAL_EXTERIOR = { set: 'histadmrecon', exhaustiveLandFrontiers: true, record: 'cshapes' };
const AUSTRALIAN_REVIEWS = [
  // The 1849 proclamation covered the survey from the coast to 36°S. The extension reached the Murray on 7 Dec 1850.
  { ...PORT_PHILLIP, from: 18490302, until: 18501207, id: 'wade-survey', sides: ['Q18348382', 'Q35715'] },
  { ...PORT_PHILLIP, from: 18501207, until: 18510701, id: 'victoria-south-australia', sides: ['Q18348382', 'Q35715'] },
  { ...PORT_PHILLIP, from: 18510701, until: 18860101, id: 'victoria-south-australia', sides: ['Q56850459', 'Q35715'] },
  { ...PORT_PHILLIP, from: 18510701, until: 18860101, id: 'nsw-victoria', sides: ['Q18348382', 'Q56850459'] },
  { ...NSW_COUNTIES, ...COLONIAL_PERIOD, id: 'nsw-south-australia', sides: [901, 903], record: 'cshapes' },
  { ...NSW_COUNTIES, ...COLONIAL_PERIOD, id: 'nsw-victoria', sides: [901, 904], record: 'cshapes' },
  { ...NSW_COUNTIES, ...COLONIAL_PERIOD, id: 'nsw-queensland', sides: [901, 905], record: 'cshapes' },
  { ...VICTORIA_COUNTIES, ...COLONIAL_PERIOD, id: 'nsw-victoria', sides: [901, 904], record: 'cshapes' },
  { ...VICTORIA_COUNTIES, ...COLONIAL_PERIOD, id: 'victoria-south-australia', sides: [904, 903], record: 'cshapes' },
];

const REVIEWS = [...AUSTRALIAN_REVIEWS,
  // Each interval ends when the underlying set of proxy units or the border changes.
  { ...COLONIAL_EXTERIOR, id: 'gold-coast-german-togoland', source: 'recon:GHA-territories-1874',
    from: 18991114, until: 19010926, sides: [452, 460] },
  { ...COLONIAL_EXTERIOR, id: 'east-africa-uganda', source: 'recon:KEN-provinces-1895',
    from: 18950701, until: 19020401, sides: [500, 501] },
  { ...COLONIAL_EXTERIOR, id: 'uganda-congo-free-state', source: 'recon:UGA-provinces-1894',
    from: 19000310, until: 19100101, sides: [490, 500] },
  { ...COLONIAL_EXTERIOR, id: 'northeastern-northwestern-rhodesia', source: 'recon:ZMB-colonial-1899',
    from: 18991128, until: 19050530, sides: [5518, 5519] },
];

/* Allow one original 0.004° overview step plus the independent guide's
 * 0.001° simplification. This is for identifying a county's exterior,
 * never for joining the country and county by proximity alone. */
const GUIDE_TOLERANCE_KM = 0.65;
/* Historical CShapes matches are evaluated inside the established
 * 25 km positional-error band, after the exterior has been identified. */
const HISTORICAL_TOLERANCE_KM = 25;

const inForce = (review, day) => day >= review.from && day < review.until;
export const isSharedFrontierDay = day => REVIEWS.some(review => inForce(review, day));

let guides;
let pending;
export function loadSharedFrontierGeometry() {
  if (guides) return Promise.resolve(guides);
  return pending ??= import('./hist-admin-frontier-paths.js').then(
    ({ sharedFrontierGuides }) => (guides = sharedFrontierGuides),
    (error) => { pending = null; throw error; },
  );
}

const line = coordinates => ({ type: 'Feature', geometry: { type: 'LineString', coordinates }, properties: {} });
const ownerOf = feature => feature.properties?._gw ?? feature.properties?._qid;

function partition(features, test) {
  const selected = [];
  const rest = [];
  for (const feature of features) (test(feature) ? selected : rest).push(feature);
  return { selected, rest };
}

function observesBothSides(review, evidence) {
  return !!evidence?.polities && review.sides.every(id => evidence.polities.has(id))
    && evidence.strokes?.some(f => f.properties?._rec === review.record && review.sides.includes(ownerOf(f)));
}

function identifiedExterior(features, guide) {
  return samePlace(features, guide.map(line), { epsKm: GUIDE_TOLERANCE_KM, captureEra: true });
}

function exactCommonStroke(features, [left, right]) {
  const segments = new Map();
  const common = new Map();
  const collect = (feature, visit) => {
    const { type, coordinates } = feature.geometry;
    const lines = type === 'LineString' ? [coordinates] : coordinates;
    for (const path of lines) for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i], ap = a[0] + ',' + a[1], bp = b[0] + ',' + b[1];
      visit(ap < bp ? ap + '|' + bp : bp + '|' + ap, [a, b]);
    }
  };
  for (const f of features) if (ownerOf(f) === left) collect(f, (key, segment) => segments.set(key, segment));
  for (const f of features) if (ownerOf(f) === right) collect(f, key => {
    if (segments.has(key)) common.set(key, segments.get(key));
  });
  return common.size ? [{ type: 'Feature', geometry: { type: 'MultiLineString', coordinates: [...common.values()] }, properties: {} }] : [];
}

/* CShapes draws some common edges with extra vertices on one side. Compare
 * collinear intervals at the record's coordinate precision so a vertex
 * cannot break a continuous, jointly drawn frontier. */
function commonStroke(features, [left, right]) {
  const scale = 1e5;
  const grid = ([x, y]) => [Math.round(x * scale), Math.round(y * scale)];
  const gcd = (a, b) => {
    while (b) [a, b] = [b, a % b];
    return a;
  };
  const axes = new Map();
  for (const feature of features) {
    const owner = ownerOf(feature);
    const side = owner === left ? 0 : owner === right ? 1 : -1;
    if (side < 0) continue;
    const { type, coordinates } = feature.geometry;
    const lines = type === 'LineString' ? [coordinates] : coordinates;
    for (const path of lines) for (let i = 1; i < path.length; i++) {
      const a = grid(path[i - 1]), b = grid(path[i]);
      let dx = b[0] - a[0], dy = b[1] - a[1];
      const divisor = gcd(Math.abs(dx), Math.abs(dy));
      if (!divisor) continue;
      const direction = dx < 0 || (dx === 0 && dy < 0) ? -divisor : divisor;
      dx /= direction;
      dy /= direction;
      const axis = [dx, dy, dx * a[1] - dy * a[0]].join(',');
      if (!axes.has(axis)) axes.set(axis, [[], []]);
      const order = ([x, y]) => dx * x + dy * y;
      const ends = [{ t: order(a), p: path[i - 1] }, { t: order(b), p: path[i] }];
      if (ends[0].t > ends[1].t) ends.reverse();
      axes.get(axis)[side].push(ends);
    }
  }
  const common = [];
  const byStart = ([a], [b]) => a.t - b.t;
  for (const [as, bs] of axes.values()) {
    as.sort(byStart);
    bs.sort(byStart);
    let i = 0, j = 0;
    while (i < as.length && j < bs.length) {
      const [a0, a1] = as[i], [b0, b1] = bs[j];
      const from = a0.t >= b0.t ? a0 : b0, until = a1.t <= b1.t ? a1 : b1;
      if (from.t < until.t) common.push([from.p, until.p]);
      if (a1.t <= b1.t) i++;
      if (b1.t <= a1.t) j++;
    }
  }
  return common.length ? [{ type: 'Feature', geometry: { type: 'MultiLineString', coordinates: common }, properties: {} }] : [];
}
function comparisonGroups(day, evidence, table, reviews) {
  if (!table || !evidence) return [];
  const groups = new Map();
  for (const review of reviews) {
    if (!inForce(review, day)) continue;
    const key = review.set + '|' + review.source;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(review);
  }
  return [...groups.values()].filter(group => group.every(review => review.exhaustiveLandFrontiers
    && table[review.id]?.length && observesBothSides(review, evidence)));
}

export function sharedFrontierComparisonOwners(day, evidence, table = guides, reviews = REVIEWS) {
  return new Set(comparisonGroups(day, evidence, table, reviews).flatMap(group => group.flatMap(review => review.sides)));
}

/* The distance meter asks whether both sources draw the same frontier.
 * For completely reviewed sources, only the identified exterior can be
 * a candidate. A surviving exterior still triggers the ordinary check. */
export function partitionSharedFrontierComparisonInk(features, day, evidence, table = guides, reviews = REVIEWS) {
  let ordinary = features;
  const verifiedExterior = [];
  for (const group of comparisonGroups(day, evidence, table, reviews)) {
    const [{ set, source }] = group;
    const { selected, rest } = partition(ordinary, f => f.properties?._frontierSet === set
      && f.properties?._frontierSource === source);
    if (!selected.length) continue;
    const guide = group.flatMap(review => table[review.id]);
    const { eraMatched = [] } = identifiedExterior(selected, guide);
    ordinary = rest;
    verifiedExterior.push(...eraMatched);
  }
  return { ordinary, verifiedExterior };
}

function withoutReviewedFrontierInk(features, day, evidence, table, reviews, matchesRecord) {
  if (!table || !evidence?.polities || !evidence.strokes?.length) return features;
  let result = features;
  for (const review of reviews) {
    if (!inForce(review, day) || !observesBothSides(review, evidence)) continue;
    const guide = table[review.id];
    if (!guide?.length) continue;
    const national = evidence.strokes.filter(f => f.properties?._rec === review.record
      && review.sides.includes(ownerOf(f)));
    if (!national.length) continue;
    const { selected, rest } = matchesRecord ? partition(result, f => matchesRecord(f, review)) : { selected: result, rest: [] };
    if (!selected.length) continue;
    const identified = identifiedExterior(selected, guide);
    if (!identified.eraMatched?.length) continue;
    const shared = (review.record === 'ohm' ? exactCommonStroke : commonStroke)(national, review.sides);
    if (shared.length) {
      const remaining = withoutCorroboratedOverlap(identified.eraMatched, shared, HISTORICAL_TOLERANCE_KM);
      if (remaining !== identified.eraMatched) result = rest.concat(identified.era, remaining);
      continue;
    }
    const visible = samePlace(identified.eraMatched, national, {
      epsKm: HISTORICAL_TOLERANCE_KM,
      // A county's identified exterior may be divided into runs shorter than the national record's error band.
      corroboratingToleranceKm: GUIDE_TOLERANCE_KM,
    });
    if (visible.matchedKm) result = rest.concat(identified.era, visible.era);
  }
  return result;
}

export function withoutSharedFrontierInk(features, day, evidence, table = guides, reviews = REVIEWS) {
  return withoutReviewedFrontierInk(features, day, evidence, table, reviews,
    (f, review) => f.properties?._frontierSet === review.set && f.properties?._frontierSource === review.source);
}

/* The continuity layer already receives today's administrative boundaries. They need
 * the same independent exterior and historical stroke proof, without gap-row IDs. */
export function withoutModernSharedFrontierInk(features, day, evidence, table = guides, reviews = AUSTRALIAN_REVIEWS) {
  return withoutReviewedFrontierInk(features, day, evidence, table, reviews);
}
