/* The local file reader and Overture share one Parquet decoder and one interpretation of footer covering paths. */
const NATIVE_GEOMETRIES = {
  point: ['Point', 0], multipoint: ['MultiPoint', 1], linestring: ['LineString', 1],
  multilinestring: ['MultiLineString', 2], polygon: ['Polygon', 2], multipolygon: ['MultiPolygon', 3],
};
const COVER_KEYS = ['xmin', 'ymin', 'xmax', 'ymax'];
const GEO_TYPES = new Set(['Point', 'MultiPoint', 'LineString', 'MultiLineString', 'Polygon', 'MultiPolygon', 'GeometryCollection']);
const COORDINATE_DEPTH = Object.fromEntries(Object.values(NATIVE_GEOMETRIES));
const CAPTURE_ROWS = 4096; // Four thousand rows of decoded columns per local iteration, independent of source row-group size.

let library;
function parquetLibrary() {
  library ??= Promise.all([import('hyparquet'), import('hyparquet-compressors')]);
  return library;
}

function fail(why, detail) {
  return Object.assign(new Error(why), { why, detail });
}

function coveringPaths(covering) {
  if (!covering || !COVER_KEYS.every(key => Array.isArray(covering[key]) && covering[key].length === 2 &&
    covering[key].every(part => typeof part === 'string' && part))) return null;
  return Object.fromEntries(COVER_KEYS.map(key => [key, covering[key].slice()]));
}

function geoMetadata(md, schemaNames) {
  const encoded = md.key_value_metadata?.find(entry => entry.key === 'geo')?.value;
  if (encoded == null) return null;
  const meta = JSON.parse(encoded);
  if (!meta || typeof meta.version !== 'string' || typeof meta.primary_column !== 'string' ||
    !meta.columns || !Object.hasOwn(meta.columns, meta.primary_column)) throw fail('geoparquet-metadata', { member: 'primary_column' });
  if (!/^1\.\d+\.\d+$/.test(meta.version)) throw fail('geoparquet-version', { version: meta.version });
  const columns = Object.fromEntries(Object.entries(meta.columns).map(([name, col]) => {
    if (!schemaNames.has(name) || !col || typeof col.encoding !== 'string' || !Array.isArray(col.geometry_types) ||
      (col.edges !== undefined && !['planar', 'spherical'].includes(col.edges)) ||
      (col.epoch !== undefined && !Number.isFinite(col.epoch))) throw fail('geoparquet-metadata', { column: name });
    const hasCrs = Object.hasOwn(col, 'crs');
    if (hasCrs && col.crs !== null && (typeof col.crs !== 'object' || Array.isArray(col.crs))) {
      throw fail('geoparquet-metadata', { column: name, member: 'crs' });
    }
    const covering = coveringPaths(col.covering?.bbox);
    if (col.covering?.bbox != null && (!covering || COVER_KEYS.some(key => !schemaNames.has(covering[key][0])))) {
      throw fail('geoparquet-metadata', { column: name, member: 'covering' });
    }
    const id = col.crs?.id || col.crs?.ids?.[0];
    const sourceCrs = !hasCrs ? 'OGC:CRS84' : id?.authority && id.code != null ? `${id.authority}:${id.code}` : col.crs?.name || null;
    return [name, { ...col, sourceCrs, crsBasis: !hasCrs ? 'default' : col.crs === null ? 'unknown' : 'declared',
      edges: col.edges || 'planar', epoch: col.epoch ?? null }];
  }));
  return { version: meta.version, primaryColumn: meta.primary_column, columns };
}

export async function openParquet(file, { defaultCovering } = {}) {
  const [hp] = await parquetLibrary();
  const md = await hp.parquetMetadataAsync(file);
  const columns = [];
  function schemaSpan(i) {
    let n = 1;
    for (let k = 0; k < (md.schema[i].num_children || 0); k++) n += schemaSpan(i + n);
    return n;
  }
  for (let i = 1; i < md.schema.length; i += schemaSpan(i)) {
    const { name, num_children } = md.schema[i];
    columns.push({ name, nested: !!num_children });
  }
  const geoParquet = geoMetadata(md, new Set(columns.map(column => column.name)));
  const covering = coveringPaths(geoParquet?.columns[geoParquet.primaryColumn].covering?.bbox) || coveringPaths(defaultCovering);
  const paths = covering && new Map(COVER_KEYS.map(key => [JSON.stringify(covering[key]), key]));
  let start = 0;
  const rowGroups = md.row_groups.map(group => {
    const rows = Number(group.num_rows);
    const statistic = {};
    if (paths) for (const column of group.columns) {
      const meta = column.meta_data;
      const key = meta && paths.get(JSON.stringify(meta.path_in_schema));
      if (!key || !meta.statistics) continue;
      const value = key.endsWith('min') ? meta.statistics.min_value : meta.statistics.max_value;
      if (typeof value === 'number' && Number.isFinite(value)) statistic[key] = value;
    }
    const bbox = COVER_KEYS.map(key => statistic[key]);
    const result = { start, rows, bbox: bbox.every(Number.isFinite) ? bbox : null };
    start += rows;
    return result;
  });
  return { file, md, rowGroups, columns, numRows: Number(md.num_rows), geoParquet, covering };
}

export async function readParquet(handle, rowStart, rowEnd, columns) {
  const [hp, hc] = await parquetLibrary();
  const chunks = new Map();
  await hp.parquetRead({ file: handle.file, metadata: handle.md, compressors: hc.compressors, columns, rowStart, rowEnd,
    onChunk(chunk) {
      const parts = chunks.get(chunk.columnName) || [];
      parts.push({ start: chunk.rowStart, data: chunk.columnData });
      chunks.set(chunk.columnName, parts);
    },
  });
  return {
    get(name, row) {
      for (const { start, data } of chunks.get(name) || []) {
        if (row >= start && row < start + data.length) return data[row - start];
      }
    },
  };
}

function geometryOf(value, encoding, column) {
  if (value == null) return null;
  if (encoding === 'WKB') {
    if (!GEO_TYPES.has(value.type)) throw fail('geoparquet-geometry', { column, encoding });
    return value;
  }
  const native = Object.hasOwn(NATIVE_GEOMETRIES, encoding) && NATIVE_GEOMETRIES[encoding];
  if (!native) throw fail('geoparquet-encoding', { column, encoding });
  const convert = (node, level) => {
    if (level && Array.isArray(node)) return node.map(child => convert(child, level - 1));
    if (!level && Number.isFinite(node?.x) && Number.isFinite(node?.y) && (node.z == null || Number.isFinite(node.z))) {
      return node.z == null ? [node.x, node.y] : [node.x, node.y, node.z];
    }
    throw fail('geoparquet-geometry', { column, encoding });
  };
  return { type: native[0], coordinates: convert(value, native[1]) };
}

async function prepareProjection(meta, column) {
  if (meta.crsBasis === 'unknown') throw fail('geoparquet-crs-unknown', { column });
  if (meta.epoch !== null || /^Dynamic/.test(meta.crs?.datum?.type || meta.crs?.base_crs?.datum?.type || '')) {
    throw fail('geoparquet-coordinate-epoch', { column, epoch: meta.epoch, crs: meta.sourceCrs });
  }
  if (meta.crsBasis === 'default') return position => position.slice();
  try {
    // The installed proj4 accepts PROJJSON directly. Use the file definition, including definitions without an authority code.
    const { default: proj4 } = await import('proj4');
    const transformer = proj4(meta.crs, 'EPSG:4326');
    return position => transformer.forward(position, false);
  } catch (error) {
    throw fail('geoparquet-crs-unsupported', { column, crs: meta.sourceCrs, message: String(error?.message || error) });
  }
}

function projectGeometry(geometry, meta, project, column) {
  if (!geometry) return null;
  if (geometry.type === 'GeometryCollection') {
    if (!Array.isArray(geometry.geometries)) throw fail('geoparquet-geometry', { column });
    return { type: geometry.type, geometries: geometry.geometries.map(child => projectGeometry(child, meta, project, column)) };
  }
  if (meta.edges === 'spherical' && !['Point', 'MultiPoint'].includes(geometry.type)) {
    throw fail('geoparquet-spherical-edges', { column, geometry: geometry.type });
  }
  const positions = (value, depth) => {
    if (Array.isArray(value) && depth > 0) return value.map(child => positions(child, depth - 1));
    if (!Array.isArray(value) || value.length < 2 || !value.every(Number.isFinite)) throw fail('geoparquet-geometry', { column });
    let projected;
    try { projected = project(value); }
    catch (error) { throw fail('geoparquet-crs-unsupported', { column, crs: meta.sourceCrs, message: String(error?.message || error) }); }
    if (!projected.every(Number.isFinite) || Math.abs(projected[0]) > 180 || Math.abs(projected[1]) > 90) {
      throw fail('geoparquet-crs-position', { column, crs: meta.sourceCrs });
    }
    return projected;
  };
  return { type: geometry.type, coordinates: positions(geometry.coordinates, COORDINATE_DEPTH[geometry.type]) };
}

function jsonInteger(_key, value) {
  if (typeof value !== 'bigint') return value;
  return Number.isSafeInteger(Number(value)) ? Number(value) : String(value);
}

export async function readGeoParquet(blob, { geometryColumn, signal, maxRows = Infinity } = {}) {
  try {
    signal?.throwIfAborted();
    const file = {
      byteLength: blob.size,
      async slice(from, to) {
        signal?.throwIfAborted();
        const buffer = await blob.slice(from, to ?? blob.size).arrayBuffer();
        signal?.throwIfAborted();
        return buffer;
      },
    };
    const handle = await openParquet(file);
    const geoParquet = handle.geoParquet;
    if (!geoParquet) throw fail('geoparquet-metadata', { member: 'geo' });
    if (handle.numRows > maxRows) throw fail('too-many-features', { features: handle.numRows, limit: maxRows });
    const column = geometryColumn ?? geoParquet.primaryColumn;
    if (!Object.hasOwn(geoParquet.columns, column)) throw fail('geoparquet-geometry-column', { column });
    const meta = geoParquet.columns[column];
    const project = await prepareProjection(meta, column);
    const names = handle.columns.map(info => info.name);
    const features = [];
    for (const group of handle.rowGroups) {
      const end = group.start + group.rows;
      for (let from = group.start; from < end; from += CAPTURE_ROWS) {
        signal?.throwIfAborted();
        const until = Math.min(from + CAPTURE_ROWS, end);
        const rows = await readParquet(handle, from, until, names);
        for (let index = from; index < until; index++) {
          const geometry = projectGeometry(geometryOf(rows.get(column, index), meta.encoding, column), meta, project, column);
          const entries = [];
          for (const name of names) {
            if (name === column) continue;
            const value = rows.get(name, index);
            if (value === undefined) continue;
            const alternate = Object.hasOwn(geoParquet.columns, name) ? geoParquet.columns[name] : null;
            const cell = alternate ? geometryOf(value, alternate.encoding, name) : value;
            entries.push([name, cell !== null && typeof cell === 'object' ? JSON.stringify(cell, jsonInteger) : jsonInteger(name, cell)]);
          }
          features.push({ type: 'Feature', geometry, properties: Object.fromEntries(entries) });
        }
      }
    }
    return { ok: true, format: 'geoparquet', fc: { type: 'FeatureCollection', features },
      sourceCrs: meta.sourceCrs, geoParquet, stats: { kept: features.length, geoParquet, geometryColumn: column } };
  } catch (error) {
    if (signal?.aborted) return { ok: false, why: 'cancelled' };
    return { ok: false, why: error?.why || 'geoparquet-read-failed',
      detail: error?.detail || { message: String(error?.message || error) } };
  }
}
