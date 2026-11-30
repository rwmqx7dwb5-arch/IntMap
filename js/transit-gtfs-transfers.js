/* Directional, scoped GTFS transfers over the platforms served in a compiled timetable. */

export function indexGtfsTransfers(rows, groups, reversed = false) {
  const members = new Map(), links = new Map(), scopes = new Map();
  groups.forEach((group, stop) => {
    if (group < 0) return;
    if (!members.has(group)) members.set(group, []);
    members.get(group).push(stop);
  });
  const expand = (stop) => stop >= 0 ? [stop] : members.get(-1 - stop) || [];
  for (const row of rows) {
    const [first, last, type, minimum, firstScope, lastScope] = row;
    const [a, b, from, to] = reversed ? [last, first, lastScope, firstScope] : [first, last, firstScope, lastScope];
    const trips = Number(typeof from === 'string') + Number(typeof to === 'string');
    const specificity = 3 * trips + Number(typeof from === 'number') + Number(typeof to === 'number');
    for (const origin of expand(a)) {
      if (!links.has(origin)) links.set(origin, new Map());
      const destinations = links.get(origin);
      if (from != null) {
        if (!scopes.has(origin)) scopes.set(origin, new Set());
        scopes.get(origin).add(from);
      }
      for (const target of expand(b)) {
        if (!destinations.has(target)) destinations.set(target, []);
        destinations.get(target).push({ from, to, type, minimum, specificity, platforms:Number(a >= 0) + Number(b >= 0) });
      }
    }
  }
  return { links, scopes };
}

function matches(scope, route, trip) {
  return scope == null || scope === route || scope === trip;
}

export function gtfsTransferSeconds(index, origin, target, fromRoute, fromTrip, toRoute, toTrip, estimated) {
  let best;
  for (const rule of index.links.get(origin)?.get(target) || []) {
    if (!matches(rule.from, fromRoute, fromTrip) || !matches(rule.to, toRoute, toTrip)) continue;
    if (!best || rule.specificity > best.specificity ||
        (rule.specificity === best.specificity && (rule.platforms > best.platforms ||
        (rule.platforms === best.platforms && (rule.type === 3 || (best.type !== 3 && (rule.minimum ?? -1) > (best.minimum ?? -1))))))) best = rule;
  }
  if (!best) return estimated;
  if (best.type === 3) return Infinity;
  if (best.type === 2) return best.minimum;
  if (best.type === 1) return 0;
  return Number.isFinite(estimated) ? estimated : 0;
}
