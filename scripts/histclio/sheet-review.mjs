const englishName = name => typeof name === 'string' ? name : name?.en;

/* The same outline can be labelled differently on separate sheets. A review may use the
   name from another sheet for that outline, only over the years supported by its sources. */
export function reviewSheets(atlas, reviews, contains) {
  return reviews.map(rule => {
    const reference = atlas.snaps.find(sheet => sheet.key === rule.reference);
    const hits = (reference?.feats || []).flatMap(([name, props, polygons]) =>
      englishName(name) === rule.name ? polygons.filter(([outer, ...holes]) =>
        contains(atlas.rings[outer], ...rule.anchor)
        && !holes.some(index => contains(atlas.rings[index], ...rule.anchor)))
        .map(polygon => ({ name, props, polygon })) : []);
    if (hits.length !== 1) throw new Error(`${rule.id}: expected one reference polygon, found ${hits.length}`);
    const [{ name, props, polygon }] = hits;
    return { ...rule, name, props, polygon: JSON.stringify(polygon) };
  });
}

export function sheetClaims(sheet, start, end, reviews) {
  let claims = sheet.feats.map(([name, props, polygons]) => ({ name, props, polygons, start, end }));
  for (const rule of reviews) {
    if (rule.end <= start || rule.start >= end) continue;
    let replaced = false;
    claims = claims.flatMap(claim => {
      if (englishName(claim.name) !== rule.from || rule.end <= claim.start || rule.start >= claim.end) return [claim];
      const remaining = claim.polygons.filter(polygon => JSON.stringify(polygon) !== rule.polygon);
      if (remaining.length === claim.polygons.length) return [claim];
      const selected = claim.polygons.filter(polygon => JSON.stringify(polygon) === rule.polygon);
      const start = Math.max(claim.start, rule.start), end = Math.min(claim.end, rule.end);
      const parts = [];
      if (claim.start < start) parts.push({ ...claim, end: start });
      if (remaining.length) parts.push({ ...claim, polygons: remaining, start, end });
      parts.push({ name: rule.name, props: rule.props, polygons: selected, start, end });
      if (end < claim.end) parts.push({ ...claim, start: end });
      replaced = true;
      return parts;
    });
    if (!replaced) throw new Error(`${rule.id}: the reference polygon is missing from ${sheet.key}`);
  }
  return claims.concat((sheet.blank || []).map((polygons, index) => ({
    polygons, precision: sheet.blankPrecision?.[index], start, end,
  })));
}
