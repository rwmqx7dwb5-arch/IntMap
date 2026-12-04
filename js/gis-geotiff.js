/* ============================================================================
 *  IntMap · THE GEOTIFF READER — window.IntMapGisGeotiff   (#R749)
 * ----------------------------------------------------------------------------
 *  docs/GIS-CORE.md §6 said it plainly: 「ラスターは 4326 の格子だけ。GeoTIFF を読む汎用の入口は
 *  無く（js/data-layers.js の Köppen が専用の経路を持つ）」. Every numeric grid this app has ever
 *  drawn arrived through a reader written for that one dataset, so a reader who HAS a GeoTIFF — a
 *  DEM tile, a population count, a rainfall month, anything a government publishes — had no door at
 *  all. This file is that door, and nothing else.
 *
 *  ⚠ NO DEPENDENCY WAS ADDED. Same reason js/gis-geopackage.js writes SQLite by hand: TIFF 6.0
 *  (Adobe, 1992) and the OGC GeoTIFF standard (1.1, OGC 19-008r4) are published precisely so that a
 *  reader can be written against them, and what this path needs is the header, the IFD, the strip
 *  or tile table, four decompressors and the model transformation. The `geotiff` npm package also
 *  knows how to WRITE, how to speak HTTP range requests and how to decode JPEG — none of which is
 *  wanted here, and all of which would arrive.
 *
 *  ══ THE CONTRACT ══════════════════════════════════════════════════════════════════════════════
 *      sniff(bytes)          → boolean   (the four magic bytes, both orders, BigTIFF included)
 *      refusals()            → [code, …] every code this module can answer or throw with
 *      read(bytes, {ctx})    → { ok:true, grid } | { ok:false, why, detail }
 *      readSource(supply, o) → the same, from a supply that answers BYTE RANGES  (#R752, §2b)
 *      readUrl(url, o)       → the same, over HTTP range requests                (#R752, §2b)
 *
 *  ══ (#R752) A COG'S POINT IS NOT THAT IT CAN BE READ ══════════════════════════════════════════
 *  It is that the part you want can be had WITHOUT the rest of the file. Until now the only door
 *  here took the whole file as bytes, so a 4 GB DEM had to be 4 GB in memory before one pixel could
 *  be asked for, and the overviews — the very thing a COG carries so that a small picture costs a
 *  small read — were COUNTED and never read. Three things were added, and the bytes door is
 *  unchanged (it is still the cheapest path when the bytes are already here):
 *    · a byte supply is `{ size, read(offset, length) → Promise<Uint8Array> }`, and everything above
 *      it asks that and nothing else. `httpSource(url)` is one implementation of it.
 *    · every IFD is listed — `grid.levels` gives width/height/pixel size per level, `grid.levelAt(i)`
 *      opens one, `grid.levelFor({dx,dy})` picks the SMALLEST level that still meets the ask and
 *      SAYS whether it met it (`meets`). ⚠ A level never claims to be the full resolution: it
 *      carries `level`, `isOverview` and its own `affine`.
 *    · `grid.readRegion({x,y,width,height}|{bbox})` reads only the tiles (or strips) that COVER the
 *      window. `grid.readAll(band)` is the same over the whole image, swept in bounded batches.
 *  ⚠ `grid.read(i)` STAYS SYNCHRONOUS because a raster record's band accessor is (js/gis-raster.js
 *  walks it in a loop). Over a ranged supply the bytes are not here yet, so it answers
 *  `pixels-not-resident` rather than returning a half-filled array — 「取れなかった」 and
 *  「0 だった」 must not be the same answer (docs/GIS-CORE.md §1.4).
 *
 *  `why` is a CODE, never a sentence — the nine languages live at the call site (docs/GIS-CORE.md
 *  §2.2). This module does not register a dataset, does not touch the map, and DOES NOT RE-PROJECT:
 *  the one transform rule is js/gis-crs.js applied by the importer, and a second one here would be
 *  the 「同じ判断を 2 か所に持たせる」 that .agents/rules/no-ad-hoc-hardcoding.md forbids. What it
 *  gives the caller instead is everything that rule needs: the EPSG code the GeoKeys STATE (or
 *  `null` — 「述べていない」 is not 「4326 だった」), the citation text verbatim, and the raw model
 *  tags, so the reader can see who said what.
 *
 *  `grid` is:
 *      { width, height, bands:[{name, unit, nodata, sampleFormat, bits}], crs, crsText,
 *        model:{ tiepoint, pixelScale, transform, rasterType },
 *        affine:{ x0, y0, dx, dy, rotated },
 *        layout:'strip'|'tile', compression, predictor, planarConfig, photometric,
 *        ifds, overviews, read(bandIndex) }
 *
 *  `affine.x0`/`y0` are the coordinates of the UPPER-LEFT CORNER of pixel (0,0) in the file's own
 *  CRS; `dx`/`dy` are both POSITIVE and row 0 is the northern row, which is the same convention
 *  js/gis-raster.js already holds (docs/GIS-CORE.md §1.4: 「行は北から南へ進む」). GeoKey 1025 identifies sample-centre ties;
 *  pixelToModel normalizes them to corners and keeps both basis vectors of rotated images.
 *
 *  ══ ⚠⚠⚠ MISSING IS NaN, NEVER ZERO ════════════════════════════════════════════════════════════
 *  docs/GIS-CORE.md §1.4 holds the rule and the reason in one line: 「欠損を 0 で埋めない（0 は海面
 *  の標高で、雨量ゼロである）」. The GDAL_NODATA tag (42113) is an ASCII number, and every pixel
 *  equal to it becomes NaN in the array `read()` returns. A file that states no nodata gets none
 *  invented for it.
 *
 *  ══ ⚠⚠⚠ read() IS A DOOR, NOT AN INGEST ═══════════════════════════════════════════════════════
 *  Opening the file parses the header, the IFD, the georeference and the chunk TABLE — it does not
 *  expand a single pixel. A 4,000 × 4,000 band is 128 MB as doubles, and the panel, the chain, the
 *  registry and the save path all want metadata only (docs/GIS-CORE.md §1.4 says the same about
 *  `features()`). So the Float64Array is built when `read(i)` is called, and the decompressors run
 *  then too. Two consequences, both stated rather than hidden:
 *    · a chunk that is corrupt INSIDE its declared byte range is not seen at open. `read()` THROWS
 *      an Error carrying `.why` from the same vocabulary `refusals()` publishes — a decoder that
 *      returned a half-filled array of zeros would be the 「0 で埋める」 defect wearing a different
 *      hat.
 *    · ⚠ ONE EXCEPTION, AND IT IS THE PLATFORM'S: Deflate is decompressed by DecompressionStream,
 *      which is ASYNCHRONOUS, and `read(i)` is synchronous because a grid's band accessor is
 *      (js/gis-raster.js walks it in a loop). So a Deflate image has its chunks INFLATED during the
 *      async open — the bytes held are the file's own uncompressed sample bytes, not the eightfold
 *      Float64 expansion, and that pass is where `ctx` ticks. Every other compression stays lazy.
 *
 *  ══ WHAT IT REFUSES, AND WHY EACH REFUSAL IS A MEASUREMENT ════════════════════════════════════
 *    not-tiff                 the first bytes are not a TIFF header
 *    bigtiff-unsupported      ⚠ (#R756) A BigTIFF IS NOW READ. Magic 43 states its own offset width
 *                             in bytes 4–5, and the one BigTIFF in the world states 8; this refusal
 *                             is what is left of the container — a header that states any other
 *                             width, or a non-zero reserved field, is a variant of the format this
 *                             reader cannot address and says so rather than reading the wrong bytes
 *    tiff-truncated           an IFD, a tag's value area or a chunk lies past the last byte
 *    tiff-corrupt             the tags contradict each other (no dimensions, no chunk table, one
 *                             count per sample that is not one count per sample)
 *    compression-unsupported  `detail` carries the number AND the registry's name for it, because
 *                             「読み込めませんでした」 over twenty causes is the failure js/map-ui.js's
 *                             reasonText already records
 *    jpeg-in-tiff-unsupported compression 6/7. Named apart because it is the one a reader is most
 *                             likely to meet and the only one whose fix is 「re-export it」.
 *                             ⚠ STILL REFUSED IN #R756, AND HERE IS WHY IT WAS NOT DONE WITH THE
 *                             OTHER THREE (.agents/rules/no-ad-hoc-hardcoding.md §6): a TIFF's JPEG
 *                             tiles are not JPEG FILES — TIFF 6.0's technote 2 splits the tables
 *                             (JPEGTables, tag 347) away from the entropy-coded scan, so decoding
 *                             one means either writing a baseline JPEG decoder here or synthesising
 *                             a whole JFIF stream per tile to hand to the platform's, and the
 *                             platform's decoder answers in 8-bit sRGB — which is a picture, not
 *                             the 12-bit and floating-point SAMPLES this door exists to carry.
 *                             消せる条件: a runtime decoder that returns the original sample values
 *                             for a given component, or a decoder written here against T.81
 *    predictor-unsupported    horizontal differencing on 64-bit samples, TN3's floating-point
 *                             predictor 3 over samples that are NOT floating point, or a predictor
 *                             value neither TIFF 6.0 nor TN3 defines. ⚠ (#R756) predictor 3 over
 *                             float32/float64 IS undone now, and so is predictor 2 up to 32 bits
 *    sample-format-unsupported  SampleFormat 4 (undefined), or samples that do not agree
 *    bits-unsupported         bit depths below 8, not a multiple of 8, or unequal across samples
 *    planar-separate-unsupported  ⚠ (#R756) PlanarConfiguration 2 IS NOW READ — a band per plane of
 *                             strips or tiles, which is what GDAL writes with INTERLEAVE=BAND. What
 *                             is left under this name is a PlanarConfiguration that is neither 1
 *                             nor 2: TIFF 6.0 defines no third value, and reading one as chunky
 *                             would label one band's pixels as another's
 *    no-georeference          neither (ModelTiepoint + ModelPixelScale) nor ModelTransformation.
 *                             ⚠ A TIFF without those is a picture, not a grid, and placing it
 *                             somewhere plausible is how a map states what nobody said
 *    grid-degenerate          a pixel size of zero or negative, or non-finite corner — the same
 *                             refusal js/gis-raster.js makes at registration (§1.4), made earlier
 *    deflate-unavailable      no DecompressionStream in this runtime
 *    lzw-corrupt              a code outside the table, or a stream that ends mid-symbol
 *    packbits-corrupt         a run that runs off the end of its chunk
 *    chunk-short              a chunk decompressed to fewer bytes than its geometry needs
 *    band-out-of-range        read(i) for a band the file does not have
 *    cancelled                the reader asked to stop (docs/GIS-CORE.md §2.6)
 *    fetch-failed             the request could not be made at all (no fetch, network, CORS)
 *    http-status              the server answered with something that is neither 200 nor 206
 *    range-unsupported        ⚠ THE SERVER IGNORED THE RANGE. It answered 200 with the whole body,
 *                             so reading this file means downloading all of it — which is the
 *                             opposite of why a COG was asked for. Refused BY NAME; a caller who
 *                             wants it anyway passes `allowWholeFile:true` and is then TOLD, in
 *                             `grid.source.wholeFile`, that the whole file came down
 *    source-unreadable        a byte supply that is not one, or that returned fewer bytes than the
 *                             range it was asked for (a short read silently padded would be the
 *                             「0 で埋める」 defect one level lower down)
 *    pixels-not-resident      the synchronous read(i) over a ranged supply, before readAll/readRegion
 *    level-out-of-range       levelAt(i) for an IFD the file does not have
 *    region-out-of-range      a window outside the image, or a bbox asked of a rotated model
 *    resolution-not-stated    levelFor() with no dx — a silently chosen resolution is the same
 *                             defect js/gis-warp.js refuses `resample-method-not-stated` for
 *
 *  ⚠ A ROTATED MODEL IS REPORTED, NOT FLATTENED. ModelTransformation may carry rotation/shear; the
 *  grid is still read and `affine.rotated` is true with the full 4×4 in `model.transform`. Quietly
 *  dropping the off-diagonal terms would put every pixel somewhere it is not, silently, which is
 *  worse than either refusing or telling.
 * ==========================================================================*/

import { explainFetchFailure, describeResponse, looksLikeAPage, rangeMetadata, strongEtag } from './gis-http.js';
import { reachingFetch } from './gis-fetch.js';

export function makeGisGeotiff() {
  return (function () {

    /* ══ 0 · THE VOCABULARY ════════════════════════════════════════════════════════════════════ */

    /* ⚠ DECLARED, AND ENFORCED BY THE CONSTRUCTOR BELOW (same device as js/gis-geopackage.js).
       `refusals()` is read by the call site that has to write one sentence per code, and a list
       that merely DESCRIBES the returns drifts from them the first time a code is added. bad()
       throwing on an undeclared code is what keeps the two the same set. */
    const REFUSALS = Object.freeze([
      'not-tiff', 'bigtiff-unsupported', 'tiff-truncated', 'tiff-corrupt',
      'compression-unsupported', 'jpeg-in-tiff-unsupported', 'predictor-unsupported',
      'sample-format-unsupported', 'bits-unsupported', 'planar-separate-unsupported',
      'no-georeference', 'grid-degenerate', 'deflate-unavailable',
      'lzw-corrupt', 'packbits-corrupt', 'chunk-short', 'band-out-of-range', 'cancelled',
      /* (#R752) the byte supply, the levels and the window — see §2b and §7 */
      'fetch-failed', 'http-status', 'range-unsupported', 'source-unreadable',
      'pixels-not-resident', 'level-out-of-range', 'region-out-of-range', 'resolution-not-stated',
    ]);

    const bad = (why, detail) => {
      if (REFUSALS.indexOf(why) < 0) throw new Error('gis-geotiff: undeclared refusal code ' + why);
      return detail === undefined ? { ok: false, why: why } : { ok: false, why: why, detail: detail };
    };

    /* The same vocabulary, thrown — for the decode that happens after the open has returned. */
    function raise(why, detail) {
      const r = bad(why, detail);
      const e = new Error('gis-geotiff: ' + why);
      e.why = r.why;
      e.detail = r.detail === undefined ? null : r.detail;
      throw e;
    }

    /* ══ 1 · CANCELLATION AND PROGRESS ═════════════════════════════════════════════════════════
       ⚠ THE UNIT IS TIME, NOT A COUNT (docs/GIS-CORE.md §2.6). 「1,000 画素ごと」 is 3 ms of one file
       and 40 s of another; what matters is how long this thread has been held, and one frame at
       60 Hz is what the renderer needs. Same shape as js/gis-ops.js's makeCtx so that a caller which
       already has a ctx (the ops layer does) hands it straight through instead of owning two. */
    const FRAME_MS = 16;
    function nowMs() {
      try { if (typeof performance !== 'undefined' && performance && performance.now) return performance.now(); } catch (_) { }
      return Date.now();
    }
    function makeCtx(opts) {
      const o = opts || {};
      const sig = o.signal || null;
      const onp = (typeof o.onProgress === 'function') ? o.onProgress : null;
      let last = nowMs(), done = 0;
      return {
        aborted: () => !!(sig && sig.aborted),
        signal: sig,
        done: () => done,
        async tick(units, total) {
          done += (typeof units === 'number' && isFinite(units)) ? units : 1;
          if (sig && sig.aborted) return false;
          const t = nowMs();
          if (t - last < FRAME_MS) return true;
          last = t;
          if (onp) { try { onp({ done: done, total: (typeof total === 'number' ? total : null) }); } catch (_) { } }
          await new Promise((res) => setTimeout(res, 0));
          return !(sig && sig.aborted);
        },
      };
    }
    function ctxOf(opts) {
      const o = opts || {};
      if (o.ctx && typeof o.ctx.tick === 'function') return o.ctx;
      return makeCtx(o);
    }

    /* ══ 2 · THE CONTAINER ═════════════════════════════════════════════════════════════════════ */

    function u8of(bytes) {
      if (bytes instanceof Uint8Array) return bytes;
      if (bytes instanceof ArrayBuffer) return new Uint8Array(bytes);
      if (bytes && typeof bytes.byteLength === 'number' && bytes.buffer) return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      return null;
    }

    /* The four headers TIFF 6.0 and BigTIFF define. ⚠ (#R756) BOTH ARE READ, so sniffing true for
       magic 43 is no longer a promise the open breaks: the two containers differ in four widths and
       in nothing else, and those widths are parameters of the one walk below (§2a). */
    function sniff(bytes) {
      const u = u8of(bytes);
      if (!u || u.length < 4) return false;
      const a = u[0], b = u[1], c = u[2], d = u[3];
      if (a === 0x49 && b === 0x49 && (c === 0x2A || c === 0x2B) && d === 0x00) return true;   /* II*\0 · II+\0 */
      if (a === 0x4D && b === 0x4D && c === 0x00 && (d === 0x2A || d === 0x2B)) return true;   /* MM\0* · MM\0+ */
      return false;
    }

    /* TIFF 6.0 field types, by the byte count of one value. 16/17/18 are BigTIFF's and appear here
       only so that a stray entry is measured rather than mis-sized. */
    const TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8, 16: 8, 17: 8, 18: 8 };

    const T = {
      NEW_SUBFILE: 254, WIDTH: 256, HEIGHT: 257, BITS: 258, COMPRESSION: 259, PHOTOMETRIC: 262, FILL_ORDER: 266,
      STRIP_OFFSETS: 273, SAMPLES: 277, ROWS_PER_STRIP: 278, STRIP_COUNTS: 279,
      PLANAR: 284, PREDICTOR: 317, TILE_WIDTH: 322, TILE_HEIGHT: 323,
      TILE_OFFSETS: 324, TILE_COUNTS: 325, SAMPLE_FORMAT: 339,
      PIXEL_SCALE: 33550, TIEPOINT: 33922, TRANSFORM: 34264,
      GEO_KEYS: 34735, GEO_DOUBLES: 34736, GEO_ASCII: 34737,
      GDAL_METADATA: 42112, GDAL_NODATA: 42113,
    };

    const dvOf = (u) => new DataView(u.buffer, u.byteOffset, u.byteLength);

    /* ══ 2a · THE TWO CONTAINERS, AS FOUR WIDTHS (#R756) ═══════════════════════════════════════
       A BigTIFF (Adobe's 2002 proposal, and what GDAL writes the moment a file would pass 4 GB) is
       not a different format: it is TIFF 6.0 with 64-bit offsets. Four numbers change — how wide an
       offset is, how wide an IFD's entry COUNT is, how wide a field's value count is, and therefore
       how wide one entry is — and every other sentence in this file (the tags, the geokeys, the
       chunk table, the four decompressors, the predictors) is unchanged.
       ⚠ SO THE WIDTHS ARE PARAMETERS OF THE ONE WALK, NOT A SECOND WALK. Until #R756 they were
       written into readIfd() and readValues() as the literals 2, 4 and 12, and the container was
       refused because the literals could not say anything else — 「幅が固定されていたこと」 is the
       structure that produced the refusal, and it is what is fixed here rather than the case
       (.agents/rules/no-ad-hoc-hardcoding.md §2). A third container with a fifth width would be a
       row in this table and nothing else. */
    const CONTAINERS = {};
    for (const spec of [
      { magic: 42, dirCountBytes: 2, valueCountBytes: 4, offsetBytes: 4, headerBytes: 8 },
      { magic: 43, dirCountBytes: 8, valueCountBytes: 8, offsetBytes: 8, headerBytes: 16 },
    ]) {
      /* tag(2) · type(2) · value count · value-or-offset. The last field is also how many bytes of
         a value may stay INSIDE the entry, which is why inlineBytes is not a fifth number. */
      spec.entryBytes = 2 + 2 + spec.valueCountBytes + spec.offsetBytes;
      spec.inlineBytes = spec.offsetBytes;
      CONTAINERS[spec.magic] = Object.freeze(spec);
    }

    /* An unsigned integer of 2, 4 or 8 bytes, in the file's own order. ⚠ EIGHT BYTES ARE MEASURED
       BEFORE THEY ARE BELIEVED: a Uint8Array is indexed by a Number, so an offset past 2^53 cannot
       be reached by anything here, and handing back a rounded one would read the wrong bytes in
       silence. null is 「この値はこのランタイムでは届かない」 and the caller turns it into
       tiff-truncated with the offset in hand — the same distinction docs/GIS-CORE.md §1.4 draws
       between 「取れなかった」 and 「0 だった」. */
    function uintAt(dv, at, le, bytes) {
      if (bytes === 2) return dv.getUint16(at, le);
      if (bytes === 4) return dv.getUint32(at, le);
      const v = dv.getBigUint64(at, le);
      return v <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(v) : null;
    }

    /* ══ 2b · WHERE THE BYTES COME FROM (#R752) ════════════════════════════════════════════════
       A byte supply is `{ size, read(offset, length) → Promise<Uint8Array> }` and nothing more. The
       IFD walk, the chunk table and the decoders below ask THAT, so a supply backed by an array
       already in memory, by a File, by a test's own closure or by an HTTP server is the same object
       to this reader — which is the whole reason the HTTP case did not require a second reader. */

    function residentSource(u) {
      /* ⚠ `resident` is how the layers above know the bytes are ALL here: the synchronous read(i)
         and the eager Deflate pass are legal only then. It is deliberately not reachable from the
         returned grid — a grid that held the file would be the 「開いただけで展開する」 shape §7
         exists to avoid, measured by tests/geo-gis-geotiff-checks.test.mjs #R749 ⑨. */
      return {
        size: u.byteLength, ranged: false, resident: u, requests: 1,
        url: null, wholeFile: false, rangeSupported: null,
        async read(off, len) { return u.subarray(off, off + len); },
      };
    }

    const isByteSupply = (v) => !!(v && typeof v === 'object' && typeof v.read === 'function'
      && typeof v.size === 'number' && isFinite(v.size) && v.size >= 0);

    /* ⚠ THE THREE CEILINGS BELOW ARE ESTIMATES AND SAY SO (.agents/rules/no-ad-hoc-hardcoding.md §4
       wants the observation, the expiry and the canonical place; where there is no observation yet,
       it wants that said rather than dressed up).
       · BLOCK_BYTES 65,536 — a ranged supply is asked in ALIGNED BLOCKS, so that an IFD walk which
         reads a 2-byte count, then n×12 bytes of entries, then a value area is one round trip and
         not forty, and so that neighbouring tiles of one window share their reads. 64 KiB is four
         times the 16 KiB GDAL's COG driver reserves for the header area by default; it is a
         judgement from that published default, NOT a measurement against a live server.
         失効条件: a file whose header area is bigger makes opening cost two round trips or more —
         visible, because `grid.source.requests` counts them. 正本はこの定数。
         ⚠ THE COST OF ALIGNING IS OVER-FETCH, AND IT IS BOUNDED: a read of n bytes never pulls more
         than n + 2 blocks, and neighbouring tiles of one window then cost nothing because they land
         in blocks already held. Measured on the scratch fixture of this round: a 10×6 window of a
         256×256 image in 64×64 tiles pulled 128 KiB of a 137 KiB file — the alignment dominates at
         that SIZE, and the same window of a real 400 MB COG pulls the same 128 KiB.
       · HOLD_BYTES 33,554,432 — the ceiling on bytes this reader keeps at once (blocks + chunks).
         上限の無い保持を作らない: #R673 measured a DEM tile store that HAD a stated limit and no
         mechanism that enforced it, and 480 tiles stayed resident. 32 MiB is 「a 4096×4096 16-bit
         tile, twice」 — an estimate of one window's worth, not a measurement.
         失効条件: when one window's covering tiles exceed it, the same tile is fetched twice and
         `requests` rises; that is the signal to raise it, not a guess.
       · BATCH_BYTES — one sweep's fetch-then-decode batch, kept a quarter of HOLD_BYTES so that a
         batch cannot evict itself while it is being decoded. Derived, not independent. */
    const BLOCK_BYTES = 65536;
    const HOLD_BYTES = 32 * 1024 * 1024;
    const BATCH_BYTES = HOLD_BYTES >> 2;
    const recentBlocks = new Map();
    let recentBytes = 0;

    function revisit(key, bytes) {
      const held = recentBlocks.get(key);
      if (held) {
        recentBlocks.delete(key);
        recentBytes -= held.length;
      }
      const value = bytes || held;
      if (!value) return null;
      recentBlocks.set(key, value);
      recentBytes += value.length;
      // Reserve at most one existing decode batch for blocks shared across window reads.
      while (recentBytes > BATCH_BYTES) {
        const oldest = recentBlocks.keys().next().value;
        recentBytes -= recentBlocks.get(oldest).length;
        recentBlocks.delete(oldest);
      }
      return value;
    }

    /* The block cache over a supply. ⚠ Everything it hands back over a RANGED supply is a copy, so
       that eviction can never pull the ground out from under a caller mid-decode. */
    function makeReader(src, seed) {
      const resident = src.resident || null;
      const blocks = new Map();        /* block index → Uint8Array, least-recently-used first */
      const pending = new Map();       /* block index → the fetch already in flight for it */
      const pendingBySignal = new WeakMap();
      let held = 0;

      function evict() {
        while (held > HOLD_BYTES && blocks.size) {
          const k = blocks.keys().next().value;
          held -= blocks.get(k).length;
          blocks.delete(k);
        }
      }
      function put(index, bytes) {
        if (blocks.has(index)) { held -= blocks.get(index).length; blocks.delete(index); }
        blocks.set(index, bytes);
        held += bytes.length;
      }
      function touch(index) {
        const b = blocks.get(index);
        blocks.delete(index); blocks.set(index, b);
        return b;
      }
      async function pull(b0, b1, signal) {
        const start = b0 * BLOCK_BYTES;
        const end = Math.min(src.size, (b1 + 1) * BLOCK_BYTES);
        const got = u8of(await src.read(start, end - start, signal));
        if (signal?.aborted) return raise('cancelled');
        /* ⚠ A SHORT READ IS NOT SHORT DATA. Padding it would put zeros into a grid where the supply
           simply failed to answer — the same defect as filling missing pixels with 0, one level
           down (docs/GIS-CORE.md §1.4). */
        if (!got || got.length < end - start) return raise('source-unreadable', { offset: start, want: end - start, got: got ? got.length : null });
        for (let b = b0; b <= b1; b++) {
          const from = b * BLOCK_BYTES - start;
          const block = got.slice(from, Math.min(from + BLOCK_BYTES, end - start));
          put(b, block);
          if (src.reuseKey) revisit(src.reuseKey + ':' + b, block);
        }
      }
      /* null means 「outside the file」 — the caller turns that into tiff-truncated, which is a
         statement about the FILE and not about the supply. */
      async function need(off, len, signal) {
        if (signal?.aborted) return raise('cancelled');
        if (!(off >= 0) || !(len >= 0) || off + len > src.size) return null;
        if (len === 0) return new Uint8Array(0);
        if (resident) return resident.subarray(off, off + len);
        const b0 = Math.floor(off / BLOCK_BYTES), b1 = Math.floor((off + len - 1) / BLOCK_BYTES);
        let fetching = pending;
        if (signal) {
          fetching = pendingBySignal.get(signal);
          if (!fetching) { fetching = new Map(); pendingBySignal.set(signal, fetching); }
        }
        /* ⚠ SEVERAL CALLS MAY BE IN FLIGHT (fetchChunks asks for chunks side by side). A block that another call is already
           fetching is AWAITED, not fetched again — without that, two neighbouring chunks that share a block would each
           download it, and the same bytes would be paid for twice (tests/cog-url-connect-checks.test.mjs ① and ⑤). */
        const waits = [];
        let run = -1;
        const flush = (to) => {
          const from = run, p = pull(from, to, signal);
          for (let x = from; x <= to; x++) fetching.set(x, p);
          waits.push(p.finally(() => { for (let x = from; x <= to; x++) if (fetching.get(x) === p) fetching.delete(x); }));
          run = -1;
        };
        for (let b = b0; b <= b1; b++) {
          const prior = !blocks.has(b) && src.reuseKey ? revisit(src.reuseKey + ':' + b) : null;
          if (prior) put(b, prior);
          if (blocks.has(b)) { if (run >= 0) flush(b - 1); continue; }
          if (fetching.has(b)) { if (run >= 0) flush(b - 1); waits.push(fetching.get(b)); continue; }
          if (run < 0) run = b;
        }
        if (run >= 0) flush(b1);
        await Promise.all(waits);
        /* a block another lane's eviction dropped between its arrival and now is fetched once more, singly */
        for (let b = b0; b <= b1; b++) if (!blocks.has(b)) await pull(b, b, signal);
        if (signal?.aborted) return raise('cancelled');
        const out = new Uint8Array(len);
        for (let b = b0; b <= b1; b++) {
          const blk = touch(b);
          const blkStart = b * BLOCK_BYTES;
          const from = Math.max(off, blkStart) - blkStart;
          const to = Math.min(off + len, blkStart + blk.length) - blkStart;
          out.set(blk.subarray(from, to), blkStart + from - off);
        }
        evict();
        return out;
      }
      if (seed && seed.length && !resident) {
        for (let b = 0; b * BLOCK_BYTES < seed.length; b++) {
          const from = b * BLOCK_BYTES;
          put(b, seed.slice(from, Math.min(from + BLOCK_BYTES, seed.length)));
        }
        evict();
      }
      return { size: src.size, need: need, held: () => held };
    }

    /* ── the HTTP supply ──────────────────────────────────────────────────────────────────────
       ⚠ RANGE SUPPORT IS A FACT ABOUT THE SERVER, NOT A HOPE. GitHub Pages, S3 and every ordinary
       static host answer 206; plenty of application servers, proxies and `Content-Encoding: gzip`
       responses do not, and then a Range header comes back as 200 WITH THE WHOLE BODY. Quietly
       accepting that would turn 「necessary bytes only」 into a full download, without saying so — so
       it is refused by name, and a caller who prefers the download asks for it and is told it
       happened (`grid.source.wholeFile`). */
    const hdr = (res, name) => { try { return res.headers && res.headers.get ? res.headers.get(name) : null; } catch (_) { return null; } };

    async function httpSource(url, opts) {
      const o = opts || {};
      const doFetch = reachingFetch(o.fetch);
      if (!doFetch) return bad('fetch-failed', { url: String(url), reason: 'no-fetch-in-this-runtime' });
      const assetVersion = typeof o.assetVersion === 'string' && o.assetVersion ? o.assetVersion : null;
      const ask = (from, to, etag, signal = o.signal) => {
        signal?.throwIfAborted();
        const init = { headers: { Range: 'bytes=' + from + '-' + to }, cache: assetVersion ? 'default' : 'no-store' };
        if (signal) init.signal = signal;
        if (o.credentials) init.credentials = o.credentials;
        if (o.headers) for (const k of Object.keys(o.headers)) if (k.toLowerCase() !== 'range') init.headers[k] = o.headers[k];
        return doFetch(url, init, { requireContentRange: true, requireEtag: !assetVersion, assetVersion, etag });
      };
      const sourceUrl = String(url).split('?')[0];
      const failedFetch = async (e, offset, signal = o.signal) => {
        if (signal?.aborted) return bad('cancelled');
        const details = await explainFetchFailure(String(url), doFetch, e, signal);
        if (signal?.aborted) return bad('cancelled');
        if (details.relay === 'upstream_range_invalid') return bad('source-unreadable', { url: sourceUrl, offset, reason: 'content-range' });
        if (details.relay === 'upstream_range_version_mismatch') return bad('source-unreadable', { url: sourceUrl, offset, reason: 'range-version-changed' });
        return bad('fetch-failed', { ...details, url: sourceUrl, offset });
      };
      const bytesOf = async (r, signal = o.signal) => {
        try {
          signal?.throwIfAborted();
          const value = new Uint8Array(await r.arrayBuffer());
          signal?.throwIfAborted();
          return { ok: true, value };
        } catch (e) {
          return signal?.aborted ? bad('cancelled') : bad('source-unreadable', { url: sourceUrl, reason: 'response-body' });
        }
      };
      let res;
      try { res = await ask(0, BLOCK_BYTES - 1); o.signal?.throwIfAborted(); }
      catch (e) { return failedFetch(e, 0); }
      if (res.status === 200 && looksLikeAPage(res)) {
        /* a sign-in or error PAGE answered the anonymous request: not a server that ignores Range */
        try { if (res.body && res.body.cancel) res.body.cancel(); } catch (_) { }
        return bad('http-status', Object.assign({ url: String(url), status: 200, reason: 'a web page, not the file, came back (usually a sign-in page)' }, await describeResponse(String(url), res)));
      }
      if (res.status === 200) {
        if (!o.allowWholeFile) {
          try { if (res.body && res.body.cancel) res.body.cancel(); } catch (_) { }
          return bad('range-unsupported', { url: String(url), status: 200, acceptRanges: hdr(res, 'accept-ranges') });
        }
        const whole = await bytesOf(res);
        if (!whole.ok) return whole;
        const s = residentSource(whole.value);
        s.url = String(url); s.wholeFile = true; s.rangeSupported = false;
        s.etag = strongEtag(hdr(res, 'etag'));
        return { ok: true, source: s };
      }
      if (res.status !== 206) return bad('http-status', Object.assign({ url: String(url), status: res.status }, await describeResponse(String(url), res)));
      const prefix = await bytesOf(res);
      if (!prefix.ok) return prefix;
      const seed = prefix.value, cr = hdr(res, 'content-range');
      const head = rangeMetadata(cr, 0, BLOCK_BYTES - 1, seed.length);
      if (!head) return bad('source-unreadable', { url: sourceUrl, reason: 'content-range', contentRange: cr, bytes: seed.length });
      const { total } = head, etag = strongEtag(hdr(res, 'etag'));
      if (total <= seed.length) {
        /* the whole file fitted in the first block — it is resident, and it says so honestly */
        const s = residentSource(seed.subarray(0, total));
        s.url = String(url); s.rangeSupported = true; s.etag = etag;
        return { ok: true, source: s };
      }
      const reuseKey = o.reuseRanges && etag && !o.headers && !o.credentials && !o.fetch
        ? JSON.stringify([String(url), res.url || null, etag, total]) : null;
      const src = {
        size: total, ranged: true, resident: null, url: String(url), etag, reuseKey,
        wholeFile: false, rangeSupported: true, requests: 1, seed: seed,
        async read(off, len, readSignal) {
          const signal = o.signal && readSignal && o.signal !== readSignal ? AbortSignal.any([o.signal, readSignal]) : readSignal || o.signal;
          if (signal?.aborted) return raise('cancelled');
          if (!etag && !assetVersion) return raise('source-unreadable', { url: sourceUrl, reason: 'range-version-unverified' });
          let r;
          try { r = await ask(off, off + len - 1, etag, signal); signal?.throwIfAborted(); }
          catch (e) { const f = await failedFetch(e, off, signal); return raise(f.why, f.detail); }
          src.requests++;
          /* the server answered the first range and not this one: say which fact changed */
          if (r.status === 200) return raise('range-unsupported', { url: String(url), status: 200, offset: off });
          if (r.status !== 206) return raise('http-status', Object.assign({ url: String(url), status: r.status, offset: off }, await describeResponse(String(url), r)));
          const part = await bytesOf(r, signal);
          if (!part.ok) return raise(part.why, part.detail);
          const cr = hdr(r, 'content-range');
          const meta = rangeMetadata(cr, off, off + len - 1, part.value.length);
          if (!meta || meta.total !== total) return raise('source-unreadable', { url: sourceUrl, offset: off, reason: 'content-range', contentRange: cr, bytes: part.value.length });
          const nextTag = strongEtag(hdr(r, 'etag'));
          if (etag && nextTag !== etag && (!assetVersion || nextTag)) {
            return raise('source-unreadable', { url: sourceUrl, offset: off, reason: 'range-version-changed' });
          }
          return part.value;
        },
      };
      return { ok: true, source: src };
    }

    /* One field's values, resolved through the offset TIFF uses when they do not fit in four bytes.
       Returns null when the value area is outside the file — the caller turns that into
       `tiff-truncated` WITH THE TAG, rather than dropping the field and refusing later for a
       missing dimension, which would report the wrong defect. */
    async function readValues(rd, le, F, type, count, inline) {
      const size = TYPE_SIZE[type];
      if (!size || !(count >= 0)) return null;
      const total = size * count;
      let bytes = inline;
      if (total > F.inlineBytes) {
        const at = uintAt(dvOf(inline), 0, le, F.offsetBytes);
        if (at === null) return null;
        bytes = await rd.need(at, total);
        if (!bytes) return null;
      }
      const dv = dvOf(bytes);
      const out = [];
      for (let i = 0; i < count; i++) {
        const o = i * size;
        switch (type) {
          case 1: case 2: case 7: out.push(dv.getUint8(o)); break;
          case 3: out.push(dv.getUint16(o, le)); break;
          case 4: out.push(dv.getUint32(o, le)); break;
          case 5: { const n = dv.getUint32(o, le), d = dv.getUint32(o + 4, le); out.push(d ? n / d : NaN); break; }
          case 6: out.push(dv.getInt8(o)); break;
          case 8: out.push(dv.getInt16(o, le)); break;
          case 9: out.push(dv.getInt32(o, le)); break;
          case 10: { const n = dv.getInt32(o, le), d = dv.getInt32(o + 4, le); out.push(d ? n / d : NaN); break; }
          case 11: out.push(dv.getFloat32(o, le)); break;
          case 12: out.push(dv.getFloat64(o, le)); break;
          /* BigTIFF's own three (LONG8, SLONG8, IFD8) — a BigTIFF's tile offsets and byte counts
             are normally type 16, so refusing to READ them would have left the container legible
             and its pixels unreachable. ⚠ Past 2^53 the value is not a number this runtime can
             index with, and null here becomes tiff-truncated rather than a rounded offset. */
          case 16: case 18: {
            const v = dv.getBigUint64(o, le);
            if (v > BigInt(Number.MAX_SAFE_INTEGER)) return null;
            out.push(Number(v)); break;
          }
          case 17: {
            const v = dv.getBigInt64(o, le);
            if (v > BigInt(Number.MAX_SAFE_INTEGER) || v < BigInt(-Number.MAX_SAFE_INTEGER)) return null;
            out.push(Number(v)); break;
          }
          default: return null;
        }
      }
      const field = { type: type, count: count, values: out };
      if (type === 2) {
        let s = '';
        for (let i = 0; i < out.length; i++) s += String.fromCharCode(out[i]);
        field.ascii = s.replace(/\0+$/, '');
      }
      return field;
    }

    async function readIfd(rd, le, F, at) {
      if (!(at > 0)) return { truncated: true, at: at };
      const head = await rd.need(at, F.dirCountBytes);
      if (!head) return { truncated: true, at: at };
      const n = uintAt(dvOf(head), 0, le, F.dirCountBytes);
      if (n === null) return { truncated: true, at: at };
      const body = await rd.need(at + F.dirCountBytes, n * F.entryBytes + F.offsetBytes);
      if (!body) return { truncated: true, at: at };
      const bdv = dvOf(body);
      const tags = new Map();
      for (let i = 0; i < n; i++) {
        const e = i * F.entryBytes;
        const tag = bdv.getUint16(e, le), type = bdv.getUint16(e + 2, le);
        const count = uintAt(bdv, e + 4, le, F.valueCountBytes);
        const v = count === null ? null
          : await readValues(rd, le, F, type, count, body.subarray(e + 4 + F.valueCountBytes, e + F.entryBytes));
        /* An unknown TYPE is not this file's business (TIFF says to skip fields you do not know),
           but a KNOWN type whose value area is off the end is the file being short. */
        if (!v) { if (TYPE_SIZE[type]) return { truncated: true, at: at + e, tag: tag }; continue; }
        tags.set(tag, v);
      }
      const next = uintAt(bdv, n * F.entryBytes, le, F.offsetBytes);
      return { tags: tags, next: next === null ? 0 : next };
    }

    const one = (f, dflt) => (f && f.values.length ? f.values[0] : dflt);

    /* ══ 3 · THE GEOREFERENCE ══════════════════════════════════════════════════════════════════ */

    /* GeoTIFF 1.1 §B: the key directory is a flat array of 4-short records preceded by a 4-short
       header. A key either holds its own SHORT value (location 0) or points into the double array
       or the ASCII blob. Nothing here is inferred — a key that is absent stays absent. */
    function geoKeys(tags) {
      const dir = tags.get(T.GEO_KEYS);
      if (!dir || dir.values.length < 4) return null;
      const v = dir.values;
      const count = v[3];
      const doubles = tags.get(T.GEO_DOUBLES);
      const ascii = tags.get(T.GEO_ASCII);
      const keys = new Map();
      for (let i = 0; i < count; i++) {
        const o = 4 + i * 4;
        if (o + 4 > v.length) break;
        const id = v[o], loc = v[o + 1], n = v[o + 2], off = v[o + 3];
        if (loc === 0) keys.set(id, off);
        else if (loc === T.GEO_DOUBLES && doubles) keys.set(id, doubles.values[off]);
        else if (loc === T.GEO_ASCII && ascii && typeof ascii.ascii === 'string') {
          keys.set(id, ascii.ascii.slice(off, off + n).replace(/\|+$/, ''));
        }
      }
      return keys;
    }

    /* ⚠ 0 and 32767 are GeoTIFF's own 「undefined」 and 「user-defined」. Reading either as an EPSG
       number would manufacture a code the file refused to state. */
    const epsgOf = (n) => (typeof n === 'number' && isFinite(n) && n > 0 && n < 32767) ? ('EPSG:' + n) : null;

    function crsFromKeys(keys) {
      if (!keys) return { crs: null, crsText: null, rasterType: null, verticalReference: null };
      const proj = epsgOf(keys.get(3072));                       /* ProjectedCSTypeGeoKey  */
      const geog = epsgOf(keys.get(2048));                       /* GeographicTypeGeoKey   */
      const cite = keys.get(3073) || keys.get(2049) || keys.get(1026) || null;  /* the citations */
      const rt = keys.get(1025);                                 /* RasterTypeGeoKey       */
      const vertical = {
        crsCode: keys.get(4096), citation: keys.get(4097), datumCode: keys.get(4098), unitCode: keys.get(4099),
      };
      const verticalReference = Object.fromEntries(Object.entries(vertical).filter(([, value]) => value != null));
      return {
        crs: proj || geog || null,
        verticalReference: Object.keys(verticalReference).length ? verticalReference : null,
        crsText: (typeof cite === 'string' && cite.trim()) ? cite.trim() : null,
        rasterType: rt === 1 ? 'area' : (rt === 2 ? 'point' : null),
      };
    }

    /* The two ways a GeoTIFF states where its pixels are, read as written. ⚠ `dx`/`dy` come back
       POSITIVE with row 0 north, which is the convention js/gis-raster.js holds; the tiepoint form
       says so by construction (the pixel scale's y is applied downward), and the matrix form says
       it through t[5], which is negative in a north-up file. */
    function georef(tags) {
      const scale = tags.get(T.PIXEL_SCALE);
      const tie = tags.get(T.TIEPOINT);
      const tr = tags.get(T.TRANSFORM);
      const model = {
        tiepoint: tie ? tie.values.slice() : null,
        pixelScale: scale ? scale.values.slice() : null,
        transform: tr ? tr.values.slice() : null,
        rasterType: null,
      };
      if (tr && tr.values.length >= 16) {
        const t = tr.values;
        const rotated = !!(t[1] || t[4]);
        return {
          model: model,
          affine: {
            x0: t[3], y0: t[7],
            dx: rotated ? Math.hypot(t[0], t[4]) : Math.abs(t[0]),
            dy: rotated ? Math.hypot(t[1], t[5]) : Math.abs(t[5]),
            rotated: rotated,
            /* ⚠ A MATRIX WHOSE t[5] IS POSITIVE IS A BOTTOM-UP FILE: row 0 is the SOUTH edge and rows run north.
               (Observed 2026-11-20: Google's AlphaEarth embedding COGs on source.coop, which say so themselves.)
               t[7] is then the south edge; buildImage() turns it into the north edge once the height is known. */
            bottomUp: !rotated && t[5] > 0,
          },
        };
      }
      if (scale && tie && scale.values.length >= 2 && tie.values.length >= 6) {
        const sx = scale.values[0], sy = scale.values[1];
        const i0 = tie.values[0], j0 = tie.values[1], X = tie.values[3], Y = tie.values[4];
        return {
          model: model,
          affine: { x0: X - i0 * sx, y0: Y + j0 * sy, dx: sx, dy: sy, rotated: false },
        };
      }
      return { model: model, affine: null };
    }

    /* ══ 4 · THE DECOMPRESSORS ═════════════════════════════════════════════════════════════════ */

    /* The TIFF/TIFF-Technote registry, by number. This is a table in the FORMAT — every entry is
       somebody's published assignment — and it exists so that a refusal can NAME what it met
       instead of handing back a bare integer (docs/GIS-CORE.md §2.2). */
    const COMPRESSION_NAMES = {
      1: 'none', 2: 'ccitt-rle', 3: 'ccitt-g3', 4: 'ccitt-g4', 5: 'lzw', 6: 'jpeg-old', 7: 'jpeg',
      8: 'deflate', 9: 'jbig-t85', 10: 'jbig-t43', 32766: 'next-rle', 32771: 'ccitt-rle-word',
      32773: 'packbits', 32809: 'thunderscan', 32946: 'deflate-old', 34676: 'sgi-log',
      34677: 'sgi-log24', 34712: 'jpeg2000', 34887: 'lerc', 34925: 'lzma', 50000: 'zstd',
      50001: 'webp', 50002: 'jpegxl',
    };
    let zstdDecode = null;
    const FETCH_PARALLEL = 8;
    const DEFLATE = [8, 32946];
    const SYNC_COMPRESSIONS = [1, 5, 32773, 50000];

    /* TIFF 6.0 §13, MSB-first, ClearCode 256, EoiCode 257, first free entry 258, early change: the
       code width grows when the next entry would fill the current width. */
    function lzwDecode(src, expected) {
      const out = new Uint8Array(expected);
      let o = 0;
      const dict = new Array(4096);
      let dictLen = 258, width = 9, prev = null;
      let acc = 0, nb = 0, p = 0;
      const next = () => {
        while (nb < width) {
          if (p >= src.length) return -1;
          acc = ((acc << 8) | src[p++]) >>> 0;
          nb += 8;
        }
        const v = (acc >>> (nb - width)) & ((1 << width) - 1);
        nb -= width;
        return v;
      };
      for (; ;) {
        const code = next();
        if (code < 0) break;
        if (code === 257) break;
        if (code === 256) { dictLen = 258; width = 9; prev = null; continue; }
        let entry;
        if (code < 256) entry = [code];
        else if (code < dictLen && dict[code]) entry = dict[code];
        else if (code === dictLen && prev) entry = prev.concat(prev[0]);
        else return raise('lzw-corrupt', { code: code, table: dictLen, at: p });
        if (o + entry.length > expected) return raise('lzw-corrupt', { overrun: o + entry.length, expected: expected });
        for (let i = 0; i < entry.length; i++) out[o++] = entry[i];
        if (prev) {
          dict[dictLen++] = prev.concat(entry[0]);
          if (dictLen === (1 << width) - 1 && width < 12) width++;
        }
        prev = entry;
      }
      if (o !== expected) return raise('chunk-short', { got: o, expected: expected, codec: 'lzw' });
      return out;
    }

    /* TIFF 6.0 §9: a signed count byte, then either n+1 literals or one byte repeated 1−n times.
       −128 is a no-op the specification defines. */
    function packBitsDecode(src, expected) {
      const out = new Uint8Array(expected);
      let o = 0, p = 0;
      while (p < src.length && o < expected) {
        let n = src[p++];
        if (n > 127) n -= 256;
        if (n >= 0) {
          const take = n + 1;
          if (p + take > src.length || o + take > expected) return raise('packbits-corrupt', { at: p, run: take, left: expected - o });
          for (let i = 0; i < take; i++) out[o++] = src[p++];
        } else if (n !== -128) {
          const take = 1 - n;
          if (p >= src.length || o + take > expected) return raise('packbits-corrupt', { at: p, run: take, left: expected - o });
          const b = src[p++];
          for (let i = 0; i < take; i++) out[o++] = b;
        }
      }
      if (o !== expected) return raise('chunk-short', { got: o, expected: expected, codec: 'packbits' });
      return out;
    }

    /* ⚠ ZLIB-WRAPPED, NOT RAW. TIFF compression 8 and 32946 are Adobe Deflate, which is a zlib
       stream — 'deflate' rather than the 'deflate-raw' js/atlas-attach.js uses for ZIP members. */
    async function inflate(src) {
      if (typeof DecompressionStream === 'undefined') return null;
      try {
        const st = new Blob([src]).stream().pipeThrough(new DecompressionStream('deflate'));
        return new Uint8Array(await new Response(st).arrayBuffer());
      } catch (_) { return null; }
    }

    /* ══ 5 · SAMPLES ═══════════════════════════════════════════════════════════════════════════ */

    function samplerFor(dv, le, bits, fmt) {
      if (fmt === 3) return bits === 32 ? (o) => dv.getFloat32(o, le) : (o) => dv.getFloat64(o, le);
      if (fmt === 2) {
        if (bits === 8) return (o) => dv.getInt8(o);
        if (bits === 16) return (o) => dv.getInt16(o, le);
        if (bits === 32) return (o) => dv.getInt32(o, le);
        return (o) => Number(dv.getBigInt64(o, le));
      }
      if (bits === 8) return (o) => dv.getUint8(o);
      if (bits === 16) return (o) => dv.getUint16(o, le);
      if (bits === 32) return (o) => dv.getUint32(o, le);
      return (o) => Number(dv.getBigUint64(o, le));
    }

    /* Predictor 2 (TIFF 6.0 §14): each sample is stored as its difference from the sample one
       PIXEL to its left, per row, per sample — so the stride is samplesPerPixel and the wrap is the
       sample's own width. The row width is the CHUNK's, which for a tile is the padded tile width
       and not the image width. ⚠ `spp` here is the chunk's samples per pixel, which over separate
       planes is 1 — the sample to the left is in the same plane and nowhere else. */
    function unpredictHorizontal(raw, dv, le, bits, spp, rows, chunkWidth) {
      const bytes = bits >> 3;
      const rowSamples = chunkWidth * spp;
      const rowBytes = rowSamples * bytes;
      for (let r = 0; r < rows; r++) {
        const base = r * rowBytes;
        for (let i = spp; i < rowSamples; i++) {
          const o = base + i * bytes, q = base + (i - spp) * bytes;
          if (bits === 8) raw[o] = (raw[o] + raw[q]) & 0xff;
          else if (bits === 16) dv.setUint16(o, (dv.getUint16(o, le) + dv.getUint16(q, le)) & 0xffff, le);
          else dv.setUint32(o, (dv.getUint32(o, le) + dv.getUint32(q, le)) >>> 0, le);
        }
      }
    }

    /* ⚠ PREDICTOR 3 IS A DIFFERENT ALGORITHM, NOT PREDICTOR 2 WIDENED (TIFF Technote 3, and the
       reason #R749 refused it rather than reusing the loop above). A float's exponent byte changes
       slowly across a row while its mantissa bytes do not, so TN3 SPLITS EACH ROW INTO BYTE PLANES
       — every sample's most significant byte first, then every second byte, and so on — and then
       takes the difference between bytes that are `spp` apart WITHIN that shuffled row. Undoing it
       is therefore two passes and in this order:
         ① accumulate the byte differences along the whole row, stride spp bytes, wrapping at 256
         ② de-interleave the planes back into whole samples
       ⚠ THE PLANES ARE ORDERED MOST SIGNIFICANT FIRST, and the samples are reassembled IN THE
       FILE'S OWN BYTE ORDER, because what the sampler above reads is the file's bytes with the
       file's endianness — plane 0 is therefore the LAST byte of a little-endian sample and the
       first of a big-endian one. Both directions are measured in
       tests/r754-gis-geotiff-formats-checks.test.mjs against a writer that shuffles by the same
       definition from the other side. */
    function unpredictFloat(raw, le, bits, spp, rows, chunkWidth) {
      const bytes = bits >> 3;
      const rowSamples = chunkWidth * spp;
      const rowBytes = rowSamples * bytes;
      const tmp = new Uint8Array(rowBytes);
      for (let r = 0; r < rows; r++) {
        const base = r * rowBytes;
        for (let i = spp; i < rowBytes; i++) raw[base + i] = (raw[base + i] + raw[base + i - spp]) & 0xff;
        tmp.set(raw.subarray(base, base + rowBytes));
        for (let s = 0; s < rowSamples; s++) {
          for (let k = 0; k < bytes; k++) {
            const plane = le ? (bytes - 1 - k) : k;
            raw[base + s * bytes + k] = tmp[plane * rowSamples + s];
          }
        }
      }
    }

    /* ⚠ ONE DOOR FOR BOTH, so that every caller which has a chunk asks the same question — the two
       above are the algorithms and this is the file's statement about which one it wrote. */
    function unpredict(predictor, raw, dv, le, bits, spp, rows, chunkWidth) {
      if (predictor === 2) unpredictHorizontal(raw, dv, le, bits, spp, rows, chunkWidth);
      else if (predictor === 3) unpredictFloat(raw, le, bits, spp, rows, chunkWidth);
    }

    /* ══ 6 · WHAT THE FILE SAYS ITS BANDS ARE ══════════════════════════════════════════════════ */

    /* GDAL writes band descriptions and units into tag 42112 as a small XML document. Read when it
       is there, `null` when it is not — the alternative is a band called 「band1」 that claims to be
       the file's own word for it (the shape .agents/rules/... and #R730 keep recording). */
    function gdalMetadata(tags, count) {
      const bands = Array.from({ length: count }, () => ({}));
      const provenance = {};
      const meta = { bands, provenance, time: null, geodetic: {} };
      const f = tags.get(T.GDAL_METADATA);
      const xml = f ? new TextDecoder().decode(Uint8Array.from(f.values)).replace(/\0+$/, '') : '';
      const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
      const decode = body => body.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (entity, code) => {
        if (Object.hasOwn(entities, code)) return entities[code];
        if (!code.startsWith('#')) return entity;
        const n = code[1]?.toLowerCase() === 'x' ? Number.parseInt(code.slice(2), 16) : Number(code.slice(1));
        return n <= 0x10ffff ? String.fromCodePoint(n) : entity;
      });
      const jsonObject = body => {
        try {
          const value = JSON.parse(body);
          return value && typeof value === 'object' && !Array.isArray(value) ? value : undefined;
        } catch (_) { return undefined; }
      };
      // GDAL also escapes each metadata value inside the XML item. A valid
      // JSON string written directly by IntMap may itself contain entities.
      const metadataJson = body => jsonObject(body) ?? jsonObject(decode(body));
      const provenanceKeys = {
        INTMAP_DATASET_ID: 'datasetId', INTMAP_LICENCE: 'license', INTMAP_ATTRIBUTION: 'attribution',
        INTMAP_SOURCE: 'source', INTMAP_RETRIEVED_AT: 'retrievedAt',
      };
      const re = /<Item\b([^>]*)>([\s\S]*?)<\/Item>/g;
      let m;
      while ((m = re.exec(xml))) {
        const attrs = m[1], body = decode(m[2].trim());
        const nameAt = /\bname\s*=\s*["']([^"']*)["']/i.exec(attrs);
        const roleAt = /\brole\s*=\s*["']([^"']*)["']/i.exec(attrs);
        const sampleAt = /\bsample\s*=\s*["'](\d+)["']/i.exec(attrs);
        const name = (nameAt?.[1] || '').toUpperCase(), role = (roleAt?.[1] || '').toUpperCase();
        if (!sampleAt) {
          if (Object.hasOwn(provenanceKeys, name) && body) provenance[provenanceKeys[name]] = body;
          else if (name === 'INTMAP_PROVENANCE') provenance.raw = metadataJson(body);
          else if (name === 'INTMAP_TIME') meta.time = metadataJson(body) ?? null;
          else if (['TYPE', 'SOURCE_CRS_EPSG_CODE', 'TARGET_CRS_EPSG_CODE', 'INTERPOLATION_CRS_WKT',
            'INTERPOLATION_METHOD', 'RECOMMENDED_INTERPOLATION_METHOD', 'AREA_OF_USE', 'GRID_NAME',
            'PARENT_GRID_NAME', 'NUMBER_OF_NESTED_GRIDS'].includes(name) && body) {
            if (Object.hasOwn(meta.geodetic, name) && meta.geodetic[name] !== body) meta.geodetic.invalid = true;
            meta.geodetic[name] = body;
          }
          continue;
        }
        const i = Number(sampleAt[1]);
        if (!(i >= 0 && i < count)) continue;
        const band = bands[i];
        const key = ['DESCRIPTION', 'UNITTYPE', 'SCALE', 'OFFSET'].includes(name) ? name : role;
        if (key === 'DESCRIPTION' && body) band.name = body;
        else if (key === 'UNITTYPE' && body) band.unit = body;
        else if (name === 'INTMAP_TEMPERATURE' && ['absolute', 'difference', 'anomaly'].includes(body)) band.temperature = body;
        else if (name === 'INTMAP_QUANTITY') band.quantity = metadataJson(body);
        else if (name === 'INTMAP_CLASSIFICATION') band.classification = metadataJson(body);
        else if (name === 'INTMAP_CATEGORICAL' && body === 'true') band.categorical = true;
        else if (name === 'INTMAP_VERTICAL_REFERENCE') band.verticalReference = metadataJson(body);
        else if ((key === 'SCALE' || key === 'OFFSET') && body && Number.isFinite(Number(body))) band[key.toLowerCase()] = Number(body);
      }
      return meta;
    }

    /* ══ 7 · THE ONE QUESTION A CALLER ASKS ════════════════════════════════════════════════════ */

    /* ONE IFD, opened. The full-resolution image is index 0; an overview is any later one. ⚠ The
       refusals below are the IMAGE's, so an overview that is compressed in a way this reader cannot
       decode is refused when that overview is opened — not at open of the file, where it would make
       a readable full-resolution grid unreachable for a reason about a picture nobody asked for. */
    async function buildImage(rd, src, le, ctx, chain, index, base, maskIndex) {
      const entry = chain[index], tags = entry.tags;
      const isMask = !!(entry.subfile & 4);
      const len = rd.size;

      const width = one(tags.get(T.WIDTH), 0);
      const height = one(tags.get(T.HEIGHT), 0);
      if (!(width > 0) || !(height > 0) || width !== Math.floor(width) || height !== Math.floor(height)) {
        return bad('tiff-corrupt', { missing: 'dimensions', width: width, height: height });
      }

      const spp = one(tags.get(T.SAMPLES), 1);
      if (!(spp >= 1)) return bad('tiff-corrupt', { samplesPerPixel: spp });

      /* ⚠ ONE COUNT PER SAMPLE MEANS ONE COUNT PER SAMPLE. A BitsPerSample of length 1 on a
         three-sample file is TIFF's own shorthand; a length that is neither 1 nor spp is the file
         contradicting itself. */
      const bitsField = tags.get(T.BITS);
      const bitsList = bitsField ? bitsField.values : [1];
      if (bitsList.length !== 1 && bitsList.length !== spp) return bad('tiff-corrupt', { bitsPerSample: bitsList.length, samples: spp });
      const bits = bitsList[0];
      for (const b of bitsList) if (b !== bits) return bad('bits-unsupported', { bitsPerSample: bitsList.slice(), reason: 'unequal' });
      if (isMask ? bits !== 1 || spp !== 1 : ![8, 16, 32, 64].includes(bits)) {
        return bad('bits-unsupported', { bits, samplesPerPixel: spp, internalMask: isMask });
      }
      const fillOrder = one(tags.get(T.FILL_ORDER), 1);
      if (isMask && fillOrder !== 1 && fillOrder !== 2) return bad('tiff-corrupt', { fillOrder, internalMask: true });

      const fmtField = tags.get(T.SAMPLE_FORMAT);
      const fmtList = fmtField ? fmtField.values : [1];
      const fmt = fmtList.length ? fmtList[0] : 1;
      for (const f of fmtList) if (f !== fmt) return bad('sample-format-unsupported', { sampleFormat: fmtList.slice(), reason: 'unequal' });
      if (fmt !== 1 && fmt !== 2 && fmt !== 3) return bad('sample-format-unsupported', { sampleFormat: fmt });
      if (fmt === 3 && !(bits === 32 || bits === 64)) return bad('sample-format-unsupported', { sampleFormat: 3, bits: bits });

      /* ⚠ (#R756) PlanarConfiguration 2 IS READ — it stores each sample in its own plane of strips
         or tiles (GDAL's INTERLEAVE=BAND, and what every multi-band Landsat-style export this door
         was built for tends to carry), so the only thing it changes is HOW THE CHUNK INDEX IS
         BUILT: a chunk belongs to one band, and there are spp times as many of them. A third value
         is not a layout TIFF 6.0 defines, and reading one as chunky would return one band's pixels
         labelled as another's — a wrong answer that no later check can see. */
      const planar = one(tags.get(T.PLANAR), 1);
      if (planar !== 1 && planar !== 2) return bad('planar-separate-unsupported', { planarConfiguration: planar });
      /* How many samples one chunk carries, and how many chunks one image's worth of pixels takes.
         Everything below reads these two instead of asking which planar configuration it is. */
      const chunkSpp = planar === 2 ? 1 : spp;
      const planes = planar === 2 ? spp : 1;

      const compression = one(tags.get(T.COMPRESSION), 1);
      /* ⚠ THE ONE THAT IS STILL REFUSED, AND WHY IT IS NOT AN OVERSIGHT (#R756, and
         .agents/rules/no-ad-hoc-hardcoding.md §6 asks for exactly this sentence): a TIFF's JPEG
         chunk is not a JPEG file — technote 2 keeps the quantisation and Huffman tables in tag 347
         and leaves the entropy-coded scan in the chunk — and the platform's decoder answers in
         8-bit sRGB, which is a picture rather than the samples this door carries. 消せる条件: a
         decoder that returns component values, written here or offered by the runtime. */
      if (compression === 6 || compression === 7) return bad('jpeg-in-tiff-unsupported', { compression: compression, name: COMPRESSION_NAMES[compression] });
      /* ZSTD (compression 50000) is what Google's AlphaEarth embedding COGs use (observed 2026-11-20, source.coop).
         It is decoded by fzstd (MIT, 8 kB, pure JS, synchronous), loaded only when a file asks for it, so the other
         codecs' cost is unchanged. 消せる条件: the platform's DecompressionStream accepting 'zstd'. */
      if (compression === 50000 && !zstdDecode) {
        try { zstdDecode = (await import('fzstd')).decompress; } catch (e) { return bad('compression-unsupported', { compression: compression, name: 'zstd', reason: 'decoder-unavailable' }); }
      }
      if (DEFLATE.indexOf(compression) < 0 && SYNC_COMPRESSIONS.indexOf(compression) < 0) {
        return bad('compression-unsupported', { compression: compression, name: COMPRESSION_NAMES[compression] || null });
      }

      const predictor = one(tags.get(T.PREDICTOR), 1);
      if (isMask ? predictor !== 1 : ![1, 2, 3].includes(predictor)) return bad('predictor-unsupported', { predictor });
      /* Horizontal differencing on 64-bit samples would have to wrap in a 64-bit integer domain
         this reader does not carry, so it is still named rather than approximated. */
      if (predictor === 2 && bits === 64) return bad('predictor-unsupported', { predictor: 2, bits: 64 });
      /* ⚠ PREDICTOR 3 IS NOT A GENERALISATION OF PREDICTOR 2 (TIFF Technote 3). It is defined for
         FLOATING-POINT samples and for nothing else, and over integers the byte-plane shuffle it
         prescribes has no meaning — a file that states it over ints is stating something TN3 does
         not define, and guessing which of the two algorithms was meant would answer with numbers
         nobody wrote. Undone in unpredict() below; refused here only where TN3 does not reach. */
      if (predictor === 3 && fmt !== 3) return bad('predictor-unsupported', { predictor: 3, sampleFormat: fmt, bits: bits });

      /* ── the chunk table ────────────────────────────────────────────────────────────────── */
      const tileW = one(tags.get(T.TILE_WIDTH), 0);
      const tileH = one(tags.get(T.TILE_HEIGHT), 0);
      const tiled = !!(tileW > 0 && tileH > 0 && tags.get(T.TILE_OFFSETS));
      const offsets = tiled ? tags.get(T.TILE_OFFSETS) : tags.get(T.STRIP_OFFSETS);
      const counts = tiled ? tags.get(T.TILE_COUNTS) : tags.get(T.STRIP_COUNTS);
      if (!offsets || !counts) return bad('tiff-corrupt', { missing: tiled ? 'tile-table' : 'strip-table' });
      if (offsets.values.length !== counts.values.length) {
        return bad('tiff-corrupt', { offsets: offsets.values.length, byteCounts: counts.values.length });
      }
      const bytesPer = bits >> 3;
      const rowBytes = cols => isMask ? Math.ceil(cols / 8) : cols * chunkSpp * bytesPer;
      const rps = tiled ? 0 : one(tags.get(T.ROWS_PER_STRIP), height);
      if (!tiled && !(rps > 0)) return bad('tiff-corrupt', { rowsPerStrip: rps });

      const across = tiled ? Math.ceil(width / tileW) : 1;
      const down = tiled ? Math.ceil(height / tileH) : Math.ceil(height / rps);
      /* ⚠ ONE PLANE'S WORTH, AND THEN AS MANY PLANES AS THE FILE SAYS. TIFF 6.0 orders a separate
         file's chunks plane by plane — StripsPerImage strips of band 0, then band 1 — so the index
         a caller's window computes is an index WITHIN a plane, and the band is the other half of
         it. The chunky case is that arithmetic with one plane, which is why there is no second
         table and no branch below. */
      const perPlane = across * down;
      const expectedChunks = perPlane * planes;
      if (offsets.values.length !== expectedChunks) {
        return bad('tiff-corrupt', { chunks: offsets.values.length, expected: expectedChunks, layout: tiled ? 'tile' : 'strip', planes: planes });
      }
      for (let i = 0; i < expectedChunks; i++) {
        const o = offsets.values[i], n = counts.values[i];
        if (!(o >= 0) || !(n >= 0) || o + n > len) return bad('tiff-truncated', { chunk: i, at: o, need: n, have: len });
      }

      /* ── where the pixels are on the earth ───────────────────────────────────────────────── */
      const geo = georef(tags);
      const crs = crsFromKeys(geoKeys(tags));
      geo.model.rasterType = crs.rasterType ?? base?.model?.rasterType ?? null;
      let georeference = 'stated';
      if (!geo.affine) {
        /* ⚠ AN OVERVIEW NORMALLY STATES NO MODEL TAGS AT ALL — GDAL writes them on IFD 0 only — and
           an overview covers the same ground as the image it reduces. So its pixel size is DERIVED
           from the full-resolution one, and the grid says `georeference:'derived'` so that a reader
           who needs the file's own word can tell that nobody wrote it (the shape
           [[intmap-data-must-not-claim-an-author-it-lacks]] records). The full-resolution image
           gets nothing derived for it: a picture that does not say where it is stays a picture. */
        if (index > 0 && base && base.affine && base.width > 0 && base.height > 0) {
          geo.affine = {
            x0: base.affine.x0, y0: base.affine.y0,
            dx: base.affine.dx * (base.width / width),
            dy: base.affine.dy * (base.height / height),
            rotated: base.affine.rotated,
          };
          georeference = 'derived';
        } else {
          return bad('no-georeference', { tiepoint: !!tags.get(T.TIEPOINT), pixelScale: !!tags.get(T.PIXEL_SCALE), transform: !!tags.get(T.TRANSFORM) });
        }
      }
      const A = geo.affine;
      /* an overview that states no georeference of its own inherits the base image's orientation */
      let flipY = !!A.bottomUp;
      if (index > 0 && base && base.flipY && !geo.model.transform && !geo.model.tiepoint) flipY = true;
      const tr = geo.model.transform;
      let pixelToModel;
      if (georeference === 'derived') {
        const [x, a, b, y, c, d] = base.pixelToModel;
        pixelToModel = [x, a * base.width / width, b * base.height / height,
          y, c * base.width / width, d * base.height / height];
      } else {
        pixelToModel = tr ? [tr[3], tr[0], tr[1], tr[7], tr[4], tr[5]] : [A.x0, A.dx, 0, A.y0, 0, -A.dy];
        if (geo.model.rasterType === 'point') {
          pixelToModel[0] -= (pixelToModel[1] + pixelToModel[2]) / 2;
          pixelToModel[3] -= (pixelToModel[4] + pixelToModel[5]) / 2;
        }
        if (flipY) {
          pixelToModel[0] += height * pixelToModel[2];
          pixelToModel[3] += height * pixelToModel[5];
          pixelToModel[2] = -pixelToModel[2];
          pixelToModel[5] = -pixelToModel[5];
        }
      }
      A.x0 = pixelToModel[0]; A.y0 = pixelToModel[3];
      delete A.bottomUp;
      if (!(A.dx > 0) || !(A.dy > 0) || !isFinite(A.x0) || !isFinite(A.y0)) {
        return bad('grid-degenerate', { x0: A.x0, y0: A.y0, dx: A.dx, dy: A.dy });
      }

      /* ── the bands ───────────────────────────────────────────────────────────────────────── */
      const nodataField = tags.get(T.GDAL_NODATA);
      let nodata = null;
      if (nodataField && typeof nodataField.ascii === 'string' && nodataField.ascii.trim()) {
        const t = nodataField.ascii.trim();
        /* ⚠ A nodata field that is not a number is not a nodata value. Coercing it (Number('') is
           0, Number('none') is NaN) would either mask real zeros or mark every missing pixel by
           accident — both are the 「欠損を 0 で埋める」 defect docs/GIS-CORE.md §1.4 took out,
           read from the other end. */
        if (/^nan$/i.test(t)) nodata = NaN;
        else { const n = Number(t); if (isFinite(n)) nodata = n; }
      }
      if (nodata === null && base && !isMask) nodata = base.bands[0]?.rawNodata ?? base.bands[0]?.nodata ?? null;
      const meta = gdalMetadata(tags, spp);
      const verticalReference = crs.verticalReference ?? base?.verticalReference ?? null;
      const bands = [];
      for (let i = 0; i < spp; i++) {
        const previous = base?.bands[i] || {};
        const stated = meta.bands[i];
        const scale = stated.scale ?? (previous.scaleApplied ? previous.scale : undefined);
        const offset = stated.offset ?? (previous.scaleApplied ? previous.offset : undefined);
        const scaleApplied = scale != null || offset != null;
        const meaning = {};
        for (const field of ['temperature', 'quantity', 'classification', 'categorical', 'verticalReference']) {
          const value = stated[field] ?? previous[field] ?? (field === 'verticalReference' ? verticalReference : null);
          if (value != null) meaning[field] = value;
        }
        bands.push({ name: stated.name ?? previous.name ?? null, unit: stated.unit ?? previous.unit ?? null,
          ...meaning,
          nodata: scaleApplied ? null : nodata,
          ...(scaleApplied ? { rawNodata: nodata, scale: scale ?? 1, offset: offset ?? 0, scaleApplied } : {}),
          sampleFormat: fmt === 3 ? 'float' : (fmt === 2 ? 'int' : 'uint'), bits });
      }

      /* ── Deflate, and only Deflate, is inflated now (see the header) ─────────────────────── */
      const isDeflate = DEFLATE.indexOf(compression) >= 0;
      if (isDeflate && typeof DecompressionStream === 'undefined') return bad('deflate-unavailable', { compression: compression });
      let inflated = null;
      if (isDeflate && src.resident) {
        /* ⚠ ONLY WHEN THE BYTES ARE ALREADY HERE. Over a ranged supply this pass would download the
           whole file at open — exactly the cost #R752 exists to remove — so there the inflate runs
           per chunk inside the sweep, where the fetch is. */
        inflated = new Array(expectedChunks);
        for (let i = 0; i < expectedChunks; i++) {
          const raw = src.resident.subarray(offsets.values[i], offsets.values[i] + counts.values[i]);
          const outBytes = await inflate(raw);
          if (!outBytes) return bad('tiff-corrupt', { chunk: i, codec: 'deflate' });
          inflated[i] = outBytes;
          if (!(await ctx.tick(1, expectedChunks))) return bad('cancelled', { done: ctx.done(), total: expectedChunks });
        }
      }

      /* ── the door ────────────────────────────────────────────────────────────────────────── */

      /* One chunk's geometry: where it sits in the image, how wide its stored rows are, and how
         many bytes it must decompress to. Tiles are PADDED to the full tile in both axes, strips
         are not — that difference is the whole of what 'strip' and 'tile' mean here. */
      function chunkAt(i) {
        /* ⚠ THE INDEX CARRIES THE BAND when the planes are separate. `band` is null for a chunky
           chunk, which holds every band at once; it is a number for a separate one, and blitInto()
           below skips a chunk whose band is not the one being read rather than sampling it with a
           stride that would silently belong to another plane. */
        const band = planar === 2 ? Math.floor(i / perPlane) : null;
        const k = planar === 2 ? (i % perPlane) : i;
        if (tiled) {
          const cx = k % across, cy = Math.floor(k / across);
          return {
            band: band, x0: cx * tileW, y0: cy * tileH, rows: tileH, chunkWidth: tileW,
            cols: Math.min(tileW, width - cx * tileW),
            validRows: Math.min(tileH, height - cy * tileH),
            expected: rowBytes(tileW) * tileH,
          };
        }
        const y0 = k * rps;
        const rows = Math.min(rps, height - y0);
        return { band: band, x0: 0, y0: y0, rows: rows, chunkWidth: width, cols: width, validRows: rows, expected: rowBytes(width) * rows };
      }

      /* ⚠ WHICH CHUNKS COVER THIS WINDOW — the sentence that makes the tiling worth having. A COG
         read that walked every tile would be a plain TIFF read with extra steps. ⚠ AND WHICH BAND:
         over separate planes the window's chunks are the covering ones OF THAT PLANE, so asking for
         one band of a six-band separate file fetches a sixth of the bytes rather than all of them
         and then throwing five away. */
      function chunksFor(R, b) {
        const list = [];
        if (tiled) {
          const cx0 = Math.floor(R.x / tileW), cx1 = Math.floor((R.x + R.w - 1) / tileW);
          const cy0 = Math.floor(R.y / tileH), cy1 = Math.floor((R.y + R.h - 1) / tileH);
          for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) list.push(cy * across + cx);
        } else {
          const s0 = Math.floor(R.y / rps), s1 = Math.floor((R.y + R.h - 1) / rps);
          for (let s = s0; s <= s1; s++) list.push(s);
        }
        if (planar !== 2) return list;
        const base = b * perPlane;
        return list.map((k) => base + k);
      }

      /* Up to FETCH_PARALLEL chunks are asked for at once. Observed 2026-11-20: a 64-plane embedding window is 130
         separate range reads, and asked one after another they took 73 s (0.56 s each) from source.coop. The reads
         are independent (every chunk is its own byte range), so the only thing parallelism changes is the wait. */
      async function fetchChunks(list, c) {
        // Each sweep owns its payload until blitting. Another overlapping
        // request cannot evict or mutate it.
        const fetched = new Map();
        let next = 0, failure = null;
        async function lane() {
          while (failure === null && next < list.length) {
            if (c.aborted?.()) return;
            const k = list[next++];
            const off = offsets.values[k], n = counts.values[k];
            const got = await rd.need(off, n, c.signal);
            if (!got) { failure = { chunk: k, at: off, need: n, have: rd.size }; return; }
            if (isDeflate) {
              const outBytes = await inflate(got);
              if (!outBytes) { failure = { corrupt: k }; return; }
              fetched.set(k, outBytes);
            } else fetched.set(k, got);
          }
        }
        await Promise.all(Array.from({ length: Math.min(FETCH_PARALLEL, list.length) }, lane));
        if (failure) return failure.corrupt !== undefined ? raise('tiff-corrupt', { chunk: failure.corrupt, codec: 'deflate' }) : raise('tiff-truncated', failure);
        return fetched;
      }

      /* Fetch, decode, release — in batches, so that a window whose tiles are larger than the
         ceiling still reads instead of thrashing. Returns false when the reader asked to stop. */
      async function sweep(list, c, onChunk) {
        let i = 0;
        while (i < list.length) {
          if (c.aborted?.()) return false;
          let j = i, bytes = 0;
          while (j < list.length) {
            const k = list[j];
            const workBytes = counts.values[k] + chunkAt(k).expected;
            if (j > i && bytes + workBytes > BATCH_BYTES) break;
            bytes += workBytes;
            j++;
          }
          const batch = list.slice(i, j);
          const payload = src.resident ? null : await fetchChunks(batch, c);
          if (c.aborted?.()) return false;
          for (const k of batch) onChunk(k, payload?.get(k));
          if (!(await c.tick(batch.length, list.length))) return false;
          i = j;
        }
        return true;
      }

      function decodeChunk(i, srcBytes, plan, codec) {
        if (compression === 1) {
          if (srcBytes.length < plan.expected) return raise('chunk-short', { chunk: i, got: srcBytes.length, expected: plan.expected, codec: 'none' });
          /* ⚠ COPIED, not aliased: the predictor rewrites the buffer in place, and doing that to a
             view of the caller's bytes would edit the file the caller still holds. */
          return srcBytes.slice(0, plan.expected);
        }
        if (compression === 5) return lzwDecode(srcBytes, plan.expected);
        if (compression === 50000) {
          let out;
          try { out = zstdDecode(srcBytes, new Uint8Array(plan.expected)); } catch (e) { return raise('tiff-corrupt', { chunk: i, codec: 'zstd', message: String((e && e.message) || e).slice(0, 80) }); }
          if (out.length < plan.expected) return raise('chunk-short', { chunk: i, got: out.length, expected: plan.expected, codec: 'zstd' });
          return out;
        }
        return packBitsDecode(srcBytes, plan.expected);
      }

      function chunkBytes(i, plan, payload) {
        const done = inflated ? inflated[i] : (isDeflate ? payload : null);
        if (done) {
          if (done.length < plan.expected) return raise('chunk-short', { chunk: i, got: done.length, expected: plan.expected, codec: 'deflate' });
          /* ⚠ COPIED for the same reason as the uncompressed branch, and for one more: these bytes
             are KEPT, so undoing the predictor in place would leave the second read(i) differencing
             an already-differenced buffer. */
          return done.slice(0, plan.expected);
        }
        if (payload) return decodeChunk(i, payload, plan);
        if (src.resident) return decodeChunk(i, src.resident.subarray(offsets.values[i], offsets.values[i] + counts.values[i]), plan);
        /* ⚠ THE BYTES ARE NOT HERE, AND THAT IS NOT AN EMPTY CHUNK. Over a ranged supply the
           synchronous door cannot fetch; it says so by name instead of returning zeros. */
        return raise('pixels-not-resident', { chunk: i, level: index, ranged: true });
      }

      const physicalSample = (raw, band, missing, rawSamples) => raw === missing ? NaN
        : !rawSamples && bands[band].scaleApplied ? raw * bands[band].scale + bands[band].offset : raw;
      function blitInto(out, i, b, R, missing = nodata, rawSamples = false, payload) {
        /* b is one band index, or an ARRAY of them with out an array of the same length: the chunk is decoded ONCE
           and every wanted band is taken from it (a 64-channel embedding tile would otherwise be decoded 64 times). */
        const multi = Array.isArray(b);
        const plan = chunkAt(i);
        if (plan.validRows <= 0 || plan.cols <= 0) return;
        /* ⚠ A CHUNK OF ANOTHER PLANE IS NOT THIS BAND'S DATA. Skipped rather than sampled: the
           stride would fit and the numbers would be somebody else's. */
        if (multi) { if (plan.band !== null) return; } else if (plan.band !== null && plan.band !== b) return;
        const y0 = Math.max(plan.y0, R.y), y1 = Math.min(plan.y0 + plan.validRows, R.y + R.h);
        const x0 = Math.max(plan.x0, R.x), x1 = Math.min(plan.x0 + plan.cols, R.x + R.w);
        if (!(y1 > y0) || !(x1 > x0)) return;
        const raw = chunkBytes(i, plan, payload);
        if (isMask) {
          const stride = rowBytes(plan.chunkWidth);
          for (let yy = y0; yy < y1; yy++) {
            const rowBase = (yy - plan.y0) * stride;
            const dstBase = (yy - R.y) * R.w - R.x;
            for (let xx = x0; xx < x1; xx++) {
              const col = xx - plan.x0, bit = col & 7;
              out[dstBase + xx] = (raw[rowBase + (col >> 3)] >> (fillOrder === 1 ? 7 - bit : bit)) & 1;
            }
          }
          return;
        }
        const rdv = dvOf(raw);
        /* ⚠ THE WHOLE CHUNK IS UN-PREDICTED, even for a window that wants three of its columns:
           horizontal differencing accumulates from column 0, so a partial pass would answer with
           numbers that are differences wearing the clothes of values. */
        unpredict(predictor, raw, rdv, le, bits, chunkSpp, plan.rows, plan.chunkWidth);
        const sample = samplerFor(rdv, le, bits, fmt);
        /* which sample of a stored pixel this band is — the band itself when the chunk holds them
           all, and the only one there is when the planes are separate */
        const within = multi ? 0 : (plan.band === null ? b : 0);
        if (multi) {
          for (let yy = y0; yy < y1; yy++) {
            const rowBase = (yy - plan.y0) * plan.chunkWidth * chunkSpp;
            const dstBase = (yy - R.y) * R.w - R.x;
            for (let xx = x0; xx < x1; xx++) {
              const pix = rowBase + (xx - plan.x0) * chunkSpp;
              for (let k = 0; k < b.length; k++) {
                const v = sample((pix + b[k]) * bytesPer);
                out[k][dstBase + xx] = physicalSample(v, b[k], missing, rawSamples);
              }
            }
          }
          return;
        }
        for (let yy = y0; yy < y1; yy++) {
          const rowBase = (yy - plan.y0) * plan.chunkWidth * chunkSpp;
          const dstBase = (yy - R.y) * R.w - R.x;
          for (let xx = x0; xx < x1; xx++) {
            const v = sample(((rowBase + (xx - plan.x0) * chunkSpp) + within) * bytesPer);
            /* ⚠ MISSING IS NaN (docs/GIS-CORE.md §1.4). Not zero, which is a sea-level elevation
               and a month with no rain. */
            out[dstBase + xx] = physicalSample(v, b, missing, rawSamples);
          }
        }
      }

      let internalMask;
      function applyMask(values, validity) {
        for (const band of values) {
          for (let i = 0; i < band.length; i++) if (!validity[i]) band[i] = NaN;
        }
      }

      const bandOf = (bandIndex) => (typeof bandIndex === 'number' && isFinite(bandIndex)) ? Math.floor(bandIndex) : 0;

      function readBand(bandIndex) {
        const b = bandOf(bandIndex);
        if (!(b >= 0 && b < spp)) return raise('band-out-of-range', { band: bandIndex, bands: spp });
        const out = isMask ? new Uint8Array(width * height) : new Float64Array(width * height);
        const R = { x: 0, y: 0, w: width, h: height };
        /* ⚠ THIS BAND'S CHUNKS, not every chunk in the file. Over separate planes the other planes
           hold other bands, and walking them would decompress five sixths of a six-band file to
           throw the result away. */
        const from = planar === 2 ? b * perPlane : 0;
        for (let i = from; i < from + perPlane; i++) blitInto(out, i, b, R);
        if (flipY) { /* north-up rows, as every caller of read() assumes */
          const row = new Float64Array(width);
          for (let r0 = 0, r1 = height - 1; r0 < r1; r0++, r1--) {
            row.set(out.subarray(r0 * width, (r0 + 1) * width));
            out.copyWithin(r0 * width, r1 * width, (r1 + 1) * width);
            out.set(row, r1 * width);
          }
        }
        if (internalMask) applyMask([out], internalMask.read(0));
        return out;
      }

      /* The window door. ⚠ IT SAYS WHICH LEVEL AND WHICH PIXELS IT READ — a region that came back
         labelled only 「the data」 would let a caller draw an overview believing it was the file. */
      async function readRegion(o) {
        const q = o || {};
        /* q.bands (an array) reads several bands → region.valuesByBand. Chunky: ONE decode of each chunk serves every band.
           Separate planes: each band's own chunks, one band after another (nothing is decoded twice either way). */
        const many = Array.isArray(q.bands) ? q.bands.map(bandOf) : null;
        if (many) for (const mb of many) if (!(mb >= 0 && mb < spp)) return bad('band-out-of-range', { band: mb, bands: spp });
        const b = many ? many[0] : bandOf(q.band);
        if (!(b >= 0 && b < spp)) return bad('band-out-of-range', { band: q.band, bands: spp });
        let x = 0, y = 0, rw = width, rh = height;
        if (Array.isArray(q.bbox) && q.bbox.length >= 4) {
          /* ⚠ A BBOX AGAINST A ROTATED MODEL IS NOT A RECTANGLE OF PIXELS. Answering one anyway
             would hand back the wrong ground, silently — the same reason the header refuses to
             flatten rotation. */
          if (A.rotated) return bad('region-out-of-range', { reason: 'rotated-model', hint: 'x/y/width/height' });
          const w0 = Math.min(q.bbox[0], q.bbox[2]), e0 = Math.max(q.bbox[0], q.bbox[2]);
          const s0 = Math.min(q.bbox[1], q.bbox[3]), n0 = Math.max(q.bbox[1], q.bbox[3]);
          const cx0 = Math.floor((w0 - A.x0) / A.dx), cx1 = Math.ceil((e0 - A.x0) / A.dx);
          const cy0 = Math.floor((A.y0 - n0) / A.dy), cy1 = Math.ceil((A.y0 - s0) / A.dy);
          x = Math.max(0, cx0); y = Math.max(0, cy0);
          rw = Math.min(width, cx1) - x; rh = Math.min(height, cy1) - y;
          if (!(rw > 0) || !(rh > 0)) return bad('region-out-of-range', { bbox: q.bbox.slice(0, 4), image: { x0: A.x0, y0: A.y0, dx: A.dx, dy: A.dy, width: width, height: height } });
        } else if (q.x !== undefined || q.y !== undefined || q.width !== undefined || q.height !== undefined) {
          x = Math.floor(Number(q.x) || 0); y = Math.floor(Number(q.y) || 0);
          rw = q.width === undefined ? width - x : Math.floor(Number(q.width));
          rh = q.height === undefined ? height - y : Math.floor(Number(q.height));
        }
        if (!(rw > 0) || !(rh > 0) || !(x >= 0) || !(y >= 0) || x + rw > width || y + rh > height) {
          return bad('region-out-of-range', { x: x, y: y, width: rw, height: rh, image: { width: width, height: height } });
        }
        /* a bottom-up file stores its rows south-first: ask for the file's rows, turn them over afterwards */
        const R = { x: x, y: flipY ? height - (y + rh) : y, w: rw, h: rh };
        const outs = many ? many.map(() => new Float64Array(rw * rh)) : null;
        const out = outs ? outs[0] : isMask ? new Uint8Array(rw * rh) : new Float64Array(rw * rh);
        const c = ctxOf(q);
        if (c.aborted?.()) return bad('cancelled');
        const missing = nodata ?? (typeof q.rawNodata === 'number' ? q.rawNodata : null);
        const list = chunksFor(R, b);
        try {
          let done = true;
          if (outs && planar === 2) {
            /* every band's chunks in ONE sweep, so the fetches of different planes overlap */
            const all = [], bandOfChunk = new Map();
            many.forEach((mb, m) => { for (const k of chunksFor(R, mb)) { all.push(k); bandOfChunk.set(k, m); } });
            done = await sweep(all, c, (k, bytes) => { const m = bandOfChunk.get(k); blitInto(outs[m], k, many[m], R, missing, q.rawSamples, bytes); });
          } else {
            done = await sweep(list, c, (k, bytes) => outs ? blitInto(outs, k, many, R, missing, q.rawSamples, bytes)
              : blitInto(out, k, b, R, missing, q.rawSamples, bytes));
          }
          if (!done) return bad('cancelled', { done: c.done(), total: list.length });
        } catch (e) {
          if (e && typeof e.why === 'string') return bad(e.why, e.detail === null ? undefined : e.detail);
          throw e;
        }
        if (flipY) for (const arr of (outs || [out])) {
          const row = new Float64Array(rw);
          for (let r0 = 0, r1 = rh - 1; r0 < r1; r0++, r1--) {
            row.set(arr.subarray(r0 * rw, (r0 + 1) * rw));
            arr.copyWithin(r0 * rw, r1 * rw, (r1 + 1) * rw);
            arr.set(row, r1 * rw);
          }
        }
        if (internalMask) {
          const validity = await internalMask.readRegion({ x, y, width: rw, height: rh, signal: c.signal });
          if (!validity.ok) return validity;
          applyMask(outs || [out], validity.region.values);
        }
        return {
          ok: true,
          region: {
            values: out, valuesByBand: outs, bands: many, band: b, x: x, y: y, width: rw, height: rh,
            level: index, isOverview: index > 0, chunks: list.length, chunksTotal: expectedChunks,
            affine: { x0: A.x0 + x * A.dx, y0: A.y0 - y * A.dy, dx: A.dx, dy: A.dy, rotated: A.rotated },
          },
        };
      }

      /* The whole image, asynchronously — which over a ranged supply is the only way to get it, and
         over a resident one is the synchronous read wearing the same sleeve. */
      async function readAll(bandIndex, o) {
        const q = o || {};
        const r = await readRegion({
          band: bandOf(bandIndex), x: 0, y: 0, width: width, height: height,
          ctx: q.ctx, signal: q.signal, onProgress: q.onProgress,
        });
        if (!r.ok) return r;
        return { ok: true, values: r.region.values, width: width, height: height, level: index, isOverview: index > 0 };
      }

      const grid = {
        width: width, height: height,
        bands: bands,
        crs: crs.crs, crsText: crs.crsText,
        model: geo.model,
        verticalReference,
        ...(Object.keys(meta.geodetic).length && { geodeticGrid: meta.geodetic }),
        fileProvenance: { ...base?.fileProvenance, ...meta.provenance },
        time: meta.time ?? base?.time ?? null,
        affine: A, pixelToModel,
        georeference: georeference,
        layout: tiled ? 'tile' : 'strip',
        compression: COMPRESSION_NAMES[compression] || String(compression),
        predictor: predictor,
        planarConfig: planar,
        photometric: one(tags.get(T.PHOTOMETRIC), null),
        tile: tiled ? { width: tileW, height: tileH } : null,
        rowsPerStrip: tiled ? null : rps,
        chunks: expectedChunks,
        /* ⚠ A DESCRIPTOR, NOT THE SUPPLY. Handing the source itself out would put the file's bytes
           back inside the grid, which is the thing 「read() is a door」 is for. */
        source: {
          ranged: !src.resident, size: src.size, url: src.url || null, etag: src.etag || null,
          wholeFile: !!src.wholeFile, rangeSupported: src.rangeSupported === undefined ? null : src.rangeSupported,
          requests: () => (src.requests || 0),
        },
        level: index, isOverview: index > 0, flipY: flipY, internalMask: maskIndex !== undefined,
        read: readBand, readAll: readAll, readRegion: readRegion,
      };
      if (maskIndex !== undefined) {
        const mask = await buildImage(rd, src, le, ctx, chain, maskIndex, grid);
        if (!mask.ok) return mask;
        internalMask = mask.grid;
      }
      return { ok: true, grid: grid };
    }

    /* ── opening the container, and everything the chain of IFDs says ────────────────────────── */

    async function openTiff(rd, src, opts) {
      const ctx = ctxOf(opts);
      const first8 = await rd.need(0, 8);
      if (!first8 || !sniff(first8)) return bad('not-tiff', { head: first8 ? Array.from(first8.subarray(0, 4)) : [], bytes: rd.size });
      const le = first8[0] === 0x49;

      const magic = dvOf(first8).getUint16(2, le);
      const F = CONTAINERS[magic];
      if (!F) return bad('not-tiff', { magic: magic });
      const head = await rd.need(0, F.headerBytes);
      if (!head) return bad('tiff-truncated', { header: F.headerBytes, have: rd.size });
      const hdv = dvOf(head);

      let at0;
      if (F.offsetBytes > 4) {
        /* BigTIFF states its own offset width in bytes 4–5 and then a reserved zero. Every BigTIFF
           anybody writes says 8; a header that says anything else is a variant of the container
           whose offsets this reader cannot address, and reading it as though it had said 8 would
           take the IFD from the wrong place and then report whatever it found there. */
        const width = hdv.getUint16(4, le), reserved = hdv.getUint16(6, le);
        if (width !== F.offsetBytes || reserved !== 0) {
          return bad('bigtiff-unsupported', { magic: magic, byteOrder: le ? 'II' : 'MM', offsetBytes: width, reserved: reserved });
        }
        at0 = uintAt(hdv, 8, le, F.offsetBytes);
      } else at0 = uintAt(hdv, 4, le, F.offsetBytes);
      if (at0 === null) return bad('tiff-truncated', { ifd: 'first', beyond: 'safe-integer' });

      /* ⚠ THE FIRST IFD IS THE FULL-RESOLUTION IMAGE. A COG's later IFDs are its overviews (and
         sometimes a mask), and reading one of them because it came last would answer a question
         about resolution that the caller never asked. The chain is walked and KEPT — #R752 reads
         those overviews on request, and the walk remembers where it has been, because a file whose
         `next` points backwards is a loop and not a longer file. */
      const first = await readIfd(rd, le, F, at0);
      if (first.truncated) return bad('tiff-truncated', { ifd: first.at, tag: first.tag || null });
      const chain = [{ at: at0, tags: first.tags, subfile: one(first.tags.get(T.NEW_SUBFILE), 0) }];
      const seen = new Set([at0]);
      let at = first.next;
      while (at && !seen.has(at)) {
        seen.add(at);
        const nx = await readIfd(rd, le, F, at);
        if (nx.truncated) break;                             /* a short tail does not invalidate IFD 0 */
        chain.push({ at: at, tags: nx.tags, subfile: one(nx.tags.get(T.NEW_SUBFILE), 0) });
        at = nx.next;
      }
      const isMask = entry => !!(entry.subfile & 4);
      const isOverview = entry => !!(entry.subfile & 1) && !isMask(entry);
      const dimensions = entry => [one(entry.tags.get(T.WIDTH), 0), one(entry.tags.get(T.HEIGHT), 0)];
      const maskBySize = new Map();
      for (let i = 1; i < chain.length; i++) {
        if (!isMask(chain[i])) continue;
        const key = [!!(chain[i].subfile & 1), ...dimensions(chain[i])].join('/');
        if (maskBySize.has(key)) return bad('tiff-corrupt', { internalMask: 'ambiguous', ifd: i });
        maskBySize.set(key, i);
      }
      const maskFor = entry => maskBySize.get([isOverview(entry), ...dimensions(entry)].join('/'));
      const fullMask = maskFor(chain[0]);
      if (isMask(chain[0]) || (fullMask === undefined && [...maskBySize.keys()].some(k => k.startsWith('false/')))) {
        return bad('tiff-corrupt', { internalMask: 'no-matching-image' });
      }
      const overviews = chain.slice(1).filter(isOverview).length;

      const built = await buildImage(rd, src, le, ctx, chain, 0, null, fullMask);
      if (!built.ok) return built;
      const grid = built.grid;

      /* ══ THE LEVELS (#R752) ═══════════════════════════════════════════════════════════════
         Every IFD, listed with what it would cost and what it would give. ⚠ An overview's pixel
         size is DERIVED from IFD 0 unless that IFD states model tags of its own, and each entry
         says which of the two it is — a listed number whose author is 「nobody」 is exactly what
         [[intmap-data-must-not-claim-an-author-it-lacks]] is about. */
      const levels = chain.map((c, i) => {
        const w = one(c.tags.get(T.WIDTH), 0), h = one(c.tags.get(T.HEIGHT), 0);
        const own = georef(c.tags);
        const stated = i === 0 ? false : !!own.affine;
        const dx = i === 0 ? grid.affine.dx : (stated ? own.affine.dx : (w > 0 ? grid.affine.dx * (grid.width / w) : null));
        const dy = i === 0 ? grid.affine.dy : (stated ? own.affine.dy : (h > 0 ? grid.affine.dy * (grid.height / h) : null));
        return {
          index: i, width: w, height: h, dx: dx, dy: dy,
          reduced: !!(c.subfile & 1), isOverview: i > 0 && isOverview(c),
          internalMask: isMask(c), hasMask: maskFor(c) !== undefined,
          georeference: i === 0 ? grid.georeference : (stated ? 'stated' : 'derived'),
        };
      });

      const opened = new Map([[0, grid]]);
      async function levelAt(i) {
        const k = (typeof i === 'number' && isFinite(i)) ? Math.floor(i) : -1;
        if (!(k >= 0 && k < chain.length)) return bad('level-out-of-range', { level: i, levels: chain.length });
        if (opened.has(k)) return { ok: true, grid: opened.get(k) };
        if (!levels[k].isOverview) return bad('level-out-of-range', { level: k, reason: 'not-image-overview' });
        if (grid.internalMask && !levels[k].hasMask) return bad('level-out-of-range', { level: k, reason: 'mask-overview-missing' });
        let b;
        try { b = await buildImage(rd, src, le, ctxOf(opts), chain, k, grid, maskFor(chain[k])); }
        catch (e) {
          if (e && typeof e.why === 'string') return bad(e.why, e.detail === null ? undefined : e.detail);
          throw e;
        }
        if (!b.ok) return b;
        attach(b.grid);
        opened.set(k, b.grid);
        return b;
      }

      /* ⚠ 「この解像度でよい」 IS AN ASK, AND THE ANSWER SAYS WHETHER IT WAS MET. The level chosen
         is the SMALLEST (coarsest) one whose pixels are still no coarser than the ask; when the
         file has nothing that fine, level 0 comes back with `meets:false` rather than a quiet
         substitution of a picture the caller did not ask for. */
      function levelFor(req) {
        const r = req || {};
        const wantX = Number(r.dx);
        const wantY = r.dy === undefined ? wantX : Number(r.dy);
        if (!(wantX > 0) || !(wantY > 0)) return bad('resolution-not-stated', { dx: r.dx === undefined ? null : r.dx, dy: r.dy === undefined ? null : r.dy });
        let best = 0, meets = false;
        for (let i = 0; i < levels.length; i++) {
          const L = levels[i];
          if (i > 0 && (!L.isOverview || r.fullResolution || (grid.internalMask && !L.hasMask))) continue;
          if (!(L.dx > 0) || !(L.dy > 0) || !(L.width > 0) || !(L.height > 0)) continue;
          if (!(L.dx <= wantX + (r.toleranceX || 0) && L.dy <= wantY + (r.toleranceY || 0))) continue;
          if (!meets || L.dx > levels[best].dx) { best = i; meets = true; }
        }
        const L = levels[best];
        return {
          ok: true, level: best, meets: meets, asked: { dx: wantX, dy: wantY },
          width: L.width, height: L.height, dx: L.dx, dy: L.dy,
          isOverview: best > 0, georeference: L.georeference,
        };
      }

      function attach(g) {
        g.ifds = chain.length;
        g.overviews = overviews;
        g.levels = levels;
        g.levelAt = levelAt;
        g.levelFor = levelFor;
        g.full = { width: grid.width, height: grid.height, dx: grid.affine.dx, dy: grid.affine.dy };
      }
      attach(grid);
      return { ok: true, grid: grid };
    }

    async function openWith(src, opts) {
      const rd = makeReader(src, src.seed || null);
      try { return await openTiff(rd, src, opts); }
      catch (e) {
        /* a supply that failed mid-walk carries its own code; anything else is a real bug and is
           left to throw rather than dressed as a refusal */
        if (e && typeof e.why === 'string') return bad(e.why, e.detail === null ? undefined : e.detail);
        throw e;
      }
    }

    async function read(bytes, opts) {
      if (isByteSupply(bytes)) return readSource(bytes, opts);
      const u = u8of(bytes);
      if (!u || u.length < 8) return bad('not-tiff', { bytes: u ? u.length : 0 });
      if (!sniff(u)) return bad('not-tiff', { head: Array.from(u.subarray(0, 4)) });
      return openWith(residentSource(u), opts);
    }

    /* The same door over a supply that answers ranges. ⚠ IT IS THE SAME DOOR: everything below the
       supply contract is one implementation, because two readers for one format is how the two
       halves of a rule drift apart (.agents/rules/no-ad-hoc-hardcoding.md §2-3). */
    async function readSource(source, opts) {
      if (!isByteSupply(source)) return bad('source-unreadable', { reason: 'not-a-byte-supply', size: (source && source.size) === undefined ? null : source.size });
      if (!(source.size >= 8)) return bad('not-tiff', { bytes: source.size });
      return openWith(source, opts);
    }

    function readBlob(blob, opts) {
      let requests = 0;
      const source = {
        size: blob.size,
        get requests() { return requests; },
        async read(offset, length, signal) {
          if (signal?.aborted) return raise('cancelled');
          requests++;
          const bytes = await blob.slice(offset, offset + length).arrayBuffer();
          if (signal?.aborted) return raise('cancelled');
          return new Uint8Array(bytes);
        },
      };
      return readSource(source, opts);
    }

    async function readUrl(url, opts) {
      const made = await httpSource(url, opts);
      if (!made.ok) return made;
      return readSource(made.source, opts);
    }

    const API = { sniff, read, readSource, readBlob, readUrl, httpSource, refusals: () => REFUSALS.slice() };
    try { window.IntMapGisGeotiff = API; } catch (_) { }
    return API;
  })();
}
