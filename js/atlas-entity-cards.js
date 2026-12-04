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

import { IntMapSafe } from './safe-html-module.js';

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
export function cardsHtml(cards, options) {
  const { L, tag, shapeText, sourceText } = options;
  const views = cards.map(card => {
    const chips = [];
    if (card.recIds.length) chips.push({ ids:card.recIds, glyph:'●', label:L('Point', '地点'),
      title:card.dated && sourceText ? sourceText(card.rec) : '' });
    for (const shape of card.shapes) chips.push({ ids:[shape.id], glyph:shape.want === 'line' ? '—' : '▢', label:shapeText(shape) });
    for (const fill of card.fills) if (fill.ok && fill.figs?.length) chips.push({ ids:fill.figs, glyph:'■', label:L('Shading', '塗り') });
    return { id:card.recIds[0], n:card.n, name:card.name, color:card.color, role:card.role, ids:card.figs, chips, tag };
  });
  return renderCards(views, options);
}

const html=IntMapSafe.markup;
const cardColor=value=>/^(#[\da-f]{3,8}|[a-z]+|(?:rgb|hsl)a?\([\d,.%\s]+\))$/i.test(value || '')?value:'';

function renderCards(views, {L, hidden}) {
  const off = ids => ids.length > 0 && ids.every(id => hidden(id));
  const chip = ({ids, glyph, label, title}) => {
    const on = !off(ids);
    return html`<button type="button" class="${on ? 'atl-ent-el on' : 'atl-ent-el'}" data-figs="${ids.join(' ')}" aria-pressed="${on}" title="${title || ''}"><span class="atl-ent-g" aria-hidden="true">${glyph}</span>${label}</button>`;
  };
  const list=views.map(card=>{
    const on = !off(card.ids);
    const role=card.role ? html`<div class="atl-ent-d">${card.role}</div>` : '';
    const chips=card.chips.length ? html`<div class="atl-ent-els">${card.chips.map(chip)}</div>` : '';
    const label=L('Show on the map', '地図に表示')+': '+card.name;
    return html`<li class="${on ? 'atl-ent' : 'atl-ent off'}" data-geo="${card.id || ''}"><span class="atl-geo-n" style="background:${cardColor(card.color)}">${card.n}</span>
      <div class="atl-ent-b"><div class="atl-ent-nm" lang="${card.tag || ''}">${card.name}</div>${role}${chips}</div>
      <button type="button" class="${on ? 'atl-ctl-toggle atl-ent-sw on' : 'atl-ctl-toggle atl-ent-sw'}" role="switch" aria-checked="${on}" aria-label="${label}" data-figs="${card.ids.join(' ')}"><span class="atl-ctl-knob"></span></button></li>`;
  });
  return html`<ol class="atl-ent-l">${list}</ol>`;
}

export function captureCards(list) {
  const ids=node=>String(node?.dataset.figs || '').split(' ').filter(Boolean);
  return Array.from(list.querySelectorAll('.atl-ent'),card=>{
    const marker=card.querySelector('.atl-geo-n'), name=card.querySelector('.atl-ent-nm');
    const chips=Array.from(card.querySelectorAll('.atl-ent-el'),node=>{
      const glyph=node.querySelector('.atl-ent-g')?.textContent || '';
      return {ids:ids(node),glyph,label:node.textContent.slice(glyph.length),title:node.title};
    });
    return {id:card.dataset.geo,n:marker?.textContent,color:marker?.style.background,name:name?.textContent,
      role:card.querySelector('.atl-ent-d')?.textContent,ids:ids(card.querySelector('.atl-ent-sw')),chips,tag:name?.lang};
  });
}

export function restoreCards(views, doc, options) {
  const template=doc.createElement('template');
  try { template.innerHTML=renderCards(views,options); } catch (_) { /* isolate a damaged card */ }
  return template.content;
}
