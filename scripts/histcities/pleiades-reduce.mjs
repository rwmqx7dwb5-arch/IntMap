/* The reduced Pleiades gazetteer, one object per place: the single reader of the 135 MB JSON-LD download.
 * scripts/histcities/harvest.mjs (city identities) and scripts/build-hist-places.mjs (independent places)
 * both read it from here; the cache directory is node_modules/.cache/intmap-histcities, or
 * INTMAP_HISTCITIES_CACHE when set (the checkout's node_modules can live in a synced folder). */
import { existsSync, readFileSync, writeFileSync, createReadStream } from 'node:fs';
import { createGunzip } from 'node:zlib';
import { cacheFile, cachedFetch } from './upstream.mjs';
export const HELPER = true;

export function isSettlement(place) {
  return (place.types || []).some(t => /(^|-)settlement(-|$)/.test(t));
}

const PLEIADES_URL = 'https://atlantides.org/downloads/pleiades/json/pleiades-places-latest.json.gz';
const PLEIADES_MIN = 'pleiades-min3.json';
const BS = String.fromCharCode(92);

export async function pleiadesPlaces() {
  const min = cacheFile(PLEIADES_MIN);
  if (existsSync(min)) return JSON.parse(readFileSync(min, 'utf8'));
  const gz = cacheFile('pleiades-places-latest.json.gz');
  if (!existsSync(gz)) await cachedFetch(PLEIADES_URL, 'pleiades-places-latest.json.gz');
  /* ⚠ STREAMED, BRACE BY BRACE. The archive is 135 MB compressed and something over a gigabyte
     of JSON-LD — `{"@graph":[…]}`, not GeoJSON — so JSON.parse of the whole thing is not an
     option on this machine. Each top-level object inside @graph is parsed on its own and reduced
     to the five fields this build reads before the next one is read.
     ⚠⚠⚠ AND THE SCAN POSITION SURVIVES THE CHUNK BOUNDARY. The first version restarted at the
     beginning of the buffer on every 64 kB read, because a string that straddled two chunks left
     the scanner with nowhere safe to stop; a Pleiades place carries its full edit history and
     runs to megabytes, so the same bytes were re-walked dozens of times and the extraction had
     not finished after fifty minutes. Carrying `pos`, `inStr` and `esc` across reads makes it
     one pass over the file, and the buffer is only ever sliced when an object completes. */
  const out = [];
  let buf = '', pos = 0, depth = 0, start = -1, inStr = false, esc = false, inGraph = false;
  const stream = createReadStream(gz).pipe(createGunzip());
  for await (const chunk of stream) {
    buf += chunk.toString('utf8');
    if (!inGraph) {
      const i = buf.indexOf('"@graph"');
      if (i < 0) { if (buf.length > 1e6) buf = buf.slice(-1e5); continue; }
      const j = buf.indexOf('[', i); if (j < 0) continue;
      buf = buf.slice(j + 1); pos = 0; inGraph = true;
    }
    while (pos < buf.length) {
      const ch = buf[pos];
      if (inStr) {
        if (esc) esc = false;
        else if (ch === BS) esc = true;
        else if (ch === '"') inStr = false;
        pos++; continue;
      }
      if (ch === '"') { inStr = true; pos++; continue; }
      if (ch === '{') { if (depth === 0) start = pos; depth++; pos++; continue; }
      if (ch === '}') {
        depth--; pos++;
        if (depth === 0) {
          const o = JSON.parse(buf.slice(start, pos));
          const rp = o.reprPoint;
          out.push({
            id: String(o.id || ''), title: o.title || '', rights: o.rights || '',
            types: o.placeTypes || [],
            rp: rp ? [+rp[0].toFixed(5), +rp[1].toFixed(5)] : null,
            names: (o.names || []).map((x) => ({ r: x.romanized || '', a: x.attested || '', l: (x.language || '').toLowerCase(), s: x.start, e: x.end })),
            /* the years the SITE was in use, as the editors assert them (Pleiades Editorial Guidelines) — a name's
               own period only says when a text used that name */
            loc: (o.locations || []).map((x) => ({ s: x.start, e: x.end, g: x.geometry && x.geometry.type || '' })),
          });
          buf = buf.slice(pos); pos = 0; start = -1;
        }
        continue;
      }
      pos++;
    }
  }
  writeFileSync(min, JSON.stringify(out));
  return out;
}

