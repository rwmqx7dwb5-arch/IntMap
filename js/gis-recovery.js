/* A version owns a committed manifest and independently encrypted parts. Keep the manifest
   unpublished until every part is durable, and remove just this attempt's parts on failure. */
import { deleteRecoveryAsset, keepRecoveryAssets, linkRecoveryAssets, readRecoveryAsset, writeRecoveryAsset } from './session-recovery.js';
import { makeChunkStore } from './gis-packed.js';

const savedVersions = new WeakMap();
const restores = new WeakMap();
/* JSON geometry can contain user strings, and numeric columns distinguish special IEEE values. */
const numberTag = '~intmap-gis:';
const specialNumbers = new Map([['-0', -0], ['NaN', NaN], ['Infinity', Infinity], ['-Infinity', -Infinity]]);
const encode = value => JSON.stringify(value, (_, v) => {
  if (typeof v === 'string' && v.startsWith(numberTag)) return numberTag + v;
  if (typeof v === 'number' && (!Number.isFinite(v) || Object.is(v, -0))) return numberTag + (Object.is(v, -0) ? '-0' : v);
  return v;
});
const parse = text => JSON.parse(text, (_, v) => {
  if (typeof v !== 'string' || !v.startsWith(numberTag)) return v;
  const suffix = v.slice(numberTag.length);
  return specialNumbers.has(suffix) ? specialNumbers.get(suffix) : suffix;
});
const json = value => new Blob([encode(value)]);
const rasterTypes = new Map([
  Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array,
  Int32Array, Uint32Array, Float32Array, Float64Array,
].map(Type => [Type.name, Type]));

/* A 4,000 × 4,000 double plane is 128 MB (docs/GIS-CORE.md §1.4). Use 8 MiB slices so
   encrypt/decrypt and IndexedDB clone a fraction of such a plane at a time. This is also
   the vector coordinate and attribute target, including within a single oversized feature. */
const PART_BYTES = 8 * 1024 * 1024;

async function putFragments(body, put) {
  const fragments = [];
  for (let start = 0; start < body.size; start += PART_BYTES) {
    fragments.push(await put(body.slice(start, start + PART_BYTES)));
  }
  return {fragments};
}

const putPart = (body, put) => body.size <= PART_BYTES ? put(body) : putFragments(body, put);

async function vectorParts(record, put) {
  const features = record.features();
  const refs = [];
  let rows = [], size = 0;
  async function flush() {
    if (!rows.length) return;
    refs.push(await put(new Blob(['[', rows.join(','), ']'])));
    rows = [];
    size = 0;
  }
  for (const feature of features) {
    const row = encode(feature ?? null);
    /* Three UTF-8 bytes per UTF-16 code unit is an upper bound, including astral pairs. */
    let bytes = row.length * 3 + 1;
    if (bytes + 2 > PART_BYTES) {
      const body = new Blob([row]);
      bytes = body.size + 1;
      if (bytes + 2 > PART_BYTES) {
        await flush();
        // Byte fragments can end mid-position or mid-codepoint. Parse only the whole feature.
        refs.push(await putFragments(body, put));
        continue;
      }
    }
    if (size + bytes + 2 > PART_BYTES) await flush();
    rows.push(row);
    size += bytes;
  }
  await flush();
  return refs;
}

async function packedParts(record, put) {
  const refs = [];
  for (let i = 0; i < record.chunkedCount; i++) {
    const {body, ...info} = await record.checkpointChunk(i);
    refs.push({info: await putPart(json(info), put), body: await putPart(new Blob([body]), put)});
  }
  return refs;
}

async function sha256(bytes) {
  if (!globalThis.crypto?.subtle) return null;
  const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function putRasterPart(put, blob) {
  const ref = await put(blob);
  if (ref.sha256 || !globalThis.crypto?.subtle) return ref;
  return {...ref, sha256: await sha256(await blob.arrayBuffer())};
}

export async function rasterFingerprint(planes, source) {
  if (!planes.every(plane => plane.refs.every(ref => /^[0-9a-f]{64}$/.test(ref.sha256)))) return null;
  const {width, height, grid, bands} = source;
  const spec = {width, height, grid, bands:bands.map(b => b.name),
    planes:planes.map(({type, partCells, refs}) => ({type, partCells, digests:refs.map(ref => ref.sha256)}))};
  const digest = await sha256(new TextEncoder().encode(encode(spec)));
  return digest ? {algorithm:'sha256/raster-parts-v1', sha256:digest} : null;
}

export async function rasterParts(record, put) {
  const planes = [];
  const count = record.width * record.height;
  for (let i = 0; i < record.bands.length; i++) {
    if (record.readRegion && record.width <= PART_BYTES / Float64Array.BYTES_PER_ELEMENT) {
      const partRows = Math.floor(PART_BYTES / Float64Array.BYTES_PER_ELEMENT / record.width);
      const refs = [];
      for (let y = 0; y < record.height; y += partRows) {
        const height = Math.min(partRows, record.height - y);
        const tile = await record.readRegion({band:i, x:0, y, width:record.width, height});
        const samples = tile?.region?.values;
        if (!tile?.ok || samples?.length !== record.width * height) throw new Error(tile?.why || 'recovery-raster-length');
        const values = samples instanceof Float64Array ? samples : Float64Array.from(samples);
        refs.push(await putRasterPart(put, new Blob([values])));
      }
      planes.push({type:'Float64Array', partCells:partRows * record.width, refs});
      continue;
    }
    const samples = record.loadBand ? await record.loadBand(i) : record.read(i);
    if (samples?.length !== count) throw new Error('recovery-raster-length');
    const typed = ArrayBuffer.isView(samples) && rasterTypes.has(samples.constructor.name);
    const Type = typed ? samples.constructor : Float64Array;
    const step = PART_BYTES / Type.BYTES_PER_ELEMENT;
    const refs = [];
    for (let start = 0; start < count; start += step) {
      const end = Math.min(count, start + step);
      const part = typed ? samples.subarray(start, end) : new Float64Array(end - start);
      if (!typed) for (let j = start; j < end; j++) {
        const sample = samples[j];
        part[j - start] = typeof sample === 'number' ? sample : NaN;
      }
      refs.push(await putRasterPart(put, new Blob([part])));
    }
    planes.push({type:Type.name, refs});
  }
  return planes;
}

async function save(record, version, stillCurrent) {
  const staged = [];
  async function put(blob, children) {
    if (!stillCurrent()) throw new Error('recovery-version-changed');
    const ref = await writeRecoveryAsset(blob, {children});
    if (!ref) throw new Error('recovery-write-failed');
    staged.push(ref);
    return ref;
  }
  try {
    const {id, kind, title, sourceCrs, provenance, time, timeRefused, createdAt, fields} = record;
    const source = {id, kind, title, sourceCrs, provenance, time, timeRefused, createdAt, fields,
      declarations: record.checkpointDeclarations?.()};
    let format, parts;
    if (kind === 'raster') {
      const {width, height, bands, grid} = record;
      Object.assign(source, {width, height, bands, grid});
      if (ArrayBuffer.isView(grid.latAxis?.edges)) source.grid = {
        ...grid, latAxis:{...grid.latAxis, edges:Array.from(grid.latAxis.edges)},
      };
      format = 'raster';
      parts = await rasterParts(record, put);
      source.rasterFingerprint = await rasterFingerprint(parts, source);
    } else if (typeof record.checkpointChunk === 'function') {
      format = 'packed';
      parts = await packedParts(record, put);
    } else {
      format = 'vector';
      parts = await vectorParts(record, put);
    }
    const body = await put(json({schema:2, version, source, format, parts}), staged.map(ref => ref.id));
    if (!stillCurrent()) throw new Error('recovery-version-changed');
    return {id, kind, version, body};
  } catch (_) {
    await Promise.all(staged.map(deleteRecoveryAsset));
    return null;
  }
}

export function saveDatasetVersion(record, version) {
  if (!record || record.stale || typeof version !== 'string') return Promise.resolve(null);
  const stillCurrent = () => !record.stale && (record.checkpointIsCurrent?.(version) ?? true);
  let versions = savedVersions.get(record);
  if (!versions) savedVersions.set(record, versions = new Map());
  if (!versions.has(version)) versions.set(version, save(record, version, stillCurrent).then(saved => {
    if (!saved) versions.delete(version);
    return saved;
  }));
  return versions.get(version);
}

async function read(ref) {
  const blob = await readRecoveryAsset(ref);
  if (!blob) throw new Error('recovery-part-missing');
  return blob;
}

const fragmentRefs = part => part.fragments || [part];

async function readPart(part) {
  if (!part.fragments) return read(part);
  const blobs = [];
  for (const ref of fragmentRefs(part)) blobs.push(await read(ref));
  return new Blob(blobs);
}

const partJson = async part => parse(await (await readPart(part)).text());
const partBytes = async part => (await readPart(part)).arrayBuffer();

async function restorePacked(parts) {
  const store = makeChunkStore();
  if (!await keepRecoveryAssets(parts.flatMap(part => fragmentRefs(part.body)))) throw new Error('recovery-part-missing');
  for (const part of parts) {
    const info = await partJson(part.info);
    store.restoreChunk(info, info.resident ? await partBytes(part.body) : async () => {
      try { return await partBytes(part.body); } catch (_) { return null; }
    });
  }
  return store;
}

export function restoreRaster(planes, source, {get, signal: lifetimeSignal} = {}) {
  const loadPart = get ? async ref => (await get(ref)).arrayBuffer() : partBytes;
  if (planes.length !== source.bands.length) throw new Error('recovery-raster-bands');
  const count = source.width * source.height;
  const pending = new Map(), samples = new Map();
  async function fetchBand({type, refs}) {
    const Type = rasterTypes.get(type);
    const band = new Type(count);
    let offset = 0;
    for (const ref of refs) {
      if (lifetimeSignal?.aborted) throw new Error('cancelled');
      const part = new Type(await loadPart(ref));
      band.set(part, offset);
      offset += part.length;
    }
    if (offset !== count) throw new Error('recovery-raster-length');
    return band;
  }
  const invalid = () => ({ok:false, why:'region-out-of-range'});
  async function readRegion({band = 0, x = 0, y = 0, width = source.width, height = source.height, signal} = {}) {
    const plane = planes[band];
    if (!plane || ![x, y, width, height].every(Number.isInteger) || x < 0 || y < 0 ||
        width < 1 || height < 1 || x + width > source.width || y + height > source.height) return invalid();
    const Type = rasterTypes.get(plane.type);
    const partCells = plane.partCells ?? PART_BYTES / Type.BYTES_PER_ELEMENT;
    const values = new Type(width * height);
    let cachedIndex = -1, cachedPart, held = samples.get(band);
    try {
      for (let row = 0; row < height; row++) {
        if (signal?.aborted || lifetimeSignal?.aborted) return {ok:false, why:'cancelled'};
        const from = (y + row) * source.width + x, end = from + width;
        if (held) {
          values.set(held.subarray(from, end), row * width);
          continue;
        }
        for (let at = from; at < end;) {
          const index = Math.floor(at / partCells), start = index * partCells;
          if (cachedIndex !== index) {
            cachedPart = new Type(await loadPart(plane.refs[index]));
            if (cachedPart.length !== Math.min(partCells, count - start)) throw new Error('recovery-raster-length');
            cachedIndex = index;
          }
          const to = Math.min(end, start + cachedPart.length);
          values.set(cachedPart.subarray(at - start, to - start), row * width + at - from);
          at = to;
        }
      }
    } catch (error) { return {ok:false, why:'read-failed', detail:{error:String(error.message || error)}}; }
    if (signal?.aborted || lifetimeSignal?.aborted) return {ok:false, why:'cancelled'};
    return {ok:true, region:{x, y, width, height, values}};
  }
  async function readPreview(band, maxWidth, maxHeight, signal) {
    const plane = planes[band], Type = rasterTypes.get(plane.type);
    const width = Math.min(source.width, maxWidth), height = Math.min(source.height, maxHeight);
    const values = new Type(width * height);
    const columns = Array.from({length: width}, (_, i) => Math.floor((i + 0.5) * source.width / width));
    const rows = Array.from({length: height}, (_, i) => Math.floor((i + 0.5) * source.height / height));
    const { name, unit, nodata } = source.bands[band];
    let min = Infinity, max = -Infinity, valid = 0, offset = 0, y = 0, x = 0;
    for (const ref of plane.refs) {
      if (signal?.aborted || lifetimeSignal?.aborted) return {ok:false, why:'cancelled'};
      const part = new Type(await loadPart(ref));
      for (const value of part) if (Number.isFinite(value) && (nodata == null || value !== nodata)) {
        valid++;
        min = Math.min(min, value);
        max = Math.max(max, value);
      }
      while (y < height) {
        const index = rows[y] * source.width + columns[x];
        if (index >= offset + part.length) break;
        values[y * width + x] = part[index - offset];
        if (++x === width) { x = 0; y++; }
      }
      offset += part.length;
    }
    if (signal?.aborted || lifetimeSignal?.aborted) return {ok:false, why:'cancelled'};
    if (offset !== count || y !== height) return {ok:false, why:'read-length-mismatch'};
    const stats = [];
    stats[band] = {name, unit, min:valid ? min : null, max:valid ? max : null, count:valid, nodataCount:count - valid};
    return {ok:true, width, height, values, stats};
  }
  return {
    read: (i = 0) => samples.get(i) || null, readRegion, readPreview,
    recoveryFingerprint: source.rasterFingerprint ?? null,
    loadBand(i = 0) {
      if (!planes[i]) return Promise.resolve(null);
      if (samples.has(i)) return Promise.resolve(samples.get(i));
      if (!pending.has(i)) pending.set(i, fetchBand(planes[i]).then(band => {
        samples.set(i, band);
        return band;
      }).finally(() => pending.delete(i)));
      return pending.get(i);
    },
  };
}

async function restoreVector(parts) {
  const features = [];
  for (const part of parts) {
    const value = await partJson(part);
    if (part.fragments) features.push(value);
    else for (const feature of value) features.push(feature);
  }
  return features;
}

function partIds(format, parts) {
  if (format === 'raster') return parts.flatMap(plane => plane.refs.map(ref => ref.id));
  const blobs = format === 'packed' ? parts.flatMap(part => [part.info, part.body]) : parts;
  return blobs.flatMap(fragmentRefs).map(ref => ref.id);
}

const heldVersion = (registry, id, version) => {
  const current = registry.get(id);
  return current && !current.stale && registry.versionOf(id) === version ? current : null;
};

async function restore(saved, registry, id) {
  try {
    const {schema, version, source, format, parts} = await partJson(saved.body);
    if ((schema !== 1 && schema !== 2) || version !== saved.version || source.id !== saved.id || source.kind !== saved.kind) return null;
    if (schema === 1) await linkRecoveryAssets(saved.body, partIds(format, parts));
    const spec = {...source, id};
    if (format === 'raster') Object.assign(spec, restoreRaster(parts, source), { recoveryBodyId: saved.body.id });
    else if (format === 'packed') spec.chunked = await restorePacked(parts);
    else if (format === 'vector') spec.features = await restoreVector(parts);
    else return null;
    if (registry.get(id)) return heldVersion(registry, id, version);
    const checkpointState = { fields: source.fields, time: source.time, timeRefused: source.timeRefused };
    if (source.kind === 'vector') {
      // Legacy manifests carried reader statements only on the measured fields.
      const declarations = source.declarations ?? Object.fromEntries((source.fields || []).flatMap(field => {
        const type = field.typeStatedBy === 'reader' ? field.typeStated : null;
        const unit = field.unitStated === 'reader' ? field.unit : null;
        const quantity = field.quantityStated === 'reader' ? field.quantity : null;
        const refused = field.typeRefused ?? null;
        return type || unit || quantity || refused ? [[field.name, { type, unit, quantity, refused, at: null }]] : [];
      }));
      checkpointState.declarations = declarations;
    }
    const record = registry.add({ ...spec, checkpointState });
    if (id === saved.id) savedVersions.set(record, new Map([[version, Promise.resolve(saved)]]));
    return record;
  } catch (_) { return null; }
}

export function restoreDatasetVersion(saved, registry, {id = saved?.id} = {}) {
  if (!id || !saved?.body || !registry) return Promise.resolve(null);
  if (registry.get(id)) return Promise.resolve(heldVersion(registry, id, saved.version));
  let pending = restores.get(registry);
  if (!pending) restores.set(registry, pending = new Map());
  const key = JSON.stringify([id, saved.version]);
  if (!pending.has(key)) pending.set(key, restore(saved, registry, id).finally(() => pending.delete(key)));
  return pending.get(key);
}
