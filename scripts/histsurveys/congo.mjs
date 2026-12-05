import fs from 'node:fs';
import clipping from 'polygon-clipping';
import { clipUnsettledExterior, georeference, nodeExterior, partition } from '../histrecon/congo/topology.mjs';

const load = name => JSON.parse(fs.readFileSync(new URL(`../histrecon/congo/${name}.json`, import.meta.url), 'utf8'));
const freeState = load('free-state-1895-wauters');
const freeState1888 = load('free-state-1888-wauters');
const freeState1907 = load('free-state-1907-trace');
const katangaChange = load('free-state-1897-change');
const colony1910 = load('colonial-1910-despouy');
const ruziziKivu1910 = load('ruzizi-kivu-1910');
const colony1912 = load('colonial-1912-dosseray');
const colony1926 = load('colonial-1926-schaepmeester');
const colony1940 = load('colonial-1940-liege');
const colony1957 = load('colonial-1957-liege');
const colony1960 = load('colonial-1960-usda');
const acts = load('colonial-events');
const notice = 'https://www.kaowarsom.be/documents/ATLAS/1950_Massart_Subdivisions%20administratives_FR.pdf';
const authority1900 = 'https://www.kaowarsom.be/documents/BOC/BOEIC1900.pdf#page=193';
const convention1900 = 'https://www.lachambre.be/doc/flwb/pdf/digidoc/DPS/K3038/K30381317/K30381317.pdf#page=58';
const gazette1895 = 'https://www.kaowarsom.be/documents/BOC/BOEIC1895.pdf#page=239';
const lualabaKasaiAdministration = 'https://www.kaowarsom.be/documents/MEMOIRES_VERHANDELINGEN/Sciences_morales_politique/Hum.Sc.%28NS%29_T.XXXVIII%2C4_STORME%20M._La%20mutinerie%20militaire%20au%20Kasai%20en%201895_1970.pdf#page=10';
const gazette1888 = 'https://www.kaowarsom.be/documents/BOC/BOEIC1888.pdf';
const ugandaAgreement = 'https://hansard.parliament.uk/Commons/1918-03-21/debates/22951bd4-54ab-44aa-9a8d-616187e844e9/CentralAfrica';
const changes1940 = 'https://www.kaowarsom.be/documents/PUBLICATIONS/BIJDRAGEN%20OVER%20BELGISCH-CONGO%20TIJDENS%20DE%20TWEEDE%20WERELDOORLOG.pdf#page=46';
const ministry = 'Belgian Ministry of Colonies, Cartographic Service';
const lateNames = {
  leopoldville:'Léopoldville', equateur:'Équateur', orientale:'Province Orientale',
  kivu:'Kivu', kasai:'Kasaï', katanga:'Katanga',
};
const publication1910 = '1910-03-23';
const ugandaBoundaryConfirmation = '1915-02-03';
const independence = 'https://www.dekamer.be/digidoc/DPS/K3169/K31690243/K31690243.pdf#page=78';
const kivuEvidence = { title: 'Belgian Chamber of Representatives — Ruzizi–Kivu frontier map', url: ruziziKivu1910.source.url };
const kivuClaim = ' In the Ruzizi–Kivu region the map depicts the Free State’s contemporary territorial claim. The Belgian parliamentary map documents the competing claims and the 1910 agreement.';

function mapSource(key, trace, publisher, licence = 'Public domain', rights = trace.source.url, claim = '') {
  const { title, url, scan = url, scale } = trace.source;
  return { key, publisher, title, url, scan, licence,
    licenceUrl: licence === 'Public domain' ? 'https://creativecommons.org/publicdomain/mark/1.0/' : rights,
    licenceStatedAt: rights, citation: `${publisher}. ${title}. Scale ${scale}; digitized from the printed map and dated against the official records.${trace.withheldExterior?.length ? ' The eastern dispute, the gap at Dilolo and an indistinct northern link are omitted from the boundary strokes.' : ''}${claim}`,
    retrievedAt: '2026-12-05', sourceCoordinates: true };
}

export const SOURCE = mapSource('congo', freeState, 'A.-J. Wauters, Le Mouvement géographique', 'Public domain', freeState.source.url, kivuClaim);
const earlySource = mapSource('congo-wauters-1889', freeState1888, 'A.-J. Wauters, Le Mouvement géographique',
  'unknown', freeState1888.source.url, kivuClaim);
const goffartSource = { ...mapSource('congo-goffart', freeState1907, 'J.-L. Goffart'), scan: freeState1907.source.east };
const colonial = [
  // Each edition supplies its own geometry. The instrument register only dates it.
  { trace: colony1910, source: mapSource('congo-despouy', colony1910, 'Hector d’Espouy, Royal Museum for Central Africa', 'unknown'),
    frontier: [publication1910, '1910-05-14', acts.sources.gazette1910.url], exteriorLimit: ruziziKivu1910,
    review: kivuEvidence },
  { trace: colony1912, source: mapSource('congo-dosseray', colony1912, 'J. Dosseray, Royal Museum for Central Africa', 'unknown'),
    frontier: ['1912-07-08', ugandaBoundaryConfirmation, acts.sources.gazette1912.url] },
  { trace: colony1926, source: mapSource('congo-schaepmeester', colony1926, ministry, 'unknown'),
    frontier: ['1926-01-01', '1927-01-01', colony1926.source.url, 'year'],
    names: { orientale:'Province Orientale' },
    startBasis: `The four original sheets are dated 1926. The western division line and the eastern exterior of Province Orientale are legible. The southwest catalogue image helps close the colony outline, but does not reliably distinguish the other western province lines. ${colony1926.source.southwest}`,
    endBasis: 'The independent source is a 1926 edition. The end key bounds that calendar year.' },
  { trace: colony1940, source: mapSource('congo-liege', colony1940, ministry),
    frontier: ['1940-01-01', '1940-10-01', changes1940, 'year', 'day'],
    startBasis: 'The Belgian edition is dated 1940. The October reprint retains the pre-reform provincial lines at the documented transfer sectors checked against the Ministry’s 1938 edition.',
    endBasis: `The ordinance of 27 August 1940 changed province boundaries on 1 October. ${changes1940}` },
  { trace: colony1957, source: mapSource('congo-liege-1957', colony1957, ministry),
    frontier: ['1957-01-01', '1958-01-01', colony1957.source.url, 'year'],
    names:lateNames,
    startBasis: 'The map credits the 1957 Cartographic Service base edition. The transport annotation dated 31 December 1958 concerns Sabena, not the date of the depicted provincial lines.',
    endBasis: 'The cartographic source is dated to 1957; the date key bounds its observed edition.' },
  { trace: colony1960, source: mapSource('congo-usda', colony1960, 'U.S. Department of Agriculture, Foreign Agriculture Service', 'Public domain',
      'https://www.govinfo.gov/content/pkg/USCODE-2024-title17/html/USCODE-2024-title17-chap1-sec105.htm'),
    frontier: ['1960-06-01', '1960-06-30', independence, 'month', 'day'],
    names:lateNames,
    startBasis: `The first edition is dated June 1960 and describes the province configuration during late 1959 and early 1960. It does not state a day in June. ${colony1960.source.firstEdition}`,
    endBasis: `Belgian administration ended at independence on 30 June 1960. The Fundamental Law carried over the six legal provinces. ${independence}` },
];
export const SOURCES = [earlySource, SOURCE, goffartSource, ...colonial.map(({source}) => source)];

const names1895 = {
  banana: ['Banana', 'バナナ'], boma: ['Boma', 'ボマ'], matadi: ['Matadi', 'マタディ'],
  cataractes: ['Cataractes', 'カタラクト'], 'kwango-oriental': ['Eastern Kwango', '東クワンゴ', 'Kwango oriental'],
  kasai: ['Kasai', 'カサイ', 'Kasaï'], lualaba: ['Lualaba', 'ルアラバ'], 'stanley-pool': ['Stanley Pool', 'スタンリー・プール', 'Stanley-Pool'],
  'lac-leopold-ii': ['Lake Leopold II', 'レオポルド2世湖', 'Lac Léopold II'], equateur: ['Équateur', 'エクアトゥール'],
  bangala: ['Bangala', 'バンガラ'], aruwimi: ['Aruwimi', 'アルウィミ'], 'stanley-falls': ['Stanley Falls', 'スタンリー滝', 'Stanley-Falls'],
  ubangi: ['Ubangi', 'ウバンギ'], uele: ['Uele', 'ウエレ'],
  katanga: ['Katanga', 'カタンガ'], orientale: ['Orientale', 'オリエンタル', 'Province Orientale'],
  'lualaba-kasai': ['Lualaba-Kasai', 'ルアラバ・カサイ', 'Lualaba-Kasaï'],
  'ubangi-uele': ['Ubangi and Uele', 'ウバンギ・ウエレ', 'Oubandji et Ouellé'],
  'aruwimi-uele': ['Aruwimi and Uele', 'アルウィミ・ウエレ', 'Arouwimi et Ouellé'],
};
const japanese = {
  'Bas-Congo': '下コンゴ', 'Moyen-Congo': '中コンゴ', 'Lac Léopold II': 'レオポルド2世湖',
  'Équateur': 'エクアトゥール', Bangala: 'バンガラ', Ubangi: 'ウバンギ', Uele: 'ウエレ', Aruwimi: 'アルウィミ',
  Stanleyville: 'スタンリーヴィル', Katanga: 'カタンガ', 'Kasaï': 'カサイ', Kwango: 'クワンゴ',
  Lulonga: 'ルロンガ', 'Bas-Uele': '下ウエレ', 'Haut-Uele': '上ウエレ', Lowa: 'ロワ', Ituri: 'イトゥリ',
  Maniema: 'マニエマ', Kivu: 'キヴ', Sankuru: 'サンクル', Lomami: 'ロマミ',
  'Tanganika-Moero': 'タンガニーカ・モエロ', 'Haut-Luapula': '上ルアプラ', Lulua: 'ルルア',
  'Congo-Kasaï': 'コンゴ・カサイ', 'Province Orientale': 'オリエンタル',
  'Léopoldville': 'レオポルドヴィル', Coquilhatville: 'コキヤヴィル', Lusambo: 'ルサンボ',
  Costermansville: 'コステルマンスヴィル', 'Élisabethville': 'エリザベートヴィル',
  'Katanga Vice-Government': 'カタンガ副総督領',
};

function surveyRow(id, title, coords, start, end, options) {
  const { sovereign, startBasis, endBasis, startDerived, precision = 'day', endPrecision = precision, source = SOURCE.key, unstroked } = options;
  const [en, jp, fr = en] = title;
  return {
    id: `congo:${id}`, name: en, names: { en, jp, fr }, coords, sovereign,
    peerLevel: 4, source, start, end, startPrecision: precision, endPrecision,
    startDerived: !!startDerived, startBasis, endDerived: true, endBasis, ...(unstroked && { unstroked }),
  };
}

const katangaTransfer = katangaChange.date;
const orientaleName = '1898-07-15';
const delegation = '1900-12-06';
const ueleLadoAttachment = '1905-05-31';
const temporaryAttachment = '1905-07-28';
const annexation = '1908-11-15';
const freeStateStart = freeState.date;
const earliestExteriorEnd = '1891-08-01';
const map1907Start = '1907-01-01';
const map1907End = '1908-01-01';

// The agreement defines three straight segments on the west and north, then follows the state frontier.
function delegatedKatanga(parent) {
  const easternMeridian = 24 + 10 / 60;
  const westernMeridian = 23 + 54 / 60;
  return clipping.intersection(parent, [[
    [westernMeridian, -14], [34, -14], [34, -5], [easternMeridian, -5],
    [westernMeridian, -6], [westernMeridian, -14],
  ]]);
}

function freeStateRows(part) {
  const rows = [];
  const baseline = (id, coords, start, end, basis, fromBasis = gazette1895) => {
    if (!coords.length) return;
    const options = { sovereign: 'COD', startBasis: fromBasis, startDerived: true, endBasis: basis };
    if (start < map1907Start) rows.push(surveyRow(id, names1895[id], coords, start, end < map1907Start ? end : map1907Start,
      { ...options, endBasis: end > map1907Start ? 'The contemporary Goffart map supplies the 1907 outline.' : basis }));
    if (end > map1907End && start < annexation) rows.push(surveyRow(id, names1895[id], coords, start > map1907End ? start : map1907End, end < annexation ? end : annexation,
      { ...options, startBasis: 'The dated Goffart survey covers 1907. This interval uses the earlier boundaries and dated instruments only where corroborated.' }));
    if (end > annexation) rows.push(surveyRow(id, names1895[id], coords, start > annexation ? start : annexation, end,
      { ...options, sovereign: 'BEL', startDerived: true, startBasis: start > annexation ? fromBasis : 'Belgium annexed the Congo on 15 November 1908; the surveyed internal line did not change on that date.' }));
  };
  const withdrawn = {
    'stanley-falls': [katangaTransfer, `Katanga transferred provisionally from Lualaba on 8 April 1897. ${notice}#page=3`],
    uele: [ueleLadoAttachment, `The occupied Nile basin south of 5° N was attached to Uele on 31 May 1905. ${notice}#page=4`],
    'kwango-oriental': [temporaryAttachment, `Temporary attachment to Stanley Pool, 28 July 1905. ${notice}#page=4`],
    'stanley-pool': [temporaryAttachment, `Temporary attachment of Eastern Kwango to Stanley Pool, 28 July 1905. ${notice}#page=4`],
    cataractes: [temporaryAttachment, `Temporary attachment to Matadi, 28 July 1905. ${notice}#page=4`],
    matadi: [temporaryAttachment, `Temporary attachment of Cataractes to Matadi, 28 July 1905. ${notice}#page=4`],
  };
  const get = id => part.units.get(id);
  const changed1910 = `Successor district boundaries documented in the 23 March 1910 official bulletin. ${acts.sources.gazette1910.url}`;
  for (const [id, coords] of part.units) {
    if (id === 'kasai' || id === 'lualaba') continue;
    const [end, basis] = withdrawn[id] || [publication1910, changed1910];
    baseline(id, coords, freeStateStart, end, basis);
  }
  const katanga = delegatedKatanga(part.parent);
  const outsideDelegate = id => clipping.difference(get(id), katanga);
  const kasai = clipping.union(outsideDelegate('kasai'), outsideDelegate('lualaba'));
  const transferBasis = `The temporary Katanga transfer to Stanley Falls took effect on 8 April 1897. Its line is digitized from De Rouck's 1897 administrative map, within the former district. ${katangaChange.order} · ${katangaChange.map}`;
  const easternMask = [[katangaChange.eastMask.map(georeference(katangaChange.image.controls))]];
  const transferred = clipping.intersection(get('lualaba'), easternMask);
  const enlarged = clipping.union(get('stanley-falls'), transferred);
  baseline('lualaba-kasai', clipping.union(get('kasai'), get('lualaba')), freeStateStart, katangaTransfer, transferBasis,
    `The July 1895 map and decree retain two nominal districts. The two had been administered jointly since 1 October 1894; this outline is their combined jurisdiction. ${lualabaKasaiAdministration} · ${gazette1895}`);
  baseline('lualaba-kasai', clipping.union(get('kasai'), clipping.difference(get('lualaba'), transferred)), katangaTransfer, delegation,
    `Katanga's administrative powers were transferred to the Special Committee. ${authority1900}`, transferBasis);
  baseline('stanley-falls', enlarged, katangaTransfer, orientaleName,
    `Stanley Falls was renamed Province Orientale by a circular of 15 July 1898. ${notice}#page=3`, transferBasis);
  baseline('orientale', enlarged, orientaleName, delegation,
    `Katanga's administrative powers were transferred to the Special Committee. ${authority1900}`,
    `The 15 July 1898 circular renamed the district Province Orientale. The outline depicts the documented 1897 arrangement. ${notice}#page=3 · ${katangaChange.map}`);
  const dateKatanga = `The 19 June 1900 convention defined the coordinate boundary. Articles 2 and 8 of the 6 December decree granted administrative authority with effect that day. ${authority1900} · ${convention1900}`;
  baseline('katanga', katanga, delegation, publication1910, changed1910, dateKatanga);
  baseline('lualaba-kasai', kasai, delegation, publication1910, changed1910,
    `The remainder of Lualaba outside the Katanga delegation was attached to Kasai. ${notice}#page=4 · ${authority1900}`);
  baseline('orientale', outsideDelegate('stanley-falls'), delegation, publication1910, changed1910,
    `Footprint of the 1895 Stanley-Falls district outside the Katanga delegation. The 15 July 1898 circular named the district Province Orientale. ${notice}#page=3 · ${authority1900}`);
  baseline('matadi', clipping.union(get('matadi'), get('cataractes')), temporaryAttachment, publication1910, changed1910,
    `The two nominal districts remained separately reported. Matadi temporarily administered Cataractes from 28 July 1905. ${notice}#page=4`);
  baseline('stanley-pool', clipping.union(get('stanley-pool'), get('kwango-oriental')), temporaryAttachment, publication1910, changed1910,
    `Eastern Kwango temporarily attached to Stanley Pool on 28 July 1905. ${notice}#page=4`);
  baseline('uele', get('uele'), ueleLadoAttachment, publication1910, changed1910,
    `The 31 May 1905 decree added occupied Nile Basin areas south of 5° N to Uele. This outline represents the district within Congo proper and excludes the separately leased Lado Enclave. ${notice}#page=4`);
  return rows;
}

function rows1888(part) {
  const cabinet = 'https://www.kaowarsom.be/documents/BOC/BOEIC1890.pdf';
  const transfer = {
    kasai: ['1890-02-01', 'Transfer along the Sankuru, 18 January 1890.', 42],
    lualaba: ['1890-02-01', 'Transfer along the Sankuru, 18 January 1890.', 42],
    'ubangi-uele': ['1890-05-01', 'Transfer between the two Uele districts, 17 April 1890.', 67],
    'aruwimi-uele': ['1890-05-01', 'Transfer between the two Uele districts, 17 April 1890.', 67],
    'stanley-pool': ['1890-06-10', 'Creation of Eastern Kwango, 10 June 1890.', 79],
    equateur: ['1890-07-01', 'Transfer to Stanley Pool, 11 June 1890.', 80],
  };
  return [...part.units].map(([id, coords]) => {
    const [end, instrument, page] = transfer[id] || [earliestExteriorEnd];
    return surveyRow(`1888:${id}`, names1895[id], coords, freeState1888.source.effectiveDate, end, {
      sovereign:'COD', source:earlySource.key, startDerived:true,
      startBasis:`The decree of 1 August 1888 established the eleven districts. The contemporary February 1889 Wauters map shows how its author interpreted the lines, including those left open to later determination in the east. ${gazette1888} · ${earlySource.url}`,
      endBasis:instrument ? `${instrument} ${cabinet}#page=${page}`
        : 'The treaty with Portugal was ratified on 1 August 1891, ending the territorial arrangement represented here.',
    });
  });
}

function rows1907(trace, part) {
  const delegated = delegatedKatanga(part.parent);
  const combined = new Map(part.units);
  combined.set('matadi', clipping.union(combined.get('matadi'), combined.get('cataractes')));
  combined.delete('cataractes');
  combined.set('stanley-pool', clipping.union(combined.get('stanley-pool'), combined.get('kwango')));
  combined.delete('kwango');
  combined.set('lualaba-kasai', combined.get('kasai'));
  combined.delete('kasai');
  for (const [id, coords] of combined) combined.set(id, clipping.difference(coords, delegated));
  combined.set('katanga', delegated);
  const startBasis = `1907 Goffart district map at 1:4,000,000 (year precision), adjusted for the 1900 Katanga delegation and the 1905 temporary attachments of Cataractes and Eastern Kwango. ${trace.source.url} · ${trace.source.east} · ${authority1900} · ${notice}#page=4`;
  return [...combined].filter(([, coords]) => coords.length).map(([id, coords]) => surveyRow(`1907:${id}`, names1895[id],
    nodeExterior(coords, [part.parent]),
    map1907Start, map1907End, { sovereign: 'COD', source: goffartSource.key, precision: 'year', startDerived: true, startBasis,
      endBasis: 'End of the 1907 map’s single supported calendar year.' }));
}

const sixNames = {
  leopoldville: 'Léopoldville', coquilhatville: 'Coquilhatville', lusambo: 'Lusambo',
  stanleyville: 'Stanleyville', costermansville: 'Costermansville', elisabethville: 'Élisabethville',
};

function withheldExterior(trace) {
  if (!trace.withheldExterior?.length) return undefined;
  const project = trace.image ? georeference(trace.image.controls) : point => point;
  const exterior = trace.exterior ?? trace.outline;
  return trace.withheldExterior.flatMap(({edges}) => edges.map(i => [project(exterior[i]),project(exterior[i+1])]));
}

function surveyPartition(trace, exteriorLimit) {
  const part = partition({ ...trace, exterior: trace.exterior ?? trace.outline });
  const withheld = withheldExterior(trace);
  if (!exteriorLimit) return { ...part, withheld };
  const claim = exteriorLimit.traces.find(({id}) => id === 'german-claim-west-limit');
  const parts = claim.parts.map(({longitudeLatitude}) => longitudeLatitude);
  const line = parts.flatMap((piece, i) => {
    if (!i) return piece;
    const [lon, lat] = parts[i - 1].at(-1);
    if (lon !== piece[0][0] || lat !== piece[0][1])
      throw new Error('The traced Ruzizi–Kivu limit has a gap between source segments');
    return piece.slice(1);
  });
  return clipUnsettledExterior(part, withheld, line);
}

function colonialRows({ trace, source, frontier, startBasis, endBasis: recordedEnd, names = sixNames, review }, part) {
  if (startBasis) {
    const [start, end, evidence, precision, endPrecision] = frontier;
    return Object.entries(names).map(([key, name]) => {
      const coords = part.units.get(key);
      if (!coords) throw new Error(`Missing province ${key} in ${trace.date}`);
      return surveyRow(`${source.key}:${key}`, [name, japanese[name]], coords, start, end, {
        sovereign: 'BEL', source: source.key, precision, endPrecision, startDerived: true,
        startBasis: `${startBasis} ${source.url} · ${evidence}`, endBasis: recordedEnd,
      });
    });
  }
  const panel = acts.panels.find(item => item.asOf === trace.date);
  if (trace.date === '1912-03-28') {
    // A first-level division must answer to the colony directly. Where the orders constituted an
    // intervening vice-government, use the union of its named districts at the directly governed level.
    const grouped = (key, id, name, start, end, startBasis, endBasis) => surveyRow(id, [name, japanese[name]],
      part.units.get(key), start, end,
      { sovereign: 'BEL', source: source.key, startDerived: true, startBasis, endBasis });
    const groupedDate = '1914-09-22';
    return [
      grouped('katanga', '1912:katanga', 'Katanga Vice-Government', '1912-07-08', '1924-08-01',
        `The 1912 royal orders created the arrangement. The Katanga district-seat ordinances document implementation by 8 July. ${acts.sources.massart1910.url}`,
        `The 1924 four-province organization applied from 1 August. ${acts.sources.massart1926.url}`),
      grouped('orientale', '1914:orientale', 'Province Orientale', '1914-01-01', ugandaBoundaryConfirmation,
        `The ordinance of 4 December 1913 made the eight-district vice-government effective from 1 January. ${acts.sources.massart1910.url}`,
        `The boundary with Uganda was confirmed by the agreement of 3 February 1915. ${ugandaAgreement}`),
      ...['equateur','lulonga','bangala','sankuru','kasai'].map((key, i) => {
        const name = ['Équateur','Lulonga','Bangala','Sankuru','Kasaï'][i];
        return grouped(key, `1912:${key}`, name, i < 3 ? '1913-03-01' : '1913-11-28', groupedDate,
          i < 3 ? acts.sources.gazette1913.url : acts.sources.sankuru1913.url,
          `The organic reorganization was published on 22 September 1914. ${acts.sources.gazette1914.url}`);
      }),
    ];
  }
  const endBasis = `Aruwimi limits revised 27 February 1911. ${notice}#page=5`;
  const reviewBasis = `The annexed frontier map limits the administrative fill to ground supported by the two sources in the observed latitude band. The former German western limit and the closing links are excluded from the boundary strokes. ${review.url}`;
  return [...part.units].map(([name, coords]) => {
    if (!panel.units.includes(name) || !japanese[name]) throw new Error(`Unknown district in ${trace.date}: ${name}`);
    return surveyRow(`${source.key}:${name}`, [name, japanese[name]], coords, publication1910, '1911-02-27', {
      sovereign: 'BEL', source: source.key, startDerived: true,
      startBasis: `${panel.notes} ${acts.sources.gazette1910.url} · ${reviewBasis}`, endBasis, unstroked: part.withheld,
    });
  });
}

export async function fetchRaw() {
  return new URL('../histrecon/congo/', import.meta.url);
}

export async function harvest() {
  const units = rows1888(partition(freeState1888));
  units.push(...freeStateRows(partition(freeState)));
  units.push(...rows1907(freeState1907, partition({ ...freeState1907, exterior: freeState1907.outline })));
  for (const record of colonial) {
    const { trace, exteriorLimit } = record;
    units.push(...colonialRows(record, surveyPartition(trace, exteriorLimit)));
  }
  return { source: SOURCE, units, dropped: [] };
}

const day = iso => Number(iso.replaceAll('-', ''));

export function territory() {
  const freeLabel = { en: 'Congo Free State', jp: 'コンゴ自由国' };
  const colonyLabel = { en: 'Belgian Congo', jp: 'ベルギー領コンゴ' };
  const epoch = (from, to, trace, free, evidence, precision = 'day', pieces = [], source = SOURCE,
    part = surveyPartition(trace), review = trace === freeState || trace === freeState1888 ? kivuEvidence : undefined) => ({
    from: day(from), to: day(to), gw: 490,
    coords: pieces.length ? nodeExterior(part.parent, pieces) : part.parent,
    label: free ? freeLabel : colonyLabel, sovereign: free ? 'COD' : 'BEL',
    evidence: { url: evidence, ...(review && { review }) }, precision, source,
    ...(part.withheld?.length && { withheld: part.withheld }),
  });
  const base = freeStateRows(partition(freeState));
  const pieces = date => base.filter(record => record.start <= date && date < record.end).map(record => record.coords);
  const pieces1907 = rows1907(freeState1907, partition({ ...freeState1907, exterior: freeState1907.outline })).map(row => row.coords);
  return { source: SOURCE, epochs: [
    { ...epoch(freeState1888.source.effectiveDate, earliestExteriorEnd, freeState1888, true, gazette1888, 'day', [], earlySource), qid:'Q76048' },
    epoch(freeStateStart, katangaTransfer, freeState, true, gazette1895),
    epoch(katangaTransfer, delegation, freeState, true, gazette1895, 'day', pieces(katangaTransfer)),
    epoch(delegation, map1907Start, freeState, true, gazette1895, 'day', pieces(delegation)),
    epoch(map1907Start, map1907End, freeState1907, true, freeState1907.source.url, 'year', pieces1907, goffartSource),
    epoch(map1907End, annexation, freeState, true, gazette1895, 'day', pieces(map1907End)),
    epoch(annexation, publication1910, freeState, false, 'https://www.dekamer.be/FLWB/PDF/digidoc/DPS/K3040/K30400005/K30400005.pdf', 'day', pieces(annexation)),
    ...colonial.map(({trace, source, frontier:[from, to, evidence, precision, endPrecision], exteriorLimit, review}) =>
      ({ ...epoch(from, to, trace, false, evidence, precision, [], source, surveyPartition(trace, exteriorLimit), review),
        ...(endPrecision && { endPrecision }) })),
  ] };
}
