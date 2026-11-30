#!/usr/bin/env node
/* ============================================================================
 *  IntMap · scripts/transit-discover.mjs — DISCOVER the open GTFS timetables of the world and say, for
 *  each, whether IntMap (a commercial service) may compile and show it
 * ----------------------------------------------------------------------------
 *  js/transit-feeds.js ships the feeds whose PUBLISHER's licence was read by a person; that list was
 *  Luxembourg alone. A hand-written list cannot grow to the world, and it cannot tell Atlas about the
 *  thousands of feeds that exist and are NOT usable. This script does both by DISCOVERY:
 *
 *    1 · reads the Mobility Database catalogue (MobilityData, CC0 — https://files.mobilitydatabase.org/
 *        feeds_v2.csv, no key, no account) and keeps the GTFS-schedule feeds that are active and need
 *        no authentication;
 *    2 · classifies each feed's licence link with js/transit-licence.js (the GRAMMAR of the licence
 *        families: CC terms, the national licences with one canonical URL each);
 *    3 · joins public GTFS resource metadata from transport.data.gouv.fr by download identity
 *        (validated transport modes, service window and shape availability);
 *    4 · writes data/transit-feed-catalogue.json: one row per feed with a verdict —
 *            usable-lead   the stated licence permits commercial use  (NOT yet read at the publisher)
 *            unusable      the stated licence forbids it (NonCommercial / NoDerivatives)
 *            unknown       a licence page nobody has read
 *            none          no licence stated — NOT public domain, never used
 *
 *    node scripts/transit-discover.mjs              fetch the catalogue, write data/transit-feed-catalogue.json
 *    node scripts/transit-discover.mjs --csv f.csv  the same from a local copy (a test, or offline)
 *                           --pan datasets.json  optional saved French national access point metadata
 *    node scripts/transit-discover.mjs --report     the counts by verdict and country, nothing written
 *    node scripts/transit-discover.mjs --check      the committed catalogue is what its own classifier derives
 *
 *  ⚠ A usable-lead is a LEAD. js/transit-feeds.js still requires the publisher's own page to be read
 *  before a feed is BUILT (the aggregator copies a link a contributor gave; the publisher may say
 *  otherwise). The catalogue lets Atlas say «a feed exists, the licence reported is X, it is not
 *  shipped» — and, for the others, «it exists and may not be used, because …».
 * ==========================================================================*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyLicence } from '../js/transit-licence.js';
import { fetchChecked, USER_AGENT } from './lib/upstream.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const OUT = 'data/transit-feed-catalogue.json';
export const CATALOGUE_URL = 'https://files.mobilitydatabase.org/feeds_v2.csv';
const PAN_URL = 'https://transport.data.gouv.fr/api/datasets';
const PAN_TERMS = 'https://doc.transport.data.gouv.fr/le-point-d-acces-national/generalites/mentions-legales-et-conditions-generales-dutilisation';

/* ⚠ 出自は値である（check:datagov が実行せずに読む）。 */
export const GOVERNANCE = {
  [OUT]: {
    upstreams: [
      { publisher: 'MobilityData — Mobility Database', url: 'https://mobilitydatabase.org/', licence: 'CC0-1.0', licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/', attribution: false, creditRequired: false,
        fields: 'per feed: provider, location, licence link, direct-download link, stop bounding box, status. The catalogue (metadata) is CC0 per github.com/MobilityData/mobility-database-catalogs; the feeds it points to keep their own publishers\' terms.',
        paidBy: 'Mobility Database — MobilityData (catalogue of open GTFS feeds, CC0 1.0)' },
      { publisher: 'France — Ministry for Ecological Transition, National Access Point for transport data', url: PAN_URL,
        licence: 'Public database reuse with source and date of update', licenceUrl: PAN_TERMS, attribution: true, creditRequired: true,
        fields: 'GTFS resource page, publisher, update time, validated modes, dates, shape availability and resource licence metadata',
        paidBy: 'Transport timetable catalogue metadata — French National Access Point (transport.data.gouv.fr)' },
    ],
    publisher: 'MobilityData — Mobility Database and the French National Access Point (classified by IntMap)',
    url: 'https://mobilitydatabase.org/',
    licence: 'MobilityData CC0 1.0; French National Access Point public database reuse terms', licenceUrl: PAN_TERMS, attribution: true,
    paidBy: 'Mobility Database — MobilityData (catalogue of open GTFS feeds, CC0 1.0)',
    cadence: 'P7D',
    cadenceBasis: {
      kind: 'measured',
      observed: 'measured 2026-11-21: the CSV is rewritten by MobilityData daily (object generation changes between fetches); feeds are added and retired weekly at most',
      expires: 'if the catalogue moves from files.mobilitydatabase.org or stops being published as CSV',
      canon: 'scripts/transit-discover.mjs CATALOGUE_URL',
    },
    autoRefresh: 'key-free requests for the MobilityData CSV and French national access point dataset catalogue; resource metadata is refreshed by matching download identities',
    schema: 'scripts/transit-discover.mjs --check (rows [id, country, provider, place, licenceUrl, spdx, verdict, downloadUrl, bbox, published?]) — read by js/transit-catalogue.js',
    builtBy: 'scripts/transit-discover.mjs',
  },
};

/* RFC 4180 (quoted fields, doubled quotes, newlines inside quotes) */
export function parseCsv(s) {
  const rows = []; let r = [], f = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { r.push(f); f = ''; }
    else if (c === '\n') { r.push(f); rows.push(r); r = []; f = ''; }
    else if (c !== '\r') f += c;
  }
  if (f || r.length) { r.push(f); rows.push(r); }
  return rows;
}

/* a download link may carry the catalogue's own access token (transport.data.gouv.fr): a credential is never stored */
const bare = (u) => { try { const x = new URL(u); for (const k of [...x.searchParams.keys()]) if (/token|key|secret|auth/i.test(k)) x.searchParams.delete(k); return x.toString(); } catch (_) { return u; } };
const num = (x) => { const v = parseFloat(x); return Number.isFinite(v) ? Math.round(v * 1e4) / 1e4 : null; };

const serviceDay = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

/* The data.gouv.fr dataset licence identifiers (also used by transit-feeds.js). A
   recognised URL describes the declared terms, while the resource page is the citation. */
const panLicenceUrls = new Map([
  ['lov2', 'https://www.data.gouv.fr/pages/legal/licences/etalab-2.0'],
  ['odc-odbl', 'https://opendatacommons.org/licenses/odbl/1.0/'],
]);

function resourceKey(raw) {
  if (!raw) return null;
  try {
    const url = new URL(bare(raw));
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null;
    url.hash = '';
    const resource = /^(?:www\.)?data\.gouv\.fr$/.test(url.hostname) && /^\/api\/1\/datasets\/r\/([a-f\d-]{36})\/?$/i.exec(url.pathname);
    return resource ? 'data.gouv.fr:' + resource[1].toLowerCase() : url.href;
  } catch (_) { return null; }
}

function panSourcePage(raw) {
  try {
    const page = new URL(bare(raw));
    return page.origin === new URL(PAN_URL).origin && !page.username && !page.password ? page.href : null;
  } catch (_) { return null; }
}

function publishedResources(datasets) {
  if (!Array.isArray(datasets)) throw new Error('the French access point no longer returns a dataset list');
  const byResource = new Map(), byOriginal = new Map();
  const index = (table, key, value) => {
    if (key) table.set(key, table.has(key) ? null : value);
  };
  for (const dataset of datasets) {
    for (const resource of dataset.resources || []) {
      if (String(resource.format).toLowerCase() !== 'gtfs') continue;
      const sourceUrl = panSourcePage(resource.page_url);
      if (!sourceUrl) continue;
      const licenceUrl = panLicenceUrls.get(dataset.licence) || null;
      const rights = classifyLicence(licenceUrl);
      const licence = dataset.licence ? { code:dataset.licence, url:licenceUrl,
        spdx:rights.spdx, commercial:rights.commercial } : null;
      const m = resource.metadata || {};
      const coverage = serviceDay(m.start_date) && serviceDay(m.end_date) && m.start_date <= m.end_date
        ? { start:m.start_date, end:m.end_date } : null;
      const rawModes = Array.isArray(m.modes) ? m.modes : resource.modes;
      const modes = [...new Set((Array.isArray(rawModes) ? rawModes : []).filter((v) => typeof v === 'string' && v.trim()))].sort();
      const fact = { sourceUrl, downloadUrl:resourceKey(resource.url) ? bare(resource.url) : null,
        publisher:dataset.publisher?.name || null, updated:resource.updated || null,
        available:typeof resource.is_available === 'boolean' ? resource.is_available : null,
        modes, coverage, hasShapes:typeof m.has_shapes === 'boolean' ? m.has_shapes : null, licence };
      index(byResource, resourceKey(resource.url), fact);
      index(byOriginal, resourceKey(resource.original_url), fact);
    }
  }
  return (downloadUrl) => {
    const key = resourceKey(downloadUrl);
    return byResource.has(key) ? byResource.get(key) : byOriginal.get(key);
  };
}

function validPublished(fact) {
  if (!panSourcePage(fact.sourceUrl) || (fact.downloadUrl !== null && !resourceKey(fact.downloadUrl))) return false;
  if (!Array.isArray(fact.modes) || !fact.modes.every((mode) => typeof mode === 'string' && mode.trim())) return false;
  if ([fact.hasShapes, fact.available].some((value) => value !== true && value !== false && value !== null)) return false;
  if (fact.coverage && (!serviceDay(fact.coverage.start) || !serviceDay(fact.coverage.end) || fact.coverage.end < fact.coverage.start)) return false;
  if (!fact.licence) return true;
  const licenceUrl = panLicenceUrls.get(fact.licence.code) || null;
  const rights = classifyLicence(licenceUrl);
  return fact.licence.url === licenceUrl && fact.licence.spdx === rights.spdx && fact.licence.commercial === rights.commercial;
}

/** The same source revisions yield the same candidate rows. */
export function deriveCatalogue(csv, panDatasets = []) {
  const [head, ...body] = parseCsv(csv);
  const ix = Object.fromEntries(head.map((k, i) => [k, i]));
  for (const need of ['id', 'data_type', 'status', 'location.country_code', 'provider', 'urls.direct_download', 'urls.authentication_type', 'urls.license']) {
    if (!(need in ix)) throw new Error('the catalogue no longer has the column «' + need + '» — read the new layout before trusting a classification');
  }
  const g = (r, k) => (r[ix[k]] || '').trim();
  const publishedFor = publishedResources(panDatasets);
  const rows = []; const seen = new Set();
  for (const r of body) {
    if (r.length < head.length - 2) continue;
    if (g(r, 'data_type') !== 'gtfs' || g(r, 'status') !== 'active') continue;
    if (g(r, 'urls.authentication_type') !== '0') continue;           /* a key or login is not a public timetable */
    const id = g(r, 'id'); if (!id || seen.has(id)) continue; seen.add(id);
    const lic = g(r, 'urls.license'); const c = classifyLicence(lic);
    const w = num(g(r, 'location.bounding_box.minimum_longitude')), s = num(g(r, 'location.bounding_box.minimum_latitude')), e = num(g(r, 'location.bounding_box.maximum_longitude')), n = num(g(r, 'location.bounding_box.maximum_latitude'));
    const url = bare(g(r, 'urls.direct_download'));
    const published = publishedFor(url);
    rows.push([id, g(r, 'location.country_code'), g(r, 'provider'), g(r, 'location.municipality') || g(r, 'location.subdivision_name'), lic, c.spdx || '', c.verdict, url,
      [w, s, e, n].every((v) => v != null) ? [w, s, e, n] : null, ...(published ? [published] : [])]);
  }
  rows.sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return rows;
}

export function summarise(rows) {
  const by = {}; const country = {};
  for (const r of rows) { by[r[6]] = (by[r[6]] || 0) + 1; const c = (country[r[1]] = country[r[1]] || { total: 0, usable: 0 }); c.total++; if (r[6] === 'usable-lead') c.usable++; }
  return { feeds: rows.length, byVerdict: by, countries: Object.keys(country).length, countriesWithUsable: Object.values(country).filter((c) => c.usable).length };
}

function bundleOf(rows, today) {
  return {
    v: 1, ...GOVERNANCE[OUT], retrievedAt: today, generatedAt: today, asOf: today,
    src: 'Mobility Database catalogue filtered to active, key-free GTFS schedule feeds. Joined resource metadata: France — Ministry for Ecological Transition, transport.data.gouv.fr, retrieved ' + today + '. Each published record gives its source and update date.',
    columns: ['id', 'country', 'provider', 'place', 'licenceUrl', 'spdx', 'verdict', 'downloadUrl', 'bbox', 'published'],
    verdicts: { 'usable-lead': 'the stated licence permits commercial use; the publisher\'s page has not been read', unusable: 'the stated licence forbids commercial use or derivatives', unknown: 'a licence page nobody has read', none: 'no licence stated — never used' },
    summary: summarise(rows), feeds: rows,
  };
}

async function main() {
  const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
  const out = path.join(ROOT, OUT);
  if (process.argv.includes('--check')) {
    const b = JSON.parse(fs.readFileSync(out, 'utf8')); const bad = [];
    for (const r of b.feeds) {
      const c = classifyLicence(r[4]);
      if (c.verdict !== r[6] || (c.spdx || '') !== r[5]) bad.push(r[0] + ': stored ' + r[6] + ' but the classifier says ' + c.verdict);
      if (r[9] && !validPublished(r[9])) bad.push(r[0] + ': invalid published resource evidence');
    }
    if (JSON.stringify(b.summary) !== JSON.stringify(summarise(b.feeds))) bad.push('summary does not match the rows');
    if (bad.length) { console.error('transit-feed-catalogue: ' + bad.length + ' problem(s)\n  ' + bad.slice(0, 10).join('\n  ')); process.exit(1); }
    console.log('transit-feed-catalogue ok — ' + b.feeds.length + ' feeds, ' + b.feeds.filter((r) => r[9]).length + ' with published resource evidence; every verdict checked');
    return;
  }
  const csvPath = arg('--csv'), panPath = arg('--pan');
  const headers = { 'user-agent': USER_AGENT };
  const [csv, pan] = await Promise.all([
    csvPath ? fs.readFileSync(csvPath, 'utf8') : fetchChecked(CATALOGUE_URL, { headers }, { as:'text', attempts:3, timeoutMs:120000 }),
    panPath ? JSON.parse(fs.readFileSync(panPath, 'utf8')) : csvPath ? []
      : fetchChecked(PAN_URL, { headers }, { as:'json', attempts:3, timeoutMs:120000 }),
  ]);
  const rows = deriveCatalogue(csv, pan);
  console.log(JSON.stringify(summarise(rows)));
  if (process.argv.includes('--report')) return;
  fs.writeFileSync(out, JSON.stringify(bundleOf(rows, new Date().toISOString().slice(0, 10))) + '\n');
  console.log('wrote', OUT, fs.statSync(out).size, 'bytes');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e); process.exit(1); });
