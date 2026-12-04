/* ============================================================================
 *  IntMap · THE DATASET REGISTRY — window.IntMapData   (#R729)
 * ----------------------------------------------------------------------------
 *  「地図に載せたデータ」と「分析できるデータ」が別々の仕組みになっていた。
 *
 *  Before this file the program had two unrelated notions of "a dataset":
 *
 *    · js/geo-import.js → js/map-ui.js made a MapLibre source (ugj-<n>) and three draw layers.
 *      What was kept afterwards was a row in the import list: label, colour, source id. The
 *      features were inside the renderer; the attributes were strings; nothing could ask the
 *      import a question.
 *    · js/atlas-query.js has TABLES — five built-in records that CAN be filtered, joined and
 *      ordered. Its FROM clause names one of those five. A file the reader dropped on the map was
 *      not one of them, and no code path could make it one.
 *
 *  So 「CSV を落としたら地図に出る」 and 「その CSV を他のデータと同じように分析できる」 were
 *  two different mechanisms, and the second one had no entrance.
 *
 *  ══ WHAT A DATASET IS HERE ════════════════════════════════════════════════════════════════════
 *  One record per body of data, whatever produced it — a file the reader dropped, a built-in
 *  record, or the OUTPUT OF AN ANALYSIS. That last one is the point: an op's result is registered
 *  the same way an import is, so it is the input of the next op with no special case.
 *
 *      { id, title, kind:'vector', geometryType, crs, sourceCrs, fields[], count, time,
 *        features(), provenance, createdAt }
 *
 *  ⚠ AND SINCE #R735 THERE IS A SECOND PAYLOAD: `kind:'raster'` carries a numeric grid instead of
 *  features (see addRaster). Everything around it — ids, provenance recipes, lineage, `stale` — is
 *  the same machinery, which is what makes 「区域内の標高分布」 a composition of ops rather than
 *  another bespoke feature. The samples live behind raster(), the way features live behind features().
 *
 *  ⚠ `time` IS PART OF THE CONTRACT SINCE #R735, and null is one of its values: 「時刻の宣言が無い」
 *  is not 「時刻が無い」. A declaration is verified against the data and refused by name when it does
 *  not hold (`timeRefused`), because a time field that is filled in by whoever wrote the caller is a
 *  claim with no author behind it. See the `── time ──` block.
 *
 *  ⚠ THE FIELD TYPES ARE MEASURED, NOT GUESSED FROM THE COLUMN NAME. A column is `number` when
 *  every non-empty value in it parses as a finite number, `date` when every non-empty value parses
 *  as a date, `text` otherwise — and the count of empty cells is carried next to the verdict. A
 *  name list would be the case-by-case shape .agents/rules/no-ad-hoc-hardcoding.md forbids: it
 *  decides about the column the author happened to think of and silently mis-types the next one.
 *  Measuring answers for the column that arrives tomorrow as well.
 *
 *  ⚠ `crs` IS ALWAYS EPSG:4326 AND `sourceCrs` IS WHAT ARRIVED. Everything downstream — the
 *  renderer, the ops, point-in-polygon — assumes lng/lat degrees, so the registry states that as a
 *  value rather than leaving each reader to assume it. `sourceCrs` is null when the bytes did not
 *  say; that is «not stated», which is not the same claim as «it was 4326».
 *
 *  ⚠ PROVENANCE IS NOT A LABEL, IT IS THE RECIPE. {kind:'op', op, inputs:[id…], params:{…}} is
 *  enough to RUN the step again — which is what js/gis-project.js reloads, and what lets a reader
 *  change 5 km to 10 km without repeating the work by hand. An import carries {kind:'import',
 *  file, licence, url} instead, because there is nothing to re-run: the bytes are the origin.
 *
 *  ⚠ FEATURES ARE BEHIND A FUNCTION. A dataset may hold tens of thousands of features; the list
 *  panel, the chain view and the query bridge all want the METADATA and not the geometry.
 *  features() is the only door that materialises it, so «what datasets exist» costs nothing.
 *
 *  ══ #R738 — A TABLE WITH NO GEOMETRY, AND VALUES THE READER CAN CHANGE ════════════════════════
 *  ⚠ THERE IS NO THIRD PAYLOAD, AND THAT IS A DECISION. 「座標を持たない統計表」 is a vector record
 *  whose features carry `geometry:null`: the rows are rows, so filter, timeWindow, the query bridge,
 *  the project save, provenance, lineage and `stale` all work on it with NOT ONE LINE ADDED. A
 *  `kind:'table'` would have meant repeating, for a third payload, the per-slot `kinds` sorting that
 *  #R735 had to do across nine ops when the grid arrived — and it would have made 「幾何を持つ行と
 *  持たない行が混ざった 1 つのファイル」 unrepresentable, which is what a CSV with blank coordinate
 *  cells actually is. What such a record DOES need is a field that says so, because `geometryType`
 *  cannot: it answers `null` for 「地物が 0 件」 and `null` for 「4 万行あるがどれも幾何を持たない」,
 *  and an op that needs shapes has to tell those apart. So `withGeometry` is MEASURED next to
 *  `count` — not taken from what the caller declared, the same rule the fields and the time
 *  declaration follow. `count - withGeometry` is the number of rows with nothing to draw, and a
 *  record where both are non-zero states the mixture rather than picking a side.
 *  ⚠ IT IS NULL ON A RASTER, not 0 — see addRaster.
 *
 *  ⚠ VALUES CAN BE EDITED, AND WHAT THE EDIT LAYER REFUSES IS THE POINT OF IT (see editable()):
 *  an op's output is not editable, because its provenance is a RECIPE and js/gis-project.js re-runs
 *  it — an edit there would be silently erased by the next setParams, and until then the record
 *  would no longer be what its own recipe produces. A grid is not editable (pixels are not
 *  attributes). A `stale` record is not editable, for the reason js/gis-ops.js refuses it as an
 *  input: the staleness would stop being visible.
 *  ⚠ UNDO IS THE INVERSE OPERATION, NOT A SNAPSHOT. The history holds {index, field, previous value}
 *  and, for a column, the sparse list of the cells that were actually there. A snapshot per edit
 *  would be 40,000 features copied twenty times to undo twenty cells; history().bytes measures what
 *  is actually held, so the claim is checkable rather than asserted here.
 *  ⚠ UNDO LIVES IN THE SESSION ONLY. js/gis-project.js saves an import as its BODY (features
 *  verbatim, via rec.features()), so an edited value is already in the save — but a saved undo stack
 *  would be a second history of a file whose features it no longer matches the moment the reader
 *  drops a newer copy, and IndexedDB would be holding the reader's keystrokes rather than their data.
 * ==========================================================================*/

import { inheritRasterBand } from './gis-raster.js';

export function makeGisDatasets() {
  return (function () {

    /* id → record. Insertion order is the order the reader sees; Map keeps it. */
    const DS = new Map();
    const INVENTORY = new WeakMap();
    let seq = 0;
    const subs = [];

    /* ══ (atlas-completion-verdict) WHO OPENED THE CONTENTS, AND WHEN ═══════════════════════════════
       id → the last moment one of a record's payload doors (features / read / chunks / chunksAsync /
       attributeRows) was called. js/atlas-held-data.js read 「did this turn use the data it held?」 off
       the turn's results by searching their JSON for the id — so `ds-1` was «used» whenever `ds-10`
       was, a read that FAILED with the id in its error was «used», and a real read behind 400 000
       characters of earlier results was «unused». Two facts replace the search, both stated here:
         · readRecord() — the one shape an operation reports a read in ({id, version, op, ok}), filled
           with the version THIS registry holds. js/gis-ops.js run(), js/gis-atlas.js and
           js/compute-sandbox.js put it on their results; nothing else spells the shape.
         · lastOpened() — whether ANY door of the record has been opened since a moment. It does not
           say by whom (a panel reads too), so it is only ever used for the one claim it can prove:
           a record whose doors were never opened was read by nobody.
       `raster()` is not a door: it answers the record itself (metadata), and `read(band)` is where
       the samples are. */
    const OPENED = new Map();
    function doors(rec) {
      for (const k of ['features', 'read', 'chunks', 'chunksAsync', 'attributeRows', 'geometryAt', 'readWindow', 'mapValues']) {
        const fn = rec[k];
        if (typeof fn !== 'function') continue;
        rec[k] = function () { OPENED.set(rec.id, Date.now()); return fn.apply(this, arguments); };
      }
      Object.defineProperty(rec, 'checkpointDeclarations', { value: () => declarations(rec.id) });
      Object.defineProperty(rec, 'checkpointIsCurrent', { value: version => DS.get(rec.id) === rec && !rec.stale && versionOf(rec) === version });
      return rec;
    }
    /* The version a read is of: the record is born once (a rebuild is a new record with a new
       createdAt — see invalidate), and a reader's edit is counted on its provenance (noteEdit). */
    function versionOf(rec) {
      if (!rec) return null;
      const e = rec.provenance && rec.provenance.edits;
      const n = e && typeof e.count === 'number' && isFinite(e.count) ? e.count : 0;
      const semanticRevision = rec.provenance?.semanticRevision;
      return String(+rec.createdAt || 0) + (n ? '+e' + n : '') + (semanticRevision ? '+s' + semanticRevision : '');
    }
    function readRecord(id, op, ok, why) {
      const rec = id == null ? null : DS.get(String(id));
      const out = { id: rec ? rec.id : String(id), version: versionOf(rec), op: String(op == null ? '' : op), ok: !!ok };
      if (!ok && why != null && why !== '') out.why = String(why);
      return out;
    }

    function emit(what, ds) {
      for (const fn of subs.slice()) { try { fn(what, ds); } catch (_) { } }
    }

    /* ── field typing ───────────────────────────────────────────────────────────────────────── */

    /* ══ (#R819) THE RULE IS ONE FUNCTION, AND IT CLOSES OVER NOTHING ════════════════════════════
       「この文字列は数か」 is this file's decision, and since #R819 it is asked from TWO threads: the
       app's, and a Worker's, because js/gis-expr.js evaluates an expression over rows off the main
       thread and every comparison in it goes through this verdict. js/gis-worker.js ships a function
       by evaluating ITS OWN SOURCE TEXT in the other thread, so a rule that reached for a name in the
       module around it (`asNumber` reached for `leadingZero`, which is not in its own text) arrived
       there unbound — refused by name as `job-not-self-contained`, and the only way past that refusal
       would have been a SECOND spelling of the rule inside the job. That is the drift
       .agents/rules/no-ad-hoc-hardcoding.md §2-3 describes in full: a column that compares one way in
       the panel and another way in a worker, with both implementations green.
       ⚠ SO THE RULE MOVED INSIDE ONE FACTORY, AND NOTHING ABOUT IT CHANGED. Every regex, every
       branch and every verdict below is the #R735/#R774 rule verbatim; what changed is that the
       helpers it needs (`leadingZero`, `paddedNumeral`) are now in the same text as the functions
       that use them. The module calls `RULE.*` below — this is still ONE implementation, with two
       callers, which is why 「両方が同じだけ間違っていれば緑」 is not available here.
       ⚠ AND IT IS HANDED OVER AS THE FACTORY ITSELF (see the API's `numberRuleFactory`), never as
       the built object: js/gis-worker.js can carry a function's source and cannot carry a closure's
       captured state, so a caller that passed `RULE` would be passing three functions whose free
       names are inside a call frame that does not exist in the other thread. */
    function numberRuleFactory() {

    /* A value is "empty" when there is nothing to type: null, undefined, or a string of spaces.
       Empty cells never decide a type — a column of 900 numbers and 3 blanks is a number column
       with 3 blanks, and saying text there would take arithmetic away from the whole column. */
    function isEmpty(v) { return v == null || (typeof v === 'string' && v.trim() === ''); }

    /* ⚠ A ZERO-PADDED CELL IS A CODE, NOT A NUMBER (#R735). `"01100"` is 札幌市中央区 and `"1100"`
       is nothing at all; decimal notation carries no insignificant leading zeros, so a cell that has
       one was written by something that was spelling an IDENTIFIER. Before this rule the regex below
       accepted it, the column typed as `number`, and every comparison in js/gis-ops.js goes through
       asNumber — which made `"01100" == "1100"` TRUE, would have joined a statistic onto the wrong
       municipality, and printed a min/max for a column that has no magnitude. The import never lost
       the digits (js/geo-import.js keeps every cell as a string); what was lost was the VERDICT.
       ⚠ THE RULE IS THE NOTATION, NOT A LIST OF CODE COLUMNS. A name list (`/code|id|_cd$/`) is the
       case-by-case shape .agents/rules/no-ad-hoc-hardcoding.md forbids, and it would mis-type the
       next country's spelling of 「市区町村コード」. `0`, `0.5`, `-0.25`, `0e3` stay numbers — their
       zero is significant. `01`, `00`, `+007` are not numbers. */
    function leadingZero(s) { return /^[+-]?0\d/.test(s); }

    function asNumber(v) {
      if (typeof v === 'number') return isFinite(v) ? v : null;
      if (typeof v !== 'string') return null;
      const s = v.trim().replace(/ /g, '');
      if (s === '') return null;
      /* A number is the whole cell or it is not a number. "12 km" is text: parseFloat would call it
         12 and the column would start pretending it can be summed. */
      if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) return null;
      if (leadingZero(s)) return null;
      const n = Number(s);
      if (/^[+-]?\d+$/.test(s) && !Number.isSafeInteger(n)) return null;
      return isFinite(n) ? n : null;
    }

    /* Dates are accepted only in forms that state the year first (ISO-8601 and its date-only and
       year-month prefixes). ⚠ Date.parse alone would accept 「東京」 in some engines and would read
       03/04/2020 as one of two different days depending on the locale of whoever runs it — a column
       whose meaning changes with the reader is worse than a text column. */
    /* ⚠⚠⚠ THE SHAPE IS NOT THE CALENDAR (#R774). `2026-02-30` has the shape of a date and Date.parse
       answers 2026-03-02 for it, because ISO-8601 parsing in ECMA-262 carries the overflow instead of
       refusing it — so a cell stating a day that never existed became a different, real day, and the
       column typed as `date` with nothing said. The same rule silently turned a common-year 2/29 into
       3/1 and 4/31 into 5/1. What is asked here is a ROUND TRIP: the year, month and day the cell
       STATES are rebuilt in UTC, and the value is accepted only when the rebuilt date states them
       back. A month table would have to grow a leap-year exception; the round trip already has one,
       because the calendar the engine implements is the one being asked.
       ⚠ THE DATE PART IS CHECKED ALONE, without the time or the zone. `2026-02-30T00:00+09:00` names
       a local day, and rebuilding the instant in UTC would compare against the day next door — so the
       verdict would depend on the offset rather than on the calendar. The instant itself is still the
       one Date.parse read, zone and all. */
    const timeFormatters = new Map();
    function timeFormatter(zone) {
      if (timeFormatters.has(zone)) return timeFormatters.get(zone);
      try {
        const formatter = new Intl.DateTimeFormat('en-US', {
          timeZone: zone, calendar: 'iso8601', era: 'short', numberingSystem: 'latn', hourCycle: 'h23',
          year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
        });
        timeFormatters.set(zone, formatter);
        return formatter;
      } catch (_) { return null; }
    }

    function localInstant(wall, zone) {
      const format = zone && timeFormatter(zone);
      if (!format) return null;
      const asWall = (instant) => {
        const parts = Object.fromEntries(format.formatToParts(instant).map(({ type, value }) => [type, value]));
        const date = new Date(0);
        date.setUTCFullYear(parts.era === 'BC' ? 1 - +parts.year : +parts.year, +parts.month - 1, +parts.day);
        date.setUTCHours(+parts.hour, +parts.minute, +parts.second, 0);
        return +date;
      };
      const seconds = Math.floor(wall / 1000) * 1000;
      // Check offsets around the transition and accept only a unique round trip.
      const day = 86400000;
      const offsets = new Set([seconds - day, seconds, seconds + day].map((probe) => asWall(probe) - probe));
      const matches = [...offsets].map((offset) => seconds - offset).filter((instant) => asWall(instant) === seconds);
      return matches.length === 1 ? matches[0] + wall - seconds : null;
    }

    function asDate(v, zone) {
      if (v instanceof Date) return isFinite(+v) ? +v : null;
      if (typeof v !== 'string') return null;
      const s = v.trim();
      const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2})(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?)?)?$/.exec(s);
      if (!m) return null;
      const local = /[T ]/.test(s) && !/(?:Z|[+-]\d{2}:?\d{2})$/.test(s);
      if (local && !zone) return null;
      const y = Number(m[1]), mo = m[2] == null ? 1 : Number(m[2]), da = m[3] == null ? 1 : Number(m[3]);
      /* ⚠ setUTCFullYear, NOT Date.UTC — the rule momentOf's utcYear() states and the reason #R602
         paid for: Date.UTC maps a year below 100 onto 1900+y, and `0005-03-01` is a year 5 date. */
      const probe = new Date(0);
      probe.setUTCFullYear(y, mo - 1, da);
      probe.setUTCHours(0, 0, 0, 0);
      if (!isFinite(+probe)) return null;
      if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== da) return null;
      const t = Date.parse(s.length === 4 ? s + '-01-01' : s.replace(' ', 'T') + (local ? 'Z' : ''));
      if (!Number.isFinite(t)) return null;
      return local ? localInstant(t, zone) : t;
    }

    /* Evidence for the verdict below: a cell made of digits that was refused as a number ONLY
       because of its leading zero. A column with 1,900 of them is a code column, and the count is
       what lets the panel say so instead of leaving the reader to wonder why 「番号なのに
       計算できない」. ⚠ Same notation rule as asNumber, asked once — a second spelling of it here
       would drift from the one that decides. */
    function paddedNumeral(v) {
      if (typeof v !== 'string') return false;
      const s = v.trim().replace(/ /g, '');
      return leadingZero(s) && /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s);
    }

    /* Walk the values of one column once and say what it is, with the evidence next to the verdict. */
    function columnEvidence() {
      return { filled: 0, nums: 0, dates: 0, padded: 0, min: null, max: null };
    }
    function measureCell(e, v) {
      if (isEmpty(v)) return;
      e.filled++;
      const n = asNumber(v);
      if (n != null) {
        e.nums++;
        if (e.min == null || n < e.min) e.min = n;
        if (e.max == null || n > e.max) e.max = n;
      } else if (paddedNumeral(v)) e.padded++;
      if (asDate(v) != null) e.dates++;
    }
    function describeColumn(name, { filled, nums, dates, padded, min, max }, total) {
      const empty = total - filled;
      /* ⚠ ORDER MATTERS AND IT IS NOT ARBITRARY: 2020 parses as both. A column of bare years is more
         useful as a number (it can be compared, summed, bucketed) and a reader who wants it as a
         time axis loses nothing, because the number IS the year. So number wins the tie. */
      let type = 'text';
      if (filled > 0 && nums === filled) type = 'number';
      else if (filled > 0 && dates === filled) type = 'date';
      const col = { name, type, empty, filled, total };
      if (type === 'number') { col.min = min; col.max = max; }
      if (padded > 0) col.padded = padded;
      return col;
    }

    function typeColumn(name, values) {
      const evidence = columnEvidence();
      let total = 0;
      for (const value of values) { measureCell(evidence, value); total++; }
      return describeColumn(name, evidence, total);
    }

      /* ⚠ THE THREE NAMES js/gis-expr.js ASKS FOR ARE THE FIRST THREE, and `asDate` travels with them
         because `typeColumn` asks it — a factory that returned only what the expression kernel names
         would be a factory whose `typeColumn` is a ReferenceError the moment it is rebuilt elsewhere.
         `paddedNumeral` is returned for the same reason it is counted: it is the EVIDENCE beside the
         verdict, and a second reader of it must ask this one rather than spell the notation again. */
      return {
        asNumber: asNumber, asDate: asDate, isEmpty: isEmpty,
        typeColumn: typeColumn, paddedNumeral: paddedNumeral, timeFormatter,
        columnEvidence, measureCell, describeColumn,
      };
    }

    /* ⚠ BUILT ONCE, HERE, AND THE MODULE CALLS NOTHING ELSE. The worker rebuilds the same factory
       from the same bytes; this thread holds the object it returns. Two constructions of the rule
       would be two rules the day one of them is edited. */
    const RULE = numberRuleFactory();
    const isEmpty = RULE.isEmpty;
    const asNumber = RULE.asNumber;
    const asDate = RULE.asDate;
    const typeColumn = RULE.typeColumn;

    /* The column set is the UNION over features, not the keys of the first one — a GeoJSON file may
       carry different properties per feature, and reading only feature 0 drops every column that
       starts later. */
    function valueBytes(value, seen) {
      if (value == null) return 8;
      if (typeof value === 'string') return 24 + 2 * value.length;
      if (typeof value !== 'object') return 8;
      if (ArrayBuffer.isView(value)) return 32 + value.byteLength;
      seen ||= new Set();
      if (seen.has(value)) return 8;
      seen.add(value);
      let bytes = 32;
      for (const key of Object.keys(value)) bytes += 16 + key.length * 2 + valueBytes(value[key], seen);
      return bytes;
    }

    function describeFields(features, footprint) {
      const columns = new Map();
      let total = 0;
      for (const row of features) {
        total++;
        const properties = row?.properties || {};
        if (footprint) {
          footprint.attributes += valueBytes(properties) + valueBytes(row?.id) + 48;
          if (!footprint.packed) footprint.positions += positionCount(row?.geometry);
        }
        for (const key of Object.keys(properties)) {
          if (!columns.has(key)) columns.set(key, RULE.columnEvidence());
          RULE.measureCell(columns.get(key), properties[key]);
        }
      }
      return Array.from(columns, ([key, evidence]) => RULE.describeColumn(key, evidence, total));
    }

    /* Point / LineString / Polygon when every feature agrees (Multi* counts as its singular, because
       an op that can clip a Polygon can clip a MultiPolygon), Mixed when they do not, null when
       there are no features. ⚠ An op that needs one kind asks for it and REFUSES a mixed dataset by
       name; it does not silently work on the subset it recognises. */
    function geometryKind(features, typeOf = feature => feature?.geometry?.type) {
      let kind = null;
      for (const feature of features) {
        const t = typeOf(feature);
        if (!t) continue;
        const base = String(t).replace(/^Multi/, '');
        if (kind == null) kind = base;
        else if (kind !== base) return 'Mixed';
      }
      return kind;
    }

    /* How many features actually carry a shape (#R738). ⚠ A ROW WITH NO GEOMETRY DOES NOT VOTE ON
       `geometryType` — 'Mixed' is the claim «two KINDS of shape are present», and answering it for a
       statistical table with one point in it would refuse that table from every op that needs
       polygons for a reason that is not true. So the absence is counted instead, beside `count`:
       `withGeometry === 0 && count > 0` is 「幾何を持たない行の束」, `0 < withGeometry < count` is a
       file where some rows have coordinates and some do not, and `count === 0` is an empty record.
       None of those three can be told apart from `geometryType` alone, which is null for all of them. */
    function countWithGeometry(features) {
      let n = 0;
      for (const f of features) if (f && f.geometry && f.geometry.type) n++;
      return n;
    }

    /* ── time ───────────────────────────────────────────────────────────────────────────────────
       ⚠ A DATASET HAD NO WAY TO SAY WHEN IT IS (#R735). The registry typed a column as `date` and
       stopped there: which column is the time axis, whether a row is an instant or a span, and what
       the time of a trajectory's 4,000th point is, were facts nothing could state — so 「この時間帯
       だけ」 and 「時間帯ごとに集計」 had no entrance, and js/gis-layers.js threw the layer's own
       time away when it made a dataset out of what is on the map.

       Four shapes, and `null` is one of them:

         null                                                 nothing was declared. NOT 「時刻が無い」.
         { kind:'instant',  field }                            one moment per feature
         { kind:'interval', startField, endField }              a span; either end may be empty = open
         { kind:'track',    timesField, elevationField }        one time (and height) PER POSITION
         { kind:'constant', start, end }                        the whole dataset is one moment/span
                                                                — a map layer's validity, a raster epoch

       ⚠ THE DECLARATION IS VERIFIED AGAINST THE DATA, AND A DECLARATION THAT DOES NOT HOLD IS
       REFUSED BY NAME. `timeRefused` carries why. The alternative — storing what the caller said —
       is the shape .agents/rules/historical-verification.md and the memory note
       「データが誰かが述べたことを主張してよいのは、誰かが述べたときだけ」 forbid: a `time` field
       that is present because somebody filled it in, with no author behind the claim.

       ⚠ THE TRACK CASE IS THE ONE THAT CANNOT BE TAKEN ON TRUST. A parallel array is only a time
       axis while its length equals the number of positions, and IntMap has a path that breaks
       exactly that: js/geodesy.js sanitizeFeatures DROPS a position it cannot fix (and flattens the
       third ordinate, which is why elevation is carried beside the coordinates rather than inside
       them). One dropped position silently shifts every later timestamp onto the wrong place. So the
       lengths are MEASURED, per feature, and one mismatch refuses the whole declaration. */

    function positionCount(geometry) {
      const g = geometry;
      if (g?.type === 'GeometryCollection') return (g.geometries || []).reduce((total, part) => total + positionCount(part), 0);
      if (!g || !g.coordinates) return 0;
      let n = 0;
      (function walk(c) {
        if (!Array.isArray(c)) return;
        if (typeof c[0] === 'number') { n++; return; }
        for (const x of c) walk(x);
      })(g.coordinates);
      return n;
    }

    /* A stated moment, from whatever the cell holds. A bare year is a number here (number wins the
       tie in typeColumn) and it is still a year, so it is read as one: the alternative is telling a
       reader with a column of 1889s that their dataset has no time in it. ⚠ The window is the WHOLE
       year — 1889 means 1889-01-01 to 1889-12-31, not midnight on New Year's Day — because that is
       what the cell says and narrowing it would answer a question nobody asked. */
    const YEAR_MIN = -9999, YEAR_MAX = 9999;

    /* ⚠ NOT Date.UTC(y, …) (#R602 was the round that paid for this). Date.UTC maps a year below 100
       onto 1900+y, so a dataset of Roman-era years would be silently stamped in the twentieth century
       and a BC year would not be expressible at all. setUTCFullYear has no such rule, and IntMap has
       layers that reach 紀元前. */
    function utcYear(y, end) {
      const d = new Date(0);
      if (end) { d.setUTCFullYear(y, 11, 31); d.setUTCHours(23, 59, 59, 999); }
      else { d.setUTCFullYear(y, 0, 1); d.setUTCHours(0, 0, 0, 0); }
      const t = +d;
      return isFinite(t) ? t : null;
    }
    function momentOf(v, zone) {
      /* ⚠ THE YEAR RULE IS ASKED FIRST, and that order is the whole of it. asDate accepts `1889` as
         a date — it is a legal ISO year-prefix — and answers 1889-01-01T00:00:00Z, so a year put
         through asDate first becomes ONE MILLISECOND. A dataset of years would then overlap almost no
         window a reader asks for: 「1889 年から 1890 年まで」 would keep a row stamped 1889 and drop
         one stamped 1890-06, because the second one's single instant is outside a span the first one
         starts. Asking the year rule first is what makes the year mean the year. */
      /* A four-digit string is read as a year even when it is zero-padded: `0005` is how ISO-8601
         spells the year 5, so the padding there is the notation and not the code-column notation
         asNumber refuses. Without this, `5` and `0005` — the same year — would get a whole year and a
         single millisecond. */
      const n = (typeof v === 'string' && /^\d{4}$/.test(v.trim())) ? Number(v.trim()) : asNumber(v);
      if (n != null && Number.isInteger(n) && n >= YEAR_MIN && n <= YEAR_MAX) {
        const s = utcYear(n, false), e = utcYear(n, true);
        if (s != null && e != null) return { start: s, end: e, year: n };
      }
      const d = asDate(v, zone);
      if (d != null) return { start: d, end: d };
      return null;
    }

    function fieldExists(features, name) {
      for (const f of features) { const p = (f && f.properties) || {}; if (Object.prototype.hasOwnProperty.call(p, name)) return true; }
      return false;
    }

    /* ⚠ A TIME DECLARATION IS REFUSED THROUGH THE SAME DECLARED SET AS EVERY OTHER REFUSAL. This path
       answers {time:null, refused} rather than {ok:false, why}, and it used to build that object with a
       private no() that never consulted REFUSALS — so a code this path returned but the list did not
       declare was a code no reader sentence was checked for (measured: removing 'time-constant-reversed'
       from REFUSALS failed nothing). The shape differs; the membership rule is the same one. */
    function refuseTime(why, detail) {
      if (REFUSALS.indexOf(why) < 0) throw new Error('gis-datasets: undeclared refusal code ' + why);
      return { time: null, refused: detail ? { why, detail } : { why } };
    }
    function declareTime(decl, features, positions) {
      if (decl == null) return { time: null, refused: null };
      if (typeof decl !== 'object') return refuseTime('time-declaration-not-an-object');
      const kind = String(decl.kind || '');
      const no = refuseTime;
      const zone = decl.timeZone == null ? null : String(decl.timeZone);
      if (zone != null && !RULE.timeFormatter(zone)) return no('time-zone-invalid', { timeZone: zone });
      const statedZone = zone == null ? {} : { timeZone: zone };

      if (kind === 'constant') {
        /* ⚠⚠⚠ (#R759) 正規化は冪等でなければならない。THIS BRANCH TURNS 「2020」 INTO A PAIR OF
           MILLISECONDS, and then refused its own output: momentOf reads a bare integer as a YEAR and
           1577836800000 is not one, so re-declaring a record's own `time` came back `time-unreadable`
           and the declaration was dropped. Nothing announced it — `timeRefused` was set and the record
           simply had no time any more. That is not a hypothetical path: js/gis-ops.js registers every
           grid output with its input's `time`, so masking, resampling or differencing a grid that
           SAID WHEN IT WAS produced a grid that did not, silently, on every run.
           ⚠ THE READING IS UNAMBIGUOUS, WHICH IS WHY IT IS SAFE. A number inside ±9999 is a year (the
           rule momentOf states and this file does not restate); a finite number outside it cannot be
           one, and the only thing that produces such a number here is this branch. So an epoch already
           in milliseconds is accepted AS IT STANDS rather than re-parsed — and a string is still read
           by momentOf, because a reader's 「2020」 is a year and must stay one. */
        const already = (v) => (typeof v === 'number' && isFinite(v) && (v < YEAR_MIN || v > YEAR_MAX)) ? { start: v, end: v } : null;
        const s = decl.start == null ? null : (already(decl.start) || momentOf(decl.start, zone));
        const e = decl.end == null ? null : (already(decl.end) || momentOf(decl.end, zone));
        if (decl.start != null && s == null) return no('time-unreadable', { end: 'start', value: String(decl.start) });
        if (decl.end != null && e == null) return no('time-unreadable', { end: 'end', value: String(decl.end) });
        if (s == null && e == null) return no('time-constant-empty');
        const from = s ? s.start : null;
        const to = e ? e.end : (s ? s.end : null);
        /* ⚠ A PERIOD THAT ENDS BEFORE IT BEGINS IS NOT A PERIOD (#R774). Both ends read, so nothing
           above objected, and the record then carried 「2026-09-17 から 2020-01-01 まで」 as its own
           statement: every window query answers empty and the reader is left to guess whether their
           data or their question is wrong. It is refused BY NAME for the reason this whole branch is
           verified rather than copied — a claim nobody could have meant is still a claim. */
        if (from != null && to != null && from > to) {
          return no('time-constant-reversed', { start: String(decl.start), end: String(decl.end) });
        }
        return { time: { kind: 'constant', start: from, end: to, ...statedZone }, refused: null };
      }

      if (kind === 'instant' || kind === 'interval') {
        const names = (kind === 'instant') ? [decl.field] : [decl.startField, decl.endField];
        for (const nm of names) {
          if (nm == null) continue;                       /* an open end of an interval may be unnamed */
          if (typeof nm !== 'string' || nm === '') return no('time-field-not-named');
          if (!fieldExists(features, nm)) return no('time-field-missing', { field: nm });
        }
        if (kind === 'instant' && !decl.field) return no('time-field-not-named');
        if (kind === 'interval' && !decl.startField && !decl.endField) return no('time-field-not-named');
        /* ⚠ THE FIELD MUST ACTUALLY READ AS TIME, and how often is measured rather than assumed: a
           column named 「年」 full of 「明治22年」 parses in no engine. A declaration whose cells
           never parse is refused; one whose cells parse sometimes is kept WITH the count, because a
           gappy time axis is still a time axis and the number is how a reader knows. */
        let read = 0, seen = 0, reversed = 0;
        for (const f of features) {
          const p = (f && f.properties) || {};
          let any = false, ok = false;
          for (const nm of names) {
            if (!nm) continue;
            const v = p[nm];
            if (isEmpty(v)) continue;
            any = true;
            if (momentOf(v, zone) != null) ok = true;
          }
          /* ⚠ A ROW WHOSE END PRECEDES ITS START IS NOT A ROW THAT READ (#R774). It is counted here
             rather than judged here, and that is deliberate: the branch already decided, for cells
             that do not parse, that a gappy axis is still an axis and the COUNT is what lets the
             reader see it. A reversed row is the same kind of fact, so it takes the same treatment —
             it does not count towards `readable`, which means a column where EVERY stated row is
             reversed hits the rule two lines below and is refused whole, with no second policy and
             no second threshold invented for it. `reversed` rides in the time object as the evidence
             next to the verdict, the way `readable`/`stated` already do. */
          if (any && kind === 'interval') {
            const a = decl.startField ? momentOf(p[decl.startField], zone) : null;
            const b = decl.endField ? momentOf(p[decl.endField], zone) : null;
            if (a && b && a.start > b.end) { reversed++; ok = false; }
          }
          if (any) { seen++; if (ok) read++; }
        }
        if (seen > 0 && read === 0) return no('time-unreadable', { checked: seen, reversed: reversed });
        const t = { kind, readable: read, stated: seen, ...statedZone };
        if (kind === 'instant') t.field = decl.field;
        else { t.startField = decl.startField || null; t.endField = decl.endField || null; t.reversed = reversed; }
        return { time: t, refused: null };
      }

      if (kind === 'track') {
        const tf = decl.timesField;
        if (typeof tf !== 'string' || tf === '') return no('time-field-not-named');
        const ef = (typeof decl.elevationField === 'string' && decl.elevationField) ? decl.elevationField : null;
        let carried = 0, bad = null, read = 0;
        for (const f of features) {
          const positionTotal = positions?.next().value;
          const p = (f && f.properties) || {};
          const arr = p[tf];
          if (arr == null) continue;
          if (!Array.isArray(arr)) { bad = { why: 'time-track-not-an-array', detail: { field: tf } }; break; }
          const want = positionTotal ?? positionCount(f?.geometry);
          if (arr.length !== want) { bad = { why: 'time-track-misaligned', detail: { field: tf, positions: want, times: arr.length } }; break; }
          if (ef) {
            const el = p[ef];
            if (el != null && (!Array.isArray(el) || el.length !== want)) {
              bad = { why: 'time-track-misaligned', detail: { field: ef, positions: want, values: Array.isArray(el) ? el.length : null } };
              break;
            }
          }
          carried++;
          for (const v of arr) if (!isEmpty(v) && momentOf(v, zone) != null) { read++; break; }
        }
        if (bad) return no(bad.why, bad.detail);
        if (!carried) return no('time-field-missing', { field: tf });
        return { time: { kind: 'track', timesField: tf, elevationField: ef, features: carried, readable: read, ...statedZone }, refused: null };
      }

      return no('time-kind-unknown', { kind: kind || null });
    }

    /* What ONE feature's time is, asked of the dataset's declaration — the single reader of it, so
       js/gis-ops.js does not carry a second interpretation of the same four shapes. Returns
       `{start, end}` in ms (either may be null = open), or null when this feature says nothing. */
    function timeSpan(rec, feature) {
      const t = rec && rec.time;
      if (!t) return null;
      if (t.kind === 'constant') return { start: t.start, end: t.end };
      const p = (feature && feature.properties) || {};
      if (t.kind === 'instant') { const m = momentOf(p[t.field], t.timeZone); return m ? { start: m.start, end: m.end } : null; }
      if (t.kind === 'interval') {
        const s = t.startField ? momentOf(p[t.startField], t.timeZone) : null;
        const e = t.endField ? momentOf(p[t.endField], t.timeZone) : null;
        if ((!s && !isEmpty(p[t.startField])) || (!e && !isEmpty(p[t.endField])) || (!s && !e)) return null;
        return { start: s ? s.start : null, end: e ? e.end : null };
      }
      if (t.kind === 'track') {
        const arr = p[t.timesField];
        if (!Array.isArray(arr)) return null;
        let lo = null, hi = null;
        for (const v of arr) {
          const m = momentOf(v, t.timeZone);
          if (!m) continue;
          if (lo == null || m.start < lo) lo = m.start;
          if (hi == null || m.end > hi) hi = m.end;
        }
        return (lo == null && hi == null) ? null : { start: lo, end: hi };
      }
      return null;
    }

    /* ── registration ───────────────────────────────────────────────────────────────────────── */

    /* One door for every origin. `features` is an array; it is held and handed back by features().
       Nothing here samples or truncates — a dataset that quietly holds fewer rows than it says it
       has would make every count downstream a lie. */
    /* One id generator, asked by both doors (#R735 — the raster door is the second one). Keeping the
       counter's rule inside add() would have meant copying it, and a second copy of THIS rule is the
       exact defect the comment below describes. */
    function claimId(given) {
      const id = given || ('ds-' + (++seq));
      if (DS.has(id)) throw new Error('dataset id already registered: ' + id);
      /* ⚠ THE GENERATOR OBSERVES THE NAMESPACE IT SHARES. Callers supply ids of their own — the
         project loader restores `ds-1` by name, because a saved recipe names its inputs — and the
         counter used to be moved only by the ids IT made. So a reload that restored ds-1..ds-3 left
         seq at 0, and the next import generated `ds-1` again: add() threw, js/geo-import.js swallows
         a failed registration, and the file was on the map while being absent from the registry the
         panel and the query bridge read. Raising the counter past every id that could have come out
         of it is the whole of the fix; a retry loop here would only rename the symptom, and the
         symptom is not the collision but a counter that was not looking at its own namespace.
         ⚠ It never goes DOWN — not on remove(): an id that has been issued may still be named by a
         saved project, and reissuing it would attach that recipe to different data. */
      const auto = /^ds-(\d+)$/.exec(id);
      if (auto) { const n = Number(auto[1]); if (isFinite(n) && n > seq) seq = n; }
      return id;
    }

    function registerRecord(rec, checkpointState) {
      DS.set(rec.id, doors(rec));
      if (checkpointState) {
        const { fields, time, timeRefused, declarations } = checkpointState;
        if (fields) rec.fields = fields;
        rec.time = time ?? null;
        rec.timeRefused = timeRefused ?? null;
        if (declarations && rec.kind === 'vector') restoreDeclarations(rec.id, declarations, { emitEdit: false });
      }
      emit('add', rec);
      return rec;
    }

    function add(spec) {
      if (spec && (spec.kind === 'raster' || spec.raster)) return addRaster(spec);
      /* (gis-scale) A CHUNKED RESULT IS MEASURED THROUGH ITS STUBS — type and properties, never coordinates — and its features() builds the whole array only up to MATERIALIZE_MAX_POSITIONS. */
      const chunked = (spec && spec.chunked && typeof spec.chunked.chunk === 'function') ? spec.chunked : null;
      const features = Array.isArray(spec?.features) ? spec.features : [];
      const attributes = chunked ? { *[Symbol.iterator]() {
        for (const rows of chunked.attributeChunks()) yield* rows;
      } } : features;
      const summary = chunked?.geometrySummary();
      const footprint = { attributes: 0, packed: !!chunked, positions: 0 };
      const id = claimId((spec && spec.id) || null);
      const time = spec?.time || null;
      const declared = declareTime(time, attributes, time?.kind === 'track' ? chunked?.positionCounts?.() : null);
      const rec = {
        id,
        title: String((spec && spec.title) || id),
        kind: 'vector',
        crs: 'EPSG:4326',
        sourceCrs: (spec && spec.sourceCrs) || null,
        geometryType: summary ? geometryKind(summary.types, type => type) : geometryKind(features),
        fields: describeFields(attributes, footprint),
        count: chunked ? chunked.count : features.length,
        /* Measured, never taken from the caller (#R738). See countWithGeometry: this is the only
           field that separates 「行はあるが幾何が無い」 from 「地物が 0 件」. */
        withGeometry: summary ? summary.withGeometry : countWithGeometry(features),
        /* The verified declaration, or null — and the refusal next to it when a caller stated one
           that the data does not bear out. See declareTime(). */
        time: declared.time,
        timeRefused: declared.refused,
        provenance: (spec && spec.provenance) || { kind: 'unknown' },
        createdAt: (spec && spec.createdAt) || Date.now(),
        /* Null means «these features are the ones this record's recipe produces». A record is only
           ever born fresh: a rebuild removes the old record and adds a new one, so freshness is not
           a flag anybody has to remember to clear. See invalidate(). */
        stale: null,
        features: chunked ? (() => {
          if (chunked.positions > chunked.materializeMax) { const e = new Error('too-large-to-materialize'); e.why = 'too-large-to-materialize'; e.detail = { rows: chunked.count, positions: chunked.positions, max: chunked.materializeMax }; throw e; }
          const all = []; for (let k = 0; k < chunked.chunkCount; k++) { const c = chunked.chunk(k); for (let j = 0; j < c.length; j++) all.push(c[j]); } return all;
        }) : (() => features),
        attributeRows: chunked ? (from, n) => chunked.attributeRows(from, n)
          : (from, n) => features.slice(from, from + n).map((f) => ({ id: f?.id, properties: f?.properties || {} })),
        geometryAt: chunked ? (index) => chunked.geometryAt(index) : (index) => features[index]?.geometry || null,
        /* the chunk door: one bounded array at a time, so a consumer never holds the whole result */
      };
      INVENTORY.set(rec, footprint);
      Object.defineProperty(rec, 'operationFootprint', { value: () => chunked
        ? { ...footprint, positions: chunked.positions, largestChunk: chunked.largestChunk, index: chunked.indexBytes }
        : { ...footprint } });
      if (chunked) {
        Object.defineProperty(rec, 'actualGeometryTypes', { value: summary.types });
        Object.defineProperties(rec, {
          attributeChunks: { value: () => chunked.attributeChunks() },
          changeAttributes: { value: (visit, rows) => chunked.changeAttributes(visit, rows) },
          trackPositions: { value: () => chunked.positionCounts() },
        });
        Object.defineProperty(rec, 'filterRows', { value: (keep, tick, continuation) => chunked.filterRows(keep, tick, continuation) });
        rec.chunks = () => { let k = 0; return { next: () => (k < chunked.chunkCount ? { done: false, value: chunked.chunk(k++) } : { done: true, value: undefined }), [Symbol.iterator]() { return this; } }; };
        rec.chunkedCount = chunked.chunkCount;
        rec.positions = chunked.positions;
        /* (gis-scale) the same door for a result whose positions were written out (OPFS / IndexedDB): one chunk is read back at a time. A consumer that must work on any chunked record uses this one; chunks() above is the sync door and says 'chunk-spilled' by name for a chunk that left. */
        rec.chunksAsync = async function* (from = 0) { for (let k = from; k < chunked.chunkCount; k++) yield await chunked.chunkAsync(k); };
        if (typeof chunked.readWindow === 'function') {
          rec.readWindow = (box, signal, fitGeometry) => chunked.readWindow(box, signal, fitGeometry);
          rec.mapValues = (field, includeUnmapped, signal) => chunked.mapValues(field, includeUnmapped, signal);
        }
        rec.featuresAsync = async (signal) => {
          if (chunked.positions > chunked.materializeMax) return rec.features(); // same named refusal as the synchronous reader
          const all = [];
          let last = Date.now();
          for await (const rows of rec.chunksAsync()) {
            signal?.throwIfAborted();
            for (const row of rows) all.push(row);
            if (Date.now() - last >= 16) { last = Date.now(); await new Promise(resolve => setTimeout(resolve, 0)); }
          }
          signal?.throwIfAborted();
          return all;
        };
        if (typeof chunked.checkpointChunk === 'function') Object.defineProperty(rec, 'checkpointChunk', { value: i => chunked.checkpointChunk(i) });
        rec.spilled = () => chunked.spilledCount;
        /* (gis-worker-columnar) rows from..from+count with their properties and no geometry: what a table needs, built from the chunks that overlap the slice only */
        rec.shellBytes = () => chunked.shellBytes;   /* what the rows weigh while held by column (0 where they are held as rows) */
        rec.release = () => chunked.dispose();
      }
      applyInherited(rec, spec && spec.fieldStatements);
      return registerRecord(rec, spec?.checkpointState);
    }

    /* ⚠⚠ (#R759) A UNIT IS THE ONE THING ABOUT A COLUMN THAT CANNOT BE MEASURED. describeFields reads
       the values and says what they ARE — number, date, text, how many are empty — and that is the
       whole of what this file will ever assert on its own, because every one of those has the cells
       as its author. 「人/km²」 has no such author: somebody said it, once, about a column, and the
       only question a later record can answer is WHO.
       So an op's output arrived with its units stripped, and js/gis-ops.js could not put them back:
       declareField is the reader's door and openFor REFUSES a record whose provenance is a recipe
       (`edit-would-contradict-recipe`) — correctly, because editing a derived record contradicts the
       recipe that rebuilds it. The statement therefore travels HERE, on the record, next to the band
       units that arrive the same way (addRaster `unitStated:'source'`) — and not into DECL, which
       holds what the reader said about THIS record and has a different lifetime (see the store).
       ⚠ IT IS APPLIED TO COLUMNS THAT EXIST, and to nothing else: a caller naming a column the output
       does not have has said something about nothing, and writing it would invent a column in
       `fields` that no feature carries. ⚠ AND IT NEVER OVERWRITES A MEASUREMENT: only `unit`,
       `unitStated` and `unitFrom` are written, so the type, the range and the empty count stay the
       output's own. */
    function applyInherited(rec, statements) {
      if (!statements || typeof statements !== 'object') return;
      for (const col of rec.fields || []) {
        const s = statements[col.name];
        if (!s) continue;
        /* ⚠ (#R819) 量は単位とは別に運ばれる。A column may state what it MEASURES without
           stating a spelling for it (a land-cover class has a kind and no unit at all), so a guard
           that read `s.unit == null` as 「何も述べていない」 dropped exactly those — and the drop was
           silent one op downstream, which is the shape the note above this function was written
           against. The author is 'inherited' for the same reason the unit's is. */
        if (s.quantity != null) {
          col.quantity = copy(s.quantity);
          col.quantityStated = 'inherited';
          if (s.quantityStated != null) col.quantityStatedAt = String(s.quantityStated);
          if (s.quantityFrom != null) col.quantityFrom = String(s.quantityFrom);
          const bad = quantityVerdict(col.quantity);
          if (bad) col.quantityRefused = bad;
        }
        if (s.unit == null) continue;
        col.unit = String(s.unit);
        /* ⚠ 'inherited' IS ITS OWN AUTHOR, NOT A COPY OF THE INPUT'S. 'reader' on this record would
           say the reader typed it here — on a record they are refused from declaring on at all — and
           'source' would say it arrived with the payload. Both would be false; what is true is that
           it was carried, and `unitFrom` says from where. `unitStatedAt` keeps the original claimant
           so the chain does not forget whether a human or a file said it in the first place. */
        col.unitStated = 'inherited';
        if (s.unitStated != null) col.unitStatedAt = String(s.unitStated);
        if (s.unitFrom != null) col.unitFrom = String(s.unitFrom);
      }
    }

    /* ── the raster door ────────────────────────────────────────────────────────────────────────
       ⚠ THE REGISTRY HELD ONE KIND OF DATA AND THE APP HELD TWO (#R735). `kind` was the literal
       string 'vector' — a field that stated a fact nothing could contradict. Meanwhile the program
       reads numeric grids all over itself (precipitation, temperature, land cover, the DEM): every
       one of them behind its own bespoke reader, none of them something an op could be pointed at.
       So 「この区域の人口」「区域内の標高分布」「土地被覆ごとの面積」 each had to be built as a
       separate feature, and none of them composed with the next.

       A raster record is the same record with a different payload — same ids, same provenance recipe,
       same lineage, same `stale`, so an op's raster output is the input of the next op with no
       special case, exactly as a vector output is:

         { id, title, kind:'raster', crs:'EPSG:4326', sourceCrs, width, height,
           grid:{west,north,pixelLng,pixelLat}, bands:[{name,unit,nodata,quantity}], time, count, raster() }

       ⚠ `raster()` IS THE DOOR, THE WAY features() IS. A grid of 4,000 × 4,000 is 128 MB as doubles;
       the panel, the chain view and the save file all want the METADATA. Nothing in this file touches
       the samples.
       ⚠ THE GEOMETRY OF THE GRID IS REFUSED IF IT IS NOT A GRID. A zero or negative pixel size, a
       non-integer width, a read() that is not a function: each of those produces a record whose every
       later sample is silently wrong, and this is the last place that can still say no. The rule for
       the rest (row 0 is the NORTH row, pixel sizes are positive) is stated in js/gis-raster.js,
       which is the only reader of the samples. */
    function addRaster(spec) {
      const src = spec || {};
      const g = src.grid || {};
      const num = (v) => (typeof v === 'number' && isFinite(v));
      const int = (v) => (num(v) && Number.isInteger(v) && v > 0);
      if (!int(src.width) || !int(src.height)) throw new Error('raster needs positive integer width/height');
      if (!num(g.west) || !num(g.north) || !num(g.pixelLng) || !num(g.pixelLat)) throw new Error('raster grid needs numeric west/north/pixelLng/pixelLat');
      if (g.pixelLng <= 0 || g.pixelLat <= 0) throw new Error('raster pixel size must be positive (row 0 is the north row)');
      if (typeof src.read !== 'function') throw new Error('raster needs read(bandIndex)');
      const bands = Array.isArray(src.bands) ? src.bands : [];
      if (!bands.length) throw new Error('raster needs at least one band');

      if (g.coordinateSpace != null && g.coordinateSpace !== 'geographic') throw new Error('raster registration needs a geographic grid');
      const declaredBands = bands.map((b, i) => inheritRasterBand(b, {
        name: String(b?.name || ('band' + (i + 1))),
        unit: b?.unit == null ? null : String(b.unit),
        quantity: b?.quantity && typeof b.quantity === 'object' ? b.quantity : null,
      }));
      const id = claimId(src.id || null);
      /* A raster's time is the epoch of the grid, so only the whole-dataset shape can apply: there
         are no features to carry a column. A caller declaring a per-feature shape is told so rather
         than having it quietly ignored. */
      const wanted = src.time || null;
      const declared = (wanted && wanted.kind && wanted.kind !== 'constant')
        ? refuseTime('time-kind-not-for-raster', { kind: String(wanted.kind) })
        : declareTime(wanted, []);
      const rec = {
        id,
        title: String(src.title || id),
        kind: 'raster',
        crs: 'EPSG:4326',
        sourceCrs: src.sourceCrs || null,
        width: src.width,
        height: src.height,
        grid: { west: g.west, north: g.north, pixelLng: g.pixelLng, pixelLat: g.pixelLat,
          ...(g.coordinateSpace ? { coordinateSpace: g.coordinateSpace } : {}), ...(g.latAxis != null ? { latAxis: g.latAxis } : {}) },
        /* ⚠⚠⚠ (#R783) THIS DOOR USED TO DROP WHAT THE BAND SAID ABOUT ITSELF. The three fields below
           were the whole of a band here, so a grid that arrived declaring `quantity` (what kind of
           amount it is, whether the number belongs to the whole pixel or to a point, whether it is
           an instant or an accumulation — js/gis-units.js) came out the other side with the
           declaration gone. Everything downstream then read it as UNDECLARED, and undeclared is not
           「合計してよい」: js/gis-raster.js's `total` rules refuse rather than guess, so the correct
           answer became unreachable for any grid that went through a dataset.
           ⚠ It is carried VERBATIM and not normalised here — the vocabulary belongs to
           js/gis-units.js (`quantity()`), and a second normaliser in this file would be a second
           answer to the same question. A band that says nothing still says nothing (`null`). */
        bands: declaredBands,
        fields: bands.map((b, i) => ({
          name: String((b && b.name) || ('band' + (i + 1))),
          type: 'number', band: i,
          unit: (b && b.unit != null) ? String(b.unit) : null,
          /* ⚠ WHO SAID THE UNIT (#R738). A band's unit arrived WITH the grid — the GeoTIFF, the
             sampler, the layer that was baked — whereas a vector column's unit can only have been
             typed by the reader (declareField). Nothing can verify either one, so the one thing this
             record can honestly carry is the author; leaving both in one `unit` field with no author
             would let a panel present a reader's guess as the source's statement. */
          unitStated: (b && b.unit != null) ? 'source' : null,
          /* ⚠⚠ (#R819) 「バンドの列」 IS THE COLUMN, AND IT HAD THE UNIT WITHOUT THE QUANTITY.
             The note above this map says a raster's columns ARE its bands so that 「どのバンドで」 and
             「どの列で」 are ONE picker — and the quantity was reaching `bands` and stopping there, so
             every reader that asks a COLUMN what it measures (js/gis-ops.js quantityOfField) saw
             silence over a grid that had declared one. Same value, same author, same reason the unit
             carries one: nothing here can verify a declaration, so what it can honestly carry is WHO
             made it. */
          quantity: (b && b.quantity && typeof b.quantity === 'object') ? b.quantity : null,
          quantityStated: (b && b.quantity && typeof b.quantity === 'object') ? 'source' : null,
        })),
        /* `geometryType` is stated as the empty answer rather than left undefined: the panel and
           js/gis-project.js read it on every record, and «a grid has no geometry type» is a different
           claim from «nobody looked».
           ⚠ A RASTER'S COLUMNS ARE ITS BANDS, and saying so in the field a panel already reads is
           what makes 「どのバンドで」 the same control as 「どの列で」 — one picker, not two. The type
           is `number` because samples are numbers; a band's `min`/`max` are NOT written here because
           this file does not touch the samples (js/gis-raster.js describeBands() measures them, and
           a declared range nobody measured would be the shape #R735 removed elsewhere). */
        geometryType: null,
        count: src.width * src.height,
        /* ⚠ NULL, NOT 0 (#R738). `count` here is PIXELS, so «0 of them carry geometry» would read
           exactly like 「行はあるが幾何を持たない統計表」 — the record this field exists to name. A
           grid has no features at all, so the question does not apply to it, and null is how this
           file already spells that. A reader of this field asks about `kind` first:
           `kind === 'vector' && withGeometry === 0 && count > 0` is the tabular case. */
        withGeometry: null,
        time: declared.time,
        timeRefused: declared.refused,
        provenance: src.provenance || { kind: 'unknown' },
        createdAt: src.createdAt || Date.now(),
        stale: null,
        read: src.read,
        raster: () => rec,
      };
      if (typeof src.loadBand === 'function') Object.defineProperties(rec, {
        loadBand: { value: src.loadBand },
        recoveryBodyId: { value: src.recoveryBodyId },
      });
      return registerRecord(rec, spec?.checkpointState);
    }

    function remove(id) {
      const rec = DS.get(id);
      if (!rec) return false;
      DS.delete(id);
      /* (gis-scale) a chunked result's positions may live outside the heap; the record going is the only time they are let go */
      if (typeof rec.release === 'function') { try { const p = rec.release(); if (p && typeof p.catch === 'function') p.catch(() => { }); } catch (_) { } }
      /* The edit history and the reader's declarations belong to THIS record. They are dropped with
         it — an id is never reissued (claimId), so nothing can inherit them. */
      EDITS.delete(id);
      DECL.delete(id);
      OPENED.delete(id);
      emit('remove', rec);
      return true;
    }

    /* Which datasets were made FROM this one. A reader deleting an input must be told what else
       goes, and js/gis-project.js re-runs exactly this set when a parameter changes. */
    function dependents(id) {
      const out = [];
      for (const rec of DS.values()) {
        const inputs = (rec.provenance && rec.provenance.inputs) || [];
        if (inputs.indexOf(id) >= 0) out.push(rec);
      }
      return out;
    }

    /* ── invalidation ───────────────────────────────────────────────────────────────────────
       ⚠ A RECOMPUTATION THAT STOPS HALFWAY LEAVES REAL DATA THAT IS NO LONGER THE ANSWER TO ITS OWN
       RECIPE. js/gis-project.js rebuilds a chain upstream first and stops at the first failure; the
       steps below the failure were never removed, so they sat in the registry holding the output of
       the OLD parameters, with nothing about them saying so. The panel listed them, draw() drew
       them, the query bridge answered from them, and the next op consumed them — all of it correct
       work on a number the reader had just changed.
       `stale` is that missing state, and it travels the way the error does: down. What it is NOT is
       a deletion — the features are still the last answer that was actually computed, which is worth
       more to a reader than an empty panel, as long as the map, the table and the ops all say so.
       ⚠ IT IS THE OPS THAT MAKE IT BINDING (js/gis-ops.js refuses a stale input by name). A state
       nothing inspects is a decoration. */
    function invalidate(id, why) {
      const touched = [];
      const queue = [id];
      const seen = new Set();
      while (queue.length) {
        const cur = queue.shift();
        if (seen.has(cur)) continue;
        seen.add(cur);
        const rec = DS.get(cur);
        if (!rec) continue;
        /* The reason is the FIRST one that reached this record: the step that actually failed is
           what the reader has to fix, and overwriting it with 'upstream-failed' on a second pass
           would replace the diagnosis with its own consequence. */
        if (!rec.stale) {
          rec.stale = { why: String(why || 'invalidated'), since: Date.now() };
          touched.push(cur);
          emit('stale', rec);
        }
        for (const d of dependents(cur)) queue.push(d.id);
      }
      return touched;
    }

    /* ── 属性の編集と、その取り消し（#R738）────────────────────────────────────────────────────
       Everything a reader does to the VALUES goes through this block: declaring what a column is,
       changing a cell, adding / removing / renaming a column, and stepping back out of any of it.

       ⚠ WHAT IT REFUSES IS THE FEATURE. The registry's whole claim is that a record is what its
       provenance says it is; three kinds of record cannot be edited without making that false, and
       each is refused BY NAME rather than half-working:

         edit-would-contradict-recipe  provenance.kind === 'op'. The record is the output of a recipe
                                       js/gis-project.js re-runs; setParams would erase the edit
                                       without telling anyone, and until it did, 「この地物はこの
                                       レコードのレシピが出すもの」 would be a lie. `detail` names the
                                       record and its op so the caller can offer 「編集できる複製を
                                       作る」 — which is an op's job or the panel's, not this file's.
                                       ⚠ (compute-sandbox) provenance.kind === 'compute' IS THE SAME
                                       FACT: the record is what its Python code returned, and
                                       js/gis-project.js re-runs that code when an input upstream is
                                       recomputed. `detail.kind` says which recipe it is.
         edit-needs-features           kind !== 'vector'. A grid's samples are not attributes, and
                                       this file does not touch samples at all (that is raster()'s door).
         input-stale                   SPELT THE WAY js/gis-ops.js SPELLS IT, and refused for the same
                                       reason: the features are the answer to parameters that have
                                       already changed, and editing them is the one place where that
                                       stops being visible. Two spellings of one fact would reach the
                                       reader as two facts, one of them with no sentence (#R729).

       ⚠ AND EDITING INVALIDATES WHAT WAS MADE FROM IT. A buffer computed from these rows is no
       longer the answer to its own recipe once a row changes, so every dependent is marked `stale`
       with `input-edited` and the reader re-runs it (js/gis-project.js setParams) — the same
       machinery a changed parameter uses. Doing nothing here would leave outputs that look current
       and were computed from values that no longer exist, which is exactly §4.1's defect.

       ⚠ THE HISTORY DOES NOT SURVIVE A RELOAD, AND THE DECLARATIONS DO (#R749). Both used to be held
       in ONE bag, and therefore had one lifetime, and that made a reload lose the wrong half. An undo
       stack IS keystrokes: js/gis-project.js saves an import as its BODY (`features: rec.features()`),
       so the EDITED VALUES are already in the save, and a saved stack would be a second history of a
       file whose features it no longer matches the moment the reader drops a newer copy. A
       DECLARATION is not of that kind at all — 「この列は人数か、人口密度か」「単位は m か km か」 is
       what the data MEANS, it is the reader's statement about it, and nothing else in the program can
       re-derive it. So the two are held separately (EDITS / DECL) and the save carries the second.
       ⚠ A RESTORED DECLARATION GOES THROUGH THE SAME DOOR AS A NEW ONE (restoreDeclarations →
       declareField). Writing the saved statement straight back into the fields would be the defect
       this block exists against, one reload later: a column that says `number` because somebody once
       said so, over cells that are not numbers. The features may have changed between the save and
       the load; a declaration the data no longer bears out is refused BY NAME and comes back in
       `refused`, which is the reader's to see rather than this file's to hide. */

    /* id → { undo:[entry], redo:[entry] }. Held beside the records rather than on them so that
       describe() — which is what the panel lists and the save file writes — stays the metadata it
       was. ⚠ SESSION ONLY: this is the stack, and the stack is keystrokes (see above). */
    const EDITS = new Map();
    /* id → Map(name → {type, unit, refused, at}). ⚠ A SEPARATE STORE BECAUSE IT HAS A SEPARATE
       LIFETIME, not because it is a different kind of value: this is what the READER declared, it is
       written into the saved project, and it comes back through restoreDeclarations. `at` is part of
       the statement — 「いつそう述べたか」 — and it is carried rather than re-stamped on restore,
       because re-dating it would make every declaration look as though it were made when the project
       was opened.
       ⚠ NOTHING A SOURCE SAID IS HELD HERE. A band's unit arrived WITH the grid (`unitStated:'source'`
       in addRaster) and belongs to the record; a reader's belongs to the reader. The two are told
       apart by WHERE THEY LIVE rather than by a rule at the door, so no later caller can mix them by
       forgetting to ask. */
    const DECL = new Map();
    const EDIT_TYPES = ['number', 'date', 'text'];
    /* undo of an add is a remove and vice versa; a rename and a value edit invert to themselves. */
    const OPPOSITE = { values: 'values', 'add-field': 'remove-field', 'remove-field': 'add-field', 'rename-field': 'rename-field' };

    /* ⚠ (#R819) 量の語彙はこのファイルのものではない。js/gis-units.js decides what a quantity
       declaration means — kind / space / time / period / unit / denominator — and addRaster's note
       already states why a band's is carried VERBATIM here: a second normaliser in this file would
       be a second answer to the same question. The one thing this file can honestly do is ASK, so
       that a reader who typed a declaration is told the kernel cannot read it INSTEAD of finding
       out three ops later, when `aggregate` answers 'undeclared' over a column they thought they
       had described.
       ⚠ IT IS NOT A REFUSAL AT THE DOOR. The statement is stored as given and the kernel's own
       words are put ON THE COLUMN (`quantityRefused`), the way `typeRefused` carries a type the
       data did not bear out — because a build with no unit kernel cannot judge at all, and a door
       that refused whatever it could not ask about would answer 「読めない」 for a declaration
       nobody examined. */
    function unitsKernel() {
      try { return (typeof window !== 'undefined' && window.IntMapGisUnits) || null; } catch (_) { return null; }
    }
    function quantityVerdict(spec) {
      if (spec == null) return null;
      const UQ = unitsKernel();
      if (!UQ || typeof UQ.quantity !== 'function') return null;
      let r = null;
      try { r = UQ.quantity(spec); } catch (_) { r = null; }
      if (!r || r.ok) return null;
      /* The kernel's vocabulary, carried and not re-worded — this file has no sentence of its own
         for 「kind が読めない」 and inventing one would put two answers on one question. */
      return { why: String(r.why || ''), detail: r.detail ? copy(r.detail) : null };
    }

    function hasOwn(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
    function editState(id) {
      let s = EDITS.get(id);
      if (!s) { s = { undo: [], redo: [] }; EDITS.set(id, s); }
      return s;
    }
    function declState(id) {
      let s = DECL.get(id);
      if (!s) { s = new Map(); DECL.set(id, s); }
      return s;
    }
    /* ⚠ THE CODES THIS LAYER CAN ANSWER WITH, DECLARED (#R738). Every refusal here reaches a reader
       through js/gis-panel.js, and tests/geo-gis-datasets-checks.test.mjs #R729 ④ measures that each one has a sentence
       — by SCANNING the sources for the spellings it knows (`why:'…'`, `fail('…')`). These go through
       no(), so the scan found FOUR of the twenty-five and the gate was green over the rest. A scan
       sees the spellings it was taught; a declaration states the fact. no() refusing an undeclared
       code is what stops the two from drifting apart. */
    const REFUSALS = ['no-such-dataset', 'edit-needs-features', 'edit-would-contradict-recipe', 'input-stale',
      'field-not-named', 'unknown-field', 'nothing-declared', 'field-type-unknown', 'field-type-refused',
      'unit-not-a-string', 'no-edits', 'index-not-a-number', 'index-out-of-range', 'value-undefined',
      'field-exists', 'field-in-time-axis', 'field-has-dependents', 'nothing-to-undo', 'nothing-to-redo',
      'edit-not-reversible', 'time-field-not-named', 'time-field-missing', 'time-kind-unknown',
      'time-zone-invalid', 'time-unreadable', 'time-constant-empty', 'time-constant-reversed',
      /* ⚠ (#R819) THE LAST FOUR DO NOT GO THROUGH no() — they are returned as `refused.why` beside a
         null axis, because the caller gets an axis-or-a-reason rather than a refusal. They are
         DECLARED HERE ANYWAY: the declaration is what the gate reads as this module's set, so a word
         left out of it is a word the gate cannot see. That is the same failure one level up — the
         scan that was taught three spellings — and declaring a narrower set than the module answers
         with would rebuild it inside the fix for it. All four have had a sentence for a reader since
         they were written; what was missing was the gate's ability to check that they still do. */
      'time-declaration-not-an-object', 'time-track-not-an-array', 'time-track-misaligned',
      'time-kind-not-for-raster'];
    function no(why, detail) {
      if (REFUSALS.indexOf(why) < 0) throw new Error('gis-datasets: undeclared refusal code ' + why);
      return detail ? { ok: false, why, detail } : { ok: false, why };
    }
    function copy(v) { try { return JSON.parse(JSON.stringify(v)); } catch (_) { return v; } }

    /* The one gate. Every mutating entry point below asks it first, so a new one cannot be written
       that forgets one of the three refusals. */
    function openFor(id) {
      const rec = DS.get(id);
      if (!rec) return no('no-such-dataset', { id: id == null ? null : String(id) });
      if (String(rec.kind || 'vector') !== 'vector') return no('edit-needs-features', { kind: String(rec.kind || '') });
      const prov = rec.provenance || {};
      if (prov.kind === 'op' || prov.kind === 'compute') {
        return no('edit-would-contradict-recipe', {
          id: rec.id, kind: String(prov.kind), op: prov.op == null ? null : String(prov.op),
          inputs: Array.isArray(prov.inputs) ? prov.inputs.slice() : [],
        });
      }
      if (rec.stale) return no('input-stale', { id: rec.id, why: String(rec.stale.why || '') });
      return { ok: true, rec };
    }

    const attributeChunks = rec => rec.attributeChunks?.() || [rec.features()];
    function* attributesOf(rec) {
      for (const rows of attributeChunks(rec)) yield* rows;
    }
    function* columnValues(rec, name) {
      for (const rows of attributeChunks(rec)) {
        for (const row of rows) yield row?.properties?.[name];
      }
    }

    /* Does the data bear out a declared type? ⚠ `text` always does — every value can be spelt as a
       string, so refusing it would be refusing a claim that cannot be wrong. `number` and `date` are
       asked of the SAME readers the measurement uses (asNumber / asDate), which is why a zero-padded
       column cannot be declared a number: that rule lives in asNumber and is not restated here. */
    function verifyType(type, values) {
      if (type === 'text') return { ok: true, bad: 0, checked: 0, example: null };
      const read = (type === 'number') ? asNumber : asDate;
      let bad = 0, checked = 0, example = null;
      for (const v of values) {
        if (isEmpty(v)) continue;
        checked++;
        if (read(v) == null) { bad++; if (example == null) example = (typeof v === 'string') ? v : String(v); }
      }
      return { ok: bad === 0, bad, checked, example };
    }

    /* Put the reader's declarations back onto the freshly measured fields, and DROP a type
       declaration the data no longer bears out. ⚠ Leaving it would be the defect this file was
       written against: a column that says `number` because somebody once said so, over cells that
       are not numbers. The measured `type` is never overwritten — a reader must be able to see
       「測ると text、読者が number と宣言」 as two facts. */
    function applyDeclarations(rec) {
      const s = DECL.get(rec.id);
      if (!s || !s.size) return;
      for (const col of rec.fields) {
        const d = s.get(col.name);
        if (!d) continue;
        if (d.unit != null) { col.unit = d.unit; col.unitStated = 'reader'; }
        /* (#R819) 読者が述べた量。The refusal is re-asked on every re-measure for the reason the
           type's is: `fields` is rebuilt from scratch, so a mark written only onto the column would
           vanish on the next edit and the declaration would look as though it had been accepted. */
        if (d.quantity != null) {
          col.quantity = copy(d.quantity);
          col.quantityStated = 'reader';
          const bad = quantityVerdict(col.quantity);
          if (bad) col.quantityRefused = bad;
        }
        /* ⚠ A REFUSAL STICKS UNTIL THE READER DECLARES AGAIN. It is held in the declaration state,
           not only written onto the field — `fields` is rebuilt from scratch on every re-measure, so
           a mark that lived only there would vanish on the NEXT edit and the column would quietly
           go back to looking as though nothing had ever been declared about it. */
        if (d.refused) col.typeRefused = copy(d.refused);
        if (!d.type) continue;
        const v = verifyType(d.type, columnValues(rec, col.name));
        if (v.ok) { col.typeStated = d.type; col.typeStatedBy = 'reader'; }
        else {
          const r = { type: d.type, bad: v.bad, checked: v.checked, example: v.example };
          col.typeRefused = r;
          s.set(col.name, { type: null, unit: d.unit, quantity: d.quantity || null, refused: r, at: d.at == null ? null : d.at });
        }
      }
    }

    /* ⚠ THE TIME DECLARATION IS RE-VERIFIED AFTER AN EDIT, because it was verified against cells the
       reader has just changed: a column of years edited into 「明治22年」 is no longer a time axis,
       and a track whose parallel array was touched may no longer line up with its positions. The
       verified shape carries the same field names declareTime reads, so it is asked again with
       itself. ⚠ `constant` is skipped — it names no column, so no edit can affect it, and its
       start/end are already milliseconds, which momentOf would refuse as a year. */
    function reverifyTime(rec) {
      const t = rec.time;
      if (!t || t.kind === 'constant') return;
      const rows = { [Symbol.iterator]: () => attributesOf(rec) };
      const again = declareTime(t, rows, t.kind === 'track' ? rec.trackPositions?.() : null);
      rec.time = again.time;
      rec.timeRefused = again.refused;
    }

    /* Everything the record states about its own contents, measured again. */
    function remeasure(rec) {
      const measurement = INVENTORY.get(rec);
      if (measurement) { measurement.attributes = 0; measurement.positions = 0; }
      if (rec.attributeChunks) rec.fields = describeFields(attributesOf(rec), measurement);
      else {
        const features = rec.features();
        rec.count = features.length;
        rec.withGeometry = countWithGeometry(features);
        rec.geometryType = geometryKind(features);
        rec.fields = describeFields(features, measurement);
      }
      applyDeclarations(rec);
      reverifyTime(rec);
    }

    /* ⚠ THE READER'S HAND IS VISIBLE WITHOUT THE RECIPE CHANGING KIND. An import's provenance stays
       `{kind:'import', …}` — the bytes are still where this data came from, and calling it something
       else would make lineage() and the save file describe an origin that does not exist. What is
       added is the fact that somebody has since changed values in it, which a reader looking at a
       number on a map needs and which nothing else in the record would say. */
    function noteEdit(rec) {
      let prov = rec.provenance;
      if (!prov || typeof prov !== 'object') { prov = { kind: 'unknown' }; rec.provenance = prov; }
      let e = prov.edits;
      if (!e || typeof e !== 'object') { e = { count: 0, lastAt: null }; prov.edits = e; }
      e.count = (typeof e.count === 'number' && isFinite(e.count) ? e.count : 0) + 1;
      e.lastAt = Date.now();
    }

    function cellsOf(payload) {
      if (!payload) return 0;
      if (payload.kind === 'values') return payload.items.length;
      if (payload.kind === 'column-restore') return payload.items.length;
      return 0;
    }

    function moveDeclaration(id, from, to) {
      const s = DECL.get(id);
      if (!s) return;
      const d = s.get(from);
      if (!d) return;
      s.delete(from);
      if (to) s.set(to, d);
    }

    function changeRows(rec, visit, indices) {
      if (rec.changeAttributes) { rec.changeAttributes(visit, indices); return; }
      const features = rec.features();
      if (indices) {
        for (const index of indices) if (features[index]) visit(features[index], index);
      } else {
        for (let index = 0; index < features.length; index++) if (features[index]) visit(features[index], index);
      }
    }

    function changeCells(rec, items, change) {
      const byRow = new Map();
      for (const item of items) {
        if (!byRow.has(item.index)) byRow.set(item.index, []);
        byRow.get(item.index).push(item);
      }
      changeRows(rec, (row, index) => {
        row.properties ||= {};
        for (const item of byRow.get(index)) change(row.properties, item);
      }, [...byRow.keys()]);
    }

    /* Applying a change returns its inverse. Packed sources update their attribute
       chunks directly, so neither editing nor undo opens spilled coordinates. */
    function applyPayload(rec, p) {
      if (p.kind === 'values') {
        const back = [];
        changeCells(rec, p.items, (properties, item) => {
          const { index, field } = item;
          const had = hasOwn(properties, field);
          back.push({ index, field, had, value: had ? properties[field] : null });
          if (item.had) properties[field] = item.value; else delete properties[field];
        });
        return { kind: 'values', items: back.reverse() };
      }
      if (p.kind === 'column-remove') {
        const items = [];
        changeRows(rec, (row, index) => {
          const properties = row.properties;
          if (!properties || !hasOwn(properties, p.name)) return;
          items.push({ index, value: properties[p.name] });
          delete properties[p.name];
        });
        const declaration = DECL.get(rec.id)?.get(p.name);
        moveDeclaration(rec.id, p.name, null);
        return { kind: 'column-restore', name: p.name, items, declaration };
      }
      if (p.kind === 'column-restore') {
        changeCells(rec, p.items, (properties, item) => { properties[p.name] = item.value; });
        if (p.declaration) declState(rec.id).set(p.name, p.declaration);
        return { kind: 'column-remove', name: p.name };
      }
      if (p.kind === 'column-rename') {
        changeRows(rec, row => {
          const properties = row.properties;
          if (!properties || !hasOwn(properties, p.from)) return;
          properties[p.to] = properties[p.from];
          delete properties[p.from];
        });
        moveDeclaration(rec.id, p.from, p.to);
        return { kind: 'column-rename', from: p.to, to: p.from };
      }
      return null;
    }

    /* One exit for every mutation: record the inverse, re-measure, say so, and mark the things that
       were made from this record as no longer being the answer to their own recipes. */
    function commitEdit(rec, kind, count, undoPayload) {
      const s = editState(rec.id);
      s.undo.push({ at: Date.now(), kind, count, cells: cellsOf(undoPayload), undo: undoPayload });
      /* A new edit ends the redo branch — redoing after it would apply an inverse computed against
         values that no longer exist. */
      s.redo.length = 0;
      remeasure(rec);
      noteEdit(rec);
      emit('edit', rec);
      for (const d of dependents(rec.id)) invalidate(d.id, 'input-edited');
    }

    function changeMeaning(id, update) {
      const rec = DS.get(id);
      if (!rec) return false;
      const provenance = update(rec.provenance || {});
      if (!provenance) return false;
      rec.provenance = { ...provenance, semanticRevision: (rec.provenance?.semanticRevision || 0) + 1 };
      for (const d of dependents(rec.id)) invalidate(d.id, 'input-semantics-changed');
      emit('edit', rec);
      return true;
    }

    function sameMeaning(a, b) {
      if (a === b) return true;
      if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
      const keys = Object.keys(a);
      return keys.length === Object.keys(b).length && keys.every(key => hasOwn(b, key) && sameMeaning(a[key], b[key]));
    }

    function fieldNames(rec) { return rec.fields.map((f) => f.name); }
    function hasField(rec, name) { return rec.fields.some((f) => f.name === name); }

    /* Which of the time declaration's columns this name is, or null. ⚠ Removing or renaming one of
       them would leave `time` naming a column that is not there — a declaration about nothing, which
       is the shape §1.5 exists to prevent. Refused rather than quietly rewritten: which column the
       axis should be instead is the reader's statement to make. */
    function timeAxisUse(rec, name) {
      const t = rec.time;
      if (!t) return null;
      for (const k of ['field', 'startField', 'endField', 'timesField', 'elevationField']) {
        if (t[k] && t[k] === name) return k;
      }
      return null;
    }

    /* ══ (spatiotemporal-join) 単位がどの国境・区域で引かれているか ═══════════════════════════════
       A period says WHEN a row holds. It cannot say WHICH TERRITORY its unit means, and that is a
       separate fact: Maddison's 1913 "France" is today's France, a polity drawn as it was in 1914 is
       not, and the two share a code. The reader (or the loader that knows) states it here, and
       js/gis-ops.js checks every pair of a join against it instead of letting the code decide.
         { borders:'fixed', year }   every row uses the borders in force in that year (a series
                                     rebuilt on today's borders is { fixed, 2020 }-like)
         { borders:'as-of-period' }  each row uses the borders of its own period
       ⚠ A STATEMENT, NOT A VERIFICATION — nothing in the data can bear it out, so it is stored AS
         SAID and carries who said it and when. An op's output is a recipe and refuses (openFor); its
         own basis is derived by the op from its inputs. Refusals reuse the existing codes: a spec that
         is no basis at all is `nothing-declared`. */
    function declareGeoBasis(id, spec) {
      const g = openFor(id);
      if (!g.ok) return g;
      const want = (spec && typeof spec === 'object' && !Array.isArray(spec)) ? spec : null;
      let basis = null;
      if (want && want.borders === 'fixed' && typeof want.year === 'number' && isFinite(want.year) && Math.floor(want.year) === want.year) {
        basis = { borders: 'fixed', year: want.year };
      } else if (want && want.borders === 'as-of-period') {
        basis = { borders: 'as-of-period' };
      }
      if (!basis) return no('nothing-declared', { geoBasis: want ? String(want.borders == null ? '' : want.borders) : null });
      basis.statedBy = want.statedBy == null ? 'reader' : String(want.statedBy);
      const previous = g.rec.provenance?.geoBasis;
      if (previous?.borders === basis.borders && previous.year === basis.year && previous.statedBy === basis.statedBy) {
        return { ok: true, geoBasis: copy(previous) };
      }
      basis.statedAt = Date.now();
      changeMeaning(id, provenance => ({ ...provenance, geoBasis: basis }));
      return { ok: true, geoBasis: copy(basis) };
    }

    function declareField(id, name, spec, saved) {
      const g = openFor(id);
      if (!g.ok) return g;
      const rec = g.rec;
      if (typeof name !== 'string' || name === '') return no('field-not-named');
      if (!hasField(rec, name)) return no('unknown-field', { field: name, fields: fieldNames(rec) });
      const want = (spec && typeof spec === 'object') ? spec : {};
      const hasType = want.type != null, hasUnit = want.unit != null;
      /* ⚠ (#R819) 量の宣言は「物」であって綴りではない。A number or a string handed in here is
         not a declaration at all — there is no kind in it — and storing it would put something on
         the column that the unit kernel can only ever refuse. Told with the code a declaration with
         nothing in it gets, because it is the same fact. */
      const hasQuantity = want.quantity != null;
      if (hasQuantity && (typeof want.quantity !== 'object' || Array.isArray(want.quantity))) {
        return no('nothing-declared', { field: name });
      }
      if (!hasType && !hasUnit && !hasQuantity && !saved?.refused) return no('nothing-declared', { field: name });

      let type = null;
      if (hasType) {
        type = String(want.type);
        if (EDIT_TYPES.indexOf(type) < 0) return no('field-type-unknown', { field: name, type, types: EDIT_TYPES.slice() });
        /* ⚠ VERIFIED AGAINST THE DATA, WITH THE EVIDENCE IN THE REFUSAL. A declaration stored on the
           caller's word is a claim with no author behind it, and the reader cannot fix what they are
           not shown — so the count of cells that are not of that type, and one of them, come back. */
        const v = verifyType(type, columnValues(rec, name));
        if (!v.ok) return no('field-type-refused', { field: name, type, bad: v.bad, checked: v.checked, example: v.example });
      }

      let unit = null;
      if (hasUnit) {
        if (typeof want.unit !== 'string' && typeof want.unit !== 'number') return no('unit-not-a-string', { field: name });
        unit = String(want.unit).trim();
        if (unit === '') return no('unit-not-a-string', { field: name });
      }

      const s = declState(id);
      const prev = s.get(name) || { type: null, unit: null, quantity: null, refused: null, at: null };
      const next = {
        type: hasType ? type : prev.type,
        unit: hasUnit ? unit : prev.unit,
        /* Carried as the reader wrote it. Which keys make up a declaration is js/gis-units.js's to
           say (`quantityVocabulary().specFields`), so a copy is taken rather than a rebuild from a
           list of keys this file would have to keep in step with that one. */
        quantity: hasQuantity ? copy(want.quantity) : (prev.quantity || null),
        /* A type that has just been verified answers the earlier refusal; a unit-only declaration
           says nothing about it and leaves it standing. */
        refused: saved?.refused ? copy(saved.refused) : hasType ? null : (prev.refused || null),
      };
      const currentField = () => copy(rec.fields.find(f => f.name === name));
      if (!saved && sameMeaning(next, { type: prev.type, unit: prev.unit, quantity: prev.quantity, refused: prev.refused })) {
        return { ok: true, field: currentField() };
      }
      next.at = saved ? (Number.isFinite(saved.at) ? saved.at : null) : Date.now();
      s.set(name, next);
      const before = rec.fields.find((f) => f.name === name);
      if (before && hasType) { delete before.typeRefused; }
      applyDeclarations(rec);
      if (!saved) changeMeaning(id, provenance => provenance);
      return { ok: true, field: currentField() };
    }

    /* ── 宣言を取り出す扉と、戻す扉（#R749）──────────────────────────────────────────────────
       What the READER declared about this record's columns, in the shape js/gis-project.js writes
       into a saved project: `{ <列名>: {type, unit, at} }`, plus `refused` on a column whose type
       declaration the data did not bear out and the reader has not answered yet.

       ⚠ THE TWO ANSWERS THAT ARE NOT THE SAME ANSWER. `null` is 「そのデータセットが無い」 — there is
       nobody to have declared anything — and `{}` is 「在るが、誰も何も述べていない」. Collapsing them
       would let a caller write 「宣言は無い」 about a record it never found, which is the shape
       「欄が在ることを答えが在ることの代わりにするな」 names.
       ⚠ A SOURCE'S STATEMENT IS NOT IN HERE. A raster band's `unit` came with the grid
       (`unitStated:'source'`); it is part of the record and travels with the record. Only what came
       through declareField is the reader's, and only the reader's is in DECL. */
    function declarations(id) {
      if (!DS.has(id)) return null;
      const s = DECL.get(id);
      const out = {};
      if (!s) return out;
      for (const [name, d] of s) {
        const e = {
          type: d.type == null ? null : String(d.type),
          unit: d.unit == null ? null : String(d.unit),
          /* (#R819) 量も読者の陳述なので、保存されるものの中に在る。 */
          quantity: d.quantity == null ? null : copy(d.quantity),
          at: (typeof d.at === 'number' && isFinite(d.at)) ? d.at : null,
        };
        if (d.refused) e.refused = copy(d.refused);
        Object.defineProperty(out, name, { value: e, enumerable: true });
      }
      return out;
    }

    /* Put saved declarations back. ⚠ THROUGH declareField, NOT INTO THE STORE. A reload is the one
       moment when 「読者が述べたこと」 and 「データが述べていること」 can have drifted apart: the
       reader may have dropped a newer file under the same project, a column may be gone, a column of
       numbers may now hold 「明治22年」. Copying the saved statement in would restore a `number` that
       is not a number and would be exactly the claim-with-no-author this file refuses everywhere
       else. Each column is re-verified against the features that actually arrived, and the ones that
       no longer hold come back NAMED in `refused` — the reader decides, not this file.
       ⚠ `ok` IS ABOUT THE CALL, NOT ABOUT THE COLUMNS. Every ok:false out of this file carries a
       `why`; a partly-restorable set has no single one, so the per-column reasons are the answer and
       `applied` is how many were re-declared. */
    function restoreDeclarations(id, decls, { emitEdit = true } = {}) {
      const g = openFor(id);
      if (!g.ok) return g;
      /* Not an object = nothing was handed over that could be a declaration. Told with the same code
         a declaration with neither type nor unit gets, because it is the same fact. */
      if (decls == null || typeof decls !== 'object') return no('nothing-declared', { id: String(id) });
      const refused = [];
      let applied = 0;
      for (const name of Object.keys(decls)) {
        const d = decls[name];
        if (!d || typeof d !== 'object') { refused.push({ field: name, why: 'nothing-declared', detail: { field: name } }); continue; }
        const spec = {};
        if (d.type != null) spec.type = d.type;
        if (d.unit != null) spec.unit = d.unit;
        if (d.quantity != null) spec.quantity = d.quantity;
        const r = declareField(id, name, spec, d);
        if (!r.ok) { refused.push(r.detail ? { field: name, why: r.why, detail: r.detail } : { field: name, why: r.why }); continue; }
        applied++;
      }
      if (applied && emitEdit) emit('edit', g.rec);
      return { ok: true, applied, refused };
    }

    function editValues(id, edits) {
      const g = openFor(id);
      if (!g.ok) return g;
      const rec = g.rec;
      if (!Array.isArray(edits) || !edits.length) return no('no-edits');

      /* ⚠ EVERY EDIT IS CHECKED BEFORE ANY IS APPLIED. A batch that stops halfway leaves the record
         in a state the reader did not ask for and the undo stack does not describe. */
      const plan = [];
      for (const e of edits) {
        const idx = (e && typeof e.index === 'number' && Number.isInteger(e.index)) ? e.index : null;
        if (idx == null) return no('index-not-a-number', { index: (e && e.index) == null ? null : String(e.index) });
        if (idx < 0 || idx >= rec.count) return no('index-out-of-range', { index: idx, count: rec.count });
        const field = e.field;
        if (typeof field !== 'string' || field === '') return no('field-not-named');
        /* ⚠ AN UNKNOWN COLUMN IS NOT CREATED HERE. addField is how a column comes into existence,
           on every row at once; writing one cell of a name nobody declared would make a column that
           exists for one feature and is empty for the rest, without the reader asking for it. */
        if (!hasField(rec, field)) return no('unknown-field', { field, fields: fieldNames(rec) });
        if (typeof e.value === 'undefined') return no('value-undefined', { index: idx, field });
        plan.push({ index: idx, field, had: true, value: e.value });
      }

      const inverse = applyPayload(rec, { kind: 'values', items: plan });
      commitEdit(rec, 'values', plan.length, inverse);
      return { ok: true, changed: plan.length, fields: copy(rec.fields) };
    }

    function addField(id, name, value) {
      const g = openFor(id);
      if (!g.ok) return g;
      const rec = g.rec;
      if (typeof name !== 'string' || name === '') return no('field-not-named');
      if (hasField(rec, name)) return no('field-exists', { field: name });
      if (typeof value === 'undefined') value = null;
      changeRows(rec, row => {
        row.properties ||= {};
        row.properties[name] = value;
      });
      commitEdit(rec, 'add-field', rec.count, { kind: 'column-remove', name });
      return { ok: true, field: copy(rec.fields.find((f) => f.name === name)) };
    }

    function removeField(id, name) {
      const g = openFor(id);
      if (!g.ok) return g;
      const rec = g.rec;
      if (typeof name !== 'string' || name === '') return no('field-not-named');
      if (!hasField(rec, name)) return no('unknown-field', { field: name, fields: fieldNames(rec) });
      const axis = timeAxisUse(rec, name);
      if (axis) return no('field-in-time-axis', { field: name, role: axis, kind: rec.time.kind });
      /* ⚠ SOMETHING DOWNSTREAM MAY BE READING THIS COLUMN, AND THIS FILE CANNOT TELL. A recipe's
         params hold column names (aggregate's `field`, dissolve's `by`, filter's `where`), but the
         answer 「この列は使われていない」 would have to be true for every op that exists TODAY and
         for the next one — a list this file would have to keep, which is the case-by-case shape
         .agents/rules/no-ad-hoc-hardcoding.md forbids. Marking the dependents `stale` would be worse
         than refusing: a re-run of a step whose column is gone does not produce a stale answer, it
         produces a refusal the reader meets later, with the column already unrecoverable if they
         have closed the session. So a column with dependents is not removed, and the reader is told
         what is in the way — deleting those steps is a decision they can still make. */
      const deps = dependents(id);
      if (deps.length) return no('field-has-dependents', { field: name, dependents: deps.map((d) => d.id) });
      const undoPayload = applyPayload(rec, { kind: 'column-remove', name });
      commitEdit(rec, 'remove-field', undoPayload.items.length, undoPayload);
      return { ok: true, removed: undoPayload.items.length };
    }

    function renameField(id, from, to) {
      const g = openFor(id);
      if (!g.ok) return g;
      const rec = g.rec;
      if (typeof from !== 'string' || from === '' || typeof to !== 'string' || to === '') return no('field-not-named');
      if (!hasField(rec, from)) return no('unknown-field', { field: from, fields: fieldNames(rec) });
      if (from === to) return no('nothing-declared', { field: from });
      if (hasField(rec, to)) return no('field-exists', { field: to });
      /* Same two guards as removeField, and for the same reason: from the outside, a rename IS a
         removal of that name. */
      const axis = timeAxisUse(rec, from);
      if (axis) return no('field-in-time-axis', { field: from, role: axis, kind: rec.time.kind });
      const deps = dependents(id);
      if (deps.length) return no('field-has-dependents', { field: from, dependents: deps.map((d) => d.id) });
      const undoPayload = applyPayload(rec, { kind: 'column-rename', from, to });
      commitEdit(rec, 'rename-field', 1, undoPayload);
      return { ok: true, from, to };
    }

    function step(id, fromKey, toKey) {
      const g = openFor(id);
      if (!g.ok) return g;
      const s = editState(id);
      if (!s[fromKey].length) return no(fromKey === 'undo' ? 'nothing-to-undo' : 'nothing-to-redo');
      const e = s[fromKey].pop();
      const back = applyPayload(g.rec, e.undo);
      if (!back) return no('edit-not-reversible', { kind: e.kind });
      s[toKey].push({ at: Date.now(), kind: OPPOSITE[e.kind] || e.kind, count: e.count, cells: cellsOf(back), undo: back });
      remeasure(g.rec);
      noteEdit(g.rec);
      emit('edit', g.rec);
      for (const d of dependents(g.rec.id)) invalidate(d.id, 'input-edited');
      return { ok: true, applied: e.kind, undo: s.undo.length, redo: s.redo.length };
    }

    /* What is on the stacks, and HOW MUCH IS ACTUALLY HELD. ⚠ `bytes` is measured, not asserted:
       the claim 「取り消しはスナップショットを積まない」 is only checkable if the size of the log can
       be compared against the size of one copy of the features, which is what
       tests/r737-gis-edits-checks does. It is serialised on demand — the log is small by
       construction, and a number carried on the record would be a second thing to keep correct. */
    function history(id) {
      const s = EDITS.get(id);
      if (!s) return { undo: 0, redo: 0, bytes: 0, entries: [] };
      let bytes = null;
      try { bytes = JSON.stringify({ u: s.undo.map((e) => e.undo), r: s.redo.map((e) => e.undo) }).length; } catch (_) { bytes = null; }
      return {
        undo: s.undo.length,
        redo: s.redo.length,
        bytes,
        entries: s.undo.map((e) => ({ at: e.at, kind: e.kind, count: e.count, cells: e.cells })),
      };
    }

    /* The whole chain that produced a dataset, oldest first — what the reader sees as 「この結果は
       どこから来たか」 and what a saved project replays in order. */
    function lineage(id) {
      const seen = new Set(), out = [];
      (function walk(x) {
        if (!x || seen.has(x)) return;
        seen.add(x);
        const rec = DS.get(x);
        if (!rec) return;
        for (const i of ((rec.provenance && rec.provenance.inputs) || [])) walk(i);
        out.push(rec);
      })(id);
      return out;
    }

    /* Everything but features() — the shape js/gis-project.js writes and the panel lists. */
    function describe(id) {
      const r = DS.get(id);
      if (!r) return null;
      const out = {};
      /* The accessors are the payload doors, not description: features() for a vector, raster()/read()
         for a grid. Naming all three keeps 「記述」 the same size whatever the record holds. */
      for (const k of Object.keys(r)) if (k !== 'features' && k !== 'raster' && k !== 'read') out[k] = r[k];
      return JSON.parse(JSON.stringify(out));
    }

    const API = {
      add, remove, dependents, lineage, describe, invalidate,
      stale: (id) => { const r = DS.get(id); return (r && r.stale) || null; },
      get: (id) => DS.get(id) || null,
      list: () => Array.from(DS.values()),
      ids: () => Array.from(DS.keys()),
      has: (id) => DS.has(id),
      /* (atlas-completion-verdict) see OPENED above */
      readRecord, versionOf: (id) => versionOf(DS.get(id)),
      lastOpened: (id) => (OPENED.has(id) ? OPENED.get(id) : null),
      /* ⚠ THE COUNTER IS NOT RESET (#R735). It used to be, one line under the comment in claimId that
         says it never goes down — and for the same reason that comment gives: clear() is what
         js/gis-project.js calls before restoring a saved project, so the very next thing that happens
         is `ds-1`..`ds-n` arriving BY NAME. Zeroing the counter put the generator back behind ids that
         are about to exist, which is the collision #R732 fixed, reintroduced by the one caller that
         empties the registry. Emptiness is not a reason to forget which names have been issued. */
      clear: () => { for (const id of Array.from(DS.keys())) remove(id); },
      subscribe: (fn) => { if (typeof fn === 'function') subs.push(fn); return () => { const i = subs.indexOf(fn); if (i >= 0) subs.splice(i, 1); }; },
      /* exposed because js/gis-ops.js must type the columns of its OWN output the same way an import
         is typed — two typing rules would drift, and the drift would show up as a column that can be
         compared in one panel and not in the other */
      typeColumn, geometryKind, countWithGeometry, asNumber, asDate, isEmpty,
      /* ⚠ (#R819) THE SAME RULE, AS SOMETHING THAT CAN CROSS A THREAD. Handed to
         js/gis-expr.js's `worker.install(w, { rule })`, which calls it once on THIS thread to check
         that the three functions it needs are built, and then hands its SOURCE to js/gis-worker.js.
         ⚠ It is the factory, not `RULE`: see the note at numberRuleFactory. A caller wanting the
         verdict on this thread asks `asNumber` / `isEmpty` / `typeColumn` above — the very objects
         this factory built — so there is no thread on which a second rule exists. */
      numberRuleFactory,
      /* (#R738) 属性の編集。⚠ `editable` is the gate the five mutating doors already ask; it is
         exposed so a panel can DISABLE the control instead of offering an edit that will be refused,
         and so that the reason (an op's output, a grid, a stale record) is the same sentence in both
         places. */
      editable: (id) => { const g = openFor(id); return g.ok ? { ok: true } : g; },
      declareField: (id, name, spec) => declareField(id, name, spec), declareGeoBasis, changeMeaning, sameMeaning, editValues, addField, removeField, renameField, history,
      /* (#R749) 宣言は取り消し履歴と寿命が違う。js/gis-project.js writes declarations() into the save
         and hands it back to restoreDeclarations() on load; the history is not saved at all. */
      declarations, restoreDeclarations,
      undo: (id) => step(id, 'undo', 'redo'),
      redo: (id) => step(id, 'redo', 'undo'),
      /* The one reader of a `time` declaration (#R735): js/gis-ops.js asks it rather than carrying a
         second interpretation of the four shapes, and the checks measure the same answer the ops use. */
      timeSpan, momentOf, positionCount,
    };
    try { window.IntMapData = API; } catch (_) { }
    return API;
  })();
}
