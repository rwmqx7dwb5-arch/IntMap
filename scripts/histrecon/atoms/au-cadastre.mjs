/* ==========================================================================
 * scripts/histrecon/atoms/au-cadastre.mjs   (hist-reconstruction · atom set «au-cadastre@…»)
 *
 * ATOMS = the cadastral divisions the Australian colonies were divided into (counties and their like),
 * as the current cadastral sources publish them. One atom set for all of Australia's colonial
 * divisions, because a dossier's present-day country (AUS) may draw on only one atom set at a time
 * (build-hist-admin-recon.mjs `sameLandClaims`); each colony's layer is a `group`, and a dossier names the
 * groups it partitions (`atomGroups`).
 *
 * WHY THESE ARE THE FIRST LEVEL BEFORE 1901: the era map draws each colony as its own polity (OpenHistoricalMap
 * «Colony of New South Wales» 1788–1900, CShapes «New South Wales» 1886–1900; measured with
 * `node scripts/hist-fidelity.mjs --year 1886 --in 112,-44,154,-10` on 2026-12-02), so drawing the colony
 * again would not be a subdivision. The colony's own division is its counties: the colonial censuses
 * tabulated by county, and NSW's 141 counties covered the whole colony from 1884.
 *
 * TODAY'S LINE IS THE LINE (.agents/rules/historical-verification.md §0b): the dossiers use the
 * published cadastral line where the record is continuous. Victoria's dossier cites the gazetted
 * definitions and amendments on the affected spans and marks the later geometry as approximate
 * while the corresponding historical boundaries remain unverified. Ground before the county's
 * documented existence is `unresolved` (earlier squatting or land districts have no atoms here).
 *
 * PINNING: a live ArcGIS service has no commit, so the fetched collection is reduced to what the atoms
 * use (id, name, geometry at 1e-7°), ordered by id, and its SHA-256 is recorded below with the date
 * fetched. A different answer from the publisher is refused, not silently used — re-pin deliberately
 * (`INTMAP_AU_CADASTRE_REPIN=1`), and re-read the dossiers when the lines moved.
 *
 * PROVENANCE PER LAYER: every layer carries its publisher, URL, licence and fetch date; the dossier's
 * sources name the layer, so a layer can be removed with its rows alone if its publisher objects.
 * ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { cacheDir } from './ne-admin1.mjs';

export const SET = 'au-cadastre@2026-12-02';

/** one entry per colony layer. `sha256` pins the normalised collection (see PINNING). */
export const LAYERS = [
  {
    group: 'NSW', country: 'AUS', idPrefix: 'NSW-CTY-',
    publisher: 'NSW Spatial Services (State of New South Wales)',
    title: 'NSW Administrative Boundaries Theme — County (141 counties)',
    url: 'https://portal.spatial.nsw.gov.au/server/rest/services/NSW_Administrative_Boundaries_Theme/FeatureServer/11',
    query: 'query?where=1%3D1&outFields=cadid,countyname&outSR=4326&f=geojson',
    idField: 'cadid', nameField: 'countyname',
    licence: 'CC BY 4.0', licenceUrl: 'https://www.spatial.nsw.gov.au/copyright',
    attribution: '© State of New South Wales (Spatial Services, Department of Customer Service NSW)',
    creditRow: 'NSW Spatial Services — NSW Administrative Boundaries: County (© State of New South Wales, CC BY 4.0), parts of the reconstructed colonial counties',
    fetched: '2026-12-02',
    sha256: 'a05748b5591e75b6e7c9efdfe9a3ad1c98873977618d8e172a2759931ccf0084',
  },
  {
    /* the 18 counties of 1836 and the 1850s are today's land districts «with the same names and boundaries»
       (en.wikipedia «Lands administrative divisions of Tasmania», revision 1325878611); Flinders and King are later
       additions. The layer splits a district into its islands (78 features), so the pieces of one name are one atom. */
    group: 'TAS', country: 'AUS', idPrefix: 'TAS-LD-',
    publisher: 'the LIST (State of Tasmania)',
    title: 'the LIST — ASSIST Land Districts (20 land districts: the 18 counties, Flinders, King)',
    url: 'https://services.thelist.tas.gov.au/arcgis/rest/services/Public/CadastreAndAdministrative/MapServer/22',
    query: 'query?where=1%3D1&outFields=LAND_DIST&outSR=4326&f=geojson',
    idField: 'LAND_DIST', nameField: 'LAND_DIST',
    licence: 'CC BY 3.0 AU', licenceUrl: 'https://creativecommons.org/licenses/by/3.0/au/',
    attribution: '© State of Tasmania (the LIST)',
    creditRow: 'the LIST (State of Tasmania) — ASSIST Land Districts (© State of Tasmania, CC BY 3.0 AU), parts of the reconstructed colonial counties',
    fetched: '2026-12-03',
    sha256: '8d2f46d00a2c7bcbca1999b5a89cfcb12f0af641d1c1f9edb9cb44a30c207c7f',
  },
  {
    /* Victoria's survey office publishes no county layer (DataVic and the Vicmap Admin service were searched 2026-12-03).
       The ArcGIS Online account athomas3_UOM, affiliated with the University of Melbourne, uploaded «Counties of Victoria»
       on 2024-01-10. The item states no survey date, method or licence. Checked 2026-12-03 against
       an independent reading: for 1,777 of the 1,787 Vicmap parishes whose county both the county articles and the
       1876-based county map settle, the parish lies mostly in this layer's county of that name; its outer line matches
       the Vicmap parishes' union at IoU 0.9999 (scripts/histrecon/sasia-oceania/vic-parish-county.json `check`). */
    group: 'VIC', country: 'AUS', idPrefix: 'VIC-CTY-',
    publisher: 'athomas3_UOM (ArcGIS Online; University of Melbourne affiliated account)',
    title: 'Counties of Victoria — the cadastral counties of Victoria (37 counties)',
    url: 'https://services6.arcgis.com/wNUCgbZ3TmLukLnT/arcgis/rest/services/Counties_of_Victoria_WFL1/FeatureServer/0',
    item: 'https://www.arcgis.com/home/item.html?id=7fa4ac730d1746c4bc45ea5741ec891a',
    query: 'query?where=1%3D1&outFields=County1&outSR=4326&f=geojson',
    idField: 'County1', nameField: 'County1',
    licence: 'unknown', licenceUrl: 'https://www.arcgis.com/home/item.html?id=7fa4ac730d1746c4bc45ea5741ec891a',
    attribution: 'athomas3_UOM, Counties of Victoria (ArcGIS Online item 7fa4ac730d1746c4bc45ea5741ec891a, uploaded 2024-01-10)',
    creditRow: 'athomas3_UOM — Counties of Victoria (ArcGIS Online)',
    fetched: '2026-12-03',
    sha256: '0a06b95313b26ef5d4bf062a6ddd40544ab66b365ff3a4dc96a587a682235676',
  },
];

export const SOURCE = {
  publisher: LAYERS.map((layer) => layer.publisher).join(' / '),
  title: 'Cadastral counties of the Australian colonies, as published today',
  url: LAYERS[0].url,
  licence: 'per layer — ' + LAYERS.map((layer) => layer.group + ': ' + layer.licence).join(', ')
    + '. Each layer and its licence are listed in scripts/histrecon/atoms/au-cadastre.mjs and in each record.',
  licenceUrl: 'https://github.com/rwmqx7dwb5-arch/IntMap/blob/main/scripts/histrecon/atoms/au-cadastre.mjs',
  attribution: true, creditRequired: true,
};
/* one credit per layer — each publisher is its own upstream with its own licence and js/reference-data.js row (its exact
   `n`), so a layer can be withdrawn with its rows and its credit alone (.agents/rules/data-licence-policy.md) */
export const CREDITS = LAYERS.map((l) => ({ publisher: l.publisher, url: l.url, licence: l.licence, licenceUrl: l.licenceUrl,
  attribution: true, creditRequired: true, creditRow: l.creditRow }));

const Q = 1e7;
const round = (v) => Math.round(v * Q) / Q;
const ringOf = (r) => r.map(([x, y]) => [round(x), round(y)]);

/** the layer's collection reduced to [{id, name, polys}], ordered by id, and the digest of that reduction */
export function reduce(layer, fc) {
  /* the pieces a publisher splits one unit into (Tasmania: a district and its islands) are one atom; their polygons are
     ordered by content, so the order the service answers in does not change the pin */
  const byId = new Map();
  for (const f of fc.features.filter((x) => x.geometry)) {
    const g = f.geometry;
    const id = layer.idPrefix + String(f.properties[layer.idField]).replace(/\s+/g, '_');
    if (!byId.has(id)) byId.set(id, { id, name: String(f.properties[layer.nameField]), polys: [] });
    byId.get(id).polys.push(...(g.type === 'Polygon' ? [g.coordinates] : g.coordinates).map((p) => p.map(ringOf)));
  }
  const rows = [...byId.values()].map((r) => ({ ...r, polys: r.polys.map((p) => [JSON.stringify(p), p]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map((x) => x[1]) }))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const sha256 = createHash('sha256').update(JSON.stringify(rows)).digest('hex');
  return { rows, sha256 };
}

const memo = new Map();
async function layerRows(layer) {
  if (memo.has(layer.group)) return memo.get(layer.group);
  const file = path.join(cacheDir(), 'au-cadastre-' + layer.idPrefix.replace(/-$/, '') + '-' + layer.fetched + '.json');
  let red;
  /* a cache written under a re-pin is held to the pin too: the pin, not the cache, says which answer the dossiers were read against */
  if (fs.existsSync(file)) red = JSON.parse(fs.readFileSync(file, 'utf8'));
  else {
    /* one pass, or a reason (.agents/rules/one-pass-or-a-reason.md §5): fetched again only after an observed 5xx or
       network error, at most 3 attempts, each printed; a 4xx is final */
    /* a service answers at most `maxRecordCount` features per request (Vicmap: 2,000 for 2,004 parishes), so a layer
       that declares `page` is read in pages ordered by its id until a page comes back short */
    const page = async (offset) => {
      const q = layer.query + (layer.page ? '&orderByFields=' + layer.idField + '&resultOffset=' + offset + '&resultRecordCount=' + layer.page : '');
      for (let attempt = 1; ; attempt++) {
        let why;
        try {
          const r = await fetch(layer.url + '/' + q);
          if (r.ok) return await r.json();
          if (r.status < 500) throw Object.assign(new Error(layer.group + ' cadastre ' + r.status), { final: true });
          why = 'HTTP ' + r.status;
        } catch (e) { if (e.final) throw e; why = (e.cause && e.cause.code) || e.code || e.message; }
        console.error('  au-cadastre ' + layer.group + ': attempt ' + attempt + ' failed (' + why + ')');
        if (attempt >= 3) throw new Error('au-cadastre ' + layer.group + ' ' + why + ' after ' + attempt + ' attempts');
        await new Promise((res) => setTimeout(res, 2000 * attempt));
      }
    };
    const fc = { features: [] };
    for (let offset = 0; ; offset += layer.page || 0) {
      const got = await page(offset);
      fc.features.push(...got.features);
      if (!layer.page || got.features.length < layer.page) break;
    }
    red = reduce(layer, fc);
    if (red.sha256 !== layer.sha256 && !process.env.INTMAP_AU_CADASTRE_REPIN)
      throw new Error('au-cadastre ' + layer.group + ': the publisher now answers ' + red.sha256 + ', pinned ' + layer.sha256 + ' — the lines may have moved; re-read the dossier and re-pin (INTMAP_AU_CADASTRE_REPIN=1)');
    fs.writeFileSync(file, JSON.stringify(red));
  }
  if (red.sha256 !== layer.sha256 && !process.env.INTMAP_AU_CADASTRE_REPIN)
    throw new Error('au-cadastre ' + layer.group + ': the cached answer ' + red.sha256 + ' is not the pinned ' + layer.sha256 + ' — re-read the dossier and re-pin');
  memo.set(layer.group, red);
  return red;
}

/** { AUS: [{id, name, group}] } — what a dossier may name */
export async function catalogue() {
  const out = {};
  for (const L of LAYERS) for (const r of (await layerRows(L)).rows) (out[L.country] ||= []).push({ id: r.id, name: r.name, group: L.group });
  return out;
}

/** Map id → MultiPolygon coordinates */
export async function geometries() {
  const out = new Map();
  for (const L of LAYERS) for (const r of (await layerRows(L)).rows) out.set(r.id, r.polys);
  return out;
}
