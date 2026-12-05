/* ============================================================================
 *  IntMap · THE CROSS-DATASET QUERY ENGINE — window.IntMapQuery   (#R495)
 * ----------------------------------------------------------------------------
 *  「人口100万人以上で、年間降水量500mm未満、海から200km以上、過去30日でM5以上の地震があった都市は？」
 *
 *  IntMap held every one of those facts and could not put them in one sentence. The answer it gave
 *  was a page about what somebody would have to go and check — 「候補を確定するには…各都市中心部から
 *  震央までの距離を計算し…」 — which is the program describing its own job back to the reader.
 *
 *  ⚠ THE MISSING THING WAS NOT DATA AND NOT A «CITY SEARCH». It was the JOIN. Atlas could rank
 *  countries by one World-Bank metric (`rank`), read every layer at ONE point (`layerData`), sum
 *  population inside ONE shape (`population`) and score countries by several metrics at once
 *  (`scoreMap`) — and there was no action anywhere that could put a CONDITION on one dataset beside
 *  a CONDITION on another and intersect them. Without it every multi-condition question degrades
 *  into an essay, because prose is the only thing left that can hold two datasets at once.
 *
 *  ══ WHAT THIS IS ══════════════════════════════════════════════════════════════════════════════
 *      FROM   one table of real rows          (cities, countries, earthquakes, volcanoes, facilities)
 *      WHERE  numeric / text conditions        on COLUMNS, each of which names its own source
 *      NEAR   within N km of another table     (the spatial join, with its own conditions)
 *      SPATIAL within / contains / intersects / nearer_than, against another table or a GeoJSON
 *             geometry — measured on the rows' OWN SHAPES through js/gis-geometry.js (#R732), so
 *             「その道路そのものからの距離」 is a question this can answer and not a box centre
 *      ORDER / LIMIT
 *
 *  It is a REGISTRY, not five hard-wired searches: a table is a row source plus a label, a column is
 *  a way of putting a number beside a row plus the source of that number. 「人口検索機能」「地震検索
 *  機能」を個別に作るのではなく — a new dataset becomes queryable by being registered, and every
 *  condition, join, ordering and honesty rule below applies to it the same day.
 *
 *  ══ THE PLANNER, AND WHY IT IS COST-ORDERED ═══════════════════════════════════════════════════
 *  Columns are not equally expensive. `pop` is in memory; `precipMm` is a raster this session may
 *  already have; `elevM` and `tempC` are network calls that can only be batched a hundred points at
 *  a time. So the conditions are evaluated CHEAPEST FIRST and each one narrows what the next one
 *  has to pay for: 「標高1500m以上、人口50万人以上、年間降水量300mm未満」 costs 934 rows of memory,
 *  then a raster lookup on 934, then a network elevation lookup on the ~60 that are left — not on
 *  147,924. That ordering is the whole reason this can be a real engine instead of a demo.
 *
 *  ══ THREE RULES IT DOES NOT BREAK ═════════════════════════════════════════════════════════════
 *   ① NO SILENT CAP. Per-point network lookups can be capped (`NET_CAP`), a join result is capped, a table has a
 *     row floor — and every one of those is REPORTED in the result and printed under the table.
 *     A truncated answer that looks complete is the failure this round exists to remove.
 *   ② NO COLUMN WITHOUT ITS SOURCE. Every column that appears in a result carries the dataset it
 *     came from, and rows print «—» where the value could not be obtained rather than being dropped
 *     into a silent «did not match».
 *   ③ NO INVENTED VALUE. Nothing here asks a model for a number. Every figure is read from data the
 *     app ships or from an endpoint it already uses and already attributes.
 *
 *  ⚠ IT IS A LAZY MODULE (js/lazy-modules.js, key `atlasQuery`), so neither this file, nor
 *  js/coastline.js, nor the 249 kB coastline is fetched until a query is actually run — inside the
 *  Atlas chunk, which is itself only fetched when Atlas is opened (#R224).
 * ==========================================================================*/

import { makeCoastline } from './coastline.js';
import { figure } from './country-figures.js';   /* (atlas-capability-inputs) the ONE store of a value's year and source — a country metric's source is read from it */
import { loadData } from './data-door.js';   /* (data-one-door) the shipped data/ files, one read each */
/* (safe-output-single-module) the ONE output encoder — js/safe-html.js publishes globalThis.IntMapSafe
   (window.IntMapSafe in the browser) when imported, in Node as in the app, so this file keeps no copy. */
import { IntMapSafe } from './safe-html-module.js';
import { IntMapGeoEngine } from './geo-engine.js';
import { IntMapLang } from './lang-registry.js';
import { icon } from './icons.js';   /* (icon-system) the one icon set — js/icons.js */
import { jobDataVersion } from './atlas-job-core.js';
import { readWithin } from './fetch-deadline.js';   /* (fetch-deadline-layer) the reads made without the host's fetchJSON run under the host's clock */
import { clockFor } from './proxy-fetch.js';


export function geoKernel() { try { return (typeof window !== 'undefined' && window.IntMapGisGeometry) || null; } catch (_) { return null; } }

export function atlasQuery(HOST) {
  let D = {};
  /* ⚠⚠⚠ (#R747) ONE REPLY, ONE LANGUAGE. This module read the UI language while js/atlas-console.js
     reads the language the READER WROTE IN (`_mirrorLang()`), so a single Atlas answer to a Japanese
     question arrived with 「✓ ハイライトを消去しました。」「移動先: 日本」 from one module and
     「⚠ This query names something IntMap does not have…」 from this one, on an English UI.
     MEASURED on production 2026-09-15, signed in (「日本の都道府県を人口で色分けして…」). Nothing here
     is untranslated — the two halves were simply answering different questions about who is reading.
     The composer now passes the language of the reply it is composing (`bind({lang})`), and a call
     that passes none keeps the UI language, which is right for the Data-query panel's own use. */
  const L = IntMapLang.pick(() => { try { if (D && typeof D.lang === 'function') { const l = D.lang(); if (l) return l; } } catch (_) { } return HOST.lang; });
  const LA = IntMapLang.pickArgs();
  /* the distance-to-the-sea measurement, owned here rather than published as a global: this file is
     its only reader, and both are behind js/lazy-modules.js's `atlasQuery` door */
  const COAST = makeCoastline();

  /* ⚠ THE CAPS ARE NAMED HERE AND REPORTED WHEREVER THEY BITE (rule ①). */
  const SCAN_CAP = 200000;      /* rows a table may put into the planner at all */
  const NET_CAP = 400;          /* rows a bounded per-point network column may be evaluated for */
  const BATCH = 100;            /* points per Open-Meteo request (its documented maximum) */
  const JOIN_CAP = 20000;       /* rows a join table may return */
  const OUT_CAP = 200;          /* rows a single answer may carry */
  /* (#R732) what a SPATIAL condition may spend, counted in VERTEX PAIRS rather than in rows —
     because that is the unit the cost is actually in: js/gis-geometry.js's distanceKm compares every
     position of one shape against every segment of the other, so 「1,000行」 is 1,000 cheap tests for
     a table of points and minutes of frozen main thread for a table of coastlines.
     MEASURED 2026-09-15 (node 24, the shipped module, polygon-clipping 0.15.7), worst case = two
     shapes that do NOT meet, so nothing short-circuits: 20×200 vertices over 1,000 rows → 681 ms;
     200×200 over 200 rows → 1,116 ms; 100×100 over 1,000 rows → 1,490 ms. That is 5.9 / 7.2 / 6.7
     million vertex pairs per second, so 2e7 is about three seconds of main thread at the worst rate
     of the three. ⚠ A PAIR IS CHARGED ITS WORST CASE, not what it turned out to cost: two shapes
     that overlap are answered 0 by an early intersection test and are charged as if they had been
     measured in full, because the charge has to be known before the call rather than after it.
     ⚠ The budget is REPORTED wherever it bites (rule ①) rather than quietly shortening the search.
     ⚠ Expires if distanceKm stops being a product of the two vertex counts — an index over the
     segments would change the unit, not just the number. */
  const SPATIAL_WORK_CAP = 2e7;

  const R_KM = 6371.0088;
  function distKm(aLng, aLat, bLng, bLat) {
    const f = Math.PI / 180;
    const s1 = Math.sin((bLat - aLat) * f / 2), s2 = Math.sin((bLng - aLng) * f / 2);
    const h = s1 * s1 + Math.cos(aLat * f) * Math.cos(bLat * f) * s2 * s2;
    return 2 * R_KM * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  const num = (v) => (v == null || v === '' || isNaN(+v)) ? null : +v;
  /* 「5M」「20000」「1e6」 all mean a number of people */
  function human(v) {
    if (v == null) return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    const s = String(v).trim().replace(/[, ]/g, '');
    const m = /^(-?[\d.]+)\s*([kmb万億])?$/i.exec(s);
    if (!m) return num(s);
    const n = parseFloat(m[1]); if (!isFinite(n)) return null;
    const u = (m[2] || '').toLowerCase();
    return n * (u === 'k' ? 1e3 : u === 'm' ? 1e6 : u === 'b' ? 1e9 : u === '万' ? 1e4 : u === '億' ? 1e8 : 1);
  }

  /* `human` for an INSTANT — 「2026-08-16」「2026-08-16T04:11:27.520Z」 and the millisecond epoch
     USGS publishes all mean one moment, and comparing them as text only works while they happen to
     be written the same way. ⚠ A bare date has no clock, and Date.parse reads a bare ISO date as
     UTC midnight — which is what 「8月16日以降」 means, so nothing is corrected here.
     Returns null for anything that is not a moment; the caller treats that as «this comparison was
     never made» rather than as a comparison that passed. */
  function instant(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return isFinite(v) ? v : null;   /* the row's own field: ms since epoch */
    const t = Date.parse(String(v).trim());
    return isFinite(t) ? t : null;
  }

  /* ══ THE TABLES ══════════════════════════════════════════════════════════════════════════════
     A table answers `rows(scope)` with real records. Each record is normalised to
     {id, name, lng, lat, sub} plus whatever the source carries in `raw`, so a join never has to
     know which table it is joining against. */

  let _iso2to3 = null;
  function iso2to3(a2) {
    if (!a2) return '';
    if (!_iso2to3) {
      _iso2to3 = Object.create(null);
      const cs = D.countryStats ? D.countryStats() : null;
      for (const code in (cs || {})) { const s = cs[code]; if (s && s.a2) _iso2to3[String(s.a2).toUpperCase()] = code; }
    }
    return _iso2to3[String(a2).toUpperCase()] || '';
  }

  /* ⚠⚠⚠ (#R747) A ROW THAT NAMES ITS COUNTRY IN WORDS IS NOT A ROW WITHOUT A COUNTRY. The country
     scope below compared `codes` against `r.iso2` / `r.iso3` only, and `volcanoes` rows are built
     with `iso2:''` and `country:<the GVP country NAME>` — so the scope matched nothing and said so
     with a straight face. MEASURED on production 2026-09-15, signed in, inside ONE turn:
         data.query {from:'volcanoes', in:{countries:['ID']}}                 → 0 Volcanoes
         data.query {from:'volcanoes', where:[country == 'Indonesia']}        → 101 Volcanoes
     The reader was shown a 「0 Volcanoes · No row satisfies every condition」 card for a question the
     table could answer, and Atlas spent three more calls discovering the workaround.
     [[intmap-store-refused-its-own-key]] is the same shape #R742 found in `highlight`, one reader
     over: the store knows the mapping between a country's NAME and its codes — it is the same
     `countryStats` record `iso2to3` already reads — and asking it is reading the store's own
     declaration, not guessing at a spelling. ⚠ The name is matched against the store's OWN names
     only; a row whose country name the store does not hold stays unmatched, and the note below says
     the scope could not be applied rather than reporting an empty answer as a complete one. */
  let _nameTo3 = null;
  function countryNameTo3(nm) {
    if (!nm) return '';
    if (!_nameTo3) {
      _nameTo3 = Object.create(null);
      const cs = D.countryStats ? D.countryStats() : null;
      const put = (k, code) => { const key = String(k == null ? '' : k).trim().toUpperCase(); if (key && !(key in _nameTo3)) _nameTo3[key] = code; };
      for (const code in (cs || {})) { const st = cs[code]; if (!st) continue; put(st.nameEn, code); put(code, code); if (st.a2) put(st.a2, code); }
    }
    return _nameTo3[String(nm).trim().toUpperCase()] || '';
  }
  /* every identifier a row can be asked about, read off the row itself */
  function rowCountryCodes(r) {
    const out = [];
    const a2 = String((r && r.iso2) || '').toUpperCase(); if (a2) out.push(a2);
    const a3 = String((r && r.iso3) || '').toUpperCase(); if (a3) out.push(a3);
    if (!a3) { const c = countryNameTo3((r && r.country) || ''); if (c) { out.push(c); const cs = D.countryStats ? D.countryStats() : null; const st = cs && cs[c]; if (st && st.a2) out.push(String(st.a2).toUpperCase()); } }
    else if (!a2) { const cs = D.countryStats ? D.countryStats() : null; const st = cs && cs[a3]; if (st && st.a2) out.push(String(st.a2).toUpperCase()); }
    if (!a2 && !a3) { const c2 = iso2to3(String((r && r.country) || '')); if (c2) out.push(c2); }
    return out;
  }

  /* ══ WHICH GEONAMES RECORDS ARE A CITY ═══════════════════════════════════════════════════════
     ⚠⚠⚠ (#R620) `cities` USED TO MEAN «every GeoNames record whose feature CLASS is P», and that
     is not a list of cities. MEASURED against the published cities1000: fourteen records with a
     population over a million are `PPLX` — «section of populated place» — so 「人口100万人以上の
     都市」 answered with Kowloon, New Territories, Puxi, Navi Mumbai, Pest, and 『Al Mawşil al
     Jadīdah』 (2,065,597) standing in for Mosul, which exists SEPARATELY in the same file as
     PPLA / 1,683,000. A district of a city is not a city, and neither is a place GeoNames records
     as historical, abandoned or destroyed.

     ⚠ THE RULE IS NOT A LIST OF CODES HERE. The build reads GeoNames' own `featureCodes_en.txt`,
     classifies each code BY ITS PUBLISHED DESCRIPTION («section of …» → a part, «historical /
     abandoned / destroyed» → defunct, otherwise a settlement) and ships that verdict beside the
     rows (`worldMeta().placeKinds`). So a code GeoNames adds tomorrow is classified by GeoNames'
     sentence about it, and this file never grows a spelling. A code the shipped table does not
     know is ADMITTED — the honest default, because «unclassified» is not evidence of a defect. */
  /* GeoNames' own verdict on each feature code, as the build shipped it beside the rows. Held
     here so a row can name its own record type after the table has been built. */
  let _kinds = null;
  function placeKindOf(kinds, fcode) {
    if (!kinds || !fcode) return '';
    const k = kinds[fcode];
    return (k && k.kind) ? String(k.kind) : '';
  }

  async function cityRows() {
    const G = window.IntMapGazetteer;
    if (!G || !G.warm) return { rows: [], note: null };
    const raw = await G.warm();
    const meta = G.worldMeta ? G.worldMeta() : null;
    const kinds = (meta && meta.placeKinds) || null;
    _kinds = kinds;
    const rows = [];
    let loaded = 0, notACity = 0;
    for (let i = 0; i < raw.length && rows.length < SCAN_CAP; i++) {
      const r = raw[i];
      if (!r || !isFinite(r[2]) || !isFinite(r[3])) continue;
      loaded++;
      const fcode = r[9] || '';
      const kind = placeKindOf(kinds, fcode);
      if (kind && kind !== 'settlement') { notACity++; continue; }
      /* ⚠ (#R620) THE ROW ID IS THE GEONAMES ID, not this loop's index. `c1234` meant «the 1234th
         row of whichever build happens to be loaded», so the same city had a different identity
         after every rebuild and after the phone's MOBILE_CAP cut the list. */
      rows.push({ id: r[8] ? ('geonames:' + r[8]) : ('c' + i), geonameId: r[8] || '', featureCode: fcode,
        /* ⚠ (#R620) DISPLAY NAME ≠ MATCHING SURFACE. `r[4]` is GeoNames' `asciiname`, which is a
           transliteration for machines — it is what printed 「UEruemqi」 for Ürümqi. `r[10]` is the
           name chosen for a reader (English preferred name → the canonical UTF-8 name → asciiname). */
        name: r[10] || r[4], asciiName: r[4], nameLocal: r[5],
        lng: +r[2], lat: +r[3], pop: +r[6] || 0, iso2: r[7] || '' });
    }
    /* the phone deliberately holds the head of the same list (js/gazetteer.js MOBILE_CAP) — say so
       rather than letting an answer look like it searched every place on Earth */
    const full = meta && meta.count ? meta.count : loaded;
    /* ⚠ (#R620) THE THREE COUNTS ARE DIFFERENT FACTS and were printed as one. «147,924 evaluated»
       was the size of the SOURCE LIST, which is not how many rows were offered to the conditions
       once the non-cities were removed, and not how many survived a country scope either. */
    return { rows, universe: { full, loaded, eligible: rows.length, notACity, classified: !!kinds },
      note: (full > loaded)
      ? (L('Only part of the place list is loaded in this session — the most populous places first.',
        'このセッションには地名表の一部（人口の多い順）しか読み込まれていません。',
        'In dieser Sitzung ist nur ein Teil der Ortsliste geladen — die bevölkerungsreichsten zuerst.',
        'В этой сессии загружена только часть списка мест — сначала самые населённые.',
        'En esta sesión solo hay parte de la lista de lugares — los más poblados primero.')
        + ' ' + loaded.toLocaleString() + ' / ' + full.toLocaleString()) : null };
  }

  async function countryRows() {
    if (D.ensureData) await D.ensureData();
    const cs = (D.countryStats ? D.countryStats() : null) || {};
    const rows = [];
    for (const code in cs) {
      const s = cs[code]; if (!s || s.sov === false) continue;
      const b = s.bbox;
      const lng = b ? (b[0] + b[2]) / 2 : null, lat = b ? (b[1] + b[3]) / 2 : null;
      rows.push({ id: code, name: D.countryName ? D.countryName(s) : (s.nameEn || code), lng, lat, iso2: s.a2 || '', iso3: code, stat: s });
    }
    return { rows, note: null };
  }

  /* Freeze the actual USGS time window once, including for a join that sends several requests. */
  function quakeScope(scope) {
    const q = scope || {};
    const days = Math.max(0.04, Math.min(3650, +q.sinceDays || 30));
    const now = Date.now();
    return { startTime: q.startTime || q.since || new Date(now - days * 864e5).toISOString(),
      endTime: q.endTime || q.until || new Date(now).toISOString(), minMagnitude: q.minMagnitude, maxDepthKm: q.maxDepthKm };
  }

  /* USGS FDSN accepts the same sphere as distKm when the radius is expressed in degrees. */
  async function quakeRows(scope, circle, timeWindow) {
    const q = scope || {};
    const period = timeWindow || quakeScope(q);
    const u = new URL('https://earthquake.usgs.gov/fdsnws/event/1/query');
    u.searchParams.set('format', 'geojson');
    u.searchParams.set('starttime', period.startTime);
    u.searchParams.set('endtime', period.endTime);
    if (period.minMagnitude != null) u.searchParams.set('minmagnitude', String(+period.minMagnitude));
    if (period.maxDepthKm != null) u.searchParams.set('maxdepth', String(+period.maxDepthKm));
    if (circle) {
      u.searchParams.set('longitude', String(circle.longitude));
      u.searchParams.set('latitude', String(circle.latitude));
      u.searchParams.set('maxradius', String(circle.radiusDegrees));
    } else if (q.bbox) {
      u.searchParams.set('minlongitude', String(q.bbox[0])); u.searchParams.set('minlatitude', String(q.bbox[1]));
      u.searchParams.set('maxlongitude', String(q.bbox[2])); u.searchParams.set('maxlatitude', String(q.bbox[3]));
    }
    u.searchParams.set('orderby', 'time'); u.searchParams.set('limit', String(JOIN_CAP));
    const coverage = { scope: circle || (q.bbox ? { bbox: q.bbox } : { global: true }), status: 'unavailable', returned: 0 };
    const note = {};
    let j;
    try {
      j = await (D.fetchJSON ? D.fetchJSON(u.toString(), undefined, note) : readWithin(u.toString(), clockFor(u.toString())).then((r) => JSON.parse(r.text)));
    } catch (_) { j = null; }
    if (!Array.isArray(j && j.features)) {
      coverage.reason = note.reason && note.reason !== 'ok' ? note.reason : 'invalid-or-missing-response';
      return { rows: [], window: period, coverage, unavailable: 'earthquake-catalogue-unavailable' };
    }
    const rows = [];
    for (const f of j.features) {
      const c = f && f.geometry && f.geometry.coordinates;
      if (!c || !Number.isFinite(c[0]) || !Number.isFinite(c[1])) continue;
      const p = f.properties || {}, date = new Date(p.time == null ? NaN : p.time);
      rows.push({ id: f.id, name: p.place || f.id, lng: +c[0], lat: +c[1],
        mag: num(p.mag), depthKm: num(c[2]), time: Number.isFinite(date.getTime()) ? date.toISOString() : '', url: p.url || '' });
    }
    coverage.returned = rows.length;
    if (rows.length < j.features.length) coverage.missingRecords = j.features.length - rows.length;
    const capped = j.features.length >= JOIN_CAP ? JOIN_CAP : null;
    coverage.status = capped ? 'capped' : (rows.length === j.features.length ? 'complete' : 'partial');
    return { rows, window: period, coverage, capped,
      source: 'USGS FDSN event query · ' + period.startTime + ' → ' + period.endTime };
  }

  let _volc = null;
  async function volcanoRows() {
    if (!_volc) {
      /* (data-one-door) the same read the volcano layer and the compare map get — js/data-door.js.
         `D.loadData` is the injection point a check uses to hand the engine a document (#R505: the
         engine is EVALUATED, not read); the app binds none, so the door answers. */
      const j = await (D.loadData ? D.loadData('data/volcanoes_gvp.json') : loadData('data/volcanoes_gvp.json'));
      _volc = [];
      /* ⚠⚠ THE KEYS ARE ONE LETTER LONG, AND GUESSING THEM COST A WHOLE TABLE. data/volcanoes_gvp.json
         is written short — `n` name, `c` country, `t` type, `e` elevation (m), `y` the year of the
         last known eruption, `v` the GVP volcano number. This read `p.name` / `p.elev` / `p.type`,
         which exist nowhere in the file, so every row of the `volcanoes` table came back with an
         empty name and a null elevation while the row COUNT looked right (measured on production:
         「coastKm >= 300」 answered 127 volcanoes, all of them nameless).
         ⚠ A missing VALUE is visible; a missing NAME on a row that still counts is not — which is
         why tests/atlas-query-checks.test.mjs (#R497) asserts the values and not the shape. */
      for (const f of ((j && j.features) || [])) {
        const c = f.geometry && f.geometry.coordinates; if (!c) continue;
        const p = f.properties || {};
        _volc.push({ id: String(p.v != null ? p.v : (p.n || '')), name: p.n || '', lng: +c[0], lat: +c[1],
          iso2: '', country: p.c || '', elevM: num(p.e), kind: p.t || '', lastEruption: p.y != null ? String(p.y) : '' });
      }
    }
    return { rows: _volc, note: null, source: 'Smithsonian Global Volcanism Program (data/volcanoes_gvp.json)' };
  }

  /* OpenStreetMap + Wikidata facilities, through the SAME two functions the `poi` action uses — a
     second implementation would be a second set of selectors to keep in step (#R318's whole point). */
  async function facilityRows(scope, signal) {
    const q = scope || {};
    const kind = String(q.kind || q.what || '').trim();
    if (!kind) return { rows: [], note: null, unavailable: 'facilities-needs-a-kind' };
    if (!D.overpassPOIs) return { rows: [], note: null, unavailable: 'no-facility-source' };
    /* the JOIN's own bounding box, padded by the join radius, is what keeps a global Overpass union
       from being asked for — 「半径100km以内に原発がある」 only needs the plants near the candidates */
    let areaRel = null, iso3 = null;
    let box = q.bbox ? [[q.bbox[0], q.bbox[1]], [q.bbox[2], q.bbox[3]]] : [[-180, -85], [180, 85]];
    if (q.country && D.resolveArea) {
      const a = await D.resolveArea(q.country);
      if (a) { if (a.osmRel) areaRel = a.osmRel; if (a.iso3) iso3 = a.iso3; if (a.box) box = a.box; }
    }
    let list = await D.overpassPOIs(kind, box, false, areaRel, signal);
    if (list === null) list = await D.overpassPOIs(kind, box, true, areaRel, signal);
    const bboxFallback = list === null && !!areaRel;
    if (bboxFallback) list = await D.overpassPOIs(kind, box, true, null, signal);
    const wd = D.wikidataPOIs ? await Promise.resolve(D.wikidataPOIs(kind, box, iso3, signal)).catch(() => null) : null;
    if (list === null && wd === null) return { rows: [], unavailable: 'facility-sources-unavailable' };
    const partial = list === null || wd === null || bboxFallback || !!list?._partial || !!list?._truncated;
    const source = [list && 'OpenStreetMap (ODbL)', wd && 'Wikidata (CC0)'].filter(Boolean).join(' + ');
    const all = (list || []).concat(wd || []);
    /* A row's id is the SOURCE'S id when the source gave one (an OSM element, a Wikidata item): `f3` names a position in this
       result and means a different facility on the next search. Only a record with no identifier of its own keeps the position. */
    const rows = all.map((f, i) => ({ id: f.osm ? 'osm-' + String(f.osm).replace('/', '-') : (f.wd ? 'wd-' + f.wd : 'f' + i),
      name: f.name || kind, lng: +f.lng, lat: +f.lat, kind: f.kind || kind, osm: f.osm || '', wd: f.wd || '' }));
    return { rows, note: null, capped: (list && list._truncated) ? rows.length : null,
      source, partial };
  }

  const TABLES = {
    cities: { id: 'cities', label: LA('Cities', '都市', 'Städte', 'Города', 'Ciudades'), rows: cityRows, geo: true,
      source: 'GeoNames cities1000 (CC BY 4.0) — data/gazetteer-world.json.gz' },
    countries: { id: 'countries', label: LA('Countries', '国', 'Länder', 'Страны', 'Países'), rows: countryRows, geo: false,
      source: 'Natural Earth admin-0 + World Bank / UNDP / V-Dem / SIPRI (the Countries tab record)' },
    earthquakes: { id: 'earthquakes', label: LA('Earthquakes', '地震', 'Erdbeben', 'Землетрясения', 'Terremotos'), rows: (scope) => quakeRows(scope), geo: true, live: true,
      source: 'USGS FDSN event query' },
    volcanoes: { id: 'volcanoes', label: LA('Volcanoes', '火山', 'Vulkane', 'Вулканы', 'Volcanes'), rows: volcanoRows, geo: true,
      source: 'Smithsonian Global Volcanism Program' },
    facilities: { id: 'facilities', label: LA('Facilities', '施設', 'Anlagen', 'Объекты', 'Instalaciones'), rows: facilityRows, geo: true, live: true, needsKind: true,
      source: 'OpenStreetMap (ODbL) + Wikidata (CC0)' },
  };

  /* ══ THE TABLES THE DATA FILES DECLARE ══════════════════════════════════════════════════════
     Every file under data/ that holds rows can say so itself (a `rowTables` declaration, indexed into
     js/data-tables.js by scripts/data-tables.mjs), and each declared table is a table here — asked with
     the same WHERE / NEAR / SPATIAL / ORDER as the five above, and handed on like any query result.
     ⚠ WHY (2026-11-25): the shipped power plants, ports, rail access and prefecture indicators were
     readable only through capabilities built around one question each; Atlas could not ask them
     anything else. A dataset now becomes askable by being declared where it is built — no capability,
     no edit here. The file is read through the one data door, when a query first names the table. */
  /* a segment `[field]` is the root's own value of `field` (scripts/data-tables.mjs `at` — the same rule) */
  const pathAt = (o, p) => String(p).split('.').reduce((v, k) => (v == null ? undefined : v[k.charAt(0) === '[' ? o[k.slice(1, -1)] : k]), o);
  async function shippedRows(t) {
    const doc = await (D.loadData ? D.loadData(t.file) : loadData(t.file));
    /* an ARRAY is its own rows; a plain OBJECT of objects (a record keyed by country code, id…) is its entries with the key put on
       as `$key` — the same rule as scripts/data-tables.mjs `rowsOf`, which refused a declaration that does not satisfy it */
    let list = pathAt(doc, t.rows) || [];
    if (!Array.isArray(list)) list = Object.entries(list).map(([k, v]) => Object.assign({ $key: k }, v));
    const asObj = (r) => (Array.isArray(r) && Array.isArray(t.fields)) ? Object.fromEntries(t.fields.map((k, i) => [k, r[i]])) : r;
    const vias = Object.create(null);
    const rows = list.map((raw, i) => {
      const r = asObj(raw) || {};
      const p = {};
      for (const c of t.columns) {
        let v = pathAt(r, c.from);
        if (c.via && v != null) { const arr = vias[c.via.rows] || (vias[c.via.rows] = pathAt(doc, c.via.rows) || []); v = arr[v] != null ? (c.via.field ? arr[v][c.via.field] : arr[v]) : null; }
        p[c.key] = (v === undefined || v === '') ? null : (typeof v === 'boolean' ? String(v) : v);
      }
      const lng = t.lng ? +pathAt(r, t.lng) : NaN, lat = t.lat ? +pathAt(r, t.lat) : NaN;
      return { id: t.id + ':' + (t.key && pathAt(r, t.key) != null ? pathAt(r, t.key) : i), name: String((t.name && pathAt(r, t.name)) || (t.title[0] + ' ' + (i + 1))),
        lng: isFinite(lng) ? lng : null, lat: isFinite(lat) ? lat : null, _p: p };
    });
    const src = t.source || {};
    return { rows, source: [src.publisher, src.licence].filter(Boolean).join(' — ') + ' (' + t.file + ')',
      note: (t.lng && t.lat) ? null : L('These rows have no coordinate of their own, so NEAR and SPATIAL cannot use them.', 'この表の行は座標を持たないため、NEAR と SPATIAL には使えません。') };
  }
  /* ⚠ THE INDEX IS IMPORTED ON THE FIRST QUERY (its own chunk): carrying it in this module put every declared table's
     labels into the engine's chunk (measured 2026-11-25: +19 kB against the async ceiling). One import, then cached. */
  let _shipped = null;
  function ensureShipped() {
    if (!_shipped) _shipped = import('./data-tables.js').then((m) => { foldShipped(m.DATA_TABLES || []); }, (e) => { _shipped = null; throw e; });
    return _shipped;
  }
  function foldShipped(list) {
  for (const t of list) {
    if (TABLES[t.id]) continue;   /* a built-in table keeps its name; scripts/data-tables.mjs refuses a duplicate among the files */
    TABLES[t.id] = { id: t.id, label: t.title, rows: () => shippedRows(t),
      geo: !!(t.lng && t.lat), shipped: true, decl: t, fields: t.columns.map((c) => ({ name: c.key, type: c.type })),
      source: [t.source && t.source.publisher, t.source && t.source.licence].filter(Boolean).join(' — ') + ' (' + t.file + ')' };
  }
  }
  const fieldTable = (T) => !!(T && (T.user || T.shipped));

  /* ══ (#R729) THE TABLES THE READER BROUGHT ═══════════════════════════════════════════════════
     The five above are what IntMap ships. A file the reader dropped on the map was drawn and then
     could not be ASKED anything: `from` named one of five names, and no code path could make it a
     sixth. So 「地図に載せたデータ」 and 「分析できるデータ」 were two mechanisms and the second one
     had no entrance.

     ⚠ THE DIRECTION IS A PULL, NOT A PUSH, AND THAT IS THE WHOLE DESIGN. This module is fetched on
     demand (js/lazy-modules.js `atlasQuery`), so anything that "registered itself with the query
     engine" earlier in the session would have registered with a module that did not exist yet, and
     the second registration path — the replay — would be a second place that decides what a table
     is. Instead the registry (window.IntMapData, js/gis-datasets.js) is READ at the moment a query
     runs. One rule, evaluated late, correct whenever the file arrived.

     ⚠ AND THE COLUMNS ARE THE DATASET'S OWN MEASURED FIELDS. js/gis-datasets.js already walked the
     values and said which column is a number, a date or text; re-deciding that here would be the
     same judgement in two places, and the drift would show as a column that can be compared in the
     panel and not in a query. A user column is cost 0 / origin `raw` — it IS the source record. */
  /* ⚠ (#R732) ONE WALK, TWO FACTS. The extent and the number of positions are read in the same pass
     because both are wanted about the same shape and at the same moment: the extent is what lets a
     spatial predicate REJECT a pair without measuring it, and the count is what the work budget is
     spent in (§ SPATIAL_WORK_CAP). A GeometryCollection is walked through its members. */
  function geomMeasure(g) {
    if (!g || typeof g !== 'object') return null;
    let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity, k = 0;
    (function walk(c) {
      if (!Array.isArray(c)) return;
      if (typeof c[0] === 'number') {
        if (!isFinite(c[0]) || !isFinite(c[1])) return;
        k++; if (c[0] < w) w = c[0]; if (c[0] > e) e = c[0]; if (c[1] < s) s = c[1]; if (c[1] > n) n = c[1]; return;
      }
      for (const x of c) walk(x);
    })(g.type === 'GeometryCollection' ? (g.geometries || []).map((x) => (x && (x.coordinates || (x.geometries ? [] : null))) || []) : g.coordinates);
    return (isFinite(w) && isFinite(s)) ? { bbox: [w, s, e, n], vertices: k } : null;
  }

  /* A GeoJSON GEOMETRY out of whatever the caller passed: a geometry, a Feature, or a whole
     FeatureCollection (which becomes the GeometryCollection it is — js/gis-geometry.js takes one).
     Anything else is refused by name rather than being read as an empty shape. */
  function asGeometry(x) {
    if (!x || typeof x !== 'object') return null;
    if (x.type === 'Feature') return asGeometry(x.geometry);
    if (x.type === 'FeatureCollection') {
      const gs = [].concat(x.features || []).map((f) => asGeometry(f && f.geometry)).filter(Boolean);
      return gs.length ? (gs.length === 1 ? gs[0] : { type: 'GeometryCollection', geometries: gs }) : null;
    }
    return (typeof x.type === 'string' && (x.coordinates || x.geometries)) ? x : null;
  }

  /* The rows of a dataset, in the shape every other table returns. ⚠ A row needs lng/lat for pins
     and for NEAR; a polygon has no single point, so the centre of its bounding box is used AND SAID
     SO in a note — a representative point printed without that sentence would be read as a location
     the source stated.

     ⚠⚠⚠ (#R732) AND THE SHAPE ITSELF IS CARRIED. Until this round a line or an area entered the
     query engine as that bounding-box centre and NOTHING ELSE: the geometry was walked, four
     numbers were computed, two of them were averaged and all of it was thrown away. So an area, a
     length, an overlap, a containment, 「その道路そのものからの距離」 and 「区域の境界からの距離」
     were not hard to compute here — they were IMPOSSIBLE, because the shape was gone before the
     first condition was evaluated, and the centre of a prefecture's box can sit in the sea.
     `_g` is a REFERENCE into the array js/gis-datasets.js already holds (features() exists so the
     rows are not copied; copying them here would spend that saving twice over), `_bbox` is the
     extent that was computed anyway, and `_derivedPoint` is the row SAYING OF ITSELF that its
     coordinate was derived — the note below is one sentence about the whole result, and a reader
     looking at one row could not tell from it whether THAT row's point was stated or computed. */
  const ATTRIBUTE_BATCH = 4096;
  async function* queryChunks(ds, geometry, signal) {
    if (!geometry && ds.attributeRows && Number.isInteger(ds.count)) {
      for (let from = 0; from < ds.count; from += ATTRIBUTE_BATCH) {
        signal?.throwIfAborted();
        yield ds.attributeRows(from, ATTRIBUTE_BATCH);
      }
    } else if (ds.chunksAsync) {
      yield* ds.chunksAsync();
    } else {
      yield ds.features();
    }
  }

  function needsQueryGeometry(spec) {
    const shown = [].concat(spec?.show || spec?.columns || []);
    const conditions = [].concat(spec?.where || spec?.conditions || []).filter(Boolean);
    const order = spec?.order || spec?.sort;
    return !shown.length || shown.some(isCoordinateColumn) || conditions.some((c) => isCoordinateColumn(c.col || c.column || c.field))
      || isCoordinateColumn(order?.col || order?.column || order?.by || order)
      || [spec?.spatial, spec?.near || spec?.join].some((items) => [].concat(items || []).some(Boolean));
  }

  function isCoordinateColumn(name) { return typeof name === 'string' && ['lat', 'lng'].includes(name.trim()); }

  function queryGeometry(g) {
    const point = g?.type === 'Point';
    const bounds = geomMeasure(g);
    const box = bounds?.bbox;
    return {
      lng: box ? (box[0] + box[2]) / 2 : null,
      lat: box ? (box[1] + box[3]) / 2 : null,
      _g: g, _bbox: box || null, _gv: bounds?.vertices ?? 0, _derivedPoint: !!box && !point,
    };
  }

  async function userRows(ds, version, geometry, signal) {
    const rows = [];
    let derived = 0, last = Date.now();
    for await (const feats of queryChunks(ds, geometry, signal)) {
      signal?.throwIfAborted();
      for (const feature of feats) {
        const i = rows.length;
        const f = feature || {}, g = geometry ? (f.geometry || null) : null;
        const p = f.properties || {};
        /* (atlas-result-delivery) A ROW WITH NO `name` IS NAMED BY WHAT IT CARRIES, NOT BY ITS DATASET'S TITLE AND A COUNTER. A computed table of «rank, country, population» has no
           `name` field, so every row used to be called «<title> 1», «<title> 2» … in the table the reader was shown. The first text value of the row is what names it
           (the country); only a row with no text at all falls back to the title and its place in the list. */
        const _txt = Object.keys(p).map((k) => p[k]).find((v) => typeof v === 'string' && v.trim());
        rows.push({ id: ds.id + ':' + i, name: String(p.name != null ? p.name : (p.NAME != null ? p.NAME : (_txt != null ? _txt : ds.title + ' ' + (i + 1)))),
          _index: i, _fid: f.id ?? null, _p: p, ...queryGeometry(g) });
        if (rows.at(-1)._derivedPoint) derived++;
      }
      if (Date.now() - last >= 16) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        last = Date.now();
      }
    }
    signal?.throwIfAborted();
    const prov = ds.provenance || {};
    const src = prov.kind === 'op'
      ? ('IntMap · ' + prov.op + '(' + (prov.inputs || []).join(', ') + ')')
      : (prov.licence ? (String(prov.file || ds.title) + ' — ' + prov.licence) : String(prov.file || ds.title));
    /* ⚠ (#R732) THE SENTENCE CHANGED BECAUSE THE FACT CHANGED. It used to say where such a row IS,
       full stop, which was the whole truth while the shape was discarded. Now the point is only what
       is PRINTED and PINNED, and every spatial test below is measured on the shape — so the note has
       to say both, or a reader would still believe a distance was measured from a box centre. */
    const coverage = prov.coverage || null;
    const partial = !!coverage && (coverage.continues === true || coverage.completeness === 'partial' ||
      coverage.completeness === 'sample' || ['partial', 'capped', 'unavailable', 'unknown'].includes(coverage.status));
    return { rows, source: src, partial,
      datasetSource: { id: ds.id, version, coverage, stale: ds.stale || null, inputs: prov.inputVersions || prov.inputs || null },
      universe: coverage ? { requested: coverage.requested ?? null, served: coverage.served ?? null, available: coverage.available ?? null } : null,
      note: derived ? L('Lines and areas keep their own shape here — every spatial test is measured on it. The single coordinate shown for such a row is the centre of its bounding box, and nothing is measured from that point.',
        '線・面は形状そのものを保持しており、空間的な判定はすべてその形状で測ります。表に出ている1点はその外接矩形の中心で、その点から何かを測ることはありません。',
        'Linien und Flächen behalten hier ihre eigene Geometrie — jede räumliche Prüfung wird an ihr gemessen. Die angezeigte Einzelkoordinate ist der Mittelpunkt ihres Begrenzungsrahmens, und von diesem Punkt aus wird nichts gemessen.',
        'Линии и области сохраняют здесь собственную геометрию — все пространственные проверки измеряются по ней. Показанная одиночная координата — это центр ограничивающего прямоугольника, и от этой точки ничего не измеряется.',
        'Las líneas y áreas conservan aquí su propia geometría — toda prueba espacial se mide sobre ella. La coordenada única mostrada es el centro de su rectángulo delimitador, y desde ese punto no se mide nada.') : null };
  }
  /* Fold the registry into TABLES. ⚠ Into the SAME object every existing reader indexes — a second
     lookup rule (`TABLES[x] || USER[x]`) would have to be added at each of the seven places that
     read it, and the one that was missed would be a table that answers a query and then cannot name
     itself in the method block. */
  function syncUserTables() {
    const live = Object.create(null);
    const registry = (typeof window !== 'undefined') && window.IntMapData;
    for (const ds of registry ? registry.list() : []) {
      if (ds.kind === 'raster') continue;
      const id = String(ds.id).toLowerCase();
      live[id] = true;
      const version = registry.versionOf?.(ds.id) ?? null;
      TABLES[id] = { id, label: LA(ds.title, ds.title, ds.title, ds.title, ds.title),
        rows: (_scope, signal, geometry = true) => userRows(ds, version, geometry, signal),
        geo: true, user: true, fields: ds.fields, geometryAt: ds.geometryAt,
        currentVersion: () => registry.versionOf?.(ds.id) ?? null,
        currentStale: () => ds.stale || null,
        source: (ds.provenance && ds.provenance.kind === 'op') ? 'IntMap · ' + ds.provenance.op : String((ds.provenance && ds.provenance.file) || ds.title) };
    }
    for (const k in TABLES) if (TABLES[k].user && !live[k]) delete TABLES[k];
  }

  /* ══ THE COLUMNS ═════════════════════════════════════════════════════════════════════════════
     `cost` is what orders the plan: 0 = already in the row, 1 = one shared fetch then free,
     2 = a network call per batch of rows. `ensure(rows)` fills `row.v[id]` for every row it can and
     returns what the reader has to be told about the attempt. */

  /* ⚠⚠ (#R620) `source` NAMES THE DATASET; `origin` NAMES WHAT WAS DONE TO IT. Rule ② got the
     reader as far as «this number came from CHELSA», which is not enough to check an answer: a
     figure READ OUT of a record, a raster SAMPLED at a coordinate, and a distance COMPUTED from a
     simplified coastline fail in completely different ways and carry completely different error.
     Printing all three as «— CHELSA V2.1» invites the reader to trust them equally.
       raw       the value is a field of the source record, copied
       sampled   a grid was read at this row's coordinate (the grid's resolution is the error)
       computed  measured here from published geometry (that geometry's tolerance is the error)
       network   an endpoint was asked about this row (and may have declined — see the caps)
       derived   looked up in another dataset through a key on this row (e.g. its country)
     ⚠ It is DECLARED, not guessed from `cost`: precipMm and coastKm are both cost 1 and are a
     sample and a computation respectively. */
  const ORIGINS = ['raw', 'sampled', 'computed', 'network', 'derived'];
  /* ⚠⚠⚠ (#R747) A YEAR IS NOT A QUANTITY. `fmt` below groups anything of magnitude 1000 or more,
     which is right for people, metres and dollars and wrong for the one kind of number that is a
     LABEL for a point in time. MEASURED on production 2026-09-15, signed in: the Indonesian volcano
     table shipped 「LAST KNOWN ERUPTION  2,022」 and 「1,952」 to the reader. The column stays
     `kind:'number'` on purpose — ordering and every `>=`/`<` predicate compare the number, and a
     column's kind is what those read — so only the PRINTING changes, which is exactly what `fmt`
     is for (see #R620's note above `fmt`). Any further column that carries a calendar year takes
     this formatter rather than restating the rule. */
  const fmtYear = (v) => { const n = +v; return isFinite(n) ? String(Math.round(n)) : String(v == null ? '' : v); };

  function col(id, tables, label, unit, cost, ensure, source, kind, origin, fmt) {
    const c = { id, tables, label, unit, cost, ensure, source, kind: kind || 'number', origin: origin || 'raw' };
    /* ⚠ A MISSPELLED ORIGIN MUST NOT REACH THE READER AS A BLANK. `originLabel` falls back to
       «copied from the source record» for anything it does not recognise, which would quietly
       describe a network call as a copy — so the vocabulary is closed HERE, where the column is
       built, and a typo stops the module from loading rather than printing a false sentence. */
    if (ORIGINS.indexOf(c.origin) < 0) throw new Error('atlas-query: column ' + id + ' declares an unknown origin: ' + c.origin);
    if (fmt) c.fmt = fmt;
    return c;
  }

  /* the ISO 3166-1 alpha-2 a city row carries, as the country's name in the reader's language.
     ⚠ THE VALUE STAYS THE CODE — 「country == 'CN'」 has to keep working, and a predicate that
     matched a localised name would break the moment the reader changed language. This is a
     FORMATTER: it changes what is printed, never what is compared. */
  function countryLabel(a2) {
    const raw = String(a2 == null ? '' : a2);
    if (!raw) return '';
    try {
      const code = iso2to3(raw);
      const cs = code && D.countryStats ? D.countryStats() : null;
      const s = cs ? cs[code] : null;
      if (!s) return raw;
      return (D.countryName ? D.countryName(s) : (s.nameEn || raw)) || raw;
    } catch (_) { return raw; }
  }

  const intrinsic = (id, pick) => (rows) => { for (const r of rows) r.v[id] = pick(r); return {}; };

  async function ensurePrecip(rows) {
    const P = window.IntMapPrecipAnnual;
    if (!P) return { unavailable: 'precip-module-not-loaded' };
    const ok = await P.ready();
    /* `valueAt` needs the VALUE grid, which the layer loads when it is switched on; ask for it
       without switching anything on the reader's map */
    if (P.warmValues) await P.warmValues();
    let got = 0;
    for (const r of rows) { const v = P.valueAt(r.lng, r.lat); r.v.precipMm = (v == null ? null : Math.round(v)); if (v != null) got++; }
    return ok && got ? { source: 'CHELSA V2.1 bio12, 1981–2010 (data/precip-mm.png)' } : { unavailable: 'precip-grid-unavailable' };
  }

  async function ensureCoast(rows, which) {
    const ok = await COAST.ready();
    if (!ok) return { unavailable: 'coastline-unavailable' };
    for (const r of rows) r.v[which] = Math.round(COAST.distanceKm(r.lng, r.lat, { enclosed: which === 'seaKm' }));
    const m = COAST.meta() || {};
    return { source: (m.source || 'Natural Earth 1:10m coastline') + ' · ±' + (m.toleranceKm || 2) + ' km'
      + (which === 'seaKm' && m.enclosedNames && m.enclosedNames.length ? (' · ' + m.enclosedNames.join(', ') + ' included') : '') };
  }

  /* one Open-Meteo request per BATCH points — the endpoint takes comma-separated coordinate lists,
     which is what makes a per-row network column affordable at all */
  async function omBatch(rows, url, read) {
    let done = 0;
    for (let i = 0; i < rows.length; i += BATCH) {
      const part = rows.slice(i, i + BATCH);
      const u = url(part.map((r) => r.lat.toFixed(4)).join(','), part.map((r) => r.lng.toFixed(4)).join(','));
      let j = null;
      const note = {};
      try { j = await (D.fetchJSON ? D.fetchJSON(u, undefined, note) : readWithin(u, clockFor(u)).then((r) => JSON.parse(r.text))); } catch (_) { j = null; }
      if (note.reason === 'aborted' || note.status === 429) break;
      /* ⚠ OPEN-METEO ANSWERS ITS OWN REFUSAL WITH HTTP 200 — {"error":true,"reason":"Daily API request
         limit exceeded"}. MEASURED on the first live run of this file. Reading that as data would fill
         the column with nulls and still print the endpoint as the source, which is rule ② broken from
         the inside: a source line under a column of «—» that nothing actually answered. */
      if (!j || j.error === true) continue;
      const arr = Array.isArray(j) ? j : [j];
      for (let k = 0; k < part.length; k++) { read(part[k], arr.length === 1 && part.length > 1 ? arr[0] : arr[k], k, part.length); done++; }
    }
    return done;
  }

  async function ensureElev(rows) {
    const targets = rows.filter((r) => r.v.elevM === undefined);
    for (const r of targets) r.v.elevM = null;
    await omBatch(targets.filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng)),
      (la, lo) => 'https://api.open-meteo.com/v1/elevation?latitude=' + la + '&longitude=' + lo,
      (r, j, k, count) => {
        const e = j && j.elevation;
        if (Array.isArray(e) && e.length === count && Number.isFinite(e[k])) r.v.elevM = Math.round(e[k]);
      });
    return rows.some((r) => Number.isFinite(r.v.elevM)) ? { source: 'Open-Meteo elevation API (Copernicus DEM GLO-90)' }
      : { unavailable: 'elevation-endpoint-unreachable' };
  }

  const WX = {
    tempC: ['temperature_2m', LA('Temperature', '気温', 'Temperatur', 'Температура', 'Temperatura'), '°C'],
    windKmh: ['wind_speed_10m', LA('Wind speed', '風速', 'Windgeschwindigkeit', 'Скорость ветра', 'Velocidad del viento'), 'km/h'],
    humidity: ['relative_humidity_2m', LA('Humidity', '湿度', 'Luftfeuchte', 'Влажность', 'Humedad'), '%'],
    rainMm: ['precipitation', LA('Precipitation now', '降水量（現在）', 'Niederschlag jetzt', 'Осадки сейчас', 'Precipitación ahora'), 'mm'],
  };
  async function ensureWx(rows, want) {
    const fields = want.map((w) => WX[w][0]).join(',');
    const n = await omBatch(rows,
      (la, lo) => 'https://api.open-meteo.com/v1/forecast?latitude=' + la + '&longitude=' + lo + '&current=' + fields,
      (r, j) => { const c = (j && j.current) || {}; for (const w of want) { const v = c[WX[w][0]]; r.v[w] = (v == null ? null : Math.round(+v * 10) / 10); } });
    return n ? { source: 'Open-Meteo forecast API (ECMWF IFS / DWD ICON / NOAA GFS)' } : { unavailable: 'weather-endpoint-unreachable' };
  }

  /* the country statistics, reached from a row that only knows its ISO 3166-1 alpha-2 */
  async function ensureCountryMetric(rows, key) {
    if (D.ensureData) await D.ensureData();
    const spec = D.metricSpec ? D.metricSpec(key) : null;
    if (!spec) return { unavailable: 'unknown-metric:' + key };
    if (D.fillMetric) { try { await D.fillMetric(spec.key); } catch (_) { } }
    const cs = (D.countryStats ? D.countryStats() : null) || {};
    let got = 0; const sources = [];
    for (const r of rows) {
      const code = r.iso3 || iso2to3(r.iso2);
      const s = code ? cs[code] : null;
      const v = s ? spec.m.get(s) : null;
      r.v['country.' + spec.key] = (v == null || isNaN(v)) ? null : +v;
      if (v != null) {
        got++;
        /* (atlas-capability-inputs) THE SOURCE IS WHAT STAMPED THE VALUES, NOT A HOOK NOBODY BOUND. `D.metricSource` was never
           bound by any host, so every ranking answered with the generic sentence below — and an answer that cites «the
           Countries statistics record» cites nothing. The figure store (js/country-figures.js) records, per country and
           field, which supplier published the number; the sources of the rows that actually contributed are the answer. */
        try { const fg = figure(s, spec.key); if (fg && fg.src && sources.indexOf(fg.src) < 0) sources.push(fg.src); } catch (_) { /* a row with no stamp states no source */ }
      }
    }
    return got ? { source: sources.length ? sources.join('; ') : 'the Countries statistics record' }
      : { unavailable: 'metric-empty:' + spec.key };
  }

  /* any real World Bank indicator, by its code — the same door `scoreMap` opens */
  async function ensureWB(rows, code) {
    if (!(window.IntMapWB && window.IntMapWB.fetch)) return { unavailable: 'worldbank-unavailable' };
    let m = null; try { m = await window.IntMapWB.fetch(code); } catch (_) { m = null; }
    if (!m) return { unavailable: 'worldbank-indicator-not-found:' + code };
    let got = 0;
    for (const r of rows) {
      const c3 = r.iso3 || iso2to3(r.iso2);
      const e = c3 ? m[c3] : null; const v = e && e.v;
      r.v['wb:' + code] = (v == null || !isFinite(v)) ? null : +v;
      if (v != null) got++;
    }
    return got ? { source: 'World Bank indicator ' + code } : { unavailable: 'worldbank-indicator-empty:' + code };
  }

  const COLUMNS = [
    col('pop', ['cities'], LA('Population', '人口', 'Bevölkerung', 'Население', 'Población'), '', 0, intrinsic('pop', (r) => r.pop), 'GeoNames cities1000 population field', 'number', 'raw'),
    col('name', ['cities', 'countries', 'earthquakes', 'volcanoes', 'facilities'], LA('Name', '名称', 'Name', 'Название', 'Nombre'), '', 0, intrinsic('name', (r) => r.name), '', 'text', 'raw'),
    /* ⚠ (#R620) the VALUE is the ISO-2 code (so `country == 'CN'` still matches); `countryLabel`
       only decides what the reader sees. The table used to print the code twice — once glued to
       the name cell and once in this column — which is where 「Wuzhong CN | CN」 came from. */
    col('country', ['cities'], LA('Country', '国', 'Land', 'Страна', 'País'), '', 0, intrinsic('country', (r) => r.iso2), 'GeoNames cities1000 country code', 'text', 'raw', (v) => countryLabel(v)),
    col('lat', ['cities', 'countries', 'earthquakes', 'volcanoes', 'facilities'], LA('Latitude', '緯度', 'Breite', 'Широта', 'Latitud'), '°', 0, intrinsic('lat', (r) => r.lat), '', 'number', 'raw'),
    col('lng', ['cities', 'countries', 'earthquakes', 'volcanoes', 'facilities'], LA('Longitude', '経度', 'Länge', 'Долгота', 'Longitud'), '°', 0, intrinsic('lng', (r) => r.lng), '', 'number', 'raw'),
    col('mag', ['earthquakes'], LA('Earthquake magnitude', 'マグニチュード', 'Erdbebenmagnitude', 'Магнитуда землетрясения', 'Magnitud del terremoto'), '', 0, intrinsic('mag', (r) => r.mag), 'USGS', 'number', 'raw'),
    col('depthKm', ['earthquakes'], LA('Depth', '深さ', 'Tiefe', 'Глубина', 'Profundidad'), 'km', 0, intrinsic('depthKm', (r) => r.depthKm), 'USGS', 'number', 'raw'),
    /* ⚠ (#R740) WHEN it happened. `quakeRows` has carried this on every row since the table was
       written and no column declared it, so 「直近30日」 as a WHERE condition named a column that
       did not exist — and the answer came back holding quakes the reader had excluded. `date` is
       its own kind because the value is compared as a moment (see `passes`), not as text that
       happens to sort right, and printed as a moment the reader can read. */
    col('time', ['earthquakes'], LA('Time', '発生時刻', 'Zeit', 'Время', 'Hora'), '', 0, intrinsic('time', (r) => r.time || null), 'USGS', 'date', 'raw',
      (v) => { const t = instant(v); return t == null ? String(v) : new Date(t).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'; }),
    col('precipMm', ['cities', 'volcanoes', 'facilities'], LA('Annual precipitation', '年降水量', 'Jahresniederschlag', 'Годовые осадки', 'Precipitación anual'), 'mm', 1, (rows) => ensurePrecip(rows), 'CHELSA V2.1', 'number', 'sampled'),
    col('coastKm', ['cities', 'volcanoes', 'facilities'], LA('Distance to the ocean', '海（外洋）からの距離', 'Entfernung zum Ozean', 'Расстояние до океана', 'Distancia al océano'), 'km', 1, (rows) => ensureCoast(rows, 'coastKm'), 'Natural Earth 1:10m coastline', 'number', 'computed'),
    col('seaKm', ['cities', 'volcanoes', 'facilities'], LA('Distance to any sea', '海（内海含む）からの距離', 'Entfernung zu einem Meer', 'Расстояние до моря', 'Distancia a cualquier mar'), 'km', 1, (rows) => ensureCoast(rows, 'seaKm'), 'Natural Earth 1:10m coastline', 'number', 'computed'),
    col('elevM', ['cities', 'facilities'], LA('Elevation', '標高', 'Höhe', 'Высота', 'Altitud'), 'm', 2, (rows) => ensureElev(rows), 'Open-Meteo elevation API', 'number', 'network'),
    col('elevM', ['volcanoes'], LA('Elevation', '標高', 'Höhe', 'Высота', 'Altitud'), 'm', 0, intrinsic('elevM', (r) => r.elevM), 'Smithsonian GVP', 'number', 'raw'),
    /* (#R497) the two facts the GVP row carries that nothing could ask for: which country it is in
       (a NAME here, not an ISO code — the file has no code) and the year of its last known eruption. */
    col('country', ['volcanoes'], LA('Country', '国', 'Land', 'Страна', 'País'), '', 0, intrinsic('country', (r) => r.country), 'Smithsonian GVP', 'text', 'raw'),
    col('lastEruptionYear', ['volcanoes'], LA('Last known eruption', '最後の噴火', 'Letzter bekannter Ausbruch', 'Последнее известное извержение', 'Última erupción conocida'), '', 0, intrinsic('lastEruptionYear', (r) => (r.lastEruption === '' ? null : +r.lastEruption)), 'Smithsonian GVP', 'number', 'raw', fmtYear),
  ];
  for (const w in WX) COLUMNS.push(col(w, ['cities', 'facilities', 'volcanoes'], WX[w][1], WX[w][2], 2, (rows) => ensureWx(rows, [w]), 'Open-Meteo forecast API', 'number', 'network'));

  /* `country.<metric>` and `wb:<CODE>` are open families rather than rows in the table above — the
     first is every metric the Countries record carries, the second is every World Bank indicator
     that exists. Resolved on demand so a new metric needs no edit here. */
  function columnFor(table, id) {
    const key = String(id || '').trim();
    /* (#R729) a dataset the reader brought: its columns are the fields js/gis-datasets.js MEASURED.
       ⚠ Before the fixed table, because `name`/`lat`/`lng` are declared there for the five built-in
       tables and would otherwise answer with an `intrinsic` reader that does not know this row. */
    const UT = TABLES[table];
    if (fieldTable(UT)) {
      if (key === 'lat' || key === 'lng' || key === 'name') {
        return col(key, [table], LA(key, key, key, key, key), key === 'name' ? '' : '°', 0,
          intrinsic(key, (r) => r[key]), UT.source, key === 'name' ? 'text' : 'number', 'raw');
      }
      const fld = (UT.fields || []).find((f) => f.name === key);
      if (!fld) return null;
      /* a declared table names its own columns, units and sources (scripts/data-tables.mjs) */
      if (UT.shipped) {
        const dc = UT.decl.columns.find((c) => c.key === key);
        return col(key, [table], dc.label, dc.unit || '', 0,
          intrinsic(key, (r) => { const v = (r._p || {})[key]; return v == null ? null : (dc.type === 'number' ? (isFinite(+v) ? +v : null) : String(v)); }),
          UT.source, dc.type === 'number' ? 'number' : 'text', 'raw');
      }
      /* ⚠ The dataset said `number`; the row still holds the string the file held, so the read
         converts. Doing it here rather than at import keeps the reader's own bytes intact. */
      const kind = (fld.typeStated || fld.type) === 'number' ? 'number' : 'text';
      const asNum = (typeof window !== 'undefined' && window.IntMapData) ? window.IntMapData.asNumber : (v) => (isFinite(+v) ? +v : null);
      const column = col(key, [table], LA(key, key, key, key, key), fld.unit || '', 0,
        intrinsic(key, (r) => (kind === 'number' ? asNum((r._p || {})[key]) : ((r._p || {})[key] == null ? null : String((r._p || {})[key])))),
        UT.source, kind, 'raw');
      column.gisType = fld.typeStated || fld.type;
      const meaning = { type: fld.type };
      for (const name of ['typeStated', 'typeStatedBy', 'unitStated', 'unitStatedAt', 'quantityStated', 'quantityStatedAt']) {
        if (typeof fld[name] === 'string') meaning[name] = fld[name];
      }
      const units = typeof window !== 'undefined' && window.IntMapGisUnits;
      if (fld.quantityRefused?.why) meaning.quantityRefused = fld.quantityRefused.why;
      else if (fld.quantity && units?.quantityVocabulary) {
        const quantity = {};
        for (const field of units.quantityVocabulary().specFields) {
          const value = fld.quantity[field];
          if (typeof value === 'string' || Number.isFinite(value)) quantity[field] = value;
          else if (field === 'period' && value && typeof value === 'object') {
            quantity.period = {};
            for (const name of ['count', 'unit', 'calendar']) {
              if (typeof value[name] === 'string' || Number.isFinite(value[name])) quantity.period[name] = value[name];
            }
          }
        }
        if (Object.keys(quantity).length) meaning.quantity = quantity;
      }
      column.gisMeaning = meaning;
      return column;
    }
    const fixed = COLUMNS.find((c) => c.id === key && c.tables.indexOf(table) >= 0);
    if (fixed) return fixed;
    if (/^wb:/i.test(key)) {
      const code = key.slice(3).trim().toUpperCase();
      return col(key, [table], LA(code, code, code, code, code), '', 2, (rows) => ensureWB(rows, code), 'World Bank ' + code, 'number', 'network');
    }
    const countryMetric = () => {
      const m = /^(?:country\.)?(.+)$/.exec(key);
      const spec = (m && D.metricSpec) ? D.metricSpec(m[1]) : null;
      if (!spec || (table !== 'cities' && table !== 'countries')) return null;
      const cid = 'country.' + spec.key;
      /* `derived`: the row does not carry this number — it is looked up in the countries record
         through the row's own country code (see `ensureCountryMetric`). */
      return { id: cid, tables: [table], label: spec.m.label, unit: '', cost: 1, kind: 'number', origin: 'derived',
        ensure: (rows) => ensureCountryMetric(rows, spec.key), source: 'the Countries statistics record',
        fmt: (v) => (D.fmtVal ? D.fmtVal(spec.key, v) : v) };
    };
    /* ⚠⚠⚠ (#R740) THE TABLE'S OWN COLUMN BEATS A NUMBER LOOKED UP THROUGH THE ROW'S COUNTRY.
       Measured in production: 「人口100万人以上の都市で、活火山から100km以内」 came back with
       「Nagoya · 126,264,931」 under a column headed Population, because `population` misses the
       exact-id lookup above (the city column's id is `pop`), and the COUNTRY metric family answered
       for it — so the condition was 「その都市が属する国の人口が100万以上」, which every country
       passes, and the population filter did nothing at all while looking like it had.
       This is the rule the comment at the top of this function already states for a table the reader
       brought — a column that does not know this row must not answer about it — applied to the five
       built-in tables as well.
       ⚠ AN EXPLICIT `country.` KEY STILL GOES TO THE COUNTRY, first and always. Losing that would
       remove the only way to ask 「その都市の国の人口」, which is a capability and not a bug. The
       prefix is the caller SAYING which of the two they mean, so it is honoured before anything
       else; a bare key means the row's own table gets asked first. */
    if (/^country\./i.test(key)) { const cm = countryMetric(); if (cm) return cm; }
    const named = byDeclaredName(table, key);
    if (named) return named;
    return countryMetric();
  }

  /* ══ ⚠⚠⚠ (#R740) A COLUMN IS FOUND BY THE NAMES IT NAMES ITSELF ══════════════════════════════
     Measured in production: 「マグニチュード5以上・直近30日の地震」 planned a condition on
     `magnitude`, the column is called `mag`, the exact-id lookup above missed it, and the run went
     on to publish 200 rows down to M0.55 under the heading 「161 Earthquakes」. The answer is NOT a
     table of spellings — a hand-written alias list is wrong the day the next column is added, and
     it is the shape .agents/rules/no-ad-hoc-hardcoding.md exists to stop.
     Every column already carries the words it is CALLED, in five languages: `col(…)`'s third
     argument is an `LA(…)` array, written by whoever declared the column. Those are its names, and
     this asks them. Normalised (case, spaces, punctuation) so 「Depth (km)」 and `depthKm` are the
     same string, and so a Japanese reader's 「マグニチュード」 reaches the same column an English
     planner's `magnitude` does.
     ⚠ EXACT FIRST, AND A SUBSTRING ONLY WHEN IT IS UNIQUE. 「elevation」 against two columns that
     both say it is a question this cannot answer — and a guess there is a condition applied to the
     wrong number, which is worse than the missing column this is fixing. */
  const nameKey = (s) => String(s == null ? '' : s).toLowerCase()
    .replace(/[\s_\-()\[\]{}.,;:!?\/\\|·・、。．，％%°'"’“”]+/g, '');
  /* the names one column answers to: its own id, and every positional label it declares */
  function colNames(c) {
    const out = [];
    const push = (s) => { const k = nameKey(s); if (k && out.indexOf(k) < 0) out.push(k); };
    push(c.id);
    const lab = Array.isArray(c.label) ? c.label : [c.label];
    for (const s of lab) if (typeof s === 'string') push(s);
    return out;
  }
  function byDeclaredName(table, id) {
    const k = nameKey(id);
    if (!k) return null;
    const mine = COLUMNS.filter((c) => c.tables.indexOf(table) >= 0);
    const exact = mine.find((c) => colNames(c).indexOf(k) >= 0);
    if (exact) return exact;
    const part = mine.filter((c) => colNames(c).some((n) => n.indexOf(k) >= 0));
    return part.length === 1 ? part[0] : null;
  }

  /* ⚠⚠⚠ (#R740) ONE ANSWER TO «CAN THIS TABLE BE ASKED THIS?», FOR ALL THREE PLACES THAT ASK.
     A `where` clause is not the only place a condition names a column: a NEAR join carries its
     own conditions about the JOINED table (「10万人以上の都市から50km以内」), and so does a spatial
     clause (「この区域の2km以内で、人口が10万以上の港」). All three used to resolve their columns
     with the same three lines, and two of them ended in `.filter((c) => c._col)` — a condition the
     engine could not resolve was DELETED and the query ran on. To the reader that is the identical
     lie the `where` clause was telling: a table of ports comes back and the population condition is
     simply not in it.
     So the resolution lives here once, and it KEEPS what it could not resolve instead of dropping
     it. `reject` is the refusal, already shaped for the caller to return — naming the table the
     condition was about, which is NOT always the table the query is FROM. */
  function planFor(table, list) {
    const conds = [].concat(list || []).filter(Boolean).map((c) => {
      const cd = Object.assign({}, c);
      cd._col = columnFor(table, cd.col || cd.column || cd.metric || cd.field);
      cd._op = normOp(cd.op || cd.operator);
      return cd;
    });
    const unknown = conds.filter((c) => !c._col).map((c) => String(c.col || c.column || c.metric || c.field || '?'));
    return { conds: conds.filter((c) => c._col), unknown,
      reject: unknown.length ? { ok: false, error: 'unknown-column', table, unknown, columns: tableColumnIds(table) } : null };
  }

  /* Every column id this table can actually be asked for, COUNTED rather than listed: the built-in
     tables declare theirs in COLUMNS (`wb:<CODE>` and `country.<metric>` are open families and have
     no enumeration — they are named in the catalogue), a table the reader brought declares its own
     in the fields js/gis-datasets.js measured. Used by the refusal below, which has to tell the
     planner what to ask for instead — a hand-written list there would go stale silently. */
  function tableColumnIds(table) {
    const T = TABLES[table];
    const out = [];
    const push = (s) => { if (s && out.indexOf(s) < 0) out.push(s); };
    if (fieldTable(T)) {
      push('name'); push('lat'); push('lng');
      for (const f of (T.fields || [])) push(f.name);
      return out;
    }
    for (const c of COLUMNS) if (c.tables.indexOf(table) >= 0) push(c.id);
    return out;
  }

  /* ══ PREDICATES ══════════════════════════════════════════════════════════════════════════════ */
  const OPS = {
    '>=': (a, b) => a >= b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '<': (a, b) => a < b,
    '==': (a, b) => String(a) === String(b), '!=': (a, b) => String(a) !== String(b),
    contains: (a, b) => String(a || '').toLowerCase().indexOf(String(b || '').toLowerCase()) >= 0,
  };
  function normOp(o) {
    const s = String(o || '>=').trim().toLowerCase();
    return ({ gte: '>=', ge: '>=', 'min': '>=', 'atleast': '>=', gt: '>', over: '>', above: '>',
      lte: '<=', le: '<=', max: '<=', 'atmost': '<=', lt: '<', under: '<', below: '<',
      eq: '==', is: '==', ne: '!=', neq: '!=', 'in': 'in', between: 'between', contains: 'contains' })[s] || (OPS[s] ? s : (s === 'in' || s === 'between' ? s : '>='));
  }
  function passes(cond, v, colKind) {
    if (v == null) return false;
    const op = cond._op;
    const gisType = cond._col?.gisType;
    if (gisType === 'text' && (op === 'between' || op === 'in')) {
      const want = op === 'between'
        ? (Array.isArray(cond.value) ? cond.value : [cond.min ?? cond.from, cond.max ?? cond.to])
        : (cond.values ?? cond.value ?? []);
      return typeof window !== 'undefined' && window.IntMapGisOps?.matchesCondition?.(v, op, want, gisType) === true;
    }
    /* ⚠ (#R740) A MOMENT IS COMPARED AS A MOMENT. An ISO timestamp does sort as text, so `>=` on
       the raw strings looks right — until the other side is 「2026-08-16」, which is what a reader
       and a planner actually write, and which is SHORTER than the row's own
       「2026-08-16T04:11:27.520Z」 and therefore compares as earlier for the whole of that day.
       Both sides go through `instant`, and a side that is not a moment fails the row rather than
       passing it: an unparseable bound is a comparison that was never made. */
    if (colKind === 'date') {
      const t = instant(v); if (t == null) return false;
      if (op === 'between') {
        const lo = instant(cond.min != null ? cond.min : cond.from), hi = instant(cond.max != null ? cond.max : cond.to);
        return lo != null && hi != null && t >= lo && t <= hi;
      }
      if (op === 'in') return [].concat(cond.values || cond.value || []).map(instant).some((x) => x != null && x === t);
      const at = instant(cond.value);
      return at != null && !!OPS[op] && OPS[op](t, at);
    }
    if (op === 'between') { const lo = human(cond.min != null ? cond.min : cond.from), hi = human(cond.max != null ? cond.max : cond.to); return v >= lo && v <= hi; }
    if (op === 'in') { const set = (cond.values || cond.value || []).map((x) => String(x).toLowerCase()); return set.indexOf(String(v).toLowerCase()) >= 0; }
    const want = colKind === 'text' ? cond.value : human(cond.value);
    if (want == null) return false;
    return OPS[op](colKind === 'text' ? String(v) : +v, want);
  }

  /* ══ (#R732) THE SPATIAL PREDICATES ══════════════════════════════════════════════════════════
     A `where` condition puts a NUMBER beside a row; a `near` join measures POINT to POINT. Neither
     can ask 「この区域の中にあるか」 or 「この道路そのものから2km以内か」, and no amount of column
     arithmetic gets there — those are questions about shapes, and the answer to them is a geometry
     kernel. js/gis-geometry.js is that kernel and this is its one caller here: the arithmetic is NOT
     written twice, because a second implementation of «inside» is a second verdict to keep in step.

     ⚠ THE KERNEL IS READ AT CALL TIME, NEVER CAPTURED. It is loaded lazily (a reader who never asks
     a spatial question never downloads a sweep-line), so a reference taken when this module was
     built would be the `undefined` of that moment for the rest of the session. */

  /* Every row can be asked a spatial question, and there is exactly ONE predicate for all of them:
     a row that carries a shape is tested as that shape, and a row that carries only a coordinate is
     tested as the Point it is. A second code path for point tables would be a second set of answers
     to keep in step with the first. */
  function rowGeometry(r) {
    if (r && r._g) return r._g;
    if (!r || r.lng == null || r.lat == null || !isFinite(+r.lng) || !isFinite(+r.lat)) return null;
    return { type: 'Point', coordinates: [+r.lng, +r.lat] };
  }
  function rowExtent(r, g) {
    if (r && r._bbox) return { bbox: r._bbox, vertices: r._gv || 1 };
    return geomMeasure(g) || null;
  }

  /* A LOWER BOUND, in km, on the distance between anything inside box `a` and anything inside box
     `b` — used ONLY to skip a pair that cannot possibly satisfy the condition, so it must never
     overstate. A degree of latitude is never shorter than 110.574 km and a degree of longitude at
     |φ| never shorter than 111.320·cos φ km, and taking the LARGEST |φ| of the four corners makes
     that factor the smallest it can be anywhere between the two boxes. The two gaps are combined
     with max() rather than hypot() for the same reason: max is the weaker, and therefore safe,
     bound. ⚠ A box that straddles the antimeridian is the width of the world and this returns 0 for
     it — a useless bound, never a wrong one.
     ⚠⚠ THE LONGITUDE GAP IS THE SMALLEST OF THE THREE WINDOWS, not the difference of two numbers.
     MEASURED while writing this: a row at 179.8‥179.9 and a target at −179.9‥−179.8 are 0.2° apart
     across the seam, and subtracting their edges says 359.6°, which «wraps» to 0.4° — twice the
     true gap, i.e. an OVERstated lower bound, i.e. a pair 22 km apart rejected from a 30 km
     question. Shifting the second box by a whole turn and taking the least gap is the answer, and
     the three candidates are all there are. */
  const KM_PER_DEG_LAT = 110.574, KM_PER_DEG_LON = 111.320;
  function bboxGapKm(a, b) {
    if (!a || !b) return 0;
    const dLat = Math.max(0, a[1] - b[3], b[1] - a[3]);
    let dLon = Infinity;
    for (const k of [-360, 0, 360]) dLon = Math.min(dLon, Math.max(0, a[0] - (b[2] + k), (b[0] + k) - a[2]));
    if (!(dLon >= 0) || dLon > 180) dLon = 180;
    const phi = Math.min(89.9, Math.max(Math.abs(a[1]), Math.abs(a[3]), Math.abs(b[1]), Math.abs(b[3])));
    return Math.max(dLat * KM_PER_DEG_LAT, dLon * KM_PER_DEG_LON * Math.cos(phi * Math.PI / 180));
  }

  /* ⚠⚠ ONE DECLARATION, THREE READERS — the evaluator below, the refusal that names a relation it
     does not know, and `catalogue()`, which is how the planner learns these exist at all. #R582
     measured what happens otherwise: a capability SYS() does not name is a capability no plan ever
     reaches, so a hand-written list in the catalogue would be a fourth place to forget. `whole` says
     the target is ONE SET and must be unioned before the test — 「この県の中」 asked of a table of
     municipalities is a question about their union, and a row straddling two of them is inside the
     set while being inside neither member. `km` says the relation is a MEASUREMENT and carries its
     own radius. `doc` is the planner's sentence; `label` is the reader's. */
  const SPATIAL = {
    within: { km: false, whole: true, doc: 'the row\'s own shape lies inside the target (the target table is taken as one set)',
      label: LA('inside', 'の内側', 'innerhalb von', 'внутри', 'dentro de') },
    contains: { km: false, whole: false, doc: 'the row\'s own shape contains the target',
      label: LA('containing', 'を包含', 'enthält', 'содержит', 'contiene') },
    intersects: { km: false, whole: false, doc: 'the row\'s own shape touches or overlaps the target',
      label: LA('overlapping', 'と交差', 'überschneidet', 'пересекает', 'interseca') },
    nearer_than: { km: true, whole: false, doc: 'the SHORTEST distance from the row\'s own shape to the target is at most "km" — from the road itself, from the boundary itself, never from a bounding-box centre',
      label: LA('within km of', 'から一定距離内', 'im Umkreis von', 'в пределах км от', 'a menos de km de') },
  };
  /* The spellings a planner is likely to write, mapped onto the four above. A relation this does not
     recognise is REFUSED BY NAME — it is never quietly treated as one of the others. */
  function normRel(x) {
    const s = String(x == null ? '' : x).trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (SPATIAL[s]) return s;
    return ({ inside: 'within', in: 'within', contained_by: 'within', contained_in: 'within',
      containing: 'contains', encloses: 'contains',
      overlaps: 'intersects', overlapping: 'intersects', crosses: 'intersects', touches: 'intersects',
      near: 'nearer_than', nearerthan: 'nearer_than', within_km: 'nearer_than', closer_than: 'nearer_than',
      distance_within: 'nearer_than' })[s] || '';
  }

  /* The one sentence that says a condition was NOT applied — held here because the column stage and
     the spatial stage both have to say it, and two copies of one sentence in five languages drift. */
  function notApplied() {
    return L('unavailable in this session, so its condition was NOT applied',
      'このセッションでは取得できず、この条件は適用していません',
      'in dieser Sitzung nicht verfügbar; die Bedingung wurde NICHT angewendet',
      'недоступно в этой сессии, условие НЕ применено',
      'no disponible en esta sesión; la condición NO se aplicó');
  }

  /* ══ THE RUN ═════════════════════════════════════════════════════════════════════════════════ */
  /* ⚠ (#R732) THE EXTENT OF A ROW IS NOT THE EXTENT OF ITS PIN. A row that carries a shape reports
     its own box here, so the scope a live join or a spatial target is fetched with covers the whole
     of the reader's areas rather than the cloud of their centres — the box of one prefecture is
     several hundred km wider than the point this used to see. */
  function bboxOf(rows, padKm) {
    let w = 180, s = 90, e = -180, n = -90;
    for (const r of rows) {
      if (r._bbox) { if (r._bbox[0] < w) w = r._bbox[0]; if (r._bbox[2] > e) e = r._bbox[2]; if (r._bbox[1] < s) s = r._bbox[1]; if (r._bbox[3] > n) n = r._bbox[3]; continue; }
      if (r.lng == null) continue; if (r.lng < w) w = r.lng; if (r.lng > e) e = r.lng; if (r.lat < s) s = r.lat; if (r.lat > n) n = r.lat;
    }
    if (w > e) return null;
    const dLat = padKm / 110.574;
    const dLng = padKm / (111.32 * Math.max(0.15, Math.cos((s + n) / 2 * Math.PI / 180)));
    return [Math.max(-180, w - dLng), Math.max(-90, s - dLat), Math.min(180, e + dLng), Math.min(90, n + dLat)];
  }

  async function joinedWhere(rows, plan) {
    let out = rows.map((r) => Object.assign({ v: Object.create(null) }, r));
    let complete = true;
    for (const c of plan) {
      const info = await c._col.ensure(out);
      if (info?.unavailable || out.some((row) => row.v[c._col.id] == null)) complete = false;
      out = out.filter((r) => passes(c, r.v[c._col.id], c._col.kind));
    }
    return { rows: out, complete };
  }

  async function nearEarthquakes(rows, scope, km, label, plan, searches) {
    const timeWindow = quakeScope(scope);
    const centers = new Map();
    const coverage = [];
    /* Round the request edge slightly outward; the local distance test makes the final cut. */
    const radiusDegrees = Math.min(180, km / R_KM * (180 / Math.PI) + 1e-9);
    for (const row of rows) {
      if (!Number.isFinite(row.lng) || !Number.isFinite(row.lat) || Math.abs(row.lat) > 90) {
        coverage.push({ candidates: [row.id], scope: null, status: 'no-coordinate', returned: 0 });
        continue;
      }
      const longitude = row.lng >= -180 && row.lng < 180 ? row.lng : ((row.lng + 180) % 360 + 360) % 360 - 180;
      const key = longitude + ',' + row.lat;
      if (!centers.has(key)) centers.set(key, { scope: { longitude, latitude: row.lat, radiusDegrees }, rows: [] });
      centers.get(key).rows.push(row);
    }
    const jobs = Array.from(centers.values());
    const matched = new Set();
    let next = 0, aborted = false, source;
    async function search() {
      while (next < jobs.length) {
        const job = jobs[next++];
        const qr = aborted ? { rows: [], coverage: { scope: null, status: 'not-queried', reason: 'aborted', returned: 0 } }
          : await quakeRows(scope, job.scope, timeWindow);
        job.coverage = Object.assign({ candidates: job.rows.map((row) => row.id) }, qr.coverage);
        if (qr.coverage.reason === 'aborted') aborted = true;
        if (qr.source) source = qr.source;
        const { rows: events, complete: evaluated } = await joinedWhere(qr.rows, plan);
        if (!evaluated && job.coverage.status === 'complete') {
          job.coverage.status = 'partial'; job.coverage.reason = 'condition_unobserved';
        }
        let nearest = null, distance = Infinity, count = 0;
        for (const e of events) {
          const d = distKm(job.scope.longitude, job.scope.latitude, e.lng, e.lat);
          if (d <= km) { count++; if (d < distance) { nearest = e; distance = d; } }
        }
        const complete = job.coverage.status === 'complete';
        for (const row of job.rows) {
          row.joins[label] = { count, nearest, km: nearest ? Math.round(distance * 10) / 10 : null, complete };
          if (scope.require === false ? complete && !count : count > 0) matched.add(row);
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(jobs.length, 6) }, search));
    for (const job of jobs) coverage.push(job.coverage);
    const incomplete = coverage.reduce((n, item) => n + (item.status === 'complete' ? 0 : item.candidates.length), 0);
    searches.push({ label, window: timeWindow, radiusKm: km, candidates: rows.length, incomplete, coverage });
    return { rows: rows.filter((row) => matched.has(row)), source };
  }

  /* (#R732) The rows that satisfy every spatial condition, and the labels it wrote into `r.joins`.
     ⚠ THE RESULT IS REPORTED THROUGH THE JOIN COLUMN, not through a second renderer: a spatial
     condition IS a join — one that is not limited to points — and the reader gets the number of
     target shapes it matched and the distance to the nearest of them in the column the NEAR join
     already prints. The distance of a shape that overlaps its target is 0, which is a fact and not
     a placeholder.

     ⚠⚠⚠ AND «COULD NOT BE ASKED» IS NEVER ANSWERED AS «NO». Every way this can fail to run — the
     kernel not loaded, the kernel refusing to load, a relation nobody declared, a target that is
     not a geometry, a target table that is empty or unavailable, a radius nobody gave — leaves the
     rows UNTOUCHED, names itself in `unapplied` with its own code, and is printed above the table
     by the caller's existing warning. A spatial condition that silently matched nothing would be
     indistinguishable from a spatial condition that was honestly answered 0.
     ⚠ (#R740) TWO THINGS ARE NOT «COULD NOT BE ASKED» BUT «WAS NEVER ASKED»: a condition on the
     TARGET table naming a column that does not exist, and a target table that no name resolves to
     (including the name nobody gave). Those are questions this engine never put to anything, and
     they end the whole run — returned as `reject` for the caller to hand back, because an honest 0
     for a question nobody asked is the failure this paragraph is about. */
  async function spatialStage(list, rows, bag, signal, output, terminal) {
    const labels = [];
    if (!list.length) return { rows, labels };
    const refuse = (what, code) => { bag.unapplied.push(what); bag.notes.push(what + ' — ' + notApplied() + ' (' + code + ')'); };
    let G = geoKernel();
    if (!G && typeof window !== 'undefined') {
      try { await window.IntMapLazy?.need?.('gisCore'); } catch (_) { /* The refusal below reports the missing dependency. */ }
      G = geoKernel();
    }
    if (!G || typeof G.ready !== 'function') { for (const sp of list) refuse(String(sp.rel || sp.op || '?'), 'geometry-module-not-loaded'); return { rows, labels }; }
    let up = false;
    try { up = await G.ready(); } catch (_) { up = false; }
    if (!up || !G.available()) { for (const sp of list) refuse(String(sp.rel || sp.op || '?'), 'geometry-unavailable'); return { rows, labels }; }

    for (const [stage, sp] of list.entries()) {
      if (!rows.length || signal?.aborted) break;
      const anyPartner = output !== 'rows';
      const stopAtYes = output === 'exists' && terminal && stage === list.length - 1;
      const rel = normRel(sp.rel || sp.op || sp.relation || sp.predicate);
      const def = SPATIAL[rel];
      const label = String(sp.as || ((rel || 'spatial') + (typeof sp.of === 'string' && sp.of ? (':' + sp.of) : '')));
      if (!def) { refuse(label, 'unknown-spatial-relation:' + String(sp.rel || sp.op || sp.relation || sp.predicate || '')); continue; }
      const km = def.km ? +(sp.km != null ? sp.km : (sp.withinKm != null ? sp.withinKm : sp.distanceKm)) : null;
      if (def.km && !(isFinite(km) && km > 0)) { refuse(label, 'nearer-than-needs-km'); continue; }

      /* ── the other side: a geometry the caller passed, or every shape of another table ── */
      let targets = null, partialTarget = false;
      const lit = sp.geometry || sp.shape || ((sp.of && typeof sp.of === 'object') ? sp.of : null);
      if (lit) {
        const g = asGeometry(lit);
        if (!g) { refuse(label, 'target-not-a-geometry'); continue; }
        targets = [g];
      } else {
        /* (#R740) the same refusal as the NEAR join: a target nobody named, or a name no table
           answers to, is a spatial condition that was never asked — not one that was asked and
           could not be answered. Returned rather than noted, for the caller to hand back. */
        const tid = String(sp.of || sp.table || '').trim().toLowerCase();
        const jt = TABLES[tid];
        if (!jt) return { rows, labels, reject: { ok: false, error: 'unknown-table', table: tid, tables: Object.keys(TABLES) } };
        /* ⚠ (#R740) THE TARGET'S OWN CONDITIONS ARE RESOLVED BEFORE THE TARGET IS FETCHED. 「この区域
           の2km以内で、人口が10万以上の港」 is one question, and a run that cannot ask about the
           population is not a partial answer to it — it is a complete answer to 「この区域の2km以内の
           港」, which is what used to come back with the population condition quietly filtered out of
           existence. Refusing HERE also means an Overpass call that nobody could use is never made. */
        const TP = planFor(jt.id, sp.where);
        if (TP.reject) return { rows, labels, reject: TP.reject };
        /* the target is fetched inside the candidates' own extent, padded by the radius — the same
           reason the NEAR join does it: a global Overpass union is not needed to answer 「この区域
           の2km以内の港」 */
        const scope = Object.assign({}, sp, { bbox: bboxOf(rows, def.km ? km : 0) });
        let jr;
        try { jr = await jt.rows(scope, signal); } catch (e) { jr = { rows: [], unavailable: (e && e.message) || 'target-failed' }; }
        if (!jr || jr.unavailable || !jr.rows) { refuse(label, 'target-unavailable:' + ((jr && jr.unavailable) || '0')); continue; }
        /* the target table's own conditions, evaluated on its rows before any geometry is measured */
        partialTarget = !!(jr.partial || jr.datasetSource?.stale);
        if (jr.partial) bag.partialSources.push(jt.id);
        const tconds = TP.conds;
        if (jr.datasetSource) bag.datasetSources.push(jr.datasetSource);
        const { rows: matchedTargets, complete } = await joinedWhere(jr.rows, tconds);
        let trows = matchedTargets;
        if (!complete || jr.capped) { partialTarget = true; bag.geometryIncomplete = true; }
        if (trows.length > JOIN_CAP) {
          bag.caps.push({ what: jt.label, cap: JOIN_CAP, of: trows.length });
          partialTarget = true;
          trows = trows.slice(0, JOIN_CAP);
        }
        targets = trows.map(rowGeometry).filter(Boolean);
        if (targets.length !== trows.length) { partialTarget = true; bag.geometryIncomplete = true; }
        bag.sources.push({ what: jt.label, src: jr.source || jt.source });
      }
      if (!targets.length) {
        if (!anyPartner || partialTarget) { refuse(label, 'target-empty'); continue; }
        if (sp.require !== false) rows = [];
        continue;
      }

      /* 「その集合の中」 is a question about the set, so the set is made one shape first. A failure
         here is a refusal and NOT a fall back to testing each member: a row that sits across two
         adjacent municipalities is inside their union and inside neither of them, and answering the
         easier question would be a different, wrong answer wearing the same name. */
      let against = targets;
      if (def.whole && targets.length > 1) {
        const u = G.union(targets);
        if (!u) { refuse(label, 'target-union-failed'); continue; }
        against = [u];
      }
      const boxes = against.map((g) => geomMeasure(g));

      const want = sp.require === false ? false : true;
      const out = [];
      let spent = 0, evaluated = 0, noShape = 0, capped = false;
      for (const r of rows) {
        const g = rowGeometry(r);
        /* a row with neither a shape nor a coordinate cannot be asked this question; it is counted
           and said, never folded into the rows that were asked and answered no */
        if (!g) { noShape++; continue; }
        if (spent > SPATIAL_WORK_CAP) { capped = true; break; }
        const ext = rowExtent(r, g);
        let n = 0, best = Infinity, undecided = false;
        for (let i = 0; i < against.length; i++) {
          const gap = (ext && boxes[i]) ? bboxGapKm(ext.bbox, boxes[i].bbox) : 0;
          if (gap > (def.km ? km : 0)) continue;   /* certainly farther than the question allows */
          spent += Math.max(1, (ext ? ext.vertices : 1)) * Math.max(1, (boxes[i] ? boxes[i].vertices : 1));
          if (def.km) {
            const d = G.distanceKm(g, against[i]);
            if (d == null) { undecided = true; bag.geometryIncomplete = true; }
            if (d != null && d <= km) { n++; if (d < best) best = d; }
          } else if (rel === 'within' ? G.within(g, against[i]) : rel === 'contains' ? G.contains(g, against[i]) : G.intersects(g, against[i])) { n++; best = 0; }
          if (anyPartner && n > 0) break;
        }
        evaluated++;
        if (!anyPartner) {
          r.joins[label] = { count: n, nearest: null, km: isFinite(best) ? Math.round(best * 10) / 10 : null, complete: !partialTarget && !undecided };
        }
        if (want ? n > 0 : !partialTarget && !undecided && n === 0) {
          out.push(r);
          if (stopAtYes) break;
        }
      }
      if (capped) bag.caps.push({ what: LA('Rows tested spatially', '空間判定を行った行', 'Räumlich geprüfte Zeilen', 'Проверено строк пространственно', 'Filas comprobadas espacialmente'), cap: evaluated, of: rows.length });
      if (noShape) {
        bag.geometryIncomplete = true;
        bag.notes.push(label + ' · ' + noShape.toLocaleString() + ' · '
          + L('rows carry neither a shape nor a coordinate, so this condition could not be asked about them and they are not below',
            '件の行は形状も座標も持たないため、この条件を問えず、下の表には含めていません',
            'Zeilen haben weder Geometrie noch Koordinate — die Bedingung war für sie nicht prüfbar und sie stehen nicht unten',
            'строк не имеют ни геометрии, ни координат — условие для них не проверялось, и в таблице их нет',
            'filas no tienen ni geometría ni coordenada — la condición no pudo evaluarse en ellas y no aparecen abajo'));
      }
      bag.notes.push(label + ' · ' + against.length.toLocaleString() + ' · '
        + L('target shapes, measured against the candidates\' own geometry (not their pins)',
          '件の対象形状を、各候補の形状そのもの（ピンの位置ではなく）で判定',
          'Zielgeometrien, gemessen an der Geometrie der Kandidaten selbst (nicht an ihren Pins)',
          'целевых геометрий, измерено по самой геометрии кандидатов (а не по их меткам)',
          'geometrías objetivo, medidas sobre la geometría de los candidatos (no sobre sus pines)')
        + (def.km ? (' · ' + km + ' km') : ''));
      rows = out;
      labels.push(label);
    }
    return { rows, labels };
  }

  async function run(spec, signal) {
    const notes = [], sources = [], caps = [], unapplied = [];
    const output = spec?.output ?? 'rows';
    if (!['rows', 'count', 'exists'].includes(output)) return { ok: false, error: 'unknown-output' };
    let conditionMissing = false;
    const earthquakeSearches = [], elevationFilters = [], partialSources = [], datasetSources = [];
    const colSrc = Object.create(null);   /* (atlas-cited-answers) column id → the source its values came from — `provenanceOf` below */
    await ensureShipped();   /* the tables data/ files declare — imported once, on the first query */
    syncUserTables();   /* (#R729) read at the moment of the query — see the header above TABLES */
    const from = String((spec && (spec.from || spec.table)) || 'cities').trim().toLowerCase();
    const T = TABLES[from];
    if (!T) return { ok: false, error: 'unknown-table', table: from, tables: Object.keys(TABLES) };
    const ord = output === 'rows' && (spec?.order || spec?.sort);
    const oc = ord && columnFor(from, ord.col || ord.column || ord.by || ord);

    /* ① the base rows */
    let base;
    try {
      base = await T.rows(spec?.scope || spec, signal, needsQueryGeometry(spec));
    } catch (error) {
      if (!T.user || (!signal?.aborted && !error?.why)) throw error;
      return { ok: false, error: signal?.aborted ? 'aborted' : error.why, table: from };
    }
    if (base.datasetSource) datasetSources.push(base.datasetSource);
    if (base.coverage) earthquakeSearches.push({ label: from, window: base.window, candidates: 1,
      incomplete: base.coverage.status === 'complete' ? 0 : 1, coverage: [base.coverage] });
    if (base.unavailable) return { ok: false, error: base.unavailable, table: from, earthquakeSearches };
    let rows = base.rows.map((r) => Object.assign({ v: Object.create(null), joins: {} }, r));
    const offered = rows.length;
    if (base.partial) partialSources.push(from);
    if (base.note) notes.push(base.note);
    sources.push({ what: T.label, src: base.source || T.source });
    if (base.capped) caps.push({ what: T.label, cap: base.capped });

    /* ② a country / region scope, applied before anything is measured */
    const inSpec = spec && (spec.in || spec.countries || spec.scopeCountry);
    if (inSpec) {
      const want = Array.isArray(inSpec) ? inSpec
        : (inSpec && typeof inSpec === 'object') ? [].concat(inSpec.countries || inSpec.country || [])
          : [inSpec];
      const codes = new Set(want.map((x) => String(x).trim().toUpperCase()).filter(Boolean));
      if (codes.size) {
        /* the scope is asked of the row, in every notation the row carries (see countryNameTo3) */
        const before2 = rows.length;
        const readable = rows.filter((r) => rowCountryCodes(r).length).length;
        if (readable < before2) conditionMissing = true;
        rows = rows.filter((r) => rowCountryCodes(r).some((c) => codes.has(c)));
        /* ⚠ 「no row matched」 and 「this table cannot be asked that」 are different answers and used to
           be the same one: a table whose rows carry no country identifier at all returned an empty
           result that read as a complete one. */
        if (!readable && before2) {
          return { ok: false, error: 'scope-unavailable', table: from,
            message: L('This table does not say which country each row is in, so it cannot be restricted to one.',
              'この表は各行がどの国にあるかを持たないため、国で絞り込めません。',
              'Diese Tabelle nennt kein Land je Zeile und kann daher nicht nach Land eingeschränkt werden.',
              'В этой таблице у строк нет страны, поэтому ограничить по стране нельзя.',
              'Esta tabla no indica el país de cada fila, por lo que no puede limitarse por país.') };
        }
        notes.push(L('Restricted to', '対象を限定', 'Beschränkt auf', 'Ограничено', 'Limitado a')
          + ': ' + Array.from(codes).join(', '));
      }
    }
    /* ⚠⚠ (#R620) «EVALUATED» IS COUNTED HERE, NOT ABOVE. It used to be the size of the whole base
       table, so 「日本の都市で…」 reported 「都市 147,924 件を評価」 while the conditions had in
       fact been asked about a few hundred rows. A count that large under a scoped question does
       not overstate the work — it overstates the SEARCH, which is the reader's evidence that the
       answer is complete. */
    const scanned = rows.length;

    /* ③ THE PLAN — conditions cheapest first, so an expensive column is only ever asked about the
       rows that survived everything cheaper (the reason this scales past a demo) */
    const P = planFor(from, spec && (spec.where || spec.conditions));
    /* ⚠⚠⚠ (#R740) A CONDITION THAT COULD NOT BE RESOLVED ENDS THE RUN. It used to be noted and
       stepped over: the rows were filtered by whatever DID resolve, the answer was published, and
       the fact that two of the three conditions had been dropped was a line of orange text above a
       table that otherwise looked like an answer. Measured in production — 「M5以上・直近30日」 came
       back as 200 rows down to M0.55, correctly labelled and completely wrong. A dropped condition
       is not a partial answer to the question asked, it is a complete answer to a DIFFERENT
       question, and rule ① of this file (no silent cap) is the same rule: the reader must not be
       handed something that looks complete and is not.
       ⚠ BEFORE THE PLAN RUNS, not after. Refusing later would still have paid for every network
       column in the plan, for an answer that is thrown away. */
    if (P.reject) return P.reject;
    const plan = P.conds.slice().sort((a, b) => a._col.cost - b._col.cost);

    for (const c of plan) {
      if (!rows.length) break;
      let target = rows;
      const rankingElevation = c._col.id === 'elevM' && oc?.id === c._col.id;
      if (c._col.cost >= 2 && !rankingElevation && rows.length > NET_CAP) {
        target = rows.slice(0, NET_CAP);
        caps.push({ what: c._col.label, cap: NET_CAP, of: rows.length });
      }
      const info = await c._col.ensure(target) || {};
      if (c._col.id === 'elevM' && c._col.cost >= 2) {
        const measured = target.filter((r) => Number.isFinite(r.v.elevM)).length;
        elevationFilters.push({ candidates: rows.length, measured });
      }
      if (info.unavailable) {
        unapplied.push(colName(c._col));
        notes.push(colName(c._col) + ' — ' + notApplied() + ' (' + info.unavailable + ')');
        continue;
      }
      if (info.source) { sources.push({ what: c._col.label, src: info.source, origin: c._col.origin }); colSrc[c._col.id] = info.source; }
      if (target.some((row) => row.v[c._col.id] == null)) conditionMissing = true;
      const kept = target.filter((r) => passes(c, r.v[c._col.id], c._col.kind));
      rows = kept;
    }

    /* ③b (#R732) THE SPATIAL CONDITIONS — 「この区域の中」「この道路そのものから2km以内」.
       AFTER the column plan and BEFORE the joins, for the same reason the plan is cost-ordered: a
       geometry test is the most expensive thing in this file, and every cheap condition that ran
       first is one fewer shape it has to measure. */
    /* ONE key, and it is the key catalogue() publishes — an undeclared alias is a surface the
       planner can only reach by accident and the audit cannot see at all. */
    const spatials = [].concat((spec && spec.spatial) || []).filter(Boolean);
    const joins = [].concat((spec && (spec.near || spec.join)) || []).filter(Boolean);
    const bag = { notes, sources, caps, unapplied, partialSources, datasetSources, geometryIncomplete: false };
    const sres = await spatialStage(spatials, rows, bag, signal, output, !joins.length);
    conditionMissing ||= bag.geometryIncomplete;
    if (sres.reject) return sres.reject;   /* (#R740) a condition on the target that named no column */
    rows = sres.rows;

    /* ④ THE SPATIAL JOIN — 「地震から都市まで一定距離以内」 */
    for (const jn of joins) {
      if (!rows.length) break;
      /* ⚠ A COUNTRY IS NOT A POINT. `countries` rows carry the centre of a bounding box, and
         「この国から100km以内」 measured against that centre is a number about nothing — Russia's
         box centre is in Siberia. A table that is not point-like refuses the join and says why,
         rather than answering with a distance nobody asked for. */
      if (!T.geo) {
        unapplied.push(tableName(T));
        notes.push(tableName(T) + ' — ' + L('rows are not single points, so a distance join cannot be measured against them',
          'の行は1点ではないため、距離による結合は測れません',
          'Zeilen sind keine einzelnen Punkte — eine Entfernungsverknüpfung ist nicht messbar',
          'строки не являются точками — соединение по расстоянию неизмеримо',
          'las filas no son puntos únicos — no se puede medir una unión por distancia'));
        break;
      }
      /* ⚠⚠⚠ (#R740) A JOIN WHOSE TARGET TABLE DOES NOT RESOLVE ENDS THE RUN — it used to print a
         note naming the table it could not find, with an EMPTY name (measured), and carry on, so
         「活火山から100km以内」 vanished from a table that still had its heading, its counts and its
         sources. Nothing about that answer tells the reader that the only spatial part of their
         question was never asked. Same refusal shape, and the same sentence in `answer`, as a FROM
         clause that names a table IntMap does not have — it is the same mistake in another clause.
         ⚠ «Could not be asked» stays a note: a target table that is present but unavailable, a
         non-point base table, a missing radius are all questions that WERE put and failed, and they
         go on being reported through `unapplied` below. */
      const jtid = String(jn.of || jn.table || '').trim().toLowerCase();
      const jt = TABLES[jtid];
      if (!jt) return { ok: false, error: 'unknown-table', table: jtid, tables: Object.keys(TABLES) };
      /* ⚠ (#R740) THE JOINED TABLE'S OWN CONDITIONS, RESOLVED BEFORE ITS ROWS ARE FETCHED — same
         rule as the `where` clause and the spatial clause above. 「10万人以上の都市から50km以内」
         used to drop the population condition when it could not be resolved and join against EVERY
         city, which answers a question the reader did not ask while looking exactly like the one
         they did. Before `jt.rows(scope)`, so a refused query pays for no network call. */
      const JP = planFor(jt.id, jn.where);
      if (JP.reject) return JP.reject;
      const requestedKm = +(jn.withinKm != null ? jn.withinKm : (jn.km != null ? jn.km : 100));
      if (!Number.isFinite(requestedKm) || (jt.id === 'earthquakes' && requestedKm <= 0)) {
        unapplied.push(tableName(jt));
        notes.push(tableName(jt) + ' — ' + notApplied() + ' (invalid-radius)');
        continue;
      }
      if (jt.id === 'earthquakes') {
        const result = await nearEarthquakes(rows, jn, requestedKm, String(jn.as || jt.id), JP.conds, earthquakeSearches);
        rows = result.rows;
        if (result.source) sources.push({ what: jt.label, src: result.source });
        continue;
      }
      const km = Math.max(0.1, requestedKm);
      const scope = Object.assign({}, jn, { bbox: T.geo ? bboxOf(rows, km) : null });
      let jr;
      try { jr = await jt.rows(scope, signal); } catch (e) { jr = { rows: [], unavailable: (e && e.message) || 'join-failed' }; }
      if (jr.unavailable || !jr.rows) {
        unapplied.push(tableName(jt));
        notes.push(tableName(jt) + ' — ' + L('the join could not run, so it was NOT applied',
          'との結合を実行できず、この条件は適用していません',
          'die Verknüpfung lief nicht — NICHT angewendet',
          'соединение не выполнено — НЕ применено',
          'la unión no se ejecutó — NO aplicada') + ' (' + (jr.unavailable || '0') + ')');
        continue;
      }
      sources.push({ what: jt.label, src: jr.source || jt.source });
      if (jr.partial) partialSources.push(jt.id);
      if (jr.capped) caps.push({ what: jt.label, cap: jr.capped });
      /* the join table's own conditions (resolved above), evaluated on its rows before the distance test */
      const jconds = JP.conds;
      const { rows: jrows, complete: joinedComplete } = await joinedWhere(jr.rows, jconds);
      if (jr.datasetSource) datasetSources.push(jr.datasetSource);
      const located = jrows.filter((row) => Number.isFinite(row.lng) && Number.isFinite(row.lat));
      const complete = joinedComplete && located.length === jrows.length && !jr.partial && !jr.capped && !jr.datasetSource?.stale;
      if (!complete) conditionMissing = true;
      const label = String(jn.as || jt.id);
      const want = jn.require === false ? false : true;
      const out = [];
      for (const r of rows) {
        if (r.lng == null || r.lat == null) { conditionMissing = true; continue; }
        let best = null, bestD = Infinity, n = 0;
        for (const j of located) {
          const d = distKm(r.lng, r.lat, j.lng, j.lat);
          if (d <= km) { n++; if (d < bestD) { bestD = d; best = j; } }
        }
        r.joins[label] = { count: n, nearest: best, km: best ? Math.round(bestD * 10) / 10 : null };
        if (want ? n > 0 : complete && n === 0) out.push(r);
      }
      rows = out;
      notes.push(tableName(jt) + ' ' + jrows.length.toLocaleString() + ' · '
        + L('rows tested against every candidate, at a radius of', '件を各候補について判定した半径',
          'Zeilen gegen jeden Kandidaten geprüft, Radius', 'строк проверено для каждого кандидата, радиус',
          'filas comprobadas contra cada candidato, radio') + ' ' + km + ' km');
    }

    /* ⑤ order, limit, and the columns the answer shows */
    const shown = [];
    let ranking = null;
    if (output === 'rows') {
      const showIds = [].concat((spec && (spec.show || spec.columns)) || []).map(String);
      for (const id of showIds) { const c = columnFor(from, id); if (c && !shown.find((x) => x.id === c.id)) shown.push(c); }
      for (const c of plan) if (!shown.find((x) => x.id === c._col.id)) shown.push(c._col);
      /* (#R729) a dataset the reader brought has no headline column this module can name in advance,
         so it shows the first four fields the file actually has — an empty table would say the rows
         matched and then show nothing about them. */
      if (!shown.length && fieldTable(T)) { for (const f of (T.fields || []).slice(0, 4)) { const c = columnFor(from, f.name); if (c) shown.push(c); } }
      if (!shown.length) { const p = columnFor(from, from === 'earthquakes' ? 'mag' : 'pop'); if (p) shown.push(p); }
      /* A network ranking measures its column before it spends the output limit. Rank all elevations
         in Open-Meteo batches and explicitly mark any candidate for which the endpoint supplied no value. */
      if (oc && oc.cost >= 2) {
        const full = oc.id === 'elevM';
        const target = full ? rows : rows.slice(0, NET_CAP);
        const info = target.some((r) => r.v[oc.id] === undefined) ? await oc.ensure(target) || {} : {};
        if (!full && rows.length > NET_CAP) caps.push({ what: oc.label, cap: NET_CAP, of: rows.length });
        if (info.source) { sources.push({ what: oc.label, src: info.source, origin: oc.origin }); colSrc[oc.id] = info.source; }
        const measured = rows.filter((r) => r.v[oc.id] != null && Number.isFinite(r.v[oc.id])).length;
        const filteredWithGaps = full && elevationFilters.some((f) => f.measured < f.candidates);
        ranking = { column: oc.id, candidates: rows.length, measured, complete: measured === rows.length && !filteredWithGaps };
      }
      /* a shown column that no condition or ranking paid for still has to be measured */
      for (const c of shown) {
        if (!(ranking && c.id === oc.id) && rows.some((r) => r.v[c.id] === undefined)) {
          const target = (c.cost >= 2 && rows.length > NET_CAP) ? rows.slice(0, NET_CAP) : rows;
          if (c.cost >= 2 && rows.length > NET_CAP) caps.push({ what: c.label, cap: NET_CAP, of: rows.length });
          const info = await c.ensure(target) || {};
          if (info.source && !sources.find((s) => s.src === info.source)) sources.push({ what: c.label, src: info.source, origin: c.origin });
          if (info.source) colSrc[c.id] = info.source;
        }
      }
      if (ord) {
        const dir = /asc|up|bottom|low/i.test(String((ord && ord.dir) || (ord && ord.order) || 'desc')) ? 1 : -1;
        if (oc) {
          if (oc.cost < 2 && rows.some((r) => r.v[oc.id] === undefined)) await oc.ensure(rows);
          rows.sort((a, b) => {
            const x = a.v[oc.id], y = b.v[oc.id];
            if (x == null && y != null) return 1;
            if (y == null && x != null) return -1;
            return (x > y ? 1 : x < y ? -1 : 0) * dir
              || (ranking ? String(a.name).localeCompare(String(b.name)) || a.lng - b.lng || a.lat - b.lat
                || String(a.id).localeCompare(String(b.id)) : 0);
          });
          if (!shown.find((x) => x.id === oc.id)) shown.push(oc);
        }
      } else if (from === 'cities') {
        rows.sort((a, b) => (b.pop || 0) - (a.pop || 0));
      }
    }
    const matched = rows.length;
    const lim = output === 'rows' ? Math.max(1, Math.min(OUT_CAP, +(spec && spec.limit) || 50)) : 0;
    const processingComplete = !conditionMissing && !unapplied.length && !caps.length
      && !earthquakeSearches.some((search) => search.incomplete) && !signal?.aborted;
    if (output === 'rows') {
      if (rows.length > lim) { caps.push({ what: LA('Rows shown', '表示行数', 'Angezeigte Zeilen', 'Показано строк', 'Filas mostradas'), cap: lim, of: matched }); rows = rows.slice(0, lim); }
    }

    /* ══ (#R620) WHAT THIS RUN RESOLVED — the identity the turn's result list dedupes on ═════════
       ⚠⚠⚠ THE READER SAW THE SAME 34 CITIES TWICE, in two tables, one of them carrying latitude
       and longitude and one not. Nothing rendered them twice: `js/atlas-turn-results.js` keeps one
       result per OPERATION, and its own docstring says an operation is «what it did, not how it
       rendered» — but without a `meta.resultKey` it has to fall back on the ARGUMENTS, and `show`
       is an argument. So one run asked for the coordinates and one did not, the two got different
       keys, and both tables survived into the reply. (#R551 built `resultKey` for exactly this
       shape of failure and this case never declared one.)

       So: everything that decides WHICH ROWS COME BACK is in the key — the table, the conditions
       (normalised, so `gte` and `>=` are one query), the country scope, the joins, the ordering
       and the row limit. `show` and `columns` are deliberately NOT: they decide what is printed
       beside a row that was already resolved, and two runs that differ only there are two drafts
       of one answer, of which the reader should see the later.
       ⚠ NOT «the rows that came back», which would merge two genuinely different questions that
       happen to have the same answer today, and would stop matching the moment a live table moved. */
    const keyOf = (v) => { try { return JSON.stringify(v == null ? null : v); } catch (_) { return String(v); } };
    /* the conditions, NORMALISED, so `gte` and `>=` are one query rather than two */
    /* ⚠ (#R740) every one of them RESOLVED — a run that reached here has no unresolved condition
       left to key on, because such a run is refused above rather than answered. */
    const condKey = P.conds.map((c) => c._col.id
      + c._op + keyOf(c.value != null ? c.value : (c.min != null || c.max != null ? [c.min, c.max] : (c.from != null || c.to != null ? [c.from, c.to] : c.v)))).sort();
    /* ⚠ EVERYTHING ELSE IS IN THE KEY BY EXCLUSION, NOT BY A LIST OF FIELDS I REMEMBERED. The
       first draft named `in`, `near`, `order` and `limit` explicitly and was WRONG for the live
       tables: `quakeRows` reads `sinceDays` / `minMagnitude` / `bbox` straight off the spec (and
       `facilityRows` reads `kind`), none of which are in the schema's property list — so two
       earthquake queries a month apart in their window would have collapsed into one answer.
       A field that decides which rows come back is the norm; a field that decides only how they
       are printed is the exception, and there are exactly two of those. `limit` is taken from the
       CLAMPED value below, because `limit: 1000` and `limit: 200` resolve to the same 200 rows. */
    const DISPLAY_ONLY = { show: 1, columns: 1, where: 1, conditions: 1, limit: 1 };
    const rest = Object.keys(spec || {})
      .filter((k) => !DISPLAY_ONLY[k] && k.slice(0, 2) !== '__' && spec[k] !== undefined)
      .sort().map((k) => k + '=' + keyOf(spec[k])).join('&');
    const resultKey = 'data.query:' + [from, condKey.join('&'), rest, 'limit=' + lim].join('|');

    for (const source of datasetSources) {
      const table = TABLES[source.id.toLowerCase()];
      source.stale ||= table?.currentStale?.() || (source.version !== table?.currentVersion?.()
        ? { why: 'query-input-version-changed' } : null);
    }
    const currentSources = !datasetSources.some(source => source.stale);
    const completeRows = processingComplete && (output !== 'rows' || matched <= lim) && !partialSources.length && currentSources;
    const verified = !unapplied.length && !signal?.aborted && currentSources;
    const exists = verified && matched > 0 ? true : completeRows ? false : null;
    const summary = output === 'count' ? { output, count: verified ? matched : null, complete: completeRows }
      : output === 'exists' ? { output, exists, complete: exists != null } : null;
    return { ok: true, table: from, tableLabel: T.label, offered, scanned, matched,
      rows: summary ? [] : rows, columns: shown, completeRows, ...(summary && { summary }),
      unapplied, ranking, elevationFilters, earthquakeSearches, partialSources: [...new Set(partialSources)], processingComplete, datasetSources,
      universe: base.universe || null, resultKey, colSrc, baseSource: base.source || T.source,
      /* (#R732) a spatial condition reports in the same column a NEAR join does — see spatialStage */
      joins: joins.map((j) => String(j.as || j.of || '')).concat(sres.labels), spatialLabels: sres.labels, notes, sources, caps, spec };
  }

  function colName(c) { try { return L.arr(c.label); } catch (_) { return c.id; } }
  function tableName(t) { try { return L.arr(t.label); } catch (_) { return t.id; } }

  /* (#R620) `origin` as a sentence a reader can act on. It is deliberately about HOW THE NUMBER
     WAS OBTAINED and not about how good it is — the error belongs to the dataset line beside it. */
  function originLabel(o) {
    switch (String(o || 'raw')) {
      case 'sampled': return L('a grid sampled at this row coordinate', 'この地点で格子を読み取った値',
        'ein Raster, an dieser Koordinate abgetastet', 'сетка, считанная в этой точке', 'una malla muestreada en esta coordenada');
      case 'computed': return L('measured here from the published geometry', '公開された形状からここで計測した値',
        'hier aus der veröffentlichten Geometrie gemessen', 'измерено здесь по опубликованной геометрии', 'medido aquí a partir de la geometría publicada');
      case 'network': return L('requested from the endpoint for this row', 'この行についてエンドポイントに問い合わせた値',
        'für diese Zeile beim Endpunkt angefragt', 'запрошено у сервиса для этой строки', 'solicitado al servicio para esta fila');
      case 'derived': return L('looked up through the country this row is in', 'この行の国を鍵に別の記録から引いた値',
        'über das Land dieser Zeile nachgeschlagen', 'найдено по стране этой строки', 'obtenido a través del país de esta fila');
      default: return L('a field of the source record, copied', '出典レコードの項目をそのまま写した値',
        'ein Feld des Quelldatensatzes, unverändert', 'поле исходной записи, без изменений', 'un campo del registro de origen, sin cambios');
    }
  }
  function colProvenance(c) {
    const bits = [colName(c)];
    if (c.source) bits.push(String(c.source));
    bits.push(originLabel(c.origin));
    return bits.join(' · ');
  }

  /* which record in the source dataset this row IS. Only what the row actually carries — a table
     whose rows have no published identity says nothing rather than inventing one. */
  function rowProvenance(r) {
    const bits = [];
    /* ⚠ (#R620) THE ASCII TRANSLITERATION IS NOT PROVENANCE AND DOES NOT GO HERE. The first draft
       put it in, reasoning that it stays «reachable»; tests/r620.spec.js ③ then failed, because it
       asks of the WHOLE fragment whether 「UEruemqi」 reaches the reader, and a tooltip reaches the
       reader. It was the spec that was right: `asciiname` is the key the news matcher joins on, it
       tells a reader nothing about where the number came from, and putting it on screen is the
       defect this round removed, one hover further away. What identifies the record is the record
       type and the id. */
    if (r.featureCode) {
      const k = _kinds && _kinds[r.featureCode];
      bits.push(L('Record type', 'レコード種別', 'Datensatzart', 'Тип записи', 'Tipo de registro')
        + ': ' + r.featureCode + (k && k.desc ? (' — ' + k.desc) : ''));
    }
    if (r.geonameId) bits.push('GeoNames ID: ' + r.geonameId);
    /* (#R732) …and, for a line or an area the reader brought, THIS ROW saying that the coordinate
       beside it was computed here. The result-wide note says that such rows exist; only the row can
       say that it is one of them, and the pin the reader is looking at is on the row. */
    if (r._derivedPoint) {
      bits.push(L('The coordinate is the centre of this row\'s bounding box, computed here; the row\'s own shape is what every spatial test used',
        'この座標はこの行の外接矩形の中心で、ここで計算した値です。空間的な判定にはこの行の形状そのものを使っています',
        'Die Koordinate ist der hier berechnete Mittelpunkt des Begrenzungsrahmens dieser Zeile; geprüft wurde die Geometrie der Zeile selbst',
        'Координата — вычисленный здесь центр ограничивающего прямоугольника этой строки; проверялась сама геометрия строки',
        'La coordenada es el centro del rectángulo delimitador de esta fila, calculado aquí; lo que se comprobó es la geometría de la fila'));
    }
    return bits.join(' · ');
  }

  /* what the planner is allowed to name — read by js/atlas-catalog-text.js's query block and by the
     capability audit, so the prompt and the code cannot drift apart */
  function catalogue() {
    syncUserTables();   /* (#R729) the planner is offered the reader's own datasets by name */
    const cols = {};
    /* (#R740) ONE enumeration, shared with the refusal in `run` — what the planner is OFFERED and
       what it is told after naming something else have to be the same list, or the second one is
       advice that does not work. */
    for (const t in TABLES) cols[t] = tableColumnIds(t);
    /* ⚠⚠⚠ (#R732) THE SPATIAL RELATIONS ARE DERIVED FROM THE REGISTRY THAT EXECUTES THEM, and they
       are a SEPARATE key from `ops`: `ops` compare a column's value, these compare shapes, and a
       planner told that `within` is an operator would write it into a `where` clause where nothing
       would ever run it. Each entry carries the argument shape it actually accepts, so the only way
       to add a relation the planner cannot see is to execute one that is not in SPATIAL. */
    const spatial = Object.keys(SPATIAL).map((rel) => Object.assign(
      { rel, target: 'of:<table> | geometry:<GeoJSON geometry, Feature or FeatureCollection>', doc: SPATIAL[rel].doc },
      SPATIAL[rel].km ? { km: 'required, kilometres' } : {}));
    return { tables: Object.keys(TABLES), columns: cols, ops: Object.keys(OPS).concat(['in', 'between']),
      spatial, spatialKey: 'spatial', outputs: ['rows', 'count', 'exists'],
      caps: { scan: SCAN_CAP, net: NET_CAP, join: JOIN_CAP, out: OUT_CAP, spatialWork: SPATIAL_WORK_CAP } };
  }

  /* ══ THE ANSWER ══════════════════════════════════════════════════════════════════════════════
     A table the reader can check, a method block that names every source, and the matching rows on
     the map. ⚠ The METHOD BLOCK IS NOT DECORATION: rule ② is that no column appears without the
     dataset it came from, and rule ① that every cap that bit is printed. A result that hides either
     is the 「一部の推論が事実として記載されている」 failure with a table drawn around it. */
  const esc = (s) => IntMapSafe.html(s);
  function fmt(c, v) {
    if (v == null) return '—';
    /* ⚠ (#R620) THE COLUMN'S OWN FORMATTER RUNS FIRST, for text columns too. It used to be reached
       only by numbers, so a `text` column could not choose how it printed — which is why the
       country column had no way to show a country's NAME while still comparing on its code. */
    if (c.fmt) { try { return esc(c.fmt(v)); } catch (_) { } }
    if (c.kind === 'text') return esc(v);
    const n = +v;
    const s = Math.abs(n) >= 1000 ? Math.round(n).toLocaleString() : (Math.round(n * 100) / 100).toLocaleString();
    return esc(s + (c.unit ? (' ' + c.unit) : ''));
  }

  function tableHtml(res) {
    const cols = res.columns.filter((c) => c.id !== 'name');
    /* ⚠⚠ (#R620) THE NAME CELL AND THE COUNTRY COLUMN WERE BOTH PRINTING THE SAME CODE — 「Wuzhong
       CN | CN」. The code beside the name exists to disambiguate a bare name; when the reader has
       asked for the country as its own column, that job is already done and the second copy is
       noise. Asked of the COLUMNS the answer is showing, not of the table it came from, because
       that is the thing that decides whether the country is already on screen. */
    const hasCountryCol = cols.some((c) => c.id === 'country');
    /* the same table the Markdown renderer draws (.atl-md-table in js/atlas-styles.js): one set of borders,
       padding, header ground and row banding for an Atlas answer whichever path produced the rows. A column's
       provenance rides on the annotation card (tap, hover or focus), not a title a phone cannot show. */
    const note = (txt, label) => '<span class="atl-an" data-atl-note="' + esc(txt) + '" tabindex="0">' + label + '</span>';
    const head = '<th style="text-align:left;white-space:nowrap;">#</th>'
      + '<th style="text-align:left;white-space:nowrap;">' + esc(L('Name', '名称', 'Name', 'Название', 'Nombre')) + '</th>'
      + cols.map((c) => '<th style="text-align:right;white-space:nowrap;">' + note(colProvenance(c), esc(colName(c))) + '</th>').join('')
      + res.joins.map((j) => '<th style="text-align:right;white-space:nowrap;">' + esc(j) + '</th>').join('');
    const body = res.rows.map((r, i) => '<tr>'
      + '<td style="color:var(--text-muted);">' + (i + 1) + '</td>'
      /* (#R620) …and WHICH RECORD this row is, on the row itself. A population is only checkable
         against the record it came from, and «Wuzhong 7,202,654» is GeoNames' own figure for a
         PPLA2 — a prefecture seat — which is a different thing from a built-up area. Saying which
         record answered is not the same as redefining city population, and it is what lets a
         reader go and look. */
      + '<td style="white-space:nowrap;">' + note(rowProvenance(r), esc(r.name || '')) + ((r.iso2 && !hasCountryCol) ? ' <span style="color:var(--text-muted);font-size:10.5px;">' + esc(r.iso2) + '</span>' : '') + '</td>'
      + cols.map((c) => '<td style="text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;">' + fmt(c, r.v[c.id]) + '</td>').join('')
      + res.joins.map((j) => { const jj = r.joins[j];
        return '<td style="text-align:right;white-space:nowrap;">'
          + (jj && jj.count ? (esc(jj.count) + ' · ' + esc(jj.km) + ' km') : '—') + '</td>'; }).join('')
      + '</tr>').join('');
    /* ⚠ (#R740) `width:100%` IS A CEILING, NOT A FLOOR. Six columns inside a 365 px Atlas panel had
       nowhere to go: the table could not be wider than the panel, so the only cell without
       `white-space:nowrap` — the name, and the header above it — broke on every character, and
       「NAME」 came down the page as N / A / M / E. Measured: 8,153 px of table.
       `width:auto;min-width:100%` lets it take the width its content needs and still fill the panel
       when it does not need it; the wrapper is already `overflow-x:auto`, so what was vertical
       shredding becomes a horizontal scroll. */
    return '<div class="atl-tablewrap"><table class="atl-md-table" style="width:auto;min-width:100%;">'
      + '<thead><tr>' + head + '</tr></thead>'
      + '<tbody>' + body + '</tbody></table></div>';
  }

  function methodHtml(res) {
    const line = (s) => '<div style="font-size:10.5px;color:var(--text-muted);line-height:1.55;">' + s + '</div>';
    /* ⚠⚠ (#R620) FOUR COUNTS, NOT ONE. «都市 147,924 · 件を評価 → 34 · 件が該当» said one number
       and meant the source list, so a reader could not tell how many records the source holds from
       how many of them are cities from how many the conditions were actually asked about. Those
       separate the moment a non-city is removed or a country scope is applied, and the reader is
       entitled to see where each drop happened. The chain degrades to the old single figure for a
       table without a count in `universe`. GIS coverage records the acquisition scope there;
       the number the query actually received is `offered`. */
    const u = res.universe;
    const steps = [];
    if (u && u.classified) {
      steps.push(esc(tableName(TABLES[res.table]) + ' ' + u.loaded.toLocaleString() + ' '
        + L('source records', '件の元レコード', 'Quelldatensätze', 'исходных записей', 'registros de origen')));
      steps.push(esc(u.eligible.toLocaleString() + ' '
        + L('are a place in its own right', '件がそれ自体で1つの場所', 'sind ein eigenständiger Ort', 'являются самостоятельным местом', 'son un lugar por sí mismo')));
    } else {
      steps.push(esc(tableName(TABLES[res.table]) + ' ' + (u?.loaded ?? res.offered).toLocaleString() + ' '
        + L('source records', '件の元レコード', 'Quelldatensätze', 'исходных записей', 'registros de origen')));
    }
    steps.push(esc(res.scanned.toLocaleString() + ' '
      + L('evaluated', '件を評価', 'ausgewertet', 'проверено', 'evaluadas')));
    steps.push(esc(res.matched.toLocaleString() + ' '
      + L('match', '件が該当', 'Treffer', 'совпадений', 'coinciden')));
    let h = line('<b>' + esc(L('How this was decided', '判定方法', 'Wie das entschieden wurde', 'Как это определено', 'Cómo se decidió')) + '</b> · '
      + steps.join(' → '));
    if (u && u.classified && u.notACity) {
      h += line(esc(L('Records that GeoNames marks as a section of another place, or as historical, abandoned or destroyed, are not counted as a place',
        'GeoNames が「他の場所の一部」「歴史上の・廃棄された・破壊された場所」としている記録は、場所として数えていません',
        'Datensätze, die GeoNames als Teil eines anderen Ortes oder als historisch, verlassen oder zerstört führt, zählen nicht als Ort',
        'Записи, помеченные GeoNames как часть другого места либо как исторические, заброшенные или разрушенные, местом не считаются',
        'Los registros que GeoNames marca como parte de otro lugar, o como históricos, abandonados o destruidos, no cuentan como lugar')
        + ' (−' + u.notACity.toLocaleString() + ')'));
    }
    const seen = new Set();
    for (const s of res.sources) {
      const what = (typeof s.what === 'string') ? s.what : L.arr(s.what);
      const k = what + '|' + s.src; if (!s.src || seen.has(k)) continue; seen.add(k);
      /* (#R620) …and HOW, not only WHERE FROM (see `origin` at the column registry). */
      h += line(esc((what === s.src ? what : what + ' — ' + s.src) + (s.origin ? (' · ' + originLabel(s.origin)) : '')));
    }
    for (const c of res.caps) {
      h += line((icon('warning')+' ') + esc(L.arr(c.what) + ' — ' + L('limited to', '制限', 'begrenzt auf', 'ограничено до', 'limitado a')
        + ' ' + c.cap.toLocaleString() + (c.of ? (' / ' + c.of.toLocaleString()) : '')));
    }
    if (res.ranking) {
      h += line(esc(colName(res.columns.find((c) => c.id === res.ranking.column)) + ' · '
        + res.ranking.measured.toLocaleString() + ' / ' + res.ranking.candidates.toLocaleString() + ' '
        + L('candidates measured for ranking', '件の候補を順位付けのために実測')));
    }
    for (const filter of res.elevationFilters) {
      h += line(esc(filter.measured.toLocaleString() + ' / ' + filter.candidates.toLocaleString() + ' '
        + L('candidates measured for the elevation condition', '件の候補を標高条件のために実測')));
    }
    for (const search of res.earthquakeSearches) {
      const scope = search.radiusKm != null ? L('radius per location', '地点ごとの半径') + ' ' + search.radiusKm + ' km'
        : search.coverage[0]?.scope?.bbox?.join(', ');
      h += line(esc(search.label + ' · ' + search.window.startTime + ' → ' + search.window.endTime + ' · '
        + (scope ? scope + ' · ' : '')
        + search.incomplete.toLocaleString() + ' / ' + search.candidates.toLocaleString() + ' '
        + L('search candidates with missing or incomplete coverage', '件で地震検索が未取得または不完全')));
    }
    for (const n of res.notes) h += line(esc(n));
    return '<div style="margin-top:8px;padding-top:7px;border-top:1px solid rgba(128,128,128,0.16);">' + h + '</div>';
  }

  /* the dispatch face: run the spec, draw the rows, answer with the table and the method */
  /* ══ (atlas-os) WHAT EACH ANSWERED QUERY RESOLVED, ANNOUNCED TO WHOEVER FILES THE TURN ═══════════
     The investigation notebook (js/atlas-notebook.js) stores the ROWS a query answered with, so that the
     same question asked again later can be compared row by row — added, gone, changed — by code, not by a
     model re-reading two tables. The table HTML is not that record: it is formatted for one reader at one
     moment. This is the result as data — the spec that produced it, every row's identity and the values of
     the columns it printed, the counts — stamped with when it was answered, and put on the kernel bus
     (the same bus every operation's lifecycle goes to). Nothing is kept here: a listener that wants it
     keeps it, and with no listener it is gone, so this module holds no second copy of any answer. */
  function compactResult(res) {
    const cols = (res.columns || []).filter((c) => c.id !== 'name');
    const num = (v) => (typeof v === 'number' && isFinite(v)) ? v : (v == null ? null : String(v));
    const rnd = (x) => (x != null && isFinite(x)) ? Math.round(x * 1e5) / 1e5 : null;
    const result = {
      at: Date.now(), key: res.resultKey, spec: JSON.parse(JSON.stringify(res.spec || {}, (k, v) => String(k).slice(0, 2) === '__' ? undefined : v)),
      table: res.table, tableLabel: tableName(TABLES[res.table]), offered: res.offered,
      ...(res.summary ? { summary: res.summary } : { matched: res.matched }),
      columns: cols.map((c) => ({ id: c.id, label: colName(c), unit: c.unit || '', ...c.gisMeaning })),
      rows: res.rows.map((r) => {
        const v = {}; cols.forEach((c) => { v[c.id] = num(r.v[c.id]); });
        const row = { id: String(r.id != null ? r.id : (r.name + '@' + r.lat + ',' + r.lng)), name: r.name || '', iso2: r.iso2 || '', lat: rnd(r.lat), lng: rnd(r.lng), v,
          period: r._p?.observationPeriod, year: r._p?.year };
        for (const label of res.spatialLabels || []) {
          const hit = r.joins?.[label];
          if (hit) (row.joins ||= {})[label] = { count: hit.count, km: hit.km, complete: hit.complete };
        }
        for (const search of res.earthquakeSearches || []) {
          const hit = search.radiusKm != null && r.joins?.[search.label];
          if (!hit) continue;
          (row.joins ||= {})[search.label] = { count: hit.count, km: hit.km, complete: hit.complete, nearest: hit.nearest };
        }
        return row;
      }),
      unapplied: (res.unapplied || []).slice(),
      ranking: res.ranking,
      elevationFilters: res.elevationFilters,
      earthquakeSearches: res.earthquakeSearches, partialSources: res.partialSources,
      universe: res.universe, processingComplete: res.processingComplete, datasetSources: res.datasetSources,
      sources: (res.sources || []).map((s) => ({ what: (typeof s.what === 'string') ? s.what : L.arr(s.what), src: s.src || '' })),
    };
    const content = res.summary ? [res.summary] : [result.columns, result.rows];
    if (result.datasetSources?.length) content.push(result.datasetSources);
    result.version = jobDataVersion(content);
    if (res.summary) return result;
    result.resultSets = [{ path: ['rows'], complete: res.completeRows === true, count: result.rows.length,
      scope: { query: result.spec, universe: res.universe, windows: res.earthquakeSearches?.map((search) => search.window) },
      version: jobDataVersion([result.version, res.resultKey ?? null, res.baseSource ?? null, res.earthquakeSearches?.map((search) => search.window) ?? []]) }];
    return result;
  }
  /* ══ (atlas-cited-answers) WHERE EACH PRINTED COLUMN'S NUMBERS CAME FROM, AS DATA ═══════════════════
     The method line under the table names a source per column for the READER; this is the same fact for the
     answer's source list (js/atlas-answer-sources.js), which marks a number in Atlas's prose with the column it
     equals. One item per printed column of numbers: the source measuring it named (`colSrc`), else the table's
     (an intrinsic column IS the table's record). `values` are the numbers the printed rows carry, unrounded — the
     matcher compares at the prose's own precision. A column with no source is not listed: an item without an
     author would claim one. */
  function provenanceOf(res, version) {
    const out = [];
    for (const c of res.columns || []) {
      if (c.id === 'name' || (c.kind && c.kind !== 'number')) continue;
      const src = (res.colSrc && res.colSrc[c.id]) || res.baseSource || '';
      if (!src) continue;
      const facts = [];
      for (const r of res.rows || []) {
        const value = r.v[c.id];
        if (Number.isFinite(value)) facts.push({ subjectId: r.id, geography: r.name, value, period: r._p?.observationPeriod || r._p?.year });
      }
      out.push({ kind: 'number', what: c.label, column: c.id, of: TABLES[res.table] ? TABLES[res.table].label : res.table, unit: c.unit || '',
        source: src, version, origin: c.origin || 'raw', values: facts.map((f) => f.value), facts });
    }
    return out;
  }
  function announce(result) { try { window.IntMapOS.emit({ kernel: 'query', phase: 'answered', result }); } catch (_) { } }

  /* every table a query can name, with what it holds — what `{"list":true}` answers, so the tables are
     discovered from the registry at the moment they are asked about, never from a list in the prompt */
  async function tableListing() {
    await ensureShipped();
    syncUserTables();
    return Object.keys(TABLES).map((id) => {
      const T = TABLES[id];
      const cols = tableColumnIds(id).map((k) => { const c = columnFor(id, k); return c ? { id: k, label: colName(c), unit: c.unit || '' } : { id: k }; });
      const src = (T.decl && T.decl.source) || {};
      return { id, title: tableName(T), rows: T.decl ? T.decl.count : null, source: T.source || '', geo: T.geo !== false, columns: cols,
        completeness: src.completeness || null, gaps: src.gaps || null };
    });
  }
  async function answer(a, ui) {
    const U = ui || {};
    if (a && (a.list === true || a.from === '?')) {
      const ls = await tableListing();
      /* (atlas-result-delivery) a note several tables share (the three Japan tables of one file each carried the file's gaps and completeness) is said once, at its first table */
      const _said = new Set();
      ls.forEach((t) => { const own = (t.gaps || []).concat(t.completeness ? [t.completeness] : []).filter((x) => { if (_said.has(x)) return false; _said.add(x); return true; }); t._notes = own; });
      const html = ls.map((t) => '<div style="margin:4px 0;"><b>' + esc(t.id) + '</b> — ' + esc(t.title) + (t.rows != null ? ' · ' + Number(t.rows) + ' rows' : '')
        + '<br><span style="color:var(--text-muted);font-size:11px;">' + esc(t.columns.map((c) => c.id + (c.unit ? ' [' + c.unit + ']' : '') + (c.label && c.label !== c.id ? ' = ' + c.label : '')).join(' · ')) + '</span>'
        + (t.source ? '<br><span style="color:var(--text-muted);font-size:10.5px;">' + esc(t.source) + '</span>' : '')
        + (t._notes.length ? '<br><span style="color:var(--text-muted);font-size:10.5px;">' + esc(t._notes.join(' · ')) + '</span>' : '') + '</div>').join('');
      return { ok: true, html: IntMapSafe.trusted(html), result: { ok: true, tables: ls.map((t) => { const c = Object.assign({}, t); delete c._notes; return c; }) } };
    }
    const res = await run(a, U.signal);
    if (!res.ok) {
      /* ⚠ (#R740) THE REFUSAL HAS TO BE ACTIONABLE. Whoever wrote the query — the planner, usually
         — can only get it right on the second attempt if this says WHICH name failed and WHAT this
         table calls its columns. «使える表は…» answered a different question (the table was fine;
         the column was not) and left the only way forward as guessing again. Every column id is
         printed, counted off the registry rather than listed here. */
      if (res.error === 'unknown-column') {
        const tn = TABLES[res.table] ? tableName(TABLES[res.table]) : res.table;
        return { ok: false, html: IntMapSafe.trusted(('<div style="font-size:11.5px;color:#ff9f0a;margin:3px 0;font-weight:600;">'+icon('warning')+' ')
          + esc(tn + ' · ' + (res.unknown || []).join(', ') + ' — '
            + L('no such column, so this query was NOT answered',
              'という列は無いため、この問い合わせには回答していません',
              'keine solche Spalte — die Abfrage wurde NICHT beantwortet',
              'нет такого столбца — запрос НЕ выполнен',
              'no existe esa columna — la consulta NO se ha respondido'))
          + '</div><div style="font-size:11px;color:var(--text-muted);margin:2px 0;">'
          + esc(L('The columns this table has are', 'この表で使える列は次のとおりです',
            'Die Spalten dieser Tabelle sind', 'Столбцы этой таблицы', 'Las columnas de esta tabla son')
            + ': ' + (res.columns || []).join(', ')) + '</div>') };
      }
      if (res.error === 'earthquake-catalogue-unavailable') {
        return { ok: false, result: res, html: IntMapSafe.trusted('<div>' + esc(L('The earthquake catalogue could not be read.',
          '地震カタログを取得できませんでした。')) + '</div>') };
      }
      return { ok: false, html: IntMapSafe.trusted(('<div style="font-size:11.5px;color:#ff9f0a;margin:3px 0;font-weight:600;">'+icon('warning')+' ')
        + esc(L('This query names something IntMap does not have. The tables it does have are',
          'この問い合わせは IntMap に無いものを指しています。使える表は次のとおりです',
          'Diese Abfrage nennt etwas, das IntMap nicht hat. Vorhandene Tabellen',
          'Запрос называет то, чего в IntMap нет. Доступные таблицы',
          'La consulta nombra algo que IntMap no tiene. Las tablas disponibles son')
          + ': ' + (res.tables || Object.keys(TABLES)).join(', ') + ' (' + (res.error || '') + ')') + '</div>') };
    }
    const table = TABLES[res.table];
    const source = res.datasetSources.find((item) => item.id.toLowerCase() === res.table);
    const wantPins = table.geo && U.pin !== false && IntMapGeoEngine?.render?.available?.() !== false;
    const PIN_CAP = 40;   /* every pin costs js/app-body.js an elevation lookup — bounded, and said so */
    if (source && wantPins && !needsQueryGeometry(a) && table.geometryAt && table.currentVersion() === source.version) {
      let shapes;
      try {
        shapes = [];
        for (const row of res.rows.slice(0, PIN_CAP)) {
          U.signal?.throwIfAborted();
          shapes.push(await table.geometryAt(row._index));
        }
      } catch (_) {
        shapes = null;
        res.notes.push(L('The matching attributes were read, but their map coordinates could not be loaded.',
          '条件に合う属性を取得しましたが、地図上の座標は読み込めませんでした。'));
      }
      if (shapes && table.currentVersion() === source.version && !U.signal?.aborted) {
        for (const [i, shape] of shapes.entries()) Object.assign(res.rows[i], queryGeometry(shape));
      }
    }
    const compact = compactResult(res);
    announce(compact);
    if (res.summary) {
      const { output, count, exists, complete } = res.summary;
      const label = output === 'exists'
        ? exists == null ? L('The observed data does not establish whether a match exists.', '取得できたデータでは該当の有無を確定できません。')
          : exists ? L('At least one row matches.', '条件を満たす行があります。') : L('No row matches.', '条件を満たす行はありません。')
        : count == null ? L('The count could not be established.', '件数を確定できません。')
          : (complete ? L('Matching rows', '該当件数') : L('Observed matching rows', '確認できた該当件数')) + ' · ' + count.toLocaleString();
      return { ok: true, html: IntMapSafe.trusted('<div>' + esc(label) + '</div>' + methodHtml(res)),
        objectIds: [], resultKey: res.resultKey, result: res, compact, provenance: provenanceOf(res, compact.version) };
    }
    /* the rows go ON THE MAP — a query about places whose answer is only text is half an answer */
    const ids = [];
    if (wantPins) {
      if (res.rows.length > PIN_CAP) res.caps.push({ what: LA('Pins drawn', '地図に打つピン', 'Gesetzte Pins', 'Поставлено меток', 'Pines dibujados'), cap: PIN_CAP, of: res.rows.length });
      for (const r of res.rows.slice(0, PIN_CAP)) {
        if (r.lng == null) continue;
        const bits = res.columns.filter((c) => c.id !== 'name').map((c) => colName(c) + ': ' + String(fmt(c, r.v[c.id])).replace(/&[a-z]+;/g, ' '));
        try { const id = HOST.addPin(r.lng, r.lat, { title: r.name, description: bits.join(' · '), source: 'IntMap · ' + tableName(TABLES[res.table]) }); if (id != null) ids.push(String(id)); } catch (_) { }
      }
      try {
        const bb = bboxOf(res.rows, 0);
        if (bb && IntMapGeoEngine && IntMapGeoEngine.hasRenderer()) {
          IntMapGeoEngine.camera.fitBounds([[bb[0], bb[1]], [bb[2], bb[3]]], { padding: 60, maxZoom: 6, duration: 900 });
        }
      } catch (_) { }
    }
    const title = '<div style="font-size:12.5px;font-weight:650;margin:2px 0 5px;">'
      + esc(res.matched.toLocaleString() + ' ' + tableName(TABLES[res.table]))
      + (res.matched > res.rows.length ? ('<span style="font-weight:400;color:var(--text-muted);"> · '
        + esc(L('showing', '表示', 'gezeigt', 'показано', 'mostrando') + ' ' + res.rows.length) + '</span>') : '')
      + '</div>';
    /* ⚠⚠ THE HEADLINE HAS TO CARRY THE HOLE. A table of 69 rows under a question that asked for
       three conditions, when one of them could not be evaluated, reads as 69 answers — and the
       reader has no way to know unless it is said BEFORE the numbers, not under them. */
    const gap = res.unapplied.length ? (('<div style="font-size:11.5px;color:#ff9f0a;margin:3px 0;font-weight:600;">'+icon('warning')+' ')
      + esc(L('These conditions could NOT be evaluated in this session and are NOT reflected in the rows below',
        'このセッションでは次の条件を評価できず、下の行には反映されていません',
        'Diese Bedingungen konnten NICHT ausgewertet werden und sind unten NICHT berücksichtigt',
        'Эти условия НЕ удалось проверить, и в строках ниже они НЕ учтены',
        'Estas condiciones NO pudieron evaluarse y NO están reflejadas abajo')
        + ': ' + res.unapplied.join(', ')) + '</div>') : '';
    const partial = [];
    if (res.partialSources?.length) partial.push(L('Source coverage is partial. Counts include only observed records.', '一部のデータを取得できていません。件数は取得できた記録の範囲です。'));
    if (res.datasetSources.some((source) => source.stale)) partial.push(L('Some results were computed from an earlier input version.',
      '以前の入力版で計算された結果が含まれています。'));
    if (res.ranking && !res.ranking.complete) partial.push(L('The ranking is incomplete and covers only candidates with measured values.',
      '順位は実測値のある候補に限られ、全候補の順位は確定できません。'));
    if (res.elevationFilters.some((f) => f.measured < f.candidates)) partial.push(L('The elevation condition has unmeasured candidates.',
      '標高条件に未計測の候補があります。'));
    if (res.earthquakeSearches.some((s) => s.incomplete)) partial.push(L('Earthquake coverage is incomplete. Counts and nearest events reflect available records.',
      '地震検索に欠測があります。件数と最寄りの地震は取得できた記録に基づきます。'));
    const coverageWarning = partial.length ? '<div style="font-size:11.5px;color:#ff9f0a;margin:3px 0;font-weight:600;">'
      + icon('warning') + ' ' + esc(partial.join(' ')) + '</div>' : '';
    const none = res.matched ? '' : '<div style="font-size:11.5px;color:var(--text-muted);margin:3px 0;">'
      + esc(!res.completeRows ? L('No matching rows were observed with the available data.',
        '取得できたデータでは該当する行を確認できませんでした。') : L('No row satisfies every condition. Every condition was actually evaluated — see the method below.',
        'すべての条件を満たす行はありませんでした。各条件は実際に評価しています（下の判定方法）。',
        'Keine Zeile erfüllt alle Bedingungen — jede wurde tatsächlich ausgewertet.',
        'Ни одна строка не удовлетворяет всем условиям — каждое было действительно проверено.',
        'Ninguna fila cumple todas las condiciones — cada una fue evaluada.')) + '</div>';
    return { ok: true, html: IntMapSafe.trusted(gap + coverageWarning + title + (res.matched ? tableHtml(res) : none) + methodHtml(res)),
      objectIds: ids, resultKey: res.resultKey, result: res, compact, provenance: provenanceOf(res, compact.version) };
  }

  const API = { run, answer, catalogue, colName, tableName, distKm, human,
    /* (atlas-os) the record `announce` puts on the bus, built for a run the caller made itself (js/atlas-cap-notebook.js compare) */
    compact: (res) => (res && res.ok) ? compactResult(res) : null,
    bind: (deps) => { D = deps || {}; _iso2to3 = null; _nameTo3 = null; return API; },
    tables: () => { syncUserTables(); return Object.keys(TABLES); }, tableListing, ensureShipped, columnFor, syncUserTables };
  window.IntMapQuery = API;
  return API;
}
