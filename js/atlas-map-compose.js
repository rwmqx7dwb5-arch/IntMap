import { placeFits } from './atlas-geo-object.js';
/* ============================================================================
 *  IntMap · ATLAS — ONE MAP EXPLANATION, DRAWN IN ONE CALL  (#R511)
 * ----------------------------------------------------------------------------
 *  「MapをToolからOutput Modalityへ昇格させる」
 *
 *  ══ WHAT WAS THERE ═══════════════════════════════════════════════════════════════════════════
 *  Atlas could move the camera (`map_view`), colour countries (`highlight`), toggle a layer, and
 *  reach a hundred-odd other capabilities one `find_capability` at a time. What it could NOT do is
 *  the thing a person does when they explain something with a map: put A, B and C down, number
 *  them, draw the flow from A to B, shade the region C, frame the whole thing, and then say what
 *  ① ② ③ mean. That is ONE act of explanation, and IntMap offered it as six or seven separate tool
 *  calls across as many steps — each of which had to be chosen, typed, checked and looked at —
 *  so on most turns Atlas wrote the paragraph and left the map alone. The #R406 policy is right
 *  that whether to use the map is Atlas's decision; what was missing is a way to carry that
 *  decision out in one motion.
 *
 *  ══ WHAT THIS IS ═════════════════════════════════════════════════════════════════════════════
 *  `map.compose` (CORE tool `compose_map`) takes the EXPLANATION — places with roles, links
 *  between them, regions to shade, a title — and compiles it to the map: numbered markers, great-
 *  circle lines with arrowheads, fills through the existing highlight path, one camera fit over
 *  everything that landed, and a legend in the reader's bubble whose rows are the same numbers.
 *  The prose Atlas writes afterwards is linked to those numbers by code (`linkProse`): hovering a
 *  name in the answer lights its marker; hovering a marker lights the name.
 *
 *  ⚠ THE MODEL NAMES PLACES; IT NEVER WRITES A COORDINATE — but deciding WHAT a name means is its
 *  work, not the gazetteer's (#R515). Three rungs: the ledger, then OSM, then ONE web-search-grounded
 *  verification carrying EVERY name OSM could not place — one question, one wait, one call. A point that
 *  only the web could vouch for is placed as `web_verified`, never as a gazetteer feature, and a name
 *  no rung can ground is still `unplaced`. Every item is resolved the way
 *  js/atlas-geo-ledger.js already resolves: a place this conversation has seen is taken from the
 *  ledger (no second lookup), anything else is geocoded by name+country with the #R489 rule that the
 *  country is appended only when it is not already there, and a place that cannot be resolved in
 *  time is reported as UNPLACED — by name, to Atlas and to the reader — never guessed. Everything
 *  resolved is filed back into the ledger with its ROLE, so the next turn inherits it as data.
 *
 *  ⚠ IT DECIDES NOTHING FOR ATLAS (CONSTITUTION.md §5). It does not choose whether to map, what to
 *  map, or what the places mean. It makes the thing Atlas decided cheap enough to actually do.
 *
 *  ⚠ NO DOM AT CONSTRUCTION, NO NETWORK OF ITS OWN, NO GLOBALS READ. `GE`, `geocode`, `ledger`,
 *  `dispatch` are injected, so tests/atlas-agent-loop-checks.test.mjs (#R511) drives THIS module with a scripted
 *  geocoder and a fake engine and asserts the resolution order, the honesty of `unplaced`, and the
 *  prose linking — the js/atlas-agent.js pattern. The subject is its own file because
 *  js/atlas-console.js has a shrink-only line ceiling (tests/atlas-capabilities-checks.test.mjs (#R318) ⓑ) with no room left.
 * ==========================================================================*/

/* (safe-output-single-module) the ONE output encoder — js/safe-html.js publishes globalThis.IntMapSafe
   (window.IntMapSafe in the browser) when imported, in Node as in the app, so this file keeps no copy. */
import './safe-html.js';
import { shapeAnchor, geometryRange, mapAuthorship } from './atlas-shape-resolve.js';
import { makeAtlasGeoRefs } from './atlas-geo-refs.js';
import { fillFromAlpha, alphaFromFill } from './object-opacity.js';   /* what the Opacity slider means for an area fill — shared with every other painter */
import { groupEntities, cardsHtml } from './atlas-entity-cards.js';   /* (atlas-entity-cards) one card per place, joined by identifier */
import { IntMapLang } from './lang-registry.js';
import { distanceM, motisMode, transitModeFamily, shapeStopCandidates } from './transit-gtfs-shapes.js';
import { modeAllowed } from './transit-constraints.js';

export function makeAtlasMapCompose(deps) {
  return (function () {
    deps = deps || {};
    const refs = makeAtlasGeoRefs({ ledger: deps.ledger || null });   /* ONE kind of reference for the prose, the legend and the map — js/atlas-geo-refs.js */
    const GE = deps.GE;                       /* () => the geo engine (js/geo-engine.js) */
    const L = (typeof deps.L === 'function') ? deps.L : ((a) => a);
    const esc = (typeof deps.esc === 'function') ? deps.esc : ((s) => globalThis.IntMapSafe.html(s));
    /* (atlas-entity-cards) the reader's language as a BCP-47 tag — the key the sources' labels are stored under (name:ja …) */
    const langTag = () => { try { return IntMapLang.htmlTag(typeof deps.lang === 'function' ? deps.lang() : 'en'); } catch (_) { return 'en'; } };
    /* the shading another painter draws for an item (`fill`): what it drew is read off its state before and after, and it is hidden through its door */
    const hlState = typeof deps.highlightState === 'function' ? deps.highlightState : null;
    const hlEpoch = typeof deps.highlightEpoch === 'function' ? deps.highlightEpoch : (() => 0);
    const hlHide = typeof deps.highlightHide === 'function' ? deps.highlightHide : null;
    /* the identity a resolver returned — the join key of a card and the labels it is named from; never a name */
    const identOf = (x) => { const o = {}; if (!x) return o; if (x.ref) o.ref = String(x.ref); if (x.qid) o.qid = String(x.qid); if (x.stable) o.stable = String(x.stable);
      if (Array.isArray(x.codes) && x.codes.length) o.codes = x.codes.map(String); if (x.names && typeof x.names === 'object') o.names = x.names; return o; };
    /* on a dated map an identity still joins a place's figures, but today's labels do not name it: the card keeps the name of the item's own dated record */
    const datedIdent = (x) => { if (!era || !x || !x.names) return x; const y = Object.assign({}, x); delete y.names; return y; };
    /* a country item on a map of TODAY is the country the map draws: its code is its identity, and the country record's labels name it (deps.countryLabels) */
    const countryIdent = (it, res) => {
      const own = Object.assign({}, res.ident || {});
      /* ⚠ NOT ON A DATED MAP: the country record is TODAY's country. On a map of 1900 the item 「Qing」 stands at a point the present-day record calls the
         People's Republic, and naming the card from it put 中華人民共和国 on a polity that ended in 1912 (measured). A dated item keeps the name its own
         record gave it (.agents/rules/historical-verification.md: a present-day record does not speak for the past). */
      if (era) return own;
      if (!/^country$/i.test(str(it.kind, 40)) || !res.cc || typeof deps.countryLabels !== 'function') return own;
      let lab = null; try { lab = deps.countryLabels(res.cc); } catch (_) { lab = null; }
      return Object.assign(own, { codes: [String(res.cc)], names: Object.assign({}, lab || {}, own.names || {}) });
    };
    const geocode = deps.geocode;             /* async (query) -> {lng,lat,name,bbox?} | null */
    /* ⚠ (#R515) THE GAZETTEER IS A SHORTCUT, NOT THE AUTHORITY ON WHAT A NAME MEANS.
       js/atlas-geo-resolve.js's geoVerify — one web-search-grounded question per name, cached,
       fail-open — has existed since #R130 and had exactly ONE caller: the highlight resolver. The
       map explanation, which is the one place an ANSWER puts named points in front of the reader,
       was given the weakest resolver in the file and nothing else, so 「宇部港」 was whatever OSM's
       free-text search happened to rank first. Deciding what a place IS is Atlas's work; the code's
       work is to refuse what cannot be grounded. `verifyStrong` is #R130's own bar (the web search
       actually ran, and the confidence is not a shrug) — the same predicate the highlight path
       rejects geometry on, not a second opinion invented here.
       ⚠ IT TAKES THE WHOLE LIST, NOT ONE NAME. supabase/functions/ai-proxy charges ONE USER TURN =
       ONE USE (#R318) and bounds a turn at TURN_MAX_CALLS; a call per missing name would have spent
       a map's worth of the reader's daily allowance and could have run the turn out of calls. */
    const verifyPlaces = deps.verifyPlaces;   /* async (names[], ms) -> Map<name, {found,lat,lng,kind,country,altNames,confidence,webUsed}|null> */
    const verifyStrong = (typeof deps.verifyStrong === 'function') ? deps.verifyStrong
      : ((gv) => !!(gv && gv.found && gv.webUsed && (gv.confidence == null || gv.confidence >= 0.5)));
    /* (text-to-era-map) THE NAME AS IT WAS CALLED THEN. With `a.era` the records of historical city names and Pleiades'
       ancient places are asked BEFORE today's gazetteer — js/where-when.js `placeAt`, the search field's own reading —
       because 「江戸」 or «Lutetia» put to a modern gazetteer is a question about today, and its answer can be a stranger.
       async (name, era, lang) -> {ok, lng, lat, name, source, note} | {ok:false, reason, candidates?} */
    const histResolve = deps.histResolve;
    const ledger = deps.ledger || null;       /* js/atlas-geo-ledger.js */
    const geoObject = deps.geoObject || null; /* js/atlas-geo-object.js — provenance classes */
    const dispatch = deps.dispatch;           /* the console's dispatch, for fills (highlight) */
    const parseColor = deps.parseColor || null;
    /* (atlas-real-shapes) THE REAL SHAPE OF AN ITEM ASKED TO BE SEEN AS AN AREA OR A LINE — js/atlas-shape-resolve.js
       `resolveShape` with the console's ladders injected. async (name, want, item) -> {ok, geometry, basis, method, source} | {ok:false, reason} */
    const resolveShape = deps.resolveShape;
    /* (atlas-completion) THE SEA, ASKED OF THE ONE ENGINE THAT KNOWS IT. A marine `computed` relation is a path over water from
       js/map-tools.js IntMapRoute.seaPath — the same A* over the same land mask the reader's own sea-route tool uses —
       and a marine `schematic` relation asks whether its line stays on water (IntMapRoute.seaCheck). Injected like the
       rest; when nothing is injected they are asked of the engine's published API AT CALL TIME (it is created after this
       module), and a missing engine answers 「could not look」, never 「on the sea」. */
    const engineRoute = () => { try { return (typeof window !== 'undefined' && window.IntMapRoute) || null; } catch (_) { return null; } };
    const seaPath = (typeof deps.seaPath === 'function') ? deps.seaPath
      : ((a, b) => { const S = engineRoute(); return (S && typeof S.seaPath === 'function') ? S.seaPath(a, b) : Promise.resolve({ ok: false, reason: 'unavailable' }); });
    const seaCheck = (typeof deps.seaCheck === 'function') ? deps.seaCheck
      : ((c, an, km) => { const S = engineRoute(); return (S && typeof S.seaCheck === 'function') ? S.seaCheck(c, an, km) : { ok: false, reason: 'unavailable' }; });
    const data = deps.data || (() => (typeof window !== 'undefined' ? window.IntMapData : null));
    const now = (typeof deps.now === 'function') ? deps.now : (() => Date.now());

    /* ── Budgets: measured against js/atlas-verify.js's pinning pass (8 s a name, 20 s a pass) ── */
    const ITEM_TIMEOUT_MS = Math.max(1000, +deps.itemTimeoutMs || 8000);
    const PASS_BUDGET_MS = Math.max(2000, +deps.passBudgetMs || 26000);
    /* the escalation runs ONCE for all the names the gazetteer missed, together — so the cost is one
       verification's latency, not one per name (geoVerify aborts itself at 11 s). */
    const VERIFY_BUDGET_MS = Math.max(0, deps.verifyBudgetMs == null ? 14000 : +deps.verifyBudgetMs);
    const MAX_ITEMS = 24;
    const MAX_RELATIONS = 24;
    /* (atlas-completion) WHAT A LINE CLAIMS TO BE. `schematic` = a representative path through the named points (great-circle
       legs), `computed` = a path IntMap computed, `source` = a line selected from a dataset, `track` = a recorded track. The legend and the result say which,
       so 「a line was drawn」 and 「the route the question asked about was shown」 can be checked apart. */
    const BASES = ['schematic', 'computed', 'source', 'track'];
    const MODE_ALIASES = new Map(Object.entries({ marine: 'sea', water: 'sea', ship: 'sea', shipping: 'sea', train: 'rail', metro: 'subway', public: 'transit', car: 'driving', drive: 'driving', road: 'driving', walk: 'walking', foot: 'walking', cycle: 'cycling', bike: 'cycling' }));
    const TRANSIT_MODES = ['rail', 'subway', 'tram', 'bus', 'ferry'];
    /* no count limit on via points: each costs one lookup inside the pass budget, and the clock is what bounds it — a via
       the clock did not reach is reported via_unplaced by name, like any other */
    /* how far from a NAMED point (an end or a via) a `route` line may touch land before the sea check counts it. ESTIMATE,
       not a measurement: a port or a strait is resolved to one point — a city centre, a strait's label — that can sit up to
       a few tens of km from the water. Invalid if the points ever arrive as navigable positions (then this is 0). */
    const ANCHOR_KM = 40;
    /* ⚠⚠ (#R551) WHY A NAME IS NOT ON THE MAP YET, AND WHETHER ANOTHER RUNG CAN STILL SAVE IT.
       `not_found` is a fact about the NAME — the gazetteer holds no such feature. `timeout` and
       `not_attempted` are facts about the CLOCK: sixteen names through a gazetteer with a 1,100 ms
       rate floor (js/nominatim-gate.js) is 17–35 s of queueing against a 26 s pass, so the names at
       the BACK of the list were never asked at all. Filing those as 「見つからない」 is a false
       statement about the world, and — worse — it used to exclude them from the one rung that could
       still have placed them. All three go to the web-verification pass, which carries the whole
       list in ONE call: adding a timed-out name to it costs nothing. */
    const RECOVERABLE = { not_found: 1, timeout: 1, not_attempted: 1 };

    /* ── Sources and layers. ONE source; every layer reads it and filters by `t`. ──────────────
       ⚠ THE SOURCE ID IS ALSO IN js/atlas-capabilities.js paintNow(): the `paint` observer counts
       features here to decide whether a compose actually drew. Renaming one without the other makes
       every compose `not_rendered`. */
    const SRC = 'atl-compose-src';
    const LAYERS = ['atl-compose-sf', 'atl-compose-sl', 'atl-compose-sld', 'atl-compose-line', 'atl-compose-dash', 'atl-compose-arrow', 'atl-compose-c', 'atl-compose-hl', 'atl-compose-n', 'atl-compose-t'];

    /* iOS system colours, in the order markers take them when the model names none. */
    /* Default paint before an Objects opacity is set; the slider starts at the same strength. */
    const BASE_OPACITY = { area: 0.2, line: 0.82, dashedShape: 0.78, link: 0.8, dashedLink: 0.75, point: 0.95 };
    const PALETTE = ['#0a84ff', '#ff453a', '#30d158', '#ff9f0a', '#bf5af2', '#64d2ff', '#ffd60a', '#ff375f', '#5e5ce6', '#ac8e68'];

    /* Kinds whose resolved coordinate stands in for an AREA, not a spot (js/atlas-geo-object.js). */
    const AREA_KINDS = ['country', 'admin1', 'admin2', 'region', 'sea', 'ocean', 'gulf', 'bay', 'basin', 'water', 'desert', 'plateau', 'range', 'continent'];

    let records = [];          /* placed items, in numbering order — what the legend and the prose link read */
    let relations = [];        /* drawn relations */
    let shapes = [];           /* (atlas-real-shapes) the real (or derived) geometries of items asked as an area or a line */
    let seq = 0;               /* compose counter, for stable record ids across a session */
    /* ⚠⚠⚠ (#R551) THE ARTIFACT THIS MODULE IS HOLDING, AND WHICH REVISION OF IT.
       One request = one map. A second compose_map in the SAME turn is not a second map — the map
       cannot hold two, because every compose layer reads ONE source (`SRC`) and the second call
       overwrites the first. It is the next REVISION of the one artifact, and the reply must show
       the revision the map is actually holding (js/atlas-turn-results.js reads `meta.artifact`).
       ⚠ A REVISION RESTATES THE WHOLE MAP. Not an append (two runs of the same sixteen places would
       stand thirty-two markers) and not a merge (「君津製鉄所」 retried as 「君津市」 is the same place
       under two names, and only Atlas knows that — code matching them by spelling would be guessing).
       Restating is CHEAP because everything already placed is in the ledger: re-listing it costs no
       lookup and no wait. `exec.note` tells Atlas exactly that. */
    let artifact = { id: '', revision: 0 };
    let soloSeq = 0;           /* composes that arrive with no turn to belong to (a bare dispatch, the node checks) */
    let hoverId = '';
    let eraAsOf = '';          /* the instant of the current run, as a short label ('1914', '500 BCE'…) — what each drawn thing says it is valid for */
    let era = null;            /* (text-to-era-map) the current run's `a.era`; read by resolveOne */
    let mapBound = false;

    const str = (v, n) => { const s = String(v == null ? '' : v).trim(); return n ? s.slice(0, n) : s; };
    const num = (v) => { if (v == null || v === '' || typeof v === 'boolean') return null; const x = Number(v); return isFinite(x) ? x : null; };
    const norm = (s) => String(s == null ? '' : s).toLowerCase().replace(/[‘’“”'".,()（）、。]/g, '').replace(/\s+/g, ' ').trim();
    const isArea = (kind) => AREA_KINDS.indexOf(String(kind || '').toLowerCase()) >= 0;

    function routeMode(value) {
      const m = str(value, 64).toLowerCase();
      return MODE_ALIASES.get(m) || m;
    }

    function directionsFor(mode, from, to, via) {
      const transit = TRANSIT_MODES.includes(mode);
      if (!transit && !['transit', 'land', 'driving', 'walking', 'cycling'].includes(mode)) return null;
      return { capability: 'routing.route', args: { from, to, via, mode: transit ? 'transit' : mode === 'land' ? 'driving' : mode,
        ...(transit ? { transitModes: [mode.toUpperCase()] } : {}) } };
    }

    function lineParts(geometry) {
      const parts = geometry?.type === 'LineString' ? [geometry.coordinates] : geometry?.type === 'MultiLineString' ? geometry.coordinates : [];
      return Array.isArray(parts) && parts.length && parts.every((p) => Array.isArray(p) && p.length >= 2 && p.every((c) =>
        Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1]) && Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 90)
        && p.some((c) => c[0] !== p[0][0] || c[1] !== p[0][1])) ? parts : null;
    }

    /* The endpoints must match in the direction given by the source. Match via points along its real pieces only. */
    function routeAnchors(parts, stops, maxOffsetM) {
      const candidates = (line, stop) => shapeStopCandidates({ coordinates: line, distances: null }, { coordinates: [stop.lng, stop.lat], distance: null }, maxOffsetM);
      const nearEnd = ([lng, lat], stop) => {
        if (stop.bbox) {
          const [w, s, e, n] = stop.bbox;
          const insideLng = w <= e ? lng >= w && lng <= e : lng >= w || lng <= e;
          if (insideLng && lat >= s && lat <= n) return true;
        }
        return candidates([[lng, lat], [lng, lat]], stop).length > 0;
      };
      if (!nearEnd(parts[0][0], stops[0]) || !nearEnd(parts.at(-1).at(-1), stops.at(-1))) return 'source_endpoints_mismatch';
      let previous = 0;
      const missing = [];
      const last = parts.reduce((n, p) => n + p.length, 0) - 1;
      for (const stop of stops.slice(1, -1)) {
        let offset = 0, position, onSource = false;
        for (const part of parts) {
          const possible = candidates(part, stop);
          onSource ||= possible.length > 0;
          const next = possible.find((c) => offset + c.position > previous && offset + c.position < last);
          if (next) { position = offset + next.position; break; }
          offset += part.length;
        }
        if (position != null) previous = position;
        else if (onSource) return 'source_via_mismatch';
        else missing.push(stop.name);
      }
      return missing;
    }

    function publishedMode(properties) {
      const explicit = routeMode(properties.travelMode ?? properties.travel_mode ?? properties.mode ?? properties.modeFamily);
      if (explicit && explicit !== 'other' && explicit !== 'unknown') return explicit;
      const routeType = routeMode(motisMode(properties.routeType ?? properties.route_type));
      return routeType === 'other' ? '' : routeType;
    }

    function matchesRouteMode(stated, wanted) {
      const allowed = wanted === 'transit' ? TRANSIT_MODES
        : wanted === 'land' ? ['driving', 'walking', 'cycling', ...TRANSIT_MODES.filter((m) => m !== 'ferry')] : [wanted];
      const mode = stated.toUpperCase();
      return modeAllowed({ mode, modeFamily:transitModeFamily(mode) }, allowed.map((value) => value.toUpperCase()));
    }

    function routeGaps(parts) {
      const gaps = [];
      // Allow sub-metre rounding where independent pieces meet, including at ±180° longitude.
      for (let i = 1; i < parts.length; i++) {
        const from = parts[i - 1].at(-1).slice(0, 2), to = parts[i][0].slice(0, 2);
        const gap = distanceM(...from, ...to);
        if (gap > 1) gaps.push({ afterPart:i, from, to, gapM:Math.round(gap) });
      }
      return gaps;
    }

    const approximateShape = (basis) => ['schematic', 'stop_sequence', 'estimated', 'approximate', 'straight_line', 'straight-line'].includes(basis);

    async function routeFromSource(selector, stops, mode) {
      if (!selector || !str(selector.dataset)) return { reason: 'source_selector_required' };
      const registry = data(), id = str(selector.dataset), rec = registry?.get(id);
      if (!rec || rec.stale || typeof rec.features !== 'function') return { sourceId: id, reason: 'source_dataset_unavailable' };
      const version = registry.versionOf(id);
      const failure = (reason) => ({ sourceId: id, sourceVersion: version, reason });
      if (selector.version != null && String(selector.version) !== version) return failure('source_version_mismatch');
      if (selector.properties != null && (typeof selector.properties !== 'object' || Array.isArray(selector.properties))) return failure('source_selector_required');
      const clause = Object.entries(selector.properties || {});
      const wanted = selector.featureId == null ? null : String(selector.featureId);
      const cap = num(selector.maxOffsetM);
      if (selector.maxOffsetM != null && (cap == null || cap < 0)) return failure('source_selector_required');
      let found = null, geometryMismatch = false;
      const linkedModes = { trip:new Map(), route:new Map() };
      const recordId = (p, kind) => p[kind + 'Id'] ?? p[kind + '_id'];
      try {
        const chunks = rec.chunksAsync ? { [Symbol.asyncIterator]: () => rec.chunksAsync() } : [rec.features()];
        for await (const chunk of chunks) for (const f of chunk) {
          const p = f?.properties || {};
          const fid = f?.id ?? p.featureId ?? p.feature_id ?? p.id;
          if (Object.hasOwn(linkedModes, p.kind)) {
            const relatedId = recordId(p, p.kind);
            const relatedMode = publishedMode(p);
            const related = linkedModes[p.kind];
            if (relatedId != null && relatedMode) {
              if (!related.has(relatedId)) related.set(relatedId, new Set());
              related.get(relatedId).add(relatedMode);
            }
          }
          if (wanted !== null && (fid == null || String(fid) !== wanted)) continue;
          if (!clause.every(([field, value]) => Object.hasOwn(p, field) && p[field] === value)) continue;
          const parts = lineParts(f?.geometry);
          if (!parts) { geometryMismatch = true; continue; }
          if (found) return { ...failure('source_ambiguous'), matchingFeatureIds: [found.fid, fid].filter((value) => value != null) };
          found = { f, p, fid, parts };
        }
      } catch (_) { return failure('source_dataset_unavailable'); }
      if (!found) return failure(geometryMismatch ? 'source_geometry_mismatch' : 'source_feature_not_found');
      const latest = registry.versionOf(id);
      if (latest !== version) return { ...failure('source_version_mismatch'), sourceVersion: latest };
      const { f, p, fid, parts } = found, pv = rec.provenance || {};
      const directMode = publishedMode(p);
      const relatedModes = new Set();
      for (const kind of ['trip', 'route']) {
        const single = recordId(p, kind);
        const ids = single == null ? p[kind + 'Ids'] : [single];
        if (!Array.isArray(ids) || !ids.length) continue;
        const evidence = ids.map((ref) => linkedModes[kind].get(ref));
        if (evidence.every(Boolean)) for (const modes of evidence) for (const stated of modes) relatedModes.add(stated);
      }
      const statedModes = directMode ? new Set([directMode, ...relatedModes]) : relatedModes;
      const statedMode = directMode || (relatedModes.size === 1 ? [...relatedModes][0] : '');
      const modeFacts = { sourceTravelMode: statedMode || undefined, sourceModeEvidence: directMode ? 'feature' : relatedModes.size ? 'linked-service' : undefined };
      if (mode && !statedModes.size) return { ...failure('source_mode_unverified'), next:directionsFor(mode, stops[0].name, stops.at(-1).name, stops.slice(1, -1).map((s) => s.name)) };
      if (mode && [...statedModes].some((stated) => !matchesRouteMode(stated, mode))) return { ...failure('source_mode_mismatch'), ...modeFacts };
      const anchors = routeAnchors(parts, stops, cap ?? undefined);
      if (typeof anchors === 'string') return failure(anchors);
      const unresolvedSegments = routeGaps(parts);
      if (anchors.length && !unresolvedSegments.length) return { ...failure('source_via_mismatch'), unverifiedVia:anchors };
      const declared = str(p.shapeBasis ?? p.shape_basis, 32).toLowerCase();
      if (declared === 'missing') return failure('source_geometry_mismatch');
      const shapeBasis = declared || (p.estimated === true ? 'estimated' : 'source');
      const routeCoverage = unresolvedSegments.length || declared === 'partial' ? 'partial' : approximateShape(shapeBasis) ? 'approximate' : 'complete';
      return { geometry: f.geometry, mode: statedMode || (statedModes.size ? mode : ''), unresolvedSegments,
        unverifiedVia:anchors, facts: {
        sourceId: id, sourceVersion: version, sourceSha256: pv.sha256, sourceFeatureId: fid ?? undefined,
        sourceTitle: str(p.agencyName || p.publisher || rec.title, 200), sourceUrl: pv.sourceUrl || p.sourceUrl || p.source_url || pv.url,
        sourceLicence: pv.licence || pv.license || p.licence || p.license,
        sourceUpdated: pv.updated || p.updated || p.sourceUpdated || p.source_updated,
        routeId: p.routeId ?? p.route_id, directionId: p.directionId ?? p.direction_id,
        tripId: p.tripId ?? p.trip_id, shapeId: p.shapeId ?? p.shape_id, shapeBasis, routeCoverage, ...modeFacts,
        ...(cap != null ? { anchorMaxOffsetM: cap } : {}),
      } };
    }

    /* ── How a drawn figure LOOKS (the "satellite image, with geography rising out of it" brief): a fill is the colour with
       its saturation pulled down and sits at 15–20 % opacity; an outline is 1–1.5 px in a quieter version of the same hue.
       Both are DERIVED from the one colour the item carries (so a recolour — by Atlas or in the Objects panel — moves them
       together) and are written onto the feature, where the layers read them. ── */
    function rgbOf(c) {
      const t = String(c == null ? '' : c).trim(); let m;
      if ((m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(t))) { let h = m[1]; if (h.length === 3) h = h.replace(/./g, '$&$&'); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; }
      if ((m = /^rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/i.exec(t))) return [+m[1], +m[2], +m[3]];
      return null;
    }
    function soften(c, k, lift) {
      const p = rgbOf(c); if (!p) return c;
      const r = p[0] / 255, g = p[1] / 255, b = p[2] / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
      let h = 0, sat = 0;
      if (d > 1e-9) { sat = d / (1 - Math.abs(2 * l - 1)); h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360; }
      return 'hsl(' + Math.round(h) + ',' + Math.round(Math.min(1, sat * k) * 100) + '%,' + Math.round(Math.min(0.9, l + (lift || 0)) * 100) + '%)';
    }

    function colourOf(v, i) {
      const s = str(v, 40);
      if (s) {
        if (parseColor) { try { const p = parseColor(s); if (p) return p; } catch (_) { /* fall through */ } }
        if (/^#[0-9a-f]{3,8}$/i.test(s) || /^(rgb|hsl)a?\(/i.test(s)) return s;
      }
      return PALETTE[i % PALETTE.length];
    }

    /* ── Great circles: a relation between two far places is an arc, not a chord. ─────────────── */
    function gcPoints(a, b) {
      const toR = Math.PI / 180, toD = 180 / Math.PI;
      const la1 = a.lat * toR, lo1 = a.lng * toR, la2 = b.lat * toR, lo2 = b.lng * toR;
      const d = 2 * Math.asin(Math.min(1, Math.sqrt(Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin((lo2 - lo1) / 2) ** 2)));
      const km = d * 6371;
      const n = Math.max(2, Math.min(96, Math.round(km / 120)));
      if (!(d > 1e-9)) return [[a.lng, a.lat], [b.lng, b.lat]];
      const out = [];
      for (let i = 0; i <= n; i++) {
        const f = i / n;
        const A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
        const x = A * Math.cos(la1) * Math.cos(lo1) + B * Math.cos(la2) * Math.cos(lo2);
        const y = A * Math.cos(la1) * Math.sin(lo1) + B * Math.cos(la2) * Math.sin(lo2);
        const z = A * Math.sin(la1) + B * Math.sin(la2);
        out.push([Math.atan2(y, x) * toD, Math.atan2(z, Math.sqrt(x * x + y * y)) * toD]);
      }
      return out;
    }
    /* Split at the antimeridian so a Tokyo → San Francisco arc is two pieces, not a line across the world. */
    function splitAntimeridian(pts) {
      const parts = [[pts[0]]];
      for (let i = 1; i < pts.length; i++) {
        const p = pts[i - 1], q = pts[i];
        if (Math.abs(q[0] - p[0]) > 180) parts.push([q]); else parts[parts.length - 1].push(q);
      }
      const multi = parts.filter((p) => p.length >= 2);
      if (multi.length <= 1) return { type: 'LineString', coordinates: multi[0] || pts };
      return { type: 'MultiLineString', coordinates: multi };
    }

    /* ── The engine side. Every call is guarded: a test without a renderer must still resolve. ── */
    function ensureLayers() {
      if (!GE) return false;
      let g = null;
      try { g = GE(); } catch (_) { g = null; }
      if (!g || !g.layers) return false;
      try {
        /* the literal, not `SRC`: tests/atlas-console-observers-checks.test.mjs #R397 ② finds «where a source is created» by grepping `addSource('<id>'` */
        if (!g.layers.hasSource('atl-compose-src')) g.layers.addSource('atl-compose-src', { type: 'geojson', promoteId: 'id', data: { type: 'FeatureCollection', features: [] } });
        if (g.layers.has('atl-compose-c')) return true;
        /* ⚠ AT THE TOP OF THE STACK, JUST UNDER THE READER'S OWN PINS. The first draft borrowed the POI
           layer's anchor list («before nlq-poi-c, else nlq-fill, …»), and measured on the preview the
           seven layers landed at index 23–29 of 72 — under `country-fill` at 30 — so three placed
           markers and two arcs rendered ZERO features while the result said ok. A composed marker is
           an annotation like a user pin, and sits where pins sit. */
        const before = ['user-pin-shadow', 'user-pin-dot'].find((id) => { try { return !!g.layers.has(id); } catch (_) { return false; } });
        const font = ['literal', ['Noto Sans Regular']];
        /* (atlas-real-shapes) shapes first, so lines and markers sit on them. A DERIVED shape is drawn dashed — the map says
           「approximate」 in the same place the legend does. */
        const HOV = ['==', ['get', 'hov'], 1];
        const OP = ['get', 'op'];
        g.layers.add({ id: 'atl-compose-sf', type: 'fill', source: SRC, filter: ['all', ['==', ['get', 't'], 'shape'], ['==', ['get', 'g'], 'area']],
          paint: { 'fill-color': ['get', 'fc'], 'fill-opacity': ['coalesce', ['get', 'fop'], ['case', HOV, 0.4, BASE_OPACITY.area]] } }, before);
        g.layers.add({ id: 'atl-compose-sl', type: 'line', source: SRC, filter: ['all', ['==', ['get', 't'], 'shape'], ['!=', ['get', 'basis'], 'derived'], ['!=', ['get', 'ref'], 1]],
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': ['get', 'lc'], 'line-width': ['*', ['coalesce', ['get', 'w'], ['case', ['==', ['get', 'g'], 'line'], 2.2, 1.2]], ['case', HOV, 1.4, 1]], 'line-opacity': ['coalesce', OP, ['case', HOV, 1, BASE_OPACITY.line]] } }, before);
        g.layers.add({ id: 'atl-compose-sld', type: 'line', source: SRC, filter: ['all', ['==', ['get', 't'], 'shape'], ['any', ['==', ['get', 'basis'], 'derived'], ['==', ['get', 'ref'], 1]]],
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': ['get', 'lc'], 'line-width': ['*', ['coalesce', ['get', 'w'], ['case', ['==', ['get', 'g'], 'line'], 2.2, 1.2]], ['case', HOV, 1.4, 1]], 'line-opacity': ['coalesce', OP, ['case', HOV, 1, BASE_OPACITY.dashedShape]], 'line-dasharray': [2.2, 1.6] } }, before);
        g.layers.add({ id: 'atl-compose-line', type: 'line', source: SRC, filter: ['all', ['==', ['get', 't'], 'rel'], ['!=', ['get', 'dash'], 1]],
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': ['get', 'lc'], 'line-width': ['get', 'w'], 'line-opacity': ['coalesce', OP, BASE_OPACITY.link] } }, before);
        g.layers.add({ id: 'atl-compose-dash', type: 'line', source: SRC, filter: ['all', ['==', ['get', 't'], 'rel'], ['==', ['get', 'dash'], 1]],
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': ['get', 'lc'], 'line-width': ['get', 'w'], 'line-opacity': ['coalesce', OP, BASE_OPACITY.dashedLink], 'line-dasharray': [2, 2] } }, before);
        g.layers.add({ id: 'atl-compose-arrow', type: 'symbol', source: SRC, filter: ['all', ['==', ['get', 't'], 'rel'], ['==', ['get', 'arrow'], 1]],
          layout: { 'symbol-placement': 'line', 'symbol-spacing': 110, 'text-field': '›', 'text-font': font, 'text-size': 16, 'text-keep-upright': false,
            'text-rotation-alignment': 'map', 'text-allow-overlap': true, 'text-ignore-placement': true },
          paint: { 'text-color': ['get', 'lc'], 'text-opacity': ['coalesce', ['get', 'op'], 1], 'text-halo-color': 'rgba(0,0,0,0.35)', 'text-halo-width': 0.8 } }, before);
        g.layers.add({ id: 'atl-compose-hl', type: 'circle', source: SRC, filter: ['all', ['==', ['get', 't'], 'pt'], ['==', ['get', 'hl'], 1]],
          paint: { 'circle-radius': 12, 'circle-color': ['get', 'color'], 'circle-opacity': ['*', ['coalesce', OP, 1], 0.3], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.2, 'circle-stroke-opacity': ['*', ['coalesce', OP, 1], 0.9] } }, before);
        g.layers.add({ id: 'atl-compose-c', type: 'circle', source: SRC, filter: ['==', ['get', 't'], 'pt'],
          paint: { 'circle-radius': 7.5, 'circle-color': ['get', 'color'], 'circle-opacity': ['coalesce', OP, BASE_OPACITY.point], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.3, 'circle-stroke-opacity': ['coalesce', ['get', 'op'], 1] } }, before);
        /* the number reserves its place (it is NOT ignore-placement), so a basemap name — placed after it, see liftLabels — gives way instead of printing across it; the number itself is never dropped */
        g.layers.add({ id: 'atl-compose-n', type: 'symbol', source: SRC, filter: ['==', ['get', 't'], 'pt'],
          layout: { 'text-field': ['get', 'n'], 'text-font': font, 'text-size': 9, 'text-allow-overlap': true, 'text-ignore-placement': false, 'text-padding': 4 },
          paint: { 'text-color': '#ffffff', 'text-opacity': ['coalesce', ['get', 'op'], 1] } }, before);
        addNameLayer(g, before);
        bindMap(g);
        return true;
      } catch (_) { return false; }
    }

    /* THE NAME OF A PLACED POINT. ⚠ IT MUST BE PLACED BEFORE EVERY OTHER LABEL. MapLibre resolves label collisions in stack order — the
       layer listed LAST is placed FIRST — and Atlas's layers sit wherever the style was when they were added: measured on the preview, the
       name layer at index 37 with eleven basemap symbol layers (city, country, water, river…) above it, so the basemap's «Paris» took
       the place of Atlas's own «Gare du Nord» and the name vanished. `text-optional` was never the cause. liftLabels() puts the layer
       back on top of the labels each time the style changes; two Atlas names that collide still resolve as before (no allow-overlap). */
    function addNameLayer(g, before) {
      const font = ['literal', ['Noto Sans Regular']];
      let sub = 11;
      try { if (window.IntMapLabelScale && window.IntMapLabelScale.sub) sub = window.IntMapLabelScale.sub(0.9); } catch (_) { sub = 11; }
      g.layers.add({ id: 'atl-compose-t', type: 'symbol', source: SRC, filter: ['==', ['get', 't'], 'pt'], minzoom: 3,
        layout: { 'text-field': ['get', 'name'], 'text-font': font, 'text-size': sub, 'text-variable-anchor': ['top', 'bottom', 'right', 'left'], 'text-radial-offset': 0.95, 'text-justify': 'auto', 'text-padding': 3 },
        paint: { 'text-color': '#ffffff', 'text-opacity': ['coalesce', ['get', 'op'], 1], 'text-halo-color': 'rgba(0,0,0,0.42)', 'text-halo-width': 1, 'text-halo-blur': 1.2 } }, before);
    }
    function liftLabels() {
      if (!GE) return false;
      try {
        const g = GE();
        if (!g.layers.has('atl-compose-t') || !g.scene || typeof g.scene.getStyle !== 'function') return false;
        const st = g.scene.getStyle(); const ids = st && st.layers ? st.layers : null;
        if (!ids) return false;
        const at = ids.findIndex((l) => l.id === 'atl-compose-t');
        if (!ids.some((l, i) => i > at && l.type === 'symbol' && String(l.id).indexOf('atl-') !== 0)) return false;   /* already above every other label */
        /* (atlas-controls-receipts) the rebuilt layer keeps the visibility the old one had: rebuilding it visible put the names back on a map whose figure a switch had turned off */
        const vis = (ids[at] && ids[at].layout && ids[at].layout.visibility) || 'visible';
        g.layers.remove('atl-compose-t');
        addNameLayer(g, anchorBefore(g));
        if (vis === 'none') { try { g.layers.setLayout('atl-compose-t', 'visibility', 'none'); } catch (_) { /* stays visible */ } }
        try { /* the number goes back with it, just under the name: both are placed before any basemap label */
          if (g.layers.has('atl-compose-n')) { const spec = g.scene.getStyle().layers.find((l) => l.id === 'atl-compose-n'); if (spec) { g.layers.remove('atl-compose-n'); g.layers.add(spec, 'atl-compose-t'); } }
        } catch (_) { /* the number stays where it was */ }
        return true;
      } catch (_) { return false; }
    }

    /* ── Style the reader (or Atlas) changed after the figure was drawn. Keyed by the item's id, so it outlives the redraw a revision does. ── */
    const styleOv = Object.create(null);
    const ovOf = (id) => styleOv[id] || null;
    let shapeSeq = 0, relSeq = 0;
    const shapeId = (sh) => (sh.id || (sh.id = 'shape_' + (++shapeSeq) + '_' + sh.item));
    const relId = (rel) => (rel.id || (rel.id = 'rel_' + (++relSeq) + '_' + rel.fromN + '_' + rel.toN));

    /* Markers that would sit on top of each other are fanned out on a small ring — in what is DRAWN only; the record keeps its true coordinates.
       The distance that counts is in pixels, so it is asked of the camera and redone when the zoom settles. */
    function spreadOf(recs) {
      const out = Object.create(null);
      let z = null;
      try { z = GE ? GE().camera.getZoom() : null; } catch (_) { z = null; }
      if (z == null || !isFinite(z) || recs.length < 2) return out;
      const pxPerDeg = 512 * Math.pow(2, z) / 360, MIN = 15;
      const placed = [];
      recs.forEach((r) => {
        const x = r.lng * pxPerDeg, y = -r.lat * pxPerDeg;
        const near = placed.filter((p) => Math.hypot(p.x - x, p.y - y) < MIN);
        if (!near.length) { placed.push({ x, y, id: r.id }); return; }
        const k = near.length, ang = k * 2.399963, rad = MIN * 0.62 * Math.sqrt(k + 1);
        const nx = x + Math.cos(ang) * rad, ny = y + Math.sin(ang) * rad;
        out[r.id] = [nx / pxPerDeg, -ny / pxPerDeg];
        placed.push({ x: nx, y: ny, id: r.id });
      });
      return out;
    }

    function features() {
      const out = [];
      const hovRec = hoverId ? records.find((x) => x.id === hoverId) : null;
      shapes.forEach((sh) => {
        const o = ovOf(shapeId(sh)); const col = (o && o.color) || sh.color;
        if (o && o.hidden) return;
        out.push({ type: 'Feature', id: out.length, geometry: sh.geometry,
          properties: { t: 'shape', g: sh.want, id: shapeId(sh), name: sh.name, basis: sh.basis, method: sh.method, source: sh.source, target: sh.target, author: sh.author, sourceId: sh.sourceId, sourceVersion: sh.sourceVersion, transformation: sh.transformation, createdAt:sh.createdAt, turnId: sh.turnId, ...sh.range, ref: sh.reference ? 1 : 0, asOf: sh.asOf || '', color: col,
            fc: soften(col, 0.55, 0), lc: soften(col, 0.7, 0.06), op: o && o.op != null ? o.op : null, fop: o && o.op != null ? fillFromAlpha(o.op) : (sh.filled ? fillFromAlpha(1) : null), w: o && o.w != null ? o.w : null,
            hov: hovRec && hovRec.item === sh.item ? 1 : 0 } });
      });
      const spread = spreadOf(records);
      records.forEach((r) => {
        const o = ovOf(r.id); const p = spread[r.id] || [r.lng, r.lat];
        if (o && o.hidden) return;
        out.push({ type: 'Feature', id: out.length, geometry: { type: 'Point', coordinates: p },
          properties: { t: 'pt', id: r.id, n: String(r.n), name: r.display || r.name, kind: r.kind, role: r.role, color: (o && o.color) || r.color, op: o && o.op != null ? o.op : null, hl: (hoverId && hoverId === r.id) ? 1 : 0 } });
      });
      relations.forEach((rel) => {
        const o = ovOf(relId(rel)); const col = (o && o.color) || rel.color;
        out.push({ type: 'Feature', id: out.length, geometry: rel.geo,
          properties: { t: 'rel', id: relId(rel), from: rel.from, to: rel.to, type: rel.type, label: rel.label, color: col, lc: soften(col, 0.8, 0.04), w: o && o.w != null ? o.w : Math.min(rel.w, 2.4), op: o && o.op != null ? o.op : null, dash: rel.dash ? 1 : 0, arrow: rel.arrow ? 1 : 0,
            basis: rel.basis, ...rel.provenance, ...rel.range, ...rel.routeFacts, sea: rel.sea.checked ? (rel.sea.onSea ? 'sea' : 'land') : 'unchecked' } });
      });
      return { type: 'FeatureCollection', features: out };
    }

    /* ── The figures as OBJECTS: what the universal object list (js/map-tools.js) and Atlas's `object` capability read and edit.
       One entry per marker, per real shape and per relation, under the id each carries on the map; colour, width and opacity are the
       same three things the Objects panel offers for a reader's own drawings, and the redraw happens here, in the painter that owns the data. ── */
    function areaKm2(geom) {
      try {
        const ring = (r) => { let t = 0; for (let i = 0, n = r.length; i < n - 1; i++) { const p = r[i], q = r[i + 1]; t += (q[0] - p[0]) * Math.PI / 180 * (2 + Math.sin(p[1] * Math.PI / 180) + Math.sin(q[1] * Math.PI / 180)); } return Math.abs(t * 6371.0088 * 6371.0088 / 2); };
        const poly = (c) => c.reduce((acc, r, i) => acc + (i === 0 ? ring(r) : -ring(r)), 0);
        if (!geom) return null;
        if (geom.type === 'Polygon') return poly(geom.coordinates);
        if (geom.type === 'MultiPolygon') return geom.coordinates.reduce((acc, c) => acc + poly(c), 0);
      } catch (_) { /* no area */ }
      return null;
    }
    /* (atlas-entity-cards) ONE FIGURE OFF, by the card under the answer, the Objects panel or Atlas. Kept here with the figure's other style, so the
       redraw (paint) leaves it out — hiding a layer would take every place with it, and a feature-state would not survive the source being rebuilt. */
    function setHidden(id, hidden) { const o = styleOv[id] || (styleOv[id] = {}); o.hidden = !!hidden; return paint(); }
    function isHidden(id) { const o = styleOv[id]; return !!(o && o.hidden); }
    /* a card's figures, whoever paints them: this file's own, and the shading the highlight painter drew for it */
    function setFigsHidden(ids, hidden) {
      const own = [], other = [];
      (ids || []).forEach((id) => { if (/^(hl|poly):/.test(id)) other.push(id); else own.push(id); });
      own.forEach((id) => { const o = styleOv[id] || (styleOv[id] = {}); o.hidden = !!hidden; });
      if (own.length) paint();
      if (other.length && hlHide) { try { hlHide(other, !!hidden); } catch (_) { /* that painter is gone */ } }
    }
    function figHidden(id) { if (/^(hl|poly):/.test(id)) { try { return typeof deps.highlightHidden === 'function' ? !!deps.highlightHidden(id) : false; } catch (_) { return false; } } return isHidden(id); }
    function setStyle(id, patch) {
      const o = styleOv[id] || (styleOv[id] = {});
      if (patch.color != null) o.color = String(patch.color);
      if (patch.width != null && isFinite(+patch.width)) o.w = Math.max(0.3, Math.min(24, +patch.width));
      if (patch.opacity != null && isFinite(+patch.opacity)) o.op = Math.max(0, Math.min(1, +patch.opacity));
      return paint();
    }
    /* remove ONE figure — the one the object list names. A place takes with it the links that end at it (a link with a missing end is not a drawing of anything);
       its real shape, its other places and the rest of the map stay. The whole map goes only through clear(). */
    function removeOne(id) {
      id = String(id);
      const n0 = records.length + shapes.length + relations.length;
      records = records.filter((r) => r.id !== id);
      shapes = shapes.filter((sh) => shapeId(sh) !== id);
      relations = relations.filter((rel) => relId(rel) !== id && rel.from !== id && rel.to !== id);
      if (hoverId === id) hoverId = '';
      delete styleOv[id];
      const gone = records.length + shapes.length + relations.length !== n0;
      if (gone) paint();
      return gone;
    }
    function objects() {
      const out = [];
      shapes.forEach((sh) => {
        const id = shapeId(sh), o = ovOf(id) || {}, area = sh.want === 'area';
        out.push({ id, kind: 'shape', geom: area ? 'area' : 'line', name: sh.name, provenance: shapePub(sh), color: o.color || sh.color, width: o.w != null ? o.w : (area ? 1.2 : 2.2), alpha: o.op != null ? o.op : (area ? alphaFromFill(BASE_OPACITY.area) : (sh.basis === 'derived' || sh.reference ? BASE_OPACITY.dashedShape : BASE_OPACITY.line)),
          areaKm2: area ? areaKm2(sh.geometry) : null, geometry: sh.geometry, src: [SRC], hidden: isHidden(id), toggleHide: () => setHidden(id, !isHidden(id)),
          setColor: (c) => setStyle(id, { color: c }), setWidth: (w) => setStyle(id, { width: w }), setOpacity: (v) => setStyle(id, { opacity: v }) });
      });
      records.forEach((r) => {
        const o = ovOf(r.id) || {};
        out.push({ id: r.id, kind: 'place', geom: 'point', name: r.n + ' ' + (r.display || r.name), hidden: isHidden(r.id), toggleHide: () => setHidden(r.id, !isHidden(r.id)), color: o.color || r.color, width: null, alpha: o.op != null ? o.op : BASE_OPACITY.point, center: [r.lng, r.lat], src: [SRC],
          setColor: (c) => setStyle(r.id, { color: c }), setOpacity: (v) => setStyle(r.id, { opacity: v }) });
      });
      relations.forEach((rel) => {
        const id = relId(rel), o = ovOf(id) || {};
        out.push({ id, kind: 'link', geom: 'line', name: (rel.fromName || '') + ' → ' + (rel.toName || '') + (rel.label ? ' · ' + rel.label : ''), color: o.color || rel.color, width: o.w != null ? o.w : Math.min(rel.w, 2.4), alpha: o.op != null ? o.op : (rel.dash ? BASE_OPACITY.dashedLink : BASE_OPACITY.link), geometry: rel.geo, provenance:rel.provenance, src: [SRC],
          setColor: (c) => setStyle(id, { color: c }), setWidth: (w) => setStyle(id, { width: w }), setOpacity: (v) => setStyle(id, { opacity: v }) });
      });
      return out;
    }

    function paint() {
      if (!ensureLayers()) return false;
      try { GE().layers.setSourceData(SRC, features()); liftLabels(); return true; } catch (_) { return false; }
    }

    function sourceLinesOnMap() {
      try {
        const layers = GE().layers;
        return new Map((layers.sourceData(SRC)?.features || []).filter((f) => f.properties?.t === 'rel' &&
          layers.isVisible?.(f.properties.dash === 1 ? 'atl-compose-dash' : 'atl-compose-line') !== false).map((f) => [f.properties.id, f]));
      } catch (_) { return new Map(); }
    }

    function sourceLineMatches(rel, feature) {
      if (!feature || !Object.entries(rel.routeFacts).every(([k, v]) => v == null || feature.properties[k] === v)) return false;
      const actual = lineParts(feature.geometry), expected = lineParts(rel.geo);
      return feature.geometry.type === rel.geo.type && actual?.length === expected.length && expected.every((part, i) =>
        part.length === actual[i].length && part.every((point, j) => point[0] === actual[i][j][0] && point[1] === actual[i][j][1]));
    }

    /* ⚠ THE STYLE IS NOT ALWAYS THERE YET. Measured on the preview: a compose dispatched in the first
       seconds after boot found every `addSource` / `addLayer` refused with «Style is not done
       loading», so three placed markers reported `ok:false` and nothing was drawn. An engine that
       cannot answer `getStyle()` is one to wait for — briefly, and only when there is one to ask. */
    function styleReady() {
      if (!GE) return true;
      let g = null;
      try { g = GE(); } catch (_) { return true; }
      if (!g || !g.scene || typeof g.scene.getStyle !== 'function') return true;   /* nothing to wait for (the node checks, a bare adapter) */
      try { const st = g.scene.getStyle(); return !!(st && Array.isArray(st.layers)); } catch (_) { return false; }
    }
    async function awaitStyle(ms) {
      const until = now() + Math.max(0, ms || 0);
      while (!styleReady()) {
        if (now() >= until) return false;
        await new Promise((res) => setTimeout(res, 200));
      }
      return true;
    }

    /** clear() — a new conversation, a reset, or a «clear the map». */
    function clear() {
      records = []; relations = []; shapes = []; hoverId = '';
      Object.keys(styleOv).forEach((k) => { delete styleOv[k]; });
      try { clearFlash(); hideTip(); } catch (_) { /* nothing shown */ }
      try { if (GE && GE().layers.hasSource(SRC)) GE().layers.setSourceData(SRC, { type: 'FeatureCollection', features: [] }); } catch (_) { /* no renderer */ }
    }

    /* (atlas-observer-undo) the one source every compose layer reads is claimed with the renderer under
       the effect key map.compose declares — the verdict and the undo ask the renderer about it by that key */
    try { if (GE) GE().render.claim(SRC, 'map.compose', { clear }); } catch (_) { /* no renderer */ }

    function setVisible(v) {
      try { LAYERS.forEach((id) => { if (GE().layers.has(id)) GE().layers.setVisible(id, !!v); }); } catch (_) { /* no renderer */ }
    }
    function isVisible() {
      try { return LAYERS.some((id) => GE().layers.has(id) && GE().layers.getLayout(id, 'visibility') !== 'none'); } catch (_) { return false; }
    }

    /* ── Resolution: ledger → geocoder, with a clock. Never a guess. ──────────────────────────── */
    function withTimeout(p, ms) {
      let tm = null;
      const clock = new Promise((res) => { tm = setTimeout(() => res(undefined), ms); });
      return Promise.race([Promise.resolve(p), clock]).finally(() => { try { clearTimeout(tm); } catch (_) { /* fired */ } });
    }

    function countryConflict(expected, code, name) {
      if (!expected || typeof deps.countryCode !== 'function') return false;
      const want = deps.countryCode(expected);
      const got = deps.countryCode(code || name);
      return !!(want && got && want !== got);
    }

    function observedIdentity(point) {
      let code = point.countryCode;
      if (!code && deps.countryCodeAt) code = deps.countryCodeAt(+point.lng, +point.lat);
      const iso = code && deps.countryInfo?.(code)?.a2;
      return { ...point, countryCode: iso || code || '' };
    }

    function fromLedger(it) {
      if (!ledger) return null;
      let e = null;
      try {
        const id = str(it.stableId || it.geoId || it.id, 80);
        const criteria = { kind: it.kind, countryName: it.country, countryCode: it.countryCode, parent: it.parent };
        if (id) e = ledger.resolve(id, criteria);
        /* (text-to-era-map) an explicit `as` is Atlas saying which place the label means NOW — the ledger's memory of the
           bare label (measured: 「草加」 filed as a neighbourhood 50 km off) must not answer in its place */
        /* ⚠ ONLY THE FIRST SPELLING asks the ledger. The bare label's memory answering here would stand in front of the
           gazetteer's answer for `as` — the 「草加」 case above. The label is a later rung of queries(), not of this. */
        const key = spellings(it)[0];
        if (!e && key && typeof ledger.all === 'function') {
          const matches = ledger.all({}).filter((entry) =>
            placeFits(criteria, entry)
            && [entry.name, entry.canonicalName, ...(entry.aliases || [])].some((v) => norm(v) === norm(key)));
          if (matches.length > 1) return { ambiguous: matches.map((x) => ({
            stableId:x.stableId, name:x.name, kind:x.kind, country:x.countryName || x.countryCode, parent:x.parent, lng:x.lng, lat:x.lat
          })) };
        }
        if (!e && key) e = ledger.resolve(key, criteria);
      } catch (_) { e = null; }
      return (e && e.lng != null && e.lat != null && !countryConflict(it.country, e.countryCode, e.countryName)) ? e : null;
    }

    /* ⚠⚠ (#R551) THE SPELLINGS THIS ITEM IS ASKED UNDER — ONE RULE, TWO RUNGS.
       (#R489) the country is appended only when it is not already there (「Kotovsk, Russia, Russia」
       returns 0), and (#R515) the bare name is the SECOND try, not the only one — 「Strait of Hormuz,
       Iran」 returns nothing because a strait is not IN a country, while 「Strait of Hormuz」 resolves
       at once. The web rung used to re-derive the question from `tried[0]`, which does not exist when
       the clock ran out before a single query was sent: a timed-out 「君津製鉄所」 went to the verifier
       as 「君津製鉄所」 with the country stripped off — a DIFFERENT question from the one that failed.
       One function, so the two rungs cannot drift. */
    /* ⚠ (atlas-fewer-rounds) EVERY SPELLING ATLAS GAVE IS ASKED BEFORE «not_found». `as` used to REPLACE `name`: measured on
       production 2026-11-24, five items sent as {name:"Nangal", as:"サトレジ川側（ナンガル）"} were looked up ONLY under the
       `as` text, all five came back not_found, and the turn spent a whole model round re-sending the same map without
       `as` — where every one of them resolved. `as` still goes first (text-to-era-map: it is the form Atlas says the
       label means NOW); the label is the next rung, not a spelling thrown away. */
    function spellings(it) {
      return [str(it.as, 120), str(it.name, 120)].filter((x, k, arr) => x && arr.indexOf(x) === k);
    }
    function queries(it) {
      const country = str(it.country, 90);
      const out = [];
      spellings(it).forEach((name) => {
        if (country && norm(name).indexOf(norm(country)) < 0) out.push(name + ', ' + country);
        out.push(name);
      });
      return out;
    }

    async function resolveOne(it, deadline) {
      const name = str(it.name, 120);
      if (!name) return { ok: false, reason: 'no_name' };
      const kind = str(it.kind, 40).toLowerCase();
      /* ⚠ A DATED MAP ASKS THE DATED RECORDS FIRST. The ledger remembers a place by TODAY's name, so with `era` it used to answer in front of the
         historical rung and a modern same-named place never reached the past-name lookup. Now the ledger is the fallback, and what it gives is
         flagged `modernRef` so the legend and the result say it is today's coordinate, not the place as it was at that instant. */
      const known = fromLedger(it);
      const fromKnown = () => known.ambiguous ? { ok:false, reason:'ambiguous', candidates:known.ambiguous } : ({ ok: true, lng: known.lng, lat: known.lat, canonical: known.canonicalName || known.name, cc: known.countryCode || '', country: known.countryName, parent: known.parent, kind: known.kind,
        provenance: known.provenance || (isArea(known.kind || kind) ? 'resolved_place_centroid' : 'geocoded_point'), bbox: known.bbox || null, source: 'ledger', stableId: known.stableId,
        ident: identOf({ ref: known.ref, qid: known.qid, names: known.names, stable: known.source === 'admin1-index' ? known.stableId : '' }),
        modernRef: !!era && known.provenance !== 'historical_record' });
      if (known && !era) return fromKnown();
      /* (text-to-era-map) the historical rung: the spelling in the text first, then the form Atlas gave in `as`.
         ⚠ TWO PLACES UNDER ONE NAME ARE NOT RESOLVED BY THE GAZETTEER EITHER: with no `country` to tell them apart the
         item is `ambiguous` and the candidates go back to Atlas — today's gazetteer would only pick one of them silently. */
      if (era && typeof histResolve === 'function') {
        let hist = null;
        for (const nm of [name, str(it.as, 120)].filter((x, k, arr) => x && arr.indexOf(x) === k)) {
          let h = null;
          try { h = await withTimeout(histResolve(nm, era), Math.max(0, Math.min(ITEM_TIMEOUT_MS, deadline - now()))); } catch (_) { h = null; }
          if (h && h.ok && num(h.lng) != null && num(h.lat) != null && placeFits(it, observedIdentity({...h,kind:h.kind || (h.source === 'histCities' ? 'city' : '')}))) {
            return { ok: true, lng: +h.lng, lat: +h.lat, canonical: str(h.name, 120) || nm, cc: '', provenance: 'historical_record', bbox: null,
              source: str(h.source, 20) || 'histRecord', histNote: str(h.note, 200), identifiedAs: nm !== name ? nm : '' };
          }
          if (h && h.reason === 'ambiguous' && !hist) hist = h;
        }
        if (known) return fromKnown();
        if (hist && !str(it.country)) return { ok: false, reason: 'ambiguous', candidates: (hist.candidates || []).slice(0, 6) };
      } else if (known) return fromKnown();
      if (typeof geocode !== 'function') return { ok: false, reason: 'no_geocoder' };
      const left = deadline - now();
      if (left <= 0) return { ok: false, reason: 'timeout', tried: queries(it) };
      const tries = queries(it);
      let g = null;
      /* (#R515) the spellings that were actually asked for. A `not_found` is a fact about THE NAME, and
         the model is the only party that can supply a different one — so it is told which it has spent. */
      for (const q of tries) {
        const remain = deadline - now();
        if (remain <= 0) return { ok: false, reason: 'timeout', tried: tries.slice() };
        try { g = await withTimeout(geocode(q, { disambiguate: true, kind, country:it.country, countryCode:it.countryCode, parent:it.parent }), Math.min(ITEM_TIMEOUT_MS, remain)); } catch (_) { g = null; }
        if (g?.ambiguous) {
          const candidates = g.ambiguous.filter((x) => !countryConflict(it.country, x.country));
          if (candidates.length > 1) return { ok: false, reason: 'ambiguous', candidates };
          g = candidates[0] || null;
        }
        if (g === undefined) return { ok: false, reason: 'timeout', tried: tries.slice() };
        if (g && num(g.lng) != null && num(g.lat) != null) {
          const code = g.countryCode || (deps.countryCodeAt && deps.countryCodeAt(+g.lng, +g.lat));
          if (!countryConflict(it.country, code, g.country)) break;
        }
        g = null;
      }
      if (!g) return { ok: false, reason: 'not_found', tried: tries.slice() };
      const bbox = (g.bbox && Array.isArray(g.bbox) && g.bbox.length === 2) ? [g.bbox[0][0], g.bbox[0][1], g.bbox[1][0], g.bbox[1][1]] : null;
      let cc = '';
      try { if (typeof deps.countryCodeAt === 'function') cc = str(deps.countryCodeAt(+g.lng, +g.lat), 3); } catch (_) { cc = ''; }
      return { ok: true, lng: +g.lng, lat: +g.lat, canonical: str(g.name, 120) || name, cc: g.countryCode || cc || '', stableId: g.stableId, country: g.country, parent: g.parent, kind: g.kind, identifiedAs: str(it.as, 120),
        provenance: isArea(kind) || (bbox && (bbox[2] - bbox[0] > 2 || bbox[3] - bbox[1] > 2)) ? 'resolved_place_centroid' : 'geocoded_point', bbox, source: 'geocode', ident: identOf(g) };
    }

    function fileInLedger(it, res, role) {
      if (!ledger) return '';
      try {
        const e = ledger.record({ stableId: res.stableId || undefined, name: it.name, canonicalName: res.canonical,
          kind: str(res.kind || it.kind, 40) || 'unknown', countryName: str(res.country || it.country, 80), parent: res.parent, countryCode: res.cc || undefined,
          lng: res.lng, lat: res.lat, provenance: res.provenance === 'shape_midpoint' ? 'resolved_place_centroid' : res.provenance, bbox: res.bbox || undefined, role: role, source: res.source === 'ledger' ? undefined : 'compose',
          ref: res.ident && res.ident.ref, qid: res.ident && res.ident.qid, names: res.ident && res.ident.names });   /* (atlas-entity-cards) the gazetteer's identity, for the next time the place is named */
        return (e && e.stableId) || '';
      } catch (_) { return ''; }
    }

    /* ── Fills: a shaded region goes through the highlight path that already knows every border. ─ */
    /* ⚠ (#R551) THE STAMP IS THE REVISION'S, NOT THE TURN'S. js/atlas-console.js's `_hlAdd` keeps
       every fill that shares a stamp and clears when the stamp changes (#R489). A revision restates
       the whole map, so its fills must REPLACE the previous revision's — while the several fills
       WITHIN one revision still accumulate. One token per revision says both at once. */
    async function fill(it, colour, token) {
      if (typeof dispatch !== 'function') return { ok: false, reason: 'no_dispatch' };
      const kind = str(it.kind, 40).toLowerCase();
      const sub = { type: 'highlight', color: colour, interpretation: str(it.role || it.note, 120) || undefined, __paintRun: token || undefined };
      if (kind === 'country' || !kind) sub.countries = [str(it.name, 120)]; else sub.place = str(it.name, 120);
      let r = null;
      const before = hlState ? hlState() : null; const e0 = hlEpoch();
      try { r = await withTimeout(dispatch(sub), ITEM_TIMEOUT_MS * 2); } catch (_) { r = null; }
      /* (atlas-entity-cards) the figures this fill added — the painter's own ids, the difference of its state across the call (a receipt, not a name).
         ⚠ A REVISION'S FIRST FILL CLEARS THE PREVIOUS ONE'S COUNTRIES AND PAINTS ITS OWN, so the same country before and after is THIS call's paint, not
         the old one's: when the painter says a new run REPLACED them (its epoch moved), the countries held before are not the baseline. Within one run the
         later fills ADD to the earlier ones and the epoch stays — measured on production when it moved on every repaint: Japan's card held Brazil's shading. Measured on production: the
         same answer drawn twice gave the second card no shading to switch, and its switch left the country shaded. */
      let figs = [];
      if (before && hlState) { try { const after = hlState(); const base = (hlEpoch() !== e0) ? before.filter((x) => !/^hl:/.test(x)) : before; figs = after.filter((x) => base.indexOf(x) < 0); } catch (_) { figs = []; } }
      if (r === undefined) return { ok: false, reason: 'timeout' };
      return { ok: !!(r && r.ok !== false), reason: (r && r.ok === false) ? 'not_found' : '', figs };
    }

    /* ── Camera: frame everything that landed. ──────────────────────────────────────────────────── */
    /* (atlas-fewer-rounds) returns WHAT it framed — {items, bounds:[w,s,e,n]} — or null, so the result can tell Atlas what the
       camera now shows. It used to return a bare boolean nobody read: measured 2026-11-24, a turn followed a framed
       compose with map_view → look_at_map → map_view → look_at_map, four model rounds (about a minute) spent learning
       where the camera had gone. */
    function frame(recs, routes = []) {
      if (!GE || !recs.length) return null;
      try {
        const g = GE();
        if (recs.length === 1 && !routes.length) {
          const r = recs[0];
          const z = Math.min(Math.max(g.camera.getZoom(), isArea(r.kind) ? 4 : 8), isArea(r.kind) ? 6 : 11);
          g.camera.flyTo({ center: [r.lng, r.lat], zoom: z, duration: 900 });
          return { items: 1, center: [r.lng, r.lat], zoom: z };
        }
        // Split occupied longitude intervals at the seam. The complement of the largest
        // empty interval contains every point and every traversed segment of the route.
        const occupied = [];
        let s = 90, n = -90;
        function add(west, south, east, north) {
          s = Math.min(s, south); n = Math.max(n, north);
          const w = ((west + 180) % 360 + 360) % 360 - 180;
          const width = east >= west ? east - west : (east - west + 360) % 360;
          occupied.push([w, Math.min(180, w + width)]);
          if (w + width > 180) occupied.push([-180, Math.min(180, w + width - 360)]);
        }
        recs.forEach((r) => add(...(r.bbox || [r.lng, r.lat, r.lng, r.lat])));
        for (const {geo} of routes) {
          const lines = geo.type === 'LineString' ? [geo.coordinates] : geo.coordinates;
          for (const line of lines) for (let i = 1; i < line.length; i++) {
            const [a, b] = [line[i - 1], line[i]];
            const w = Math.min(a[0], b[0]), e = Math.max(a[0], b[0]);
            add(e - w > 180 ? e : w, Math.min(a[1], b[1]), e - w > 180 ? w : e, Math.max(a[1], b[1]));
          }
        }
        occupied.sort((a, b) => a[0] - b[0]);
        const start = occupied[0][0];
        let end = start, gap = 0, w = start;
        for (const [lo, hi] of occupied) {
          if (lo - end > gap) { gap = lo - end; w = lo; }
          end = Math.max(end, hi);
        }
        if (start + 360 - end >= gap) { gap = start + 360 - end; w = start; }
        const e = w + 360 - gap;
        if (!(n >= s) || e - w > 340) return null;
        const pad = Math.max(0.15, (e - w) * 0.08, (n - s) * 0.08);
        const bounds = [w - pad, Math.max(-85, s - pad), e + pad, Math.min(85, n + pad)];
        g.camera.fitBounds([[bounds[0], bounds[1]], [bounds[2], bounds[3]]], { padding: 70, maxZoom: 10, duration: 900 });
        return { items: recs.length, bounds: bounds.map((v) => Math.round(v * 100) / 100) };
      } catch (_) { return null; }
    }

    /* (text-to-era-map) where each point of a DATED map came from — the reader is owed the difference between a name the
       historical record holds at that instant, Atlas's identification of it, and today's gazetteer */
    function sourceText(r) {
      const as = r.identifiedAs ? (' → ' + r.identifiedAs) : '';
      if (r.modernRef) return L("today's coordinates, shown for reference (not the place as of " + (r.asOf || 'that date') + ')', '現代の座標を参考表示（' + (r.asOf || 'その時点') + ' の位置ではない）') + as;
      if (r.source === 'histCities') return L('historical city name', '歴史都市名') + as;
      if (r.source === 'pleiades') return L('ancient place · Pleiades', '古代の地名・Pleiades') + as;
      if (r.provenance === 'shape_midpoint') return L('distance midpoint of the line', '線に沿った距離の中点') + as;
      if (r.provenance === 'web_verified') return L('web-verified', 'ウェブで確認') + as;
      if (r.source === 'ledger') return L('placed earlier in this conversation', 'この会話で配置済み') + as;
      return (as ? L('identified by Atlas', 'Atlas の同定') + as + ' · ' : '') + L("today's gazetteer", '現代の地名辞典');
    }
    const WHY = {
      not_in_text: () => L('not in the text', '文中に無い'),
      ambiguous: () => L('several places share the name', '同名の場所が複数'),
      not_found: () => L('not found', '見つからない'),
      timeout: () => L('ran out of time', '時間切れ'),
      not_attempted: () => L('ran out of time', '時間切れ'),
    };

    /* ── Legend: the same numbers the markers carry, in the bubble. ─────────────────────────────── */
    const BASIS_TEXT = {
      schematic: () => L('schematic — not a surveyed path', '模式図（実際の経路ではない）'),
      computed: () => L('computed sea route', '計算した海路'),
      source: (x) => {
        const { shapeBasis, routeCoverage } = x.routeFacts;
        const text = shapeBasis === 'published' ? L('published route shape', '公表された経路形状')
          : approximateShape(shapeBasis) ? L('approximate route from the dataset', 'データセットの概略経路')
            : L('route geometry from the dataset', 'データセットの経路形状');
        return routeCoverage === 'partial' ? L('available segments only', '確認できた区間のみ') + ' · ' + text : text;
      },
      track: () => L('recorded track', '実航跡'),
    };
    const REL_WHY = {
      endpoint_unplaced: () => L('an end is not on the map', '端点が地図上にない'),
      same_endpoint: () => L('both ends are the same place', '両端が同じ場所'),
      via_unplaced: () => L('a via point could not be placed', '経由地を配置できなかった'),
      sea_path_failed: () => L('no sea path could be computed', '海路を計算できなかった'),
      directions_required: () => L('use Directions to compute this route', 'この経路は経路案内で計算できます'),
      route_mode_unsupported: () => L('a source line or an explicitly schematic route is needed for this transport mode', 'この交通手段には出典の線形状か模式図の明示が必要'),
      track_unavailable: () => L('no recorded track is available', '実航跡のデータがない'),
      source_selector_required: () => L('a dataset and a valid selector are needed', 'データセットと有効な選択条件が必要'),
      source_dataset_unavailable: () => L('the registered dataset is unavailable', '登録されたデータセットを読み込めなかった'),
      source_version_mismatch: () => L('the dataset version has changed', 'データセットの版が変わった'),
      source_feature_not_found: () => L('the dataset has no matching feature', 'データセットに条件に合う地物がない'),
      source_geometry_mismatch: () => L('the matched feature has no route line', '条件に合う地物に経路線がない'),
      source_ambiguous: () => L('multiple lines match the selector', '選択条件に合う線が複数ある'),
      source_mode_unverified: () => L('the source does not establish the requested transport mode', '出典から指定の交通手段を確認できない'),
      source_mode_mismatch: () => L('the source identifies a different transport mode', '出典の交通手段が指定と異なる'),
      source_endpoints_mismatch: () => L('the line starts or ends at a different place', '線の出発地か目的地が指定と異なる'),
      source_via_mismatch: () => L('the line does not pass through the waypoints in order', '線が指定された順序で経由地を通らない'),
      source_render_unobserved: () => L('the line is ready but could not be read back from the map', '線形状を取得済みですが地図上で確認できませんでした'),
    };
    const SHAPE_TEXT = {
      real: (x) => L('real outline', '実際の形') + (x.source ? ' — ' + x.source : ''),
      derived: (x) => L('approximate — built by IntMap', '近似（IntMap が作成）') + (x.method ? ' · ' + x.method : ''),
    };
    const SHAPE_WHY = {
      not_found: () => L('no feature with this name', 'この名前の地物が無い'),
      kind_mismatch: () => L('the name exists, but not as this kind of shape', '名前はあるが、この種類の形ではない'),
      only_extent: () => L('only a bounding box is known', '範囲の矩形しか分からない'),
      ambiguous: () => L('several features share the name', '同名の地物が複数'),
      elsewhere: () => L('only found in another country', '別の国にしか見つからない'),
      no_geometry: () => L('no geometry', '図形なし'),
      timeout: () => L('ran out of time', '時間切れ'),
      unavailable: () => L('not available here', 'ここでは取得できない'),
    };
    /* (atlas-entity-cards) the figures of one call as places: js/atlas-entity-cards.js joins a marker, its outline and its shading — and two items that are
       one place by identifier — into one card, named from the source's labels in the reader's language. Each marker is renamed to its card's name. */
    function cardsOf(recs, shp, fills) {
      const cards = groupEntities({ records: recs, shapes: (shp || []).map((s) => Object.assign(s, { id: shapeId(s) })), fills: fills || [], tag: langTag() });
      cards.forEach((c) => { recs.forEach((r) => { if (c.recIds.indexOf(r.id) >= 0) r.display = c.name; }); });
      return cards;
    }
    const shapeTextOf = (x) => SHAPE_TEXT[x.basis](x) + (x.reference ? ' · ' + L('the current outline, shown for reference — not the ' + x.asOf + ' boundary', '現代の輪郭を参考表示（' + x.asOf + ' の境界ではない）') : '');
    function cardsMarkup(cards, dated) {
      return cardsHtml(cards, { esc, L, tag: langTag(), hidden: figHidden, shapeText: shapeTextOf, sourceText: dated ? sourceText : null });
    }
    /* ⚠ (atlas-entity-cards) THE PLACES ARE LISTED ONCE. The markers, every outline again (「· 実際の形 — OpenStreetMap」) and every shaded area again
       (「塗り分け: …」) were three lists of the same places; they are now the cards. What stays as lines of its own is what is NOT a place on the map: the
       links between places, and what could not be drawn. A shading's colour is its place's colour, so there is no separate key to read. */
    function legendHtml(title, cards, rels, unplaced, dated, relFailed, shpMiss) {
      const html = globalThis.IntMapSafe.markup;
      const heading = str(title, 120) || L('Places on the map', '地図上の場所', 'Orte auf der Karte', 'Места на карте', 'Lugares en el mapa');
      const cardList = cards.length ? cardsMarkup(cards, dated) : '';
      const relations = rels.length ? html`<div class="atl-cmp-rels">${rels.map((x) => {
        const from = html`<span class="atl-geo-n" data-geo="${x.from}" role="button" tabindex="0" style="background:${x.color}">${x.fromN}</span>`;
        const to = html`<span class="atl-geo-n" data-geo="${x.to}" role="button" tabindex="0" style="background:${x.color}">${x.toN}</span>`;
        const label = x.label ? html`<span class="atl-cmp-rl">${x.label}</span>` : '';
        const via = x.via.length ? ' · ' + L('via', '経由') + ' ' + x.via.join(' → ') : '';
        const distance = x.km ? ' · ' + Math.round(x.km).toLocaleString() + ' km' : '';
        const crossing = x.sea.checked && !x.sea.onSea ? ' · ' + L('crosses land', '陸上を横切る') : '';
        return html`<span class="atl-cmp-rel">${from}<span class="atl-cmp-arr">${x.arrow ? '→' : '—'}</span>${to}${label}<span class="atl-cmp-rl">${BASIS_TEXT[x.basis](x)}${via}${distance}${crossing}${x.basis === 'source' ? sourceCredit(x.routeFacts) : ''}</span></span>`;
      })}</div>` : '';
      const missed = (rows, list, label) => rows?.length ? html`<div class="atl-cmp-un">${label()}: ${rows.map(list).join(', ')}</div>` : '';
      const missingLinks = missed(relFailed, (x) => x.from + ' → ' + x.to + (REL_WHY[x.reason] ? ' (' + REL_WHY[x.reason]() + ')' : ''),
        () => L('Links not drawn', '描けなかった線'));
      const missingShapes = missed(shpMiss, (x) => x.name + (SHAPE_WHY[x.reason] ? ' (' + SHAPE_WHY[x.reason]() + ')' : ''),
        () => L('Shapes not drawn', '描けなかった形'));
      const missingPlaces = missed(unplaced, (u) => u.name + (dated && WHY[u.reason] ? ' (' + WHY[u.reason]() + ')' : ''),
        () => L('Could not be placed', '配置できなかった場所', 'Nicht platzierbar', 'Не удалось разместить', 'No se pudo ubicar'));
      return html`<div class="atl-cmp"><div class="atl-cmp-h">${heading}</div>${cardList}${relations}${missingLinks}${missingShapes}${missingPlaces}</div>`;
    }

    function sourceCredit(facts) {
      const html = globalThis.IntMapSafe.markup;
      const href = globalThis.IntMapSafe.url(facts.sourceUrl), title = facts.sourceTitle || facts.sourceId;
      const details = [facts.sourceLicence, facts.sourceUpdated].filter(Boolean).map((text) => ' · ' + text);
      return html` · ${href ? html`<a href="${href}" target="_blank" rel="noopener noreferrer">${title}</a>` : title}${details}`;
    }

    /**
     * run(a, ctx) -> legacy dispatch result {ok, html, meta, exec}
     *
     * a.items[]      {name, country?, kind?, stableId?, role?, color?, fill?}   the places, in the order to number them
     * a.relations[]  {from, to, type?, label?, color?, mode?, basis?, via?, source?} from/to = item name, 1-based number, or stableId.
     *                basis = 'schematic' | 'computed' | 'source' | 'track'; via[] = names passed through in order.
     *                source = {dataset, featureId?, properties?, version?, maxOffsetM?} in the registered GIS dataset.
     * a.title?       the legend's heading
     * a.camera?      'fit' (default) | 'keep'
     */
    async function run(a, ctx) {
      a = a || {}; ctx = ctx || {};
      const askedItems = (Array.isArray(a.items) ? a.items : []).filter((x) => x && str(x.name));
      const askedRels = (Array.isArray(a.relations) ? a.relations : []).filter((x) => x && (x.from != null) && (x.to != null));
      const items = askedItems.slice(0, MAX_ITEMS);
      const wantRels = askedRels.slice(0, MAX_RELATIONS);
      /* (atlas-completion) a via that is not one of the items is resolved like one — ledger, gazetteer, the web pass — but is
         not numbered: it is a point the line passes, not a place the explanation is about */
      const itemKey = Object.create(null);
      askedItems.slice(0, MAX_ITEMS).forEach((x) => { itemKey[norm(x.name)] = 1; if (x.as) itemKey[norm(x.as)] = 1; });
      const viaOf = (v) => (v && typeof v === 'object') ? { name: str(v.name, 120), country: str(v.country, 90), kind: str(v.kind, 40) } : { name: str(v, 120), country: '', kind: '' };
      const viaItems = [], viaIndex = Object.create(null);
      wantRels.forEach((x) => (Array.isArray(x.via) ? x.via : (x.via != null ? [x.via] : [])).forEach((v) => {
        if (typeof v === 'number' || /^\d+$/.test(str(v))) return;
        const it = viaOf(v); const k = norm(it.name);
        if (!k || itemKey[k] || viaIndex[k] != null) return;
        viaIndex[k] = viaItems.length; viaItems.push(it);
      }));
      /* ⚠ (#R551) WHAT DID NOT FIT IS REPORTED, NOT DROPPED. `.slice(0, MAX_ITEMS)` used to be the
         whole of it: a 25-item explanation lost its 25th place with nothing said to Atlas and
         nothing shown to the reader, which is the same defect as claiming a success that did not
         happen. The cap stays (the gazetteer's rate floor is real); the silence does not. */
      const overflow = askedItems.slice(MAX_ITEMS).map((x) => ({ name: str(x.name, 120), reason: 'over_item_limit' }));
      if (!items.length) {
        return { ok: false, html: '', meta: { code: 'PLACE_NOT_FOUND', category: 'input', retryable: false, produced: [] },
          exec: { status: 'failed', reason: 'no_items', message: 'compose needs at least one item with a name.' } };
      }
      const composeId = 'c' + (++seq);
      /* (text-to-era-map) the instant the names are read at — a line js/where-when.js parses, or the reading itself */
      era = (a.era && (typeof a.era === 'object' || str(a.era))) ? a.era : null;
      eraAsOf = !era ? '' : (typeof era === 'object' ? (era.y != null ? String(era.y) : str(era.label || era.text, 40)) : str(era, 40));
      const deadline = now() + PASS_BUDGET_MS;
      /* ⚠⚠⚠ (#R551) WHICH MAP THIS IS A REVISION OF — from the EXECUTION CONTEXT, not the arguments.
         The turn id arrives as the third argument js/atlas-executor.js hands every capability and
         js/atlas-capabilities.js's legacy adapter forwards; `a.__paintRun` is the older stamp, kept
         for the direct-dispatch door that has no executor above it. ⚠ IT USED TO ARRIVE AS NEITHER:
         runActions stamped `__paintRun` on the action and then built the executor's arguments with
         `k.slice(0,2)!=='__'`, stripping the stamp it had just written — so `prun` was ALWAYS null on
         the live path, and the 「additive within one turn」 branch below had never once run in
         production. A compose with no turn to belong to is its own artifact, which is what a bare
         dispatch (and the node checks) should get. */
      const turnKey = str((ctx && ctx.turnId) || a.__paintRun || '', 80);
      const artifactId = turnKey ? ('map:' + turnKey) : ('map:solo' + (++soloSeq));
      if (artifact.id !== artifactId) artifact = { id: artifactId, revision: 0 };
      const revision = ++artifact.revision;
      const paintToken = artifactId + '#r' + revision;
      /* a revision restates the whole map (see `artifact` above) */
      records = []; relations = []; shapes = [];
      const placed = [], unplaced = [], fills = [], shapeMiss = [];

      /* ── pass 1: the ledger and the gazetteer, in order (each is cached or one bounded request) ── */
      const resolved = [];
      const all = items.concat(viaItems);
      for (let i = 0; i < all.length; i++) {
        /* ⚠ (#R551) the clock can run out mid-list; the names behind it were never asked. Saying so
           is what lets pass 2 pick them up — and what stops the reader being told they do not exist. */
        resolved[i] = (now() >= deadline) ? { ok: false, reason: 'not_attempted' } : await resolveOne(all[i], deadline);
      }

      /* ── pass 2: every name the gazetteer could not place goes to Atlas and the live web AT ONCE ──
         ⚠ ONE QUESTION CARRYING THE WHOLE LIST — not one per name. Six misses are one verification's
         wait and one call inside the reader's already-paid turn. A name that was never in OSM
         (「宇部港」) is exactly the case the reader asked about, and dropping it is not a better answer
         than misplacing it — only an honester one. */
      if (typeof verifyPlaces === 'function' && VERIFY_BUDGET_MS > 0) {
        const misses = [], asked = [];
        for (let i = 0; i < resolved.length; i++) {
          /* ⚠⚠ (#R551) EVERY RECOVERABLE MISS, NOT ONLY `not_found`. This line read
             `!== 'not_found'`, so the names the gazetteer never got to — the whole back half of a
             long list — skipped the one rung that could still place them and went straight to the
             reader as 「配置できなかった」. The call carries the entire list either way. */
          if (resolved[i].ok || !RECOVERABLE[resolved[i].reason]) continue;
          misses.push(i);
          asked.push((resolved[i].tried && resolved[i].tried[0]) || queries(all[i])[0]);
        }
        if (misses.length) {
          let found = null;
          try { found = await withTimeout(verifyPlaces(asked.slice(), VERIFY_BUDGET_MS), VERIFY_BUDGET_MS + 1000); } catch (_) { found = null; }
          const get = (q) => { try { return (found && typeof found.get === 'function') ? found.get(q) : (found ? found[q] : null); } catch (_) { return null; } };
          misses.forEach((i, k) => {
            const it = all[i];
            const gv = get(asked[k]);
            if (!verifyStrong(gv) || num(gv.lng) == null || num(gv.lat) == null) {
              /* the reason it FIRST failed is kept — 「時間が足りなかった」 and 「そんな名前は無い」 are
                 different facts about the world, and Atlas repairs them differently. */
              resolved[i] = { ok: false, reason: resolved[i].reason, tried: resolved[i].tried, verified: false };
              return;
            }
            let cc = '';
            try { if (typeof deps.countryCodeAt === 'function') cc = str(deps.countryCodeAt(+gv.lng, +gv.lat), 3); } catch (_) { cc = ''; }
            if (!placeFits(it, observedIdentity(gv)) || countryConflict(it.country, cc, gv.country)) return;
            resolved[i] = { ok: true, country: gv.country, kind: gv.kind, lng: +gv.lng, lat: +gv.lat, canonical: str(it.name, 120), cc,
              provenance: 'web_verified', bbox: null, source: 'web_verify', confidence: gv.confidence,
              altNames: Array.isArray(gv.altNames) ? gv.altNames.slice(0, 6).map((x) => str(x, 120)).filter(Boolean) : [] };
          });
        }
      }

      /* ── pass 3: the records, IN ITEM ORDER — the numbering is the order Atlas listed them ── */
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const role = str(it.role || it.note, 120);
        const colour = colourOf(it.color, placed.length);
        const wantFill = it.fill === true || String(it.style || '').toLowerCase() === 'fill';
        let res = resolved[i];   /* (atlas-entity-cards) the fill comes after the outline is known — see «A SHADED ITEM IS SHADED ONCE» below */
        /* (atlas-real-shapes) WHAT THE READER IS TO SEE OF THIS ITEM. `shape:"area"|"line"` asks for its real geometry; a point
           is still placed for the number. A shape IntMap cannot obtain is reported by name under `shapesUnresolved` and is
           NOT drawn — and nothing is drawn in its place: joining nearby places with lines is not the shape of anything. */
        const want = shapeOf(it);
        if (want) {
          let sh = null;
          if (typeof resolveShape === 'function' && now() < deadline + ITEM_TIMEOUT_MS) {
            try { sh = await withTimeout(resolveShape(str(it.name, 120), want, { country: str(it.country, 90), era: eraAsOf || undefined }), ITEM_TIMEOUT_MS * 2); } catch (_) { sh = null; }
          }
          if (sh && sh.ok && sh.geometry) {
            shapes.push({ name: str(it.name, 120),
              ident: datedIdent(identOf(sh)), filled: wantFill && want === 'area',   /* (atlas-entity-cards) shaded by its own outline: the highlight painter is not asked to draw the same polygon a second time */
              target: str(sh.target || it.name, 120), want, geometry: sh.geometry, range:geometryRange(sh.geometry), basis: sh.basis || 'unstated', method: str(sh.method, 40),
              source: str(sh.source, 120), sourceId: sh.sourceId, sourceVersion: sh.sourceVersion, transformation: sh.transformation || sh.method,
              ...mapAuthorship(ctx), createdAt:Date.now(), color: colour, item: i + 1,
              /* ⚠ every outline the shape ladders hold is a CURRENT one (OSM, IntMap country outlines). On a dated map it is shown as a reference and says so; a ladder that answers for the instant itself says `validAt` and is not demoted. */
              reference: !!eraAsOf && !(sh.validAt && String(sh.validAt) === eraAsOf), asOf: eraAsOf, validAt: sh.validAt ? String(sh.validAt) : (eraAsOf ? '' : 'present') });
            /* a name whose only answer is its shape still gets its numbered marker — at the shape, said so */
            if (!res.ok || want === 'line') {
              const c = shapeAnchor(sh.geometry);
              if (c) res = { ok:true, ...c, canonical:res.canonical||str(it.name,120), provenance:want==='line'?'shape_midpoint':'resolved_place_centroid', bbox:null, source:'shape' };
            }
          } else {
            shapeMiss.push({ name: str(it.name, 120), want, reason: (sh && sh.reason) || (typeof resolveShape === 'function' ? 'timeout' : 'unavailable'), ...(sh && sh.got ? { got: sh.got } : null), ...(sh && sh.candidates ? { candidates: sh.candidates } : null) });
          }
        }
        /* ⚠ (atlas-entity-cards) A SHADED ITEM IS SHADED ONCE. Its outline, when this call drew it, is the shading (`filled`); only an item with no outline here
           asks the highlight painter, which knows every border. Both used to happen, so the same area was painted twice and listed twice (形 and 塗り分け). */
        if (wantFill && !shapes.some((s) => s.item === i + 1 && s.filled)) {
          const f = await fill(it, colour, paintToken);
          fills.push({ name: str(it.name, 120), ok: f.ok, reason: f.reason || '', item: i + 1, figs: (f.figs || []).slice() });
        } else if (wantFill) fills.push({ name: str(it.name, 120), ok: true, reason: '', item: i + 1, figs: [], byShape: true });
        if (!res.ok) { unplaced.push({ name: str(it.name, 120), reason: res.reason, ...(res.tried ? { tried: res.tried } : null), ...(res.verified === false ? { webVerified: false } : null), ...(res.candidates ? { candidates: res.candidates } : null) }); continue; }
        const sid = fileInLedger(it, res, role);
        const rec = { id: sid || (composeId + ':' + (placed.length + 1)), n: placed.length + 1, name: str(it.name, 120), canonical: res.canonical,
          kind: str(it.kind || res.kind, 40), country: str(it.country || res.country, 90), countryCode: res.cc, parent: res.parent, role: role, note: str(it.note, 240), color: colour, lng: res.lng, lat: res.lat, provenance: res.provenance,
          bbox: res.bbox, source: res.source, histNote: res.histNote || '', identifiedAs: res.identifiedAs || '', compose: composeId, artifact: artifactId, revision: revision,
          asOf: eraAsOf, modernRef: !!eraAsOf && res.provenance !== 'historical_record' && res.source !== 'histCities' && res.source !== 'pleiades',
          item: i + 1,   /* the 1-based position in THIS call's `items` — what a numeric `from`/`to` refers to (see below) */
          spellings: [str(it.name, 120), res.canonical, str(it.as, 120)].concat(res.altNames || []).filter(Boolean),
          ident: datedIdent(countryIdent(it, res)) };
        placed.push(rec);
      }
      records = records.concat(placed);

      /* relations, against everything placed so far (an earlier compose this turn included).
         ⚠ A NUMBER IN `from`/`to` IS THE POSITION IN THE CALLER'S `items`, NOT THE MARKER NUMBER. The
         model wrote the relation knowing only its own list; the markers are numbered by what LANDED.
         Measured: with item 1 unplaced, «from: 2» resolved to marker 2 — the THIRD item — and the
         second relation reported `same_endpoint`. Names resolve by spelling as before. */
      const byKey = Object.create(null), byItem = Object.create(null);
      records.forEach((r) => { byKey[norm(r.name)] = r; byKey[norm(r.canonical)] = byKey[norm(r.canonical)] || r; byKey[r.id] = r; });
      placed.forEach((r) => { byItem[String(r.item)] = r; });
      const endpoint = (v) => {
        if (typeof v === 'number' || /^\d+$/.test(str(v))) return byItem[str(v)] || null;
        return byKey[norm(v)] || byKey[str(v)] || null;
      };
      const drawn = [], skipped = [];
      /* a via resolves to: an item placed in this compose (by name or 1-based number), a record placed earlier, or its own lookup */
      const viaPoint = (v) => {
        if (typeof v === 'number' || /^\d+$/.test(str(v))) return byItem[str(v)] || null;
        const it = viaOf(v); const hit = endpoint(it.name);
        if (hit) return hit;
        const k = viaIndex[norm(it.name)]; const r = (k != null) ? resolved[items.length + k] : null;
        return (r && r.ok) ? { lng: r.lng, lat: r.lat, bbox: r.bbox, name: it.name } : null;
      };
      for (let i = 0; i < wantRels.length; i++) {
        const x = wantRels[i];
        const A = endpoint(x.from), B = endpoint(x.to);
        const type = str(x.type, 20).toLowerCase() || 'link';
        /* (atlas-real-shapes) A ROUTE IS COMPUTED UNLESS ASKED OTHERWISE — the reader's decision 2026-11-18 (「海路計算を既定に」). A
           `route` with no basis used to be a great circle over whatever lay between, so 「ペルシャ湾から日本までの航路」 crossed
           land unless the model remembered to ask. Now it is the sea-route engine's path; a leg with no path over water is
           `sea_path_failed` and NOT drawn (never an arc in its place), and "basis":"schematic" still asks for the arc. Every
           other relation type keeps the schematic default: a flow or an influence is a claim, not a path. */
        const askedBasis = str(x.basis, 20).toLowerCase();
        const basis = BASES.includes(askedBasis) ? askedBasis : (type === 'route' ? (x.source ? 'source' : 'computed') : 'schematic');
        const mode = routeMode(x.mode) || (type === 'route' && basis !== 'source' ? 'sea' : '');
        if (!A || !B || (A === B && basis !== 'source')) { skipped.push({ from: str(x.from, 80), to: str(x.to, 80), reason: (!A || !B) ? 'endpoint_unplaced' : 'same_endpoint' }); continue; }
        const viaAsked = (Array.isArray(x.via) ? x.via : (x.via != null ? [x.via] : []));
        const vias = [], viaMissing = [];
        viaAsked.forEach((v) => { const p = viaPoint(v); if (p) vias.push(p); else viaMissing.push(str(v && typeof v === 'object' ? v.name : v, 120)); });
        const base = { from: A.name, to: B.name, basis, ...(mode && type === 'route' ? { travelMode: mode } : {}) };
        if (viaMissing.length) { skipped.push(Object.assign(base, { reason: 'via_unplaced', via: viaMissing })); continue; }
        /* ⚠ IntMap holds no recorded tracks to draw from, and a great circle labelled 「track」 would be the lie this field exists to stop */
        if (basis === 'track') { skipped.push(Object.assign(base, { reason: 'track_unavailable' })); continue; }
        const stops = [A].concat(vias, [B]);
        let coords = [], geo, sourceResult, km = null, sea;
        if (basis === 'source') {
          sourceResult = await routeFromSource(x.source, stops, mode);
          if (!sourceResult.geometry) { skipped.push({ ...base, ...sourceResult }); continue; }
          geo = sourceResult.geometry;
          sea = { checked: false, reason: 'source_geometry' };
        } else if (basis === 'computed') {
          if (mode && mode !== 'sea') {
            const next = directionsFor(mode, A.name, B.name, vias.map((v) => v.name));
            skipped.push({ ...base, reason: next ? 'directions_required' : 'route_mode_unsupported', ...(next ? { next } : {}) });
            continue;
          }
          let fail = null; km = 0;
          for (let k = 1; k < stops.length; k++) {
            const p = stops[k - 1], q = stops[k];
            let leg = null;
            try { leg = await seaPath([p.lng, p.lat], [q.lng, q.lat]); } catch (_) { leg = null; }
            if (!leg || !leg.ok || !Array.isArray(leg.coords) || leg.coords.length < 2) { fail = { leg: k, from: p.name, to: q.name, reason: (leg && leg.reason) || 'error' }; break; }
            coords = coords.length ? coords.concat(leg.coords.slice(1)) : leg.coords.slice();
            km += +leg.km || 0;
          }
          /* computed is NOT claimed for a path that was not computed: the relation fails, it does not fall back to an arc */
          if (fail) { skipped.push(Object.assign(base, { reason: 'sea_path_failed', leg: fail })); continue; }
          sea = { checked: true, onSea: true, by: 'computed' };
        } else {
          for (let k = 1; k < stops.length; k++) { const g = gcPoints(stops[k - 1], stops[k]); coords = coords.length ? coords.concat(g.slice(1)) : g; }
          if (type === 'route' && mode === 'sea') {
            let c = null;
            try { c = seaCheck(coords, stops.map((p) => [p.lng, p.lat]), ANCHOR_KM); } catch (_) { c = null; }
            sea = (c && c.ok) ? { checked: true, onSea: !!c.onSea, samples: +c.samples || 0, landSamples: +c.land || 0 } : { checked: false, reason: (c && c.reason) || 'unavailable' };
          } else sea = { checked: false, reason: type === 'route' ? 'not_a_sea_route' : 'not_a_route' };
        }
        const rel = { provenance:{...mapAuthorship(ctx),createdAt:Date.now(),target:A.name+' → '+B.name,transformation:basis}, from: A.id, to: B.id, fromN: A.n, toN: B.n, fromName: A.name, toName: B.name, type, label: str(x.label, 120), color: colourOf(x.color, placed.length + i),
          w: type === 'flow' || type === 'route' ? 3 : 2.2, dash: type === 'influence' || type === 'border' || type === 'claim', arrow: type === 'flow' || type === 'route' || type === 'supply',
          basis, via: vias.map((p) => p.name), km, sea,
          geo: geo || splitAntimeridian(coords) };
        if (type === 'route' || sourceResult) rel.routeFacts = { routeRevision: revision, travelMode: (sourceResult ? sourceResult.mode : mode) || undefined,
          fromName: A.name, toName: B.name, shapeBasis: basis, ...sourceResult?.facts };
        if (sourceResult?.unresolvedSegments.length) {
          rel.unresolvedSegments = sourceResult.unresolvedSegments;
          if (sourceResult.unverifiedVia.length) rel.unverifiedVia = sourceResult.unverifiedVia;
        }
        if (type === 'route' && (basis === 'schematic' || approximateShape(sourceResult?.facts.shapeBasis))) rel.dash = true;
        if (sourceResult) rel.retrySource = { ...x.source, version: sourceResult.facts.sourceVersion,
          ...(sourceResult.facts.sourceFeatureId != null ? { featureId: sourceResult.facts.sourceFeatureId } : {}) };
        rel.range=geometryRange(rel.geo);
        rel.replaces=str(x.replaces,120)||undefined;
        relations.push(rel); drawn.push(rel);
      }

      await awaitStyle(Math.min(6000, Math.max(0, deadline - now())));
      /* (atlas-entity-cards) the places, one card each — before painting, so the marker on the map carries the card's name (one name in both places) */
      const cards = cardsOf(placed, shapes, fills);
      const painted = paint();
      if (painted && (placed.length || drawn.length || shapes.length)) setVisible(true);
      const hasSourced = drawn.some((r) => r.basis === 'source');
      const submitted = hasSourced && painted ? sourceLinesOnMap() : new Map();
      const prepared = [];
      const displayed = drawn.filter((r) => {
        if (r.basis !== 'source' || sourceLineMatches(r, submitted.get(relId(r)))) return true;
        const facts = { ...relPub(r), retrySource: r.retrySource };
        prepared.push(facts);
        skipped.push({ ...facts, reason: 'source_render_unobserved' });
        return false;
      });
      const framed = (a.camera !== 'keep') ? frame(placed.length ? placed : records, displayed.filter((r) => r.basis === 'source')) : null;

      const anyDrawn = painted && (placed.length > 0 || displayed.length > 0 || shapes.length > 0);
      const anyFill = fills.some((f) => f.ok);
      const ok = anyDrawn || anyFill;
      /* ⚠ (#R551) WHAT WAS ASKED FOR AND IS NOT ON THE MAP — including what never fit. */
      const missing = unplaced.concat(overflow);
      const counts = { requested: askedItems.length, placed: placed.length, unplaced: missing.length,
        relationsRequested: askedRels.length, relationsDrawn: displayed.length };
      /* (atlas-real-shapes) only a map that asked for shapes carries their tally — a points-and-lines map reads as before */
      if (shapes.length + shapeMiss.length) Object.assign(counts, { shapesRequested: shapes.length + shapeMiss.length, shapesDrawn: shapes.length, shapesDerived: shapes.filter((x) => x.basis === 'derived').length, shapesUnresolved: shapeMiss.length });
      /* ⚠⚠⚠ (#R551) PARTIAL IS THE WHOLE POINT, AND IT USED TO STOP HERE. `exec.status` said
         'partial' already — but js/atlas-capabilities.js's `paint` verifier reads `meta.partial`,
         and this module never set it, so five of sixteen places came out of the kernel as
         `completed`: the compose source went 0 → 5 features, something moved, verdict passed.
         A COUNT DELTA IS NOT COMPLETENESS. `map.compose` now has a verifier of its own that reads
         these counts, and this flag is what tells every generic reader the same thing. */
      const partialRoutes = displayed.some((r) => r.routeFacts?.routeCoverage === 'partial');
      const partial = ok && (missing.length > 0 || skipped.length > 0 || shapeMiss.length > 0 || partialRoutes);
      /* (atlas-completion) per relation: what the line is and whether it stays on water — so 「a line is on the map」 and
         「the route asked about is on the map」 are separate facts in the result */
      const relOut = displayed.map(relPub);
      const exec = { status: ok ? (partial ? 'partial' : 'ok') : 'failed', compose: composeId,
        artifact: artifactId, revision: revision, counts: counts,
        placed: placed.map((r) => ({ n: r.n, id: r.id, name: r.name, provenance: r.provenance, ...(era ? { source: r.source, as: r.identifiedAs || undefined, record: r.canonical, asOf: r.asOf, validity: r.modernRef ? 'modern_reference' : 'dated_record' } : null) })),   /* (#R515) `web_verified` = no gazetteer holds this name and a live web search placed it; say where a point came from if it matters to the answer */
        /* (atlas-fewer-rounds) what the camera now shows, as IntMap set it — not a request to check it */
        view: framed ? Object.assign({ framed: framed.items === placed.length ? 'all_placed' : 'all_resolved' }, framed,
          { note: 'Camera fit requested. The settled renderer observation reports which features reached the uncovered map.' })
          : (a.camera === 'keep' ? { framed: 'kept' } : undefined),
        unplaced: missing, relationsDrawn: displayed.length, relationsSkipped: skipped, relations: relOut,
        ...(prepared.length ? { relationsPrepared: prepared } : {}), fills: fills.length ? fills : undefined,
        shapes: shapes.length ? shapes.map(shapePub) : undefined, shapesUnresolved: shapeMiss.length ? shapeMiss : undefined,
        note: missing.length ? ("The places listed under `unplaced` are NOT on the map. Say so to the reader; do not describe them as shown. `reason` says WHY, and the three are different problems: `not_found` = the gazetteer holds no feature under the spellings in `tried`, and IntMap will not stand a stranger in for a name it cannot find (#R515). `timeout` / `not_attempted` = the lookup ran out of clock, NOT evidence the place does not exist. `over_item_limit` = more than 24 items were sent and these did not fit. `webVerified:false` means the live-web check was also asked and could not ground the name.\\nTO FINISH THIS MAP, call compose_map ONE more time with the COMPLETE list of places you want shown — the ones already placed AND new spellings for the ones that failed. Re-listing a place that is already placed is FREE: it is in the ledger, so it costs no lookup and no wait. That call becomes the next REVISION of this same map (artifact `{ART}`), it REPLACES this one on the map and in your reply, and the reader sees ONE finished map instead of a draft followed by a correction. Do NOT send only the failures: a revision states the whole map, so anything you leave out disappears from it.\\nIf a different name means the same place — the municipality or ward it is in, its official or local spelling, the facility rather than the district — you may use it. BUT A TOWN IS NOT A FACTORY: if you place a works by naming the city around it, the point is an APPROXIMATE location, and you must say so in your answer rather than let the reader read it as the site itself.").replace('{ART}', artifactId) : undefined };
      if (skipped.some((x) => REL_WHY[x.reason] && x.reason !== 'endpoint_unplaced' && x.reason !== 'same_endpoint')) {
        exec.relationNote = 'The relations under `relationsSkipped` are NOT on the map. `via_unplaced` = a via point could not be resolved (its names are listed); `sea_path_failed` = basis "computed" was asked and no path over water was found for the leg shown — IntMap did NOT draw an arc in its place; `track_unavailable` = IntMap holds no recorded tracks. Say so in your answer, or call compose_map again with basis "schematic" if a representative path is what you mean.';
      }
      if (partialRoutes) exec.routeCoverageNote = 'Only the available pieces are drawn for each route marked partial. unresolvedSegments gives the ends of each gap for targeted acquisition.';
      if (skipped.some((x) => x.next)) exec.directionsNote = 'Call routing.route with the supplied next.args to compute the land route in that transport mode.';
      if (prepared.length) exec.retryNote = 'The line under relationsPrepared was already acquired and selected. Retry drawing the map with its retrySource. The registered dataset and version suffice; do not acquire the file again.';
      if (shapeMiss.length) {
        exec.shapeNote = 'The items under `shapesUnresolved` were asked as an AREA or a LINE and IntMap could NOT obtain their real geometry (`reason`: not_found = no feature with that name; kind_mismatch = the name exists but as the other kind — `got` says which; only_extent = only a bounding box exists, which is not a shape; ambiguous = several features share the name, see `candidates`; timeout). Their SHAPE IS NOT ON THE MAP. Do NOT stand relations, a schematic line or a ring of nearby places in for it — that draws a picture of something else. Say in your answer that the shape could not be drawn, and why; if another name is the same feature (its official name, its name in the local language), you may ask again with that name.';
      }
      if (eraAsOf && (shapes.some((x) => x.reference) || placed.some((r) => r.modernRef))) exec.validityNote = 'Items with validity "modern_reference" are present-day coordinates or outlines shown for reference on a map dated ' + eraAsOf + ': they are drawn dashed / labelled so the reader can tell them from dated records, and they are NOT the boundary or place as of that date. Do not describe them as the ' + eraAsOf + ' situation.';
      if (shapes.some((x) => x.basis === 'derived')) exec.shapeDerivedNote = 'Shapes with basis "derived" were BUILT by IntMap (method says how), not held by a source: they are drawn dashed and labelled approximate. Say so if the answer depends on the exact outline.';
      const html = ok ? legendHtml(a.title, cards, displayed, missing, !!era, skipped, shapeMiss) : '';
      /* ⚠⚠⚠ (#R551) `resultKey` IS WHAT STOPS THE READER SEEING THE DRAFT AND THE FINISHED MAP AT
         ONCE. js/atlas-turn-results.js identifies an operation by its ARGUMENTS unless the result
         declares an identity of its own — and a repair necessarily changes the arguments (that is
         what makes it a repair), so 「日本の主な製鉄所」 5件 and 「日本の主要製鉄所・製鉄地区」 16件 were
         two operations, both kept, stacked in one reply. They are two revisions of ONE map, and this
         is the identity that says so. `meta.artifact.revision` breaks the tie: the reply must show
         the revision the MAP is holding, which is the latest one, whatever its score. */
      const meta = { code: ok ? 'ok' : prepared.length ? 'not_rendered' : 'PLACE_NOT_FOUND', produced: ok ? ['map', 'explanation'] : [],
        resultKey: 'map.compose:' + artifactId, artifact: { id: artifactId, revision: revision },
        partial: partial || undefined, counts: counts,
        compose: { id: composeId, artifact: artifactId, revision: revision, placed: placed.map(pub), unplaced: missing, relations: displayed.length, links: relOut, relationsSkipped: skipped.map(({ from, to, reason }) => ({ from, to, reason })), fills: fills.length,
          shapes: shapes.map(shapePub), shapesUnresolved: shapeMiss } };
      if (!ok) { meta.category = prepared.length ? 'effect' : 'input'; meta.retryable = true; meta.message = prepared.length ? 'The source route is ready, but it could not be read back on the map.' : 'None of the named places could be placed.'; }
      /* every figure just drawn is a map-object under its own id (the same ids js/map-tools.js lists): the next turn can restyle or remove ONE of them */
      const objectIds = ok ? placed.map((r) => r.id).concat(shapes.map(shapeId), displayed.map(relId)) : [];
      return Object.assign({ ok, html, meta, exec }, objectIds.length ? { objectIds } : null);
    }

    /* (atlas-real-shapes) what the reader asked to SEE of an item: 'area' | 'line' | '' (a point) */
    function shapeOf(it) { const v = str(it && it.shape, 10).toLowerCase(); return (v === 'area' || v === 'line') ? v : ''; }
    /* what the result says about one drawn shape — no geometry (the map holds it; the model does not need the vertices) */
    function shapePub(x) { return { id: shapeId(x), name: x.name, target: x.target, shape: x.want, basis: x.basis, method: x.method, source: x.source,
      sourceId: x.sourceId, sourceVersion: x.sourceVersion, transformation: x.transformation, author: x.author, createdAt:x.createdAt, turnId: x.turnId, item: x.item, validity: x.reference ? 'modern_reference' : (x.asOf ? 'dated_record' : 'current'), ...(x.asOf ? { asOf: x.asOf } : null), bbox: refs.bboxOf(x.geometry), ...x.range }; }
    /* what the result says about one drawn relation */
    function relPub(r) { return { id: relId(r), replaces: r.replaces, ...r.provenance, ...r.range, ...r.routeFacts, from: r.fromName, to: r.toName, fromId: r.from, toId: r.to, fromN: r.fromN, toN: r.toN, type: r.type, label: r.label, basis: r.basis, via: r.via.slice(),
      ...(r.unresolvedSegments && { unresolvedSegments:r.unresolvedSegments, unverifiedVia:r.unverifiedVia }),
      km: r.km != null ? Math.round(r.km) : null, sea: Object.assign({}, r.sea) }; }
    /* what the bubble is allowed to keep about a record — no functions, no engine handles */
    function pub(r) { return { id: r.id, n: r.n, name: r.name, canonical: r.canonical, kind: r.kind, country: r.country, countryCode: r.countryCode, parent: r.parent, item: r.item, representation: 'point', bbox: r.bbox || null, note: r.note || '', role: r.role, color: r.color, lng: r.lng, lat: r.lat, ...(r.asOf ? { asOf: r.asOf, validity: r.modernRef ? 'modern_reference' : 'dated_record', source: r.source } : null), spellings: r.spellings.slice() }; }

    /**
     * recordsFor(results) — the compose records carried by a set of dispatch results (the bubble's
     * `__atlResults`), so the prose link reads the records that THIS reply drew, not a global.
     */
    function recordsFor(results) {
      const out = [];
      (Array.isArray(results) ? results : []).forEach((r) => {
        const c = r && r.meta && r.meta.compose;
        if (c && Array.isArray(c.placed)) c.placed.forEach((p) => { if (p && p.id && !out.some((o) => o.id === p.id)) out.push(p); });
      });
      return out;
    }

    /**
     * linkProse(html, recs) -> html
     *
     * Wraps the FIRST occurrence of each placed record's spelling in the reply's text nodes with a
     * numbered reference, so the paragraph and the marker share a number. Text nodes only: never
     * inside a tag, an attribute, a link, code or a heading id. The spellings are the ones the model
     * itself wrote in `items` (plus the canonical name), so the prose it writes next matches.
     */
    const CIRCLED_CH = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳';   /* ① … ⑳ — numerals, the way a writer numbers a list */
    const CIRCLED = { indexOf: (n) => (Number.isInteger(n) && n >= 1 && n <= 20) ? n - 1 : -1 };
    const RE_CLAUSE_EDGE = /[、。，．,.;；:：!?！？()（）\n]/;
    const RE_RUN_END = /[\p{Script=Han}\p{Script=Katakana}ー]/u, RE_RUN = /^[\p{Script=Han}\p{Script=Katakana}ー]+/u;
    function referenceQualifiers(r) {
      const values = [r.country, r.countryCode, r.parent];
      const code = deps.countryCode && deps.countryCode(r.countryCode || r.country);
      const info = code && deps.countryInfo && deps.countryInfo(code);
      if (info) {
        values.push(code, info.nameEn, info.nameJp, info.a2);
        if (info.a2) for (const lang of ['en', 'ja']) {
          try { values.push(new Intl.DisplayNames([lang], { type: 'region', style: 'short' }).of(info.a2)); } catch (_) { /* source names still apply */ }
        }
      }
      return values.filter(Boolean).map((v) => esc(String(v)).toLowerCase());
    }
    function linkProse(html, recs) {
      const markup = globalThis.IntMapSafe.markup;
      const typed = globalThis.IntMapSafe.isMarkup(html);
      const source = typed ? html : String(html || '');
      if (!String(source) || !Array.isArray(recs) || !recs.length) return source;
      const parts = markup.parts(source);
      const closing = markup`</span>`, output = [];
      const done = Object.create(null);
      const SKIP = /^<(a|code|pre|sup|script|style)\b/i, UNSKIP = /^<\/(a|code|pre|sup|script|style)\s*>/i;
      let depth = 0;
      const cands = [];
      const names = new Map();
      for (const r of recs) for (const s of (r.spellings || [r.name])) {
        const e = esc(str(s, 120));
        if (e.length < 2) continue;
        const c = { id: r.id, n: r.n, color: r.color, s: e, k: e.toLowerCase(), record: r };
        if (!names.has(c.k)) names.set(c.k, new Map());
        names.get(c.k).set(c.id, c);
        cands.push(c);
      }

      cands.sort((x, y) => y.s.length - x.s.length);
      let cursor = 0;
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        const part = source.slice(cursor, cursor + p.length);
        cursor += p.length;
        const outputIndex = output.push(part) - 1;
        if (!p) continue;
        if (i % 2) { if (SKIP.test(p)) depth++; else if (UNSKIP.test(p)) depth = Math.max(0, depth - 1); continue; }
        if (depth > 0) continue;
        /* ⚠ MATCHES ARE FOUND ON THE ORIGINAL TEXT AND ASSEMBLED AFTERWARDS. Rewriting the string as
           each match lands would put the record id (`data-geo="city:JP:tokyo"`) into the text the
           next candidate searches — and «Tokyoite» taught the first draft that the FIRST occurrence
           is not always the one to take: a word boundary refused must move on to the next one. */
        const lower = p.toLowerCase();
        const taken = [];   /* Ranges of the original text, with their new badges; one per record. */
        const free = (s, e) => taken.every((t) => e <= t[0] || s >= t[1]);
        for (const c of cands) {
          if (done[c.id]) continue;
          /* (atlas-answer-panel) TWO THINGS THE PROSE ALREADY SAYS ABOUT A NAME, READ BEFORE A BADGE IS ADDED.
             ① THE MODEL NUMBERS ITS OWN MENTIONS («①ウィーン»). Drawing the badge after it as well says the number twice, so a mention the
                model already numbered with THIS record's number is taken together with its numeral and drawn as one badge; and such a
                mention is preferred over an earlier plain one, because it is the one the paragraph is built around.
             ② A NAME IS NOT ALWAYS A WHOLE WORD. Japanese and Chinese have no spaces: «スヴァウキ» inside «スヴァウキ回廊» is half a
                phrase, and a badge after it splits the phrase. The mention is widened over the run of ideographs / katakana it
                continues into — the script says where the word goes on, no list of words does. */
          const mark = c.n != null ? CIRCLED.indexOf(c.n) : -1;
          let from = 0, at = -1, best = null;
          while ((at = lower.indexOf(c.k, from)) >= 0) {
            from = at + 1;
            /* a Latin spelling must not be matched inside another word */
            const before = at > 0 ? p.charAt(at - 1) : ' ', after = p.charAt(at + c.s.length) || ' ';
            if (/[A-Za-z0-9]/.test(c.s.charAt(0)) && /[A-Za-z0-9]/.test(before)) continue;
            if (/[A-Za-z0-9]/.test(c.s.charAt(c.s.length - 1)) && /[A-Za-z0-9]/.test(after)) continue;
            let s0 = at, e0 = at + c.s.length;
            /* the numeral heads the CLAUSE the name is in («⑥ロシア領カリーニングラード州»): looked for back to the clause's edge, not only in the one character before */
            let q = -1, otherNumber = false;
            if (mark >= 0) { for (let k = at - 1; k >= 0 && at - k <= 16; k--) {
              const ch = p.charAt(k);
              if (CIRCLED_CH.includes(ch)) { if (ch === CIRCLED_CH.charAt(mark)) q = k; else otherNumber = true; break; }
              if (RE_CLAUSE_EDGE.test(ch)) break;
            } }
            const numbered = q >= 0;
            const group = names.get(c.k);
            if (otherNumber && group.size > 1) continue;
            if (!numbered && group.size > 1) {
              // Only a qualifier adjacent to THIS mention assigns it to a record.
              // A bare shared name leaves all candidates available for later mentions.
              const left = lower.slice(0, at).replace(/[（(\s・の]+$/u, '');
              const right = lower.slice(e0).replace(/^[\s,(（、・]+/u, '');
              const identifies = (candidate) => (candidate.qualifiers ||= referenceQualifiers(candidate.record)).some((v) => {
                const after = right.charAt(v.length), before = left.charAt(left.length - v.length - 1);
                return (right.startsWith(v) && !(/[a-z0-9]/i.test(v.slice(-1)) && /[a-z0-9]/i.test(after)))
                  || (left.endsWith(v) && !(/[a-z0-9]/i.test(v[0]) && /[a-z0-9]/i.test(before)));
              });
              const qualified = [...group.values()].filter(identifies);
              if (qualified.length !== 1 || qualified[0].id !== c.id) continue;
            }
            if (numbered) s0 = q;
            if (RE_RUN_END.test(p.slice(e0 - 1, e0))) { const m = RE_RUN.exec(p.slice(e0)); if (m) e0 += m[0].length; }
            if (!free(s0, e0)) continue;
            if (!best || (numbered && !best.numbered)) best = { s0, e0, numbered };
            if (numbered) break;
            if (mark < 0) break;
          }
          if (best) {
            const opening = markup`<span class="atl-geo-ref" data-geo="${c.id}" role="button" tabindex="0">`;
            const label = part.slice(best.s0, best.e0);
            const body = best.numbered ? label.replace(CIRCLED_CH.charAt(mark), () => '') : label;
            const badge = c.n != null ? markup`<span class="atl-geo-n" style="background:${c.color}">${c.n}</span>` : '';
            taken.push([best.s0, best.e0, opening, body, badge]);
            done[c.id] = 1;
          }
        }
        if (!taken.length) continue;
        taken.sort((x, y) => x[0] - y[0]);
        const chunks = []; let pos = 0;
        taken.forEach(([start, end, opening, body, badge]) => {
          chunks.push(part.slice(pos, start), opening, body, badge, closing);
          pos = end;
        });
        chunks.push(part.slice(pos));
        output[outputIndex] = typed ? markup`${chunks}` : chunks.join('');
      }
      return typed ? markup`${output}` : output.join('');
    }

    /**
     * refsFor(results, el) -> ref[]
     *
     * The geographic objects THIS reply is about (js/atlas-geo-refs.js): what `map.compose` placed, the shapes it drew, and what the
     * conversation's ledger resolved during the turn. The list is kept on the bubble and only ever grows, so a past reply still
     * knows its coordinates after later turns have touched the same ledger entries and after `records` has been cleared.
     */
    function refsFor(results, el) {
      const prev = (el && el.__atlGeoRefs) || [];
      let turn = el ? el.__atlGeoTurn : null;
      if (turn == null) {
        try { turn = (ledger && typeof ledger.turn === 'function') ? ledger.turn() : null; } catch (_) { turn = null; }
        if (el && turn != null) el.__atlGeoTurn = turn;
      }
      const list = refs.build(results, { turn, prev });
      if (el) el.__atlGeoRefs = list;
      return list;
    }
    /* where a click finds an object: the bubble's own refs first (a past reply), then what is drawn now */
    function refOf(el, id) {
      const own = el && el.__atlGeoRefs && el.__atlGeoRefs.find((x) => x.id === id);
      if (own) return own;
      const r = records.find((x) => x.id === id);
      return r ? Object.assign({ extent: refs.extentOf(r.kind, ''), placed: true, spellings: r.spellings }, r) : null;
    }

    /* ── What a click does: the camera goes there and the object is lit for a moment. NO marker is added — the highlight is
       its own source, removed again, so the map holds what the answer put there and nothing a click left behind. ── */
    const FLASH = 'atl-geo-flash-src';
    const geomCache = Object.create(null);
    let flashTimer = null, flashBeat = null;
    function anchorBefore(g) { return ['user-pin-shadow', 'user-pin-dot'].find((id) => { try { return !!g.layers.has(id); } catch (_) { return false; } }); }
    function ensureFlash(g) {
      if (!g.layers.hasSource(FLASH)) g.layers.addSource(FLASH, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      if (g.layers.has('atl-flash-f')) return;
      const before = anchorBefore(g);
      g.layers.add({ id: 'atl-flash-f', type: 'fill', source: FLASH, filter: ['==', ['get', 'g'], 'area'], paint: { 'fill-color': ['get', 'color'], 'fill-opacity': ['*', 0.22, ['get', 'a']] } }, before);
      g.layers.add({ id: 'atl-flash-l', type: 'line', source: FLASH, filter: ['in', ['get', 'g'], ['literal', ['area', 'line', 'box']]],
        layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 4, 'line-opacity': ['get', 'a'] } }, before);
      g.layers.add({ id: 'atl-flash-p', type: 'circle', source: FLASH, filter: ['==', ['get', 'g'], 'pt'],
        paint: { 'circle-radius': 22, 'circle-color': ['get', 'color'], 'circle-opacity': ['*', 0.2, ['get', 'a']], 'circle-stroke-color': ['get', 'color'], 'circle-stroke-width': 3, 'circle-stroke-opacity': ['get', 'a'] } }, before);
    }
    function clearFlash() {
      try { if (flashTimer) clearTimeout(flashTimer); if (flashBeat) clearTimeout(flashBeat); } catch (_) { /* timers */ }
      flashTimer = flashBeat = null;
      try { if (GE && GE().layers.hasSource(FLASH)) GE().layers.setSourceData(FLASH, { type: 'FeatureCollection', features: [] }); } catch (_) { /* no renderer */ }
    }
    function flashFeatures(ref, geom, a) {
      const color = str(ref.color, 40) || '#0a84ff';
      const out = [];
      if (geom && geom.type) out.push({ type: 'Feature', geometry: geom, properties: { g: /Polygon/.test(geom.type) ? 'area' : 'line', color, a } });
      else if (ref.bbox) {
        const [w, s, e, n] = ref.bbox;
        out.push({ type: 'Feature', geometry: { type: 'LineString', coordinates: [[w, s], [e, s], [e, n], [w, n], [w, s]] }, properties: { g: 'box', color, a } });
      } else out.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [ref.lng, ref.lat] }, properties: { g: 'pt', color, a } });
      return { type: 'FeatureCollection', features: out };
    }
    function showFlash(ref, geom) {
      clearFlash();
      try {
        const g = GE(); ensureFlash(g);
        let beat = 0;
        const draw = () => { try { g.layers.setSourceData(FLASH, flashFeatures(ref, geom, (beat++ % 2) ? 0.45 : 1)); } catch (_) { /* renderer swapped */ } };
        const tick = () => { draw(); flashBeat = setTimeout(tick, 420); };   /* a chain of timeouts, not an interval: clearFlash() ends it */
        tick();
        flashTimer = setTimeout(clearFlash, 2600);
      } catch (_) { /* no renderer */ }
    }
    /**
     * reveal(ref) -> Promise<boolean>
     * Moves the camera to the object and lights it. A spot is centred; a river, a border, a region is FRAMED WHOLE — its geometry
     * is taken from what is drawn now, else asked for (the same resolver `shape` uses), else its bounding box is used.
     */
    async function reveal(ref) {
      if (!ref) return false;
      let g = null;
      try { g = GE(); } catch (_) { return false; }
      if (!g || !g.camera || g.render?.available?.() === false) return false;
      const key = ref.id + '|' + ref.extent;
      let geom = ref.geometry || geomCache[key] || null;
      if (!geom) { const sh = shapes.find((x) => norm(x.name) === norm(ref.name)); if (sh) geom = sh.geometry; }
      if (!geom && ref.extent !== 'point' && typeof resolveShape === 'function') {
        try {
          const sh = await withTimeout(resolveShape(str(ref.name, 120), ref.extent, { country: str(ref.country, 90) }), 8000);
          if (sh && sh.ok && sh.geometry) { geom = sh.geometry; geomCache[key] = geom; }
        } catch (_) { geom = null; }
      }
      if (g.render?.available?.() === false) return false;
      const bb = geom ? refs.bboxOf(geom) : null;
      const v = refs.view(bb ? Object.assign({}, ref, { bbox: bb }) : ref, g.camera.getZoom());
      if (!v) return false;
      try {
        if (v.kind === 'bounds') g.camera.fitBounds(v.bounds, { padding: 70, maxZoom: 10, duration: 800 });
        else g.camera.flyTo({ center: v.center, zoom: v.zoom, duration: 700 });
      } catch (_) { return false; }
      showFlash(ref, geom);
      return true;
    }

    /* ── The two-way link. Bubble → map: click a name, the camera goes there and the object lights; hover it, a placed
       marker gets a ring. Map → bubble: hover a marker, every mention lights; click it, the first mention scrolls into view. ── */
    function focus(id) {
      hoverId = str(id, 120);
      if (records.length) paint();
      try {
        document.querySelectorAll('.atl-geo-on').forEach((el) => el.classList.remove('atl-geo-on'));
        if (hoverId) document.querySelectorAll('[data-geo="' + hoverId.replace(/"/g, '') + '"]').forEach((el) => el.classList.add('atl-geo-on'));
      } catch (_) { /* no DOM */ }
    }
    /* (atlas-entity-cards) a card's switches read their state back from the painters after every press — the card never says ON about a figure that is off */
    function syncCard(card, hidden=figHidden) {
      if (!card || !card.querySelectorAll) return;
      const canUse = GE()?.render?.available?.() !== false;
      const off = (b) => { const f = String(b.getAttribute('data-figs') || '').split(' ').filter(Boolean); return f.length > 0 && f.every(hidden); };
      card.querySelectorAll('.atl-ent-el,.atl-ent-sw').forEach((b) => {
        const hidden = off(b), on = canUse && !hidden, toggle = b.classList.contains('atl-ent-sw');
        b.disabled = !canUse;
        b.classList.toggle('on', on); b.setAttribute(toggle ? 'aria-checked' : 'aria-pressed', String(on));
        if (toggle) card.classList.toggle('off', hidden);
      });
    }
    function bindSwitches(el, {hidden=figHidden, setHidden:set=setFigsHidden}={}) {
      el.querySelectorAll('.atl-ent-el,.atl-ent-sw').forEach((b) => {
        if (b.__atlEntBound || !b.classList || !(b.classList.contains('atl-ent-el') || b.classList.contains('atl-ent-sw'))) return; b.__atlEntBound = true;   /* only the card's own switches — never a reference link the same container holds */
        b.addEventListener('click', (ev) => {
          try { ev.stopPropagation(); ev.preventDefault(); } catch (_) { /* not an Event */ }
          if (GE()?.render?.available?.() === false || b.hasAttribute('aria-busy')) return;
          const figs = String(b.getAttribute('data-figs') || '').split(' ').filter(Boolean);
          if (!figs.length) return;
          const wasOn = !figs.every(hidden);
          const applied=set(figs, wasOn);
          if (typeof applied?.then==='function') {
            b.setAttribute('aria-busy','true');
            const settled=()=>{ b.removeAttribute('aria-busy'); syncCard(b.closest('.atl-ent'),hidden); };
            applied.then(settled,settled);
          } else syncCard(b.closest('.atl-ent'),hidden);
        });
        b.addEventListener('keydown', (ev) => { if (ev && (ev.key === 'Enter' || ev.key === ' ')) { try { ev.stopPropagation(); } catch (_) { /* not an Event */ } } });
      });
    }
    function bind(el, cardControls) {
      if (!el || !el.querySelectorAll) return 0;
      let n = 0;
      el.querySelectorAll('[data-geo]').forEach((node) => {
        node.setAttribute('aria-disabled', String(GE()?.render?.available?.() === false));
        if (node.__atlGeoBound) return;
        node.__atlGeoBound = true; n++;
        const id = node.getAttribute('data-geo');
        node.addEventListener('mouseenter', () => focus(id));
        node.addEventListener('mouseleave', () => focus(''));
        node.addEventListener('focus', () => focus(id));
        node.addEventListener('blur', () => focus(''));
        node.addEventListener('keydown', (ev) => { if (ev && (ev.key === 'Enter' || ev.key === ' ')) { try { ev.preventDefault(); } catch (_) { } node.click(); } });
        node.addEventListener('click', (ev) => {
          const r = refOf(el, id);
          if (!r) return;
          try { ev.preventDefault(); } catch (_) { /* not an Event */ }
          reveal(r);
        });
      });
      bindSwitches(el,cardControls);   /* the cards' switches, after the references (each binds only what it is) */
      el.querySelectorAll('.atl-ent').forEach(card=>syncCard(card,cardControls?.hidden));
      return n;
    }

    /* ── The note on a placed marker: its name and why it matters to THIS answer. Both were written by Atlas when it placed the
       item (`note`, else `role`); nothing is asked of a model on hover. Hover on a pointer, tap on a touch screen — the tap
       still scrolls the reply to the passage, as before. ── */
    let tipEl = null, tipTimer = null;
    function hideTip() {
      try { if (tipTimer) clearTimeout(tipTimer); } catch (_) { /* timer */ }
      tipTimer = null;
      try { if (tipEl && tipEl.parentNode) tipEl.parentNode.removeChild(tipEl); } catch (_) { /* gone */ }
      tipEl = null;
    }
    function showTip(g, e, id, hold) {
      const r = records.find((x) => x.id === id);
      if (!r || typeof document === 'undefined') return;
      const why = str(r.note || r.role, 240);
      let xy = null;
      try {
        const rect = g.render.canvas().getBoundingClientRect();
        if (e && e.point && isFinite(e.point.x)) xy = { x: rect.left + e.point.x, y: rect.top + e.point.y };
        else { const oe = (e && e.originalEvent) || {}; const t = (oe.changedTouches && oe.changedTouches[0]) || oe; if (isFinite(t.clientX)) xy = { x: t.clientX, y: t.clientY }; }
      } catch (_) { xy = null; }
      if (!xy) return;
      hideTip();
      const d = document.createElement('div');
      d.className = 'atl-geo-tip'; d.setAttribute('role', 'tooltip');
      d.style.cssText = 'position:fixed;z-index:calc(var(--z-toast) + 1);max-width:min(260px,80vw);pointer-events:none;padding:8px 12px;border-radius:14px;color:#fff;font:12.5px/1.45 -apple-system,system-ui,sans-serif;'
        + 'background:rgba(34,34,38,.42);-webkit-backdrop-filter:blur(22px) saturate(1.7);backdrop-filter:blur(22px) saturate(1.7);border:1px solid rgba(255,255,255,.22);box-shadow:0 8px 28px rgba(0,0,0,.28),inset 0 1px 0 rgba(255,255,255,.16);text-shadow:0 1px 2px rgba(0,0,0,.35);';
      const nm = document.createElement('div'); nm.style.cssText = 'font-weight:600;';
      nm.textContent = r.n + '  ' + r.name; d.appendChild(nm);
      if (why) { const w = document.createElement('div'); w.style.cssText = 'opacity:.85;margin-top:2px;'; w.textContent = why; d.appendChild(w); }
      document.body.appendChild(d);
      const bw = d.offsetWidth, bh = d.offsetHeight;
      const left = Math.max(8, Math.min(window.innerWidth - bw - 8, xy.x - bw / 2));
      const top = (xy.y - bh - 18 >= 8) ? (xy.y - bh - 18) : Math.min(window.innerHeight - bh - 8, xy.y + 22);
      d.style.left = left + 'px'; d.style.top = top + 'px';
      tipEl = d;
      if (hold) tipTimer = setTimeout(hideTip, 4500);
    }
    function bindMap(g) {
      if (mapBound || !g || !g.events || !g.events.onLayer) return;
      mapBound = true;
      try {
        g.events.onLayer('mousemove', 'atl-compose-c', (e) => { try { const f = e.features && e.features[0]; if (!f) return; g.render.canvas().style.cursor = 'pointer'; const id = f.properties && f.properties.id; if (id && id !== hoverId) { focus(id); showTip(g, e, id, false); } } catch (_) { /* cosmetic */ } });
        g.events.onLayer('mouseleave', 'atl-compose-c', () => { try { g.render.canvas().style.cursor = ''; } catch (_) { /* cosmetic */ } focus(''); hideTip(); });
        g.events.onLayer('click', 'atl-compose-c', (e) => { try { const f = e.features && e.features[0]; const id = f && f.properties && f.properties.id; if (!id) return;
          showTip(g, e, id, true);
          const target = document.querySelector('.atl-geo-ref[data-geo="' + String(id).replace(/"/g, '') + '"]') || document.querySelector('[data-geo="' + String(id).replace(/"/g, '') + '"]');
          if (target) { target.scrollIntoView({ block: 'center', behavior: 'smooth' }); target.classList.add('atl-geo-flash'); setTimeout(() => { try { target.classList.remove('atl-geo-flash'); } catch (_) { /* gone */ } }, 1400); } } catch (_) { /* cosmetic */ } });
        g.events.on('styledata', () => { if (records.length || relations.length) setTimeout(() => { try { paint(); } catch (_) { /* renderer swapped */ } }, 160); });
        try { g.events.on('zoomend', () => { if (records.length > 1) { try { paint(); } catch (_) { /* renderer swapped */ } } }); } catch (_) { /* an engine without zoomend: the fan-out waits for the next paint */ }
      } catch (_) { /* engine without layer events */ }
    }

    function checkpoint() {
      if (!records.length && !relations.length && !shapes.length) return null;
      const ids=[...records.map(r=>r.id),...shapes.map(shapeId),...relations.map(relId)];
      const styles=Object.fromEntries(ids.filter(id=>styleOv[id]).map(id=>[id,{...styleOv[id]}]));
      return {records,relations,shapes,seq,shapeSeq,relSeq,soloSeq,artifact:{...artifact},styles,visible:isVisible()};
    }
    function resume(saved) {
      if (!Array.isArray(saved?.records) || !Array.isArray(saved.relations) || !Array.isArray(saved.shapes)) return;
      records=saved.records; relations=saved.relations; shapes=saved.shapes;
      seq=Math.max(seq,Number(saved.seq)||0); artifact=saved.artifact || artifact;
      shapeSeq=Math.max(shapeSeq,Number(saved.shapeSeq)||0,...shapes.map(sh=>Number(/^shape_(\d+)_/.exec(sh.id || '')?.[1])||0));
      relSeq=Math.max(relSeq,Number(saved.relSeq)||0,...relations.map(rel=>Number(/^rel_(\d+)_/.exec(rel.id || '')?.[1])||0));
      soloSeq=Math.max(soloSeq,Number(saved.soloSeq)||0);
      for(const [id,style] of Object.entries(saved.styles || {})) styleOv[id]={...style};
      if (paint()) setVisible(saved.visible!==false);
    }
    const API = { SRC, LAYERS, PALETTE, setFigsHidden, figHidden, run, clear, paint, focus, bind, linkProse, recordsFor, refsFor, reveal, setVisible, isVisible, checkpoint, resume,
      records: () => records.map(pub), relations: () => relations.map((r) => ({ from: r.from, to: r.to, type: r.type, label: r.label, basis: r.basis, via: r.via.slice(), sea: Object.assign({}, r.sea) })),
      objects, removeOne, setStyle, areaKm2, soften, gcPoints, splitAntimeridian };
    try { window.IntMapAtlasCompose = API; } catch (_) { /* non-browser (the node checks) */ }
    return API;
  })();
}
