import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [mode, temp] = process.argv.slice(2);
const dir = country => join(temp, 'hist-scopes', country);
const work = name => join(temp, name);
const sha = raw => createHash('sha256').update(raw).digest('hex');
const read = name => readFileSync(name);
const json = name => JSON.parse(read(name));
const bundle = name => {
  const text = read(name).toString('utf8');
  return JSON.parse(text.slice(text.indexOf('=') + 1, text.lastIndexOf(';')));
};
const pin = (path, expected) => assert.equal(sha(read(path)), expected, path);
const scope = [
  ['FRA','fae266fd4d3c4ca913042a9ed01142870ff17eb3','10a18a0dfa73fee2f4adeaf503380364b66663fbf81016c6a90a9f4965943b5c'],
  ['CHL','fae266fd4d3c4ca913042a9ed01142870ff17eb3','91da53b6c7b1054640f29205676bf5aadbcbbb90fa3d96ae36aa6194dd283ecc'],
  ['COL','da28d265cd1b8dfc18dff3f3c9496d5d15953b41','261868fcb0747a6af8165efa66dea441b2e613043ddd2f17af60cfa7d22f2e18'],
];
if (mode === 'inputs') {
  pin(join(dir('COL'),'admin-dates.patch'),'2823b4f2768cb86c3a69a05445c0ac13fa1d32dec95c4e0dc67c044cf381dd8c');
  writeFileSync(work('hist-compose.json'), JSON.stringify({
    baseline: { bundle: 'data/hist-admin-recon.js', detail: 'data/border-detail' },
    scopes: scope.map(([country, revision, receiptSha256]) => ({ country, revision, receiptSha256, dir: dir(country) })),
    output: work('hist-recon-combined'),
  }));
} else if (mode === 'compare-dates') {
  const baseline = bundle(work('hist-base-admin1.js'));
  const corrected = bundle('data/hist-admin1.js');
  assert.deepEqual(baseline.rings, corrected.rings);
  assert.equal(corrected.feats.length, baseline.feats.length);
  const audited = new Map([
    [2857927, { field: 5, old: [2018,2,14], date: [2018,9,6], raw: '2018-02-14', edge: 'end' }],
    [2898350, { field: 2, old: [1905,1,1], date: [1910,5,1], raw: '1905', edge: 'start' }],
  ]);
  const seen = new Set();
  for (const [i, row] of baseline.feats.entries()) {
    const fresh = corrected.feats[i], rule = audited.get(row[10]);
    if (!rule) assert.deepEqual(fresh, row, 'Unexpected administrative change at ' + row[10]);
    else {
      assert.deepEqual(row.slice(rule.field,rule.field+3), rule.old);
      const expectation = row.slice();
      expectation.splice(rule.field,3,...rule.date);
      assert.deepEqual(fresh, expectation);
      assert.equal(corrected.dates[row[10]][rule.edge].raw, rule.raw);
      seen.add(row[10]);
    }
  }
  assert.equal(seen.size,audited.size);
  for (const [id,date] of Object.entries(corrected.dates)) {
    if (!audited.has(+id)) assert.deepEqual(date, baseline.dates[id], 'Unexpected source date for ' + id);
  }
  for (const line of corrected.lines) {
    if (!audited.has(line.id)) assert.ok(baseline.lines.some(entry => JSON.stringify(entry) === JSON.stringify(line)));
  }
} else if (mode === 'verify-colombia') {
  const country = 'COL', base = bundle('data/hist-admin-recon.js');
  const checked = bundle(join(dir(country), 'reconstruction.js'));
  const fresh = bundle(work('hist-colombia-reconstruction.js'));
  const accepted = new Set(Object.keys(json(join(dir(country), 'report.json')).records).map(id => 'recon:' + id));
  const prior = new Set(base.feats.filter(row => row[12] === country).map(row => row[10]));
  function expanded(data, use) {
    return data.feats.filter(use).map(row => [
      ...row.slice(0, 8), row[8].map(polygon => polygon.map(index => data.rings[index])), ...row.slice(9),
    ]);
  }
  const expected = [...expanded(base, row => prior.has(row[10]) && !accepted.has(row[10])), ...expanded(checked, () => true)];
  const orderFree = rows => rows.map(row => sha(JSON.stringify(row))).sort();
  assert.deepEqual(orderFree(expanded(fresh, () => true)), orderFree(expected),
    'Latest COL must reproduce every previously checked outline, ownership date and source ID before reusing detail');
  console.log(JSON.stringify({ country, exactRows: expected.length, carriedDossiers: [...prior].filter(id => !accepted.has(id)) }));
} else if (mode === 'withheld') {
  const known = [
    ['top-level','6df5b138e0872df4b0854798d90ba6f93bb8ab2e8a608928c63a9df6b61133b9'],
    ['east-asia','1d5237198a12dcee8ace50febc419bfe9ec2533688ff62ca854e46c40abc7fd6'],
    ['sasia-oceania','d615c6154dcacf795323bf8f22d6d1301dff32db30ef3a92568f1a82cdb97e27'],
  ];
  const seed = known.map(([part,digest]) => {
    const name = 'recon-withheld.' + part + '.json';
    return { name, digest, path: join('.cloud-input-regions', name+'.gz'), compressed: true };
  });
  const replacement = scope.filter(([country]) => country !== 'COL').map(([country]) => {
    const provenance = json(join(dir(country),'receipt.json'));
    const report = json(join(dir(country),'report.json'));
    return { path:join(dir(country),'withheld.json'), digest: provenance.inputs['withheld.json'], keys:Object.keys(report.records) };
  });
  for (const country of ['ARG','VEN']) {
    const path = work('hist-withheld-'+country+'.json');
    const report = json(work('hist-report-'+country+'.json'));
    replacement.push({ path, digest:sha(read(path)), keys:Object.keys(report.records) });
  }
  const colPath = work('hist-colombia-withheld.json');
  const colReport = json(work('hist-colombia-report.json'));
  replacement.push({ path: colPath, digest: sha(read(colPath)), keys: Object.keys(colReport.records) });
  const regenerated = bundle(work('hist-chile-reconstruction.js'));
  const proved = bundle(join(dir('CHL'),'reconstruction.js'));
  for (const field of ['feats','rings','dates','sources']) assert.deepEqual(regenerated[field], proved[field], 'CHL ' + field);
  assert.deepEqual(json(work('hist-chile-withheld.json')).units, json(join(dir('CHL'),'withheld.json')).units);
  const shifted = json(work('hist-chile-report.json'));
  assert.ok(!shifted.records.CHL.withheld.some(entry => entry.from === '2018-02-14'), 'Early OHM end still constrains the Chile dossier');
  writeFileSync(work('hist-withheld-config.json'), JSON.stringify({ seed, replacement }));
} else {
  throw new Error('Unknown integration action: ' + mode);
}
