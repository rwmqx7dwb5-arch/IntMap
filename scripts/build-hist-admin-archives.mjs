#!/usr/bin/env node
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { heavyEntry } from './heavy-lock.mjs';
import { norm, precisionOf } from './histrecon/dossier-check.mjs';

export const GOVERNANCE = {
  'data/hist-admin-archival-regions.js': {
    period: { start: '1900', end: '2000' },
    extent: 'First-level archival subdivisions of Ethiopia, Kenya, Madagascar, Persia and Iran, and Saudi Arabia, in their individually documented periods',
    method: 'Trace reviewed internal boundaries on the contemporary maps and check administrative rank and membership in the official records. For coastal subdivisions, close the reviewed interior joins on an independently documented coastline.',
    resolution: 'Shared archival lines at the scale of each source and the independent Natural Earth 1:10,000,000 coast',
    completeness: 'Arsi in 1975–1976, four western Ethiopian regions in 1975–1978, Arsi and Shewa in 1979, nine federal Ethiopian regions and two city administrations in 1995–2000, the 1924 Northern Frontier Province, Hormuz in 1900–1908 and the documented 1910 mainland of Astarabad, two Iranian subdivisions, three Saudi mainland provinces and the two main Farasan Islands of Jazan during their reviewed dates, reviewed Malagasy regions and provinces in 1937 and 1947–1951, and Madagascar’s six provinces including both main offshore islands in 1957–1960.',
    upstreams: [
      {
        publisher: 'John M. Cohen, The Scandinavian Institute of African Studies',
        url: 'https://www.diva-portal.org/smash/get/diva2%3A274046/FULLTEXT01.pdf#page=152',
        licence: 'unknown',
        attribution: false,
        creditRequired: false,
      },
      {
        publisher: 'GeoNames',
        url: 'https://www.geonames.org/',
        licence: 'CC BY 4.0',
        licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
        attribution: true,
        creditRequired: true,
        paidBy: 'GeoNames',
      },
      {
        publisher: 'Journal officiel de Madagascar et dépendances',
        url: 'https://www.rfnum.org/ark:/12148/bpt6k6477656q/f4.item',
        licence: 'Public domain',
        attribution: false,
        creditRequired: false,
      },
      {
        publisher: 'Hubert Deschamps, ORSTOM, archived by the Internet Archive',
        url: 'https://web.archive.org/web/20240412180938/https://horizon.documentation.ird.fr/exl-doc/pleins_textes/divers11-03/15847.pdf#page=21',
        licence: 'Source map rights retained',
        attribution: false,
        creditRequired: false,
      },
      {
        publisher: 'Famine Early Warning Systems Network (FEWS NET)',
        url: 'https://fews.net/ethiopia-fews-net-admin-boundaries-january-1994-december-2000',
        licence: 'FEWS NET public data, attribution required',
        licenceUrl: 'https://help.fews.net/fdp/data-and-information-use-and-attribution-policy',
        attribution: true,
        creditRequired: true,
        paidBy: 'FEWS NET — Ethiopia administrative boundaries, 1994–2000',
      },
      {
        publisher: 'Central Intelligence Agency, Perry-Castaneda Library Map Collection at the University of Texas at Austin',
        url: 'https://maps-prod.lib.utexas.edu/maps/africa/txu-pclmaps-oclc-11302687-ethiopia_pol-1979.jpg',
        licence: 'Public domain',
        licenceUrl: 'https://maps-prod.lib.utexas.edu/maps/faq.html',
        attribution: false,
        creditRequired: false,
      },
      {
        publisher: 'Central Intelligence Agency, Library of Congress',
        url: 'https://upload.wikimedia.org/wikipedia/commons/e/e2/Ethiopia%2C_administrative_divisions._LOC_94686091.jpg',
        licence: 'Public domain (U.S. government work)',
        licenceUrl: 'https://commons.wikimedia.org/wiki/File:Ethiopia,_administrative_divisions._LOC_94686091.jpg',
        attribution: false,
        creditRequired: false,
      },
      {
        publisher: 'Directorate of Overseas Surveys, reproduced by Kenya’s Interim Independent Boundaries Review Commission',
        url: 'https://iebc.or.ke/uploads/resources/oep20PEuYn.pdf#page=44',
        licence: 'unknown',
        attribution: false,
        creditRequired: false,
      },
      {
        publisher: 'Hyacinth Louis Rabino, E. J. W. Gibb Memorial Trust',
        url: 'https://katalog.marmara.edu.tr/veriler/yordambt/cokluortam/8A/T0053827.pdf',
        licence: 'Public domain',
        attribution: false,
        creditRequired: false,
      },
      {
        publisher: 'Arthur William Stiffe, The Geographical Magazine and the British Library',
        url: 'https://www.qdl.qa/en/archive/81055/vdc_100023320860.0x000002',
        licence: 'Public domain',
        attribution: false,
        creditRequired: false,
      },
      {
        publisher: 'U.S. Geological Survey and NASA, Landsat 2',
        url: 'https://landsatlook.usgs.gov/stac-server/collections/landsat-c2l1/items/LM02_L1TP_180048_19751026_20200908_02_T2',
        licence: 'Public domain',
        attribution: false,
        creditRequired: false,
      },
      {
        publisher: 'Statistical Centre of Iran, Statistical Publications Division',
        url: 'https://upload.wikimedia.org/wikipedia/commons/b/bd/Semnan_Fargang_Abadi45.pdf',
        licence: 'Public domain',
        licenceUrl: 'https://www.wipo.int/wipolex/en/legislation/details/7708',
        attribution: false,
        creditRequired: false,
      },
      {
        publisher: 'Statistical Centre of Iran, Statistical Publications Division',
        url: 'https://upload.wikimedia.org/wikipedia/commons/9/9d/Bakhtiari_va_Chaharmahal_Fargang_Abadi45.pdf',
        licence: 'Public domain',
        licenceUrl: 'https://www.wipo.int/wipolex/en/legislation/details/7708',
        attribution: false,
        creditRequired: false,
      },
      {
        publisher: 'Carl Müller-Crepon, via Harvard Dataverse',
        url: 'https://doi.org/10.7910/DVN/9JI06R',
        licence: 'CC0 1.0',
        licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
        attribution: false,
        creditRequired: false,
      },
      {
        publisher: 'Service géographique de Madagascar, Bibliothèque nationale de France',
        url: 'https://gallica.bnf.fr/ark:/12148/btv1b530668346',
        licence: 'Public domain',
        attribution: false,
        creditRequired: false,
      },
      {
        publisher: 'Natural Earth',
        url: 'https://www.naturalearthdata.com/about/terms-of-use/',
        licence: 'Public domain',
        attribution: false,
        creditRequired: false,
      },
      {
        publisher: 'US National Archives and Records Administration, CIA Map Branch',
        url: 'https://catalog.archives.gov/id/159082231',
        licence: 'Public domain',
        attribution: false,
        creditRequired: false,
      },
      {
        publisher: 'Central Intelligence Agency, Perry-Castaneda Library Map Collection at the University of Texas at Austin',
        url: 'https://maps-prod.lib.utexas.edu/maps/middle_east_and_asia/saudi_arabia_rel_1974.pdf',
        licence: 'Public domain',
        licenceUrl: 'https://www.cia.gov/site-policies/',
        attribution: false,
        creditRequired: false,
      },
    ],
    cadence: 'static',
    cadenceBasis: {
      kind: 'derived',
      observed: 'pinned editions of an archival map, official notices and the physical coastline',
      expires: 'when a reviewed archive dossier changes',
      canon: 'scripts/histrecon/archival-regions',
    },
  },
  'data/hist-admin-districts.js': {
    period: { start: '1937', end: '1976' },
    extent: 'Reviewed districts in Madagascar in 1937, 1948–1951 and 1957–1960 and the three Awrajas of Arsi in 1976',
    method: 'Read district borders on shared interior lines and match the names to dated official records. The 1937 source perimeter contributes no coordinates. For the two later island districts the official maps establish membership and the provincial coastline supplies the geometry.',
    resolution: 'Full reviewed interior coordinates as stored, with no further simplification. The source digitization remains approximate.',
    completeness: 'Closed districts whose names and tier have been independently reviewed, including the main islands of Nossi-Bé and Sainte-Marie in 1948–1951 and 1957–1960 and Arsi’s three Awrajas in 1976.',
    upstreams: [
      {
        publisher: 'John M. Cohen, The Scandinavian Institute of African Studies',
        url: 'https://www.diva-portal.org/smash/get/diva2%3A274046/FULLTEXT01.pdf#page=152',
        licence: 'unknown',
        attribution: false,
        creditRequired: false,
      },
      {
        publisher: 'GeoNames',
        url: 'https://www.geonames.org/',
        licence: 'CC BY 4.0',
        licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
        attribution: true,
        creditRequired: true,
        paidBy: 'GeoNames',
      },
      {
        publisher: 'Journal officiel de Madagascar et dépendances',
        url: 'https://www.rfnum.org/ark:/12148/bpt6k6477656q/f4.item',
        licence: 'Public domain',
        attribution: false,
        creditRequired: false,
      },
      {
        publisher: 'Madagascar Service de Statistique, archived by INED/CEPED',
        url: 'https://ireda.ceped.org/inventaire/ressources/mdg-1955-1958-rad-k1_carte_administrative_1948.pdf',
        licence: 'Public domain',
        attribution: false,
        creditRequired: false,
      },
      {
        publisher: 'Natural Earth',
        url: 'https://www.naturalearthdata.com/about/terms-of-use/',
        licence: 'Public domain',
        attribution: false,
        creditRequired: false,
      },
      {
        publisher: 'Carl Müller-Crepon, via Harvard Dataverse',
        url: 'https://doi.org/10.7910/DVN/9JI06R',
        licence: 'CC0 1.0',
        licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
        attribution: false,
        creditRequired: false,
      },
      {
        publisher: 'Journal officiel de Madagascar et dépendances',
        url: 'https://www.rfnum.org/ark:/12148/bpt6k64953890/f7.item',
        licence: 'Public domain',
        attribution: false,
        creditRequired: false,
      },
    ],
    cadence: 'static',
    cadenceBasis: {
      kind: 'derived',
      observed: 'pinned editions of an archival map and official notices',
      expires: 'when the reviewed archive dossier changes',
      canon: 'scripts/histrecon/districts',
    },
  },
};

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const bundles = [
  { directory: 'archival-regions', field: 'regions', file: 'hist-admin-archival-regions.js',
    global: '__HISTADMARCHIVALREGIONS', level: 4, decimals: 12 },
  { directory: 'districts', field: 'districts', file: 'hist-admin-districts.js',
    global: '__HISTADMDISTRICTS', level: 6, decimals: 6 },
];
const readJson = path => JSON.parse(readFileSync(path, 'utf8'));

function effectiveDates(year, span) {
  const { from = String(year), to = String(year + 1), endBasis = 'end of the documented snapshot year' } = span ?? {};
  for (const raw of [from, to]) {
    const iso = norm(raw);
    const date = new Date(iso + 'T00:00:00Z');
    assert.ok(Number.isFinite(+date) && date.toISOString().slice(0, 10) === iso, 'Invalid archival date ' + raw);
  }
  assert.ok(norm(from) < norm(to) && norm(from) < norm(String(year + 1)) && norm(to) > norm(String(year))
    && endBasis.trim(), 'Invalid archival span');
  return {
    start: { raw: from, precision: precisionOf(from) },
    end: { raw: to, precision: precisionOf(to), derived: true, basis: endBasis },
  };
}

const ringEdges = ring => ring.slice(1).map((next, index) => [ring[index].join(','), next.join(',')].sort().join('|'));

function interiorRuns(edges, edgeCounts) {
  const runs = [];
  for (const [index, edge] of edges.entries()) {
    if (edgeCounts.get(edge) !== 2) continue;
    if (runs.at(-1)?.[1] === index) runs.at(-1)[1]++;
    else runs.push([index, index + 1]);
  }
  return runs.length ? runs : 0;
}

function assemble({ directory, field, level, decimals }, built) {
  const feats = [], rings = [], dates = {}, sources = {}, ids = new Set(), ringIds = new Map();
  const reviewedInteriorRuns = {};
  function pool(ring) {
    assert.ok(ring.length >= 4 && ring[0].every((n, i) => n === ring.at(-1)[i]), 'The district ring is open');
    assert.ok(ring.every(([lon, lat]) => Math.abs(lon) <= 180 && Math.abs(lat) <= 90), 'The district ring leaves the globe');
    const key = JSON.stringify(ring);
    if (!ringIds.has(key)) ringIds.set(key, rings.push(ring) - 1);
    return ringIds.get(key);
  }
  const inputDir = join(ROOT, 'scripts', 'histrecon', directory);
  const inputs = readdirSync(inputDir).filter(name => name.endsWith('.json')).sort();
  assert.ok(inputs.length, 'No archival dossiers in ' + directory);
  for (const input of inputs) {
    const { country, year, source, span, sharedInteriorEdges, [field]: units } = readJson(join(inputDir, input));
    const record = country + '-' + year;
    assert.match(country, /^[A-Z]{3}$/u);
    assert.ok(Number.isInteger(year) && !sources[record] && units.length);
    sources[record] = source;
    const usedRings = new Set();
    for (const { id, names, polygons, region, span: unitSpan } of units) {
      const effective = effectiveDates(year, unitSpan ?? span);
      const tuple = [effective.start, effective.end].flatMap(({ raw }) => norm(raw).split('-').map(Number));
      assert.ok(!ids.has(id) && names.en && names.ja && polygons.length, 'Invalid or repeated unit ' + id);
      dates[feats.length] = {
        ...effective,
        line: { certainty: 'approximate', note: source.precisionNote },
        ...(region ? { parentRegion: region } : {}),
      };
      const pooled = polygons.map(polygon => polygon.map(pool));
      pooled.flat().forEach(index => usedRings.add(index));
      feats.push([names.en, level, ...tuple, pooled,
        names, record, id, country]);
      ids.add(id);
    }
    if (sharedInteriorEdges) {
      const byRing = [...usedRings].map(index => [index, ringEdges(rings[index])]);
      const counts = new Map();
      for (const [, edges] of byRing) for (const edge of edges) counts.set(edge, (counts.get(edge) ?? 0) + 1);
      assert.ok([...counts.values()].every(count => count <= 2), 'Ambiguous shared archival edge in ' + input);
      assert.ok([...counts.values()].some(count => count === 2), 'No shared archival edge in ' + input);
      for (const [index, edges] of byRing) reviewedInteriorRuns[index] = interiorRuns(edges, counts);
    }
  }
  const terms = [...new Set(Object.values(sources).map(source => source.licence))];
  const creditLinks = new Set();
  const escapeCredit = value => value.replace(/[&<>"]/gu, character =>
    ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[character]);
  for (const { requiredCredit } of Object.values(sources)) {
    if (!requiredCredit) continue;
    const url = new URL(requiredCredit.url);
    assert.equal(url.protocol, 'https:');
    assert.ok(requiredCredit.name?.trim());
    creditLinks.add('<a href="' + escapeCredit(url.href) + '" target="_blank" rel="noopener">' +
      escapeCredit(requiredCredit.name) + '</a>');
  }
  return {
    v: 1,
    src: 'IntMap archival reconstruction from reviewed interior lines and contemporary official records. Source terms: ' + terms.join(' · ') +
      (creditLinks.size ? ' · ' + [...creditLinks].join(' · ') : ''),
    built,
    tolerance: 0,
    decimals,
    precision: { targetTolerance: 0, decimals },
    levels: [level],
    dateSemantics: 'exclusive-end',
    sources, dates, rings, feats,
    ...(Object.keys(reviewedInteriorRuns).length ? { reviewedInteriorRuns } : {}),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await heavyEntry(import.meta.url);
  for (const spec of bundles) {
    const output = join(ROOT, 'data', spec.file);
    const encode = data => 'window.' + spec.global + '=' + JSON.stringify(data) + ';\n';
    if (process.argv.includes('--check')) {
      const actual = readFileSync(output, 'utf8');
      const bundle = JSON.parse(actual.slice(actual.indexOf('=') + 1, actual.lastIndexOf(';')));
      assert.match(bundle.built, /^\d{4}-\d{2}-\d{2}$/u);
      assert.equal(actual, encode(assemble(spec, bundle.built)), spec.file + ' differs from the reviewed dossiers');
      console.log('✓ ' + spec.file + ' — ' + bundle.feats.length + ' reviewed rows');
    } else {
      const bundle = assemble(spec, new Date().toISOString().slice(0, 10));
      writeFileSync(output, encode(bundle));
      console.log('· wrote ' + spec.file + ' — ' + bundle.feats.length + ' reviewed rows');
    }
  }
}
