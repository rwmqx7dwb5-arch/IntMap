import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFileSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [mode, root, target] = process.argv.slice(2);
const sha = file => createHash('sha256').update(readFileSync(file)).digest('hex');
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const write = (file, data) => writeFileSync(file, JSON.stringify(data) + '\n');
const indexName = 'index-hist-admin-recon.json';
function detailFiles(dir) {
  const entries = read(join(dir, indexName)).sets.__HISTADMRECON;
  const chunks = new Set(Object.values(entries).flatMap(row => row[1].map(([name]) => name)));
  for (const name of chunks) assert.match(name, /^hist-admin-recon-[a-f0-9]{16}\.json$/);
  return [indexName, ...chunks];
}
if (mode === 'select-detail' || mode === 'install-detail') {
  const chosen = new Set(detailFiles(root));
  if (mode === 'install-detail') {
    for (const name of detailFiles(target)) {
      if (!chosen.has(name)) unlinkSync(join(target, name));
    }
  }
  for (const name of chosen) copyFileSync(join(root, name), join(target, name));
  process.exit(0);
}
const country = mode === 'assemble' && process.argv.length > 4 ? process.argv.slice(4) : ['ARG', 'COL', 'VEN'];
for (const code of country) assert.match(code, /^[A-Z]{3}$/);
const scopes = country.map(code => ({
  code, dir: join(root, code), report: read(join(root, code, 'report.json')),
}));
const seeds = [
  ['top-level', '6df5b138e0872df4b0854798d90ba6f93bb8ab2e8a608928c63a9df6b61133b9'],
  ['east-asia', '1d5237198a12dcee8ace50febc419bfe9ec2533688ff62ca854e46c40abc7fd6'],
  ['sasia-oceania', 'd615c6154dcacf795323bf8f22d6d1301dff32db30ef3a92568f1a82cdb97e27'],
];
assert.equal(read('scripts/histrecon/dossiers/siberia/RUS-northern-sakhalin-occupation.json').unresolved?.length ?? 0, 0);
if (mode === 'withheld') {
  write(join(root, 'withheld-config.json'), {
    seed: seeds.map(([region, digest]) => ({
      name: 'recon-withheld.' + region + '.json', path: '.cloud-input-lacar/recon-withheld.' + region + '.json.gz',
      digest, compressed: true,
    })),
    replacement: (process.argv.length > 4 ? process.argv.slice(4).map(code => {
      assert.match(code, /^[A-Z]{3}$/);
      const dir = join(root, code);
      return {dir, report: read(join(dir, 'report.json'))};
    }) : scopes).map(({dir, report}) => ({
      path: join(dir, 'withheld.json'), keys: Object.keys(report.records), digest: sha(join(dir, 'withheld.json')),
    })),
  });
} else {
  assert.equal(mode, 'assemble');
  const config = {
    baseline: { bundle: join(root, 'baseline.js'), detail: join(root, 'baseline-detail') },
    scopes: scopes.map(({code, dir}) => {
      const detail = join(dir, 'detail'), index = read(join(detail, 'index-hist-admin-recon.json'));
      const assets = detailFiles(detail);
      const stats = index.stats.__HISTADMRECON;
      assert.ok(stats.records > 0);
      assert.equal(stats.records, stats.refined, code + ' retains unrefined rows');
      const receipt = {
        country: code, revision: process.env.GITHUB_SHA, retained: [], stats,
        inputs: Object.fromEntries(['report.json', 'reconstruction.js', 'withheld.json'].map(name => [name, sha(join(dir, name))])),
        assets: Object.fromEntries(assets.map(name => [name, sha(join(detail, name))])),
      };
      const file = join(dir, 'receipt.json');
      write(file, receipt);
      return { country: code, dir, revision: receipt.revision, receiptSha256: sha(file) };
    }),
    output: join(root, 'combined'),
  };
  write(join(root, 'compose-config.json'), config);
}
