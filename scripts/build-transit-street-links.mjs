import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { FEEDS, feedById } from '../js/transit-feeds.js';
import { fetchChecked, USER_AGENT } from './lib/upstream.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const CREDIT = 'Transit walking links — OpenStreetMap contributors (Geofabrik extracts)';
const licences = 'https://opendatacommons.org/licenses/odbl/1-0/';
export const GOVERNANCE = (() => {
  const declaration = (source, extent) => ({
    publisher:'OpenStreetMap contributors', url:source, licence:'ODbL-1.0', licenceUrl:licences, attribution:true, paidBy:CREDIT,
    upstreams:[{ publisher:'OpenStreetMap contributors via Geofabrik', url:source, licence:'ODbL-1.0',
      licenceUrl:licences, attribution:true, creditRequired:true, paidBy:CREDIT, fields:'pedestrian-accessible ways, node topology and coordinates' }],
    cadence:'static', cadenceBasis:{ kind:'derived', observed:'Each copy is a dated OpenStreetMap extract matched to the published timetable stop coordinates once at build time.',
      expires:'when the walking links are rebuilt against a different extract', canon:'scripts/build-transit-street-links.mjs' },
    schema:'v1, directed stop-coordinate pairs with length in metres and mapped walking line coordinates',
    period:'Snapshot at the replication timestamp recorded in the published data file',
    extent,
    method:'Shortest paths over shared OpenStreetMap nodes on pedestrian-accessible ways, matched to published timetable stop positions.',
    resolution:'Metre distance and 0.000001 degree OpenStreetMap line coordinates',
    completeness:'Positive matches between nearby stop positions in the named extract. Counts of candidates and matches accompany each snapshot.',
    accuracy:'The street graph is subject to OpenStreetMap completeness. Snaps to graph nodes are limited to 25 m and the time is estimated from a walking speed.',
    builtBy:'scripts/build-transit-street-links.mjs',
  });
  return {
    'data/transit-street-lu.json': declaration('https://download.geofabrik.de/europe/luxembourg-latest.osm.pbf', 'Luxembourg Geofabrik extract and Luxembourg timetable stops'),
    'data/transit-street-mc.json': declaration('https://download.geofabrik.de/europe/monaco-latest.osm.pbf', 'Monaco Geofabrik extract and Monaco timetable stops'),
  };
})();

async function main() {
  const [, , id, localExtract] = process.argv;
  const file = feedById(id)?.streetLinks, decl = GOVERNANCE[file];
  if (!decl) throw new Error('Choose a timetable with a licensed street extract: ' + FEEDS.filter((f) => f.streetLinks).map((f) => f.id).join(', '));
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'intmap-transit-street-'));
  try {
    const pbf = localExtract || path.join(temp, 'extract.osm.pbf');
    if (!localExtract) fs.writeFileSync(pbf, await fetchChecked(decl.url, { headers:{ 'user-agent':USER_AGENT } },
      { as:'buffer', timeoutMs:300000 }));
    const extracted = path.join(temp, 'links.json');
    execFileSync('python', [path.join(ROOT, 'scripts/build-transit-street-links.py'),
      path.join(ROOT, 'data/transit-' + id + '.json'), pbf, decl.url, extracted], { stdio:'inherit' });
    const links = JSON.parse(fs.readFileSync(extracted, 'utf8'));
    const { links:rows, ...snapshot } = links;
    const { measureQuality } = await import('../js/data-governance.js');
    const quality = measureQuality(rows.map(([a,b,c,d,metres]) => ({ key:[a,b,c,d].join(':'), metres })),
      { fields:{ metres:{ min:0 } }, key:['key'] });
    const retrievedAt = new Date(localExtract ? fs.statSync(pbf).mtime : Date.now()).toISOString();
    const bundle = { ...decl, ...snapshot, retrievedAt, generatedAt:new Date().toISOString(), quality, offeredUnder:'ODbL-1.0', links:rows };
    const destination = path.join(ROOT, file), pending = destination + '.' + process.pid + '.tmp';
    fs.writeFileSync(pending, JSON.stringify(bundle) + '\n');
    try { fs.renameSync(pending, destination); }
    catch (error) { fs.unlinkSync(pending); throw error; }
  } finally {
    // The temp directory is uniquely owned. The only possible members are the two files above.
    for (const file of fs.readdirSync(temp)) fs.unlinkSync(path.join(temp, file));
    fs.rmdirSync(temp);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((error) => { console.error(error); process.exitCode = 1; });
