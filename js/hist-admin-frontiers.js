/* Ownership of a shared frontier is decided from both active historical sources.
 * An exterior guide identifies the same boundary; it supplies no historical ink. */
import { samePlace, withoutCorroboratedOverlap } from './border-same-place.js';

const NSW_COUNTIES = { set: 'histadmrecon_sasia_oceania', source: 'recon:AUS-nsw-counties-1829' };
const VICTORIA_COUNTIES = { ...NSW_COUNTIES, source: 'recon:AUS-vic-counties-1849' };
const COLONIAL_PERIOD = { from: 18860101, until: 19010101, exhaustiveLandFrontiers: true };
const PORT_PHILLIP = { ...VICTORIA_COUNTIES, record: 'ohm', exhaustiveLandFrontiers: true };
const REVIEWS = [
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

// The KRP dossier uses current ADM2 atoms, including this overland section
// of the later Sino-DPRK frontier, for its full span. It is a polygon
// approximation, with no period evidence for ink along this particular path.
const PAEKTU = { id: 'paektu-east-of-lake', set: 'histadmrecon_east_asia',
  source: 'recon:KRP-provinces-1700', from: 17000101, until: 19541030 };

/* Allow one original 0.004° overview step plus the independent guide's
 * 0.001° simplification. This is for identifying a county's exterior,
 * never for joining the country and county by proximity alone. */
const GUIDE_TOLERANCE_KM = 0.65;
/* Historical CShapes matches are evaluated inside the established
 * 25 km positional-error band, after the exterior has been identified. */
const HISTORICAL_TOLERANCE_KM = 25;

const inForce = (review, day) => day >= review.from && day < review.until;
export const isSharedFrontierDay = day => REVIEWS.some(review => inForce(review, day));
export const isAnachronisticFrontierDay = (day, set = PAEKTU.set) => set === PAEKTU.set && inForce(PAEKTU, day);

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

function identifiedExterior(features, guide, excluded) {
  return samePlace(features, guide.map(line), { epsKm: GUIDE_TOLERANCE_KM, captureEra: true, excluded });
}

/* Keep track of the runs actually cut, so the meter can compare their surviving
 * parts over their drawn extent. Each untouched run keeps its original coordinates. */
export function withoutAnachronisticFrontierInk(features, day, table = guides) {
  const unchanged = { retained: features, clipped: [] };
  const guide = table?.[PAEKTU.id];
  if (!guide?.length || !isAnachronisticFrontierDay(day)) return unchanged;
  const { selected, rest } = partition(features, f => f.properties?._frontierSet === PAEKTU.set
    && f.properties?._frontierSource === PAEKTU.source);
  if (!selected.length) return unchanged;
  const runs = selected.flatMap(feature => {
    const { type, coordinates } = feature.geometry;
    return type === 'LineString' ? [feature] : coordinates.map(path => ({ ...line(path), properties: feature.properties }));
  });
  const marked = runs.map((feature, run) => ({ ...feature, properties: { run } }));
  // The reviewed path runs east to west. Do not extend it along the adjoining
  // border, even where that border continues on a similar course.
  const [path] = guide;
  const { era, eraMatched, matchedKm } = identifiedExterior(marked, guide, x => x > path[0][0] || x < path.at(-1)[0]);
  if (!matchedKm) return unchanged;
  const removed = new Set(eraMatched.map(f => f.properties.run));
  const retained = rest.concat(runs.filter((_, run) => !removed.has(run)));
  const clipped = era.filter(f => removed.has(f.properties.run))
    .map(f => ({ ...f, properties: runs[f.properties.run].properties }));
  return { retained, clipped };
}

/* The same drawn edge on both named colonies is their actual common stroke.
 * A coordinate on an unrelated side of either colony cannot identify it. */
function commonStroke(features, [left, right]) {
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
    const shared = commonStroke(national, review.sides);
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
export function withoutModernSharedFrontierInk(features, day, evidence, table = guides, reviews = REVIEWS) {
  return withoutReviewedFrontierInk(features, day, evidence, table, reviews);
}
