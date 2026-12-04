/* ============================================================================
 *  IntMap · PACKED GEOMETRY  (gis-scale)
 * ----------------------------------------------------------------------------
 *  A GeoJSON polygon held as nested JS arrays costs about 108 bytes per position on the heap (MEASURED,
 *  scripts/gis-scale-bench.mjs, 2026-11-19: 100,000 buffered points = 65 positions each = +716 MB). The same
 *  position in a Float64Array is 16 bytes, it is NOT part of the garbage-collected object graph, and it moves
 *  between threads by transfer instead of by structured clone. That is the only reason this file exists: it
 *  lets a result that is thousands of times its input be held — or handed on — without the heap being the wall.
 *
 *  ⚠ IT IS A CODEC, NOT AN OPTIMISATION OF THE ANSWER. unpack(pack(g)) is the same GeoJSON, number for number
 *  (a Float64Array stores the double it was given, -0 and all). A geometry this codec does not know how to lay
 *  out flat — a GeometryCollection, a position with a third coordinate, a non-numeric coordinate — is kept
 *  AS IT IS in `odd` and handed back unchanged, so the codec never has a reason to refuse and never has a way
 *  to change an answer.
 *  ⚠ NOTHING HERE DECIDES ANYTHING ABOUT A SHAPE: no area, no validity, no clipping.
 *
 *  packed = {
 *    n,                      features in the block
 *    type:  Uint8Array(n),   0 none · 1 Point · 2 MultiPoint · 3 LineString · 4 MultiLineString · 5 Polygon · 6 MultiPolygon · 255 kept whole (see odd)
 *    parts: Uint32Array,     per feature, then per part, then per ring: a count (see `walk`)
 *    xy:    Float64Array,    every position, x then y
 *    odd:   {i: geometry}    the features this codec left alone
 *  }
 * ==========================================================================*/

import { intersectBox, splitBox } from './gis-catalog-search.js';

const T = { Point: 1, MultiPoint: 2, LineString: 3, MultiLineString: 4, Polygon: 5, MultiPolygon: 6 };
const NAME = [null, 'Point', 'MultiPoint', 'LineString', 'MultiLineString', 'Polygon', 'MultiPolygon'];

function isPos(p) { return Array.isArray(p) && p.length === 2 && typeof p[0] === 'number' && typeof p[1] === 'number'; }
function ringOk(r) { if (!Array.isArray(r)) return false; for (let i = 0; i < r.length; i++) if (!isPos(r[i])) return false; return true; }
function polyOk(p) { if (!Array.isArray(p)) return false; for (let i = 0; i < p.length; i++) if (!ringOk(p[i])) return false; return true; }

/* → the code of a geometry this codec lays out flat, or 255 */
function kindOf(g) {
  if (!g || typeof g !== 'object') return 0;
  const t = T[g.type], c = g.coordinates;
  if (!t || !Array.isArray(c)) return 255;
  if (t === 1) return isPos(c) ? 1 : 255;
  if (t === 2 || t === 3) return ringOk(c) ? t : 255;
  if (t === 4 || t === 5) return polyOk(c) ? t : 255;
  for (let i = 0; i < c.length; i++) if (!polyOk(c[i])) return 255;
  return 6;
}

/* every count and every position, two passes: the first sizes the two arrays, the second fills them */
export function pack(geometries) {
  const n = geometries.length;
  const type = new Uint8Array(n);
  let nParts = 0, nPos = 0;
  for (let i = 0; i < n; i++) {
    const g = geometries[i], k = kindOf(g);
    type[i] = k;
    if (k === 0 || k === 255) continue;
    const c = g.coordinates;
    if (k === 1) { nPos += 1; continue; }
    if (k === 2 || k === 3) { nParts += 1; nPos += c.length; continue; }
    if (k === 4 || k === 5) { nParts += 1 + c.length; for (const r of c) nPos += r.length; continue; }
    nParts += 1; for (const p of c) { nParts += 1 + p.length; for (const r of p) nPos += r.length; }
  }
  const parts = new Uint32Array(nParts), xy = new Float64Array(nPos * 2);
  let a = 0, b = 0, odd = null;
  for (let i = 0; i < n; i++) {
    const k = type[i];
    if (k === 255) { (odd || (odd = {}))[i] = geometries[i]; continue; }
    if (k === 0) continue;
    const c = geometries[i].coordinates;
    if (k === 1) { xy[b++] = c[0]; xy[b++] = c[1]; continue; }
    const ring = (r) => { for (let j = 0; j < r.length; j++) { xy[b++] = r[j][0]; xy[b++] = r[j][1]; } };
    if (k === 2 || k === 3) { parts[a++] = c.length; ring(c); continue; }
    if (k === 4 || k === 5) { parts[a++] = c.length; for (const r of c) { parts[a++] = r.length; ring(r); } continue; }
    parts[a++] = c.length;
    for (const p of c) { parts[a++] = p.length; for (const r of p) { parts[a++] = r.length; ring(r); } }
  }
  return { n, type, parts, xy, odd };
}

const emptyExtent = () => ({ w: Infinity, s: Infinity, e: -Infinity, n: -Infinity });
function include(extent, x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  if (x < extent.w) extent.w = x;
  if (x > extent.e) extent.e = x;
  if (y < extent.s) extent.s = y;
  if (y > extent.n) extent.n = y;
}
function mergeExtent(a, b) {
  if (!b) return;
  include(a, b.w, b.s);
  include(a, b.e, b.n);
}
function longitudeExtent(extent, edges) {
  if (extent.w > extent.e) return null;
  // Keep both interpretations of a long edge, as renderer projections can differ at the seam.
  if (extent.w < -180 || extent.e > 180 || (edges && extent.e - extent.w > 180)) {
    extent.w = -180;
    extent.e = 180;
  }
  return extent;
}
function oddExtent(g, extent) {
  let count = 0;
  function positions(a) {
    if (!Array.isArray(a)) return;
    if (typeof a[0] === 'number') { include(extent, a[0], a[1]); count++; }
    else for (const p of a) positions(p);
  }
  function walk(shape) {
    if (shape?.type === 'GeometryCollection') for (const part of shape.geometries || []) walk(part);
    else positions(shape?.coordinates);
  }
  walk(g);
  return count;
}
function xyExtent(xy, from, to) {
  const extent = emptyExtent();
  for (let j = from; j < to; j += 2) include(extent, xy[j], xy[j + 1]);
  return extent;
}
function indexRows(packed) {
  const scan = reader(packed), extent = emptyExtent();
  const west = new Float64Array(packed.n), east = new Float64Array(packed.n);
  const south = new Float64Array(packed.n), north = new Float64Array(packed.n);
  const part = new Uint32Array(packed.n), coordinate = new Uint32Array(packed.n);
  const positions = new Uint32Array(packed.n);
  const order = new Uint32Array(packed.n);
  let n = 0;
  for (let i = 0; i < packed.n; i++) {
    part[i] = scan.partOffset;
    coordinate[i] = scan.coordinateOffset;
    const row = scan.measure();
    positions[i] = row?.positions ?? 0;
    if (!row?.extent) continue;
    const { w, s, e, n: top } = row.extent;
    west[i] = w; south[i] = s; east[i] = e; north[i] = top;
    mergeExtent(extent, row.extent);
    order[n++] = i;
  }
  const sorted = order.subarray(0, n).sort((a, b) => west[a] - west[b]);
  return { west, south, east, north, part, coordinate, positions, sorted, extent: longitudeExtent(extent, false) };
}
function visibleRows(index, windows) {
  const selected = new Set();
  for (const window of windows) {
    // Preserve the +/-180 alias used by touchesView for the renderer's seam.
    const maxWest = window.w === -180 ? 180 : window.e;
    for (const row of index.sorted) {
      const w = index.west[row];
      if (w > maxWest) break;
      if (touchesView({ w, s: index.south[row], e: index.east[row], n: index.north[row] }, [window])) selected.add(row);
    }
  }
  return [...selected].sort((a, b) => a - b);
}
function touchesView(extent, windows) {
  return !!extent && windows.some(w => intersectBox(w, extent) ||
    (w.s <= extent.n && w.n >= extent.s &&
      ((w.w === -180 && extent.e === 180) || (w.e === 180 && extent.w === -180))));
}

/* → an unpacker: next() returns the next feature's geometry, in the order they were packed. Sequential on
   purpose — a block is read once, front to back, and a sequential reader needs no per-feature index. */
export function reader(packed) {
  const { type, parts, xy, odd } = packed;
  let i = 0, a = 0, b = 0;
  const ring = (len) => { const r = new Array(len); for (let j = 0; j < len; j++) { r[j] = [xy[b], xy[b + 1]]; b += 2; } return r; };
  function skip(n) {
    const stop = Math.min(packed.n, i + n);
    while (i < stop) {
      const k = type[i++];
      if (!k || k === 255) continue;
      if (k === 1) { b += 2; continue; }
      if (k === 2 || k === 3) { b += 2 * parts[a++]; continue; }
      const polygons = k === 6 ? parts[a++] : 1;
      for (let p = 0; p < polygons; p++) {
        const rings = parts[a++];
        for (let j = 0; j < rings; j++) b += 2 * parts[a++];
      }
    }
  }
  return {
    get done() { return i >= packed.n; },
    seek(row, part, coordinate) { i = row; a = part; b = coordinate; },
    get partOffset() { return a; },
    get coordinateOffset() { return b; },
    skip,
    measure() {
      const at = i, k = type[at], from = b;
      skip(1);
      if (!k) return null;
      if (k === 255) {
        const extent = emptyExtent();
        const positions = oddExtent(odd[at], extent);
        return { extent: longitudeExtent(extent, odd[at]?.type !== 'Point' && odd[at]?.type !== 'MultiPoint'), positions };
      }
      return { extent: longitudeExtent(xyExtent(xy, from, b), k >= T.LineString), positions: (b - from) / 2 };
    },
    next() {
      const k = type[i], at = i++;
      if (k === 0) return null;
      if (k === 255) return odd[at];
      if (k === 1) { const p = [xy[b], xy[b + 1]]; b += 2; return { type: 'Point', coordinates: p }; }
      if (k === 2 || k === 3) return { type: NAME[k], coordinates: ring(parts[a++]) };
      if (k === 4 || k === 5) { const m = parts[a++], rs = new Array(m); for (let j = 0; j < m; j++) rs[j] = ring(parts[a++]); return { type: NAME[k], coordinates: rs }; }
      const m = parts[a++], ps = new Array(m);
      for (let j = 0; j < m; j++) { const q = parts[a++], rs = new Array(q); for (let h = 0; h < q; h++) rs[h] = ring(parts[a++]); ps[j] = rs; }
      return { type: 'MultiPolygon', coordinates: ps };
    },
  };
}

export function unpackAll(packed) { const r = reader(packed), out = new Array(packed.n); for (let i = 0; i < packed.n; i++) out[i] = r.next(); return out; }

function rowRange(index, row, nParts, nXy) {
  return [
    index.part[row], index.part[row + 1] ?? nParts,
    index.coordinate[row], index.coordinate[row + 1] ?? nXy,
  ];
}

function selectPacked(packed, rows, index) {
  const type = new Uint8Array(rows.length);
  const ranges = Array.from(rows, row => rowRange(index, row, packed.parts.length, packed.xy.length));
  let nParts = 0, nCoordinates = 0, odd = null;
  for (const [fromPart, toPart, fromCoordinate, toCoordinate] of ranges) {
    nParts += toPart - fromPart;
    nCoordinates += toCoordinate - fromCoordinate;
  }
  const parts = new Uint32Array(nParts), xy = new Float64Array(nCoordinates);
  let part = 0, coordinate = 0;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const [fromPart, toPart, fromCoordinate, toCoordinate] = ranges[i];
    const p = packed.parts.subarray(fromPart, toPart), span = packed.xy.subarray(fromCoordinate, toCoordinate);
    parts.set(p, part); xy.set(span, coordinate);
    part += p.length; coordinate += span.length;
    type[i] = packed.type[row];
    if (type[i] === 255) (odd ||= {})[i] = packed.odd[row];
  }
  return { n: rows.length, type, parts, xy, odd };
}

const SPILL_PAGE_BYTES = 2 * 1024 * 1024;
const SPILL_PAGE_ROWS = 4096;

function spreadBits(value) {
  let x = value & 65535;
  x = (x | (x << 8)) & 0x00ff00ff;
  x = (x | (x << 4)) & 0x0f0f0f0f;
  x = (x | (x << 2)) & 0x33333333;
  return (x | (x << 1)) & 0x55555555;
}

function spatialPages(c) {
  if (c.n <= SPILL_PAGE_ROWS && c.bytes <= SPILL_PAGE_BYTES) return null;
  const { rowIndex: index, packed } = c;
  const key = new Uint32Array(c.n).fill(0xffffffff);
  const coordinate = (low, high, min, max) => Math.floor(65535 * (Math.max(min, Math.min(max, (low + high) / 2)) - min) / (max - min));
  for (const row of index.sorted) {
    const x = coordinate(index.west[row], index.east[row], -180, 180);
    const y = coordinate(index.south[row], index.north[row], -90, 90);
    key[row] = spreadBits(x) | (spreadBits(y) << 1);
  }
  const rows = Uint32Array.from(packed.type, (_, row) => row).sort((a, b) => key[a] - key[b]);
  const pages = [];
  let start = 0, bytes = 0;
  for (let i = 0; i < rows.length; i++) {
    const [p, q, x, y] = rowRange(index, rows[i], c.nParts, c.nXy);
    const weight = (q - p) * 4 + (y - x) * 8 + 1;
    if (i > start && (i - start >= SPILL_PAGE_ROWS || bytes + weight > SPILL_PAGE_BYTES)) {
      pages.push(rows.subarray(start, i));
      start = i; bytes = 0;
    }
    bytes += weight;
  }
  if (start < rows.length) pages.push(rows.subarray(start));
  return pages.length > 1 ? pages : null;
}

/* the geometry type of feature i without unpacking it — what a registry needs to say `geometryType` */
export function typeOf(packed, i) {
  const k = packed.type[i];
  if (k === 0) return null;
  if (k === 255) return (packed.odd[i] && packed.odd[i].type) || null;
  return NAME[k];
}

/* the buffers to hand to postMessage's transfer list */
export function transferables(packed) { return [packed.type.buffer, packed.parts.buffer, packed.xy.buffer]; }

/* ══ SHELLS HELD BY COLUMN ════════════════════════════════════════════════════════════════════════
   MEASURED (scripts/gis-scale-bench.mjs --worker --spill, node 24, 2026-11-20): with every position spilled, 1,000,000 rows
   still held +550 MB of heap — the rows themselves, one {type, properties:{…}, geometry:null} object graph per feature
   (≈550 B each for four properties). The same rows as columns are a Float64Array per numeric property and one pointer per
   string (the strings are the ones the rows already shared), so a chunk's shells are held that way when they can be.
   ⚠ IT IS A CODEC, LIKE pack(): expandShells(compactShells(x)) is x — the same keys in the same order, the same values
   (-0, NaN and Infinity included, which JSON would not keep). A chunk it cannot lay out that way — rows whose keys differ,
   a property that is an object or an array, a geometry still on the shell — is NOT compacted and is held as rows, exactly as
   before, so the codec never has a reason to refuse and never a way to change a row. */
function isPlain(o) { return o !== null && typeof o === 'object' && !Array.isArray(o) && (Object.getPrototypeOf(o) === Object.prototype || Object.getPrototypeOf(o) === null); }
function isPrim(v) { return v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'; }
function sameKeys(a, b) { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; }
export function compactShells(shells) {
  const n = shells.length;
  if (!n) return null;
  const s0 = shells[0];
  if (!isPlain(s0)) return null;
  const top = Object.keys(s0);
  const propsAsColumns = isPlain(s0.properties);
  /* ⚠ THE PROPERTY KEYS ARE THE UNION OF THE ROWS', in the order they first appear. A join leaves a matched row with the
     partner's columns and an unmatched one with its own only — the same keys in the same order, some of them absent — and
     that is the common case, so a column may be ABSENT on a row (a bitmap says so) and an absent key is not written back. A row whose keys
     are in a different ORDER from the union is the one thing that cannot be laid out this way, and the chunk is held as rows. */
  const union = [], at = new Map();
  if (propsAsColumns) {
    for (let i = 0; i < n; i++) {
      const sh = shells[i];
      if (!isPlain(sh) || !isPlain(sh.properties)) return null;
      for (const q of Object.keys(sh.properties)) if (!at.has(q)) { at.set(q, union.length); union.push(q); }
    }
  }
  const cols = [];
  for (const k of top) {
    if (k === 'geometry') { if (s0.geometry !== null) return null; continue; }
    if (k === 'properties' && propsAsColumns) { for (const q of union) cols.push({ top: k, prop: q, vals: new Array(n), present: null }); continue; }
    if (!isPrim(s0[k])) return null;
    cols.push({ top: k, prop: null, vals: new Array(n), present: null });
  }
  /* ⚠ A ROW MAY WRITE THE SAME TOP-LEVEL KEYS IN ANOTHER ORDER (a join writes a matched row {type, geometry, properties} and hands an unmatched one on as it came, {type, properties, geometry}). The orders are kept as variants and each row says which it was, so it reads back with its keys where it had them. */
  const topSet = new Set(top), variants = [top], vkey = new Map([[top.join('\u0000'), 0]]);
  let vid = null;
  for (let i = 0; i < n; i++) {
    const sh = shells[i];
    if (!isPlain(sh)) return null;
    const ks = Object.keys(sh), kj = ks.join('\u0000');
    let vi = vkey.get(kj);
    if (vi === undefined) {
      if (ks.length !== top.length || variants.length >= 255) return null;
      for (const k of ks) if (!topSet.has(k)) return null;
      vi = variants.length; variants.push(ks); vkey.set(kj, vi);
    }
    if (vi) (vid || (vid = new Uint8Array(n)))[i] = vi;
    if (sh.geometry !== null && 'geometry' in sh) return null;
    let c = 0;
    for (const k of top) {
      if (k === 'geometry') continue;
      if (k === 'properties' && propsAsColumns) {
        const pr = sh.properties, ks = Object.keys(pr);
        let last = -1;
        for (const q of ks) { const j = at.get(q); if (j <= last) return null; last = j; }   /* an order the union does not have */
        const base = c;
        for (const q of ks) { const v = pr[q]; if (!isPrim(v)) return null; cols[base + at.get(q)].vals[i] = v; }
        if (ks.length !== union.length) {
          const here = new Set(ks);
          for (let j = 0; j < union.length; j++) if (!here.has(union[j])) { const col = cols[base + j]; (col.present || (col.present = new Uint8Array(n).fill(1)))[i] = 0; }
        }
        c += union.length;
        continue;
      }
      const v = sh[k]; if (!isPrim(v)) return null; cols[c++].vals[i] = v;
    }
  }
  for (const c of cols) {
    const v = c.vals, pr = c.present;
    let same = !pr, nums = true;
    for (let i = 0; i < n; i++) {
      if (pr && !pr[i]) continue;
      if (same && !Object.is(v[i], v[0])) same = false;
      if (typeof v[i] !== 'number') nums = false;
      if (!same && !nums) break;
    }
    if (same) { c.kind = 'const'; c.value = v[0]; c.vals = null; }
    else if (nums) { const f = new Float64Array(n); for (let i = 0; i < n; i++) if (!pr || pr[i]) f[i] = v[i]; c.kind = 'f64'; c.vals = f; }
    else c.kind = 'arr';
  }
  return { n: n, top: top, variants: vid ? variants : null, vid: vid, pk: propsAsColumns ? union : null, cols: cols };
}
export function expandShells(cm, from = 0, end = cm.n) {
  const out = new Array(end - from);
  for (let i = from; i < end; i++) {
    const sh = {}, pr = cm.pk ? {} : null;
    /* each key's first column, found once: the row's own key order (a variant) is then free to differ from the columns' */
    const start = cm.start || (cm.start = (() => { const m = new Map(); let c = 0; for (const k of cm.top) { if (k === 'geometry') continue; m.set(k, c); c += (k === 'properties' && cm.pk) ? cm.pk.length : 1; } return m; })());
    for (const k of (cm.vid ? cm.variants[cm.vid[i]] : cm.top)) {
      if (k === 'geometry') { sh.geometry = null; continue; }
      let c = start.get(k);
      if (k === 'properties' && cm.pk) {
        for (let q = 0; q < cm.pk.length; q++) { const col = cm.cols[c++]; if (col.present && !col.present[i]) continue; pr[col.prop] = col.kind === 'const' ? col.value : col.vals[i]; }
        sh.properties = pr; continue;
      }
      const col = cm.cols[c]; sh[k] = col.kind === 'const' ? col.value : col.vals[i];
    }
    out[i - from] = sh;
  }
  return out;
}
/* bytes the columns hold (an array of mixed cells counted as pointers) — what the registry and the bench report as the shells' weight */
function shellBytes(cm) { let b = 0; for (const c of cm.cols) b += c.kind === 'f64' ? c.vals.byteLength : c.kind === 'arr' ? c.vals.length * 8 : 8; return b; }

/* ══ THE CHUNK STORE ═════════════════════════════════════════════════════════════════════════════
   A result that does not fit the heap as GeoJSON is held as chunks in the order its input arrived. A chunk is
   the feature SHELLS (everything but the geometry — properties, id, whatever the op wrote) and the geometries
   packed flat. Reading chunk i hands the features back whole, and only that chunk is ever a JS object graph.
   ⚠ ORDER IS THE INPUT'S: chunks are added in input order, so reading them front to back is the same sequence a
   single array would have held (the property every comparison against the in-memory path depends on). */
export function makeChunkStore() {
  const chunks = [];
  const openedBackends = new Set();
  let count = 0, positions = 0, bytes = 0, resident = 0, cursor = 0, spilled = 0, shellsCompacted = 0;
  let spillError = null, backend, opening, settling, disposing, largestChunk = 0;
  const owner = 'owner-' + (globalThis.crypto?.randomUUID?.() || (Date.now().toString(36) + Math.random().toString(36).slice(2)));
  function append(shells, packed, nParts, nXy, readSaved = null, extent) {
    if (spillError) throw spillError;
    if (disposing) throw new Error('chunk-store-disposed');
    const b = packed.type.byteLength + nParts * Uint32Array.BYTES_PER_ELEMENT + nXy * Float64Array.BYTES_PER_ELEMENT;
    const cm = compactShells(shells);
    const rowIndex = packed.xy ? indexRows(packed) : null;
    chunks.push({ shells: cm ? null : shells, cshells: cm, nShells: shells.length, firstRow: count, packed, key: null,
      bytes: b, n: packed.n, nParts, nXy, readSaved, rowIndex, extent: rowIndex ? rowIndex.extent : extent });
    if (cm) shellsCompacted++;
    const rowPositions = rowIndex?.positions.reduce((total, n) => total + n, 0)
      ?? nXy / 2 + Object.values(packed.odd || {}).reduce((total, geometry) => total + oddExtent(geometry, emptyExtent()), 0);
    if (isFinite(rowPositions)) largestChunk = Math.max(largestChunk, rowPositions);
    count += shells.length; positions += rowPositions; bytes += b;
    if (readSaved) spilled++; else resident += b;
    return chunks.length - 1;
  }
  function add(shells, packed) {
    return append(shells, packed, packed.parts.length, packed.xy.length);
  }
  /* Recovery reads the same packed form as spill. Chunks that were already on disk keep a read-only
     reference to the committed copy; disposing this registry must not delete another answer's data. */
  function restoreChunk({ shells, type, odd, nParts, nXy, extent }, body) {
    const packed = { n: shells.length, type: Uint8Array.from(type), odd, parts: null, xy: null };
    const onDisk = typeof body === 'function';
    const geometry = onDisk ? packed : decodeBody(body, { n: packed.n, nParts, nXy, packed });
    return append(shells, geometry, nParts, nXy, onDisk ? body : null,
      onDisk && (extent === null || extent && [extent.w, extent.s, extent.e, extent.n].every(Number.isFinite)) ? extent : undefined);
  }
  async function checkpointChunk(i) {
    const c = chunks[i];
    const { nParts, nXy, packed } = c;
    const body = packed.xy ? encodeBody(packed) : c.pages ? encodeBody(await packedAt(i)) : await spilledBody(c, i);
    if (!packed.xy) {
      const verified = decodeBody(body, c);
      if (c.extent === undefined) c.extent = indexRows(verified).extent;
    }
    return { shells: shellsOf(c), type: Array.from(packed.type), odd: packed.odd, nParts, nXy, extent: c.extent, resident: !!packed.xy, body };
  }
  /* ══ SPILL — the coordinates leave the heap, the rows do not ════════════════════════════════════════
     MEASURED (scripts/gis-scale-bench.mjs --worker, 2026-11-19): 1,000,000 buffered points are 65 M positions =
     1.04 GB of Float64Array that stay in memory for as long as the result is held; a tab's budget is about 1.5 GiB
     (js/gis-worker.js). The positions are what is big (16 B each); the rows (properties + the type byte) are
     rows × a few hundred bytes. So when more than limits().residentBytes of positions are held, the OLDEST
     chunks' positions (parts + xy) are written to a backend (OPFS, else IndexedDB) and dropped; the shell, the
     per-feature type byte and any `odd` geometry stay, so stubs() / typeOf / count / withGeometry are exact without
     reading anything back. A chunk is read back whole, one at a time (chunkAsync), never the result.
     ⚠ SPILLING NEVER CHANGES AN ANSWER: the bytes written are the bytes read (a Float64Array round trip is exact),
     and every consumer reads chunks in the same order. If a new write is refused, the remaining chunks stay in memory
     and the refusal is named in `spillError`. Already spilled chunks remain readable and can still be removed. */
  async function spill(final) {
    const L = limits();
    const setSpillError = cause => {
      spillError = Object.assign(new Error('chunk-spill-failed', { cause }), {
        why: 'chunk-spill-failed',
        detail: { reason: cause?.name === 'Error' ? cause.message : cause?.name || 'storage-unavailable',
          residentBytes: resident, budgetBytes: L.residentBytes, chunksWritten: spilled },
      });
      throw spillError;
    };
    let be;
    try {
      be = backend || await (opening ||= Promise.resolve(L.backend || pickBackend())
        .then(value => value?.openOwner ? value.openOwner(owner) : value)
        .then(value => {
          backend = value;
          if (value) openedBackends.add(value);
          return value;
        }));
    } catch (error) { setSpillError(error); }
    if (!be) setSpillError();
    // Keep the newest chunk while input is arriving. A restored store can
    // enforce its resident limit after the last part, even with one chunk.
    while (!disposing && resident > L.residentBytes && cursor < chunks.length - Number(!final)) {
      const c = chunks[cursor];
      if (!c.packed.xy) { cursor++; continue; }
      const key = owner + '-' + cursor;
      try { await writeChunk(c, be, key); }
      catch (error) {
        // A live OPFS owner keeps its already written pages. Switch only after
        // the current chunk has committed to the independent fallback.
        if (L.backend || be.name !== 'opfs') setSpillError(error);
        try {
          const alternative = await pickIdb();
          if (!alternative) throw error;
          await writeChunk(c, alternative, key);
          be = backend = alternative;
          openedBackends.add(alternative);
        } catch (fallbackError) { setSpillError(fallbackError); }
      }
      c.backend = be;
      cursor++;
      resident -= c.bytes; spilled++;
      c.packed = { n: c.packed.n, type: c.packed.type, parts: null, xy: null, odd: c.packed.odd };
    }
  }
  async function writeChunk(c, be, key) {
    const rowsByPage = spatialPages(c);
    const written = [];
    const write = async (partKey, body) => {
      written.push(partKey);
      await be.put(partKey, encodeBody(body));
    };
    try {
      if (!rowsByPage) {
        await write(key, c.packed);
        c.key = key;
        return;
      }
      const pages = [], pageOf = new Uint32Array(c.n);
      for (const rows of rowsByPage) {
        const packed = selectPacked(c.packed, rows, c.rowIndex);
        const pageKey = key + '-' + pages.length;
        for (const row of rows) pageOf[row] = pages.length;
        await write(pageKey, packed);
        const part = new Uint32Array(rows.length), coordinate = new Uint32Array(rows.length);
        const scan = reader(packed);
        for (let j = 0; j < rows.length; j++) {
          part[j] = scan.partOffset; coordinate[j] = scan.coordinateOffset;
          scan.skip(1);
        }
        pages.push({ rows, part, coordinate, key: pageKey, n: packed.n, nParts: packed.parts.length,
          nXy: packed.xy.length, packed: { type: packed.type, odd: packed.odd } });
      }
      c.pageOf = pageOf;
      c.pages = pages;
    } catch (error) {
      await Promise.allSettled(written.map(partKey => be.del(partKey)));
      throw error;
    }
  }

  async function readPage(c, page, chunk) {
    const body = await c.backend.get(page.key);
    if (!body) throw Object.assign(new Error('chunk-lost'), { why: 'chunk-lost', detail: { chunk, key: page.key } });
    return decodeBody(body, page);
  }

  function settle({ final = false } = {}) {
    if (spillError) return Promise.reject(spillError);
    if (!disposing && resident > limits().residentBytes && cursor < chunks.length - Number(!final)) {
      if (settling) return final ? settling.then(() => settle({ final })) : settling;
      settling = spill(final).finally(() => { settling = null; });
      return settling;
    }
  }
  function resume() {
    if (spillError && !backend) {
      opening = null;
      PICKED = null;
    }
    spillError = null;
    return settle();
  }

  async function spilledBody(c, i) {
    const raw = await (c.readSaved ? c.readSaved() : c.backend?.get(c.key));
    if (!raw) { const e = new Error('chunk-lost'); e.why = 'chunk-lost'; e.detail = { chunk: i, key: c.key }; throw e; }
    return raw;
  }
  async function packedAt(i) {
    const c = chunks[i]; if (!c) return null;
    if (c.packed.xy) return c.packed;
    if (!c.pages) return decodeBody(await spilledBody(c, i), c);
    const parts = new Uint32Array(c.nParts), xy = new Float64Array(c.nXy);
    for (const page of c.pages) {
      const packed = await readPage(c, page, i);
      const scan = reader(packed);
      for (const row of page.rows) {
        const part = scan.partOffset, coordinate = scan.coordinateOffset;
        scan.skip(1);
        parts.set(packed.parts.subarray(part, scan.partOffset), c.rowIndex.part[row]);
        xy.set(packed.xy.subarray(coordinate, scan.coordinateOffset), c.rowIndex.coordinate[row]);
      }
    }
    return { ...c.packed, parts, xy };
  }
  async function chunkAsync(i) {
    const packed = await packedAt(i);
    return packed ? build(chunks[i], packed) : null;
  }
  async function readWindow(box, signal, fitGeometry) {
    const windows = splitBox(box), features = [], rowIds = [], simplified = [];
    const L = limits(), max = Math.min(L.materializeMaxPositions, L.mapGroupPositions);
    let positions = 0, chunksRead = 0, pagesRead = 0, bytesRead = 0, complete = true, extent = emptyExtent(), last = Date.now();
    for (let i = 0; i < chunks.length; i++) {
      signal?.throwIfAborted();
      const c = chunks[i];
      let packed;
      if (c.extent === undefined) {
        // Older checkpoints have no extent in their chunk header. Measure it the first time.
        packed = await packedAt(i);
        chunksRead++;
        if (!c.packed.xy) bytesRead += packed.parts.buffer.byteLength;
        signal?.throwIfAborted();
        c.rowIndex = indexRows(packed);
        c.extent = c.rowIndex.extent;
      }
      mergeExtent(extent, c.extent);
      if (!touchesView(c.extent, windows)) continue;
      if (!c.rowIndex) {
        if (!packed) {
          packed = await packedAt(i);
          chunksRead++;
          if (!c.packed.xy) bytesRead += packed.parts.buffer.byteLength;
        }
        signal?.throwIfAborted();
        c.rowIndex = indexRows(packed);
      }
      const index = c.rowIndex;
      let read;
      const pageRows = new Map();
      for (const row of visibleRows(index, windows)) {
        const page = c.pageOf ? c.pageOf[row] : -1;
        if (!pageRows.has(page)) pageRows.set(page, []);
        pageRows.get(page).push(row);
      }
      const firstResult = features.length, pagesBefore = pagesRead;
      for (const [page, candidates] of pageRows) {
        let pageIndex, localRows;
        if (page !== -1) {
          const pageSpec = c.pages[page];
          let local = 0;
          localRows = new Map(Array.from(pageSpec.rows, row => [row, local++]));
          read = null;
        }
        for (const j of candidates) {
          if (Date.now() - last >= 16) { await new Promise(resolve => setTimeout(resolve, 0)); last = Date.now(); signal?.throwIfAborted(); }
          let n = index.positions[j];
          const needsLOD = n > max;
          if (positions + n > max && (!fitGeometry || !needsLOD || positions === max)) { complete = false; continue; }
          if (!read) {
            if (page !== -1) {
              const pageBody = await readPage(c, c.pages[page], i);
              pagesRead++;
              bytesRead += pageBody.parts.buffer.byteLength;
              pageIndex = c.pages[page];
              read = reader(pageBody);
            } else {
              if (!packed) {
                packed = await packedAt(i);
                chunksRead++;
                bytesRead += packed.parts.buffer.byteLength;
              }
              read = reader(packed);
            }
            signal?.throwIfAborted();
          }
          const line = localRows?.get(j) ?? j, offsets = pageIndex || index;
          read.seek(line, offsets.part[line], offsets.coordinate[line]);
          let geometry = read.next();
          if (needsLOD) {
            const reduced = await fitGeometry(geometry, windows, n, max - positions);
            signal?.throwIfAborted();
            if (!reduced?.ok) { complete = false; continue; }
            if (!reduced.geometry) continue;
            geometry = reduced.geometry;
            n = oddExtent(geometry, emptyExtent());
            if (positions + n > max) { complete = false; continue; }
          }
          const shell = c.cshells ? expandShells(c.cshells, j, j + 1)[0] : c.shells[j];
          if (!shell || typeof shell !== 'object' || !('geometry' in shell)) continue;
          features.push({ ...shell, geometry });
          rowIds.push(c.firstRow + j);
          if (needsLOD) simplified.push(c.firstRow + j);
          positions += n;
        }
      }
      if (pagesRead !== pagesBefore) chunksRead++;
      if (c.pages && features.length > firstResult + 1) {
        const ordered = features.slice(firstResult).map((feature, j) => [rowIds[firstResult + j], feature]).sort((a, b) => a[0] - b[0]);
        for (let j = 0; j < ordered.length; j++) [rowIds[firstResult + j], features[firstResult + j]] = ordered[j];
      }
    }
    signal?.throwIfAborted();
    if (simplified.length > 1) simplified.sort((a, b) => a - b);
    return { features, rowIds, simplified, positions, complete, chunksRead, pagesRead, bytesRead, chunksTotal: chunks.length, extent: longitudeExtent(extent, false) };
  }
  async function mapValues(field, includeUnmapped, signal) {
    const values = [];
    let last = Date.now();
    for (const c of chunks) {
      signal?.throwIfAborted();
      const rows = shellsOf(c);
      for (let j = 0; j < rows.length; j++) {
        if (includeUnmapped || c.packed.type[j]) values.push(rows[j]?.properties?.[field]);
      }
      if (Date.now() - last >= 16) { await new Promise(resolve => setTimeout(resolve, 0)); last = Date.now(); }
    }
    signal?.throwIfAborted();
    return values;
  }
  async function geometryAt(index) {
    if (!Number.isInteger(index) || index < 0) return null;
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      if (index < c.nShells) {
        if (c.pages) {
          const page = c.pages[c.pageOf[index]];
          const rd = reader(await readPage(c, page, i));
          const row = page.rows.indexOf(index);
          rd.seek(row, page.part[row], page.coordinate[row]);
          return rd.next();
        }
        const rd = reader(await packedAt(i));
        if (c.rowIndex) rd.seek(index, c.rowIndex.part[index], c.rowIndex.coordinate[index]);
        else rd.skip(index);
        return rd.next();
      }
      index -= c.nShells;
    }
    return null;
  }
  function dispose() {
    disposing ||= (async () => {
      if (settling) await settling.catch(() => {});
      for (const c of chunks) {
        if (!c.backend || c.backend.closeOwner) continue;
        for (const partKey of c.pages?.map(page => page.key) || (c.key ? [c.key] : [])) {
          try { await c.backend.del(partKey); } catch (_) { }
        }
      }
      await Promise.allSettled(Array.from(openedBackends, store => store.closeOwner?.()));
      openedBackends.clear();
      chunks.length = 0;
      resident = 0; spilled = 0; count = 0; positions = 0; bytes = 0; shellsCompacted = 0;
    })();
    return disposing;
  }
  /* features whose geometry is still on them: the geometry leaves the shell and is packed */
  function addFeatures(features) {
    if (spillError) throw spillError;
    if (disposing) throw new Error('chunk-store-disposed');
    const shells = new Array(features.length), gs = new Array(features.length);
    for (let i = 0; i < features.length; i++) {
      const f = features[i];
      if (!f || typeof f !== 'object') { shells[i] = f; gs[i] = null; continue; }
      const s = {};
      for (const k of Object.keys(f)) s[k] = (k === 'geometry') ? null : f[k]; /* the key stays, in its place: a row reads back with its members in the order it was written */
      shells[i] = s; gs[i] = f.geometry || null;
    }
    return add(shells, pack(gs));
  }
  function chunk(i) {
    const c = chunks[i]; if (!c) return null;
    if (!c.packed.xy) { const e = new Error('chunk-spilled'); e.why = 'chunk-spilled'; e.detail = { chunk: i }; throw e; }
    return build(c, c.packed);
  }
  /* a chunk's rows, rebuilt from its columns when it was compacted */
  function shellsOf(c) { return c.cshells ? expandShells(c.cshells) : c.shells; }
  function build(c, packed) {
    const rd = reader(packed), shells = shellsOf(c), out = new Array(shells.length);
    for (let j = 0; j < out.length; j++) {
      const s = shells[j];
      if (!s || typeof s !== 'object') { out[j] = s; rd.next(); continue; }
      const g = rd.next();
      out[j] = ('geometry' in s) ? Object.assign({}, s, { geometry: g }) : Object.assign({}, s);
    }
    return out;
  }
  /* ══ ONLY WHAT IS ON SCREEN ═══════════════════════════════════════════════════════════════════════
     A table shows rows from..from+count and no coordinates. The rows live in the shells (held by column, never spilled), so
     the slice is built from the chunks that overlap it — a result of a million rows answers its first two hundred without
     reading one position back and without building the other 999,800.
     ⚠ THE ROWS HAVE NO GEOMETRY (`geometry: null` where the shell carried the key): this door says what the attributes are,
     not where anything is. A reader that needs the shape asks chunk()/chunkAsync(). */
  function attributeRows(from, n) {
    const out = [];
    let at = 0;
    const lo = Math.max(0, Math.floor(from) || 0), hi = lo + Math.max(0, Math.floor(n) || 0);
    for (const c of chunks) {
      const end = at + c.nShells;
      if (end > lo && at < hi) {
        const start = Math.max(lo, at) - at, stop = Math.min(hi, end) - at;
        const rows = c.cshells ? expandShells(c.cshells, start, stop) : c.shells.slice(start, stop);
        for (const row of rows) out.push(row);
      }
      at = end;
      if (at >= hi) break;
    }
    return out;
  }
  async function filterRows(keep, tick, continuation = {}) {
    const state = continuation.state || { store: makeChunkStore(), next: 0, rowsDone: 0 };
    const output = state.store;
    let complete = false;
    try {
      if (continuation.state) await output.resume();
      for (let i = state.next; i < chunks.length; i++) {
        const c = chunks[i], shells = shellsOf(c), selected = [], rows = [];
        for (let j = 0; j < shells.length; j++) {
          if (!(await tick())) return null;
          if (!keep(shells[j])) continue;
          rows.push(j);
          selected.push(shells[j]);
        }
        if (rows.length) {
          const packed = await packedAt(i);
          output.add(selected, rows.length === packed.n ? packed : selectPacked(packed, rows, c.rowIndex || indexRows(packed)));
        }
        state.next = i + 1;
        state.rowsDone += shells.length;
        await output.settle();
      }
      complete = true;
      return output;
    } catch (error) {
      if (error.why === 'chunk-spill-failed' && continuation.pause) {
        continuation.pause(error, state);
        complete = true;
      }
      throw error;
    } finally {
      if (!complete) await output.dispose();
    }
  }
  function* attributeChunks() {
    for (const c of chunks) yield shellsOf(c);
  }
  function changeAttributes(visit, indices) {
    const selected = indices ? Array.from(new Set(indices)).sort((a, b) => a - b) : null;
    let next = 0;
    for (const c of chunks) {
      const end = c.firstRow + c.nShells;
      if (selected && (next >= selected.length || selected[next] >= end)) continue;
      const rows = c.cshells ? shellsOf(c) : c.shells.slice();
      const change = row => {
        const original = rows[row];
        if (!original || typeof original !== 'object') return;
        const copy = { ...original, properties: { ...original.properties } };
        visit(copy, c.firstRow + row);
        rows[row] = copy;
      };
      if (selected) while (next < selected.length && selected[next] < end) change(selected[next++] - c.firstRow);
      else for (let row = 0; row < rows.length; row++) change(row);
      const columns = compactShells(rows);
      shellsCompacted += Number(!!columns) - Number(!!c.cshells);
      c.cshells = columns;
      c.shells = columns ? null : rows;
    }
  }
  function* positionCounts() {
    for (const c of chunks) {
      if (c.rowIndex) yield* c.rowIndex.positions;
      else for (let row = 0; row < c.n; row++) yield undefined;
    }
  }
  function geometrySummary() {
    const types = new Set();
    let withGeometry = 0;
    for (const { packed } of chunks) for (let i = 0; i < packed.n; i++) {
      const type = typeOf(packed, i);
      if (!type) continue;
      types.add(type);
      withGeometry++;
    }
    return { types: [...types], withGeometry };
  }
  /* Compatibility reader for callers that need the entire set of stubs.
     The registry measures each chunk without creating these rows. */
  /* what a registry measures a record by — type and properties, never the coordinates */
  function stubs() {
    const out = [];
    for (const c of chunks) { const shells = shellsOf(c); for (let j = 0; j < shells.length; j++) {
      const s = shells[j], t = typeOf(c.packed, j);
      out.push({ properties: (s && s.properties) || {}, geometry: t ? { type: t } : null });
    } }
    return out;
  }
  return {
    add, addFeatures, chunk, chunkAsync, geometryAt, stubs, settle, resume, dispose, attributeRows, attributeChunks, changeAttributes, positionCounts, geometrySummary, filterRows, checkpointChunk, restoreChunk, readWindow, mapValues,
    get chunkCount() { return chunks.length; },
    get spilledCount() { return spilled; },
    get largestChunk() { return largestChunk; },
    get indexBytes() {
      let n = 0;
      for (const c of chunks) {
        if (c.rowIndex) n += c.n * 48;
        if (c.pages) n += c.n * 17;
      }
      return n;
    },
    get residentBytes() { return resident; },
    get spillError() { return spillError?.detail.reason || null; },
    /* how many chunks hold their rows as columns, and the weight of those columns */
    get shellsCompacted() { return shellsCompacted; },
    get shellBytes() { let b = 0; for (const c of chunks) if (c.cshells) b += shellBytes(c.cshells); return b; },
    get spilled() { return spilled > 0; },
    get count() { return count; },
    get positions() { return positions; },
    get bytes() { return bytes; },
    /* asked of the store so the registry needs no import of this file (some loaders read a module as source text) */
    get materializeMax() { return limits().materializeMaxPositions; },
  };
}

/* The spilled body of one chunk: [u32 nParts][u32 nXy][parts][pad to 8][xy]. Little-endian typed-array views over the
   bytes, the same machine that wrote them reading them back (a backend is local storage, never a file that travels). */
function encodeBody(packed) {
  const np = packed.parts.length, nx = packed.xy.length;
  const partsAt = 8, xyAt = (partsAt + np * 4 + 7) & ~7;
  const buf = new ArrayBuffer(xyAt + nx * 8);
  const h = new Uint32Array(buf, 0, 2); h[0] = np; h[1] = nx;
  new Uint32Array(buf, partsAt, np).set(packed.parts);
  new Float64Array(buf, xyAt, nx).set(packed.xy);
  return buf;
}
function decodeBody(raw, c) {
  const buf = (raw instanceof ArrayBuffer) ? raw : (raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
  const h = buf.byteLength >= 8 ? new Uint32Array(buf, 0, 2) : [];
  const [np, nx] = h;
  const xyAt = (8 + np * 4 + 7) & ~7;
  if (np !== c.nParts || nx !== c.nXy || buf.byteLength !== xyAt + nx * 8) {
    const e = new Error('chunk-corrupt'); e.why = 'chunk-corrupt'; e.detail = { parts: np, xy: nx, expected: [c.nParts, c.nXy] }; throw e;
  }
  return { n: c.n, type: c.packed.type, parts: new Uint32Array(buf, 8, np), xy: new Float64Array(buf, xyAt, nx), odd: c.packed.odd };
}

/* ══ THE BACKENDS — OPFS, else IndexedDB, else none ════════════════════════════════════════════════════
   put(key, ArrayBuffer) / get(key) → ArrayBuffer | null / del(key). OPFS is the first choice (a file per chunk, no
   structured-clone copy of a gigabyte); IndexedDB is the fallback where OPFS has no writable handle on this thread
   (Safari's createWritable is worker-only). A backend that cannot write a byte answers null from pickBackend and the
   store refuses the next write at its configured limit. The OPFS sweep only removes directories whose
   exclusive owner lock it can acquire, so an open result survives regardless of its age. */
const SPILL_DIR = 'intmap-gis-spill';
export function memoryBackend() {
  const m = new Map();
  return { name: 'memory', size: () => m.size, keys: () => Array.from(m.keys()), put: async (k, b) => { m.set(k, b); }, get: async (k) => (m.has(k) ? m.get(k) : null), del: async (k) => { m.delete(k); } };
}
async function openSpillOwner(dir, locks, owner, lockName) {
  let finish;
  const held = new Promise(resolve => { finish = resolve; });
  let acquired, reject;
  const ready = new Promise((resolve, fail) => { acquired = resolve; reject = fail; });
  const locked = locks.request(lockName(owner), {}, async () => {
    const files = await dir.getDirectoryHandle(owner, { create: true });
    acquired(files);
    await held;
  }).catch(reject);
  const files = await ready;
  return {
    name: 'opfs',
    async put(key, body) {
      const handle = await files.getFileHandle(key, { create: true });
      const writer = await handle.createWritable();
      try { await writer.write(body); await writer.close(); }
      catch (error) { try { await writer.abort(); } catch (_) { } throw error; }
    },
    async get(key) {
      try { return await (await (await files.getFileHandle(key)).getFile()).arrayBuffer(); }
      catch (error) { if (error?.name === 'NotFoundError') return null; throw error; }
    },
    async del(key) {
      try { await files.removeEntry(key); }
      catch (error) { if (error?.name !== 'NotFoundError') throw error; }
    },
    async closeOwner() {
      try { await dir.removeEntry(owner, { recursive: true }); }
      catch (_) { /* A subsequent opener can collect the unlocked directory. */ }
      finally { finish(); await locked; }
    },
  };
}

async function opfsBackend() {
  const nav = globalThis.navigator;
  const locks = nav?.locks;
  if (typeof nav?.storage?.getDirectory !== 'function' || typeof locks?.request !== 'function') return null;
  const root = await nav.storage.getDirectory();
  const dir = await root.getDirectoryHandle(SPILL_DIR, { create: true });
  const lockName = owner => SPILL_DIR + ':' + owner;
  // Older code only sweeps files in this root. Each current store creates its
  // directory while holding the same exclusive lock the collector must acquire.
  for await (const [name, handle] of dir.entries()) {
    if (handle.kind !== 'directory' || !name.startsWith('owner-')) continue;
    await locks.request(lockName(name), { ifAvailable: true }, async lock => {
      if (lock) try { await dir.removeEntry(name, { recursive: true }); } catch (_) { }
    });
  }
  const probe = await dir.getFileHandle('probe-' + Math.random().toString(36).slice(2), { create: true });
  try {
    const writer = await probe.createWritable();
    try { await writer.write(new Uint8Array(8)); await writer.close(); }
    catch (error) { try { await writer.abort(); } catch (_) { } throw error; }
  } finally {
    try { await dir.removeEntry(probe.name); } catch (_) { }
  }
  return { openOwner: owner => openSpillOwner(dir, locks, owner, lockName) };
}
async function idbBackend() {
  if (typeof indexedDB === 'undefined') return null;
  const db = await new Promise((res, rej) => { const rq = indexedDB.open(SPILL_DIR, 1); rq.onupgradeneeded = () => rq.result.createObjectStore('c'); rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); });
  const tx = (mode, fn) => new Promise((res, rej) => { const t = db.transaction('c', mode); const r = fn(t.objectStore('c')); t.oncomplete = () => res(r && r.result !== undefined ? r.result : undefined); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
  const be = { name: 'idb', put: (k, b) => tx('readwrite', (st) => st.put(b, k)), get: async (k) => { const v = await tx('readonly', (st) => st.get(k)); return v === undefined ? null : v; }, del: (k) => tx('readwrite', (st) => st.delete(k)) };
  await be.put('probe', new ArrayBuffer(8)); await be.del('probe');
  return be;
}
let IDB_PENDING = null;
function pickIdb() {
  if (!IDB_PENDING) {
    IDB_PENDING = idbBackend().catch(() => null).then(value => {
      if (!value) IDB_PENDING = null;
      return value;
    });
  }
  return IDB_PENDING;
}

let PICKED = null;
function pickBackend() {
  if (!PICKED) PICKED = (async () => {
    try { const o = await opfsBackend(); if (o) return o; } catch (_) { }
    return pickIdb();
  })();
  return PICKED;
}

/* ══ WHERE THE HEAP STOPS BEING ENOUGH ═══════════════════════════════════════════════════════════
   OBSERVED (scripts/gis-scale-bench.mjs, node 24, 2026-11-19): a buffered point is 65 positions and 100,000 of
   them (6.5 M positions) held +716 MB of heap ≈ 108 B per position as nested arrays; 1,000,000 of them held
   +7,006 MB and took the node default heap (≈4 GB) well past its limit. A browser tab's JS heap is of the same
   order, so a result past a few million positions is held packed (16 B per position, outside the heap).
   · CHUNK_ABOVE_POSITIONS — an op whose output is estimated above this keeps it as chunks. Set above the 6.5 M
     that ran as plain arrays, so every size that worked before still takes the path it took (and answers in
     the same representation).
   · MATERIALIZE_MAX_POSITIONS — features() on a chunked record builds the whole array only up to this
     (≈1.7 GB as arrays); above it the call is refused by name instead of taking the tab down.
   Both expire with the per-position heap cost (a change of engine) or the tab's heap limit. */
const HEAP_BYTES_PER_POSITION = 108;
const CHUNK_ABOVE_POSITIONS = 8000000;
const MATERIALIZE_MAX_POSITIONS = 16000000;
/* Positions of a chunked result materialised at once while an op is mapped over it (≈216 MB as arrays). */
const MAP_GROUP_POSITIONS = 2000000;
/* Bytes of a chunked result's positions held in memory before the oldest chunks are written to a backend (see SPILL above).
   Observed (2026-11-19): a 1,000,000-point buffer = 1.04 GB of positions; js/gis-worker.js states a tab's budget as about 1.5 GiB. 256 MiB is the
   size MATERIALIZE_MAX_POSITIONS already refuses to build as arrays, so a result that is spilled is one no op that needs the whole
   array could have been given anyway. Expires with that budget. */
const RESIDENT_BYTES = 256 * 1024 * 1024;

/* The two numbers above, read at the moment of asking. `globalThis.IntMapGisScale` is how a check states a smaller
   world (a check that must cross the threshold with 40 points rather than 130,000) — the same shape as the
   `budgetBytes` a caller of planBlocks may state. Nothing in the product sets it. */
export function limits() {
  let s = null;
  try { s = (typeof globalThis !== 'undefined' && globalThis.IntMapGisScale) || null; } catch (_) { s = null; }
  const num = (v, d) => (typeof v === 'number' && isFinite(v) && v >= 0 ? v : d);
  return {
    chunkAbovePositions: num(s && s.chunkAbovePositions, CHUNK_ABOVE_POSITIONS),
    materializeMaxPositions: num(s && s.materializeMaxPositions, MATERIALIZE_MAX_POSITIONS),
    mapGroupPositions: num(s && s.mapGroupPositions, MAP_GROUP_POSITIONS),
    residentBytes: num(s && s.residentBytes, RESIDENT_BYTES),
    /* a backend object a check (or the bench in node, which has no OPFS) states; nothing in the product sets it */
    backend: (s && s.backend && typeof s.backend.put === 'function') ? s.backend : null,
  };
}
