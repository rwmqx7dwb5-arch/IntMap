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
export const PART_BYTES = 8 * 1024 * 1024;

async function putFragments(body, put) {
  const fragments = [];
  for (let start = 0; start < body.size; start += PART_BYTES) {
    fragments.push(await put(body.slice(start, start + PART_BYTES)));
  }
  return {fragments};
}

const putPart = (body, put) => body.size <= PART_BYTES ? put(body) : putFragments(body, put);

export async function vectorParts(record, put) {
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

export async function packedParts(record, put) {
  const refs = [];
  for (let i = 0; i < record.chunkedCount; i++) {
    const {body, ...info} = await record.checkpointChunk(i);
    refs.push({info: await putPart(json(info), put), body: await putPart(new Blob([body]), put)});
  }
  return refs;
}

async function rasterParts(record, put) {
  const planes = [];
  const count = record.width * record.height;
  for (let i = 0; i < record.bands.length; i++) {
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
      refs.push(await put(new Blob([part])));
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

async function readPart(part, get = read) {
  if (!part.fragments) return get(part);
  const blobs = [];
  for (const ref of fragmentRefs(part)) blobs.push(await get(ref));
  return new Blob(blobs);
}

const partJson = async part => parse(await (await readPart(part)).text());
const partBytes = async part => (await readPart(part)).arrayBuffer();

export async function restorePacked(parts, { get = read, local = false, signal } = {}) {
  const store = makeChunkStore();
  if (!local && !await keepRecoveryAssets(parts.flatMap(part => fragmentRefs(part.body)))) throw new Error('recovery-part-missing');
  const bytes = async part => (await readPart(part, get)).arrayBuffer();
  try {
    for (const part of parts) {
      signal?.throwIfAborted();
      const info = parse(await (await readPart(part.info, get)).text());
      store.restoreChunk(info, local || info.resident ? await bytes(part.body) : async () => {
        try { return await bytes(part.body); } catch (_) { return null; }
      });
      if (local) await store.settle();
    }
    signal?.throwIfAborted();
    if (local) await store.settle({ final: true });
    signal?.throwIfAborted();
    return store;
  } catch (error) {
    await store.dispose();
    throw error;
  }
}

function restoreRaster(planes, source) {
  if (planes.length !== source.bands.length) throw new Error('recovery-raster-bands');
  const count = source.width * source.height;
  const pending = new Map(), samples = new Map();
  async function fetchBand({type, refs}) {
    const Type = rasterTypes.get(type);
    const band = new Type(count);
    let offset = 0;
    for (const ref of refs) {
      const part = new Type(await partBytes(ref));
      band.set(part, offset);
      offset += part.length;
    }
    if (offset !== count) throw new Error('recovery-raster-length');
    return band;
  }
  return {
    read: (i = 0) => samples.get(i) || null,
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

async function* readVectorParts(parts, get, signal) {
  for (const part of parts) {
    signal?.throwIfAborted();
    const value = parse(await (await readPart(part, get)).text());
    yield part.fragments ? [value] : value;
  }
  signal?.throwIfAborted();
}

async function restoreVector(parts) {
  const features = [];
  for await (const rows of readVectorParts(parts)) {
    for (const feature of rows) features.push(feature);
  }
  return features;
}

export async function restoreVectorStore(parts, { get, signal }) {
  const store = makeChunkStore();
  try {
    for await (const rows of readVectorParts(parts, get, signal)) {
      store.addFeatures(rows);
      await store.settle();
    }
    signal?.throwIfAborted();
    await store.settle({ final: true });
    signal?.throwIfAborted();
    return store;
  } catch (error) {
    await store.dispose();
    throw error;
  }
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
