import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readDbf } from '../lib/elections-geo.mjs';

const AHCB = 'https://publications.newberry.org/ahcb';
export const SOURCE = Object.freeze({
  key: 'newberry-counties',
  publisher: 'The Newberry Library',
  title: 'Atlas of Historical County Boundaries — U.S. Historical Counties',
  url: AHCB + '/pages/United_States.html',
  download: AHCB + '/downloads/gis/US_AtlasHCB_Counties.zip',
  metadata: AHCB + '/documents/US_HistCounties_Metadata2.htm',
  commentary: AHCB + '/documents/US_Commentary.htm',
  licence: 'CC0 1.0',
  licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
  licenceStatedAt: AHCB + '/downloads/index.html',
  edition: '2.0 (2011-10-01)',
  archiveSha256: '230de731ef2039112c1a57453d53182025b76b674eb812e141f437d15d9d558a',
});

const FIRST_DAY = 16290304;
const LAST_DAY = 20001231;
const TYPES = new Set(['County', 'Parish', 'District']);

function statementDay(value, dateText) {
  const day = String(value);
  const iso = day.slice(0, 4) + '-' + day.slice(4, 6) + '-' + day.slice(6);
  const d = new Date(iso + 'T00:00:00Z');
  if (!Number.isInteger(value) || day !== dateText || value < FIRST_DAY || value > LAST_DAY
      || !Number.isFinite(d.valueOf()) || d.toISOString().slice(0, 10) !== iso) {
    throw new Error('Invalid or contradictory Newberry dates: ' + day + ', ' + dateText);
  }
  return { date: d, iso };
}

// A county-type polygon can be a parent frame, a non-county area, or a special
// area retained in the national compilation. County FIPS codes omit many real
// extinct and colonial units. Classify the entry, not the areas its change cites.
export function classifyCountyRow(row) {
  const { ID: id, FULL_NAME: fullName, STATE_TERR: parent, CHANGE: change } = row;
  if (/^deseret$/i.test(parent) || /\(proposed\)$/i.test(fullName)) return 'proposal';
  if (/\b(?:disputed|uncertain boundary area|indefinite counties area|claim)$/i.test(fullName)) return 'disputed-area';
  if (/(?:^|_)nca/i.test(id) || /\bnon[- ]county area\b/i.test(fullName)
      || /^(?:\S+ ){1,8}(?:was|were) (?:left|not included) outside (?:any|all|the) (?:county|parish|jurisdiction|boundaries)\b/i.test(change)
      || /^(?:\S+ ){1,8}(?:was|were) not included in any county\b/i.test(change)) return 'non-county-area';
  if (!id.includes('_') || /\b(?:claim|colony|settlement|territory(?: part \d+)?|military reserve|national park(?: in \w+)?|reserve|reservation|cession|annexation|province|indian lands|half-breed tract|erie triangle|spanish (?:east|west) florida)$/i.test(fullName)
      || (/\bpurchase$/i.test(fullName) && !/\bnew purchase$/i.test(fullName))) return 'other-area';
  return 'county-equivalent';
}

export function normalizeCountyRow(row) {
  const { ID: id, ID_NUM: idNum, VERSION: version, STATE_TERR: parent, CNTY_TYPE: countyType,
    FULL_NAME: name, NAME: shortName, NAME_START: currentName, CHANGE: change, CITATION: citation,
    CROSS_REF: crossRef, FIPS: fips } = row;
  if (!id || !Number.isInteger(idNum) || idNum < 1 || !Number.isInteger(version) || version < 1
      || !name || !parent || !TYPES.has(countyType) || !change || !citation) {
    throw new Error('Invalid Newberry record: ' + id + ':' + idNum);
  }
  const start = statementDay(row.START_N, row.START_DATE);
  const last = statementDay(row.END_N, row.END_DATE);
  if (last.date < start.date) throw new Error('Reversed Newberry date interval: ' + idNum);
  const exclusive = new Date(last.date);
  exclusive.setUTCDate(exclusive.getUTCDate() + 1);
  const censusDivision = /(?:^|\.\s+)([^.]+) served as a census division\b/i.exec(change)?.[1];
  const form = censusDivision && (/\b(?:Census Area|Census Division)$/i.test(censusDivision) ? 'census-area'
    : /\bBorough$/i.test(censusDivision) ? 'borough' : null);
  return {
    id, idNum, version, parent, countyType, name, shortName, currentName, fips,
    category: classifyCountyRow(row),
    ...(form ? { form } : {}),
    start: start.iso, end: exclusive.toISOString().slice(0, 10), lastDay: last.iso,
    coverageEdge: row.END_N === LAST_DAY,
    change, citation, crossRef,
    upstreamAreaSqMi: row.AREA_SQMI,
  };
}

export function readCountyRows(dbf) {
  const rows = readDbf(dbf, 'windows-1252').map(normalizeCountyRow);
  if (rows.length !== 17_727 || new Set(rows.map(row => row.idNum)).size !== rows.length) {
    throw new Error('Unexpected record count or duplicate ID_NUM in Newberry edition 2.0');
  }
  return rows;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dbf = process.argv[2];
  if (!dbf) throw new Error('Usage: node scripts/histsurveys/newberry-counties.mjs <original .dbf>');
  const rows = readCountyRows(readFileSync(dbf));
  const byCategory = Object.groupBy(rows, row => row.category);
  const counts = Object.fromEntries(Object.entries(byCategory).map(([key, values]) => [key, values.length]));
  console.log(JSON.stringify({ counts, sources: SOURCE, jurisdictions: new Set(rows.map(row => row.parent)).size }, null, 2));
}
