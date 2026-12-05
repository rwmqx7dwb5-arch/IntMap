import fs from 'node:fs';
import polygonClipping from 'polygon-clipping';

const reviews = [JSON.parse(fs.readFileSync(new URL('./pingyuan-1949-review.json', import.meta.url), 'utf8'))];
export const SOURCE = { key: reviews[0].sourceKey, ...reviews[0].source };

const dateKey = (iso) => Number(iso.replaceAll('-', ''));
const rowDay = (row, i) => row[i] * 10000 + row[i + 1] * 100 + row[i + 2];
const rowDate = (day) => [Math.floor(day / 10000), Math.floor(day / 100) % 100, day % 100];

function applyReview(bundle, review) {
  if (!bundle.sources[review.priorSource]) return bundle;
  const start = dateKey(review.start), end = dateKey(review.end);
  const outline = [review.rings];
  const line = { ...review.line, references: review.references.map(({ title, url }) => ({ title, url })) };
  const remainingOutline = { ...line, ...review.remainderNote };
  const existingIndex = bundle.feats.findIndex((row) => row[11] === review.id);
  if (existingIndex >= 0) {
    const existing = bundle.feats[existingIndex];
    const remnants = bundle.feats.flatMap((row, i) => row[10] === review.priorSource && review.priorIds.includes(row[11]) &&
      rowDay(row, 2) === start && rowDay(row, 5) === end ? [bundle.dates[i]?.line] : []);
    if (rowDay(existing, 2) !== start || rowDay(existing, 5) !== end ||
        JSON.stringify(bundle.dates[existingIndex]?.line) !== JSON.stringify(line) ||
        remnants.length !== review.priorIds.length || remnants.some(info => JSON.stringify(info) !== JSON.stringify(remainingOutline)) ||
        JSON.stringify(existing[8].map(poly => poly.map(i => bundle.rings[i]))) !== JSON.stringify(outline)) {
      throw new Error(`The published survey already has a different ${review.id}; rebuild the survey from its sources.`);
    }
    return bundle;
  }

  const permitted = new Set(review.priorIds);
  const affected = new Set();
  const rings = bundle.rings.slice();
  const ringIds = new Map(rings.map((ring, i) => [JSON.stringify(ring), i]));
  const pool = (ring) => {
    const key = JSON.stringify(ring);
    if (!ringIds.has(key)) ringIds.set(key, rings.push(ring) - 1);
    return ringIds.get(key);
  };
  const dates = { ...bundle.dates };
  const feats = bundle.feats.slice();
  bundle.feats.forEach((row, i) => {
    const oldStart = rowDay(row, 2), oldEnd = rowDay(row, 5);
    if (row[10] !== review.priorSource || row[12] !== review.sovereign || oldEnd <= start || end <= oldStart) return;
    let cuts = false;
    const remainder = row[8].flatMap((ids) => {
      const poly = ids.map((id) => bundle.rings[id]);
      if (!polygonClipping.intersection(poly, outline).length) return [ids];
      cuts = true;
      return polygonClipping.difference(poly, outline).map(part => part.map(pool));
    });
    if (!cuts) return;
    if (!permitted.has(row[11])) throw new Error(`${review.id} overlaps an unreviewed older survey row ${row[11]}.`);
    affected.add(row[11]);

    /* Keep the pre-review row at its original index. During the review only,
       replace the overlapping part of the old map; untouched islands are byte-identical. */
    if (!(oldStart < start && end === oldEnd) || !remainder.length) {
      throw new Error(`${review.id} no longer matches the ending interval of ${row[11]}.`);
    }
    const date = bundle.dates[i];
    feats[i] = [...row.slice(0, 5), ...rowDate(start), ...row.slice(8)];
    dates[i] = { ...date, end: { ...date.end, derived: true, basis: review.dateBasis } };
    const changedRow = feats.push([...row.slice(0, 2), ...rowDate(start), ...rowDate(end), remainder, ...row.slice(9)]) - 1;
    dates[changedRow] = { ...date, start: { ...date.start, derived: true, basis: review.dateBasis }, line: remainingOutline };
  });
  if (affected.size !== permitted.size) throw new Error(`${review.id} no longer matches all reviewed older survey rows.`);

  const row = feats.push([review.names.en, bundle.levels[0], ...rowDate(start), ...rowDate(end),
    outline.map((poly) => poly.map(pool)), review.names, review.sourceKey, review.id, review.sovereign]) - 1;
  dates[row] = {
    start: { raw: review.start, precision: 'day', derived: true, basis: review.dateBasis },
    end: { raw: review.end, precision: 'day', derived: true, basis: review.dateBasis },
    line,
  };
  return { ...bundle, src: `${bundle.src} · ${review.source.publisher}, ${review.source.title} (${review.source.licence})`,
    sources: { ...bundle.sources, [review.sourceKey]: review.source }, dates, rings, feats };
}

export function applySurveyOutlineReviews(bundle) {
  return reviews.reduce(applyReview, bundle);
}
