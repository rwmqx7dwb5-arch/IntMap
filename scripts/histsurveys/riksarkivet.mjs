/* The verified county polygons in histmaps (not the unverified unit classes).
 * To refresh the pinned cache, Python needs rdata, pyproj and shapely >= 2.1.
 * Run: node scripts/histsurveys/riksarkivet.mjs --fetch
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = 'https://github.com/junkka/histmaps';
const REVISION = '1f8878ccf8ac6b2179568267a80ad1d4232fbfb8';
const DATASET = REPO + '/blob/' + REVISION + '/man/geom_sp.Rd';
const SCB = 'https://www.scb.se/contentassets/9299bfcd87ba4c828a8d46b4db49d67a/be0101_do_2002.pdf#page=79';
const DIRECTORY = join(tmpdir(), 'intmap-histsurveys-cache', 'riksarkivet', REVISION);
const CACHE = join(DIRECTORY, 'county-wgs84-v1.json');
const DOSSIER = new URL('../histrecon/dossiers/SWE-lan-1974.json', import.meta.url);
const MANIFEST = new URL('./riksarkivet-county-review.json', import.meta.url);

export const SOURCE = {
  key: 'riksarkivet',
  publisher: 'Riksarkivet (Swedish National Archives), via Johan Junkka’s histmaps',
  title: 'Historiska GIS-kartor — Swedish counties',
  url: DATASET,
  licence: 'CC0 1.0',
  licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
  licenceStatedAt: DATASET,
  citation: 'Riksarkivet, Historiska GIS-kartor, via Johan Junkka, histmaps, revision ' + REVISION
    + '. County outlines reprojected from SWEREF99 TM and historical names checked against Statistics Sweden: ' + SCB,
};

export async function fetchRaw() {
  if (existsSync(CACHE)) return CACHE;
  const base = 'https://raw.githubusercontent.com/junkka/histmaps/' + REVISION + '/data/';
  const checksums = {
    'geom_sp.rda': '4593c9a831973f867f98c9a555c0d037fc08d62c301fa684f1e8a2ecfdef0e08',
    'geom_meta.rda': '23831f38a2dd108f1b56b23fcc21fe7e0df9f3abb1df537ea323ed7035a64581',
  };
  mkdirSync(DIRECTORY, { recursive: true });
  for (const [name, sha] of Object.entries(checksums)) {
    const response = await fetch(base + name, { signal: AbortSignal.timeout(60000) });
    if (!response.ok) throw new Error('histmaps ' + name + ': HTTP ' + response.status);
    const payload = Buffer.from(await response.arrayBuffer());
    if (createHash('sha256').update(payload).digest('hex') !== sha) throw new Error('histmaps source changed: ' + name);
    writeFileSync(join(DIRECTORY, name), payload);
  }
  const converter = fileURLToPath(new URL('./riksarkivet.py', import.meta.url));
  const extracted = execFileSync(process.env.PYTHON || 'python', [converter, DIRECTORY], { maxBuffer: 32 * 1024 * 1024 });
  const parsed = JSON.parse(extracted);
  if (!parsed.length) throw new Error('histmaps returned no county polygons');
  writeFileSync(CACHE, extracted);
  return CACHE;
}

const iso = y => String(y) + '-01-01';

export function countyUnits(rows, review, successor) {
  const units = [], dropped = [];
  const handover = Number(successor.slice(0, 4));
  if (successor !== iso(handover)) throw new Error('Expected the Swedish dossier to start on a year boundary');
  for (const row of rows) {
    const end = review.inclusiveEnds[row.id]?.year ?? row.end;
    const first = Math.max(row.start, review.firstYear), last = Math.min(end, handover - 1);
    if (last < first) { dropped.push(row.id); continue; }
    const name = review.names[row.code]?.name ?? row.name + ' län';
    const startClipped = first !== row.start;
    const endClipped = last !== end;
    units.push({
      id: row.id, name, names: { sv: name }, sovereign: 'SWE', coords: row.coords,
      start: iso(first), end: iso(last + 1), startPrecision: row.start === 0 ? null : 'year', endPrecision: row.end === 9999 ? null : 'year',
      startRaw: row.start === 0 ? null : String(row.start), endRaw: row.end === 9999 ? null : String(row.end),
      ...(startClipped ? { startDerived: true, startBasis: review.firstBasis } : {}),
      ...(endClipped ? { endDerived: true, endBasis: 'The SCB-based Swedish county dossier draws this land from ' + successor } :
        { endDerived: true, endBasis: review.inclusiveEnds[row.id]?.basis ?? 'histmaps end is inclusive; Chronos stops at the start of the following year' }),
    });
  }
  return { units, dropped };
}

export async function harvest() {
  const review = JSON.parse(readFileSync(MANIFEST, 'utf8'));
  const { scope } = JSON.parse(readFileSync(DOSSIER, 'utf8'));
  if (!existsSync(CACHE)) throw new Error('Riksarkivet cache missing; run node scripts/histsurveys/riksarkivet.mjs --fetch');
  return countyUnits(JSON.parse(readFileSync(CACHE, 'utf8')), review, scope.from);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url) && process.argv.includes('--fetch')) {
  console.log(await fetchRaw());
}
