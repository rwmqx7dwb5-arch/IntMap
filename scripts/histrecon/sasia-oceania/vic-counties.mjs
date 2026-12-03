#!/usr/bin/env node
/* ==========================================================================
 * scripts/histrecon/sasia-oceania/vic-counties.mjs  (hist-region-sasia · the counties of colonial Victoria)
 *
 * Writes scripts/histrecon/dossiers/sasia-oceania/AUS-vic-counties-1849.json from
 *   · vic/vic-counties.json — each county's proclamation (en.wikipedia county articles, pinned revisions),
 *   · the atom set «au-cadastre» (group VIC: the University of Melbourne's 37 county polygons),
 *   · vic-parish-county.json `check` — the independent test of that layer (which county each Vicmap parish lies in,
 *     read from the county articles and the 1876-based county map, against the layer: 1,777 of 1,787 agree).
 * Run again when either JSON changes:  node scripts/histrecon/sasia-oceania/vic-counties.mjs
 *
 * DATES: the day the infobox states (10 Jan 1849, 22 Jun 1853, 9 Jul 1869, 14 Jan 1870, 24 Feb 1871); where only the
 * year is stated (ten 1871 counties), the year. No county article records a boundary change after proclamation beyond
 * the 1853 restatement (a misprint corrected, «New South Wales» replaced), so today's line is the line
 * (history-coverage.md §2). The end is federation, 1 January 1901 (AUS.json draws the State).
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
const S_LINE = { url: LAYER.url, title: LAYER.title + ' — ' + LAYER.publisher + ', ' + LAYER.licence + ' (' + LAYER.attribution + ')', says: 'The county polygons of the University of Melbourne layer (fetched ' + LAYER.fetched + '; no licence stated); drawn as the historical line because no source examined records a change to a county boundary after proclamation beyond the 1853 restatement.', accessed: LAYER.fetched };

const START = '1849-01-10', END = '1901-01-01';
const C = M.check;
const S_CHECK = { url: C.layer, title: 'Check of the county layer against an independent parish reading (vic-parish-county.json `check`, ' + C.date + ')',
  says: 'Of ' + C.assigned + ' Vicmap parishes whose county both the county articles and the 1876-based county map settle, ' + C.agree + ' lie mostly in the layer\'s county of that name; the layer\'s outer line matches the union of the Vicmap parishes at IoU ' + C.outerIoU + '.', accessed: C.date };
const units = [], before = [];
for (const c of V.counties) {
  const day = isoOf(c.established_infobox);
  const from = day || String(c.year);
  const a = atom(c.name.replace(/\s+/g, '_'));
  units.push({
    id: 'AUS:VIC-county:' + c.name.replace(/ /g, '_'),
    names: { en: 'County of ' + c.name + ' (Victoria)', ja: JA[c.name] + '郡' },
    spans: [{ from, precision: from.length === 4 ? 'year' : 'day', to: END, atoms: [a],
      sources: [{ url: 'https://en.wikipedia.org/w/index.php?oldid=' + c.revid, title: c.article + ' (en.wikipedia, revision ' + c.revid + ')',
        says: 'Proclaimed ' + (c.established_infobox || c.year) + '; no later change to its boundary is recorded beyond the 1853 restatement.', accessed: ACCESSED }, S_LIST, S_LINE, S_CHECK],
      dateNote: (day ? 'Proclaimed ' + c.established_infobox + '.' : 'Proclaimed in ' + c.year + ' (year only in the source, so the span begins on 1 January).') + ' Ends at federation (1 January 1901), when the colony became a State and its counties a second-level division.' }],
  });
  if (from !== START) before.push({ c, from, a });
}
/* the ground of the counties not yet proclaimed, per date of proclamation */
const byFrom = new Map();
for (const b of before) { if (!byFrom.has(b.from)) byFrom.set(b.from, []); byFrom.get(b.from).push(b); }
const unresolved = [...byFrom].sort((x, y) => (x[0] < y[0] ? -1 : 1)).map(([from, bs]) => ({
  what: 'Ground of the counties proclaimed ' + from + ' (' + bs.map((b) => b.c.name).join(', ') + ') before their proclamation',
  atoms: bs.map((b) => b.a), from: START, to: from,
  reason: 'stated-otherwise',
  searched: [{ source: S_LIST.title, url: S_LIST.url, states: 'these counties were proclaimed ' + from + '; before then the ground lay in the pastoral districts of the Port Phillip District and colony (and, in Gippsland, the counties proposed in the 1840s that were replaced in the mid-1860s), a different division' },
    ...bs.map((b) => ({ source: b.c.article + ' (en.wikipedia, revision ' + b.c.revid + ')', url: 'https://en.wikipedia.org/w/index.php?oldid=' + b.c.revid, states: 'proclaimed ' + (b.c.established_infobox || b.c.year) }))],
  why: 'These counties did not exist before ' + from + '; their ground lay in another division.',
}));
for (const u of unresolved) u.checked = u.searched.map((x) => x.source + ' — ' + x.url);
const D = {
  country: 'AUS', atomSet: 'au-cadastre@2026-12-02', atomGroups: ['VIC'],
  scope: { from: START, to: '1900-12-31' },
  polityNote: 'The counties of Victoria — proclaimed from 10 January 1849 while the Port Phillip District was part of New South Wales (separated as the Colony of Victoria on 1 July 1851) — to federation on 1 January 1901 (the era map draws the colony itself as the polity). Atoms: the 2,004 Vicmap parishes; a county is the union of the parishes assigned to it in vic-parish-county.json, so every span\'s outline is approximate.',
  units, events: [], counts: [{ date: '1900-12-31', n: 37, sources: [S_LIST] }], atomsOutside: [], unresolved,
};
fs.writeFileSync(OUT, JSON.stringify(D, null, 1) + '\n');
console.log('wrote ' + path.relative(process.cwd(), OUT) + ': ' + units.length + ' units, ' + unresolved.length + ' unresolved entries');
