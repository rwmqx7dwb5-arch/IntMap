#!/usr/bin/env node
/* ============================================================================
 *  build-hist-admin-surveys.mjs — data/hist-admin-surveys.js  (hist-coverage-depth)
 * ----------------------------------------------------------------------------
 *  FIRST-LEVEL SUBDIVISIONS THAT A PUBLISHER SURVEYED AND DATED, WHERE OPENHISTORICALMAP HOLDS NONE.
 *
 *  ── WHY THIS FILE EXISTS ───────────────────────────────────────────────────────────────────
 *  「歴史地図の coverage を徹底的に増強しろ。まだ不十分な時代や地域もある。より広く、より正確に。」
 *  Measured 2026-10-05 on the shipped bundles (scripts/hist-fidelity.mjs, 0.25° grid): the share of
 *  the world's land carrying a first-level unit was 17.3% in 1800, 30.1% in 1850, 41.0% in 1900. The
 *  only global dated source is OpenHistoricalMap (scripts/build-hist-admin1.mjs measured eight
 *  others in #R530 and none was one). But a global source is not the only kind there is: national
 *  and regional publishers survey their own historical divisions, to the day, under open licences —
 *  and #R530's list dismissed the best of them as «excellent, but ONE country». One country at a
 *  time is how the rest of the map will be filled.
 *
 *  ── WHAT IS DRAWN, AND WHAT IS THE CLAIM ───────────────────────────────────────────────────
 *  Each harvester in scripts/histsurveys/ (DISCOVERED, not listed) reads one publisher's record and
 *  hands back units with the publisher's own dates and precision. This file:
 *    1. asks the harvester which of its units are first-level subdivisions (`admits`) — that is
 *       knowledge about the source, so it lives beside the source;
 *    2. collapses a snapshot record's identical consecutive rows into one span (`collapse`);
 *    3. YIELDS TO OPENHISTORICALMAP: records with a reviewed peer level yield only to substantial
 *       coverage by their peers. Legacy records retain the quarter-share threshold;
 *    4. uses the first tier's overview tolerance unless the bundle carries its own source outline;
 *    5. writes the publisher's dates and their precision beside each row, so the popup says
 *       «1867 – 1870» where the publisher stated years and never prints a day nobody stated.
 *  The claim is the publisher's, not IntMap's: «this unit, with this outline, from this date».
 *  HIST_ADMIN_GAPS (js/border-coast.js) lists this file as a RECORD (`derived: false`) — not a derivation.
 *
 *  Output — the gap-bundle shape js/hist-bundles.js splices (columns 0-9 by position):
 *      window.__HISTADMSURVEY = { v, src, built, tolerance, decimals, levels, sources, dates, rings, feats }
 *      feat  = [ name, lvl, sy,sm,sd, ey,em,ed, [[ringIdx…]…], names, source, upstreamId, sovereign ]
 *      dates = { <row index>: { start:{raw,precision,derived?}, end:{raw,precision,derived?,basis?} } }
 *  Dates use an exclusive end, like every tier.
 *
 *  Usage:  node scripts/build-hist-admin-surveys.mjs --fetch    # each harvester downloads into its cache
 *          node scripts/build-hist-admin-surveys.mjs            # build from the caches
 *          node scripts/build-hist-admin-surveys.mjs --extend <keys> --fetch  # add publishers on new ground
 *          node scripts/build-hist-admin-surveys.mjs --check    # verify the COMMITTED bundle, offline
 * ==========================================================================*/
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { simplifyGeoJSON } from './lib/elections-geo.mjs';
import { HIST_ADMIN_GAPS } from '../js/border-coast.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const onlyAt = args.indexOf('--only');
const onlyPublishers = onlyAt === -1 ? null : (args[onlyAt + 1] || '').split(',');
const LEVEL = 4;
const EXTEND = args.includes('--extend') ? (args[args.indexOf('--extend') + 1] || '').split(',') : null;

/* ⚠ (upstream-liveness) 出自は値である。読むのは js/data-governance.js の read() と
   npm run check:datagov（scripts/data-governance.mjs）。
   ⚠ THE DECLARATION IS A LITERAL BECAUSE THE GATE READS IT AS DATA — it does not run this module, so a value
   computed from the harvesters reads as an unreadable declaration. The literal is the harvesters' own
   `SOURCE` values for the publishers the built files credit; `--check` (checkGovernance below) compares
   it with them and with the bundles' `sources`, so a publisher added, dropped or relicensed in
   scripts/histsurveys/ fails the gate until this is rewritten — the copy cannot drift silently.
   `attribution`/`creditRequired` follow the licence (CC0 imposes none; RISTAT's attribution is a request);
   `paidBy` is the js/reference-data.js row naming the same URL. */
export const GOVERNANCE = {
  'data/hist-admin-surveys.js': {
    /* Each survey or reconstruction carries its own source, measurement and limits. */
    period: { start: '-0059', end: '2026' },
    extent: 'Dated records including the Roman Republic, Brabant, the French généralités, Canada, Palestine, Syria and Lebanon, the Russian Empire, Republican China, Sweden, Switzerland, Romania, Ireland, Czechoslovakia, Finland, Estonia, the Azores, Poland and North Macedonia',
    method: 'Published outlines or documented reconstructions of first-level units, with dating evidence and precision beside each row; identical consecutive snapshot rows are collapsed into one span and every row yields to OpenHistoricalMap where its in-force geometry already covers a quarter of its ground',
    resolution: 'Unit outlines simplified to a 0.004 degree tolerance with four decimals, with exclusive end dates',
    completeness: 'The regions and dates covered by the named sources, with sufficient OpenHistoricalMap coverage taking precedence',
    upstreams: [
      {
        "publisher": "Charles University, Urban and Regional Laboratory (UrRlab)",
        "url": "https://www.arcgis.com/home/item.html?id=5ba58173a6e94832a204fd9559fdc013",
        "licence": "CC BY 4.0",
        "licenceUrl": "https://creativecommons.org/licenses/by/4.0/",
        "attribution": true,
        "creditRequired": true,
        "paidBy": "Charles University UrRlab — Czechoslovakia’s 1961 census boundaries (CC BY 4.0)"
      },
      {
        "publisher": "Agency for Real Estate Cadastre of the Republic of North Macedonia (AREC)",
        "url": "https://data.gov.mk/dataset/42e75d58-0d06-493f-be5f-cf94476e1d63/resource/bb355b9a-29f8-40e8-9d7c-96b92e76ea00",
        "licence": "CC BY (version not specified by the publisher)",
        "licenceUrl": "https://opendefinition.org/licenses/cc-by/",
        "attribution": true,
        "creditRequired": true,
        "paidBy": "North Macedonia AREC — Municipal boundaries (CC BY)"
      },
      {
        "publisher": "Ancient World Mapping Center, University of North Carolina at Chapel Hill",
        "url": "https://services1.arcgis.com/GWbDzXVIBphv2Dgx/ArcGIS/rest/services/Roman_Empire_Cultural_Shapefiles/FeatureServer/26",
        "licence": "ODbL 1.0",
        "licenceUrl": "https://opendatacommons.org/licenses/odbl/1-0/",
        "attribution": true,
        "creditRequired": true,
        "paidBy": "Ancient World Mapping Center — Roman Republic, 60 BCE (ODbL 1.0)"
      },
      {
        "publisher": "Arend Elias Oostindiër and Rombert Stapel",
        "url": "https://doi.org/10.34894/UWMSLX",
        "licence": "CC BY-SA 4.0",
        "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0/",
        "attribution": true,
        "creditRequired": true,
        "paidBy": "Oostindiër and Stapel — Fiscal quarters of Brabant in 1374 (CC BY-SA 4.0)"
      },
      {
        "publisher": "Victor Gay, Paula E. Gobbi and Marc Goñi",
        "url": "https://doi.org/10.7910/DVN/T8UXHK",
        "licence": "CC BY 4.0",
        "licenceUrl": "https://creativecommons.org/licenses/by/4.0/",
        "attribution": true,
        "creditRequired": true,
        "paidBy": "Gay, Gobbi and Goñi — Généralités and associated territories of France in 1789 (CC BY 4.0)"
      },
      {
        "publisher": "Ancient World Mapping Center & Pedar Foss (MAGIS), via Pelagios; dates and Latin names from Pleiades",
        "url": "https://github.com/pelagios/magis-pleiades-regions",
        "licence": "CC BY (geometry: «Copyright AWMC & Foss, CC-BY», no version stated) · CC BY 3.0 (Pleiades dates and names)",
        "licenceUrl": "https://creativecommons.org/licenses/by/3.0/",
        "attribution": true,
        "creditRequired": true,
        "paidBy": "Pelagios MAGIS — Pleiades Regions (Roman provinces digitised by Pedar Foss from the Barrington Atlas; CC BY) with Pleiades (CC BY 3.0)"
      },
      {
        "publisher": "Lukasb1992 and Krzysztof Zajączkowski (Malyszkz), Wikimedia Commons",
        "url": "https://commons.wikimedia.org/wiki/File:Poland_(1975%E2%80%931991)_location_map.svg",
        "licence": "CC BY-SA 3.0",
        "licenceUrl": "https://creativecommons.org/licenses/by-sa/3.0/",
        "attribution": true,
        "creditRequired": true,
        "paidBy": "Lukasb1992 and Malyszkz — Polish voivodeships of 1975 (CC BY-SA 3.0)"
      },
      {
        "publisher": "Nejjar (University of Oxford), via Harvard Dataverse",
        "url": "https://doi.org/10.7910/DVN/YOHIFN",
        "licence": "CC0 1.0",
        "licenceUrl": "https://creativecommons.org/publicdomain/zero/1.0/",
        "attribution": false,
        "creditRequired": false,
        "paidBy": "Nejjar (University of Oxford) — Palestine 1896 and Syria and Lebanon 1926 administrative boundaries (CC0 1.0)"
      },
      {
        "publisher": "Natural Resources Canada",
        "url": "https://open.canada.ca/data/en/dataset/e88ce995-b69a-4595-a752-bb06b061b5a3",
        "licence": "Open Government Licence - Canada",
        "licenceUrl": "https://open.canada.ca/en/open-government-licence-canada",
        "attribution": true,
        "creditRequired": true,
        "paidBy": "Natural Resources Canada — Territorial Evolution, 1867 to 2003 (Open Government Licence – Canada)"
      },
      {
        "publisher": "Direção-Geral do Território (DGT)",
        "url": "https://www.dgterritorio.gov.pt/atividades/cartografia/cartografia-tematica/caop#2024",
        "licence": "CC BY 4.0",
        "licenceUrl": "https://creativecommons.org/licenses/by/4.0/",
        "attribution": true,
        "creditRequired": true,
        "paidBy": "Direção-Geral do Território — Azores historical districts (CC BY 4.0)"
      },
      {
        "publisher": "Electronic Repository of Russian Historical Statistics (RISTAT)",
        "url": "https://doi.org/10.34894/NQOASN",
        "licence": "CC0 1.0 with a request for attribution",
        "licenceUrl": "https://creativecommons.org/publicdomain/zero/1.0/",
        "attribution": false,
        "creditRequired": false,
        "paidBy": "Electronic Repository of Russian Historical Statistics (RISTAT) — Russian Empire Historical GIS Maps, 1897 (CC0 1.0)"
      },
      {
        "publisher": "Victor Gay, TRF-GIS (Toulouse School of Economics and IAST)",
        "url": "https://doi.org/10.7910/DVN/ULQYM5",
        "licence": "CC BY 4.0",
        "licenceUrl": "https://creativecommons.org/licenses/by/4.0/",
        "attribution": true,
        "creditRequired": true,
        "paidBy": "Victor Gay, TRF-GIS — Départements of metropolitan France, 1870–1940 (CC BY 4.0)"
      },
      {
        "publisher": "Riksarkivet (Swedish National Archives), via Johan Junkka’s histmaps",
        "url": "https://github.com/junkka/histmaps/blob/1f8878ccf8ac6b2179568267a80ad1d4232fbfb8/man/geom_sp.Rd",
        "licence": "CC0 1.0",
        "licenceUrl": "https://creativecommons.org/publicdomain/zero/1.0/",
        "attribution": false,
        "creditRequired": false,
        "paidBy": "Riksarkivet — Swedish historical county boundaries (histmaps, CC0 1.0)"
      },
      {
        "publisher": "RoHGIS (Andrei Nacu and Cezar Buterez)",
        "url": "https://rohgis.ro/judete_plasi_1930/",
        "licence": "CC BY 4.0",
        "licenceUrl": "https://creativecommons.org/licenses/by/4.0/",
        "attribution": true,
        "creditRequired": true,
        "paidBy": "RoHGIS — counties of the Kingdom of Romania, 1930 (CC BY 4.0)"
      },
      {
        "publisher": "Swiss Federal Statistical Office (FSO / GEOSTAT)",
        "url": "https://statistik.admin.ch/en/asset/33807929",
        "licence": "OPEN-BY",
        "licenceUrl": "https://statistik.admin.ch/en/terms-use",
        "attribution": true,
        "creditRequired": true,
        "paidBy": "Swiss Federal Statistical Office — historical cantons (OPEN-BY)"
      },
      {
        "publisher": "Central Statistics Office, Tailte Éireann and OpenStreetMap contributors",
        "url": "https://www.arcgis.com/home/item.html?id=1cee7c92caf44a12a6883ef3c0dd87b1",
        "licence": "CC BY 4.0",
        "licenceUrl": "https://creativecommons.org/licenses/by/4.0/",
        "attribution": true,
        "creditRequired": true,
        "paidBy": "Central Statistics Office and Tailte Éireann — Ireland’s 1926 census boundaries (CC BY 4.0)"
      },
      {
        "publisher": "Phelim Birch and Paddy Matthews, via Civgraph",
        "url": "https://civgraph.net/api/v1/catalogue?slug=eds-roi-1936",
        "licence": "CC BY 4.0",
        "licenceUrl": "https://creativecommons.org/licenses/by/4.0/",
        "attribution": true,
        "creditRequired": true,
        "paidBy": "Birch and Matthews / Civgraph — Irish electoral divisions and wards (CC BY 4.0)"
      },
      {
        "publisher": "Charles University, Urban and Regional Laboratory (UrRlab)",
        "url": "https://www.arcgis.com/home/item.html?id=df32702b981b4521ac3b1f481190525f",
        "licence": "CC BY 4.0",
        "licenceUrl": "https://creativecommons.org/licenses/by/4.0/",
        "attribution": true,
        "creditRequired": true,
        "paidBy": "Charles University UrRlab — Czechoslovakia’s 1950 census boundaries (CC BY 4.0)"
      },
      {
        "publisher": "Institute for the Languages of Finland (Kotus), via Paituli",
        "url": "https://paituli.csc.fi/download?data_id=kotus_pitajat_1milj_1938_shape_euref",
        "licence": "CC BY 4.0",
        "licenceUrl": "https://creativecommons.org/licenses/by/4.0/",
        "attribution": true,
        "creditRequired": true,
        "paidBy": "Kotus / Paituli — Finnish province boundaries, 1938 and 1950 (CC BY 4.0)"
      },
      {
        "publisher": "Pihkala, processed from Statistics Finland and the National Land Survey of Finland",
        "url": "https://kunnat.pihkala.info/lahteet",
        "licence": "CC BY-SA 4.0",
        "licenceUrl": "https://creativecommons.org/licenses/by-sa/4.0/",
        "attribution": true,
        "creditRequired": true,
        "paidBy": "Pihkala — Åland’s historical municipalities (CC BY-SA 4.0)"
      },
      {
        "publisher": "National Archives of Estonia (Rahvusarhiiv), via the Land and Spatial Development Board",
        "url": "https://geoportaal.maaruum.ee/est/ruumiandmed/haldus-ja-asustusjaotus/ajalooline-haldusjaotus-p827.html",
        "licence": "Attribution required by the publisher",
        "licenceUrl": "https://geoportaal.maaruum.ee/est/ruumiandmed/haldus-ja-asustusjaotus/ajalooline-haldusjaotus-p827.html",
        "attribution": true,
        "creditRequired": true,
        "paidBy": "National Archives of Estonia — interwar county boundaries"
      },
      {
        "publisher": "Slovak Environment Agency (SAŽP), for the Ministry of Environment of the Slovak Republic (MŽP SR)",
        "url": "https://data.sazp.sk/atlas-krajiny-slovenskej-republiky/ogc-open-web-services-w3s",
        "licence": "CC BY 4.0",
        "licenceUrl": "https://creativecommons.org/licenses/by/4.0/",
        "attribution": true,
        "creditRequired": true,
        "paidBy": "Slovak Environment Agency — historic Slovak regional boundaries (CC BY 4.0)"
      },
      {
        "publisher": "Virtual Shanghai (ENP-China Project)",
        "url": "https://www.virtualshanghai.net/Maps/Base?ID=2210",
        "licence": "CC0 1.0",
        "licenceUrl": "https://creativecommons.org/publicdomain/zero/1.0/",
        "attribution": false,
        "creditRequired": false,
        "paidBy": "Virtual Shanghai (ENP-China Project) — Provinces in Republican China, 1912-1949 (CC0 1.0)"
      }
    ],
    priority: { rank: 'computed from the records',
      over: 'harvesters are ordered at build by the share of units with day-precision starts (sharp(), ties by SOURCE.key); a later publisher yields to every row an earlier one placed; every publisher first yields to the OpenHistoricalMap-derived data/hist-admin1.js' },
    cadence: 'static',
    cadenceBasis: { kind: 'measured', observed: 'finished historical atlases; on 2026-10-05 the newest revision among them is Virtual Shanghai (2026-06-19), the oldest AHCB (2011)', expires: 'when a publisher announces a new edition', canon: 'scripts/histsurveys/<publisher>.mjs SOURCE' },
    builtBy: 'scripts/build-hist-admin-surveys.mjs',
  },
  'data/hist-admin-surveys-nc.js': {
    /* (describes.*) The same method as data/hist-admin-surveys.js for the two publishers whose terms are non-commercial;
       the committed bundle measured (444 rows). */
    period: { start: '1701', end: '1963' },
    extent: '444 first-level unit rows from two publishers (Spanish America, HGIS de las Indias 138; Sub-Saharan Africa colonial units, Mueller-Crepon 306); the earliest row starts in 1701 and the latest ends in 1963 (measured on the bundle)',
    method: 'Each publisher\'s own survey of first-level units, with the publisher\'s dates and their stated precision carried beside every row; nothing is interpolated; every row yields to OpenHistoricalMap wherever an in-force OpenHistoricalMap unit already covers a quarter of its ground',
    resolution: 'unit outlines simplified to a 0.004 degree tolerance with four decimals; dates as the publisher gave them, with exclusive ends',
    completeness: 'Only the regions and eras these two publishers surveyed, and only where OpenHistoricalMap holds no unit; absence is not a statement that a region had no first-level units',
    upstreams: [
      {
        "publisher": "HGIS de las Indias (Werner Stangl, University of Graz)",
        "url": "https://doi.org/10.7910/DVN/YPEU5E",
        "licence": "CC BY-NC-SA 4.0",
        "licenceUrl": "https://creativecommons.org/licenses/by-nc-sa/4.0/",
        "attribution": true,
        "creditRequired": true,
        "paidBy": "HGIS de las Indias (Werner Stangl, University of Graz) — Territorial gazetteer for Spanish America, 1701-1808"
      },
      {
        "publisher": "Carl Müller-Crepon (London School of Economics), via Harvard Dataverse",
        "url": "https://doi.org/10.7910/DVN/9JI06R",
        "licence": "CC0 1.0 (outer frames follow CShapes 2.0, CC BY-NC-SA 4.0)",
        "licenceUrl": "https://creativecommons.org/publicdomain/zero/1.0/",
        "attribution": true,
        "creditRequired": true,
        "paidBy": "Carl Müller-Crepon (LSE) — Colonial administrative units of Sub-Saharan Africa, 1895–1964 (CC0 1.0; frames after CShapes 2.0, CC BY-NC-SA 4.0)"
      }
    ],
    licence: 'CC BY-NC-SA 4.0',
    licenceUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
    priority: { rank: 'computed from the records',
      over: 'harvesters are ordered at build by the share of units with day-precision starts (sharp(), ties by SOURCE.key); a later publisher yields to every row an earlier one placed; every publisher first yields to the OpenHistoricalMap-derived data/hist-admin1.js' },
    cadence: 'static',
    cadenceBasis: { kind: 'measured', observed: 'on 2026-10-05 the HGIS de las Indias gazetteer is at V4 (2023-10-26); on 2026-11-17 the Müller-Crepon replication data is at V1.0', expires: 'when either publisher releases a new version', canon: 'scripts/histsurveys/hgisindias.mjs and scripts/histsurveys/mullercrepon.mjs SOURCE' },
    builtBy: 'scripts/build-hist-admin-surveys.mjs',
  },
  'data/hist-admin-surveys-counties.js': {
    period: { start: '1921', end: '1982' },
    extent: 'Administrative counties, county boroughs and Isles of Scilly in England and Wales across four Census editions',
    method: 'Assemble the county tier from ONS county and district records and verify the legal periods against Ordnance Survey’s register of changes.',
    resolution: 'Native EPSG:27700 geometry transformed to WGS 84 with OSTN15; the displayed overview uses the historical survey tolerance.',
    completeness: 'County-level areas with dated evidence in the source edition or applicable legal orders.',
    publisher: 'Office for National Statistics and Ordnance Survey',
    url: 'https://www.data.gov.uk/dataset/8d7d2583-3848-4959-99e7-46c86988a8a7/administrative-counties-1971-boundaries-ew',
    licence: 'Open Government Licence v3.0',
    licenceUrl: 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/',
    attribution: true, creditRequired: true,
    paidBy: 'Office for National Statistics and Ordnance Survey — Historic county boundaries of England and Wales',
    cadence: 'static',
    cadenceBasis: {kind: 'measured', observed: 'Compared the four pinned Census editions and the 1973–1982 statutory change register in December 2026', expires: 'when a publisher corrects a Census edition or an additional legal boundary edition is used', canon: 'scripts/histsurveys/ons-england-wales-editions.json'},
    builtBy: 'scripts/build-hist-admin-surveys.mjs',
  },
  'data/hist-admin-surveys-districts.js': {
    period: { start: '1974', end: '1982' },
    extent: 'The legal district tier of England and Wales in the 1981 Census boundary edition',
    method: 'Use the ONS district geometry and date the territorial and name changes against the founding Acts and the Ordnance Survey register.',
    resolution: 'Native EPSG:27700 geometry transformed with OSTN15 and retained for the survey detail index.',
    completeness: 'Districts from the 1981 ONS edition with dates constrained by the boundary orders.',
    publisher: 'Office for National Statistics and Ordnance Survey',
    url: 'https://www.data.gov.uk/dataset/5a4103a9-a9e7-4c5f-9840-a6ff9c8f1b8b/districts-1981-boundaries-ew',
    licence: 'Open Government Licence v3.0',
    licenceUrl: 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/',
    attribution: true, creditRequired: true,
    paidBy: 'Office for National Statistics and Ordnance Survey — Historic district boundaries of England and Wales',
    cadence: 'static',
    cadenceBasis: {kind: 'measured', observed: 'Compared the 1981 Census edition with the district orders and statutory change register in December 2026', expires: 'when a publisher corrects the edition or another boundary edition is used', canon: 'scripts/histsurveys/ons-england-wales-district-edition.json'},
    builtBy: 'scripts/build-hist-admin-surveys.mjs',
  },
  'data/hist-admin-surveys-scotland-regions.js': {
    period: { start: '1975', end: '1996' },
    extent: 'The nine regions and three islands areas in the Scottish 1991 Census',
    method: 'Dissolve National Records of Scotland output areas by their census region codes and date their outer boundaries from the territorial instruments.',
    resolution: 'Native EPSG:27700 vertices transformed with OSTN15.',
    completeness: 'Twelve region and island authorities in the published partition, dated for continuity around the census.',
    publisher: 'National Records of Scotland',
    url: 'https://www.data.gov.uk/dataset/33b0c436-dfe2-448e-a61c-bb9b1449d15c/census-1991-output-areas',
    licence: 'No conditions apply (Scottish Spatial Data Infrastructure)',
    licenceUrl: 'https://www.data.gov.uk/dataset/33b0c436-dfe2-448e-a61c-bb9b1449d15c/census-1991-output-areas',
    attribution: true, creditRequired: false,
    paidBy: 'National Records of Scotland — Historic regions and districts from the Scotland Census',
    cadence: 'static',
    cadenceBasis: {kind: 'measured', observed: 'Compared the published census areas against the Scottish territorial changes register in December 2026', expires: 'when the publisher corrects the edition or a dated legal boundary state is added', canon: 'scripts/histsurveys/scotland-census-1991.json'},
    builtBy: 'scripts/build-hist-admin-surveys.mjs',
  },
  'data/hist-admin-surveys-scotland-districts.js': {
    period: { start: '1975', end: '1996' },
    extent: 'The 53 district councils of the nine mainland Scottish regions',
    method: 'Dissolve National Records of Scotland output areas by their census district codes and date the perimeter of each district from territorial instruments.',
    resolution: 'Native EPSG:27700 vertices transformed with OSTN15.',
    completeness: 'All legal district councils named in the 1991 partition, dated for continuity around the census.',
    publisher: 'National Records of Scotland',
    url: 'https://www.data.gov.uk/dataset/33b0c436-dfe2-448e-a61c-bb9b1449d15c/census-1991-output-areas',
    licence: 'No conditions apply (Scottish Spatial Data Infrastructure)',
    licenceUrl: 'https://www.data.gov.uk/dataset/33b0c436-dfe2-448e-a61c-bb9b1449d15c/census-1991-output-areas',
    attribution: true, creditRequired: false,
    paidBy: 'National Records of Scotland — Historic regions and districts from the Scotland Census',
    cadence: 'static',
    cadenceBasis: {kind: 'measured', observed: 'Compared the published census areas against the Scottish territorial changes register in December 2026', expires: 'when the publisher corrects the edition or a dated legal boundary state is added', canon: 'scripts/histsurveys/scotland-census-1991.json'},
    builtBy: 'scripts/build-hist-admin-surveys.mjs',
  },
  'data/hist-admin-surveys-rusmap.js': {
    period: { start: '1914', end: '1925' },
    extent: 'Selected governorates in European Russia and central Siberia, checked against interval-specific records',
    method: 'Keep the approximate Rusmap polygons and limit their display to periods supported by the maps, territorial rosters and transfer decrees in the reviewed extract. Existing coverage must come from equivalent administrative units.',
    resolution: 'Publisher coordinates at full resolution; dates retain the precision of their evidence',
    completeness: 'Reviewed governorate outlines only',
    publisher: 'A. D. Volkov, Historical Map of Russia',
    url: 'https://rusmap.org/data/',
    licence: 'ODbL 1.0',
    licenceUrl: 'https://opendatacommons.org/licenses/odbl/1-0/',
    attribution: true, creditRequired: true,
    paidBy: 'Historical Map of Russia (Rusmap) — historical governorates (ODbL 1.0)',
    priority: { rank: 'surveyed record', over: 'yields to nearly complete coverage by equivalent OHM subdivisions' },
    cadence: 'static',
    cadenceBasis: { kind: 'measured', observed: 'reviewed the 2026-11-30 export on 2026-12-04', expires: 'when a later export is reviewed', canon: 'scripts/histsurveys/rusmap-record.json' },
    retrievedAt: '2026-12-04', generatedAt: '2026-12-04', asOf: '1914–1925',
    accuracy: 'Approximate source lines checked against contemporary maps and legal transfers; publisher vertices retained without adjustment.',
    schema: 'scripts/build-hist-admin-surveys.mjs --check',
    quality: { rows: 4, missing: 0, outOfRange: 0, duplicates: 0 },
    builtBy: 'scripts/build-hist-admin-surveys.mjs',
  },
  'data/hist-admin-surveys-ristat-rsfsr.js': {
    period: { start: '1898', end: '1925' },
    extent: 'Uralsk Oblast of the Russian Empire and Kursk Governorate of the RSFSR',
    method: 'Check the 1897 RISTAT perimeters against contemporary district rosters and official maps, for the periods the records support',
    resolution: 'Coordinates at the harvester’s precision; earliest stated precision retained in the row dates',
    completeness: 'Uralsk Oblast and Kursk Governorate over the reviewed spans',
    publisher: 'Electronic Repository of Russian Historical Statistics (RISTAT)',
    url: 'https://doi.org/10.34894/NQOASN',
    licence: 'CC0 1.0 with a request for attribution',
    licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    attribution: false, creditRequired: false,
    paidBy: 'Electronic Repository of Russian Historical Statistics (RISTAT) — Russian Empire Historical GIS Maps, 1897 (CC0 1.0)',
    priority: { rank: 'surveyed record', over: 'yields to nearly complete coverage by equivalent OHM subdivisions' },
    cadence: 'static',
    cadenceBasis: { kind: 'measured', observed: 'the version 4.0 provincial file was checked against published archive records and the 1914 map', expires: 'when a finer dated geometry is available', canon: 'scripts/histsurveys/ristat-rsfsr.mjs' },
    retrievedAt: '2026-12-02', generatedAt: '2026-12-04', asOf: '1898–1917 and 1919–1925',
    accuracy: 'The 1914 atlas shows the Uralsk provincial footprint. The Kursk district register attests its 1897 perimeter before the named transfers, including Putivl.',
    schema: 'scripts/build-hist-admin-surveys.mjs --check',
    quality: { rows: 2, missing: 0, outOfRange: 0, duplicates: 0 },
    builtBy: 'scripts/build-hist-admin-surveys.mjs',
  },
  'data/hist-admin-surveys-transcultural.js': {
    period: { start: '1919', end: '1928' },
    extent: 'Direct subdivisions of the RSFSR from the 1926 Soviet census GIS, with independently reviewed spans for Orenburg',
    method: 'Use census geometry, combining mapped subordinates with their parent as defined by contemporary decrees. The legal start limits the use of the census geometry where a unit formed or changed that year.',
    resolution: 'Coordinates at the harvester’s precision, with the antimeridian split and no overview simplification',
    completeness: 'The 1926 census and two independently reviewed Orenburg intervals. Union republics and subordinate districts are outside this first-level RSFSR set',
    publisher: 'Transcultural Empire project (Heidelberg University / Freie Universität Berlin), heiDATA',
    url: 'https://doi.org/10.11588/data/10064',
    licence: 'CC BY 4.0',
    licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
    attribution: true, creditRequired: true,
    paidBy: 'Transcultural Empire project — first-level subdivisions of the RSFSR in the 1926 census (CC BY 4.0)',
    priority: { rank: 'surveyed record', over: 'yields to nearly complete coverage by equivalent OHM subdivisions' },
    cadence: 'static',
    cadenceBasis: { kind: 'measured', observed: 'on 2026-12-02 the 1926 census GIS, version 3.0, was checked', expires: 'when a publisher announces a new edition', canon: 'scripts/histsurveys/transcultural.mjs' },
    retrievedAt: '2026-12-02', generatedAt: '2026-12-04', asOf: '1926-12-17',
    accuracy: 'Historical census cartography at the coordinates supplied by the publisher; independently checked territorial status and limited Orenburg dates.',
    schema: 'scripts/build-hist-admin-surveys.mjs --check',
    quality: { rows: 34, missing: 0, outOfRange: 0, duplicates: 0 },
    builtBy: 'scripts/build-hist-admin-surveys.mjs',
  },
  'data/hist-admin-surveys-ohm-rsfsr.js': {
    period: { start: '1923', end: '1934' },
    extent: 'Ural Oblast and two geographic phases of Siberian Krai',
    method: 'Assemble each reviewed OHM relation from its member ways and draw the complete boundaries even where live tiles carry only part of a relation.',
    resolution: 'Original member-way coordinates without rounding or simplification; day-precision spans',
    completeness: 'The three reviewed relations only',
    publisher: 'OpenHistoricalMap contributors',
    url: 'https://www.openhistoricalmap.org/',
    licence: 'CC0 1.0',
    licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    attribution: false, creditRequired: false,
    paidBy: 'OpenHistoricalMap (CC0 1.0)',
    priority: { rank: 'dated OHM relations', over: 'covers both historical Siberian Krai outlines, so the census snapshot can yield at the same level' },
    cadence: 'static',
    cadenceBasis: { kind: 'measured', observed: 'OHM relations downloaded on 2026-12-04', expires: 'when a reviewed relation gains a new version', canon: 'scripts/histsurveys/ohm-rsfsr-record.json' },
    retrievedAt: '2026-12-04', generatedAt: '2026-12-04', asOf: '1923–1934',
    accuracy: 'Positions exactly as published for each reviewed OHM relation; dates checked against the reorganization decrees.',
    schema: 'scripts/build-hist-admin-surveys.mjs --check',
    quality: { rows: 3, missing: 0, outOfRange: 0, duplicates: 0 },
    builtBy: 'scripts/build-hist-admin-surveys.mjs',
  },
};

/* the overlap that hands ground to the record — the same share scripts/build-hist-admin-fill.mjs
   uses for the same question (OVERLAP_MIN), so the two yields cannot disagree about what «already
   answered» means. ⚠ It is imported, not copied, below. */
/* ⚠ AND THE SAMPLE AND THE POINT-IN-POLYGON PASS ARE THAT FILE'S TOO — one lattice, one scanline
   (`hitMask` asks a polygon about all of a unit's points in one pass; a ray per point did not finish
   on the first trial build of this file, measured 2026-10-05: no output after 10 minutes). */
import { samplePoints, answeredSpans } from './build-hist-admin-fill.mjs';
import { area } from '@turf/area';
import { heavyEntry } from './heavy-lock.mjs';
await heavyEntry(import.meta.url);   /* queue with every other session's heavy work (scripts/heavy-lock.mjs) */

const ymd = (y, m, d) => y * 10000 + m * 100 + d;
const parseIso = (s) => { const m = /^(-?\d{1,6})-(\d\d)-(\d\d)$/.exec(String(s || '')); return m ? ymd(+m[1], +m[2], +m[3]) : null; };
const split = (n) => { const y = Math.floor(n / 10000), r = n - y * 10000; return [y, Math.floor(r / 100), r % 100]; };
const OPEN = ymd(9999, 1, 1);

function loadBundle(rel) {
  const w = {};
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), { window: w });
  return w[Object.keys(w)[0]];
}

/* ── geometry ──────────────────────────────────────────────────────────────────────────── */
function bboxOf(polys) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const p of polys) for (const [x, y] of p[0]) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; }
  return [a, b, c, d];
}
/* the harvesters hand back MultiPolygon coordinates, or the GeoJSON geometry object holding them */
const multi = (c) => (Array.isArray(c) ? c : c && c.type === 'Polygon' ? [c.coordinates] : c && c.type === 'MultiPolygon' ? c.coordinates : []);
const dayOf = (n) => { const [y, m, d] = split(n); return Date.UTC(2000, m - 1, d) / 864e5 + y * 365.2425; };
const meets = (p, q) => !(p[2] < q[0] || p[0] > q[2] || p[3] < q[1] || p[1] > q[3]);
function subtract(ivs, [s, e]) {
  const out = [];
  for (const [a, b] of ivs) { if (e <= a || s >= b) { out.push([a, b]); continue; } if (a < s) out.push([a, s]); if (e < b) out.push([e, b]); }
  return out;
}

/* ── the harvesters, discovered ─────────────────────────────────────────────────────────── */
async function harvesters() {
  const dir = path.join(ROOT, 'scripts', 'histsurveys');
  const out = [];
  for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.mjs')).sort()) {
    const mod = await import(pathToFileURL(path.join(dir, f)).href);
    if (!mod.SOURCE || typeof mod.harvest !== 'function') continue;
    out.push({ file: 'scripts/histsurveys/' + f, mod });
  }
  const only = onlyPublishers || EXTEND;
  if (EXTEND && (onlyPublishers || EXTEND.some(key => !out.some(h => h.mod.SOURCE.key === key)))) {
    throw new Error('--extend requires known publishers and cannot be combined with --only');
  }
  return only ? out.filter(h => only.includes(h.mod.SOURCE.key)) : out;
}

/* ⚠ A SNAPSHOT RECORD STATES THE SAME UNIT AGAIN AT EVERY SNAPSHOT. NRCan's territorial evolution is
   23 maps; New Brunswick is 23 rows with one outline. Drawn as rows they are one line that flickers
   its identity at every snapshot year, and a click reports a span that is an artefact of the
   publication. Consecutive rows of one name, one sovereign and the SAME outline (exact coordinates)
   whose spans touch are one span. A changed outline is a new row — that change is the record's claim. */
function collapse(units) {
  const key = (u) => u.name + '\u0001' + (u.sovereign || '') + '\u0001' + JSON.stringify(u.coords);
  const by = new Map();
  for (const u of units) { const k = key(u); if (!by.has(k)) by.set(k, []); by.get(k).push(u); }
  const out = [];
  for (const list of by.values()) {
    list.sort((a, b) => parseIso(a.start) - parseIso(b.start));
    let cur = null;
    for (const u of list) {
      if (cur && cur.end && u.start === cur.end) {
        cur = { ...cur, end: u.end, endRaw: u.endRaw, endPrecision: u.endPrecision, endDerived: u.endDerived, endBasis: u.endBasis, merged: (cur.merged || [cur.id]).concat(u.id) };
      } else { if (cur) out.push(cur); cur = u; }
    }
    if (cur) out.push(cur);
  }
  return out;
}

/* ── the record this one yields to ──────────────────────────────────────────────────────── */
function recordUnits(file = 'data/hist-admin1.js') {
  const d = loadBundle(file);
  const first = new Set(d.levels);
  const out = [];
  for (const f of d.feats) {
    if (!first.has(f[1])) continue;
    const polys = f[8].map((poly) => poly.map((ri) => d.rings[ri]).filter((r) => r && r.length >= 4)).filter((p) => p.length);
    if (!polys.length) continue;
    out.push({ polys, bb: bboxOf(polys), s: ymd(f[2], f[3], f[4]), e: ymd(f[5], f[6], f[7]), level: f[1] });
  }
  return { units: out, tolerance: d.tolerance, decimals: d.decimals };
}

/* Territory claimed by two identified polities remains two claims. A known
   neighboring polity's survey cannot stand in for this unit's own hierarchy.
   OpenHistoricalMap rows have no sovereign field, so they still use geometry. */
export function mayAnswerSurveyUnit(unit, record) {
  return !unit || !record || unit === record;
}
const areaByRecord = new WeakMap();
const surveyedFrameArea = ([west, south, east, north]) => area({
  type: 'Polygon',
  coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]],
});

/* A nationwide survey's enclosing rectangle is a generous upper bound. A
   spatial match with an unclassified record larger than that entire rectangle
   does not establish membership of a subdivision in the surveyed polity. */
export function withinSurveyJurisdiction(record, maximumArea) {
  if (record.sov || !maximumArea) return true;
  if (!areaByRecord.has(record)) {
    areaByRecord.set(record, area({ type: 'MultiPolygon', coordinates: record.polys }));
  }
  return areaByRecord.get(record) <= maximumArea;
}

function retainedRows(bundles) {
  return bundles.flatMap(({ data }) => data.feats.map((f, i) => {
    const polys = f[8].map(poly => poly.map(index => data.rings[index]));
    const a = ymd(f[2], f[3], f[4]), b = ymd(f[5], f[6], f[7]);
    return { name: f[0], names: f[9], a, b, polys, src: f[10], level: f[1],
      id: f[11], sov: f[12], dates: data.dates[i], bb: bboxOf(polys), s: a, e: b, who: data.sources[f[10]].publisher };
  }));
}

async function main() {
  const hs = await harvesters();
  if (args.includes('--fetch')) { for (const h of hs) { console.error('· fetch ' + h.mod.SOURCE.key); await h.mod.fetchRaw(); } }

  const rec = recordUnits();
  const TOL = rec.tolerance, DEC = Number.isFinite(rec.decimals) ? rec.decimals : 4;
  const gaps = HIST_ADMIN_GAPS.filter(g => g.derived === false);
  const existing = EXTEND ? gaps.map(gap => ({ gap, data: loadBundle(gap.file) })) : [];
  const sources = Object.assign({}, ...existing.map(({ data }) => data.sources));
  if (EXTEND?.some(key => Object.hasOwn(sources, key))) throw new Error('--extend only adds publishers; use a full rebuild to revise a published source');
  if (existing.some(({ gap, data }) => !gap.fullGeometry && (data.tolerance !== TOL || data.decimals !== DEC))) throw new Error('Published surveys use different geometry precision; re-run the full build');
  const retained = retainedRows(existing);
  const rows = [...retained], dropped = {};
  const stats = {};

  /* ⚠ A HARVESTER WHOSE CACHE IS MISSING FAILS THE BUILD. Skipping it would ship a record with one
     publisher silently gone and every one of its units withdrawn from the map. */
  const got = [];
  for (const h of hs) got.push({ h, r: await h.mod.harvest() });
  /* ══ ⚠ TWO PUBLISHERS ON ONE PIECE OF GROUND: THE ONE THAT STATES MORE ANSWERS ══════════════════
     The yield to OpenHistoricalMap is not enough once there are several publishers: two of them may
     stand on one year over one province. They are taken in the order of how precisely each dates
     its units (the share stated to the day, then to the month), and a later one yields to every row
     an earlier one has already placed — by the same test and share it yields to OHM with. The order
     is computed from the records, not written here. */
  const sharp = (r) => { const n = r.units.length || 1; let d = 0, m = 0; for (const u of r.units) { if (u.startPrecision === 'day') d++; else if (u.startPrecision === 'month') m++; } return d / n + m / n / 1000; };
  got.sort((p, q) => sharp(q.r) - sharp(p.r) || (p.h.mod.SOURCE.key < q.h.mod.SOURCE.key ? -1 : 1));
  const tierForLevel = level => level >= 7 ? 3 : level >= 5 ? 2 : 1;
  const pools = new Map([[1, rec.units.slice()]]);
  for (const {r} of got) {
    for (const unit of r.units) {
      if (!unit.peerLevels) continue;
      const tier = tierForLevel(unit.peerLevels[0]);
      if (unit.peerLevels.some(level => tierForLevel(level) !== tier)) {
        throw new Error('Survey peers must share one administrative tier: ' + unit.name);
      }
      if (!pools.has(tier)) pools.set(tier, recordUnits('data/hist-admin' + tier + '.js').units);
    }
  }

  for (const { h, r: harvested } of got) {
    const S = h.mod.SOURCE;
    const admits = typeof h.mod.admits === 'function' ? h.mod.admits : () => true;
    const st = stats[S.key] = { upstream: harvested.units.length + harvested.dropped.length, droppedUpstream: harvested.dropped.length, notFirstLevel: 0, collapsed: 0, yielded: 0, units: 0, rows: 0 };
    const kept = [];
    for (const u of harvested.units) {
      const ok = admits(u);
      if (ok !== true) { st.notFirstLevel++; (dropped[S.key + ':' + ok] = (dropped[S.key + ':' + ok] || 0) + 1); continue; }
      kept.push(u);
    }
    const units = collapse(kept);
    st.collapsed = kept.length - units.length;
    sources[S.key] = { publisher: S.publisher, title: S.title, url: S.url, licence: S.licence, licenceUrl: S.licenceUrl, licenceStatedAt: S.licenceStatedAt, citation: S.citation, builtBy: h.file, ...(S.retrievedAt ? { retrievedAt: S.retrievedAt } : {}),
      ...(S.nonCommercial ? { nonCommercial: true } : {}), ...(S.shareAlike ? { shareAlike: true } : {}), ...(S.inheritedTerms ? { inheritedTerms: S.inheritedTerms } : {}) };
    const placed = [];
    let n = 0;
    for (const u of units) {
      if (++n % 50 === 0) process.stderr.write('  ' + S.key + ' ' + n + '/' + units.length + '\r');
      const s = parseIso(u.start), e = u.end ? parseIso(u.end) : OPEN;
      if (s == null || !(e > s)) { (dropped[S.key + ':bad span'] = (dropped[S.key + ':bad span'] || 0) + 1); continue; }
      const polys = multi(u.coords).map((poly) => poly.filter((r) => r && r.length >= 4)).filter((p) => p.length);
      if (!polys.length) continue;
      const pts = samplePoints(polys), bb = bboxOf(polys);
      if (EXTEND) {
        const neighbors = retained.filter(r => mayAnswerSurveyUnit(u.sovereign, r.sov) && r.s < e && r.e > s && meets(r.bb, bb));
        const candidate = { polys, bb, s, e, who: S.publisher };
        if (answeredSpans(pts, bb, neighbors, s, e).spans.length ||
          neighbors.some(r => answeredSpans(samplePoints(r.polys), r.bb, [candidate], r.s, r.e).spans.length)) {
          throw new Error('Existing surveys share ground with ' + S.key + ' / ' + u.name + '; use a full rebuild to settle precedence');
        }
      }
      /* a record already answers this ground on its own spans: yield them */
      let alive = [[s, e]];
      /* the record's units together, on each interval between their own change dates (answeredSpans) */
      const targetPool = pools.get(tierForLevel(u.peerLevels?.[0] ?? LEVEL));
      const ans = surveyAnswers(u, pts, bb, targetPool, s, e);
      for (const iv of ans.spans) alive = subtract(alive, iv);
      const by = ans.who.map((r) => r.who || 'OpenHistoricalMap');
      /* ══ ⚠ A GAP BETWEEN TWO OF THE RECORD'S OWN ROWS IS A SEAM, NOT AN ABSENCE ══════════════════════
         MEASURED 2026-10-05 on the first build: all 159 rows Newberry contributed were spans of a few
         days — Connecticut 1786, Maryland 1791, Virginia 1792 — falling between two OpenHistoricalMap
         rows of the same ground whose dates disagree with Newberry's by days. The record answers that
         ground before and after; the interval is the two records disagreeing about a handover, which
         scripts/hist-fidelity.mjs already names a seam. Drawing a second outline there for three days
         is not coverage. ⚠ AND THE SECOND BUILD SHOWED THE SAME AT THE EDGES: 145 one-day rows, each the
         last day of a Newberry version where OpenHistoricalMap's exclusive end and Newberry's inclusive
         one (converted +1) disagree by a day. So once the record answers ANY of a unit's span, a
         remaining piece shorter than a year is dropped — a year being the coarsest precision any of
         these records states, inside which a handover's dating cannot be told apart. A unit the
         record does not answer at all keeps its whole span, however short (a census year is a year). */
      const cut = !(alive.length === 1 && alive[0][0] === s && alive[0][1] === e);
      if (u.snapshotAt) {
        const observed = parseIso(u.snapshotAt);
        alive = alive.filter(([a, b]) => a <= observed && observed < b);
      } else if (cut && !u.peerLevel && !u.peerLevels) alive = alive.filter(([a, b]) => dayOf(b) - dayOf(a) >= 366);
      if (!alive.length) { st.yielded++; continue; }
      if (alive.length !== 1 || alive[0][0] !== s || alive[0][1] !== e) st.yielded++;
      const keepFull = HIST_ADMIN_GAPS.some(g => g.surveyPublisher === S.key && g.fullGeometry);
      const geometry = { type: 'MultiPolygon', coordinates: polys };
      const g = keepFull ? geometry : simplifyGeoJSON(
        { type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry }] },
        { tolerance: TOL, decimals: DEC }).features[0].geometry;
      const simp = multi(g);
      st.units++;
      const who = [...new Set(by)].join(' / ') || 'another record';
      /* the publisher's own statement, at its own precision; a year before 1 keeps its sign ('-0030') */
      const raw = (iso, p) => { const m = /^(-?\d+)-(\d\d)-(\d\d)$/.exec(iso); return !m ? iso : p === 'year' ? m[1] : p === 'month' ? m[1] + '-' + m[2] : iso; };
      for (const [a, b] of alive) {
        placed.push({polys, bb, s: a, e: b, who: S.publisher,
          level: u.peerLevel ?? u.peerLevels?.[0] ?? LEVEL, sov: u.sovereign, targetPool});
        rows.push({
          name: u.name, names: Object.fromEntries(Object.entries(u.names || { en: u.name }).filter(([, v]) => v)),
          a, b, polys: simp, src: S.key, id: u.id, sov: u.sovereign || null,
          dates: {
            start: { raw: u.startRaw === undefined ? raw(u.start, u.startPrecision) : u.startRaw, precision: u.startPrecision, ...(u.startDerived ? { derived: true, basis: u.startBasis } : {}), ...(a !== s ? { derived: true, basis: who + ' answers for this ground until here' } : {}) },
            end: u.end ? { raw: u.endRaw === undefined ? raw(u.end, u.endPrecision) : u.endRaw, precision: u.endPrecision, ...(u.endDerived ? { derived: true, basis: u.endBasis } : {}), ...(b !== e ? { derived: true, basis: who + ' answers for this ground from here' } : {}) }
                       : { raw: null, precision: null, ...(b !== e ? { derived: true, basis: who + ' answers for this ground from here' } : {}) },
          },
        });
        st.rows++;
      }
    }
    for (const {targetPool, ...record} of placed) targetPool.push(record);
    console.error('  ' + S.key + ' ' + JSON.stringify(st));
  }

  /* ══ ⚠ A NON-COMMERCIAL SOURCE IS NEVER MIXED INTO THE OPEN RECORD ═════════════════════════════
     A share-alike non-commercial licence binds the file that combines its geometry. So each record
     HIST_ADMIN_GAPS (js/border-coast.js) declares as non-derived takes exactly the publishers whose own
     `nonCommercial` matches its own — the separation data/cshapes.js keeps for CShapes. */
  for (const G of gaps) {
    const keys = new Set(publishersFor(G, sources));
    if (args.includes('--only') && G.surveyPublisher && !keys.has(G.surveyPublisher)) continue;
    if (args.includes('--only') && !G.surveyPublisher &&
        Object.keys(sources).every(key => HIST_ADMIN_GAPS.some(g => g.surveyPublisher === key))) continue;
    const mine = rows.filter((r) => keys.has(r.src));
    if (EXTEND && !mine.some(row => EXTEND.includes(row.src))) continue;
    const S = Object.fromEntries(Object.entries(sources).filter(([key]) => keys.has(key)));
    const publisher = hs.find(h => h.mod.SOURCE.key === G.surveyPublisher)?.mod.SOURCE;
    write(G, mine, S, G.fullGeometry ? (publisher?.geometryTolerance ?? 0) : TOL, DEC,
      !!(G.fullGeometry && publisher?.sourceCoordinates));
  }
  if (Object.keys(dropped).length) console.error('  not first-level / dropped: ' + JSON.stringify(dropped));
}

export function surveyAnswers(unit, points, box, pool, start, end) {
  const maximumArea = unit.sovereign && unit.sovereignBounds ? surveyedFrameArea(unit.sovereignBounds) : 0;
  const relevant = pool.filter(row => row.s < end && row.e > start && meets(row.bb, box) &&
    mayAnswerSurveyUnit(unit.sovereign, row.sov) && withinSurveyJurisdiction(row, maximumArea));
  const peerLevels = unit.peerLevels || (unit.peerLevel ? [unit.peerLevel] : null);
  if (!peerLevels) return answeredSpans(points, box, relevant, start, end);
  // A containing administration is not the same tier. Require near-complete coverage at the same tier.
  return answeredSpans(points, box, relevant.filter(row => peerLevels.includes(row.level)), start, end, 0.9);
}

function publishersFor(gap, sources) {
  if (gap.surveyPublisher) return Object.keys(sources).filter(key => key === gap.surveyPublisher);
  const separate = new Set(HIST_ADMIN_GAPS.map(g => g.surveyPublisher).filter(Boolean));
  return Object.keys(sources).filter(key => !separate.has(key) && !!sources[key].nonCommercial === !!gap.nonCommercial);
}

function write(G, rows, sources, TOL, DEC, sourceCoordinates) {
  const level = G.level ?? LEVEL;
  /* ⚠ A PUBLISHER IS CREDITED FOR WHAT THE FILE DRAWS FROM IT, NOT FOR BEING ASKED. Measured on the
     2026-10-05 build: OpenHistoricalMap already answered every interval of Newberry's states and of the
     1926 USSR layer, so neither contributed a row — a credit to them would say the map draws their
     outlines when it draws none. Their harvesters stay: the yield is re-measured on every build, and a
     unit OHM stops answering is drawn from them again, credited again. */
  const used = new Set(rows.map((r) => r.src));
  sources = Object.fromEntries(Object.entries(sources).filter(([k]) => used.has(k)));
  rows = rows.slice().sort((p, q) => p.a - q.a || (p.name < q.name ? -1 : p.name > q.name ? 1 : 0));
  const rings = [], ringKey = new Map(), feats = [], dates = {};
  const pool = (r) => { const k = JSON.stringify(r); let i = ringKey.get(k); if (i == null) { i = rings.push(r) - 1; ringKey.set(k, i); } return i; };
  rows.forEach((r, i) => {
    const [sy, sm, sd] = split(r.a), [ey, em, ed] = split(r.b);
    feats.push([r.name, level, sy, sm, sd, ey, em, ed, r.polys.map((p) => p.map(pool)), r.names.en ? r.names : { en: r.name, ...r.names }, r.src, r.id, r.sov]);
    dates[i] = r.dates;
  });
  const src = Object.values(sources).map((s) => s.publisher + ', ' + s.title + ' (' + s.licence + ')').join(' · ') + ' · assembled by scripts/build-hist-admin-surveys.mjs'
    + (G.nonCommercial ? ' · this file: CC BY-NC-SA 4.0' : '');
  const provenance = G.surveyPublisher ? GOVERNANCE[G.file] : null;
  const built = new Date().toISOString().slice(0, 10);
  const data = { v: 1, src, ...(provenance ? { ...provenance, generatedAt: built } : {}),
    built, tolerance: TOL, decimals: DEC, levels: [level], dateSemantics: 'exclusive-end',
    ...(G.licence || G.nonCommercial ? { licence: G.licence || 'CC BY-NC-SA 4.0' } : {}),
    ...(sourceCoordinates ? { precision: { sourceCoordinates: true } } : {}), sources, dates, rings, feats };
  const out = path.join(ROOT, G.file);
  fs.writeFileSync(out, 'window.' + G.global + '=' + JSON.stringify(data) + ';\n');
  console.error('· wrote ' + G.file + ' ' + (fs.statSync(out).size / 1e6).toFixed(2) + ' MB | rows ' + feats.length + ' | rings ' + rings.length + ' | sources ' + Object.keys(sources).join(','));
  for (const y of [1800, 1850, 1897, 1900, 1926, 1950]) {
    const t = ymd(y, 7, 1);
    console.error('  in force ' + y + ': ' + feats.filter((f) => ymd(f[2], f[3], f[4]) <= t && ymd(f[5], f[6], f[7]) > t).length);
  }
}

/* ── --check: the committed bytes, offline ─────────────────────────────────────────────── */
/* the js/reference-data.js row naming each URL — the row that pays a publisher's credit */
const ROW_BY_URL = new Map([...fs.readFileSync(path.join(ROOT, 'js', 'reference-data.js'), 'utf8').matchAll(/\{n:'((?:[^'\\]|\\.)*)',u:'([^']*)'/g)].map((m) => [m[2], m[1].replace(/\\'/g, "'")]));
async function checkGovernance(fail, gaps) {
  const S = {};
  for (const f of fs.readdirSync(path.join(ROOT, 'scripts', 'histsurveys')).filter((n) => n.endsWith('.mjs'))) {
    const m = await import(pathToFileURL(path.join(ROOT, 'scripts', 'histsurveys', f)).href); if (m.SOURCE) S[m.SOURCE.key] = m.SOURCE;
  }
  const rows = ROW_BY_URL;
  for (const G of gaps) {
    if (!fs.existsSync(path.join(ROOT, G.file))) continue;
    const d = loadBundle(G.file), record = GOVERNANCE[G.file] || {};
    const decl = record.upstreams || (record.publisher ? [record] : []);
    if (record.quality && (record.quality.rows !== d.feats.length || d.quality?.rows !== d.feats.length))
      fail.push(G.file + ': the published row count changed — record the actual measurement in GOVERNANCE');
    const want = Object.keys(d.sources || {}).map((k) => S[k]).filter(Boolean);
    if (decl.length !== want.length) fail.push(G.file + ': GOVERNANCE names ' + decl.length + ' publisher(s), the bundle credits ' + want.length + ' — rewrite the literal from scripts/histsurveys/*.mjs SOURCE');
    for (const w of want) {
      const u = decl.find((x) => x.url === w.url);
      if (!u) { fail.push(G.file + ': GOVERNANCE does not declare ' + w.publisher); continue; }
      for (const k of ['publisher', 'licence', 'licenceUrl']) if (u[k] !== w[k]) fail.push(G.file + ': GOVERNANCE ' + k + ' of ' + w.key + ' is «' + u[k] + '», its harvester says «' + w[k] + '»');
      if (u.paidBy && rows.get(w.url) !== u.paidBy) fail.push(G.file + ': paidBy of ' + w.key + ' is not the js/reference-data.js row at ' + w.url);
    }
  }
}
async function check() {
  const fail = [], said = [];
  const gaps = HIST_ADMIN_GAPS.filter(g => g.derived === false &&
    (!onlyPublishers || onlyPublishers.includes(g.surveyPublisher)));
  if (onlyPublishers && (new Set(onlyPublishers).size !== onlyPublishers.length || gaps.length !== onlyPublishers.length)) {
    throw new Error('--check --only requires distinct publisher keys with separate survey bundles');
  }
  await checkGovernance(fail, gaps);
  for (const G of gaps) {
    const n0 = fail.length;
    checkOne(G, fail);
    if (fail.length === n0) said.push(G.file);
  }
  if (fail.length) { for (const m of fail.slice(0, 20)) console.error('✖ ' + m); process.exit(1); }
  console.log('✓ hist-admin-surveys — ' + said.join(', ') + ': every row dated as its source states it, every publisher licensed and credited, no non-commercial publisher in an open record');
}
function checkOne(G, fail) {
  const level = G.level ?? LEVEL;
  const ok = (c, m) => { if (!c) fail.push(G.file + ': ' + m); };
  if (!fs.existsSync(path.join(ROOT, G.file))) { fail.push(G.file + ' is missing'); return; }
  const d = loadBundle(G.file);
  ok(d && d.v === 1, 'v must be 1');
  ok(/^\d{4}-\d\d-\d\d$/.test(d.built || ''), 'built must be an ISO date');
  ok(Array.isArray(d.levels) && d.levels.length === 1 && d.levels[0] === level, 'levels must be [' + level + ']');
  ok(!G.nonCommercial || d.licence === 'CC BY-NC-SA 4.0', 'a non-commercial record must state its own licence');
  ok(!G.licence || d.licence === G.licence, 'a separately licensed record must state its licence');
  const S = d.sources || {};
  ok(!G.surveyPublisher || Object.keys(S).every(key => key === G.surveyPublisher), 'a single-publisher record may contain only its own source');
  for (const [k, s] of Object.entries(S)) {
    ok(!!s.nonCommercial === !!G.nonCommercial, 'publisher ' + k + (s.nonCommercial ? ' is non-commercial and may not be combined into an open record' : ' is open but sits in the non-commercial record'));
    ok(s.licence && /^https?:/.test(s.licenceUrl || '') && /^https?:/.test(s.licenceStatedAt || ''), 'publisher ' + k + ' must state its licence, its licence URL and where the licence was read');
    ok(s.publisher && s.citation, 'publisher ' + k + ' must name itself and the citation it asks for');
    ok(String(d.src || '').includes(s.publisher), 'src must credit ' + s.publisher);
    ok(ROW_BY_URL.has(s.url), 'publisher ' + k + ' has no js/reference-data.js row at ' + s.url + ' — the sources page would not name what the map draws');
  }
  for (let i = 0; i < d.rings.length; i++) {
    const r = d.rings[i];
    if (!Array.isArray(r) || r.length < 4 || r[0][0] !== r[r.length - 1][0] || r[0][1] !== r[r.length - 1][1]) { fail.push(G.file + ': ring ' + i + ' is not a closed ring of 4+ points'); break; }
  }
  const used = new Set();
  d.feats.forEach((f, i) => {
    if (f.length !== 13) { fail.push(G.file + ': feat ' + i + ' has ' + f.length + ' columns, not 13'); return; }
    if (!f[0] || !f[9] || !f[9].en) fail.push(G.file + ': feat ' + i + ' has no name');
    if (f[1] !== level) fail.push(G.file + ': feat ' + i + ' is outside its declared administrative tier');
    if (!S[f[10]]) fail.push(G.file + ': feat ' + i + ' names publisher «' + f[10] + '», which `sources` does not declare');
    if (!(ymd(f[2], f[3], f[4]) < ymd(f[5], f[6], f[7]))) fail.push(G.file + ': feat ' + i + ' ends before it starts');
    for (const p of f[8]) for (const ri of p) { if (!(ri >= 0 && ri < d.rings.length)) fail.push(G.file + ': feat ' + i + ' points outside the ring pool'); used.add(ri); }
    /* ⚠ THE RECORD NEVER STATES A DAY ITS PUBLISHER DID NOT. A row whose publisher states only a year
       opens on 1 January of it (the tiers' reading of «1867») — any other day would be invented. */
    const dt = d.dates && d.dates[i];
    if (!dt?.start || !(dt.start.raw || (dt.start.derived && dt.start.basis))) { fail.push(G.file + ': feat ' + i + ' carries no source date or stated derivation'); return; }
    if (!dt.start.derived) {
      const mm = /^(-?\d+)(?:-(\d\d))?(?:-(\d\d))?$/.exec(dt.start.raw) || [];
      const [y, m, dd] = [Number(mm[1]), mm[2] ? Number(mm[2]) : 0, mm[3] ? Number(mm[3]) : 0];
      if (y !== f[2] || (m && m !== f[3]) || (dd && dd !== f[4]) || (!m && (f[3] !== 1 || f[4] !== 1))) fail.push(G.file + ': feat ' + i + ' opens on ' + f.slice(2, 5).join('-') + ' but its publisher states ' + dt.start.raw);
    }
  });
  ok(used.size === d.rings.length, 'every pooled ring must be used (' + used.size + ' of ' + d.rings.length + ')');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (args.includes('--check')) check().catch((e) => { console.error('FAILED', e); process.exit(1); });
  else main().catch((e) => { console.error('FAILED', e); process.exit(1); });
}
