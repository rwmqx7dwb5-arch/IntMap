/* The historical map supplies the existing geometry readers. */

function readIndex() {
  const registry = import.meta.glob('../data/historical-coverage-faces/index.json', { import: 'default' });
  return registry['../data/historical-coverage-faces/index.json']?.();
}
let indexPromise;
const files = new Map();
const filespec = /^[a-f0-9]{64}\.json\.gz$/;
const idFrom = ({ properties }) => {
  const match = /^r(\d+)$/.exec(properties?._ck || '');
  return match ? Number(match[1]) : null;
};
const sameEntry = (a, b) => a.id === b.id && a.level === b.level &&
  a.from === b.from && a.until === b.until && a.coarse === b.coarse && a.source.sha256 === b.source?.sha256;

function indexById(value) {
  if (value?.version !== 1 || !Array.isArray(value.entries)) throw new Error('Invalid original coverage faces index');
  const index = new Map();
  for (const entry of value.entries) {
    if (!Number.isSafeInteger(entry.id) || !Number.isSafeInteger(entry.from) ||
        !Number.isSafeInteger(entry.until) || entry.until <= entry.from || !filespec.test(entry.file) ||
        entry.source?.publisher !== 'OpenHistoricalMap' || entry.source.relation !== entry.id) continue;
    if (!index.has(entry.id)) index.set(entry.id, []);
    index.get(entry.id).push(entry);
  }
  return index;
}

/** Each original polygon has its own box, including on either side of the date line. */
export function coverageFaceBounds(geometry) {
  const parts = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  return parts.map(([outer]) => {
    const box = [Infinity,Infinity,-Infinity,-Infinity];
    for (const [x,y] of outer) {
      box[0] = Math.min(box[0],x); box[1] = Math.min(box[1],y);
      box[2] = Math.max(box[2],x); box[3] = Math.max(box[3],y);
    }
    return box;
  });
}

function readFaces(file) {
  if (!files.has(file)) {
    const request = import('./data-door.js').then(({ loadData }) => loadData('data/historical-coverage-faces/' + file)).then(value =>
      value?.version === 1 && Array.isArray(value.entries) ? value.entries : null).catch(() => null);
    files.set(file, request);
    request.then(value => { if (!value && files.get(file) === request) files.delete(file); });
    // Keep the recent historical-date window, not one copy of every era.
    if (files.size > 24) files.delete(files.keys().next().value);
  }
  return files.get(file);
}

export async function resolveCoverageFaces(features, day, index, { geometryKey, polysOf, load = readFaces }) {
  const requests = new Map();
  for (const f of features) {
    const matches = index.get(idFrom(f))?.filter(({ level, from, until }) =>
      level === f.properties._lvl && from <= day && day < until);
    if (!matches?.length) continue;
    const fp = geometryKey(polysOf(f.geometry));
    const entry = matches.find(({ coarse }) => coarse === fp);
    if (!entry) continue;
    if (!requests.has(entry.file)) requests.set(entry.file, []);
    requests.get(entry.file).push([f, entry]);
  }
  const shapes = new Map(), sourceByFeature = new Map(), sources = [];
  const groups = [...requests];
  // The border-detail reader has the same four simultaneous requests.
  let next = 0;
  async function readGroup() {
    while (next < groups.length) {
      const [file, wanted] = groups[next++];
      const rows = await load(file);
      for (const [feature, entry] of wanted) {
        const original = rows?.find(row => sameEntry(entry, row));
        if (!original || !polysOf(original.geometry).length) continue;
        shapes.set(feature, original.geometry);
        sourceByFeature.set(feature, entry.source);
        sources.push(entry.source);
      }
    }
  }
  await Promise.all(groups.slice(0, 4).map(readGroup));
  return { shapes, sources, sourceByFeature };
}

function faceIndex() {
  if (!indexPromise) {
    const read = readIndex();
    indexPromise = read ? read.then(indexById).catch(error => { indexPromise = null; throw error; })
      : Promise.resolve(new Map());
  }
  return indexPromise;
}

export async function loadCoverageFaces(features, day, geometry) {
  return resolveCoverageFaces(features, day, await faceIndex(), geometry);
}

const dateKey = ([y,m,d]) => y*10000+m*100+d;

/** Reconcile the all-time lookup with originals through the same edition check as the map. */
export async function locateCoverageFacesAtPoint(lng, lat, overview, options) {
  const { index=faceIndex(), windowAt, geometryOf, pointInside } = options;
  const recordedIds = new Set(overview.map(([,row]) => row[10]));
  const starts = new Map(), corrections = new Map();
  for (const entry of [...(await index).values()].flat()) {
    if (!recordedIds.has(entry.id) && !entry.bounds?.some(([w,s,e,n]) => w <= lng && lng <= e && s <= lat && lat <= n)) continue;
    if (!starts.has(entry.from)) starts.set(entry.from, new Map());
    const group = starts.get(entry.from);
    if (!group.has(entry.id)) group.set(entry.id, []);
    group.get(entry.id).push(entry);
  }
  for (const [day,group] of starts) {
    try {
      const {indices,view} = await windowAt(day);
      const candidates = [];
      for (const ix of indices) {
        const row = view.feats[ix];
        const edition = group.get(row[10])?.find(entry => entry.level === row[1] &&
          entry.from === dateKey(row.slice(2,5)) && entry.until === dateKey(row.slice(5,8)));
        if (!edition) continue;
        const face = { type:'Feature', geometry:geometryOf(view,ix), properties:{_ck:'r'+row[10],_lvl:row[1]} };
        candidates.push({ix,row,face});
      }
      const result = await resolveCoverageFaces(candidates.map(candidate => candidate.face), day, group, options);
      for (const {ix,row,face} of candidates) {
        const geometry = result.shapes.get(face);
        if (!geometry) continue;
        corrections.set(ix, {row, inside:pointInside({...face,geometry},lng,lat),
          source:result.sourceByFeature.get(face), dates:view.dates?.[row[10]]});
      }
    } catch (_) { /* An unavailable original leaves the overview answer in place. */ }
  }
  return corrections;
}
