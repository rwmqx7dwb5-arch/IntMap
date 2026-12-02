/* The Python geometry reader uses pyshp and Shapely. This command owns the shipped
   record and its source declaration, like the other historical record builders. */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { agreeOrRefuse } from './lib/gov-stamp.mjs';
import { heavyEntry } from './heavy-lock.mjs';
await heavyEntry(import.meta.url);   /* queue with every other session's heavy work (scripts/heavy-lock.mjs) */

export const GOVERNANCE = {
  'data/hist-admin-changes.json': {
    publisher: 'Japan Ministry of Land, Infrastructure, Transport and Tourism (survey); Nakatsugawa City (transfer history)',
    url: 'https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N03-v2_2.html',
    licence: 'MLIT National Land Numerical Information terms, commercial reuse with attribution; the change date is a municipal historical fact.',
    licenceUrl: 'https://nlftp.mlit.go.jp/ksj/other/agreement_02.html', attribution: true,
    paidBy: 'MLIT Japan — National Land Numerical Information (N03), dated administrative boundaries',
    retrievedAt: '2026-11-30', generatedAt: '2026-11-30', asOf: '2025-03-01',
    upstreams: [
      {publisher: 'MLIT Japan', url: 'https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N03-v2_2.html',
        licence: 'MLIT National Land Numerical Information terms (commercial reuse permitted with attribution)',
        licenceUrl: 'https://nlftp.mlit.go.jp/ksj/other/agreement_02.html', attribution: true, creditRequired: true,
        paidBy: 'MLIT Japan — National Land Numerical Information (N03), dated administrative boundaries',
        fields: 'Municipalities and shared administrative edges surveyed for October 1, 2000, based on 1:25,000 maps; not cadastral or legal survey geometry.'},
      {publisher: 'Nakatsugawa City', url: 'https://www.city.nakatsugawa.lg.jp/soshikikarasagasu/yamaguchi/local/1152.html',
        licence: 'Published historical facts (no text reproduced)', attribution: false,
        fields: 'Effective date and whole-village membership transfer between prefectures.'},
    ],
    priority: {disjoint: ['Municipal geometry and shared edges (N03)', 'Effective date and membership transfer (municipal history)']},
    cadence: 'static',
    cadenceBasis: {kind: 'measured', observed: 'The 2000 N03 survey predates the dated 2005 transfer.',
      expires: 'when either publisher corrects the transfer or geometry, or another documented transfer is added',
      canon: 'scripts/build-hist-admin-changes.py'},
    builtBy: 'scripts/build-hist-admin-changes.mjs',
    schema: 'parents indexed by ISO 3166-2; changes keyed by id and dated as YYYYMMDD, with two versions and a shared longitude/latitude vertex pool. Each version has the two parent polygons, their common line and the section used with current tiles.',
    quality: {rows: 1, missing: {id:0, municipality:0, effective:0}, outOfRange: {}, duplicates:0},
    period: {start:'2000-10-01', note:'N03 municipal boundaries on the survey date; transfer effective 2005-02-13. Nakatsugawa City describes continuing membership on its page updated 2025-03-01.'},
    extent: 'The Nagano–Gifu prefectural boundary around former Yamaguchi village (JIS 20431), Japan. Each record carries its exact local bounding boxes.',
    method: 'Intersect the two surveyed prefectures and the two historical base outlines at their shared crossings. Transfer the surveyed municipality from one parent to the other on the documented date, preserving all shapes outside that local patch.',
    resolution: 'N03 version 2.2, based on 1:25,000 topographic maps; local shared-edge geometry in JGD2000 longitude/latitude rounded to eight decimal places.',
    completeness: 'One dated inter-prefectural transfer. Both prefectures exhaust the local survey window on both sides of the transfer. This file is not a national or global inventory of transfers.',
    accuracy: 'The source gives no metre-level guarantee. For the reviewed transfer the derived later line and the independent 2006 N03 prefectural boundary differ by up to 0.000626 degrees (symmetric Hausdorff distance in the live-line box); not cadastral or legal-survey precision.',
  },
};

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const here = fileURLToPath(new URL('../', import.meta.url));
  const result = execFileSync('python', ['scripts/build-hist-admin-changes.py'], {
    cwd: here, encoding: 'utf8', env: {...process.env, PYTHONIOENCODING: 'utf-8'}, maxBuffer: 16 * 1024 * 1024,
  });
  const data = JSON.parse(result);
  const day = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Tokyo'}).format(new Date());
  const gov = agreeOrRefuse(GOVERNANCE['data/hist-admin-changes.json'], data.changes,
    {fields:{id:{}, municipality:{}, effective:{}}, key:['id']}, day);
  writeFileSync(new URL('../data/hist-admin-changes.json', import.meta.url), JSON.stringify({...gov, ...data}) + '\n');
}
