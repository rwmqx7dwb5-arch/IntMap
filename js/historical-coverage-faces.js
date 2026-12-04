import { IntMapBorderCoast } from './border-coast.js';
import { loadData } from './data-door.js';
import { polysOf } from './hist-knowledge.js';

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

function readFaces(file) {
  if (!files.has(file)) {
    const request = loadData('data/historical-coverage-faces/' + file).then(value =>
      value?.version === 1 && Array.isArray(value.entries) ? value.entries : null).catch(() => null);
    files.set(file, request);
    request.then(value => { if (!value && files.get(file) === request) files.delete(file); });
    // Keep the recent historical-date window, not one copy of every era.
    if (files.size > 24) files.delete(files.keys().next().value);
  }
  return files.get(file);
}

export async function resolveCoverageFaces(features, day, index, load = readFaces) {
  const requests = new Map();
  for (const f of features) {
    const matches = index.get(idFrom(f))?.filter(({ level, from, until }) =>
      level === f.properties._lvl && from <= day && day < until);
    if (!matches?.length) continue;
    const fp = IntMapBorderCoast.geometryKey(polysOf(f.geometry));
    const entry = matches.find(({ coarse }) => coarse === fp);
    if (!entry) continue;
    if (!requests.has(entry.file)) requests.set(entry.file, []);
    requests.get(entry.file).push([f, entry]);
  }
  const shapes = new Map(), sources = [];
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
        sources.push(entry.source);
      }
    }
  }
  await Promise.all(groups.slice(0, 4).map(readGroup));
  return { shapes, sources };
}

export async function loadCoverageFaces(features, day) {
  if (!indexPromise) {
    const read = readIndex();
    indexPromise = read ? read.then(indexById).catch(error => { indexPromise = null; throw error; })
      : Promise.resolve(new Map());
  }
  return resolveCoverageFaces(features, day, await indexPromise);
}
