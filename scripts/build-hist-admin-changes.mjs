/* The Python geometry reader uses pyshp, Shapely and pyproj. This command owns the shipped
   record and its source declaration, like the other historical record builders. */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { agreeOrRefuse } from './lib/gov-stamp.mjs';
import { heavyEntry } from './heavy-lock.mjs';
await heavyEntry(import.meta.url);   /* queue with every other session's heavy work (scripts/heavy-lock.mjs) */

export const GOVERNANCE = {
  'data/hist-admin-changes.json': {
    publisher: 'MLIT Japan and IGN France (survey); Nakatsugawa City and the Journal officiel de la République française (transfer dates)',
    url: 'https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N03-v2_2.html',
    licence: 'MLIT National Land Numerical Information terms and IGN Licence Ouverte 2.0, commercial reuse with attribution; transfer dates are published facts.',
    licenceUrl: 'https://nlftp.mlit.go.jp/ksj/other/agreement_02.html', attribution: true,
    paidBy: 'MLIT Japan — National Land Numerical Information (N03), dated administrative boundaries',
    retrievedAt: '2026-12-05', generatedAt: '2026-12-05', asOf: '2026-01-01',
    upstreams: [
      {publisher: 'MLIT Japan', url: 'https://nlftp.mlit.go.jp/ksj/gml/datalist/KsjTmplt-N03-v2_2.html',
        licence: 'MLIT National Land Numerical Information terms (commercial reuse permitted with attribution)',
        licenceUrl: 'https://nlftp.mlit.go.jp/ksj/other/agreement_02.html', attribution: true, creditRequired: true,
        paidBy: 'MLIT Japan — National Land Numerical Information (N03), dated administrative boundaries',
        fields: 'Municipalities and shared administrative edges surveyed for October 1, 2000, based on 1:25,000 maps; not cadastral or legal survey geometry.'},
      {publisher: 'Nakatsugawa City', url: 'https://www.city.nakatsugawa.lg.jp/soshikikarasagasu/yamaguchi/local/1152.html',
        licence: 'Published historical facts (no text reproduced)', attribution: false,
        fields: 'Effective date and whole-village membership transfer between prefectures.'},
      {publisher: 'Institut national de l’information géographique et forestière (IGN)',
        url: 'https://www.data.gouv.fr/datasets/admin-express-admin-express-cog-admin-express-cog-carto-admin-express-cog-carto-pe-admin-express-cog-carto-plus-pe',
        licence: 'Licence Ouverte / Open Licence 2.0',
        licenceUrl: 'https://www.data.gouv.fr/pages/legal/licences/etalab-2-0', attribution: true, creditRequired: true,
        paidBy: 'IGN — ADMIN EXPRESS COG: dated commune transfers',
        fields: 'ADMIN EXPRESS COG 2026 departments and the delegated commune of Gernicourt, Pont-Farcy in the 2017 edition consolidated by La Manufacture des lamas.'},
      {publisher: 'Journal officiel de la République française', url: 'https://www.legifrance.gouv.fr/',
        licence: 'Published legal facts (no text reproduced)', attribution: false,
        fields: 'Effective dates and receiving departments in Decrees 2016-1912 and 2017-1756.'},
    ],
    priority: {disjoint: [
      'Surveyed geometry and shared edges in Japan (N03)',
      'Transfer date and receiving prefecture in Japan (Nakatsugawa City)',
      'Surveyed geometry and shared edges in France (IGN)',
      'Transfer dates and receiving departments in France (Journal officiel)',
    ]},
    cadence: 'static',
    cadenceBasis: {kind: 'measured', observed: 'The 2000 N03 survey predates the 2005 transfer. The 2026 IGN department edition follows the two French transfers.',
      expires: 'when either publisher corrects the transfer or geometry, or another documented transfer is added',
      canon: 'scripts/build-hist-admin-changes.py'},
    builtBy: 'scripts/build-hist-admin-changes.mjs',
    schema: 'parents indexed by ISO 3166-2; changes keyed by id and dated as YYYYMMDD, with two versions and a shared longitude/latitude vertex pool. Each version has the two parent polygons, their common line and the section used with current tiles.',
    quality: {rows: 3, missing: {id:0, municipality:0, effective:0}, outOfRange: {}, duplicates:0},
    period: {start:'2000-10-01', note:'N03 municipal boundaries from the 2000 survey through the 2005 transfer. French post-transfer ownership begins on 2016-12-31 for Gernicourt and 2018-01-01 for Pont-Farcy, supported by the 2026 survey.'},
    extent: 'Yamaguchi at the Nagano–Gifu boundary, Gernicourt at the Aisne–Marne boundary and Pont-Farcy at the Calvados–Manche boundary.',
    method: 'Join the surveyed and base outlines locally. In Japan transfer the surveyed village on the recorded day. In France apply the official receiving-department geometry from the effective day along the connected differences that meet the documented commune and resolve overlapping base faces inside the shared cut.',
    resolution: 'N03 version 2.2 is based on 1:25,000 topographic maps. IGN department geometry is read in Lambert-93. Bundle longitude and latitude are rounded to eight decimal places.',
    completeness: 'Three dated transfers, with both parents covering each local window from its stated start. The French historical dossiers supply the periods before the effective dates.',
    accuracy: 'Yamaguchi differs from the independent 2006 N03 prefectural boundary by up to 0.000626 degrees in the live-line box (symmetric Hausdorff distance). The French splice preserves official post-transfer ownership on the documented parcels and the existing outline at the edge of its cut.',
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
