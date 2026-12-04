/* (atlas-entity-cards) the list under a map answer is one card per PLACE, joined by identifier, named in the reader's language from the source's labels,
   each figure a switch of its own. Node-only: js/atlas-entity-cards.js is pure; the page holds the same claims in tests/atlas-entity-cards.spec.js. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import './../js/safe-html.js';

const { keysOf, localName, groupEntities, cardsHtml } = await import('../js/atlas-entity-cards.js');
const esc = (s) => globalThis.IntMapSafe.html(s);
const L = (en) => en;

test('a join key comes from an identifier, never from a name', () => {
  assert.deepEqual(keysOf({ qid: 'Q42956', ref: 'R3409893' }), ['qid:Q42956', 'osm:R3409893']);
  assert.deepEqual(keysOf({ stable: 'CN-HL' }), ['unit:CN-HL']);
  assert.deepEqual(keysOf({ codes: ['PRK', 'KOR'] }), ['codes:KOR+PRK']);
  assert.deepEqual(keysOf({ names: { name: 'Harbin' } }), [], 'labels are not identity');
  assert.deepEqual(keysOf({ qid: 'Harbin', ref: 'harbin' }), [], 'malformed ids are refused, not guessed');
});

test('the card is named from the source\'s label in the reader\'s language, then the source\'s own name, then the words Atlas wrote', () => {
  const names = { name: '哈尔滨市', 'name:ja': 'ハルビン市', 'name:en': 'Harbin', 'name:zh-Hant': '哈爾濱市' };
  assert.equal(localName(names, 'ja', ['Harbin']), 'ハルビン市');
  assert.equal(localName(names, 'en', []), 'Harbin');
  assert.equal(localName(names, 'zh-Hant', []), '哈爾濱市');
  assert.equal(localName(names, 'de', ['Harbin']), '哈尔滨市', 'no label in that language: the source\'s own name, as it wrote it');
  assert.equal(localName(null, 'ja', ['', 'Yanji']), 'Yanji', 'no source labels at all: what Atlas wrote');
  const src = fs.readFileSync(new URL('../js/atlas-entity-cards.js', import.meta.url), 'utf8');
  assert.ok(!/['"]ハルビン|['"]延吉|['"]瀋陽/.test(src), 'no translation table');
});

const rec = (n, item, extra) => Object.assign({ id: 'p' + n, n, item, name: 'name' + n, canonical: 'canon' + n, role: 'role' + n, color: '#ff0000' }, extra || {});

test('a place\'s marker, outline and shading are ONE card; two items that are one place by identifier are one card; a shared name is not', () => {
  const records = [rec(1, 1, { ident: { ref: 'N1', qid: 'Q1' } }), rec(2, 2, { ident: { ref: 'R9' } }), rec(3, 3, { ident: { qid: 'Q1' } }), rec(4, 4, { name: 'Springfield' }), rec(5, 5, { name: 'Springfield' })];
  const shapes = [{ id: 's1', item: 1, want: 'area', basis: 'real', source: 'OpenStreetMap', ident: { ref: 'R100', qid: 'Q1' } }, { id: 's2', item: 2, want: 'area', basis: 'real', source: 'OpenStreetMap', ident: { ref: 'R9' } }];
  const fills = [{ item: 2, ok: true, figs: ['poly:poly_3'] }];
  const cards = groupEntities({ records, shapes, fills, tag: 'ja' });
  assert.equal(cards.length, 4, 'items 1 and 3 share Q1; the two Springfields stay two');
  const c1 = cards[0];
  assert.deepEqual(c1.recIds, ['p1', 'p3']);
  assert.deepEqual(c1.shapes.map((s) => s.id), ['s1']);
  assert.deepEqual(c1.figs.sort(), ['p1', 'p3', 's1']);
  const c2 = cards[1];
  assert.deepEqual(c2.figs.sort(), ['p2', 'poly:poly_3', 's2'], 'the shading drawn for item 2 is on item 2\'s card');
  assert.deepEqual(cards.slice(2).map((c) => c.recIds[0]), ['p4', 'p5']);
});

test('the card: the name on a line of its own, what it is under it, one switch per figure and one for the card — no re-listing', () => {
  const records = [rec(1, 1, { name: 'Yanbian', ident: { names: { name: '延边朝鲜族自治州', 'name:ja': '延辺朝鮮族自治州' } } })];
  const shapes = [{ id: 's1', item: 1, want: 'area', basis: 'real', source: 'OpenStreetMap' }];
  const cards = groupEntities({ records, shapes, fills: [], tag: 'ja' });
  const hidden = new Set(['s1']);
  const h = String(cardsHtml(cards, { esc, L, tag: 'ja', hidden: (id) => hidden.has(id), shapeText: (s) => 'real outline — ' + s.source, sourceText: null }));
  assert.match(h, /<div class="atl-ent-nm" lang="ja">延辺朝鮮族自治州<\/div><div class="atl-ent-d">role1<\/div>/);
  assert.equal((h.match(/class="atl-ent-el[ "]/g) || []).length, 2, 'the point and the outline');
  assert.match(h, /class="atl-ent-el" data-figs="s1" aria-pressed="false"/, 'a figure that is off says so');
  assert.match(h, /role="switch" aria-checked="true"[^>]*data-figs="p1 s1"/, 'the card switch holds every figure of the place');
  assert.ok(!/Shaded|塗り分け/.test(h));
  assert.equal((h.match(/延辺朝鮮族自治州/g) || []).length, 2, 'the name once on the card, once in the switch\'s label — not again per figure');
});

test('compose draws the cards and no longer lists the same places three times; a shaded outline is painted once', () => {
  const src = fs.readFileSync(new URL('../js/atlas-map-compose.js', import.meta.url), 'utf8');
  const legend = src.slice(src.indexOf('function legendHtml('), src.indexOf('function legendHtml(') + 3000);
  assert.ok(legend.includes('cardsMarkup(cards, dated)'));
  assert.ok(!/L\('Shaded', '塗り分け'/.test(legend), 'the 「塗り分け:」 re-listing is gone');
  assert.ok(!/shp\.map\(/.test(legend), 'the per-outline rows are gone (the outline is a chip on its card)');
  assert.match(src, /if \(wantFill && !shapes\.some\(\(s\) => s\.item === i \+ 1 && s\.filled\)\)/, 'the highlight painter is asked only when the outline is not drawn here');
  assert.match(src, /if \(o && o\.hidden\) return;/, 'a hidden figure is left out of the redraw');
  const css = fs.readFileSync(new URL('../js/atlas-styles.js', import.meta.url), 'utf8');
  assert.match(css, /\.atl-ent-nm\{[^}]*overflow-wrap:break-word;word-break:keep-all/, 'the name wraps between words only');
});

test('the gazetteer\'s identity and labels are kept, and it is asked in a language tag it reads', () => {
  const geo = fs.readFileSync(new URL('../js/atlas-geo-resolve.js', import.meta.url), 'utf8');
  assert.match(geo, /function _identityOf\(hit\)/);
  assert.match(geo, /IntMapLang\.htmlTag\(/, 'the app\'s `jp` is turned into `ja` before it reaches Nominatim');
  assert.equal((geo.match(/namedetails=1&extratags=1/g) || []).length, 2, 'both gazetteer calls ask for the Wikidata item');
});

test('on a dated map no present-day record names a card: not the country record, not the gazetteer\'s labels', () => {
  const src = fs.readFileSync(new URL('../js/atlas-map-compose.js', import.meta.url), 'utf8');
  const ci = src.slice(src.indexOf('const countryIdent = (it, res) => {'), src.indexOf('const countryIdent = (it, res) => {') + 900);
  assert.match(ci, /if \(era\) return own;/, 'the country record is today\'s: a map of 1900 named Qing 中華人民共和国 (measured)');
  assert.match(src, /const datedIdent = \(x\) => \{ if \(!era \|\| !x \|\| !x\.names\) return x;/);
  assert.match(src, /ident: datedIdent\(countryIdent\(it, res\)\)/);
  assert.match(src, /ident: datedIdent\(identOf\(sh\)\), filled:/);
});

/* Measured on production after the cards shipped: the same answer drawn twice gave the second card no shading — the receipt was the painter's state
   after the call minus before it, and a revision's first fill CLEARS the previous one's countries and paints its own, so «Brazil before and after» read
   as «nothing added». Evaluated, not read: a painter that clears on a new run stamp, as js/atlas-console.js's highlight does (#R489). */
test('each shaded country is its own card’s, in one answer and when the next answer repaints the same countries', async () => {
  const { makeAtlasMapCompose } = await import('../js/atlas-map-compose.js');
  /* the painter as js/atlas-console.js has it: EVERY highlight clears and repaints the union (highlight() calls clearHl()), and only a NEW run
     (`_hlAdd` → not the same stamp) drops the previous countries and moves the epoch */
  let hl = new Set(), shown = new Set(), epoch = 0, run = null;
  const dispatch = async (a) => { if (a.type !== 'highlight') return { ok: true }; const g = a.__paintRun || null; const same = g != null && g === run; run = g; if (!same) { epoch++; hl = new Set(); }
    (a.countries || []).forEach((c) => hl.add(String(c).slice(0, 3).toUpperCase())); shown = new Set(hl); return { ok: true }; };
  const src = new Map();
  const g = { layers: { hasSource: (id) => src.has(id), addSource: (id) => src.set(id, null), setSourceData: (id, d) => src.set(id, d), has: () => false, add: () => {}, setVisible: () => {}, getLayout: () => 'visible', setFilter: () => {}, setLayout: () => {}, setPaint: () => {} },
    camera: { flyTo: () => {}, fitBounds: () => {}, getZoom: () => 3 }, events: { onLayer: () => {}, on: () => {} }, render: { canvas: () => ({ style: {} }) } };
  const C = makeAtlasMapCompose({ GE: () => g, geocode: async (q) => ({ lng: 0, lat: 0, name: String(q) }), dispatch, highlightState: () => Array.from(shown).map((c) => 'hl:' + c), highlightEpoch: () => epoch });
  const ask = { title: 't', items: [{ name: 'Brazil', kind: 'country', fill: true }, { name: 'Japan', kind: 'country', fill: true }] };
  const cards = (r) => Array.from(String(r.html || '').matchAll(/<button[^>]*atl-ent-sw[^>]*>/g)).map((m) => { const d = /data-figs="([^"]*)"/.exec(m[0]); return d ? d[1].split(' ').filter((x) => /^hl:/.test(x)) : []; });
  const first = await C.run(ask);
  const second = await C.run(ask);
  assert.deepEqual(cards(first), [['hl:BRA'], ['hl:JAP']], 'in one answer each card owns only its own country (Japan does not take Brazil’s)');
  assert.deepEqual(cards(second), [['hl:BRA'], ['hl:JAP']], 'the next answer, which replaced and repainted the same countries, owns them again');
  assert.ok(epoch >= 2, 'the painter did replace between the two answers (the case the epoch is for)');
  const con = fs.readFileSync(new URL('../js/atlas-console.js', import.meta.url), 'utf8');
  const addLine = con.split('\n').find((l) => l.includes('const _hlAdd=(a)=>{')) || '';
  assert.ok(addLine.includes('if(!s) _hlEpoch++;'), 'the epoch moves where a new run replaces the highlight');
  const clearLine = con.split('\n').find((l) => l.includes('function clearHl(){')) || '';
  assert.ok(clearLine && !clearLine.includes('_hlEpoch++'), 'and not on every clearHl(): highlight() clears and repaints within one run too');
});

test('in the floating display a switch keeps its track: its colour is its state, not a plate behind letters', () => {
  const css = fs.readFileSync(new URL('../js/atlas-float.js', import.meta.url), 'utf8');
  const rules = css.split("+ '").filter((r) => /:is\(\.atl-chat \*,\.atl-ainote\):not\(/.test(r));
  assert.ok(rules.length >= 2, 'the plate-stripping rules were found');
  rules.forEach((r) => assert.match(r, /\[role=switch\],\[role=switch\] \*/, 'a switch and its knob are kept out of the plate stripping'));
});
