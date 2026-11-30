/* A version owns a committed manifest and independently encrypted parts. Keep the manifest
   unpublished until every part is durable, and remove just this attempt's parts on failure. */
import { deleteRecoveryAsset, keepRecoveryAssets, readRecoveryAsset, writeRecoveryAsset } from './session-recovery.js';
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
   the ordinary vector JSON target, in bytes, except where a single feature is larger. */
const PART_BYTES = 8 * 1024 * 1024;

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
    const bytes = row.length * 3 + 1;
    if (size + bytes > PART_BYTES) await flush();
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
    refs.push({info: await put(json(info)), body: await put(new Blob([body]))});
  }
  return refs;
}

async function rasterParts(record, put) {
  const planes = [];
  const count = record.width * record.height;
  for (let i = 0; i < record.bands.length; i++) {
    const samples = record.read(i);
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
      refs.push(await put(new Blob([part])));
    }
    planes.push({type:Type.name, refs});
  }
  return planes;
}

async function save(record, version, stillCurrent) {
  const staged = [];
  async function put(blob) {
    if (!stillCurrent()) throw new Error('recovery-version-changed');
    const ref = await writeRecoveryAsset(blob);
    if (!ref) throw new Error('recovery-write-failed');
    staged.push(ref);
    return ref;
  }
  try {
    const {id, kind, title, sourceCrs, provenance, time, timeRefused, createdAt, fields} = record;
    const source = {id, kind, title, sourceCrs, provenance, time, timeRefused, createdAt, fields};
    let format, parts;
    if (kind === 'raster') {
      const {width, height, bands, grid} = record;
      Object.assign(source, {width, height, bands, grid});
      if (ArrayBuffer.isView(grid.latAxis?.edges)) source.grid = {
        ...grid, latAxis:{...grid.latAxis, edges:Array.from(grid.latAxis.edges)},
      };
      format = 'raster';
      parts = await rasterParts(record, put);
    } else if (typeof record.checkpointChunk === 'function') {
      format = 'packed';
      parts = await packedParts(record, put);
    } else {
      format = 'vector';
      parts = await vectorParts(record, put);
    }
    const body = await put(json({schema:1, version, source, format, parts}));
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
const partJson = async ref => parse(await (await read(ref)).text());
const partBytes = async ref => (await read(ref)).arrayBuffer();

async function restorePacked(parts) {
  const store = makeChunkStore();
  if (!await keepRecoveryAssets(parts.map(part => part.body))) throw new Error('recovery-part-missing');
  for (const part of parts) {
    const info = await partJson(part.info);
    store.restoreChunk(info, info.resident ? await partBytes(part.body) : async () => (await readRecoveryAsset(part.body))?.arrayBuffer());
  }
  return store;
}

async function restoreRaster(planes, source) {
  if (planes.length !== source.bands.length) throw new Error('recovery-raster-bands');
  const count = source.width * source.height;
  const samples = [];
  for (const {type, refs} of planes) {
    const Type = rasterTypes.get(type);
    const band = new Type(count);
    let offset = 0;
    for (const ref of refs) {
      const part = new Type(await partBytes(ref));
      band.set(part, offset);
      offset += part.length;
    }
    if (offset !== count) throw new Error('recovery-raster-length');
    samples.push(band);
  }
  return (i = 0) => samples[i] || null;
}

const heldVersion = (registry, id, version) => {
  const current = registry.get(id);
  return current && !current.stale && registry.versionOf(id) === version ? current : null;
};

async function restore(saved, registry, id) {
  try {
    const {schema, version, source, format, parts} = await partJson(saved.body);
    if (schema !== 1 || version !== saved.version || source.id !== saved.id || source.kind !== saved.kind) return null;
    const spec = {...source, id};
    if (format === 'raster') spec.read = await restoreRaster(parts, source);
    else if (format === 'packed') spec.chunked = await restorePacked(parts);
    else if (format === 'vector') {
      spec.features = [];
      for (const part of parts) for (const feature of await partJson(part)) spec.features.push(feature);
    } else return null;
    if (registry.get(id)) return heldVersion(registry, id, version);
    const record = registry.add(spec);
    record.time = source.time;
    record.timeRefused = source.timeRefused;
    if (source.fields) record.fields = source.fields;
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
