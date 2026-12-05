/* The historical map supplies its clocked reader. */
import { datedSurfaces, surfaceEvidence, surfaceIndex } from './historical-surface.js';

const index = import.meta.glob('../data/historical-surface/index.json', { import: 'default' });
const readIndex = index['../data/historical-surface/index.json'];
let entries;
const downloads = new Map();
let reference;

function readSurface(entry, read) {
  const url = 'data/historical-surface/' + entry.file;
  if (!downloads.has(url)) {
    const request = read(url).catch(() => null);
    downloads.set(url, request);
    request.then(data => { if (!data && downloads.get(url) === request) downloads.delete(url); });
    // Keep a small recent window when using the date slider.
    if (downloads.size > 24) downloads.delete(downloads.keys().next().value);
  }
  return downloads.get(url).then(data => data && surfaceEvidence(entry, data));
}

export async function loadHistoricalSurfaces(day, exact, read) {
  if (!readIndex) return [];
  entries ||= readIndex().then(surfaceIndex).catch(error => { entries = null; throw error; });
  const selected = datedSurfaces(await entries, day, exact);
  return (await Promise.all(selected.map(entry => readSurface(entry, read)))).filter(Boolean);
}

export function loadMarineReference(read) {
  return reference ||= read('data/historical-marine-reference.json.gz').then(doc => {
    if (doc?.version !== 2 || !doc.polygons?.length || !Array.isArray(doc.polygons) || !doc.source?.attribution ||
        !/^[a-f0-9]{64}$/.test(doc.baseline) || !/^[a-f0-9]{64}$/.test(doc.source.sha256)) {
      throw new Error('Invalid marine reference');
    }
    return { source: {...doc.source, baseline:doc.baseline}, polygons: doc.polygons };
  }).catch(error => { reference = null; throw error; });
}
