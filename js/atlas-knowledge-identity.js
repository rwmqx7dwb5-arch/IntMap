/* ============================================================================
 *  IntMap · Atlas — WHICH KEYS A WORLD OBJECT ANSWERS TO, FOR THE KNOWLEDGE LAYER   (atlas-knowledge)   js/atlas-knowledge-identity.js
 * ----------------------------------------------------------------------------
 *  A kept claim says which world objects it is about by ref (`facility:wd-Q104518607`). The next question may name
 *  the same object by another spelling of its identity: the Wikidata id, the OSM id, the ref the graph holds today.
 *  This asks the SAME two places every other door asks — the session's object index (js/atlas-world-objects.js) and
 *  the persistent world graph (js/world-graph-store.js findPersisted) — and returns the keys the object has, so
 *  js/atlas-knowledge-store.js can keep them with the claim and match on them later. No alias table: who an object is,
 *  is the graph's to say; an object neither place knows has only its own ref and is reported as `unresolved`
 *  (not as wrong: a ref Atlas read off a page may be right and not yet in the graph).
 *
 *  resolveRefKeys(refs, { find, findPersisted }) -> { keys: { ref: [key...] }, status: { ref: 'resolved'|'unresolved'|'unobserved' } }
 *    find(query)           -> world object | null          the session index
 *    findPersisted(query)  -> Promise<object | null>       the persistent graph
 *    `unobserved` = a lookup THREW (the graph could not be read), which is not the same sentence as «not in the graph».
 *  Pure apart from the two lookups it is handed.
 * ==========================================================================*/

import { makeAtlasGeoObject } from './atlas-geo-object.js';

const KEY_RE = /^[a-z_]+:.{1,200}$/i;
const geo = makeAtlasGeoObject();

function identifierKey(ref) {
  const at = ref.indexOf(':');
  if (at < 1) return null;
  const ids = geo.cleanExtIds({ [ref.slice(0, at)]: ref.slice(at + 1) });
  const entry = Object.entries(ids)[0];
  return entry ? entry.join(':') : null;
}

/** Stable identifiers and the aliases the graph assigned when it merged records. */
export function keysOfObject(o) {
  if (!o) return [];
  const aliases = Array.isArray(o.aliases) ? o.aliases : [];
  const ids = Object.entries(geo.cleanExtIds(o.ids)).map((entry) => entry.join(':'));
  return Array.from(new Set([o.ref, ...aliases, ...ids].filter((ref) => typeof ref === 'string' && KEY_RE.test(ref))));
}

export async function resolveRefKeys(refs, deps) {
  const d = deps || {}, keys = {}, status = {};
  for (const ref of Array.from(new Set((refs || []).map(String).filter((r) => KEY_RE.test(r))))) {
    const canonical = identifierKey(ref);
    const exactKeys = (hit) => {
      const ks = keysOfObject(hit);
      return ks.includes(ref) || ks.includes(canonical) ? ks : [];
    };
    let found = [], threw = false;
    try { found = exactKeys(d.find?.(ref)); } catch (_) { threw = true; }
    if (!found.length && typeof d.findPersisted === 'function') {
      try { found = exactKeys(await d.findPersisted(ref)); } catch (_) { threw = true; }
    }
    keys[ref] = Array.from(new Set([ref, ...found]));
    status[ref] = found.length ? 'resolved' : (threw ? 'unobserved' : 'unresolved');
  }
  return { keys, status };
}
