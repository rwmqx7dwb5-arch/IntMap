import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, linkSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [configPath] = process.argv.slice(2);
const config = JSON.parse(readFileSync(configPath, 'utf8'));
const { IntMapBorderCoast: { geometryKey } } = await import(pathToFileURL(resolve('js/border-coast.js')));
const FAMILY = 'hist-admin-recon';
const INDEX = 'index-' + FAMILY + '.json';
const GLOBAL = '__HISTADMRECON';
const sha256 = raw => createHash('sha256').update(raw).digest('hex');
const read = path => readFileSync(path, 'utf8');
const json = path => JSON.parse(read(path));
const bundle = body => JSON.parse(body.slice(body.indexOf('=') + 1, body.lastIndexOf(';')));
const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const shapeOf = (data, feature) => feature[8].map(poly => poly.map(i => data.rings[i]));
const dateOf = f => f[2] * 10000 + f[3] * 100 + f[4];

function input(name, data, dir) {
  const index = json(join(dir, INDEX));
  const entries = index.sets[GLOBAL];
  assert.equal(index.stats[GLOBAL].records, data.feats.length, name);
  return { name, data, dir, index, entries };
}
function unpackRows(source) {
  return source.data.feats.map((feature, row) => ({ source, feature, row,
    shape: shapeOf(source.data, feature), date: source.data.dates[row] }));
}
function verifiedScope({ country, dir, revision, receiptSha256 }) {
  const receiptPath = join(dir, 'receipt.json');
  assert.equal(sha256(readFileSync(receiptPath)), receiptSha256, country + ' receipt');
  const receipt = json(receiptPath);
  assert.equal(receipt.country, country);
  assert.equal(receipt.revision, revision);
  for (const [name, digest] of Object.entries(receipt.inputs)) {
    assert.ok(['report.json', 'reconstruction.js', 'withheld.json'].includes(name));
    assert.equal(sha256(readFileSync(join(dir, name))), digest, country + ' ' + name);
  }
  for (const [name, digest] of Object.entries(receipt.assets)) {
    assert.ok(name === INDEX || /^hist-admin-recon-[a-f0-9]{16}\.json$/.test(name));
    assert.equal(sha256(readFileSync(join(dir, 'detail', name))), digest, country + ' ' + name);
  }
  const report = json(join(dir, 'report.json'));
  const keys = new Set(Object.keys(report.records).map(k => 'recon:' + k));
  assert.ok(keys.size);
  const data = bundle(read(join(dir, 'reconstruction.js')));
  assert.ok(data.feats.length && data.feats.every(f => f[12] === country && keys.has(f[10])));
  const withheld = json(join(dir, 'withheld.json'));
  assert.ok(withheld.units.every(u => keys.has('recon:' + u.key)));
  const source = input(country, data, join(dir, 'detail'));
  assert.deepEqual(source.index.stats[GLOBAL], receipt.stats);
  assert.equal(receipt.retained.length, 0, country + ' is expected to have source detail for every row');
  return { source, keys, withheld };
}
const base = input('existing base', bundle(read(config.baseline.bundle)), config.baseline.detail);
const scopes = config.scopes.map(verifiedScope);
const replaced = new Set(scopes.flatMap(s => [...s.keys]));
assert.equal(replaced.size, scopes.reduce((sum, s) => sum + s.keys.size, 0), 'Overlapping dossier inputs');
for (const { source } of scopes) {
  for (const field of ['v', 'tolerance', 'decimals', 'levels', 'dateSemantics', 'reconstructed']) {
    assert.deepEqual(source.data[field], base.data[field], source.name + ' metadata ' + field);
  }
  for (const field of ['global', 'targetTolerance', 'inlandKm', 'licence', 'file']) {
    assert.deepEqual(source.index[field], base.index[field], source.name + ' detail ' + field);
  }
}

const kept = unpackRows(base).filter(({ feature }) => !replaced.has(feature[10]));
const delivered = scopes.flatMap(({ source }) => unpackRows(source));
const rows = [...kept, ...delivered].sort(({ feature: a }, { feature: b }) =>
  dateOf(a) - dateOf(b) || cmp(a[12], b[12]) || cmp(a[11], b[11]));
const rings = [], feats = [], dates = {}, sources = {};
const ringIndexes = new Map(), detailEntries = {}, chunks = new Map(), provenance = new Map();
function intern(ring) {
  assert.ok(ring?.length >= 4, 'Invalid polygon ring');
  const key = JSON.stringify(ring);
  if (!ringIndexes.has(key)) ringIndexes.set(key, rings.push(ring) - 1);
  return ringIndexes.get(key);
}
for (const { source, feature, row, shape, date } of rows) {
  const i = feats.length;
  const [key, id] = feature.slice(10, 12);
  const citation = source.data.sources[key];
  assert.ok(citation && date?.start, source.name + ' missing citation/date for ' + id);
  if (sources[key]) assert.deepEqual(sources[key], citation);
  sources[key] ??= citation;
  dates[i] = date;
  const copy = feature.slice();
  copy[8] = shape.map(poly => poly.map(intern));
  feats.push(copy);
  const entry = source.entries[row];
  if (!entry) {
    assert.equal(source, base, 'Scoped row without verified detail: ' + id);
    continue;
  }
  const fingerprint = geometryKey(shape);
  assert.equal(entry[0], fingerprint, source.name + ' coarse geometry mismatch ' + id);
  const allowed = provenance.get(fingerprint) ?? new Set();
  allowed.add(JSON.stringify([key, id]));
  provenance.set(fingerprint, allowed);
  detailEntries[i] = structuredClone(entry);
  for (const [name] of entry[1]) {
    const chunk = chunks.get(name) ?? { dir: source.dir, needed: new Set() };
    chunk.needed.add(fingerprint);
    chunks.set(name, chunk);
  }
}
const final = { ...base.data, sources, dates, rings, feats };
const output = config.output;
assert.ok(!existsSync(output), 'Refusing to replace an existing output');
const detailDir = join(output, 'detail');
mkdirSync(detailDir, { recursive: true });
const renames = new Map(), uniqueChunks = new Map();
for (const [name, { dir, needed }] of chunks) {
  const file = join(dir, name), body = read(file), chunk = JSON.parse(body);
  assert.equal(name, FAMILY + '-' + sha256(body.trimEnd()).slice(0, 16) + '.json');
  for (const fingerprint of needed) {
    assert.ok(Array.isArray(chunk.lines[fingerprint]), name + ' missing strokes');
    assert.ok(provenance.get(fingerprint).has(JSON.stringify(chunk.records[fingerprint])), name + ' unverified source');
  }
  const unchanged = Object.keys(chunk.lines).length === needed.size;
  const filter = pairs => Object.fromEntries(Object.entries(pairs).filter(([fp]) => needed.has(fp)));
  const clean = unchanged ? chunk : { ...chunk, lines: filter(chunk.lines), records: filter(chunk.records) };
  const raw = unchanged ? body : JSON.stringify(clean) + '\n';
  const next = FAMILY + '-' + sha256(raw.trimEnd()).slice(0, 16) + '.json';
  if (!uniqueChunks.has(next)) {
    const outputPath = join(detailDir, next);
    if (unchanged) linkSync(file, outputPath);
    else writeFileSync(outputPath, raw, { flag: 'wx' });
    const vertices = Object.values(clean.lines).flat().reduce((sum, line) => sum + line.length, 0);
    uniqueChunks.set(next, { vertices, bytes: Buffer.byteLength(raw) });
  }
  renames.set(name, next);
}
for (const entry of Object.values(detailEntries)) for (const part of entry[1]) part[0] = renames.get(part[0]);
const records = feats.length, refined = Object.keys(detailEntries).length;
const stats = { records, refined, retained: records - refined, chunks: uniqueChunks.size, bytes: 0, vertices: 0 };
for (const measures of uniqueChunks.values()) {
  stats.bytes += measures.bytes;
  stats.vertices += measures.vertices;
}
const detailSources = Object.fromEntries(Object.entries(sources)
  .map(([key, citation]) => [key, { publisher: citation.publisher, licence: citation.licence }]));
writeFileSync(join(detailDir, INDEX), JSON.stringify({ ...base.index, decimals: Math.max(base.index.decimals, ...scopes.map(({ source }) => source.index.decimals)), sources: detailSources,
  sets: { [GLOBAL]: detailEntries }, stats: { [GLOBAL]: stats } }) + '\n');
writeFileSync(join(output, 'reconstruction.js'), 'window.' + GLOBAL + '=' + JSON.stringify(final) + ';\n');
const result = { kept: kept.length, replaced: base.data.feats.length - kept.length, delivered: delivered.length,
  dossiers: [...replaced].sort(), detail: stats };
writeFileSync(join(output, 'merge-receipt.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result));
