import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bbox } from '@turf/turf';
import { archivalEdges } from '../../../js/hist-archival-territory.js';
import { answeredSpans, recordUnits, samplePoints } from '../../build-hist-admin-fill.mjs';
import { territory } from '../../histsurveys/congo.mjs';

export const GOVERNANCE = {
  'data/hist-admin-recon.js': {
    publisher: 'IntMap',
    url: 'https://github.com/rwmqx7dwb5-arch/IntMap/tree/main/scripts/histrecon',
    licence: 'IntMap licence and original per-record third-party terms (LICENSE §5)',
    licenceUrl: 'https://github.com/rwmqx7dwb5-arch/IntMap/blob/main/LICENSE',
    attribution: true,
    paidBy: 'IntMap — reconstructed historical first-level divisions: dossiers of cited facts',
    retrievedAt: '2026-12-05', generatedAt: '2026-12-05', asOf: '1940–1960',
    period: { start: '1940-01-01', end: '1960-06-30' },
    extent: 'Reconstructed Équateur and Katanga periods in Belgian Congo',
    method: 'Apply the existing survey-coverage test and split the reconstructed date intervals around the dated survey.',
    resolution: 'All reconstruction coordinates are preserved at the original precision; split dates keep the survey date precision.',
    completeness: 'Every reconstructed Congo row is checked against the dated surveys. All other rows, dates, rings and sources are preserved.',
    accuracy: 'The unchanged rows, rings and provenance are verified by digest; a split is checked against the actual survey interval.',
    cadence: 'static',
    cadenceBasis: { kind: 'measured', observed: 'verified the published reconstruction and archived survey windows on 2026-12-05',
      expires: 'when the reconstruction or the dated survey changes', canon: 'scripts/histrecon/congo/reconcile-survey.mjs' },
    schema: 'scripts/build-hist-admin-recon.mjs --check',
    quality: { rows: 6, missing: 0, outOfRange: 0, duplicates: 0 },
    priority: { rank: 'dated survey', over: 'reconstructed Congo units with enough of their ground answered by the survey' },
    builtBy: 'scripts/histrecon/congo/reconcile-survey.mjs',
  },
};

const legacy = new URL('../../../data/hist-admin-recon.js', import.meta.url);
const survey = 'data/hist-admin-surveys-congo.js';
const prefix = 'window.__HISTADMRECON=';
const baselineSha256 = '5207113f966e36ed1acb0c4f6c90a3577557a8d115c71092dea6d83d32488e3c';
const composedSha256 = 'c080bc0c0d5bbe49bf2a3e96ddf94ba61daa7bfb7dcf9f0fd0ebdcb4fe3b83c7';
const retainedBundleSha256 = '9c327ca761dd652b566387c7cc80ec6150dbeea933449d64aecc060baff0a741';
const scope = 'recon:COD';
const sha256 = text => createHash('sha256').update(text).digest('hex');
const day = ([year, month, date]) => year * 10000 + month * 100 + date;
const parts = t => [Math.floor(t / 10000), Math.floor(t / 100) % 100, t % 100];
const iso = t => parts(t).map((v, i) => String(v).padStart(i === 0 ? 4 : 2, '0')).join('-');
function dateRecord(t, precision = 'day') {
  const raw = precision === 'year' ? iso(t).slice(0,4) : precision === 'month' ? iso(t).slice(0,7) : iso(t);
  const basis = precision === 'day' ? 'the era map or a dated record changes on this day'
    : 'representation key for a survey dated to the ' + precision;
  return { raw, precision, derived: true, basis };
}

function outsideCongo({ feats, dates, ...unchanged }) {
  return sha256(JSON.stringify({
    ...unchanged,
    rows: feats.flatMap((row, i) => row[10] === scope ? [] : [[i, row, dates[i]]]),
  }));
}

export function combine(archive, peers, datePrecision = new Map(archivalEdges(territory().epochs))) {
  const kept = outsideCongo(archive);
  const result = { ...archive, feats: archive.feats.slice(), dates: { ...archive.dates } };
  const changes = [];
  for (const [i, row] of archive.feats.entries()) {
    if (row[10] !== scope) continue;
    const s = day(row.slice(2, 5)), e = day(row.slice(5, 8));
    const coords = row[8].map(poly => poly.map(j => archive.rings[j]));
    const bounds = bbox({ type: 'MultiPolygon', coordinates: coords });
    const { spans } = answeredSpans(samplePoints(coords), bounds, peers, s, e);
    if (!spans.length) continue;
    const retained = [];
    let cursor = s;
    for (const [first, after] of spans) {
      if (cursor < first) retained.push([cursor, first]);
      cursor = after;
      changes.push({ unit: row[11], from: iso(first), to: iso(after) });
    }
    if (cursor < e) retained.push([cursor, e]);
    if (!retained.length) throw new Error(`Reconciliation would remove the whole dated record ${row[11]}`);
    for (const [j, [from, to]] of retained.entries()) {
      // Keep the original ring table and every existing row index. A period
      // that resumes after a dated survey can reuse the same rings.
      const index = j === 0 ? i : result.feats.length;
      const next = row.slice();
      next.splice(2, 6, ...parts(from), ...parts(to));
      result.feats[index] = next;
      result.dates[index] = { ...archive.dates[i] };
      if (from !== s) result.dates[index].start = dateRecord(from, datePrecision.get(from));
      if (to !== e) result.dates[index].end = dateRecord(to, datePrecision.get(to));
    }
  }
  if (outsideCongo(result) !== kept) throw new Error('Reconciliation changed the retained records, rings or provenance');
  return { result, changes, retainedSha256: kept };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const raw = fs.readFileSync(legacy, 'utf8');
  const inputSha256 = sha256(raw);
  if (![baselineSha256, composedSha256].includes(inputSha256)) throw new Error('Unverified reconstruction input');
  if (!raw.startsWith(prefix) || !raw.endsWith(';\n')) throw new Error('Unrecognized reconstruction bundle');
  const archive = JSON.parse(raw.slice(prefix.length, -2));
  const { result, changes, retainedSha256 } = combine(archive, recordUnits([survey]));
  if (retainedSha256 !== retainedBundleSha256) throw new Error('Retained records differ from the verified published bundle');
  const output = prefix + JSON.stringify(result) + ';\n';
  if (sha256(output) !== composedSha256) throw new Error(`Unexpected reconciliation: ${JSON.stringify(changes)}`);
  if (output !== raw) fs.writeFileSync(legacy, output);
  console.log(JSON.stringify({ inputSha256, composedSha256, retainedSha256, changes }));
}
