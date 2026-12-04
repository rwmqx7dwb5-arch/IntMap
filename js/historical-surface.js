/* Evidence intervals are half-open and describe the observation's precision. */
const DAY = /^(\d{4}|[+-]\d{6})-(\d{2})-(\d{2})$/;
const DIGEST = /^[a-f0-9]{64}$/;
const PRECISION = { year: 1, month: 2, day: 3 };
const dayKey = (year, month, day) => year * 10000 + month * 100 + day;

function observedDay(value) {
  const parts = typeof value === 'string' && DAY.exec(value);
  if (!parts) return;
  const [year, month, day] = parts.slice(1).map(Number);
  const check = new Date(0);
  check.setUTCFullYear(year, month - 1, day);
  if (check.getUTCFullYear() === year && check.getUTCMonth() + 1 === month && check.getUTCDate() === day)
    return dayKey(year, month, day);
}

export function surfaceIndex(index) {
  if (index?.version !== 1 || !Array.isArray(index.entries)) throw new Error('Invalid dated surface index');
  return index.entries.map(entry => {
    const { from, until, precision, source, sha256, file } = entry;
    const fromKey = observedDay(from), untilKey = observedDay(until);
    if (!Object.hasOwn(PRECISION, precision) || fromKey == null || untilKey == null || untilKey <= fromKey ||
        !DIGEST.test(sha256) || file !== sha256 + '.geojson' ||
        !source?.name || !source.licence || !source.version || !DIGEST.test(source.sha256) ||
        !source.url?.startsWith('https://') || !source.attribution) throw new Error('Invalid dated surface entry');
    return { ...entry, fromKey, untilKey };
  });
}

export function datedSurfaces(entries, [year, month, day], exact) {
  const key = dayKey(year, month, day);
  return entries.filter(({ fromKey, untilKey, precision }) =>
    exact ? fromKey <= key && key < untilKey
      : precision === 'year' && fromKey <= dayKey(year, 1, 1) && untilKey >= dayKey(year + 1, 1, 1));
}

export function surfaceEvidence(entry, collection) {
  if (collection?.type !== 'FeatureCollection' || !Array.isArray(collection.features)) {
    throw new Error('Invalid dated surface geometry');
  }
  return {
    priority: PRECISION[entry.precision],
    source: entry.source,
    from: entry.from,
    until: entry.until,
    precision: entry.precision,
    features: collection.features,
  };
}
