#!/usr/bin/env node
/* ==========================================================================
 * scripts/histrecon/sasia-oceania/vic-counties.mjs  (hist-region-sasia · the counties of colonial Victoria)
 *
 * Writes scripts/histrecon/dossiers/sasia-oceania/AUS-vic-counties-1849.json from
 *   · vic/vic-counties.json — each county's proclamation (en.wikipedia county articles, pinned revisions),
 *   · vic-parish-county.json — which Vicmap parish lies in which county (how it was decided, per parish),
 *   · the atom set «au-cadastre» (group VIC: the 2,004 Vicmap parishes).
 * Run again when either JSON changes:  node scripts/histrecon/sasia-oceania/vic-counties.mjs
 *
 * WHY THE LINE IS «approximate»: Victoria publishes no county layer, so a county is drawn as the union of the parishes
 * assigned to it. Eight parishes are crossed by a county line (Ballarat, Bungaree, Axedale …: the county articles say
 * «also in»), and the parishes no source settles are left out of every county (vic-parish-county.json `left`), so the
 * outline is the union of today's parishes, not the gazetted county line — said on every span, and the parishes left
 * out are named as unresolved. Raising it is the line-precision work (a parish→county table from Vicmap Reference).
 * DATES: the day the infobox states (10 Jan 1849, 22 Jun 1853, 9 Jul 1869, 14 Jan 1870, 24 Feb 1871); where only the
 * year is stated (ten 1871 counties), the year. The end is federation, 1 January 1901 (AUS.json draws the State).
 * ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { catalogue, LAYERS } from '../atoms/au-cadastre.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const V = JSON.parse(fs.readFileSync(path.join(HERE, 'vic', 'vic-counties.json'), 'utf8'));
const M = JSON.parse(fs.readFileSync(path.join(HERE, 'vic-parish-county.json'), 'utf8'));
const OUT = path.join(HERE, '..', 'dossiers', 'sasia-oceania', 'AUS-vic-counties-1849.json');
const LAYER = LAYERS.find((l) => l.group === 'VIC');
const ACCESSED = '2026-12-03';
const JA = { Anglesey: 'アングルシー', Benambra: 'ベナンブラ', Bendigo: 'ベンディゴ', Bogong: 'ボゴン', Borung: 'ボルング', Bourke: 'バーク', 'Buln Buln': 'バルン・バルン',
  Croajingolong: 'クロアジンゴロン', Dalhousie: 'ダルハウジー', Dargo: 'ダーゴ', Delatite: 'デラタイト', Dundas: 'ダンダス', Evelyn: 'イーヴリン', Follett: 'フォレット',
  Gladstone: 'グラッドストン', Grant: 'グラント', Grenville: 'グレンヴィル', Gunbower: 'ガンバウアー', Hampden: 'ハムデン', Heytesbury: 'ヘイツベリー', 'Kara Kara': 'カラ・カラ',
  Karkarooc: 'カーカルーク', Lowan: 'ローワン', Millewa: 'ミレワ', Moira: 'モイラ', Mornington: 'モーニントン', Normanby: 'ノーマンビー', Polwarth: 'ポルワース', Ripon: 'リポン',
  Rodney: 'ロドニー', Talbot: 'トールボット', Tambo: 'タンボ', Tanjil: 'タンジル', Tatchera: 'タッチェラ', Villiers: 'ヴィリアーズ', Weeah: 'ウィーア', Wonnangatta: 'ウォナンガッタ' };

const MONTHS = { January: '01', February: '02', March: '03', April: '04', May: '05', June: '06', July: '07', August: '08', September: '09', October: '10', November: '11', December: '12' };
const isoOf = (s) => { const m = /^(\d{1,2}) (\w+) (\d{4})$/.exec(s || ''); return m && MONTHS[m[2]] ? m[3] + '-' + MONTHS[m[2]] + '-' + m[1].padStart(2, '0') : null; };
const ids = new Set((await catalogue()).AUS.filter((a) => a.group === 'VIC').map((a) => a.id));
const atom = (code) => { const id = LAYER.idPrefix + code; if (!ids.has(id)) throw new Error('no VIC atom ' + id); return id; };

const S_LIST = { url: M.sources.lists, title: 'Cadastral divisions of Victoria (en.wikipedia, revision ' + V.source.revid + ')', says: 'The 37 counties of Victoria and the year each was proclaimed; counties were proclaimed or changed in 1849, 1853, 1869, 1870 and 1871.', accessed: ACCESSED };
const S_MAP = { url: M.sources.map, title: 'Victoria cadastral divisions (Wikimedia Commons), drawn from the 1876 map ' + M.sources.mapBasis, says: 'The counties of Victoria; used to decide which county each parish lies in (vic-parish-county.json).', accessed: ACCESSED };
const S_LINE = { url: LAYER.url, title: LAYER.title + ' — ' + LAYER.publisher + ', ' + LAYER.licence + ' (' + LAYER.attribution + ')', says: 'The parish polygons as the Victorian survey office publishes them (fetched ' + LAYER.fetched + '); a county is the union of its parishes.', accessed: LAYER.fetched };

const parishesOf = new Map();
for (const [code, p] of Object.entries(M.parishes)) { if (!parishesOf.has(p.county)) parishesOf.set(p.county, []); parishesOf.get(p.county).push(code); }
const leftKm = M.left.reduce((s, x) => s + x.km2, 0);
const START = '1849-01-10', END = '1901-01-01';
const units = [], before = [];
for (const c of V.counties) {
  const day = isoOf(c.established_infobox);
  const from = day || String(c.year);
  const codes = (parishesOf.get(c.name) || []).sort();
  if (!codes.length) throw new Error(c.name + ' has no parish');
  const leftHere = M.left.filter((x) => x.map === c.name || (Array.isArray(x.listed) ? x.listed.includes(c.name) : x.listed === c.name));
  units.push({
    id: 'AUS:VIC-county:' + c.name.replace(/ /g, '_'),
    names: { en: 'County of ' + c.name + ' (Victoria)', ja: JA[c.name] + '郡' },
    spans: [{ from, precision: from.length === 4 ? 'year' : 'day', to: END, atoms: codes.map(atom),
      sources: [{ url: 'https://en.wikipedia.org/w/index.php?oldid=' + c.revid, title: c.article + ' (en.wikipedia, revision ' + c.revid + ')',
        says: 'Proclaimed ' + (c.established_infobox || c.year) + '; the article lists the parishes of the county.', accessed: ACCESSED }, S_LIST, S_MAP, S_LINE],
      line: { certainty: 'approximate', note: 'Drawn as the union of today\'s Vicmap parishes assigned to the county, not the gazetted county line: a county line that crosses a parish is moved to the parish edge, and ' + leftHere.length + ' parish(es) near this county whose county no source settles are left out (vic-parish-county.json).' },
      dateNote: (day ? 'Proclaimed ' + c.established_infobox + '.' : 'Proclaimed in ' + c.year + ' (year only in the source, so the span begins on 1 January).') + ' Ends at federation (1 January 1901), when the colony became a State and its counties a second-level division.' }],
  });
  if (from !== START) before.push({ c, from, codes });
}
const unresolved = [
  { what: 'Parishes whose county no source settles (' + M.left.length + ' parishes, ' + leftKm + ' km²)', atoms: M.left.map((x) => atom(x.code)), from: START, to: END,
    why: 'The county articles list them under no county or under two, and on the county map less than 90% of their interior falls in one county (many lie on a county line or in Gippsland, where the counties proposed in the 1840s were replaced in the 1860s); vic-parish-county.json gives each one\'s evidence.',
    checked: [S_LIST.url, S_MAP.url, 'DataVic and the Vicmap Admin REST service (no county layer; the Vicmap Reference parish table is available only by order)'],
    needs: 'a parish→county table (Vicmap Reference parish table, or VICNAMES)' },
  ...before.map(({ c, from, codes }) => ({ what: 'County of ' + c.name + ' before its proclamation', atoms: codes.map(atom), from: START, to: from,
    why: 'Before ' + from + ' this ground lay in the land districts of the Port Phillip District / colony, whose lines no atom carries.', checked: [S_LIST.url], needs: 'the land district outlines (e.g. Stephens\' 1864 map)' })),
];
const D = {
  country: 'AUS', atomSet: 'au-cadastre@2026-12-02', atomGroups: ['VIC'],
  scope: { from: START, to: '1900-12-31' },
  polityNote: 'The counties of Victoria — proclaimed from 10 January 1849 while the Port Phillip District was part of New South Wales (separated as the Colony of Victoria on 1 July 1851) — to federation on 1 January 1901 (the era map draws the colony itself as the polity). Atoms: the 2,004 Vicmap parishes; a county is the union of the parishes assigned to it in vic-parish-county.json, so every span\'s outline is approximate.',
  units, events: [], counts: [{ date: '1900-12-31', n: 37, sources: [S_LIST] }], atomsOutside: [], unresolved,
};
fs.writeFileSync(OUT, JSON.stringify(D, null, 1) + '\n');
console.log('wrote ' + path.relative(process.cwd(), OUT) + ': ' + units.length + ' units, ' + unresolved.length + ' unresolved entries');
