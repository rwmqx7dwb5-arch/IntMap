import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createComputeWorker } from './atlas-compute-worker.mjs';
import { makeIsolatedProgram } from './atlas-isolated-program.mjs';
import { makeAtlasComputeClient } from '../supabase/functions/_shared/atlas-compute-client.js';

const image = process.argv[2];
if (!image) throw new Error('Pass the built Atlas program image name.');

const secret = randomBytes(32).toString('hex');
const worker = createComputeWorker({ secret, program: makeIsolatedProgram(image) });
worker.listen(0, '127.0.0.1');
await once(worker, 'listening');
const url = 'http://127.0.0.1:' + worker.address().port;
try {
  const unauthorized = await fetch(url + '/program', { method: 'POST' });
  assert.equal(unauthorized.status, 401);
  await unauthorized.body?.cancel();

  const client = makeAtlasComputeClient({ url, secret, allowLoopback: true, programs: ['python', 'duckdb'] });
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
  const next = await client.program({
    engine: 'python',
    code: 'from pathlib import Path\nresult = Path("sum.txt").exists()',
  });
  assert.equal(next.result, false);
  console.log('Atlas compute container passed authentication, Python, DuckDB, file handoff, network and fresh state checks.');
} finally {
  await new Promise((resolve, reject) => worker.close(error => error ? reject(error) : resolve()));
}
