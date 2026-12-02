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

test('Tasmania: only the counties a source dates are drawn; the undated western counties and the islands are named, not guessed', () => {
  const T = read('scripts/histrecon/dossiers/sasia-oceania/AUS-tas-counties-1836.json');
  const F = read('scripts/histrecon/sasia-oceania/tas-county-dates.json');
  const dated = F.counties.filter((c) => c.proclaimed).map((c) => 'AUS:TAS-county:' + c.name).sort();
  assert.deepEqual(T.units.map((u) => u.id).sort(), dated);
  for (const u of T.units) {
    assert.equal(u.spans[0].from, '1836-01-15');
    assert.equal(u.spans[0].to, '1901-01-01');
    assert.ok(u.spans[0].sources.some((s) => /thelist\.tas\.gov\.au/.test(s.url)), u.id + ' cites the layer its line comes from');
  }
  const named = new Set(T.unresolved.flatMap((x) => x.atoms));
  assert.equal(named.size, F.counties.filter((c) => !c.proclaimed).length, 'every undated district is listed as unresolved');
  assert.ok(!T.unresolved.some((x) => x.atoms.includes(undefined)));
});

test('Victoria: every parish is in one county or named as unresolved, and every span says its outline is approximate', () => {
  const V = read('scripts/histrecon/dossiers/sasia-oceania/AUS-vic-counties-1849.json');
  const M = read('scripts/histrecon/sasia-oceania/vic-parish-county.json');
  assert.equal(V.units.length, 37);
  const drawn = V.units.flatMap((u) => u.spans.flatMap((s) => s.atoms));
  assert.equal(new Set(drawn).size, drawn.length, 'no parish in two counties');
  assert.equal(drawn.length, Object.keys(M.parishes).length);
  const left = new Set(M.left.map((x) => 'VIC-PAR-' + x.code));
  for (const a of drawn) assert.ok(!left.has(a), a + ' is both drawn and left out');
  const named = new Set(V.unresolved.flatMap((x) => x.atoms));
  for (const a of left) assert.ok(named.has(a), a + ' left out but not listed as unresolved');
  for (const u of V.units) {
    const s = u.spans[0];
    assert.equal(s.line && s.line.certainty, 'approximate', u.id);
    assert.equal(s.to, '1901-01-01');
    assert.ok(s.from >= '1849-01-10', u.id);
  }
  /* how each parish was decided is recorded with it */
  for (const p of Object.values(M.parishes)) assert.ok(/^(list\+map|map(\(one of listed\))?)$/.test(p.how), p.name);
});
