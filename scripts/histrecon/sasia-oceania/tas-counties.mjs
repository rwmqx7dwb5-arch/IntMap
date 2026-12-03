#!/usr/bin/env node
/* ==========================================================================
 * scripts/histrecon/sasia-oceania/tas-counties.mjs  (hist-region-sasia · the counties of colonial Van Diemen's Land / Tasmania)
 *
 * Writes scripts/histrecon/dossiers/sasia-oceania/AUS-tas-counties-1836.json from tas-county-dates.json and the
 * atom set «au-cadastre» (group TAS: the LIST's 20 land districts). Run again when tas-county-dates.json changes:
 *   node scripts/histrecon/sasia-oceania/tas-counties.mjs
 *
 * THE DATES: eleven counties were proclaimed by Governor Arthur in The Hobart Town Courier of 15 January 1836
 * (each county's article quotes the proclamation). The seven western counties are drawn from 1860, the first year
 * after the Surveyor-General’s 1859 map shows all seven western county outlines. Earlier evidence, including the use of Lincoln in an
 * 1839 sale notice, does not establish when each of these county boundaries came into force.
 * Late colonial land returns list Flinders and King Island alongside the counties, without defining their historic bounds.
 * The end is federation, 1 January 1901, when the colony became a State (AUS.json draws the States from that day).
 * TODAY'S LINE: the land districts «use the same names and boundaries» as the counties (the overview page), and no
 * source examined records a later change to a county boundary — so today's line is the line (historical-verification §0b).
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
const E = T.westernEvidence;
const S_WEST_MAP = { ...E.map1859, accessed: ACCESSED };
const S_WEST_LIST = { ...E.list1870, accessed: ACCESSED };
const I = T.islandEvidence;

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
    dateNote: 'Proclaimed 15 January 1836 among the eleven counties of the east and centre. The earlier jurisdictions of Buckinghamshire and Cornwall divided the island at 42° S under a different order. Ends at federation (1 January 1901), when the colony became a State and its counties a second-level division.' }],
}));

/* The retrospective account places the western proclamations in the 1850s. The contemporary sources give a total
   of fourteen counties in 1858. The 1859 map shows the western seven and the 1870 list confirms all eighteen.
   The display starts in 1860, the first full year after the map. An 1839 land sale records earlier use of Lincoln. */
const WEST = undated.filter((c) => !/^(Flinders|King)$/.test(c.name));
const ISLANDS = undated.filter((c) => /^(Flinders|King)$/.test(c.name));
const WEST_FROM = '1860';
const articleOf = (c) => 'https://en.wikipedia.org/w/index.php?oldid=' + c.articleRevid;
for (const c of WEST) if (!c.articleRevid) throw new Error(c.name + ': no articleRevid in tas-county-dates.json');
units.push(...WEST.map((c) => ({
  id: 'AUS:TAS-county:' + c.name,
  names: { en: 'County of ' + c.name + ' (Tasmania)', ja: c.ja },
  spans: [{ from: WEST_FROM, precision: 'year', to: END, atoms: [atomOf.get((c.layerName || c.name).toUpperCase())],
    sources: [S_OVER, { url: articleOf(c), title: c.name + ' Land District (en.wikipedia, revision ' + c.articleRevid + ')',
      says: 'One of the 18 counties of Tasmania, today a land district of the same name.', accessed: ACCESSED }, S_WEST_MAP, S_WEST_LIST, S_LINE],
    dateNote: 'Display starts in 1860, the first full year after the Surveyor-General’s 1859 map shows this county. Its individual proclamation date remains unknown. The 1870 county list confirms the name. Ends at federation (1 January 1901).' }],
})));
const unresolved = [
  { what: 'Earlier extent of the seven western counties (' + WEST.map((c) => c.name).join(', ') + ')',
    atoms: WEST.map((c) => atomOf.get((c.layerName || c.name).toUpperCase())), from: START, to: WEST_FROM,
    reason: 'unstated-in-every-source',
    searched: [
      { source: 'Lands administrative divisions of Tasmania (en.wikipedia, revision 1325878611)', url: T.overview.url, lacks: 'the day or year of each western county\'s proclamation (it says only «during the 1850s»)' },
      { source: E.lincolnNotice.title, url: E.lincolnNotice.url, lacks: E.lincolnNotice.says },
      { source: E.guide1858.title, url: E.guide1858.url, lacks: E.guide1858.says },
      { source: E.map1859.title, url: E.map1859.url, lacks: 'when the mapped county boundaries first took effect' },
      { source: E.list1870.title, url: E.list1870.url, lacks: 'when each of the seven western county boundaries first came into force' },
      ...WEST.map((c) => ({ source: c.name + ' Land District (en.wikipedia, revision ' + c.articleRevid + ')', url: articleOf(c), lacks: 'any proclamation date' })),
    ],
    why: 'The 1839 notice places two parcels in Lincoln. The 1859 map shows the seven later outlines. Earlier extents are unsettled, so backdating those outlines as a set risks assigning parcels to the wrong county.',
    needs: 'the Hobart Town Gazette notices or dated survey plans that delimit the western counties before the 1859 map' },
  { what: 'The Bass Strait islands (Flinders and King land districts)',
    atoms: ISLANDS.map((c) => atomOf.get((c.layerName || c.name).toUpperCase())), from: START, to: END,
    reason: 'unstated-in-every-source',
    searched: [
      { source: S_OVER.title, url: S_OVER.url, lacks: 'the dates and historical limits of the two separate island land districts' },
      { source: I.survey1896.title, url: I.survey1896.url, lacks: I.survey1896.says },
      { source: I.sales1891To1900.title, url: I.sales1891To1900.url, lacks: I.sales1891To1900.says },
    ],
    why: 'The islands appear in late colonial land administration. The period in which the present land districts and their outlying islands match the historical reporting units is still unresolved.',
    needs: 'dated land district charts or notices delimiting Flinders and King Island, including the outlying islands' },
];

/* dossier-check asks what was checked; it is the sources named in `searched` */
for (const u of unresolved) if (!u.checked) u.checked = (u.searched || []).map((x) => x.source + ' — ' + x.url);
const D = {
  country: 'AUS', atomSet: 'au-cadastre@2026-12-02', atomGroups: ['TAS'],
  scope: { from: START, to: '1900-12-31' },
  polityNote: 'The counties of the Colony of Van Diemen\'s Land (renamed Tasmania 1 January 1856), from the proclamation of 15 January 1836 to federation on 1 January 1901 (the era map draws the colony itself as the polity). Atoms: the 20 land districts of the LIST, which are the 18 counties under the same names and boundaries plus the Flinders and King Island land districts. Macquarie Island (part of NSW until 17 June 1880, then Tasmania) lies in no county and in no land district of the layer.',
  units, events: [], counts: [], atomsOutside: [], unresolved,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(D, null, 1) + '\n');
console.log('wrote ' + path.relative(process.cwd(), OUT) + ': ' + units.length + ' units, ' + unresolved.length + ' unresolved groups');
