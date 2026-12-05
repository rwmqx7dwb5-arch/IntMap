/* ============================================================================
 *  IntMap · A GRID AT A URL — window.IntMapGisCog   (js/gis-cog.js)
 * ----------------------------------------------------------------------------
 *  js/gis-geotiff.js has read a Cloud Optimized GeoTIFF over HTTP range requests since #R752
 *  (`readUrl`, `levelFor`, `readRegion`), and until this file NOTHING CALLED IT: the only road from
 *  a GeoTIFF to a dataset was a file the reader had already put on their own disk
 *  (js/geo-import.js reads bytes). So a population grid, a DEM or a land-cover map that a
 *  government publishes as a COG could be analysed only after somebody downloaded all of it.
 *
 *  ⚠ THIS FILE DOES ONE THING: given a URL and a WINDOW AT A RESOLUTION THE CALLER STATES, read only
 *  the tiles that window needs, from the coarsest overview that is still fine enough, and hand back
 *  the raster contract (docs/GIS-CORE.md §1.4) plus a `coverage` that says what was and was not
 *  answered. It registers nothing and draws nothing — js/gis-atlas.js registers the result as a
 *  dataset (so every op, export and draw works on it) and `map.drawDataset` draws it.
 *
 *  ⚠ THE WINDOW AND THE RESOLUTION ARE THE CALLER'S, NOT THIS FILE'S (the same rule as
 *  js/gis-layers.js toRaster): a grid sized here would be a measurement nobody asked for.
 *  ⚠ THE RESAMPLING IS STATED, NOT HIDDEN: `nearest`, because it creates no value the file did not
 *  hold (it survives a land-cover class map), and the answer carries the level used and whether the
 *  file had pixels as fine as the ask (`resolution.meets`).
 *  ⚠ A FILE IN ANOTHER CRS (UTM, Web Mercator …) IS READ TOO: the window is carried into the file's CRS,
 *  the file is read there, and js/gis-warp.js to4326 brings the piece back — the one transform rule.
 *  A projection that does not answer is refused by name (`crs-unavailable` / `crs-transform-failed`).
 *  ⚠ A WINDOW THAT CROSSES THE ANTIMERIDIAN IS SPLIT AT ±180 and both halves are read (each is an ordinary window; a
 *  projected file's perimeter never has to wrap). The window may be written either way — west > east
 *  (170, -170) or past the line (170, 190) — and the answer is ONE raster on a continuous-longitude lattice that
 *  starts at the caller's west (it runs on past 180, as every frame that crosses the line does). A half the file
 *  does not hold (a UTM zone's file ends at the line) is NaN and said so (`window-extends-past-the-file`); both
 *  halves absent is the refusal the flat read gives.
 *  ⚠ A GRID THAT HAS NO STATED CRS IS REFUSED (`crs-not-stated`): where it is has not been said.
 *  ⚠ https ONLY — the page's CSP connect-src allows nothing else, and a URL with a user name in it
 *  is a credential written into a string that will be logged.
 * ==========================================================================*/

import { rasterVerticalEvidence } from './gis-raster.js';
import { pixelQualityPolicies } from './gis-http.js';
import { continuousBounds, wrapLongitude } from './gis-catalog-search.js';

export function makeGisCog(deps) {
  const D = deps || {};
  const bad = (why, detail) => (detail === undefined ? { ok: false, why: why } : { ok: false, why: why, detail: detail });
  const isNum = (v) => typeof v === 'number' && isFinite(v);

  /* the only judgement this file makes about a URL; the host's CORS and range support are asked of
     the host, by the reader, and come back as codes (fetch-failed / http-status / range-unsupported) */
  function checkUrl(url) {
    let u;
    /* ⚠ s3://bucket/key IS HOW A STAC ASSET NAMES A FILE ON AN OBJECT STORE (Earth Search's Copernicus DEM
       has no other address). The scheme is AWS's own, and the https address of the same object is a
       DERIVATION of it, not a guess: virtual-hosted style, or path style when the bucket name has a dot
       (the wildcard certificate does not cover it). It is reported as `derivedFrom` so nobody reads it as
       the address the catalogue gave. A requester-pays or private bucket still answers 403 and says so. */
    let derivedFrom = null;
    const m3 = /^s3:\/\/([^/]+)\/(.+)$/i.exec(String(url).trim());
    if (m3) {
      derivedFrom = String(url).trim();
      const bucket = m3[1], key = m3[2];
      url = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket) ? 'https://' + bucket + '.s3.amazonaws.com/' + key : 'https://s3.amazonaws.com/' + bucket + '/' + key;
    }
    try { u = new URL(String(url)); } catch (_) { return bad('url-invalid', { url: String(url).slice(0, 200) }); }
    if (u.protocol !== 'https:') return bad('url-not-https', { protocol: u.protocol });
    if (u.username || u.password) return bad('url-has-credentials', { host: u.host });
    return derivedFrom ? { ok: true, url: u.href, derivedFrom: derivedFrom } : { ok: true, url: u.href };
  }

  let tiff;
  async function geotiff() {
    if (D.geotiff) return D.geotiff;
    const { makeGisGeotiff } = await import('./gis-geotiff.js');
    return tiff ??= makeGisGeotiff();
  }
  /* the owners hand these over (js/gis-core.js builds them); this file reads no global of its own */
  const warp = () => D.warp || null;
  const crsMod = () => D.crs || null;

  /* readWindow(url, {bounds:[w,s,e,n], width, height, band?:{index?}, signal?, fetch?})
       → { ok:true, raster, band, source, coverage } | { ok:false, why, detail }
     ⚠ a window across ±180 is split here and each half goes through readFlat — the ONE reader — below. */
  async function readWindow(url, o) {
    let q = o || {};
    if (q.signal?.aborted) return bad('cancelled');
    const policies = pixelQualityPolicies(q.quality);
    if ((q.quality?.all != null && (!Array.isArray(q.quality.all) || !policies.length)) ||
        policies.some(policy => !policy || typeof policy !== 'object' || Array.isArray(policy) || policy.all != null ||
          (policy.assetKey != null && (typeof policy.assetKey !== 'string' || !policy.assetKey)))) {
      return bad('bad-param', { param: 'quality', needs: ['quality policy or nonempty all list'] });
    }
    const qualitySources = new Map();
    for (const { assetKey } of policies) {
      if (assetKey == null || qualitySources.has(assetKey)) continue;
      const asset = (q.qualityAssets || [q.qualityAsset]).find(candidate => candidate?.asset === assetKey);
      if (!asset?.item || asset.item !== q.observation?.item || asset.collection !== q.observation?.collection) {
        return bad('quality-asset-unresolved', { item: q.observation?.item, asset: assetKey });
      }
      const checked = checkUrl(asset.href);
      if (!checked.ok) return checked;
      const opened = await openUrl(checked.url, { ...q, assetVersion: null });
      if (!opened.ok) return opened;
      if (!opened.grid.source?.etag) return bad('source-unreadable', { url: checked.url, reason: 'quality-asset-version-unverified' });
      qualitySources.set(assetKey, { asset, grid: opened.grid });
    }
    q = { ...q, policies, qualitySources };
    if (q.verticalCorrection != null) {
      const request = q.verticalCorrection, checked = checkUrl(request.url);
      if (!checked.ok) return checked;
      const opened = await openUrl(checked.url, { ...q, assetVersion: null });
      if (!opened.ok) return opened;
      const correction = correctionOf(opened.grid, request);
      if (!correction.ok) return correction;
      q = { ...q, correction };
    }
    const win = continuousBounds(q.bounds);
    if (!win || !(win[2] > win[0]) || !(win[3] > win[1]) || !Number.isInteger(q.width) || q.width < 1 ||
        !Number.isInteger(q.height) || q.height < 1) return readFlat(url, q);
    const [w, s, e, n] = win;
    if (w >= -180 && e <= 180) return readFlat(url, { ...q, bounds: win });
    const dx = (e - w) / q.width;
    const line = 180 + 360 * Math.floor((w + 180) / 360);
    // A cell belongs to the side of its centre. Zero-column halves make no request.
    const cut = Math.max(0, Math.min(q.width, Math.round((line - w) / dx)));
    const parts = [[0, cut], [cut, q.width]].filter(([first, last]) => first < last).map(([first, last]) => {
      const west = w + first * dx, east = w + last * dx;
      const centre = (west + east) / 2, shift = Math.round((wrapLongitude(centre) - centre) / 360) * 360;
      return { first, shift, bounds: [west + shift, s, east + shift, n], width: last - first };
    });
    // Both halves must see the same TIFF directory and the same source version.
    const checked = checkUrl(url);
    if (!checked.ok) return checked;
    const opened = await openUrl(checked.url, q);
    if (!opened.ok) return opened;
    const reused = reuseOpened(opened, q);
    if (reused) return reused;
    const reads = [];
    for (const part of parts) {
      const result = await readFlat(url, { ...q, bounds: part.bounds, width: part.width }, opened);
      if (q.signal?.aborted || result.why === 'cancelled') return bad('cancelled');
      if (!result.ok && result.why !== 'region-out-of-range' && result.why !== 'vertical-grid-coverage-incomplete') return result;
      reads.push({ ...part, result });
    }
    const present = reads.filter(part => part.result.ok);
    if (!present.length) return (reads.find(part => part.result.why !== 'region-out-of-range') || reads[0]).result;
    const ref = present[0].result;
    const combine = (band) => {
      const cells = new Float64Array(q.width * q.height).fill(NaN);
      for (const part of present) {
        const values = (part.result.rasters?.[band] || part.result.raster).read(0);
        for (let y = 0; y < q.height; y++) {
          cells.set(values.subarray(y * part.width, (y + 1) * part.width), y * q.width + part.first);
        }
      }
      const template = ref.rasters?.[band] || ref.raster;
      return { ...template, width: q.width, height: q.height,
        grid: { ...template.grid, west: w, north: n, pixelLng: dx }, read: () => cells };
    };
    const rasters = ref.rasters?.map((_, band) => combine(band));
    const raster = rasters ? rasters[0] : combine(0);

    const eps = 1e-9, reasons = new Set(), served = [Infinity, Infinity, -Infinity, -Infinity];
    for (const part of reads) {
      const r = part.result;
      if (!r.ok) { reasons.add(r.why === 'region-out-of-range' ? 'window-extends-past-the-file' : r.why); continue; }
      const [west, south, east, north] = r.coverage.served;
      // A half-cell overhang at the seam does not hide any cell centre.
      if (west > part.bounds[0] + dx / 2 + eps || east < part.bounds[2] - dx / 2 - eps ||
          south > part.bounds[1] + eps || north < part.bounds[3] - eps) reasons.add('window-extends-past-the-file');
      if (r.coverage.resolution && !r.coverage.resolution.meets) reasons.add('file-coarser-than-asked');
      if (r.coverage.vertical?.uncoveredNativeSamples) reasons.add('vertical-grid-has-uncovered-native-samples');
      served[0] = Math.min(served[0], west - part.shift);
      served[1] = Math.min(served[1], south);
      served[2] = Math.max(served[2], east - part.shift);
      served[3] = Math.max(served[3], north);
    }
    const rc = ref.coverage;
    const exclusions = present.map(p => p.result.coverage.quality?.exclusion).filter(Boolean);
    const exclusion = exclusions.length && Object.fromEntries(['accepted', 'rejected', 'unknown', 'total']
      .map(key => [key, exclusions.reduce((total, q) => total + q[key], 0)]));
    if (exclusion) {
      exclusion.fraction = exclusion.total ? (exclusion.rejected + exclusion.unknown) / exclusion.total : null;
      exclusion.basis = 'finite-native-measurements-in-read-windows-first-band-per-half';
    }
    const coverage = {
      ...rc, completeness: reasons.size ? 'partial' : 'all',
      reason: reasons.size ? [...reasons].join(',') : 'window-fully-inside-the-file-at-the-resolution-asked',
      requested: win, served,
      ...(exclusion && { quality: { ...rc.quality, exclusion } }),
      ...(q.correction && { vertical: { ...rc.vertical, uncoveredNativeSamples:
        reasons.has('vertical-grid-has-uncovered-native-samples') || reasons.has('vertical-grid-coverage-incomplete') } }),
      count: present.reduce((sum, p) => sum + (p.result.coverage.count || 0), 0),
      ...(rc.validity && { validity: {
        internalMask: present.every(p => p.result.coverage.validity?.internalMask === true),
        validCells: present.reduce((sum, p) => sum + (p.result.coverage.validity?.validCells ?? 0), 0),
        missingCells: q.width * q.height - present.reduce((sum, p) => sum + (p.result.coverage.validity?.validCells ?? 0), 0),
        requestedCells: q.width * q.height,
      } }),
      acrossAntimeridian: {
        seamLongitude: w < -180 ? -180 : 180,
        halves: [[0, cut], [cut, q.width]].map(([first, last]) => {
          const part = first < last && reads.find(p => p.first === first);
          return !part ? 'no-cell-centre' : part.result.ok ? 'read' : part.result.why === 'region-out-of-range' ? 'absent' : part.result.why;
        }),
        pixelsWestOfSeam: cut, pixelsEastOfSeam: q.width - cut,
      },
      resolution: { ...rc.resolution, pixelLng: dx, width: q.width, height: q.height,
        meets: present.every(p => p.result.coverage.resolution?.meets === true) },
    };
    const source = { ...ref.source, requests: opened.grid.source?.requests(),
      halves: reads.map(p => p.result.ok ? p.result.source.url : null) };
    return { ok: true, raster, rasters, band: ref.band, source, coverage };
  }

  async function openUrl(url, { signal, fetch, assetVersion, reuseRanges }) {
    const T = await geotiff();
    return T.readUrl(url, { signal, fetch, assetVersion, reuseRanges });
  }

  function reuseOpened(opened, options) {
    const etag = opened.grid.source?.etag;
    if (etag && !options.signal?.aborted) {
      const qaTags = Array.from(options.qualitySources, ([asset, { grid }]) => ({ asset, etag: grid.source.etag }));
      const id = options.findHeld?.(etag, qaTags, options.correction?.evidence.etag ?? null);
      if (id) return { ok: true, reused: id };
    }
    return null;
  }

  const metricUnit = unit => typeof unit === 'string' && /^(m|metres?|meters?)$/i.test(unit.trim());

  function correctionOf(grid, request) {
    const metadata = grid.geodeticGrid || {}, band = grid.bands[0];
    const type = metadata.TYPE;
    const geoid = type === 'VERTICAL_OFFSET_GEOGRAPHIC_TO_VERTICAL' && band?.name === 'geoid_undulation';
    const vertical = type === 'VERTICAL_OFFSET_VERTICAL_TO_VERTICAL' && band?.name === 'vertical_offset';
    const epsg = value => /^\d+$/.test(String(value ?? '')) && Number.isSafeInteger(+value) && +value > 0 && +value !== 32767
      ? 'EPSG:' + +value : null;
    const sourceCrs = epsg(metadata.SOURCE_CRS_EPSG_CODE ?? (geoid ? grid.verticalReference?.crsCode : null));
    const targetCrs = epsg(metadata.TARGET_CRS_EPSG_CODE);
    const method = metadata.INTERPOLATION_METHOD ?? metadata.RECOMMENDED_INTERPOLATION_METHOD ?? 'bilinear';
    if (!sourceCrs || !targetCrs || sourceCrs === targetCrs || sourceCrs !== request.sourceCrs || targetCrs !== request.targetCrs) {
      return bad('vertical-grid-reference-mismatch', { sourceCrs, targetCrs, requested: { sourceCrs: request.sourceCrs, targetCrs: request.targetCrs } });
    }
    if (metadata.invalid || (!geoid && !vertical) || method !== 'bilinear' || grid.ifds !== 1 || !grid.model?.rasterType ||
        metadata.INTERPOLATION_CRS_WKT || metadata.PARENT_GRID_NAME ||
        (metadata.NUMBER_OF_NESTED_GRIDS != null && metadata.NUMBER_OF_NESTED_GRIDS !== '0') ||
        (band.unit != null && !metricUnit(band.unit))) {
      return bad('vertical-grid-unsupported', { type, method, ifds: grid.ifds, unit: band?.unit ?? null });
    }
    const etag = grid.source?.etag;
    if (!etag || (request.etag != null && request.etag !== etag)) {
      return bad('source-unreadable', { url: grid.source?.url, reason: etag ? 'vertical-grid-version-changed' : 'vertical-grid-version-unverified' });
    }
    return { ok: true, grid, direction: geoid ? -1 : 1, targetCode: Number(targetCrs.slice(5)),
      evidence: { sourceCrs, targetCrs, url: grid.source.url, etag, gridType: type, operation: geoid ? 'subtract-geoid-undulation' : 'add-vertical-offset',
        interpolation: method, interpolationCrs: grid.crs, areaOfUse: metadata.AREA_OF_USE ?? null,
        grid: { width: grid.width, height: grid.height, pixelToModel: grid.pixelToModel }, coordinateEpoch: null } };
  }

  function companionSampler(native, companion, crs, method = 'nearest') {
    if (native.crs !== companion.crs && !(crs.isWgs84(native.crs) && crs.isWgs84(companion.crs))) {
      return bad(method === 'nearest' ? 'quality-grid-crs-mismatch' : 'vertical-grid-crs-mismatch',
        { measurement: native.crs, companion: companion.crs });
    }
    const [nx, na, nb, ny, nc, nd] = native.pixelToModel;
    const [qx, qa, qb, qy, qc, qd] = companion.pixelToModel;
    const det = qa * qd - qb * qc;
    if (!Number.isFinite(det) || det === 0) return bad('affine-singular', { asset: companion.source?.url });
    const blend = method === 'bilinear', shift = blend ? 0.5 : 0;
    const map = (column, row) => {
      const x = (nx - qx) + na * column + nb * row;
      const y = (ny - qy) + nc * column + nd * row;
      return [(qd * x - qb * y) / det - shift, (qa * y - qc * x) / det - shift];
    };
    return { ok: true, async read(region, band, signal) {
      const { x, y, width, height } = region;
      const corners = [map(x + 0.5, y + 0.5), map(x + width - 0.5, y + 0.5),
        map(x + 0.5, y + height - 0.5), map(x + width - 0.5, y + height - 0.5)];
      const columns = corners.map(p => p[0]), rows = corners.map(p => p[1]);
      const left = Math.max(0, Math.floor(Math.min(...columns))), top = Math.max(0, Math.floor(Math.min(...rows)));
      const right = Math.min(companion.width, Math.floor(Math.max(...columns)) + (blend ? 2 : 1));
      const bottom = Math.min(companion.height, Math.floor(Math.max(...rows)) + (blend ? 2 : 1));
      if (left >= right || top >= bottom) return { ok: true, get: () => NaN };
      const result = await companion.readRegion({ x: left, y: top, width: right - left, height: bottom - top,
        band, rawSamples: !blend, signal });
      if (!result.ok) return result;
      const at = (col, row) => col < left || row < top || col >= right || row >= bottom ? NaN :
        result.region.values[(row - top) * result.region.width + col - left];
      return { ok: true, get(i) {
        const point = map(x + i % width + 0.5, y + Math.floor(i / width) + 0.5);
        const col = Math.floor(point[0]), row = Math.floor(point[1]);
        const nw = at(col, row);
        if (!blend) return nw;
        const dx = point[0] - col, dy = point[1] - row;
        const upper = dx ? nw * (1 - dx) + at(col + 1, row) * dx : nw;
        if (!dy) return upper;
        const sw = at(col, row + 1);
        const lower = dx ? sw * (1 - dx) + at(col + 1, row + 1) * dx : sw;
        return upper * (1 - dy) + lower * dy;
      } };
    } };
  }

  function qualityCounts() {
    const rows = new Map();
    const counts = [0, 0, 0];
    return {
      count(region, statuses, measurements) {
        const end = region.x + region.width;
        for (let row = 0; row < region.height; row++) {
          const y = region.y + row, seen = rows.get(y) || [];
          let cursor = region.x, start = region.x, stop = end, first = 0, last = 0;
          const take = until => {
            for (; cursor < until; cursor++) {
              const i = row * region.width + cursor - region.x;
              if (Number.isFinite(measurements[i])) counts[statuses[i]]++;
            }
          };
          while (first < seen.length && seen[first][1] < start) first++;
          last = first;
          while (last < seen.length && seen[last][0] <= stop) {
            const [left, right] = seen[last++];
            take(Math.min(end, left));
            cursor = Math.max(cursor, right);
            start = Math.min(start, left);
            stop = Math.max(stop, right);
          }
          take(end);
          seen.splice(first, last - first, [start, stop]);
          rows.set(y, seen);
        }
      },
      result() {
        const [accepted, rejected, unknown] = counts;
        const total = accepted + rejected + unknown;
        return { accepted, rejected, unknown, total, fraction: total ? (rejected + unknown) / total : null,
          basis: 'finite-native-measurements-in-read-windows-first-band' };
      },
    };
  }

  async function readFlat(url, o, open) {
    const q = o || {};
    if (q.signal?.aborted) return bad('cancelled');
    const u = checkUrl(url);
    if (!u.ok) return u;
    const b = q.bounds;
    if (!Array.isArray(b) || b.length < 4 || !b.slice(0, 4).every(isNum) || !(b[2] > b[0]) || !(b[3] > b[1])) return bad('bad-param', { param: 'bounds', value: b == null ? null : b });
    if (!Number.isInteger(q.width) || q.width <= 0) return bad('bad-param', { param: 'width', value: q.width == null ? null : q.width });
    if (!Number.isInteger(q.height) || q.height <= 0) return bad('bad-param', { param: 'height', value: q.height == null ? null : q.height });
    const W = warp(), C = crsMod();
    if (!W || typeof W.resample !== 'function' || !C || typeof C.isWgs84 !== 'function') return bad('raster-unavailable', { needs: 'IntMapGisWarp + IntMapGisCrs' });

    const opened = open || await openUrl(u.url, q);
    if (!opened.ok) return opened;
    if (q.signal?.aborted) return bad('cancelled');
    if (!open) {
      const reused = reuseOpened(opened, q);
      if (reused) return reused;
    }
    const g = opened.grid;

    if ((q.qualitySources.size || q.correction) && !g.source?.etag) return bad('source-unreadable', { url: u.url, reason: 'measurement-asset-version-unverified' });
    if (g.crs == null || String(g.crs).trim() === '') return bad('crs-not-stated', { url: u.url });
    const wgs = C.isWgs84(g.crs);
    const pixelLng = (b[2] - b[0]) / q.width, pixelLat = (b[3] - b[1]) / q.height;

    /* ⚠ A PROJECTED FILE: the window is carried INTO the file's CRS, the file is read there, and the
       piece comes back to degrees through js/gis-warp.js to4326 — the one transform rule, not a second
       one here. Two things are derived from the projection itself rather than from a constant: the
       window's box in the file's CRS (its perimeter is WALKED, because a projected edge bows, so four
       corners under-state it) and the size of the asked-for pixel in the file's units (so the right
       overview is chosen). Both fail by name when the projection does not answer. */
    let readBox = [b[0], b[1], b[2], b[3]], wantDx = pixelLng, wantDy = pixelLat, wantBox = null;
    if (!wgs) {
      if (typeof C.ready !== 'function' || typeof C.fromWgs84 !== 'function') return bad('crs-unavailable', { crs: String(g.crs) });
      if (!(await C.ready())) return bad('crs-unavailable', { crs: String(g.crs) });
      const fwd = (lng, lat) => {
        const xy = C.fromWgs84(lng, lat, g.crs);
        return (xy && isNum(xy[0]) && isNum(xy[1])) ? xy : null;
      };
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      const STEPS = 32;
      for (let k = 0; k <= STEPS; k++) {
        const t = k / STEPS;
        for (const [lng, lat] of [[b[0] + t * (b[2] - b[0]), b[1]], [b[0] + t * (b[2] - b[0]), b[3]], [b[0], b[1] + t * (b[3] - b[1])], [b[2], b[1] + t * (b[3] - b[1])]]) {
          const xy = fwd(lng, lat);
          if (!xy) return bad(typeof C.why === 'function' && C.why() ? C.why() : 'crs-transform-failed', { crs: String(g.crs), at: [lng, lat] });
          if (xy[0] < x0) x0 = xy[0]; if (xy[0] > x1) x1 = xy[0];
          if (xy[1] < y0) y0 = xy[1]; if (xy[1] > y1) y1 = xy[1];
        }
      }
      // Evaluate whole pixels inside the window at the edges and in the
      // interior. Include the equatorial cell because scale can be smallest
      // there even when the centre of a broad window lies elsewhere.
      const pixelStarts = (lo, step, count) => Array.from(new Set(
        Array.from({ length: 17 }, (_, i) => lo + Math.round(i * (count - 1) / 16) * step)));
      const xs = pixelStarts(b[0], pixelLng, q.width), ys = pixelStarts(b[1], pixelLat, q.height);
      if (b[1] < 0 && b[3] > 0) ys.push(Math.max(b[1], Math.min(b[3] - pixelLat, -pixelLat / 2)));
      wantDx = Infinity; wantDy = Infinity;
      for (const lng of xs) for (const lat of ys) {
        const start = fwd(lng, lat), east = fwd(lng + pixelLng, lat), north = fwd(lng, lat + pixelLat);
        if (!start || !east || !north) return bad('crs-transform-failed', { crs: String(g.crs), at: [lng, lat] });
        wantDx = Math.min(wantDx, Math.hypot(east[0] - start[0], east[1] - start[1]));
        wantDy = Math.min(wantDy, Math.hypot(north[0] - start[0], north[1] - start[1]));
      }
      if (!(wantDx > 0) || !(wantDy > 0)) return bad('pixel-size-underivable', { crs: String(g.crs) });
      wantBox = [x0, y0, x1, y1];
      /* one file pixel of margin, so the pixels the warp reads at the window's edge exist */
      readBox = [x0 - g.affine.dx, y0 - g.affine.dy, x1 + g.affine.dx, y1 + g.affine.dy];
    }

    /* Both pixel sizes are derived by subtracting coordinates. Roundoff is
       bounded in coordinate units before division by the number of cells. */
    const toleranceX = wgs ? Number.EPSILON * (Math.abs(b[0]) + Math.abs(b[2])) / q.width : 0;
    const toleranceY = wgs ? Number.EPSILON * (Math.abs(b[1]) + Math.abs(b[3])) / q.height : 0;
    const bandIndex = (q.band && Number.isInteger(q.band.index)) ? q.band.index : 0;
    /* q.bands (an array of band indexes) reads them in ONE call — an embedding tile has 64 planes and a change pair needs
       four or five bands, and each plane's tiles are fetched side by side — and answers `rasters` (one per band, same lattice). */
    const many = Array.isArray(q.bands) && q.bands.length ? q.bands.filter((v) => Number.isInteger(v) && v >= 0) : null;
    if (Array.isArray(q.bands) && (!many || many.length !== q.bands.length)) return bad('bad-param', { param: 'bands', value: q.bands });
    const { policies, qualitySources } = q;
    const quality = policies.length > 0;
    const selected = many || [bandIndex];
    const catalogueBands = q.measurementBands;
    const noBandArray = catalogueBands?.[0]?.defaultsOnly === true;
    const catalogueBand = i => catalogueBands?.[noBandArray ? 0 : i];
    const rawValues = values => Array.isArray(values) && values.length > 0 && values.every(isNum);
    const bitRules = rules => Array.isArray(rules) && rules.length > 0 && rules.every(r =>
      r && Number.isInteger(r.offset) && Number.isInteger(r.length) && r.offset >= 0 && r.length > 0 && r.offset + r.length <= 53
      && rawValues(r.acceptedValues) && r.acceptedValues.every(v => Number.isSafeInteger(v) && v >= 0 && v < 2 ** r.length));
    for (const policy of policies) {
      const { band, rules, acceptedValues, assetKey } = policy;
      const grid = qualitySources.get(assetKey)?.grid ?? g;
      if (!Number.isInteger(band) || band < 0 || band >= grid.bands.length ||
          (rules == null ? !rawValues(acceptedValues) : acceptedValues != null || !bitRules(rules))) {
        return bad('bad-param', { param: 'quality', needs: ['band', 'acceptedValues or rules[{offset,length,acceptedValues}]'] });
      }
    }
    // Overview generation can discard cell sums and validity weights. Read
    // original samples whenever the analysis needs counts or a cell total.
    const usesCellTotal = selected.some(i =>
      ((!many ? q.band?.quantity : undefined) ?? g.bands?.[i]?.quantity ?? catalogueBand(i)?.quantity)?.space === 'total');
    const category = selected.some(i => g.bands?.[i]?.categorical === true
      || g.bands?.[i]?.quantity?.kind === 'category' || g.bands?.[i]?.classification != null || catalogueBand(i)?.classification != null
      || q.band?.quantity?.kind === 'category' || q.band?.categorical === true || q.band?.classification != null);
    const correction = q.correction;
    if (correction && (q.rawSamples || category || usesCellTotal || [q.unit, q.band?.unit].some(u => u != null && !metricUnit(u)))) {
      return bad('vertical-measurement-unsupported', { reason: 'physical-height-band-required' });
    }
    const fullResolution = !!(quality || correction) || q.method === 'sum' || q.method === 'mode' || usesCellTotal || category;
    const pick = g.levelFor({ dx: wantDx, dy: wantDy, toleranceX, toleranceY, ...(fullResolution && { fullResolution }) });
    if (!pick.ok) return pick;
    const lv = await g.levelAt(pick.level);
    if (!lv.ok) return lv;
    const companions = new Map();
    for (const [key, { grid }] of qualitySources) {
      const sampler = companionSampler(lv.grid, grid, C);
      if (!sampler.ok) return sampler;
      companions.set(key, sampler);
    }
    const verticalSampler = correction && companionSampler(lv.grid, correction.grid, C, 'bilinear');
    if (verticalSampler && !verticalSampler.ok) return verticalSampler;
    const readBands = [...new Set([...selected, ...policies.filter(policy => policy.assetKey == null).map(policy => policy.band)])];
    const A = lv.grid.affine;
    const pad = q.method === 'cubic' ? 2 : q.method === 'bilinear' ? 1 : 0;
    const bbox = pad ? [readBox[0] - pad * A.dx, readBox[1] - pad * A.dy,
      readBox[2] + pad * A.dx, readBox[3] + pad * A.dy] : readBox;
    const readSamples = window => lv.grid.readRegion({ ...window,
      ...(many || quality ? { bands: readBands } : { band: bandIndex }),
      signal: q.signal, rawNodata: q.rawNodata, rawSamples: q.rawSamples || !!catalogueBands || !!quality });
    const bandOf = i => {
      const band = lv.grid.bands?.[i] || {};
      const stated = catalogueBand(i) || {};
      if (q.rawSamples) return { ...band, scaleApplied: false, nodata: band.scaleApplied ? band.rawNodata : band.nodata,
        ...(stated.classification && !band.classification && { classification: stated.classification,
          measurementSource: { classification: 'stac' } }) };
      if (!catalogueBands) return { ...band };
      const rawNodata = (band.rawNodata ?? band.nodata) ?? stated.nodata ?? null;
      const scale = band.scaleApplied ? band.scale : stated.scale;
      const offset = band.scaleApplied ? band.offset : stated.offset;
      return { ...band, name: band.name ?? stated.name ?? null, unit: band.unit ?? stated.unit ?? null,
        ...(stated.quantity && !band.quantity && { quantity: stated.quantity }),
        ...(stated.classification && !band.classification && { classification: stated.classification }),
        nodata: null, rawNodata: Number.isNaN(rawNodata) ? 'nan' : rawNodata,
        scale: scale ?? 1, offset: offset ?? 0, scaleApplied: scale != null || offset != null,
        measurementSource: { transform: band.scaleApplied ? 'geotiff' : scale != null || offset != null ? 'stac' : null,
          unit: band.unit != null ? 'geotiff' : stated.unit != null ? 'stac' : null,
          nodata: (band.rawNodata ?? band.nodata) != null ? 'geotiff' : stated.nodata != null ? 'stac' : null,
          classification: band.classification ? 'geotiff' : stated.classification ? 'stac' : null,
          ...(stated.sources ? { stac: stated.sources } : {}) },
        ...(stated.spatial_resolution != null ? { statedResolutionM: stated.spatial_resolution } : {}) };
    };
    const filters = policies.map(policy => {
      const { band, assetKey } = policy;
      const external = qualitySources.get(assetKey);
      const grid = external?.grid, asset = external?.asset;
      const catalogue = asset?.bands;
      const statement = grid ? catalogue?.[catalogue?.[0]?.defaultsOnly ? 0 : band] : catalogueBand(band);
      const descriptor = grid ? grid.bands[band] : bandOf(band);
      const classification = descriptor.classification ?? statement?.classification;
      const classificationSource = descriptor.measurementSource?.classification ?? (descriptor.classification ? 'geotiff' : 'stac');
      const allowedCodes = policy.acceptedValues ? new Set(policy.acceptedValues) : null;
      const rules = policy.rules?.map(rule => {
        const { offset, length } = rule;
        const fields = classification?.bitfields;
        const field = Array.isArray(fields) ? fields.find(f => f?.offset === offset && f?.length === length) : null;
        return { offset, length, divisor: 2 ** offset, modulus: 2 ** length, accepts: new Set(rule.acceptedValues), field };
      });
      const nodata = descriptor.rawNodata ?? descriptor.nodata ?? statement?.nodata ?? null;
      const status = raw => {
        if (!Number.isFinite(raw) || raw === nodata || (!allowedCodes && (!Number.isSafeInteger(raw) || raw < 0))) return 2;
        const accepted = allowedCodes ? allowedCodes.has(raw) :
          rules.every(({ divisor, modulus, accepts }) => accepts.has(Math.floor(raw / divisor) % modulus));
        return accepted ? 0 : 1;
      };
      const evidence = { band,
        ...(grid && { source: { url: grid.source.url, item: asset.item, asset: asset.asset,
          collection: asset.collection, etag: grid.source.etag,
          productVersion: asset.release?.asset?.version ?? asset.release?.item?.version ?? null,
          ...(asset.release && { release: asset.release }),
          grid: { crs: grid.crs, width: grid.width, height: grid.height, pixelToModel: grid.pixelToModel },
          alignment: 'nearest-quality-cell-at-native-measurement-centre' } }),
        ...(classification && { classification, classificationSource }),
        ...(allowedCodes ? { acceptedValues: Array.from(allowedCodes) } : {
          rules: rules.map(({ offset, length, accepts, field }) => ({
            offset, length, acceptedValues: Array.from(accepts),
            ...(field ? { meaning: field } : { meaningStatus: 'not-stated-by-provider' }),
          })),
        }),
      };
      return { band, sampler: companions.get(assetKey), status, evidence };
    });
    const counts = quality && qualityCounts();
    const qualityEvidence = !quality ? { status: 'not-assessed', reason: 'pixel-quality-policy-not-stated' } : {
      status: 'applied', policySource: 'caller',
      ...(Array.isArray(q.quality.all) ? { all: filters.map(filter => filter.evidence) } : filters[0].evidence),
    };
    function decodedValues(region, index, band) {
      const values = region.valuesByBand || [region.values];
      const raw = values[readBands.indexOf(index)];
      const output = quality || correction || selected.indexOf(index) !== selected.lastIndexOf(index) ? raw.slice() : raw;
      if ((catalogueBands || quality) && !q.rawSamples) {
        const { rawNodata, scale, offset } = band;
        for (let i = 0; i < output.length; i++) {
          const sample = output[i];
          output[i] = !Number.isFinite(sample) || sample === rawNodata ? NaN : sample * (scale ?? 1) + (offset ?? 0);
        }
      }
      return output;
    }
    const native = lv.grid;
    const blockSource = native.source?.ranged && !A.rotated && !!native.pixelToModel;
    if (blockSource && (readBox[0] >= A.x0 + native.width * A.dx || readBox[2] <= A.x0 ||
        readBox[1] >= A.y0 || readBox[3] <= A.y0 - native.height * A.dy)) {
      return bad('region-out-of-range', { bbox: readBox });
    }
    let region = null;
    if (!blockSource) {
      const part = await readSamples({ bbox });
      if (!part.ok) return part;
      region = part.region;
    }
    const metadata = selected.map(index => {
      const bm = bandOf(index);
      if (!many) for (const field of ['quantity', 'categorical', 'classification']) {
        if (q.band?.[field] != null) bm[field] = q.band[field];
      }
      return { ...bm, name: bm.name ?? null, unit: bm.unit ?? null, nodata: bm.nodata ?? null };
    });
    if (correction) {
      for (const band of metadata) {
        const ref = band.verticalReference;
        if ('EPSG:' + ref?.crsCode !== correction.evidence.sourceCrs || (ref.unitCode != null && ref.unitCode !== 9001) ||
            (band.unit == null ? ref.unitCode !== 9001 : !metricUnit(band.unit))) {
          return bad('vertical-measurement-unsupported', { reason: 'source-reference-or-metre-unit-unverified', unit: band.unit, verticalReference: ref ?? null });
        }
        band.verticalReference = { crsCode: correction.targetCode, unitCode: 9001, transformation: correction.evidence };
        band.unit = 'm';
      }
    }
    const meta = correction ? metadata[0] : bandOf(bandIndex);
    let uncoveredCorrection = false;
    const decodeBands = async region => {
      const valuesByBand = selected.map((index, i) => decodedValues(region, index, metadata[i]));
      if (quality) {
        const measured = region.valuesByBand || [region.values];
        const statuses = new Uint8Array(valuesByBand[0].length);
        for (const { band, sampler, status } of filters) {
          const qa = sampler ? await sampler.read(region, band, q.signal) :
            { ok: true, get: i => measured[readBands.indexOf(band)][i] };
          if (!qa.ok) return qa;
          for (let i = 0; i < statuses.length; i++) {
            const outcome = status(qa.get(i));
            // A known rejection is decisive even if another asset cannot assess the cell.
            if (outcome === 1 || statuses[i] === 0) statuses[i] = outcome;
          }
        }
        counts.count(region, statuses, valuesByBand[0]);
        for (const values of valuesByBand) {
          for (let i = 0; i < values.length; i++) if (statuses[i]) values[i] = NaN;
        }
      }
      if (verticalSampler) {
        const shift = await verticalSampler.read(region, 0, q.signal);
        if (!shift.ok) return shift;
        for (let i = 0; i < valuesByBand[0].length; i++) {
          if (!valuesByBand.some(values => Number.isFinite(values[i]))) continue;
          const delta = shift.get(i);
          if (!Number.isFinite(delta)) uncoveredCorrection = true;
          for (const values of valuesByBand) values[i] += correction.direction * delta;
        }
      }
      return { ok: true, valuesByBand };
    };
    let src;
    if (blockSource) {
      src = { ...native, crs: wgs ? 'EPSG:4326' : String(g.crs), bands: metadata,
        async readRegions(window) {
          const part = await readSamples(window);
          return part.ok ? decodeBands(part.region) : part;
        },
      };
    } else {
      const decoded = await decodeBands(region);
      if (!decoded.ok) return decoded;
      const values = decoded.valuesByBand;
      src = { crs: wgs ? 'EPSG:4326' : String(g.crs), width: region.width, height: region.height,
        affine: { ...region.affine, rotated: false }, bands: metadata, read: i => values[i] };
    }
    const target = { west: b[0], north: b[3], pixelLng, pixelLat, width: q.width, height: q.height };
    const warpOpts = { method: q.method ?? 'nearest', footprint: q.footprint, footprintTolerance: q.footprintTolerance,
      signal: q.signal, windowSource: blockSource };
    const out = wgs ? await W.resample(src, target, warpOpts) : await W.to4326(src, { ...warpOpts, target });
    if (!out.ok) return out;
    const regionDeg = out.sourceBounds;
    const rasters = many && out.grid.bands.map((band, index) => ({
      ...out.grid, bands: [band], read: () => out.grid.read(index),
    }));
    const validCells = out.report?.bands?.[0]?.filled ?? out.report?.filled ?? null;
    if (q.signal?.aborted) return bad('cancelled');
    if (uncoveredCorrection && validCells === 0) return bad('vertical-grid-coverage-incomplete', { grid: correction.evidence });

    const full = g.affine;
    const fileBox = [full.x0, full.y0 - full.dy * g.height, full.x0 + full.dx * g.width, full.y0];
    let served, inside;
    if (wgs) {
      served = [Math.max(b[0], fileBox[0]), Math.max(b[1], fileBox[1]), Math.min(b[2], fileBox[2]), Math.min(b[3], fileBox[3])];
      inside = served[0] === b[0] && served[1] === b[1] && served[2] === b[2] && served[3] === b[3];
    } else {
      /* inside = the window's own box in the file's CRS lies within the file; what was served is then
         the whole window, and otherwise the part of it the piece that WAS read covers */
      inside = wantBox[0] >= fileBox[0] && wantBox[1] >= fileBox[1] && wantBox[2] <= fileBox[2] && wantBox[3] <= fileBox[3];
      served = inside ? [b[0], b[1], b[2], b[3]] : [Math.max(b[0], regionDeg[0]), Math.max(b[1], regionDeg[1]), Math.min(b[2], regionDeg[2]), Math.min(b[3], regionDeg[3])];
    }
    const reasons = [];
    if (!inside) reasons.push('window-extends-past-the-file');
    if (!pick.meets) reasons.push('file-coarser-than-asked');
    if (uncoveredCorrection) reasons.push('vertical-grid-has-uncovered-native-samples');
    const coverage = {
      completeness: reasons.length ? 'partial' : 'all',
      reason: reasons.length ? reasons.join(',') : 'window-fully-inside-the-file-at-the-resolution-asked',
      requested: [b[0], b[1], b[2], b[3]], served: served,
      count: validCells,
      asOf: null,
      validity: { internalMask: lv.grid.internalMask === true, validCells,
        missingCells: validCells == null ? null : q.width * q.height - validCells, requestedCells: q.width * q.height },
      quality: counts ? { ...qualityEvidence, exclusion: counts.result() } : qualityEvidence,
      vertical: { ...rasterVerticalEvidence(metadata), basis: correction ? 'verified-grid-transformation' : 'file-geo-keys-or-band-metadata',
        ...(correction && { transformation: correction.evidence, uncoveredNativeSamples: uncoveredCorrection }) },
      quantity: { method: q.method ?? 'nearest', overviewUsed: pick.isOverview, fullResolutionRequired: fullResolution },
      ...(out.report?.memory && { memory: out.report.memory }),
      resolution: { pixelLng: pixelLng, pixelLat: pixelLat, width: q.width, height: q.height, nativeDx: pick.dx, nativeDy: pick.dy, requiredDx: wantDx, requiredDy: wantDy, evaluated: wgs ? 'constant-grid' : 'projected-window-sample', nativeUnit: wgs ? 'degree' : 'crs-unit', level: pick.level, isOverview: pick.isOverview, meets: pick.meets },
    };
    return {
      ok: true, raster: rasters ? rasters[0] : out.grid, rasters: rasters || undefined, band: meta, coverage,
      source: { url: u.url, derivedFrom: u.derivedFrom || null, level: pick.level, etag: g.source?.etag ?? null, requests: g.source && typeof g.source.requests === 'function' ? g.source.requests() : null, fileWidth: g.width, fileHeight: g.height, fileBounds: fileBox, fileBoundsCrs: String(g.crs), crs: String(g.crs),
        ...(g.verticalReference && { verticalReference: g.verticalReference, verticalTransform: correction?.evidence ?? 'none' }),
        ...(g.time && { fileTime: g.time }),
        ...(g.fileProvenance && Object.keys(g.fileProvenance).length && { fileProvenance: g.fileProvenance }) },
    };
  }

  return { readWindow, checkUrl };
}
