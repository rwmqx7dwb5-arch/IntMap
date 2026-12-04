import { jsonWithin } from './fetch-deadline.js';
import { clockFor } from './proxy-fetch.js';
import { datedSurfaces, surfaceEvidence, surfaceIndex } from './historical-surface.js';

const index = import.meta.glob('../data/historical-surface/index.json', { import: 'default' });
const readIndex = index['../data/historical-surface/index.json'];
let entries;
const downloads = new Map();

function readSurface(entry) {
  const url = 'data/historical-surface/' + entry.file;
  if (!downloads.has(url)) {
    const request = jsonWithin(url, clockFor(url)).catch(() => null);
    downloads.set(url, request);
    request.then(data => { if (!data && downloads.get(url) === request) downloads.delete(url); });
    // Keep a small recent window when using the date slider.
    if (downloads.size > 24) downloads.delete(downloads.keys().next().value);
  }
  return downloads.get(url).then(data => data && surfaceEvidence(entry, data));
}

export async function loadHistoricalSurfaces(day, exact) {
  if (!readIndex) return [];
  entries ||= readIndex().then(surfaceIndex).catch(error => { entries = null; throw error; });
  const selected = datedSurfaces(await entries, day, exact);
  return (await Promise.all(selected.map(readSurface))).filter(Boolean);
}
