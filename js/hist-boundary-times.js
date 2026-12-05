import { read as readProvenance } from './data-governance.js';

/* The OHM builder encodes open ends as -99999/3000; neither is a date asserted by the source. */
export function isoDay(value) {
  if (!Array.isArray(value) || value.length !== 3) return null;
  const [year, month, day] = value.map(Number);
  if (![year, month, day].every(Number.isFinite)) return null;
  if (year <= -99999 || year >= 3000) return null;
  const pad = (number, width) => String(Math.abs(number)).padStart(width, '0');
  return (year < 0 ? '-' : '') + pad(year, 4) + '-' + pad(month, 2) + '-' + pad(day, 2);
}

export function indexedBoundaryRecord(side, head) {
  const index = side?.index;
  if (!index) return null;
  if (!head?.sets) return { missing: 'index' };
  const set = head.sets[index.file];
  const row = (Array.isArray(set) ? set : set?.rows)?.[index.i];
  if (!row) return { missing: 'row', head };
  if (row[0] !== index.key) return { missing: 'stale', head };
  return { row, head, set: Array.isArray(set) ? null : set };
}

export function boundaryTimeFacts(side, index) {
  const head = index?.row ? index.head : null;
  const set = index?.row ? index.set : null;
  const source = side.rec === 'gap' ? set?.sources?.[index.row[1]] : null;
  const declaration = side.temporalProvenance;
  const records = [declaration, source, side.upstream, head?.upstream, side.rec === 'gap' ? null : head].filter(Boolean);
  const governance = records.map(record => readProvenance(record));
  const field = name => records.find(record => record[name] != null)?.[name] ?? null;
  const date = name => governance.find(record => record[name] != null)?.[name] ?? null;
  return {
    validity: side.start || side.end ? { from: isoDay(side.start), to: isoDay(side.end),
      endInclusive: side.endInclusive ?? (side.rec === 'cshapes') } : null,
    sourceReference: side.sheet != null ? { year: side.sheet } : date('period') ?? date('asOf'),
    publishedAt: field('publishedAt'),
    updatedAt: field('updatedAt'),
    retrievedAt: date('retrievedAt'),
    adoptedAt: declaration?.adoptedAt ?? source?.adoptedAt ?? null,
    compiledAt: set?.built ?? head?.built ?? null,
  };
}
