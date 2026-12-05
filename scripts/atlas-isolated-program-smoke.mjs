import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createComputeWorker } from './atlas-compute-worker.mjs';
import { makeIsolatedProgram } from './atlas-isolated-program.mjs';
import { makeAtlasComputeClient } from '../supabase/functions/_shared/atlas-compute-client.js';
import { makeServerCaps } from '../supabase/functions/_shared/atlas-server-caps.js';

const image = process.argv[2];
if (!image) throw new Error('Pass the built Atlas program image name.');

const secret = randomBytes(32).toString('hex');
const program = makeIsolatedProgram(image);
const worker = createComputeWorker({ secret, program, engines: program.engines });
worker.listen(0, '127.0.0.1');
await once(worker, 'listening');
const url = 'http://127.0.0.1:' + worker.address().port;
try {
  const unauthorized = await fetch(url + '/program', { method: 'POST' });
  assert.equal(unauthorized.status, 401);
  await unauthorized.body?.cancel();

  const engines = ['python', 'duckdb', 'duckdb-spatial'];
  const client = makeAtlasComputeClient({ url, secret, allowLoopback: true, programs: engines });
  assert.deepEqual((await client.health()).programs, engines);
  const python = await client.program({
    engine: 'python',
    inputs: [[{ n: 4 }, { n: 13 }]],
    outputs: ['sum.txt'],
    code: [
      'from pathlib import Path',
      'import socket',
      'result = dict(total=sum(row["n"] for row in rows(0)), interfaces=socket.if_nameindex())',
      'Path("sum.txt").write_text(str(result["total"]))',
    ].join('\n'),
  });
  assert.equal(python.result.total, 17);
  assert.deepEqual(python.result.interfaces.map(([, name]) => name), ['lo']);
  assert.equal(Buffer.from(python.files[0].content, 'base64').toString(), '17');
  assert.ok(python.resources.program.rssBytes > 0);

  const sql = await client.program({
    engine: 'duckdb', code: 'SELECT SUM(n)::INTEGER AS total FROM file_0',
    files: [{ name: 'sample.csv', content: 'n\n3\n28\n' }],
  });
  assert.deepEqual(sql.result, [{ total: 31 }]);

  const collection = (features, dataset) => ({ type: 'FeatureCollection', features, intmap: { dataset } });
  const feature = (id, coordinates) => ({
    type: 'Feature', id, properties: { mass: 4 }, geometry: coordinates ? { type: 'Point', coordinates } : null,
  });
  const lane = makeServerCaps({ executor: client });
  const spatial = await lane.run('compute.run', {
    engine: 'duckdb-spatial', outputs: ['covered.ndjson'],
    inputs: [collection([feature('inside', [1, 1]), feature('boundary', [2, 1, 3]),
      feature('xyzm', [1, 1, 5, 9]), feature('missing', null)],
    { crs: 'EPSG:4326', sourceCrs: 'EPSG:6677', fields: [{ name: 'mass', unit: 'kg' }] }),
    collection([{
      type: 'Feature', id: 'region', properties: {},
      geometry: { type: 'Polygon', coordinates: [[[0, 0], [2, 0], [2, 2], [0, 2], [0, 0]]] },
    }])],
    code: 'SELECT p.row_index, p.geometry_status, ST_Within(p.geometry, z.geometry) AS inside, ST_Z(p.geometry) AS altitude '
      + 'FROM input_0_geo p CROSS JOIN input_1_geo z ORDER BY p.row_index',
  });
  assert.equal(spatial.ok, true, spatial.text);
  const geometry = spatial.data.result;
  assert.equal(spatial.data.provenance.language, 'duckdb-spatial');
  assert.deepEqual(geometry.result, { file: 'covered.ndjson', format: 'ndjson', rows: 4 });
  const rows = Buffer.from(geometry.files[0].content, 'base64').toString().trim().split('\n').map(JSON.parse);
  assert.deepEqual(rows.map(row => [row.geometry_status, row.inside, row.altitude]), [
    ['available', true, null], ['available', false, 3], ['unsupported_dimensions', null, null], ['missing', null, null],
  ]);
  assert.deepEqual(geometry.spatialInputs[0].coverage, { available: 2, unsupported_dimensions: 1, missing: 1 });
  assert.equal(geometry.spatialInputs[0].model, 'planar');
  assert.equal(geometry.spatialInputs[0].sourceCrs, 'EPSG:6677');
  assert.equal(geometry.spatialInputs[0].fields[0].unit, 'kg');
  const next = await client.program({
    engine: 'python',
    code: 'from pathlib import Path\nresult = Path("sum.txt").exists()',
  });
  assert.equal(next.result, false);
  console.log('Atlas compute container passed authentication, Python, DuckDB, Spatial, file handoff, network and fresh state checks.');
} finally {
  await new Promise((resolve, reject) => worker.close(error => error ? reject(error) : resolve()));
}
