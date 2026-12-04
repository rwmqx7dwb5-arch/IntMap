/* Ownership of a shared frontier is decided from both active historical sources.
 * An exterior guide identifies the same boundary; it supplies no historical ink. */
import { samePlace, partitionCorroboratedOverlap, withoutCorroboratedOverlap } from './border-same-place.js';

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

/* Allow one original 0.004° overview step plus the independent guide's
 * 0.001° simplification. This is for identifying a county's exterior,
 * never for joining the country and county by proximity alone. */
const GUIDE_TOLERANCE_KM = 0.65;
/* Historical CShapes matches are evaluated inside the established
 * 25 km positional-error band, after the exterior has been identified. */
const HISTORICAL_TOLERANCE_KM = 25;

/* An active OHM level 1–2 stroke is evidence that the outline is a national
 * frontier. The wide inter-source error band applies only after that identity
 * has been established. A provincial line is never a witness for itself. */
export function corroboratedFrontiers(evidence, nationalWays) {
  if (!evidence?.strokes?.length || !nationalWays.length) return [];
  const eligible = evidence.strokes.filter(f => f.properties?._rec === 'cshapes' && !f.properties?.course);
  if (!eligible.length) return [];
  return samePlace(eligible, nationalWays, {
    epsKm: HISTORICAL_TOLERANCE_KM,
    corroboratingToleranceKm: GUIDE_TOLERANCE_KM,
    preserveUnmatched: true,
  }).modern;
}

/* A dated national relation which uses the same OHM way as a subdivision
 * can contribute the detailed course to the national layer. Reviewed local
 * courses already cite stronger evidence and take precedence. */
export function refineNationalFrontiers(strokes, sharedWays) {
  if (!strokes.length || !sharedWays.length) return strokes;
  const { selected, rest } = partition(strokes, f => f.properties?._rec === 'cshapes' && !f.properties?.course);
  if (!selected.length) return strokes;
  const matched = samePlace(selected, sharedWays, {
    epsKm: HISTORICAL_TOLERANCE_KM, corroboratingToleranceKm: GUIDE_TOLERANCE_KM,
    align: true, preserveUnmatched: true,
    alignProperties: (source, target) => ({ ...source.properties, frontierWay: target.properties?.osm_id }),
  });
  return matched.matchedKm ? rest.concat(matched.era, matched.aligned) : strokes;
}

/* The witness establishes which subdivision pieces are the actual frontier.
 * Inter-source distance is allowed only for those pieces. The accepted
 * national course is then also drawn by the original administrative feature. */
export function alignedSubdivisionInk(features, evidence, corroborated = [], guideToleranceKm = GUIDE_TOLERANCE_KM) {
  if (!features.length || !evidence?.strokes?.length || !corroborated.length) return features;
  const identified = samePlace(features, corroborated, {
    epsKm: guideToleranceKm, captureEra: true, exclusive: true, preserveUnmatched: true,
  });
  if (!identified.matchedKm) return features;
  const result = alignWithNational(identified.eraMatched, evidence.strokes);
  return result === identified.eraMatched ? features : identified.era.concat(result);
}

function alignWithNational(features, strokes) {
  if (!features.length || !strokes.length) return features;
  const snapped = samePlace(features, strokes, {
    epsKm: HISTORICAL_TOLERANCE_KM, corroboratingToleranceKm: GUIDE_TOLERANCE_KM,
    align: true, preserveUnmatched: true,
  });
  return snapped.matchedKm && snapped.aligned?.length ? snapped.era.concat(snapped.aligned) : features;
}

/* OHM publishes a dated way at each applicable administrative level. Its
 * osm_id is stronger evidence than the apparent closeness of two tile paths. */
export function alignedTileInk(features, evidence, corroborated, toleranceKm) {
  if (!features.length || !corroborated.length) return features;
  const byWay = new Map();
  for (const guide of corroborated) {
    const id = guide.properties?.osm_id;
    if (id == null) continue;
    if (!byWay.has(id)) byWay.set(id, []);
    byWay.get(id).push(guide);
  }
  const candidates = new Map(), remainder = [];
  for (const feature of features) {
    const id = feature.properties?.osm_id;
    if (!byWay.has(id)) { remainder.push(feature); continue; }
    if (!candidates.has(id)) candidates.set(id, []);
    candidates.get(id).push(feature);
  }
  const shared = [];
  for (const [id, parts] of candidates) {
    const cut = partitionCorroboratedOverlap(parts, byWay.get(id), toleranceKm);
    shared.push(...cut.shared);
    remainder.push(...cut.leftover);
  }
  const aligned = alignWithNational(shared, evidence.strokes);
  return aligned === shared ? features : remainder.concat(aligned);
}

/** Transfer just the affected native IDs to a source that can carry the
 * replacement course, including the pieces of those ways outside the frontier. */
export function partitionNativeFrontiers(features, evidence, corroborated, guideToleranceKm) {
  const pieces = features.map((f, index) => ({
    ...f, properties: { ...f.properties, _frontierPiece: index },
  }));
  const aligned = alignedTileInk(pieces, evidence, corroborated, guideToleranceKm);
  if (aligned === pieces) return { ids: new Set(), remainder: [] };
  const retained = new Set(aligned);
  const ids = new Set(pieces.filter(f => !retained.has(f)).map(f => f.properties.osm_id).filter(id => id != null));
  const remainder = aligned.filter(f => ids.has(f.properties.osm_id))
    .map(f => ({ ...f, properties: features[f.properties._frontierPiece].properties }));
  return { ids, remainder };
}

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

function withoutReviewedFrontierInk(features, day, evidence, table, reviews, matchesRecord, align = false) {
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
    if (align) {
      const aligned = alignWithNational(identified.eraMatched, shared.length ? shared : national);
      if (aligned !== identified.eraMatched) result = rest.concat(identified.era, aligned);
      continue;
    }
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

export function alignReviewedFrontierInk(features, day, evidence, modern = false, table = guides, reviews = REVIEWS) {
  const matchesRecord = modern ? null : (f, review) => f.properties?._frontierSet === review.set &&
    f.properties?._frontierSource === review.source;
  return withoutReviewedFrontierInk(features, day, evidence, table, reviews, matchesRecord, true);
}
