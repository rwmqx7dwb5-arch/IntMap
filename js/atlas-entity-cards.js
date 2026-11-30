/* ============================================================================
 *  IntMap · WHAT AN ANSWER PUT ON THE MAP, ONE CARD PER PLACE        (js/atlas-entity-cards.js)
 * ----------------------------------------------------------------------------
 *  (atlas-entity-cards) The list under a map answer used to be three lists of the same places: the numbered markers, then every
 *  outline again (「延吉市 · 実際の形 — OpenStreetMap」), then every shaded area again (「塗り分け: …」). Each row was a FIGURE; the reader
 *  thinks in PLACES. This file turns the figures of one answer into one card per place:
 *    · one card collects the place's marker, its outline and its shading — and two items that are the same place (the same Wikidata
 *      item, the same OSM element, the same first-level unit, the same country) are one card. They are joined by IDENTIFIER, never by
 *      spelling: 「Harbin」 and 「哈尔滨市」 are one place because the gazetteer says so, and two places that share a name stay two;
 *    · the card is named in the reader's language from the source's own labels (OSM `name:ja`, …), and falls back to the source's name
 *      and then to the words Atlas wrote — no translation table here (CONSTITUTION.md §7: a source's labels are carried as the source wrote them);
 *    · every figure on the card is a switch of its own, and the card has one switch for all of them.
 *  Pure: no DOM, no engine. js/atlas-map-compose.js gives it the records and paints/hides the figures; tests/atlas-entity-cards-checks.test.mjs holds it.
 * ==========================================================================*/

/** the identifiers a figure carries, as join keys: the strongest first. A key is never derived from a name. */
export function keysOf(ident) {
  const k = [];
  if (!ident || typeof ident !== 'object') return k;
  if (ident.qid && /^Q\d+$/.test(String(ident.qid))) k.push('qid:' + ident.qid);
  if (ident.ref && /^[NWR]\d+$/.test(String(ident.ref))) k.push('osm:' + ident.ref);
  if (ident.stable) k.push('unit:' + ident.stable);
  if (Array.isArray(ident.codes) && ident.codes.length) k.push('codes:' + ident.codes.slice().sort().join('+'));
  return k;
}

/** the source's label in the reader's language (`tag` is BCP-47: 'ja', 'zh-Hant' …), else the source's own name, else the fallbacks in order */
export function localName(names, tag, fallbacks) {
  const n = (names && typeof names === 'object') ? names : null;
  if (n && tag) {
    const t = String(tag);
    const tries = [t, t.toLowerCase(), t.split('-')[0]];
    for (const x of tries) { const v = n['name:' + x]; if (v && String(v).trim()) return String(v).trim(); }
  }
  if (n && n.name && String(n.name).trim()) return String(n.name).trim();
  for (const f of fallbacks || []) if (f && String(f).trim()) return String(f).trim();
  return '';
}

/**
 * groupEntities({ records, shapes, fills, tag }) -> [entity]
 *   records: [{id, n, item, name, canonical, role, color, ident?, asOf?, source?, provenance?}]   — the numbered markers, in order
 *   shapes:  [{id, item, want:'area'|'line', basis, method, source, ident?, filled?, reference?, asOf?}]
 *   fills:   [{item, ok, figs:[id…]}]                                                            — shading drawn by another painter
 * An entity: {n, color, name, role, recIds, shapes:[…], fills:[…], keys, figs} — `figs` every figure id on the card (the card's switch).
 * Order is the markers' order; a shape or a fill joins the card of its own item, and cards whose keys meet are merged into the first.
 */
export function groupEntities({ records, shapes, fills, tag }) {
  const cards = [], byItem = new Map(), byKey = new Map();
  const join = (card, ident) => { for (const k of keysOf(ident)) { if (!card.keys.includes(k)) card.keys.push(k); } };
  const cardFor = (ident, item) => {
    for (const k of keysOf(ident)) if (byKey.has(k)) return byKey.get(k);
    return byItem.get(item) || null;
  };
  const index = (card) => { card.keys.forEach((k) => { if (!byKey.has(k)) byKey.set(k, card); }); card.items.forEach((i) => byItem.set(i, card)); };
  (records || []).forEach((r) => {
    let card = cardFor(r.ident, r.item);
    if (!card) {
      card = { n: r.n, color: r.color, name: '', role: r.role || '', recIds: [], shapes: [], fills: [], keys: [], items: [], ident: r.ident || null, names: (r.ident && r.ident.names) || null, fallbacks: [r.canonical, r.name], asOf: r.asOf || '', dated: !!r.asOf, rec: r };
      cards.push(card);
    }
    card.recIds.push(r.id);
    if (!card.items.includes(r.item)) card.items.push(r.item);
    if (!card.role && r.role) card.role = r.role;
    join(card, r.ident);
    if (!card.names && r.ident && r.ident.names) card.names = r.ident.names;
    index(card);
  });
  (shapes || []).forEach((s) => {
    const card = cardFor(s.ident, s.item);
    if (!card) return;   /* a shape always has a card: its item was given a marker at the shape (js/atlas-map-compose.js) */
    card.shapes.push(s);
    join(card, s.ident);
    if (s.ident && s.ident.names && !card.names) card.names = s.ident.names;
    index(card);
  });
  (fills || []).forEach((f) => { const card = byItem.get(f.item); if (card) card.fills.push(f); });
  cards.forEach((c) => {
    c.name = localName(c.names, tag, c.fallbacks);
    c.figs = c.recIds.concat(c.shapes.map((s) => s.id)).concat(...c.fills.map((f) => f.figs || []));
  });
  return cards;
}

/**
 * cardsHtml(cards, { esc, L, hidden, shapeText, sourceText }) -> the <ol> of cards.
 *   hidden(id) -> bool       whether a figure is switched off now (the painter's own state)
 *   shapeText(shape) -> str  what the outline is ('real outline — OpenStreetMap' …) — the painter's words
 *   sourceText(rec) -> str   a dated map's source line for the marker ('' otherwise)
 * Two lines per card, whatever the length of the name: the name, then what it is and what it is made of. The figures are chips that switch.
 */
export function cardsHtml(cards, o) {
  const esc = o.esc, L = o.L, hid = (id) => { try { return !!o.hidden(id); } catch (_) { return false; } };
  const chip = (figs, glyph, text, title) => {
    const off = figs.length > 0 && figs.every(hid);
    return '<button type="button" class="atl-ent-el' + (off ? '' : ' on') + '" data-figs="' + esc(figs.join(' ')) + '" aria-pressed="' + (off ? 'false' : 'true') + '"'
      + (title ? ' title="' + esc(title) + '"' : '') + '><span class="atl-ent-g" aria-hidden="true">' + glyph + '</span>' + esc(text) + '</button>';
  };
  return '<ol class="atl-ent-l">' + cards.map((c) => {
    const allOff = c.figs.length > 0 && c.figs.every(hid);
    const els = [];
    if (c.recIds.length) els.push(chip(c.recIds, '●', L('Point', '地点'), c.dated && o.sourceText ? o.sourceText(c.rec) : ''));
    c.shapes.forEach((s) => els.push(chip([s.id], s.want === 'line' ? '—' : '▢', o.shapeText(s))));   /* the glyph says outline / line; the words say what it is and whose */
    c.fills.forEach((f) => { if (f.ok && f.figs && f.figs.length) els.push(chip(f.figs, '■', L('Shading', '塗り'))); });
    return '<li class="atl-ent' + (allOff ? ' off' : '') + '" data-geo="' + esc(c.recIds[0] || '') + '">'
      + '<span class="atl-geo-n" style="background:' + esc(c.color) + '">' + c.n + '</span>'
      + '<div class="atl-ent-b"><div class="atl-ent-nm" lang="' + esc(o.tag || '') + '">' + esc(c.name) + '</div>'
      + (c.role ? '<div class="atl-ent-d">' + esc(c.role) + '</div>' : '')
      + (els.length ? '<div class="atl-ent-els">' + els.join('') + '</div>' : '') + '</div>'
      + '<button type="button" class="atl-ctl-toggle atl-ent-sw' + (allOff ? '' : ' on') + '" role="switch" aria-checked="' + (allOff ? 'false' : 'true') + '" aria-label="' + esc(L('Show on the map', '地図に表示') + ': ' + c.name) + '" data-figs="' + esc(c.figs.join(' ')) + '"><span class="atl-ctl-knob"></span></button>'
      + '</li>';
  }).join('') + '</ol>';
}
