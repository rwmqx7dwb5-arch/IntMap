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

/* THE WESTERN COUNTIES: the overview states the eastern and central counties were proclaimed by 1850 and the western
   seven «during the 1850s». So the seven were all in force on 1 January 1860 — that is drawn, at year precision — and
   the ground was outside every county before 1850 (stated). Within 1850–1859 the day of each proclamation is in no
   source read: only that decade stays undrawn, with the sources named. */
const WEST = undated.filter((c) => !/^(Flinders|King)$/.test(c.name));
const ISLANDS = undated.filter((c) => /^(Flinders|King)$/.test(c.name));
const WEST_FROM = '1860', WEST_KNOWN_OUT = '1850';
const articleOf = (c) => 'https://en.wikipedia.org/w/index.php?oldid=' + c.articleRevid;
for (const c of WEST) if (!c.articleRevid) throw new Error(c.name + ': no articleRevid in tas-county-dates.json');
units.push(...WEST.map((c) => ({
  id: 'AUS:TAS-county:' + c.name,
  names: { en: 'County of ' + c.name + ' (Tasmania)', ja: c.ja },
  spans: [{ from: WEST_FROM, precision: 'year', to: END, atoms: [atomOf.get((c.layerName || c.name).toUpperCase())],
    sources: [S_OVER, { url: articleOf(c), title: c.name + ' Land District (en.wikipedia, revision ' + c.articleRevid + ')',
      says: 'One of the 18 counties of Tasmania, today a land district of the same name.', accessed: ACCESSED }, S_LINE],
    dateNote: 'Proclaimed during the 1850s (the overview page); drawn from 1 January 1860, by which every western county was in force. Ends at federation (1 January 1901).' }],
})));
const unresolved = [
  { what: 'The seven western counties (' + WEST.map((c) => c.name).join(', ') + ') before 1850',
    atoms: WEST.map((c) => atomOf.get((c.layerName || c.name).toUpperCase())), from: START, to: WEST_KNOWN_OUT,
    reason: 'stated-otherwise',
    searched: [{ source: 'Lands administrative divisions of Tasmania (en.wikipedia, revision 1325878611)', url: T.overview.url,
      states: 'the counties in the east and centre were proclaimed by 1850, the western counties during the 1850s — so before 1850 this ground lay in no county' }],
    why: 'No western county existed before 1850; the ground belonged to the colony outside its counties.' },
  { what: 'The seven western counties in 1850–1859, before the day each was proclaimed',
    atoms: WEST.map((c) => atomOf.get((c.layerName || c.name).toUpperCase())), from: WEST_KNOWN_OUT, to: WEST_FROM,
    reason: 'unstated-in-every-source',
    searched: [
      { source: 'Lands administrative divisions of Tasmania (en.wikipedia, revision 1325878611)', url: T.overview.url, lacks: 'the day or year of each western county\'s proclamation (it says only «during the 1850s»)' },
      ...WEST.map((c) => ({ source: c.name + ' Land District (en.wikipedia, revision ' + c.articleRevid + ')', url: articleOf(c), lacks: 'any proclamation date' })),
    ],
    why: 'Each county began on a day within the 1850s that no source read states; from 1 January 1860 all seven are drawn.',
    needs: 'the Hobart Town Gazette notices of the 1850s proclaiming Arthur, Franklin, Lincoln, Montagu, Montgomery, Russell and Wellington' },
  { what: 'The Bass Strait islands (Flinders and King land districts)',
    atoms: ISLANDS.map((c) => atomOf.get((c.layerName || c.name).toUpperCase())), from: START, to: END,
    reason: 'stated-otherwise',
    searched: [{ source: 'Lands administrative divisions of Tasmania (en.wikipedia, revision 1325878611)', url: T.overview.url,
      states: 'Tasmania had 18 counties; Flinders and King are land districts added to those 18 former counties, so the islands lay in no county of the colony' }],
    why: 'The islands were not in any of the colony\'s counties.' },
];

/* dossier-check asks what was checked; it is the sources named in `searched` */
for (const u of unresolved) if (!u.checked) u.checked = (u.searched || []).map((x) => x.source + ' — ' + x.url);
const D = {
  country: 'AUS', atomSet: 'au-cadastre@2026-12-02', atomGroups: ['TAS'],
  scope: { from: START, to: '1900-12-31' },
  polityNote: 'The counties of the Colony of Van Diemen\'s Land (renamed Tasmania 1 January 1856), from the proclamation of 15 January 1836 to federation on 1 January 1901 (the era map draws the colony itself as the polity). Atoms: the 20 land districts of the LIST, which are the 18 counties under the same names and boundaries plus the later Flinders and King districts. Macquarie Island (part of NSW until 17 June 1880, then Tasmania) lies in no county and in no land district of the layer.',
  units, events: [], counts: [], atomsOutside: [], unresolved,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(D, null, 1) + '\n');
console.log('wrote ' + path.relative(process.cwd(), OUT) + ': ' + units.length + ' units, ' + unresolved.length + ' unresolved groups');
