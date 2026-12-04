/* Ownership of a shared frontier is decided from both active historical sources.
 * An exterior guide identifies the same boundary; it supplies no historical ink. */
import { samePlace } from './border-same-place.js';

const NSW_COUNTIES = { set: 'histadmrecon_sasia_oceania', source: 'recon:AUS-nsw-counties-1829' };
const COLONIAL_PERIOD = { from: 18860101, until: 19010101 };
const REVIEWS = [
  { ...NSW_COUNTIES, ...COLONIAL_PERIOD, id: 'nsw-south-australia', sides: [901, 903], record: 'cshapes' },
  { ...NSW_COUNTIES, ...COLONIAL_PERIOD, id: 'nsw-victoria', sides: [901, 904], record: 'cshapes' },
  { ...NSW_COUNTIES, ...COLONIAL_PERIOD, id: 'nsw-queensland', sides: [901, 905], record: 'cshapes' },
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

function partition(features, test) {
  const selected = [];
  const rest = [];
  for (const feature of features) (test(feature) ? selected : rest).push(feature);
  return { selected, rest };
}

export function withoutSharedFrontierInk(features, day, evidence, table = guides, reviews = REVIEWS) {
  if (!table || !evidence?.polities || !evidence.strokes?.length) return features;
  let result = features;
  for (const review of reviews) {
    if (!inForce(review, day) || !review.sides.every(id => evidence.polities.has(id))) continue;
    const guide = table[review.id];
    if (!guide?.length) continue;
    const national = evidence.strokes.filter(f => f.properties?._rec === review.record
      && review.sides.includes(f.properties?._gw));
    if (!national.length) continue;
    const { selected, rest } = partition(result, f => f.properties?._frontierSet === review.set
      && f.properties?._frontierSource === review.source);
    if (!selected.length) continue;
    const identified = samePlace(selected, guide.map(line), { epsKm: GUIDE_TOLERANCE_KM, captureEra: true });
    if (!identified.eraMatched?.length) continue;
    const visible = samePlace(identified.eraMatched, national, { epsKm: HISTORICAL_TOLERANCE_KM });
    if (visible.matchedKm) result = rest.concat(identified.era, visible.era);
  }
  return result;
}
