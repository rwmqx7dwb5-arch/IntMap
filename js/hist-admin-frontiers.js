/* Ownership of a shared frontier is decided from both active historical sources.
 * An exterior guide identifies the same boundary; it supplies no historical ink. */
import { samePlace, partitionCorroboratedOverlap, withoutCorroboratedOverlap } from './border-same-place.js';
import { RECORD_PRECISION } from './hist-courses.js';
import { clipLines } from './admin-present.js';
import { linesOf, nearLines } from './admin-continuity.js';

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

/* The display accepts date strings it cannot order, but the stronger claim
 * that two sources describe the same dated frontier requires an ordered span. */
export function frontierWayInForce(feature, day) {
  const p = feature?.properties;
  return !!p && Number.isFinite(p.start_decdate) && p.start_decdate <= day &&
    (p.end_decdate == null ? !p.end_date : Number.isFinite(p.end_decdate) && day < p.end_decdate);
}

const approximateError = new Map(Object.values(RECORD_PRECISION).map(r => [r.rec, Math.max(...r.seamP90Km)]));
function byPositionalError(strokes) {
  const groups = new Map(), other = [];
  for (const feature of strokes) {
    const p = feature.properties;
    const error = p?.course || p?.disputed ? 0
      : p?._rec === 'cshapes' ? HISTORICAL_TOLERANCE_KM
      : p?._rec === 'ohm' ? GUIDE_TOLERANCE_KM : approximateError.get(p?._rec);
    if (!error) { other.push(feature); continue; }
    if (!groups.has(error)) groups.set(error, []);
    groups.get(error).push(feature);
  }
  return { groups, other };
}

/* An active OHM level 1–2 stroke independently identifies a national
 * frontier. Apply the measured position error of the original record. */
export function corroboratedFrontiers(evidence, nationalWays) {
  if (!evidence?.strokes?.length || !nationalWays.length) return [];
  const { groups } = byPositionalError(evidence.strokes);
  const accepted = [];
  for (const [epsKm, strokes] of groups) {
    const match = samePlace(strokes, nationalWays, { epsKm,
      corroboratingToleranceKm: GUIDE_TOLERANCE_KM, preserveUnmatched: true });
    accepted.push(...match.modern);
  }
  return accepted;
}

/* A national relation which uses the same dated OHM way as a subdivision
 * can contribute the detailed course to both layers. Reviewed local
 * courses already cite stronger evidence and take precedence. */
export function refineNationalFrontiers(strokes, sharedWays) {
  if (!strokes.length || !sharedWays.length) return { strokes, shared: [] };
  const { groups, other } = byPositionalError(strokes);
  const shared = [];
  for (const [epsKm, selected] of groups) {
    const matched = samePlace(selected, sharedWays, {
      epsKm, corroboratingToleranceKm: GUIDE_TOLERANCE_KM, align: true, preserveUnmatched: true,
      alignProperties: (source, target) => ({ ...source.properties, frontierWay: target.properties?.osm_id }),
    });
    if (matched.matchedKm) {
      other.push(...matched.era, ...matched.aligned);
      shared.push(...matched.modern);
    } else other.push(...selected);
  }
  return { strokes: shared.length ? other : strokes, shared };
}

/* The dated country record can identify a shared way after its visible stroke
 * has been replaced by a finer, proven continuous course. A native way already
 * adopted by the country layer only needs work on its remaining extent. */
export function frontierGuides(reference, witness, nationalWays, sharedWays, toleranceKm, surveyed = []) {
  let unmatched = reference;
  const fixed = [];
  for (const guide of surveyed) {
    const scope = guide.frontierScope;
    const identifies = ({ properties: p }) => p?._rec === scope.record && p?._gw === scope.owner;
    const identified = scope && unmatched.some(identifies);
    const { selected, rest } = scope ? partition(unmatched, identified ? identifies : f => f.properties?._rec !== scope.record)
      : { selected: unmatched, rest: [] };
    const confirmed = samePlace(selected, [guide], {
      epsKm: identified ? scope.epsKm : GUIDE_TOLERANCE_KM,
      corroboratingToleranceKm: GUIDE_TOLERANCE_KM, align: true, preserveUnmatched: true,
      eligible: ({ properties: p }) => !p?.course && !p?.disputed,
      alignProperties: (source, target) => ({ ...source.properties, ...target.properties }),
    });
    if (!confirmed.aligned.length) continue;
    fixed.push(...confirmed.aligned);
    unmatched = confirmed.era.concat(rest);
  }
  const refined = refineNationalFrontiers(unmatched, sharedWays);
  const { shared } = refined;
  const strokes = fixed.length ? refined.strokes.concat(fixed) : refined.strokes;
  const documented = fixed.concat(shared);
  if (shared.length && witness === reference) return { strokes, lines: documented, native: [] };
  const proven = corroboratedFrontiers({ strokes: witness }, nationalWays);
  if (!shared.length) return { strokes, lines: fixed.concat(proven), native: proven };
  const adopted = new Map();
  for (const guide of shared) {
    const id = guide.properties?.osm_id;
    if (!adopted.has(id)) adopted.set(id, []);
    adopted.get(id).push(guide);
  }
  const native = proven.flatMap(guide => {
    const copies = adopted.get(guide.properties?.osm_id);
    return copies ? partitionCorroboratedOverlap([guide], copies, toleranceKm).leftover : [guide];
  });
  return { strokes, lines: documented.concat(native), native };
}

/* The witness establishes which subdivision pieces are the actual frontier.
 * Inter-source distance is allowed only for those pieces. The accepted
 * national course is then also drawn by the original administrative feature. */
export function alignedSubdivisionInk(features, evidence, corroborated = [], guideToleranceKm = GUIDE_TOLERANCE_KM) {
  if (!features.length || !evidence?.strokes?.length || !corroborated.length) return features;
  const { selected, rest } = partition(features, f => !f.properties?._frontierOrigin);
  if (!selected.length) return features;
  const identified = samePlace(selected, corroborated, {
    epsKm: guideToleranceKm, anchorKm: guideToleranceKm / 8,
    captureEra: true, exclusive: true, preserveUnmatched: true,
  });
  if (!identified.matchedKm) return features;
  const result = alignWithNational(identified.eraMatched, evidence.strokes);
  return result === identified.eraMatched ? features : rest.concat(identified.era, result);
}

function snapToCountry(features, strokes) {
  return samePlace(features, strokes, {
    epsKm: HISTORICAL_TOLERANCE_KM, corroboratingToleranceKm: GUIDE_TOLERANCE_KM,
    align: true, preserveUnmatched: true,
  });
}

function alignWithNational(features, strokes) {
  if (!features.length || !strokes.length) return features;
  const snapped = snapToCountry(features, strokes);
  return snapped.matchedKm && snapped.aligned?.length ? snapped.era.concat(snapped.aligned) : features;
}

/* OHM publishes a dated way at each applicable administrative level. Its
 * osm_id is stronger evidence than the apparent closeness of two tile paths. */
function partitionTileInk(features, corroborated, toleranceKm) {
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
    if (!byWay.has(id) || feature.properties?._frontierOrigin) { remainder.push(feature); continue; }
    if (!candidates.has(id)) candidates.set(id, []);
    candidates.get(id).push(feature);
  }
  const shared = [];
  for (const [id, parts] of candidates) {
    const cut = partitionCorroboratedOverlap(parts, byWay.get(id), toleranceKm);
    shared.push(...cut.shared);
    remainder.push(...cut.leftover);
  }
  return { shared, remainder };
}

export function alignedTileInk(features, evidence, corroborated, toleranceKm) {
  if (!features.length || !corroborated.length) return features;
  const { shared, remainder } = partitionTileInk(features, corroborated, toleranceKm);
  const aligned = alignWithNational(shared, evidence.strokes);
  return aligned === shared ? features : remainder.concat(aligned);
}

/* An active OHM way that both layers use can continue past a modern
 * subdivision line. Keep the shared part even when continuity removes
 * ordinary era ink, and use the modern layer where it draws that same course. */
export function continuousSubdivisionInk(features, present, evidence, guides, keepEra, cut, toleranceKm) {
  if (!evidence?.strokes.length || !guides?.length) return clipLines(features, keepEra, cut);
  const { shared, remainder } = partitionTileInk(features, guides, toleranceKm);
  const snapped = shared.length ? snapToCountry(shared, evidence.strokes) : null;
  if (!snapped?.aligned.length) return clipLines(features, keepEra, cut);
  let aligned = snapped.aligned;
  if (present.length) {
    const followsCourse = nearLines(linesOf(present), Math.min(toleranceKm / 8, 0.02));
    aligned = samePlace(aligned, present, {
      epsKm: toleranceKm, excluded: (x, y) => !followsCourse(x, y), preserveUnmatched: true,
    }).era;
  }
  return clipLines(remainder.concat(snapped.era), keepEra, cut).concat(aligned);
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
    .map(f => {
      const original = features[f.properties._frontierPiece].properties;
      const origin = f.properties._frontierOrigin;
      return { ...f, properties: origin ? { ...original, _frontierOrigin: origin } : original };
    });
  return { ids, remainder };
}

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

function identifiedExterior(features, guide, { excluded, exclusive = false } = {}) {
  return samePlace(features, guide.map(line), { epsKm: GUIDE_TOLERANCE_KM, captureEra: true, excluded, exclusive, preserveUnmatched: exclusive });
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
  const { era, eraMatched, matchedKm } = identifiedExterior(marked, guide, { excluded: x => x > path[0][0] || x < path.at(-1)[0] });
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
    const { selected, rest } = partition(result, f => (!align || !f.properties?._frontierOrigin) &&
      (!matchesRecord || matchesRecord(f, review)));
    if (!selected.length) continue;
    const identified = identifiedExterior(selected, guide, { exclusive: align });
    if (!identified.eraMatched?.length) continue;
    const shared = commonStroke(national, review.sides);
    if (align) {
      // A common stroke can cover just one part of the confirmed exterior.
      // Adjacent pieces may still be drawn by only one of the two owners.
      const preferred = alignWithNational(identified.eraMatched, shared);
      const { selected: linked, rest: residual } = partition(preferred, f => !!f.properties?._frontierOrigin);
      const aligned = alignWithNational(residual, national);
      if (linked.length || aligned !== residual) result = rest.concat(identified.era, linked, aligned);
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
