import assert from 'node:assert/strict';
import test from 'node:test';
import { GEO_IMPORT } from '../js/geo-import.js';
import { openParquet, readGeoParquet, readParquet } from '../js/gis-geoparquet.js';

// Write small, uncompressed Parquet fixtures with the Thrift compact protocol.
// All the test columns are required, so one V1 data page needs no repetition or definition levels.
const thrift = { i32: 5, i64: 6, bytes: 8, list: 9, struct: 12 };
const varint = value => value < 128 ? [value] : [value % 128 + 128, ...varint(Math.floor(value / 128))];
const integer = value => varint(value * 2);
const binary = value => [...varint(Buffer.byteLength(value)), ...Buffer.from(value)];
const list = (type, values) => [values.length * 16 + type, ...values.flat()];
const struct = fields => {
  let previous = 0;
  return [...fields.flatMap(([id, type, bytes]) => {
    const field = [(id - previous) * 16 + type, ...bytes];
    previous = id;
    return field;
  }), 0];
};
const n = (id, value, type = thrift.i32) => [id, type, integer(value)];
const str = (id, value) => [id, thrift.bytes, binary(value)];
const many = (id, type, values) => [id, thrift.list, list(type, values)];
const object = (id, fields) => [id, thrift.struct, struct(fields)];
const little = value => Buffer.from(Uint8Array.of(value, value >>> 8, value >>> 16, value >>> 24));
function doubles(values) {
  const body = Buffer.alloc(8 * values.length);
  values.forEach((value, index) => body.writeDoubleLE(value, 8 * index));
  return body;
}
function point(x, y) {
  return Buffer.concat([Buffer.from([1]), little(1), doubles([x, y])]);
}
function rowColumn(path, cells, type = 6) {
  return { path, cells, type };
}
function leaf(name, type = 6) {
  return struct([n(1, type), n(3, 0), str(4, name)]);
}
function group(name, children) {
  return struct([n(3, 0), str(4, name), n(5, children)]);
}
function parquet(fixture, geo) {
  const parts = [Buffer.from('PAR1')];
  let offset = 4;
  const rowCount = fixture.columns[0].cells.length;
  const chunks = fixture.columns.map(({ path, cells, type }) => {
    const bytes = type === 5 ? doubles(cells) : Buffer.concat(cells.flatMap(value => [little(value.length), value]));
    const page = Buffer.from(struct([n(1, 0), n(2, bytes.length), n(3, bytes.length), object(5, [n(1, cells.length), n(2, 0), n(3, 3), n(4, 3)])]));
    const size = bytes.length + page.length;
    const statistic = type === 5 ? [object(12, [
      [5, thrift.bytes, binary(doubles([Math.max(...cells)]))],
      [6, thrift.bytes, binary(doubles([Math.min(...cells)]))],
    ])] : [];
    const column = struct([n(2, offset, thrift.i64), object(3, [
      n(1, type), many(2, thrift.i32, [integer(0), integer(3)]), many(3, thrift.bytes, path.map(binary)),
      n(4, 0), n(5, cells.length, thrift.i64), n(6, size, thrift.i64), n(7, size, thrift.i64), n(9, offset, thrift.i64), ...statistic,
    ])]);
    parts.push(page, bytes);
    offset += size;
    return column;
  });
  const schema = [group('schema', fixture.rootCount), ...fixture.schema];
  const rowGroup = struct([many(1, thrift.struct, chunks), n(2, offset - 4, thrift.i64), n(3, rowCount, thrift.i64)]);
  const footer = Buffer.from(struct([n(1, 1), many(2, thrift.struct, schema), n(3, rowCount, thrift.i64), many(4, thrift.struct, [rowGroup]),
    ...(geo ? [many(5, thrift.struct, [struct([str(1, 'geo'), str(2, JSON.stringify(geo))])])] : []),
  ]));
  return new Blob([...parts, footer, little(footer.length), parts[0]]);
}

const points = { rootCount: 2, schema: [leaf('alternate'), leaf('entrance')], columns: [
  rowColumn(['alternate'], [point(1113194.9079327357, 0), point(2226389.8158654715, 0)]),
  rowColumn(['entrance'], [point(12, 60), point(15, 58)]),
] };
const geo = (columns, primary_column = 'entrance') => ({ version: '1.1.0', primary_column, columns });
const wkb = (extra = {}) => ({ encoding: 'WKB', geometry_types: ['Point'], ...extra });

test('decodes the declared primary WKB column and retains alternate geometry in native coordinates', async () => {
  const blob = parquet(points, geo({ alternate: wkb({ crs: null, epoch: 2020.5, edges: 'spherical' }), entrance: wkb() }));
  const read = await readGeoParquet(blob);
  assert.equal(read.ok, true, JSON.stringify(read));
  assert.equal(read.geoParquet.primaryColumn, 'entrance');
  assert.equal(read.sourceCrs, 'OGC:CRS84');
  assert.equal(read.geoParquet.columns.entrance.crsBasis, 'default');
  assert.deepEqual(read.fc.features.map(row => row.geometry.coordinates), [[12, 60], [15, 58]]);
  assert.deepEqual(JSON.parse(read.fc.features[0].properties.alternate), { type: 'Point', coordinates: [1113194.9079327357, 0] });
  assert.deepEqual(read.geoParquet.columns.alternate, { ...wkb({ crs: null, epoch: 2020.5, edges: 'spherical' }), sourceCrs: null, crsBasis: 'unknown' });
  assert.equal((await readGeoParquet(blob, { geometryColumn: 'alternate' })).why, 'geoparquet-crs-unknown');
  assert.equal((await readGeoParquet(blob, { maxRows: 1 })).why, 'too-many-features');
});

test('an explicit coordinate epoch is retained as a refusal rather than silently applying a static transform', async () => {
  const blob = parquet(points, geo({ entrance: wkb({ epoch: 2017.25 }), alternate: wkb() }));
  const read = await readGeoParquet(blob);
  assert.equal(read.why, 'geoparquet-coordinate-epoch');
  assert.deepEqual(read.detail, { column: 'entrance', epoch: 2017.25, crs: 'OGC:CRS84' });
});

test('normalizes a declared projected PROJJSON CRS with the format’s easting-first coordinates', async () => {
  const crs = {
    type: 'ProjectedCRS', name: 'WGS 84 / Pseudo-Mercator',
    base_crs: {
      name: 'WGS 84',
      datum: { type: 'GeodeticReferenceFrame', name: 'World Geodetic System 1984',
        ellipsoid: { name: 'WGS 84', semi_major_axis: 6378137, inverse_flattening: 298.257223563 } },
      coordinate_system: { subtype: 'ellipsoidal', axis: [
        { name: 'Geodetic latitude', abbreviation: 'Lat', direction: 'north', unit: 'degree' },
        { name: 'Geodetic longitude', abbreviation: 'Lon', direction: 'east', unit: 'degree' },
      ] },
    },
    conversion: { name: 'Popular Visualisation Pseudo-Mercator',
      method: { name: 'Popular Visualisation Pseudo Mercator', id: { authority: 'EPSG', code: 1024 } },
      parameters: [
        { name: 'Latitude of natural origin', value: 0, unit: 'degree' },
        { name: 'Longitude of natural origin', value: 0, unit: 'degree' },
        { name: 'False easting', value: 0, unit: 'metre' },
        { name: 'False northing', value: 0, unit: 'metre' },
      ],
    },
    coordinate_system: { subtype: 'Cartesian', axis: [
      { name: 'Easting', abbreviation: 'X', direction: 'east', unit: 'metre' },
      { name: 'Northing', abbreviation: 'Y', direction: 'north', unit: 'metre' },
    ] },
    id: { authority: 'EPSG', code: 3857 },
  };
  const blob = parquet(points, geo({ alternate: wkb({ crs }), entrance: wkb() }, 'alternate'));
  const read = await readGeoParquet(blob);
  assert.equal(read.ok, true, JSON.stringify(read));
  assert.equal(read.sourceCrs, 'EPSG:3857');
  assert.deepEqual(read.geoParquet.columns.alternate.crs, crs);
  assert.ok(Math.abs(read.fc.features[0].geometry.coordinates[0] - 10) < 1e-9);
  assert.ok(Math.abs(read.fc.features[1].geometry.coordinates[0] - 20) < 1e-9);
});

test('reports spherical edges before registering a line with the planar map semantics', async () => {
  const line = Buffer.concat([Buffer.from([1]), little(2), little(2), doubles([5, 60, 10, 80])]);
  const blob = parquet({ rootCount: 1, schema: [leaf('route')], columns: [rowColumn(['route'], [line])] },
    geo({ route: { encoding: 'WKB', geometry_types: ['LineString'], edges: 'spherical' } }, 'route'));
  const read = await readGeoParquet(blob);
  assert.deepEqual(read, { ok: false, why: 'geoparquet-spherical-edges', detail: { column: 'route', geometry: 'LineString' } });
});

test('decodes native coordinate structs and reads row-group statistics from the declared covering', async () => {
  const covering = { xmin: ['limits', 'left'], ymin: ['limits', 'bottom'], xmax: ['limits', 'right'], ymax: ['limits', 'top'] };
  const fixture = { rootCount: 2, schema: [group('entrance', 2), leaf('x', 5), leaf('y', 5),
    group('limits', 4), ...['left', 'bottom', 'right', 'top'].map(name => leaf(name, 5))],
    columns: [rowColumn(['entrance', 'x'], [10, 30], 5), rowColumn(['entrance', 'y'], [20, 40], 5),
      ...Object.values(covering).map((path, index) => rowColumn(path, [10 + index % 2 * 10, 30 + index % 2 * 10], 5))] };
  const blob = parquet(fixture, geo({ entrance: { encoding: 'point', geometry_types: ['Point'], covering: { bbox: covering } } }));
  const handle = await openParquet({ byteLength: blob.size, slice: (a, b) => blob.slice(a, b).arrayBuffer() });
  assert.deepEqual(handle.rowGroups, [{ start: 0, rows: 2, bbox: [10, 20, 30, 40] }]);
  assert.deepEqual(handle.covering, covering);
  assert.deepEqual((await readParquet(handle, 1, 2, ['entrance'])).get('entrance', 1), { x: 30, y: 40 });
  const read = await readGeoParquet(blob);
  assert.equal(read.ok, true, JSON.stringify(read));
  assert.deepEqual(read.fc.features[1].geometry, { type: 'Point', coordinates: [30, 40] });
});

test('a Parquet file without a geometry declaration reports the absent metadata', async () => {
  const read = await readGeoParquet(parquet(points));
  assert.deepEqual(read, { ok: false, why: 'geoparquet-metadata', detail: { member: 'geo' } });
});

test('the ordinary import door recognizes Parquet bytes without an extension and carries geometry metadata', async () => {
  const blob = parquet(points, geo({ alternate: wkb(), entrance: wkb() }));
  const slices = [];
  const result = await GEO_IMPORT.readGeoFile({
    size: blob.size,
    slice(from, to) { slices.push([from, to]); return blob.slice(from, to); },
    arrayBuffer() { assert.fail('The Parquet reader asked the original file for its entire buffer'); },
  });
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.deepEqual(slices[0], [0, 7]);
  assert.ok(slices.length > 1);
  assert.equal(result.format, 'geoparquet');
  assert.equal(result.sourceCrs, 'OGC:CRS84');
  assert.equal(result.stats.geoParquet.primaryColumn, 'entrance');
  assert.deepEqual(result.fc.features[0].geometry.coordinates, [12, 60]);
});
