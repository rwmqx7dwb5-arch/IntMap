import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';

const reviewDirectory = new URL('./geometry-reviews/', import.meta.url);
const reviews = readdirSync(reviewDirectory).filter(name => name.endsWith('.json')).sort()
  .map(name => JSON.parse(readFileSync(new URL(name, reviewDirectory), 'utf8')));

const hash = coordinates => createHash('sha256').update(JSON.stringify(coordinates)).digest('hex');
const day = value => value.split('-').map(Number);
const samePoint = (a, b) => a[0] === b[0] && a[1] === b[1];
const rounded = (coordinates, decimals) => coordinates.map(p => p.map(x => Number(x.toFixed(decimals))))
  .filter((p, i, all) => !i || !samePoint(p, all[i - 1]));
const edge = ({ raw, at, source, basis }) => ({
  raw, precision: raw.length === 4 ? 'year' : 'day', qualified: false,
  ...(source ? { corrected: { at, by: 'reviewed administrative geometry', source } } : {}),
  ...(basis ? { derived: true, basis } : {}),
});

export function spliceReviewedRing(ring, spans, decimals = 4) {
  const edits = spans.map(span => {
    const start = ring.findIndex(p => samePoint(p, span.anchors[0]));
    const end = ring.findIndex(p => samePoint(p, span.anchors[1]));
    if (start < 0 || start >= end || hash(ring.slice(start, end + 1)) !== span.originalSha256)
      throw new Error('Reviewed border no longer matches its shipped anchors and coordinates');
    const replacement = rounded(span.coordinates, decimals);
    if (!samePoint(replacement[0], ring[start]) || !samePoint(replacement.at(-1), ring[end]))
      throw new Error('Reviewed border would disconnect the original ring');
    return { start, end, replacement };
  }).sort((a, b) => a.start - b.start);
  const result = [];
  let cursor = 0;
  for (const { start, end, replacement } of edits) {
    if (start < cursor - 1) throw new Error('Reviewed border spans overlap');
    result.push(...ring.slice(cursor, start), ...replacement.slice(start === cursor - 1 ? 1 : 0));
    cursor = end + 1;
  }
  return result.concat(ring.slice(cursor));
}

const span = (row, start, end, refs, id = row[10]) => [row[0], row[1], ...day(start), ...day(end), refs, row[9], id];

/**
 * Record the dated members of a reviewed succession. Each phase references an
 * already published footprint. Only its reviewed parts can add coordinates.
 */
export function applyReviewedSuccession(data, review) {
  if (!data.levels.includes(review.level)) return false;
  const revision = hash(review);
  if (data.geometryReviews?.[review.id] === revision) return false;
  if (data.geometryReviews?.[review.id]) throw new Error('Refresh the base of changed geometry review ' + review.id);
  const ids = new Set(review.phases.map(phase => phase.id));
  const existing = new Map(data.feats.flatMap((row, i) => ids.has(row[10]) ? [[row[10], i]] : []));
  const variants = new Map();
  const pool = new Map();
  const put = ring => {
    const key = JSON.stringify(ring);
    if (!pool.has(key)) pool.set(key, data.rings.push(ring) - 1);
    return pool.get(key);
  };
  const result = review.phases.map(phase => {
    const { id, base, from, to } = phase;
    const spans = phase.spans && review.spans?.[phase.spans];
    if (phase.spans && !spans) throw new Error('Unknown reviewed border ' + phase.spans + ' in ' + review.id);
    const components = phase.components?.map(key => {
      const component = review.components?.[key];
      if (!component) throw new Error('Unknown reviewed component ' + key + ' in ' + review.id);
      return component;
    });
    const row = data.feats[existing.get(base)];
    if (!row || row[1] !== review.level) throw new Error('Missing source footprint r' + base + ' in ' + review.id);
    let refs = row[8];
    if (spans?.length) {
      const mainland = refs.find(p => spans.every(({ anchors }) =>
        anchors.every(a => data.rings[p[0]].some(q => samePoint(a, q)))));
      if (!mainland) throw new Error('Reviewed border is no longer in one polygon in r' + base);
      const newRing = put(spliceReviewedRing(data.rings[mainland[0]], spans, data.decimals));
      refs = refs.map(p => p === mainland ? [newRing, ...p.slice(1)] : p);
    }
    for (const component of components || []) {
      const replaced = new Set(component.sha256);
      refs = refs.filter(p => !replaced.delete(hash(p.map(i => data.rings[i]))));
      if (replaced.size) throw new Error('Reviewed parts have changed in r' + base);
      refs = refs.concat((component.polygons || []).map(p => p.map(put)));
    }
    const date = { start: edge(from), end: edge(to),
      ...(phase.geometrySources ? { geometrySources: phase.geometrySources } : {}),
      ...(phase.drawReviewedLine ? { drawReviewedLine: true } : {}),
      ...(components ? { detail: components.map(({ bounds, polygons }) => ({ bounds, useBundle: !!polygons })) } : {}) };
    if (!variants.has(id)) variants.set(id, {});
    variants.get(id)[from.at] = date;
    return span(row, from.at, to.at, refs, id);
  });
  // Keep existing row positions so unaffected detail lookups stay stable.
  const usedIds = new Set(), priorCount = data.feats.length;
  for (const row of result) {
    const id = row[10], position = existing.get(id);
    if (position !== undefined && !usedIds.has(id)) data.feats[position] = row;
    else data.feats.push(row);
    usedIds.add(id);
  }
  for (const [id, dates] of variants) {
    const phases = Object.values(dates);
    data.dates[id] = { ...data.dates[id], start: phases[0].start, end: phases.at(-1).end,
      ...(phases.length > 1 ? { variants: dates } : phases[0]) };
  }
  const used = new Set(data.feats.flatMap(row => row[8].flat()));
  const remap = new Map();
  data.rings = data.rings.filter((_, ix) => {
    if (!used.has(ix)) return false;
    remap.set(ix, remap.size);
    return true;
  });
  for (const row of data.feats) row[8] = row[8].map(p => p.map(i => remap.get(i)));
  const added = data.feats.length - priorCount;
  if (data.precision) data.precision.retained += added;
  if (data.topology) data.topology.addedAfterRun = (data.topology.addedAfterRun || 0) + added;
  if (review.tileReviews?.length) (data.reviewedTileLines ||= []).push(...review.tileReviews);
  (data.geometryReviews ||= {})[review.id] = revision;
  return true;
}

export function applyReviewedSuccessions(bundles) {
  const touched = new Set();
  for (const { data, file } of bundles) for (const review of reviews)
    if (applyReviewedSuccession(data, review)) touched.add(file);
  return [...touched];
}

export function reviewedDetailRows(before, data) {
  return reviews.filter(review => data.geometryReviews?.[review.id] === hash(review)
    && before.geometryReviews?.[review.id] !== hash(review)).flatMap(review => review.phases.map(phase => {
    const { base, id, from, to } = phase, start = day(from.at), end = day(to.at);
    const source = before.feats.findIndex(row => row[10] === base);
    const target = data.feats.findIndex(row => row[10] === id && start.every((n, i) => row[2 + i] === n)
      && end.every((n, i) => row[5 + i] === n));
    if (source < 0 || target < 0) throw new Error('Missing detail source or target in ' + review.id);
    return { source, target, id, spans: review.spans?.[phase.spans] || [],
      components: (phase.components || []).map(key => review.components[key].bounds) };
  }));
}

const keyOf = p => p.join(',');
const km = (a, b) => 111 * Math.hypot((a[0] - b[0]) * Math.cos(a[1] * Math.PI / 180), a[1] - b[1]);

/** Preserve the previous detail line everywhere outside explicitly reviewed
 *  courses. The high-resolution sources meet at the measured anchor vertices. */
export function refineReviewedLines(lines, spans, components, decimals) {
  const remaining = lines.filter(line => !components.some(([w,s,e,n]) =>
    line.every(([x,y]) => w <= x && x <= e && s <= y && y <= n)));
  if (!spans.length) return remaining;
  const joins = new Map(), points = new Map();
  for (const line of remaining) for (let i = 1; i < line.length; i++) {
    const a = keyOf(line[i - 1]), b = keyOf(line[i]);
    points.set(a, line[i - 1]); points.set(b, line[i]);
    if (!joins.has(a)) joins.set(a, new Set());
    if (!joins.has(b)) joins.set(b, new Set());
    joins.get(a).add(b); joins.get(b).add(a);
  }
  function nearest(p) {
    let best, distance = 0.012;
    for (const [key, q] of points) {
      const d = km(p, q);
      if (d < distance) { best = key; distance = d; }
    }
    if (!best) throw new Error('Reviewed detail anchor is more than 12 m from the previous source');
    return best;
  }
  const cut = new Set(), replacements = [];
  const edgeKey = (a, b) => a < b ? a + '|' + b : b + '|' + a;
  for (const span of spans) {
    const coordinates = rounded(span.coordinates, decimals);
    const start = nearest(coordinates[0]), end = nearest(coordinates.at(-1));
    const queue = [start], parent = new Map([[start, null]]);
    for (let i = 0; i < queue.length && !parent.has(end); i++) {
      for (const other of joins.get(queue[i])) {
        if (parent.has(other)) continue;
        parent.set(other, queue[i]); queue.push(other);
      }
    }
    if (!parent.has(end)) throw new Error('Previous detail does not connect the reviewed anchors');
    let distance = 0;
    for (let step = end; step !== start; step = parent.get(step)) {
      const earlier = parent.get(step);
      cut.add(edgeKey(step, earlier));
      distance += km(points.get(step), points.get(earlier));
    }
    const replacementLength = coordinates.slice(1).reduce((sum, q, i) => sum + km(q, coordinates[i]), 0);
    if (distance < replacementLength / 2 || distance > replacementLength * 2)
      throw new Error('Detailed path between reviewed anchors takes a different course');
    coordinates[0] = points.get(start); coordinates[coordinates.length - 1] = points.get(end);
    replacements.push(coordinates);
  }
  for (const line of remaining) {
    let run = [line[0]];
    for (let i = 1; i < line.length; i++) {
      if (cut.has(edgeKey(keyOf(line[i - 1]), keyOf(line[i])))) {
        if (run.length > 1) replacements.push(run);
        run = [];
      }
      run.push(line[i]);
    }
    if (run.length > 1) replacements.push(run);
  }
  return replacements;
}
