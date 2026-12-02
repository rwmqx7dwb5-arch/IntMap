#!/usr/bin/env node
/* ==========================================================================
 * scripts/histrecon/sasia-oceania/tas-counties.mjs  (hist-region-sasia · the counties of colonial Van Diemen's Land / Tasmania)
 *
 * Writes scripts/histrecon/dossiers/sasia-oceania/AUS-tas-counties-1836.json from tas-county-dates.json and the
 * atom set «au-cadastre» (group TAS: the LIST's 20 land districts). Run again when tas-county-dates.json changes:
 *   node scripts/histrecon/sasia-oceania/tas-counties.mjs
 *
 * THE DATES: eleven counties were proclaimed by Governor Arthur in The Hobart Town Courier of 15 January 1836
 * (each county's article quotes the proclamation). The seven western counties were proclaimed «during the 1850s»
 * with no day, month or year stated anywhere reached, and Flinders and King (the Bass Strait islands) were added to
 * the land districts later — those nine are unresolved for the whole scope, not drawn from a guessed year.
 * The end is federation, 1 January 1901, when the colony became a State (AUS.json draws the States from that day).
 * TODAY'S LINE: the land districts «use the same names and boundaries» as the counties (the overview page), and no
 * source records a change to a county boundary after 1836 — so today's line is the line (historical-verification §0b).
 * ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { catalogue, LAYERS } from '../atoms/au-cadastre.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const T = JSON.parse(fs.readFileSync(path.join(HERE, 'tas-county-dates.json'), 'utf8'));
const OUT = path.join(HERE, '..', 'dossiers', 'sasia-oceania', 'AUS-tas-counties-1836.json');
const LAYER = LAYERS.find((l) => l.group === 'TAS');
const ACCESSED = '2026-12-03';

const cat = (await catalogue()).AUS.filter((a) => a.group === 'TAS');
const atomOf = new Map(cat.map((a) => [a.name.toUpperCase(), a.id]));
for (const c of T.counties) if (!atomOf.has((c.layerName || c.name).toUpperCase())) throw new Error('no TAS atom for ' + c.name);

const S_OVER = { url: T.overview.url, title: 'Lands administrative divisions of Tasmania (en.wikipedia, revision 1325878611)', says: T.overview.says, accessed: ACCESSED };
const S_LINE = { url: LAYER.url, title: LAYER.title + ' — ' + LAYER.publisher + ', ' + LAYER.licence + ' (' + LAYER.attribution + ')',
  says: 'The land district polygons as the Tasmanian survey office publishes them (fetched ' + LAYER.fetched + '); a district is the county of the same name.', accessed: LAYER.fetched };

const START = '1836-01-15', END = '1901-01-01';
const dated = T.counties.filter((c) => c.proclaimed);
const undated = T.counties.filter((c) => !c.proclaimed);
for (const c of dated) if (c.proclaimed !== START) throw new Error(c.name + ': a date other than the 1836 proclamation — extend the generator, do not fold it in');

const units = dated.map((c) => ({
  id: 'AUS:TAS-county:' + c.name,
  names: { en: 'County of ' + c.name + ' (Van Diemen\'s Land)', ja: c.ja },
  spans: [{ from: START, precision: 'day', to: END, atoms: [atomOf.get((c.layerName || c.name).toUpperCase())],
    sources: [{ url: c.source.url, title: c.source.title + (c.source.primary ? ', quoting ' + c.source.primary : ''),
      says: 'Governor Arthur proclaimed the county, with its boundary, in The Hobart Town Courier of 15 January 1836.', accessed: ACCESSED }, S_OVER, S_LINE],
    dateNote: 'Proclaimed 15 January 1836 among the eleven counties of the east and centre (an earlier Buckingham and Cornwall, each half the island, 1804–1813, were different units). Ends at federation (1 January 1901), when the colony became a State and its counties a second-level division.' }],
}));

const unresolved = [
  { what: 'The seven western counties (' + undated.filter((c) => !/^(Flinders|King)$/.test(c.name)).map((c) => c.name).join(', ') + ')',
    atoms: undated.filter((c) => !/^(Flinders|King)$/.test(c.name)).map((c) => atomOf.get((c.layerName || c.name).toUpperCase())), from: START, to: END,
    why: 'They were proclaimed «during the 1850s» (the overview page, from an 1859 map); no source reached states the day, month or year of any of them, so no span can begin on a stated date.',
    checked: [S_OVER.url, 'the seven counties have no article of their own on en.wikipedia (2026-12-03); Trove (nla.gov.au) refused automated reading of the Hobart Town Gazette'],
    needs: 'the proclamation dates of Arthur, Franklin, Lincoln, Montagu, Montgomery, Russell and Wellington (Hobart Town Gazette, 1850s)' },
  { what: 'The Bass Strait islands (Flinders and King land districts)',
    atoms: undated.filter((c) => /^(Flinders|King)$/.test(c.name)).map((c) => atomOf.get((c.layerName || c.name).toUpperCase())), from: START, to: END,
    why: 'They were not among the 18 counties; the land districts of the same names were added later, on dates not stated in the sources reached.',
    checked: [S_OVER.url], needs: 'the dates the Furneaux group and King Island were first placed in a county or land district' },
];

const D = {
  country: 'AUS', atomSet: 'au-cadastre@2026-12-02', atomGroups: ['TAS'],
  scope: { from: START, to: '1900-12-31' },
  polityNote: 'The counties of the Colony of Van Diemen\'s Land (renamed Tasmania 1 January 1856), from the proclamation of 15 January 1836 to federation on 1 January 1901 (the era map draws the colony itself as the polity). Atoms: the 20 land districts of the LIST, which are the 18 counties under the same names and boundaries plus the later Flinders and King districts. Macquarie Island (part of NSW until 17 June 1880, then Tasmania) lies in no county and in no land district of the layer.',
  units, events: [], counts: [], atomsOutside: [], unresolved,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(D, null, 1) + '\n');
console.log('wrote ' + path.relative(process.cwd(), OUT) + ': ' + units.length + ' units, ' + unresolved.length + ' unresolved groups');
