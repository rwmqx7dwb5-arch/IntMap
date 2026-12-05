import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SOURCE as ANNUAL, annualCountyRows, fetchRaw as fetchAnnual } from './ssb-norway-counties.mjs';
import { pinnedFile } from './geopackage-source.mjs';

const review = JSON.parse(readFileSync(new URL('./ssb-norway-county-continuity.json', import.meta.url), 'utf8'));
const rosterPath = join(tmpdir(), 'intmap-histsurveys-cache', 'ssb-norway-counties', 'counties-1972.json');
const registerPath = join(tmpdir(), 'intmap-histsurveys-cache', 'ssb-norway-counties', 'boundary-register-1999.pdf');

export const SOURCE = {
  ...ANNUAL,
  key: 'ssb-norway-county-continuity',
  publisher: 'Statistics Norway (SSB), Historical Changes Report 99/13, and Kartverket',
  title: 'Norwegian county boundaries between the Bergen merger and the 1986 survey',
  url: review.register.url + '#page=87',
  citation: `${review.register.citation}. The 1986 county outlines are used in the earlier years for which the territorial register confirms continuity. The January 1972 merger joined Bergen to Hordaland. Transfers from Akershus to Oslo in 1980 and 1984 delimit the use of the older-year outlines of both counties. The mapped shore is from Kartverket’s 2007 edition.`,
};

export async function fetchRaw() {
  await Promise.all([fetchAnnual(), pinnedFile(rosterPath, review.roster), pinnedFile(registerPath, review.register)]);
}

export async function harvest() {
  const roster = new Map(JSON.parse(readFileSync(rosterPath, 'utf8')).codes
    .filter(item => item.code !== '99').map(item => [item.code, item.name]));
  const affected = new Map();
  for (const event of review.changes) {
    for (const code of event.countyCodes) {
      if (!roster.has(code)) throw new Error('Unknown county in the reviewed transfer: ' + code);
      const previous = affected.get(code);
      if (!previous || previous.effective < event.effective) affected.set(code, event);
    }
  }
  const rows = annualCountyRows(Number(review.sample.slice(0, 4)));
  const units = rows.map(({id, name, start: surveyDay, coords}) => {
    const code = id.split(':')[0];
    if (surveyDay !== review.sample || roster.get(code) !== name) {
      throw new Error('The 1972 county roster differs from the reference edition for ' + id);
    }
    roster.delete(code);
    const transfer = affected.get(code);
    const start = transfer?.effective ?? review.begin;
    return {
      id: code + ':' + start, name, names: {nb: name}, sovereign: 'NOR', sovereignBounds: [4, 57.7, 32, 71.4],
      coords, start, startRaw: start, startPrecision: 'day', startDerived: true,
      startBasis: transfer ? `${transfer.transfer}. ${transfer.authority}` :
        `County outline continues from the Bergen–Hordaland merger on 1 January 1972. ${review.founding}`,
      end: review.sample, endRaw: review.sample, endPrecision: 'day', endDerived: true,
      endBasis: 'The year-by-year Statistics Norway bound series starts on 1 January 1986.',
    };
  });
  if (roster.size) throw new Error('Some historical counties are missing from the reference edition');
  return {units, dropped: review.changes.map(event => event.effective + ': ' + event.transfer + ' requires a separate original outline for both affected counties.')};
}
