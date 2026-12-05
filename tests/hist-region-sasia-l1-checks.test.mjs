/* tests/hist-region-sasia-l1-checks.test.mjs — the counties of colonial New South Wales (hist-region-sasia).

   Before federation the era map draws each Australian colony as its own polity, so the colony's first level is its
   counties (scripts/histrecon/atoms/au-cadastre.mjs). These checks hold the facts the dossier states to the
   source table it was written from, and the pinned atom set to its own rule — offline (the catalogue lock). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkDossier, norm } from '../scripts/histrecon/dossier-check.mjs';
import { reduce, LAYERS, SET } from '../scripts/histrecon/atoms/au-cadastre.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const D = read('scripts/histrecon/dossiers/sasia-oceania/AUS-nsw-counties-1829.json');
const YEARS = read('scripts/histrecon/sasia-oceania/nsw-county-years.json');
const LOCK = read('scripts/histrecon/atoms/catalogue-lock-sasia-oceania.json');
const AUS = read('scripts/histrecon/dossiers/AUS.json');

test('the NSW counties dossier passes the dossier rules on the locked catalogue, with every county once', () => {
  const ids = LOCK.sets[SET] && LOCK.sets[SET].AUS;
  assert.ok(ids && ids.length, 'the catalogue lock names the au-cadastre atoms (run the full build)');
  const cat = { AUS: ids.map((x) => (Array.isArray(x) ? { id: x[0], group: x[1] } : typeof x === 'string' ? { id: x } : x)) };
  const r = checkDossier(D, cat);
  assert.deepEqual(r.err, []);
  assert.equal(D.units.length, 141);
  assert.equal(new Set(D.units.flatMap((u) => u.spans.flatMap((s) => s.atoms))).size, 141, 'one atom per county, none shared');
});

test('each county is drawn from its year of erection (never before the 1829 division) and ends at federation', () => {
  const byName = new Map(YEARS.counties.map((c) => [c.name.replace(/ /g, '_'), c]));
  for (const u of D.units) {
    const c = byName.get(u.id.split(':').pop());
    assert.ok(c, u.id);
    const [s] = u.spans;
    const want = +c.erected <= 1829 ? '1829-10-17' : c.erected;
    assert.equal(s.from, want, u.id + ' starts when the source says it was erected');
    assert.equal(s.precision, want.length === 4 ? 'year' : 'day', u.id + ' claims no more precision than the source gives');
    assert.equal(s.to, '1901-01-01', u.id);
    assert.ok(s.sources.some((x) => /oldid=1388384471/.test(x.url)), u.id + ' cites the pinned table');
    assert.ok(s.sources.some((x) => x.url === LAYERS[0].url), u.id + ' cites the layer its line comes from');
  }
});

test('the colonial counties end the day the States begin — the same land is never answered twice', () => {
  assert.equal(D.scope.to, '1900-12-31');
  assert.equal(AUS.scope.from, '1901-01-01');
  /* every county not yet erected is named as unresolved, not silently missing */
  const later = D.units.filter((u) => u.spans[0].from !== '1829-10-17');
  const named = new Set(D.unresolved.flatMap((x) => x.atoms));
  for (const u of later) assert.ok(named.has(u.spans[0].atoms[0]), u.id + ' before its erection is listed');
  for (const x of D.unresolved) assert.ok(norm(x.to) > norm(x.from));
});

test('the pin is a property of the content, not of the order the service answers in', () => {
  const L = { ...LAYERS[0] };
  const f = (id, name, x) => ({ type: 'Feature', properties: { cadid: id, countyname: name }, geometry: { type: 'Polygon', coordinates: [[[x, 0], [x + 1, 0], [x + 1, 1], [x, 0]]] } });
  const a = reduce(L, { features: [f(2, 'B', 1), f(1, 'A', 0)] });
  const b = reduce(L, { features: [f(1, 'A', 0), f(2, 'B', 1)] });
  assert.equal(a.sha256, b.sha256);
  /* a moved line is a different answer */
  const c = reduce(L, { features: [f(1, 'A', 0), f(2, 'B', 1.001)] });
  assert.notEqual(a.sha256, c.sha256);
  /* coordinates are kept to 1e-7° — float noise below that does not change the pin */
  const d = reduce(L, { features: [f(1, 'A', 0 + 1e-10), f(2, 'B', 1)] });
  assert.equal(a.sha256, d.sha256);
});

test('Tasmania: all 18 counties are drawn — the 1836 eleven from the proclamation, the western seven from 1860 — and only what no source settles is undrawn', () => {
  const T = read('scripts/histrecon/dossiers/sasia-oceania/AUS-tas-counties-1836.json');
  const F = read('scripts/histrecon/sasia-oceania/tas-county-dates.json');
  const counties = F.counties.filter((c) => !/^(Flinders|King)$/.test(c.name));
  assert.equal(counties.length, 18);
  assert.deepEqual(T.units.map((u) => u.id).sort(), counties.map((c) => 'AUS:TAS-county:' + c.name).sort());
  for (const u of T.units) {
    const c = counties.find((x) => 'AUS:TAS-county:' + x.name === u.id);
    /* the eleven proclaimed 1836-01-15 begin that day; the western seven begin in the first full year after all are shown on the contemporary map */
    assert.equal(u.spans[0].from, c.proclaimed ? '1836-01-15' : '1860', u.id);
    assert.equal(u.spans[0].to, '1901-01-01');
    if (!c.proclaimed) assert.ok(u.spans[0].sources.some((s) => s.url === F.westernEvidence.map1859.url), u.id + ' cites the 1859 county map');
    assert.ok(u.spans[0].sources.some((s) => /thelist\.tas\.gov\.au/.test(s.url)), u.id + ' cites the layer its line comes from');
  }
  /* every record of what is not drawn carries an allowed reason and its evidence (check:histnotdrawn) */
  for (const x of T.unresolved) {
    assert.ok(['stated-otherwise', 'unstated-in-every-source'].includes(x.reason), x.what);
    assert.ok(!x.atoms.includes(undefined), x.what);
    if (x.reason === 'unstated-in-every-source') assert.ok(new Set(x.searched.map((s) => s.url)).size >= 2, x.what + ' names at least two sources read');
  }
  const islands = T.unresolved.find((x) => x.what.includes('Bass Strait'));
  assert.ok(islands.searched.some((s) => s.url === F.islandEvidence.sales1891To1900.url), 'late colonial land returns list both islands');
  assert.equal(islands.reason, 'unstated-in-every-source');
  const lincoln = T.units.find((u) => u.id === 'AUS:TAS-county:Lincoln').spans[0].atoms[0];
  const saleDate = '1839-11-22';
  const claimedAbsent = T.unresolved.some((x) => x.reason === 'stated-otherwise' && x.atoms.includes(lincoln)
    && norm(x.from) <= saleDate && saleDate < norm(x.to));
  assert.equal(claimedAbsent, false, 'the 1839 sale notice already used the name Lincoln for land by the River Nive');
});

test('Victoria: the 37 counties, one county polygon each, checked against the independent parish reading', () => {
  const V = read('scripts/histrecon/dossiers/sasia-oceania/AUS-vic-counties-1849.json');
  const M = read('scripts/histrecon/sasia-oceania/vic-parish-county.json');
  const cat = { AUS: LOCK.sets[SET].AUS.map(([id, group]) => ({ id, group })) };
  assert.equal(cat.AUS.filter((a) => a.group === 'VIC').length, 37, 'the regional lock pins each Victorian county');
  assert.deepEqual(checkDossier(V, cat).err, [], 'Victoria spans and counties agree with the regional lock');
  const layer = LAYERS.find((x) => x.group === 'VIC');
  assert.ok(layer, 'the county source is registered');
  assert.equal(layer.licence, 'unknown');
  assert.match(layer.sha256, /^[0-9a-f]{64}$/);
  assert.equal(V.units.length, 37);
  const spans = V.units.flatMap((u) => u.spans);
  assert.equal(spans.length, 52);
  assert.ok(spans.every((s) => s.sources.some((x) => x.url === layer.url)), 'each span cites its county geometry');
  const drawn = spans.flatMap((s) => s.atoms);
  assert.equal(new Set(drawn).size, 37, 'one polygon per county, none shared');
  const bundleWindow = {};
  new Function('window', fs.readFileSync(path.join(ROOT, 'data/hist-admin-recon-sasia-oceania.js'), 'utf8'))(bundleWindow);
  const shipped = bundleWindow.__HISTADMRECON_SASIA_OCEANIA.feats.filter(f => f[10] === 'recon:AUS-vic-counties-1849');
  assert.equal(shipped.length, spans.length);
  for (const u of V.units) {
    assert.equal(u.names.en, 'County of ' + u.id.split(':').pop().replaceAll('_', ' '));
    const rows = shipped.filter(f => f[11] === u.id);
    assert.equal(rows.length, u.spans.length, u.id);
    assert.ok(rows.every(f => f[0] === u.names.en && f[9].en === u.names.en), u.id);
    assert.ok(u.spans[0].from >= '1849-01-10', u.id);
    assert.equal(u.spans.at(-1).to, '1901-01-01');
    for (const [i, s] of u.spans.entries()) {
      assert.deepEqual(s.atoms, ['VIC-CTY-' + u.id.split(':').pop()], u.id + ' uses its own polygon');
      assert.equal(s.precision, 'day');
      if (i) assert.equal(u.spans[i - 1].to, s.from, u.id + ' is continuous across the amendment');
      if (u.spans.length > 1) assert.equal(s.line?.certainty, 'approximate', u.id + ' has a known amendment');
    }
  }
  const byName = new Map(V.units.map((u) => [u.id.split(':').pop(), u.spans]));
  for (const name of ['Bourke', 'Grant', 'Normanby']) {
    assert.deepEqual(byName.get(name).map((s) => s.from), ['1849-01-10', '1853-06-22'], name + ' predates the later definition');
  }
  assert.deepEqual(byName.get('Bendigo').map((s) => s.from), ['1869-07-09', '1870-03-18', '1871-02-24']);
  assert.deepEqual(byName.get('Buln_Buln').map((s) => s.from), ['1871-02-24', '1881-02-25', '1894-10-05']);
  const count = (day) => V.units.filter((u) => u.spans.some((s) => s.from <= day && day < s.to)).length;
  assert.equal(count('1849-01-10'), 16);
  assert.equal(count('1871-02-23'), 18);
  assert.equal(count('1871-02-24'), 37);
  assert.equal(count('1901-01-01'), 0);
  /* the layer has no stated licence and no stated method, so it is held to a reading that does not come from it */
  assert.ok(M.check.agree / M.check.assigned >= 0.99, 'the layer agrees with the parish reading for at least 99% of the parishes both sources settle');
  assert.equal(M.check.disagree.length, M.check.assigned - M.check.agree);
  /* a county not yet proclaimed is named, with the source that says so */
  const named = new Set(V.unresolved.flatMap((x) => x.atoms));
  for (const u of V.units.filter((x) => x.spans[0].from !== '1849-01-10')) assert.ok(named.has(u.spans[0].atoms[0]), u.id);
  for (const x of V.unresolved) assert.equal(x.reason, 'stated-otherwise', x.what);
});
