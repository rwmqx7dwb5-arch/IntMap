import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { INLAND_KM, markRing, water } from '../scripts/build-border-coast.mjs';

const temp = process.env.RUNNER_TEMP;
if (!temp || process.env.GITHUB_ACTIONS !== 'true') throw new Error('This scoped receipt runs in GitHub Actions');
const out = join(temp, 'intmap-dev-job', 'reviewed-detail-delta');
const detail = 'data/border-detail', row = 'data/hist-admin1.js';
const prior = join(temp, 'prior-hist-admin1.js');
const node = args => execFileSync(process.execPath, args, {
  stdio: 'inherit', env: { ...process.env, INTMAP_DATA_STORE: join(temp, 'intmap-data') },
});
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
function read(path, global) {
  const w = {};
  new Function('window', readFileSync(path, 'utf8'))(w);
  return w[global];
}

copyFileSync(row, prior);
node(['scripts/data-assets.mjs', 'materialize', 'border-detail']);
const oldFiles = new Set(readdirSync(detail));
const oldIndex = hash(readFileSync(join(detail, 'index.json')));
node(['scripts/build-hist-admin1.mjs', '--reviewed-geometry']);
node(['scripts/build-border-detail.mjs', '--reindex-reviewed', 'hist-admin1', '--was', prior]);
const before = read(prior, '__HISTADM1'), after = read(row, '__HISTADM1');
const coastPath = 'data/border-coast.js';
const coast = read(coastPath, '__IMBCOAST');
const info = coast.sets.ha;
if (info.rings !== before.rings.length) throw new Error('Prior ring counts do not agree');
const previous = new Map(before.rings.map((r, i) => [JSON.stringify(r), info.draw[i]]));
const coastWater = water();
info.rings = after.rings.length;
let measured = 0;
info.draw = after.rings.map(ring => {
  const key = JSON.stringify(ring);
  if (previous.has(key)) return previous.get(key);
  measured++;
  return markRing(coastWater, ring, info.inlandKm || INLAND_KM);
});
writeFileSync(coastPath, 'window.__IMBCOAST=' + JSON.stringify(coast) + ';\n');
node(['scripts/build-hist-admin1.mjs', '--check']);
node(['--input-type=module', '-e', "import { check } from './scripts/build-border-detail.mjs'; check();"]);
node(['--test', 'tests/rsfsr-arctic-administration-checks.test.mjs']);

const finalFiles = new Set(readdirSync(detail));
const put = ['index.json', ...[...finalFiles].filter(file => !oldFiles.has(file))].sort();
const remove = [...oldFiles].filter(file => !finalFiles.has(file)).sort();
mkdirSync(out, { recursive: true });
const contents = {};
for (const name of put) {
  const from = join(detail, name);
  contents[name] = hash(readFileSync(from));
  copyFileSync(from, join(out, name));
}
writeFileSync(join(out, 'review.json'), JSON.stringify({
  priorRows: hash(readFileSync(prior)), publishedRows: hash(readFileSync(row)), oldIndex, contents, remove,
  measuredCoastRings: measured, coast: hash(readFileSync(coastPath)),
}, null, 2) + '\n');
