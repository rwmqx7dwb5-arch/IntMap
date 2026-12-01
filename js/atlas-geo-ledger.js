/* ============================================================================
 *  IntMap · ATLAS — THE PLACES A TURN RESOLVED, AS DATA  (#R489)
 * ----------------------------------------------------------------------------
 *  「回答時点で各場所を型付きデータとして保存し、そのまま再利用すること。」
 *
 *  ══ THE MEASUREMENT ══════════════════════════════════════════════════════════════════════════
 *  A turn answered a question about drone interceptions and named fourteen Russian oblasts in its
 *  prose. The reader said 「マッピングして」. What crossed the turn boundary was NOTHING: the only
 *  record one turn leaves for the next is js/atlas-turn-continuity.js's `actionLabel`, which is the
 *  action type plus TWENTY-SIX CHARACTERS of one argument. So the next turn re-extracted the same
 *  fourteen names OUT OF ITS OWN PROSE, as Japanese strings with no country and no kind, and went
 *  round this loop for each of them:
 *
 *      「ベルゴロド州」 → highlight → no boundary → translate to English → retry → fly to Russia
 *          → look the oblast up on the web → retry → 「実在しない」
 *
 *  Every step of that had already been done. The turn that WROTE the prose knew the country was
 *  Russia, knew each name was a first-level administrative unit, and in most cases already had a
 *  coordinate for it. It knew, and then it threw the knowledge away and printed a sentence instead.
 *
 *  ⚠ THE STRING IS THE DEFECT, not the geocoder. A place that has been resolved once is a FACT
 *  about this conversation — kind, country, canonical name, a stable identifier, where it is, and
 *  what role it played in the answer. This file is where that fact lives, and it lives for the
 *  whole conversation rather than for one action.
 *
 *  ══ WHAT IT DOES NOT DO ══════════════════════════════════════════════════════════════════════
 *  ⚠ IT DECIDES NOTHING FOR ATLAS (CONSTITUTION.md §5). It does not choose what to map, refuse a
 *  name, cap anything, or geocode. It REMEMBERS what was already resolved and hands it back — so
 *  Atlas spends its authority on the question instead of on the same fourteen lookups twice.
 *
 *  ⚠ NO DOM, NO NETWORK, NO GLOBALS — the `window` publish is in a try/catch — so
 *  tests/atlas-console-observers-checks.test.mjs (#R489) drives THIS module, the one the browser runs, with no browser. That
 *  is the js/atlas-turn-continuity.js and js/atlas-turn-results.js pattern, and it is also why the
 *  subject is its own file: js/atlas-console.js has a shrink-only line ceiling (tests/atlas-capabilities-checks.test.mjs (#R318) ⓑ).
 * ==========================================================================*/

import { PLACE_PROVENANCE, coordinateNumber, placeCountryCode, placeFits, validCoordinatePair } from './atlas-geo-object.js';

// Geocoders use corner pairs, while the ledger and GTFS use flat W/S/E/N bounds.
export function flatPlaceBounds(bounds) {
  const values = Array.isArray(bounds) && bounds.length === 2 && bounds.every((point) =>
    Array.isArray(point) && point.length === 2) ? bounds.flat() : bounds;
  return Array.isArray(values) && values.length === 4 && values.every((value) => coordinateNumber(value) != null)
    ? values.map(Number) : null;
}

export function makeAtlasGeoLedger(deps) {
  return (function () {
    deps = deps || {};

    /* The vocabulary js/atlas-geo-resolve.js ALREADY asks the model for in its verification prompt
       ("country|admin1|admin2|city|water|region|river|basin|mountain|island|unknown"), plus `point`
       for a bare coordinate. ⚠ IT IS A VOCABULARY, NOT A GATE: a kind outside it is kept verbatim,
       because js/atlas-geo-object.js — which owns the shape of a place record — keeps `kind` as a
       free string, and a ledger that quietly rewrote 'airport' to 'unknown' would be a second,
       disagreeing opinion about the same field. */
    const KINDS = ['country', 'admin1', 'admin2', 'city', 'water', 'region',
      'river', 'basin', 'mountain', 'island', 'point', 'unknown'];

    /* ⚠ THE SHAPE OF A PLACE IS js/atlas-geo-object.js's, NOT THIS FILE'S (#R397). When the console
       hands its `geoObject` in, every record goes through it first — so the coordinate keeps the
       PROVENANCE class that decides whether it may ever be described to the model as the point the
       reader meant, and a centroid stored here can still never be promoted to a location. Without
       it (the node checks, a bare caller) the fields are read straight off the input. */
    const shape = (typeof deps.geoObject === 'function') ? deps.geoObject : null;

    /* js/atlas-console.js's `_lnorm`, handed in rather than copied (js/atlas-turn-results.js does
       the same): one spelling of "the same words" for the whole console. */
    const norm = (typeof deps.norm === 'function')
      ? deps.norm
      : (s) => String(s == null ? '' : s).toLowerCase().replace(/\s+/g, ' ').trim();

    const MAX = Math.max(24, Math.min(600, +deps.max || 240));

    let entities = [];                       /* newest last — insertion order IS the reading order */
    let byId = Object.create(null);
    let turn = 0;
    let windowRange = null;                   /* the conversation's fixed time window, if one was set */

    function str(v, n) { const s = String(v == null ? '' : v).trim(); return n ? s.slice(0, n) : s; }


    /* A country code is written a dozen ways in the wild. Keep what the caller declared and never
       guess the other form from it — the ledger reports what it was told. */
    function codeOf(v) {
      const s = str(v).toUpperCase().replace(/[^A-Z]/g, '');
      return (s.length === 2 || s.length === 3) ? s : '';
    }

    /* stableId: what the caller declared, else something reproducible from what it DID declare.
       ⚠ It must not contain the spelling the reader used, or the same oblast asked for in Japanese
       and in English would be two entities. Canonical name + kind + country is the identity. */
    function idOf(e) {
      const given = str(e.stableId || e.id, 80);
      if (given) return given;
      const base = norm(e.canonicalName || e.name);
      if (!base) return '';
      return [str(e.kind) || 'unknown', codeOf(e.countryCode) || placeCountryCode(e.countryName) || norm(e.countryName) || '??', ...(e.parent ? [norm(e.parent)] : []), base].join(':');
    }

    function aliasesOf(e) {
      const out = [];
      const push = (v) => { const k = norm(v); if (k && out.indexOf(k) < 0) out.push(k); };
      push(e.name); push(e.canonicalName); push(e.nativeName);
      (Array.isArray(e.aliases) ? e.aliases : []).forEach(push);
      const sid = str(e.stableId || e.id);
      if (sid) push(sid);
      return out;
    }

    /* ══ THE TIME WINDOW ═══════════════════════════════════════════════════════════════════════
       「時間窓を検索前に固定していない」 — the same report's other half. One research pass covered
       the night of the 25th, the next covered the 26th–27th, and the two answers disagreed about
       which strikes existed. A window is a property of the QUESTION, so it is fixed once and handed
       to every later step of the same question rather than re-derived from each search's results.
       ⚠ Atlas sets it; this file only keeps it. */
    function whenOf(w) {
      if (!w) return null;
      const s = str(w.start || w.from || w[0]), e = str(w.end || w.to || w[1]);
      if (!s && !e) return null;
      return { start: s, end: e, label: str(w.label, 80) };
    }

    /**
     * record(e) -> entity | null
     *
     * File one resolved place. Recording the same place twice MERGES — a later turn that learns the
     * coordinate of a name an earlier turn only knew the kind of must not create a second entity,
     * because then `resolve()` has two answers and the next turn is back to guessing.
     */
    function record(e) {
      if (!e) return null;
      /* one shape for a place (#R397) — the coordinate arrives with its provenance already judged */
      const g = shape ? shape(e) : e;
      const kind = str(g.kind || e.kind) || 'unknown';
      const name = str(e.name || e.canonicalName || g.name, 120);
      const canonical = str(e.canonicalName || e.name || g.name, 120);
      if (!name && !canonical) return null;
      const draft = {
        kind, sourceFeatureType: str(e.sourceFeatureType,60),
        name,
        canonicalName: canonical,
        nativeName: str(e.nativeName, 120),
        aliases: [],
        countryCode: codeOf(e.countryCode),
        countryName: str(e.countryName || g.country, 80),
        parent: str(e.parent, 120),                  /* the admin unit ABOVE this one, when known */
        stableId: '',
        lng: coordinateNumber(g.lng), lat: coordinateNumber(g.lat),
        provenance: str(g.provenance || e.provenance, 40),   /* js/atlas-geo-object.js's class — never widened here */
        confidence: str(g.confidence || e.confidence, 10),
        summary: str(g.summary || e.summary, 400),
        bbox: flatPlaceBounds(e.bbox),
        role: str(e.role, 60),                       /* what this place WAS in the answer */
        when: whenOf(e.when),
        sourceId: str(g.sourceId || e.sourceId || e.evidenceId, 80),
        source: str(e.source, 40),                   /* admin1-index | nominatim | model | evidence | … */
        /* (atlas-entity-cards) what the gazetteer said the place IS — its OSM element and Wikidata item — and the labels it carries (name, name:ja …).
           A place named again later in the conversation is found here, not geocoded again, so this is the only place it can keep them. */
        ref: /^[NWR]\d+$/.test(String(e.ref || '')) ? String(e.ref) : '',
        qid: /^Q\d+$/.test(String(e.qid || '')) ? String(e.qid) : '',
        names: namesOf(e.names),
        turn,
      };
      /* ⚠ THE DECLARED ID IS READ OFF `e`, NOT OFF THE MERGE. `draft.stableId` is '' at this point,
         and `Object.assign({}, e, draft)` lets that empty string win — which threw away every
         identifier the ADM1 index had just supplied (RU-BEL became `admin1:RU:belgorod`) and put
         the ledger back to keying on a NAME, the exact defect this file exists to end. */
      draft.stableId = idOf({ stableId: e.stableId || e.id, kind: draft.kind,
        canonicalName: draft.canonicalName, name: draft.name, countryCode: draft.countryCode, countryName: draft.countryName, parent: draft.parent });
      if (!validCoordinatePair(draft.lng,draft.lat)) draft.lng = draft.lat = null;
      if (!draft.stableId) return null;
      draft.aliases = aliasesOf({...draft, aliases: e.aliases});

      const prev = byId[draft.stableId];
      if (prev) {
        // A stable ID can gain missing fields, but cannot be reassigned across jurisdictions.
        const countryKnown = (prev.countryName || prev.countryCode) && (draft.countryName || draft.countryCode);
        const conflict = countryKnown && !placeFits({countryName:prev.countryName, countryCode:prev.countryCode}, draft);
        if (conflict || (prev.parent && draft.parent && norm(prev.parent) !== norm(draft.parent))) return null;
      }
      const merged = prev ? merge(prev, draft) : draft;
      if (!prev) { entities.push(merged); byId[merged.stableId] = merged; }
      if (entities.length > MAX) {
        const drop = entities.splice(0, entities.length - MAX);
        drop.forEach((d) => {
          delete byId[d.stableId];
        });
      }
      return merged;
    }

    /* A later sighting fills gaps and refreshes the turn; it never blanks a field that was known.
       ⚠ `role` and `when` DO overwrite when the new one is non-empty: the role a place plays is a
       property of the current question, not of the place. */
    /* the source's labels as plain strings only: name and name:<tag>, capped — they are data from outside and are only ever displayed, escaped */
    function namesOf(n) {
      if (!n || typeof n !== 'object') return null;
      const out = {}; let k = 0;
      for (const key of Object.keys(n)) { if (key !== 'name' && key.indexOf('name:') !== 0) continue; const v = str(n[key], 160); if (!v) continue; out[key] = v; if (++k >= 80) break; }
      return k ? out : null;
    }
    function merge(prev, next) {
      if (!prev.names && next.names) prev.names = next.names;
      ['kind', 'sourceFeatureType', 'name', 'canonicalName', 'nativeName', 'countryCode', 'countryName', 'parent',
        'summary', 'ref', 'qid']
        .forEach((k) => { if (!prev[k] || prev[k] === 'unknown') { if (next[k]) prev[k] = next[k]; } });
      const previousRank = PLACE_PROVENANCE.indexOf(prev.provenance), nextRank = PLACE_PROVENANCE.indexOf(next.provenance);
      if (next.lng != null && (prev.lng == null || (nextRank >= 0 && (previousRank < 0 || nextRank < previousRank)))) {
        prev.lng = next.lng; prev.lat = next.lat;
        prev.source = next.source; prev.sourceId = next.sourceId; prev.provenance = next.provenance; prev.confidence = next.confidence;
      }
      if (!prev.bbox && next.bbox) prev.bbox = next.bbox;
      if (next.role) prev.role = next.role;
      if (next.when) prev.when = next.when;
      next.aliases.forEach((a) => { if (prev.aliases.indexOf(a) < 0) prev.aliases.push(a); });
      prev.turn = next.turn;
      return prev;
    }

    function recordMany(list, shared) {
      return (Array.isArray(list) ? list : [])
        .map((e) => record(shared ? Object.assign({}, shared, e) : e))
        .filter(Boolean);
    }

    /**
     * resolve(name, opts) -> entity | null
     *
     * The lookup the geocoders try FIRST. `opts.kind` / `opts.countryCode` / `opts.countryName`
     * narrow it, so 「モスクワ」 asked for as an admin1 does not come back as the city a previous
     * turn pinned.
     *
     * ⚠⚠ (#R545) THE NARROWING KEYS ARE THE ONES CALLERS ACTUALLY HOLD. Every caller that could
     * narrow was passing a key this function did not read, so the hint was structurally dead at
     * all of them: js/atlas-verify.js passed `countryCode: it.countryCode` off a mapper that
     * copies name/country/kind/summary/lng/lat/provenance/src and no code at all (always
     * undefined), and js/atlas-console.js passed `countryName`, which this function ignored.
     * An entity HAS a `countryName` — record() stores it — so reading it is what closes the gap;
     * inventing a code the caller cannot supply would only move the dead key.
     */
    function resolve(name, opts) {
      const k = norm(name);
      if (!k) return null;
      const o = opts || {};
      const id = byId[str(name)];
      if (id) return placeFits(o, id) ? id : null;
      const matches = entities.filter(e => e.aliases.includes(k) && placeFits(o, e));
      if (matches.length === 1) return matches[0];
      return null;
    }

    /** Everything, or everything a role/kind/turn selects. Newest last, as recorded. */
    function all(sel) {
      const s = sel || {};
      const wantKind = str(s.kind), wantRole = str(s.role), wantCC = codeOf(s.countryCode);
      const sinceTurn = (s.since == null) ? null : +s.since;
      return entities.filter((e) => (!wantKind || e.kind === wantKind)
        && (!wantRole || e.role === wantRole)
        && (!wantCC || e.countryCode === wantCC)
        && (sinceTurn == null || e.turn >= sinceTurn));
    }

    /** mappable(sel) — the ones something can actually be drawn at, or drawn for. */
    function mappable(sel) {
      return all(sel).filter((e) => (e.lng != null && e.lat != null) || !!e.bbox
        || e.kind === 'country' || e.kind === 'admin1');
    }

    function setWindow(w) { const x = whenOf(w); if (x) windowRange = x; return windowRange; }
    function getWindow() { return windowRange; }

    /** beginTurn() — the reader said something new. Nothing is forgotten; the counter moves. */
    function beginTurn(n) { turn = (n == null) ? (turn + 1) : (+n || 0); return turn; }

    /**
     * contextLines(sel) -> [string]
     *
     * What the next turn is TOLD it already knows. One line per entity, carrying the identifier it
     * should hand to a tool instead of re-typing a name — so the model has something to pass that
     * is not a string it just read back out of its own prose.
     */
    function contextLines(sel) {
      const list = all(sel);
      const out = [];
      if (list.length) {
        out.push('[RESOLVED PLACES — this conversation has ALREADY resolved these. Pass the id as '
          + '`stableId` (or the canonical name together with its country) instead of re-extracting a '
          + 'name from prose, and do NOT geocode them again.]');
        list.forEach((e) => {
          const bits = [e.stableId, e.kind, '"' + (e.canonicalName || e.name) + '"'];
          if (e.countryCode) bits.push('(' + e.countryCode + ')');
          if (e.parent) bits.push('in ' + e.parent);
          if (e.lng != null) bits.push(e.lat.toFixed(3) + ',' + e.lng.toFixed(3));
          if (e.sourceId) bits.push('source: ' + e.sourceId);
          if (e.role) bits.push('role: ' + e.role);
          out.push('  ' + bits.join('  '));
        });
      }
      if (windowRange) {
        out.push('[TIME WINDOW fixed for this question: '
          + [windowRange.start, windowRange.end].filter(Boolean).join(' … ')
          + (windowRange.label ? (' — ' + windowRange.label) : '')
          + '. Every search and every item must stay inside it.]');
      }
      return out;
    }

    /** clear() — a new conversation, not a new turn. */
    function clear() {
      entities = []; byId = Object.create(null);
      turn = 0; windowRange = null;
    }

    const API = { KINDS, record, recordMany, resolve, all, mappable, contextLines,
      setWindow, getWindow, beginTurn, turn: () => turn, clear, size: () => entities.length };
    try { window.IntMapAtlasGeoLedger = API; } catch (_) { /* non-browser (the node checks) */ }
    return API;
  })();
}
