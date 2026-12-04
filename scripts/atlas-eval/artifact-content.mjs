import { isDeepStrictEqual } from 'node:util';
import { parseCSV } from '../lib/cldf.mjs';
import { at } from './judge.mjs';

// The report includes filenames, digests and verdicts. It never includes the downloaded bytes.
const contents = new WeakMap();

export function artifactWithBytes(artifact, bytes) {
  contents.set(artifact, bytes);
  return artifact;
}

function visitPositions(geometry, visit) {
  const position = coordinates => Array.isArray(coordinates) && coordinates.length >= 2 &&
    coordinates.every(Number.isFinite) && Math.abs(coordinates[0]) <= 180 &&
    Math.abs(coordinates[1]) <= 90 && visit(coordinates);
  const items = (values, validate, min = 1) => Array.isArray(values) && values.length >= min && values.every(validate);
  const line = values => items(values, position, 2);
  const ring = values => items(values, position, 4) && isDeepStrictEqual(values[0], values.at(-1));
  const polygon = values => items(values, ring);
  const values = geometry?.coordinates;
  switch (geometry?.type) {
    case 'Point': return position(values);
    case 'MultiPoint': return items(values, position);
    case 'LineString': return line(values);
    case 'MultiLineString': return items(values, line);
    case 'Polygon': return polygon(values);
    case 'MultiPolygon': return items(values, polygon);
    case 'GeometryCollection': return items(geometry.geometries, g => visitPositions(g, visit));
    default: return false;
  }
}

function parseArtifact(extension, bytes) {
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  if (extension === 'csv' || extension === 'tsv') {
    const [columns, ...data] = parseCSV(text, extension === 'csv' ? ',' : '\t', { strict: true });
    if (!columns?.length || columns.some(c => !c.trim()) || new Set(columns).size !== columns.length
      || data.some(row => row.length !== columns.length)) throw new Error('invalid table schema');
    const rows = data.map(row => Object.fromEntries(columns.map((name, i) => [name, row[i]])));
    return { document: { columns, rows }, rows };
  }
  const document = JSON.parse(text);
  if (extension === 'json') return { document, rows: Array.isArray(document) ? document : document?.rows };
  const rows = document?.type === 'FeatureCollection' ? document.features : document?.type === 'Feature' ? [document] : null;
  if (!Array.isArray(rows) || document.crs != null || rows.some(f => f?.type !== 'Feature'
      || (f.geometry !== null && !visitPositions(f.geometry, () => true)))) {
    throw new Error('invalid GeoJSON features or non-WGS84 coordinates');
  }
  return { document, rows };
}

function rangeEnd(value) {
  const t = Date.parse(value);
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return t;
  const next = new Date(t);
  next.setUTCDate(next.getUTCDate() + 1);
  return +next - 1;
}

function agrees(actual, rule) {
  if (actual === undefined) return false;
  if (Object.hasOwn(rule, 'equals') && !isDeepStrictEqual(actual, rule.equals)) return false;
  if (rule.includes && (!Array.isArray(actual) || rule.includes.some(want => !actual.some(value => isDeepStrictEqual(value, want))))) return false;
  if (rule.min != null || rule.max != null) {
    const number = typeof actual === 'number' || (typeof actual === 'string' && actual.trim()) ? Number(actual) : NaN;
    if (!Number.isFinite(number) || number < (rule.min ?? -Infinity) || number > (rule.max ?? Infinity)) return false;
  }
  if (rule.from != null || rule.through != null) {
    const time = typeof actual === 'string' ? Date.parse(actual) : NaN;
    if (!Number.isFinite(time) || time < (rule.from == null ? -Infinity : Date.parse(rule.from))
      || time > (rule.through == null ? Infinity : rangeEnd(rule.through))) return false;
  }
  return true;
}

/** Check source, units or other metadata on the document, and evaluate requested constraints on all rows. */
export function contentMismatch({ document, rows }, rules = {}) {
  if (rules.rowsAt != null) rows = at(document, rules.rowsAt);
  if (rules.minRows != null || rules.maxRows != null || rules.each?.length || rules.rowsMatching?.length || rules.bbox) {
    if (!Array.isArray(rows)) return 'rows are missing';
    if (rows.length < (rules.minRows ?? 1) || rows.length > (rules.maxRows ?? Infinity)) return 'row count is ' + rows.length;
  }
  for (const rule of rules.fields || []) {
    if (!agrees(at(document, rule.path), rule)) return 'field differs at ' + rule.path;
  }
  for (const [i, required] of (rules.rowsMatching || []).entries()) {
    if (!rows.some(row => required.every(rule => agrees(at(row, rule.path), rule)))) return 'no row matches requirement ' + (i + 1);
  }
  for (const [i, row] of (Array.isArray(rows) ? rows : []).entries()) {
    for (const rule of rules.each || []) {
      if (!agrees(at(row, rule.path), rule)) return 'row ' + (i + 1) + ' differs at ' + rule.path;
    }
    if (rules.bbox) {
      const [west, south, east, north] = rules.bbox;
      const within = ([x, y]) => y >= south && y <= north && (west <= east ? x >= west && x <= east : x >= west || x <= east);
      if (!visitPositions(row?.geometry, within)) return 'row ' + (i + 1) + ' has no geometry within the requested bounds';
    }
  }
  return null;
}

export function inspectArtifact(row, extension, rules) {
  const bytes = contents.get(row);
  if (row.unavailable || !bytes) return { verdict: 'unobserved', detail: row.unavailable || 'download has metadata only' };
  if (!bytes.length) return { verdict: 'absent', detail: 'empty downloaded artifact' };
  if (!['json', 'geojson', 'csv', 'tsv'].includes(extension)) {
    return { verdict: 'unobserved', detail: 'no independent reader for ' + extension };
  }
  try {
    const parsed = parseArtifact(extension, bytes);
    const mismatch = contentMismatch(parsed, extension === 'json' ? rules : { minRows: 1, ...rules });
    return mismatch ? { verdict: 'absent', detail: mismatch }
      : { verdict: 'present', detail: 'download content matches the declared criteria' };
  } catch (error) {
    return { verdict: 'absent', detail: 'invalid ' + extension + ' content: ' + error.message };
  }
}

export function validContentRules(rules) {
  if (rules == null) return true;
  if (!rules || typeof rules !== 'object' || Array.isArray(rules)) return false;
  if (Object.keys(rules).some(key => !['minRows', 'maxRows', 'rowsAt', 'bbox', 'fields', 'each', 'rowsMatching'].includes(key))) return false;
  const date = value => value == null || typeof value === 'string' && Number.isFinite(Date.parse(value));
  const checks = checks => checks == null || Array.isArray(checks) && checks.every(r =>
    r && typeof r.path === 'string' && r.path.length > 0 &&
    Object.keys(r).every(key => ['path', 'equals', 'includes', 'min', 'max', 'from', 'through'].includes(key)) &&
    (r.includes == null || Array.isArray(r.includes))
    && (r.min == null || Number.isFinite(r.min)) && (r.max == null || Number.isFinite(r.max))
    && date(r.from) && date(r.through));
  const count = value => value == null || Number.isSafeInteger(value) && value >= 0;
  return checks(rules.each) && checks(rules.fields) &&
    (rules.rowsMatching == null || Array.isArray(rules.rowsMatching)
      && rules.rowsMatching.every(group => Array.isArray(group) && group.length > 0 && checks(group))) &&
    count(rules.minRows) && count(rules.maxRows) &&
    (rules.rowsAt == null || typeof rules.rowsAt === 'string' && rules.rowsAt.length > 0) &&
    (rules.bbox == null || Array.isArray(rules.bbox) && rules.bbox.length === 4 && rules.bbox.every(Number.isFinite)
      && Math.abs(rules.bbox[0]) <= 180 && Math.abs(rules.bbox[2]) <= 180
      && rules.bbox[1] >= -90 && rules.bbox[1] <= rules.bbox[3] && rules.bbox[3] <= 90);
}
