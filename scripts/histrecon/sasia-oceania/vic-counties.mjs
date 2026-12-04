#!/usr/bin/env node
/* ==========================================================================
 * scripts/histrecon/sasia-oceania/vic-counties.mjs  (hist-region-sasia · the counties of colonial Victoria)
 *
 * Writes scripts/histrecon/dossiers/sasia-oceania/AUS-vic-counties-1849.json from
 * the dated gazettes, the pinned county articles, and the county polygons released
 * on ArcGIS (au-cadastre group VIC). The 1876-based map and the Vicmap parishes
 * independently test the polygons' identity (1,777 of 1,787 parishes agree).
 * The ArcGIS copy does not identify its geometry's vintage. At known amendments,
 * the spans record the legal date and show where the later line is approximate.
 * Run: node scripts/histrecon/sasia-oceania/vic-counties.mjs
 *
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

const source = (url, title, says, accessed = ACCESSED) => ({ url, title, says, accessed });
const S_LIST = source(M.sources.lists, 'Cadastral divisions of Victoria (en.wikipedia, revision ' + V.source.revid + ')',
  'Lists all 37 counties and the principal years of proclamation.');
const S_CENSUS = source('https://hccda.ada.edu.au/Collated_Census_Tables/VIC-1901-census.html', 'Census of Victoria, 1901, Government Printer',
  'The series of county proclamations, the subsequent boundary amendments and the preceding pastoral districts.');
const S_LINE = source(LAYER.url, 'Counties of Victoria — ArcGIS feature layer',
  'The published county polygons, used as the reconstruction geometry. The survey vintage is not stated.', LAYER.fetched);
const S_ITEM = source('https://www.arcgis.com/sharing/rest/content/items/7fa4ac730d1746c4bc45ea5741ec891a?f=pjson',
  'Counties of Victoria — ArcGIS item 7fa4ac730d1746c4bc45ea5741ec891a',
  'The affiliated account athomas3_UOM uploaded this layer on 10 January 2024. The item states no licence, survey date or method.');
const C = M.check;
const S_CHECK = source(C.layer, 'Independent parish comparison (vic-parish-county.json, ' + C.date + ')',
  'Of ' + C.assigned + ' parishes with a county identified independently of the layer, ' + C.agree +
    ' lie mostly within the corresponding polygon. Outer boundary IoU: ' + C.outerIoU + '.', C.date);
const S_DISTRICTS = source('https://www.legislation.wa.gov.au/legislation/prod/gazettestore.nsf/FileURL/gg1848_159.pdf/%24FILE/Gg1848_159.pdf?OpenElement=#page=4',
  'Imperial Order in Council of 9 March 1847 — Crown waste lands of New South Wales',
  'Names Bourke, Grant and Normanby as counties or reputed counties when defining the Intermediate Districts.');
const GAZETTE = 'https://gazette.slv.vic.gov.au/images/';
const S_EARLY = source(GAZETTE + '1849/P/general/2.pdf#page=7', 'Port Phillip Government Gazette No. 2, 10 January 1849',
  'Land and jurisdiction notices and the new county descriptions refer to the existing counties of Bourke, Grant and Normanby.');
const PROCLAMATIONS = {
  1849: { date: '1849-01-10', source: source(GAZETTE + '1849/P/general/2.pdf#page=8', 'Port Phillip Government Gazette No. 2',
    'Publishes the initial Port Phillip counties, proclaimed by Governor Fitz Roy on 29 December 1848.') },
  1853: { date: '1853-06-22', source: source(GAZETTE + '1853/V/general/35.pdf#page=44', 'Victoria Government Gazette No. 35',
    'The June 1853 county-boundary proclamation formally defines Bourke, Grant and Normanby, previously used as district names.') },
  1869: { date: '1869-07-09', source: source(GAZETTE + '1869/V/general/33.pdf#page=14', 'Victoria Government Gazette No. 33, p. 1000',
    'Publishes the proclamation signed on 29 June 1869 defining the newly constituted County of Bendigo.') },
  1870: { date: '1870-01-14', source: source(GAZETTE + '1870/V/general/2.pdf#page=2', 'Victoria Government Gazette No. 2, p. 30',
    'Publishes the proclamation signed on 10 January 1870 defining the newly constituted County of Gladstone.') },
  1871: { date: '1871-02-24', source: source(GAZETTE + '1871/V/general/15.pdf#page=1', 'Victoria Government Gazette No. 15, pp. 333–335',
    'Publishes the 20 February proclamation constituting the remaining counties and redefining Bendigo.') },
};
const AMENDMENTS = [
  { date: PROCLAMATIONS[1853].date, counties: ['Bourke', 'Grant', 'Normanby'], source: PROCLAMATIONS[1853].source, definition: true },
  { date: '1870-03-18', counties: ['Bendigo', 'Talbot'], source: source(GAZETTE + '1870/V/general/18.pdf#page=4',
    'Victoria Government Gazette No. 18, pp. 468–469', 'Publishes the 14 March proclamation altering Talbot and Bendigo and sets out their revised boundaries.') },
  { date: PROCLAMATIONS[1871].date, counties: ['Bendigo'], source: PROCLAMATIONS[1871].source },
  { date: '1873-08-29', counties: ['Heytesbury', 'Polwarth'], source: source(GAZETTE + '1873/V/general/64.pdf#page=2',
    'Victoria Government Gazette No. 64, 29 August 1873', 'Publishes the 25 August proclamation altering Heytesbury and Polwarth.') },
  { date: '1881-02-25', counties: ['Buln Buln', 'Grenville', 'Heytesbury', 'Mornington', 'Polwarth'],
    source: source(GAZETTE + '1881/V/general/17.pdf#page=22', 'Victoria Government Gazette No. 17, 25 February 1881, pp. 22–23 of the scan',
      'Publishes the 21 February proclamation altering the boundaries of Buln Buln, Grenville, Heytesbury, Mornington and Polwarth.') },
  { date: '1894-10-05', counties: ['Buln Buln', 'Mornington'], source: source(GAZETTE + '1894/V/general/128.pdf#page=27',
    'Victoria Government Gazette No. 128, 5 October 1894, pp. 27–28 of the scan', 'Publishes the 2 October proclamation redefining Buln Buln and Mornington.') },
];

const START = PROCLAMATIONS[1849].date, END = '1901-01-01';
export function dossierOf(vicRows) {
  const ids = new Set(vicRows.map((row) => row.id));
  const atom = (code) => { const id = LAYER.idPrefix + code; if (!ids.has(id)) throw new Error('no VIC atom ' + id); return id; };
  const units = [], before = [];
  for (const c of V.counties) {
    const formerlyNamed = c.year === 1853;
    const proclaimed = PROCLAMATIONS[c.year];
    if (!proclaimed) throw new Error('no county proclamation for ' + c.name + ' (' + c.year + ')');
    const a = atom(c.name.replace(/\s+/g, '_'));
    const sCounty = source('https://en.wikipedia.org/w/index.php?oldid=' + c.revid, c.article + ' (en.wikipedia, revision ' + c.revid + ')',
      'Lists the county name and the proclamation in ' + c.year + '.');
    const amendments = AMENDMENTS.filter((change) => change.counties.includes(c.name));
    const begins = formerlyNamed ? START : proclaimed.date;
    const dates = [begins, ...amendments.map((change) => change.date), END];
    const spans = dates.slice(0, -1).map((from, i) => {
      const to = dates[i + 1];
      const previous = amendments[i - 1], next = amendments[i];
      const sources = [...new Set([proclaimed.source, sCounty, S_CENSUS, S_LINE, S_ITEM, S_CHECK,
        ...(formerlyNamed ? [S_DISTRICTS, S_EARLY] : []), ...(previous ? [previous.source] : []), ...(next ? [next.source] : [])])];
      let dateNote = previous ? 'Boundary ' + (previous.definition ? 'definition' : 'amendment') + ' published on ' + from + '.' :
        formerlyNamed ? 'The gazette already names the county at the start of the dossier. The date of its original establishment is not asserted.' :
          'County proclamation published on ' + from + '.';
      dateNote += next ? ' The next stated boundary ' + (next.definition ? 'definition' : 'amendment') + ' is ' + to + '.' :
        ' Ends at federation on 1 January 1901.';
      const span = { from, precision: 'day', to, atoms: [a], sources, dateNote };
      if (next?.definition) span.line = { certainty: 'approximate', note: 'Uses the later cadastral polygon for a county already named in the gazette. ' +
        'Its exact boundary before the formal definition on ' + next.date + ' has not been traced.' };
      else if (next) span.line = { certainty: 'approximate', note: 'Uses the later cadastral polygon. The recorded amendment on ' +
        next.date + ' changed part of the county boundary, whose former line has not been traced.' };
      else if (previous) span.line = { certainty: 'approximate', note: 'Uses the published cadastral polygon. Agreement with the boundary described on ' +
        previous.date + ' has not been measured.' };
      return span;
    });
    units.push({
      id: 'AUS:VIC-county:' + c.name.replace(/ /g, '_'),
      names: { en: 'County of ' + c.name + ' (Victoria)', ja: JA[c.name] + '郡' },
      spans,
    });
    if (begins !== START) before.push({ c, proclaimed, a });
  }

  /* The ground before the relevant county was formally bounded, grouped by publication date. */
  const byFrom = new Map();
  for (const b of before) {
    const from = b.proclaimed.date;
    if (!byFrom.has(from)) byFrom.set(from, []);
    byFrom.get(from).push(b);
  }
  const unresolved = [...byFrom].sort(([a], [b]) => a.localeCompare(b)).map(([from, bs]) => ({
    what: 'Ground of the counties formally bounded on ' + from + ' (' + bs.map((b) => b.c.name).join(', ') + ')',
    atoms: bs.map((b) => b.a), from: START, to: from,
    reason: 'stated-otherwise',
    searched: [
      { source: bs[0].proclaimed.source.title, url: bs[0].proclaimed.source.url, states: 'The formal county boundaries were published on ' + from + '.' },
      { source: S_CENSUS.title, url: S_CENSUS.url, states: S_CENSUS.says },
    ],
    why: 'The county proclamation describes land previously assigned to earlier administrative divisions.',
  }));
  for (const u of unresolved) u.checked = u.searched.map((x) => x.source + ' — ' + x.url);
  return {
    country: 'AUS', atomSet: 'au-cadastre@2026-12-02', atomGroups: ['VIC'],
    scope: { from: START, to: '1900-12-31' },
    polityNote: 'The counties were proclaimed in the Port Phillip District of New South Wales from 1849, and in the Colony of Victoria from 1851 until federation on 1 January 1901. Each atom is one county polygon from the ArcGIS release by athomas3_UOM. The Vicmap parishes and historical map serve as independent checks of identity. Boundary amendments within the colonial period are cited on the affected spans.',
    units, events: [], counts: [{ date: '1900-12-31', n: 37, sources: [S_CENSUS, S_LIST] }], atomsOutside: [], unresolved,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const D = dossierOf((await catalogue()).AUS.filter((a) => a.group === 'VIC'));
  fs.writeFileSync(OUT, JSON.stringify(D, null, 1) + '\n');
  const spans = D.units.reduce((n, u) => n + u.spans.length, 0);
  console.log('wrote ' + path.relative(process.cwd(), OUT) + ': ' + D.units.length + ' units, ' + spans + ' spans, ' + D.unresolved.length + ' unresolved entries');
}
