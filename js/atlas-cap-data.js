/* ============================================================================
 *  IntMap · Atlas capabilities — the `data.*` namespace   (js/atlas-cap-data.js)
 * ----------------------------------------------------------------------------
 *  One entry per capability, and everything about it in the one place:
 *    row     its registry row (its columns are documented at «THE TABLE» in js/atlas-capabilities.js) — the id, the dispatch
 *            spelling, the aliases, the observer, the effects that are also its conflict keys …
 *    schema  its argument schema, built fresh on every call (the builders are in js/atlas-caps.js)
 *    run     what the dispatch runs for it: `run(a, dctx, K)` — the action, the execution context, and
 *            K, the Atlas kernel's internals it needs (js/atlas-console.js builds K; a `let` there is
 *            read and written as `K.name`, so the value is always the live one).
 *  The registry rows (copied into js/atlas-capabilities.js), the dispatch and the schema table are
 *  DERIVED from these entries — `node scripts/atlas-caps.mjs --write` rewrites what is generated after
 *  an entry is added or removed, and `npm run check:capabilities` fails while they disagree.
 *  (atlas-capability-single-source) An entry also holds `doc` — its fragment of each catalogue block the planner
 *  reads (js/atlas-catalog-text.js keeps only the blocks' order and headings) — and, where it has them, `phrases`,
 *  `policy`, `goal`, `chips` and `catalogueSilent`. js/atlas-caps.js says what each one is; nothing outside the
 *  entry names them.
 * ==========================================================================*/
import { str, num, int, one, list, obj, lat, lng, loose, bool, counted } from './atlas-caps.js';
import { toSpec } from './atlas-table.js';   /* data.table — rows → a dataset */
import { modelCallKey } from './atlas-model-call-key.js';

async function decisionRegistry() {
  await window.IntMapLazy.need('gisCore');
  return window.IntMapData;
}
import { weatherFacts, weatherProvenance } from './atlas-result-facts.js';
import { icon } from './icons.js';   /* (icon-system) the one icon set — js/icons.js */
import { jsonWithin } from './fetch-deadline.js';   /* (developer-embed) the open-data catalogue, read under the host's clock */
import { clockFor } from './proxy-fetch.js';
import { IntMapSafe } from './safe-html-module.js';   /* (developer-embed) globalThis.IntMapSafe — every href below goes through its url() */
import { ATTACH_LOG } from './atlas-file-view.js';   /* (data-studio) a file attached in this conversation, by name — the ledger attach.recall reads */
import { R, note, warn } from './atlas-legacy-result.js';   /* (atlas-result-module) the capability reply and its two sentences, imported rather than handed in as K.R / K.note / K.warn */

/* ══ (atlas-os) THE QUERY ENGINE, BOUND TO THE KERNEL — ONE BINDING FOR EVERY CALLER ═══════════════
   `data.query` was the only thing that ran js/atlas-query.js, so the dependency list it binds was written
   inline in its run. `notebook.compare` (js/atlas-cap-notebook.js) runs the same engine on a stored spec,
   and a second inline copy of these thirteen names would be the list that drifts. Loads the lazy module,
   waits for the country data, binds, and answers with the engine — or null when it could not be loaded. */
const markup = IntMapSafe.markup;

export async function queryEngine(K) {
  const ensureData = K.ensureData, _mirrorLang = K._mirrorLang, countryStats = K.countryStats, _fillMetric = K._fillMetric, metSpec = K.metSpec, fmtVal = K.fmtVal, nm = K.nm, _fetchJSON = K._fetchJSON, overpassPOIs = K.overpassPOIs, wikidataPOIs = K.wikidataPOIs, resolveCountrySync = K.resolveCountrySync, _nomExtent = K._nomExtent, _bboxOK = K._bboxOK;
  await window.IntMapLazy.need('atlasQuery'); const _Q=window.IntMapQuery; if(!_Q) return null; await ensureData();
  _Q.bind({lang:()=>_mirrorLang(), countryStats:()=>countryStats, ensureData, fillMetric:_fillMetric, metricSpec:metSpec, fmtVal, countryName:nm, fetchJSON:_fetchJSON, overpassPOIs, wikidataPOIs, resolveArea:async n2=>{ const c2=resolveCountrySync(n2,true); let e2=null; try{ e2=await _nomExtent((c2&&c2.name)||n2); }catch(_){} return {osmRel:(e2&&e2.osmType==='relation')?e2.osmId:null, iso3:(c2&&c2.code)||null, box:(e2&&e2.box&&_bboxOK(e2.box))?e2.box:null}; }});
  return _Q;
}

export default [
  {
    row: ['data.weather',               'weather',        '',                                                            'data',    'panel',   'panel.weather',          'panel,explanation',   'read',    'none',   'place',    ''],
    ui: { at: ['#ctx-menu'] },
    doc: [
      { in: 'tools-panels', at: 10, text: '{"type":"weather","place":str} = THE WEATHER AT ONE PLACE, observed AND forecast: it opens the weather card there and the RESULT carries the numbers themselves — the current conditions (sky, temperature, apparent temperature, humidity, wind and gusts, precipitation, and the valid time of the observation) and the DAILY FORECAST for the next five days (max/min temperature, chance of rain, rainfall). It answers for ONE POINT; the ECMWF/GFS/ICON layers above paint the same fields over the whole map, and "layerData" reads a layer at a point. Use for 「東京の天気を教えて」「今日の天気と、今後3日間の予報は？」「明日の天気予報」「今の気温は？」, "what is the weather in Tokyo", "the current conditions and the three-day forecast"; ' },
    ],
    schema: () => ({ type: 'object', properties: { place: str() }, required: ['place'] }),
    async run(a, dctx, K) { const geocode = K.geocode, GE = K.GE, L = K.L, esc = K.esc;
      { const ll=await geocode(a.place); if(ll){ let ok=false; try{ if(window.IntMapWeather&&window.IntMapWeather.open){ window.IntMapWeather.open({lng:ll.lng,lat:ll.lat}); ok=true; } }catch(_){} GE().camera.flyTo({center:[ll.lng,ll.lat],zoom:Math.max(GE().camera.getZoom(),5)});
          let facts='', prov=null; try{ const WX=window.IntMapWx, WP=window.IntMapWeather; const j=WX&&WX.point?await WX.point(ll.lat,ll.lng,{days:5,uv:false,gusts:true,ttl:300000}):null; facts=weatherFacts(j, WP&&WP.describe, L); prov=weatherProvenance(j, ll.name||a.place); }catch(_){}   /* the card's own numbers on the result (js/atlas-result-facts.js) — it used to say only 「🌤 大阪市」 */
          return R(ok, ok?note(icon('cloud-sun')+' '+esc(ll.name||a.place)+esc(facts)):warn(''), prov?{meta:{provenance:prov}}:undefined); } return R(false, warn(esc(a.place||''))); }
    },
  },
  /* ⚠⚠ (#R495) THE JOIN. Every row above answers about ONE dataset — rank a metric, read a point,
     sum an area, score countries — and 「人口100万人以上で、年間降水量500mm未満、海から200km以上、
     過去30日でM5以上の地震があった都市」 is a question about four at once. `read` and `none`: it
     measures and pins, it changes no setting the reader has to undo. */
  {
    policy: { headless: true },   /* (worker-reach) as a worker: answer(a,{pin:false}) — meta.query carries the rows */
    row: ['data.query',                 'query',          'crossQuery,dataQuery',                                        'data',    'queryRows','map.object',           'map,explanation',     'session','none',   '',         'atlasQuery', 'external'],
    ui: { none: '2026-11-16' },
    /* (#R495) the cross-dataset query. `from` names a table, `where` a list of {col, op, value}
       over that table's COLUMNS, `near` a spatial join with its own conditions. Deliberately not
       an `enum`: js/atlas-query.js's registry is what decides which tables and columns exist, and
       a closed list here would refuse a dataset the day it is registered (rule (2) of this file). */
    /* ⚠ (#R735) `spatial` WAS MISSING FROM THIS LINE AND IMPLEMENTED EVERYWHERE ELSE. #R732 built
       the clause that asks by SHAPE — 「この道路から 500 m 以内」「この区域の中」 — wired it into
       js/atlas-query.js's evaluator, and wrote it into the catalogue prose the model reads. The one
       place it was not written is the argument schema, which is the list of properties the model is
       actually shown. A capability the model is not told it can pass is a capability it does not
       use: #R733 measured the same shape costing eight steps of a turn. It ran when it arrived
       because nothing here uses `additionalProperties:false` — so the defect was invisible to every
       test and to the model at the same time. */
    doc: [
      { in: 'data.query', text: 'CROSS-DATASET QUERY — THE ONE ACTION FOR A QUESTION WITH SEVERAL CONDITIONS AT ONCE: {"type":"query","from":"cities"|"countries"|"earthquakes"|"volcanoes"|"facilities","where":[{"col":COLUMN,"op":">="|">"|"<="|"<"|"=="|"!="|"between"|"in"|"contains","value":num|str,"min"?:num,"max"?:num,"values"?:[…]},…],"near"?:[{"of":TABLE,"withinKm":num,"require"?:bool,"as"?:str,"sinceDays"?:num,"minMagnitude"?:num,"kind"?:str,"country"?:str,"where"?:[…]},…],"in"?:{"countries":["JP","KZ",…ISO 3166-1 alpha-2]},"show"?:[COLUMN,…],"order"?:{"col":COLUMN,"dir":"desc"|"asc"},"limit"?:int} = IntMap FILTERS AND JOINS ITS OWN DATASETS AND ANSWERS WITH THE ACTUAL ROWS, in a table, pinned on the map, with the source of every column printed under it. This is the action for 「AかつBかつCの都市／地点」 — several numeric conditions, or a condition on one dataset AND a condition on another. USE THIS INSTEAD OF "analyze"/"mapReport"/"researchMap" FOR ANY SUCH QUESTION. Those write PROSE from evidence; this COMPUTES the answer from the data IntMap ships. Never answer a multi-condition question by explaining what would have to be checked — emit a query and let IntMap check it. TABLES: besides the five below, EVERY TABLE A DATA FILE OF INTMAP DECLARES is a table here, asked with the same where / near / spatial / order (as `from`, and as the `of` of a near join): {"type":"query","list":true} returns each table with its row count, its columns (id, label, unit) and its source — read it rather than assuming what exists. A table without coordinates (a prefecture table, say) can be filtered and ordered but not used in near / spatial. The five built in, and their COLUMNS: · cities (GeoNames cities1000, 147,924 places, offline) — pop, country (ISO-2), name, lat, lng, precipMm (annual, CHELSA 1981–2010), coastKm (great-circle distance to the OCEAN coastline), seaKm (same but landlocked seas such as the Caspian count as sea), elevM, tempC, windKmh, humidity, rainMm, and EVERY country statistic through its country: gdppc, pop, hdi, dem, tfr, lifeExp, internet, density, area, milSpendGDP (write them as "gdppc" or "country.gdppc"), plus ANY World Bank indicator as "wb:CODE" (e.g. "wb:SP.POP.GROW" = annual population growth %). · countries — the same metric names, one row per country. · earthquakes (USGS FDSN, live) — mag, depthKm, lat, lng; scope it with "sinceDays", "minMagnitude", "maxDepthKm". · volcanoes (Smithsonian GVP, offline) — name, country, elevM, lastEruptionYear (negative = BCE), lat, lng. · facilities (OpenStreetMap + Wikidata, live) — REQUIRES "kind" (nuclear, military, oil, port, airport, dam, data center… the same vocabulary the "poi" action takes) and optionally "country". coastKm vs seaKm IS A REAL CHOICE AND IT CHANGES ANSWERS: Tehran is 109 km from the Caspian and 611 km from the Persian Gulf. Use coastKm for 「海（外洋）から」 and seaKm when an inland sea should count; IntMap prints which one it used. EXAMPLES — 「人口100万人以上で、年間降水量500mm未満、海から200km以上、過去30日でM5以上の地震があった都市」 → {"type":"query","from":"cities","where":[{"col":"pop","op":">=","value":1000000},{"col":"precipMm","op":"<","value":500},{"col":"coastKm","op":">=","value":200}],"near":[{"of":"earthquakes","withinKm":150,"sinceDays":30,"minMagnitude":5}]}; 「人口500万人以上で40℃を超えている都市」 → {"type":"query","from":"cities","where":[{"col":"pop","op":">=","value":5000000},{"col":"tempC","op":">","value":40}]}; 「過去7日でM6以上の地震があり、半径100km以内に原発がある地点」 → {"type":"query","from":"earthquakes","sinceDays":7,"minMagnitude":6,"near":[{"of":"facilities","kind":"nuclear","withinKm":100}]}; 「GDP/人が2万ドル未満で人口増加率2%以上の沿岸都市」 → {"type":"query","from":"cities","where":[{"col":"gdppc","op":"<","value":20000},{"col":"wb:SP.POP.GROW","op":">=","value":2},{"col":"coastKm","op":"<=","value":25},{"col":"pop","op":">=","value":200000}]}; 「標高1500m以上、人口50万人以上、年間降水量300mm未満の都市」 → {"type":"query","from":"cities","where":[{"col":"pop","op":">=","value":500000},{"col":"precipMm","op":"<","value":300},{"col":"elevM","op":">=","value":1500}]}; 「NATO加盟国の都市で、ロシアの軍事施設から50km以内」 → {"type":"query","from":"cities","in":{"countries":["EE","LV","LT","PL","NO","FI","RO"]},"where":[{"col":"pop","op":">=","value":20000}],"near":[{"of":"facilities","kind":"military","country":"Russia","withinKm":50}]} — YOU enumerate the member countries, exactly as for "highlight". SPATIAL CONDITIONS — 「形そのもの」 FOR DISTANCE, INSIDE AND OVERLAP: "spatial"?:[{"rel":"within"|"contains"|"intersects"|"nearer_than","of"?:TABLE,"geometry"?:GeoJSON,"km"?:num,"where"?:[…],"require"?:bool,"as"?:str},…]. THESE ARE NOT "where" OPERATORS — a relation written into "where" runs nothing. "within" = the row’s own shape lies inside the target (the whole target table is taken as ONE set, so a row inside no single member but inside the union still counts); "contains" = the row’s shape encloses the target; "intersects" = it touches or overlaps; "nearer_than" with "km" = the SHORTEST distance from the row’s own shape to the target — from the road itself, from the boundary itself. THIS IS WHAT "near" CANNOT DO. "near" measures between PINS; a line or an area has no single pin, and before this its pin was the centre of its bounding box — which for a C-shaped ward or a coastal road lies outside the shape entirely. Use "near" for point-to-point (a city and an earthquake); use "spatial" the moment either side is a line or an area, or the question says 「道路から」「境界から」「〜の中に」「〜と重なる」. 「取り込んだ道路から500m以内の施設」 → {"type":"query","from":"facilities","kind":"…","spatial":[{"rel":"nearer_than","of":"<the roads dataset id>","km":0.5}]}; 「この県の中にある都市」 → {"type":"query","from":"cities","spatial":[{"rel":"within","of":"<the prefecture dataset id>"}]}. AND "from" IS NOT ONLY THE FIVE BUILT-IN TABLES: every dataset the reader has imported or produced with an analysis step is a table under its own id, with its own columns, and the "Datasets" list at the end of this prompt names the ones that exist right now. A relation IntMap does not recognise, a target table that is not there, or a session where the shape engine did not load is REPORTED BY NAME with the rows left untouched — never silently answered as 「0 件」. ORDER THE CONDITIONS HOWEVER YOU LIKE — IntMap re-orders them by cost itself and only pays for an expensive column on the rows that survived the cheap ones. A COLUMN THAT DOES NOT EXIST IS REPORTED, NOT GUESSED: IntMap says which condition it could not apply rather than dropping it silently. AN EMPTY RESULT IS AN ANSWER. If nothing matches, IntMap says so and prints what it evaluated; do NOT re-run the question as prose.\n' },
    ],
    schema: () => ({ type: 'object', properties: { from: str(), list: bool(), where: list(obj()), near: list(obj()), spatial: list(obj()), in: obj(), show: list(str()), order: obj(), limit: int(1, 200) } }),
    async run(a, dctx, K) { const L = K.L;
      { const _Q=await queryEngine(K); if(!_Q) return R(false, warn(L('The query engine could not be loaded.','クエリエンジンを読み込めませんでした。','Die Abfrage-Engine konnte nicht geladen werden.','Не удалось загрузить движок запросов.','No se pudo cargar el motor de consultas.'))); const _wk=!!dctx&&dctx.source==='atlas-worker'; const _qr=await _Q.answer(a,{...(_wk?{pin:false}:null),...(dctx?.signal?{signal:dctx.signal}:null)});   /* (worker-reach) a delegated worker (js/atlas-console.js runReadCapability) gets the rows, not pins on the reader's map: the engine's own pin:false (no pins, no camera fit) */ /* ⚠⚠ (#R620) THE RESULT DECLARES WHAT IT RESOLVED. Without a `resultKey`, js/atlas-turn-results.js identifies this operation by its ARGUMENTS, and `show` is an argument — so asking the same question twice while asking for one more column printed the same rows in two tables. The engine builds the key from the table, conditions, scope, joins, ordering and limit, which is exactly «what it did» and not «how it rendered». */ const _qx={}; if(_qr.objectIds&&_qr.objectIds.length) _qx.objectIds=_qr.objectIds; if(_qr.resultKey) _qx.meta={resultKey:_qr.resultKey}; if(_qr.provenance&&_qr.provenance.length) _qx.meta=Object.assign(_qx.meta||{},{provenance:_qr.provenance}); if(_qr.ok&&Array.isArray(_qr.result?.rows)&&typeof _Q.compact==='function'){ _qx.meta=Object.assign(_qx.meta||{},{query:_qr.compact || _Q.compact(_qr.result),...(_wk?{drawn:false}:null)}); } else if(_wk&&_qr.ok&&_qr.result){ _qx.meta=Object.assign(_qx.meta||{},{query:_qr.result,drawn:false}); }   /* (worker-reach) the rows as data — the worker reads meta, not the table */   /* (atlas-cited-answers) each printed column's source and values, for the answer's source list */ if(_qr.result&&Array.isArray(_qr.result.tables)) _qx.meta=Object.assign({},_qx.meta,{working:true}); /* (atlas-result-delivery) the list of what can be asked is working material for Atlas, not an answer under its answer */ return R(_qr.ok, markup`${_qr.html}`, Object.keys(_qx).length?_qx:null); }   /* ⚠⚠ (#R495) THE CROSS-DATASET QUERY — the action every multi-condition question needed and none of the 126 above could serve. The engine, the tables, the columns and the honesty rules are js/atlas-query.js; this line is the door and the argument binding, because the file it sits in may not grow (tests/atlas-capabilities-checks.test.mjs (#R318) ⓑ). */
    },
  },
  /* ⚠⚠ (#R743) THE OTHER HALF OF THE LINE ABOVE. `data.query` READS the datasets a reader has
     imported; nothing could ask for one to be MADE. So every spatial analysis Atlas could
     perform was one somebody had already built as a feature of the app, and a request like
     「施設から5km圏を作り、統合し、その範囲の人口を集計して地図に出して」 had no door at all.
     ⚠ ONE ROW, NOT ONE PER OP. js/gis-ops.js declares its ops — inputs, accepted geometry,
     payload kind, parameters, types — and js/gis-atlas.js hands the planner THAT declaration
     rather than a copy of it. A row per op here would be the hand-written list this project
     keeps re-learning not to write: the op added to DECL tomorrow would answer run() and be
     invisible to the planner. `writes` is 'map.object' only because a step may be asked to draw
     its result; the analysis itself changes no setting the reader has to undo. */
  {
    row: ['data.gis',                   'gis',            'gisRun,spatialOp,runGisOp',                                   'data',    'none',    '',                       'explanation',         'read',    'none',   '',         'gisCore'],
    ui: { at: ['#btn-gis-panel'] },
    /* (#R743) ⚠ `op` AND `params` ARE DELIBERATELY UNENUMERATED HERE. The vocabulary is
       js/gis-ops.js's DECL, which this file cannot read at planning time — and a copy of it here
       would be a second list to keep in step, which is the defect this round removed from the
       union op and from the panel before it. The refusals carry the vocabulary instead:
       `op-unknown` answers with every op id, and a refused step answers with that op's whole
       declaration, so one wrong call becomes one corrected call rather than a search. */
    /* ⚠⚠ (#R759) `acquire` IS THE REQUEST, AND `op` IS NO LONGER REQUIRED. js/gis-sources.js states
       an acquisition contract — window, time, attribute conditions, projection, page — and
       js/gis-atlas.js passed NOTHING from it, so every plan started from whatever the renderer
       happened to hold for wherever the camera happened to be. Declaring the field is what makes it
       reachable at all (the measured half of [[intmap-prompt-that-hid-the-tools-in-hand]]).
       ⚠ ITS KEYS ARE UNENUMERATED FOR THE REASON `params` IS, one line down: js/gis-layers.js
       acquireFields() is the vocabulary, this file cannot read it at planning time, and a copy here
       would be the second list that drifts. A key it does not accept is refused BY NAME with the
       whole set. ⚠ AND DROPPING `op` FROM `required` IS THE ACQUISITION STEP ITSELF — inputs with
       no op means 「取ってくるところまで」, which had no expression before and is the first move of
       any analysis that wants to know whether its window was answered. */
    doc: [
      { in: 'spatial-analysis', at: 10, text: '{"type":"gis","op":OP,"inputs":[REF,…],"params":{…},"title"?:str}. The answer holds the new dataset\'s ID, and THAT ID IS THE INPUT OF THE NEXT STEP — chain them. A REF is a dataset id, a dataset title, or "layer:<id>" for a layer of the map (the refusal lists what exists, so never guess twice), or "ogc:https://…/collections/<id>" for an OGC API – Features collection (a FEATURE slot; acquire.bounds, limit, cursor, time and declared CQL2 filter — without a limit ONE page is read and the next link of the server comes back as `next`, to send as acquire.cursor; where/fields are refused by name), or "stac:https://…/search" for a STAC catalogue search (a FEATURE slot; acquire.bounds, time as the STAC datetime, limit, cursor, method (GET or POST) and optional collections, ids, intersects, query and filter — the answer is the ITEMS, one `asset:<key>` column per file, so FIND the data here and then READ the address in the row you chose with "url:"), or "url:https://…" for a Cloud Optimized GeoTIFF in any CRS it states, UTM and Web Mercator included (a GRID slot only; give acquire bounds, width and height in degrees — only the tiles that window needs are fetched, and the result is on that lon/lat lattice). For an asset from a STAC dataset, supply acquire.assetSource:{dataset,item,key,collection?,version?} with the URL to keep the catalogue measurements. ACQUIRING IS A STEP OF ITS OWN: {"type":"gis","inputs":[REF],"acquire":{…}} with NO "op" just fetches, and answers with the dataset row, its `coverage`, and `next` when the window holds more. `acquire` STATES THE REQUEST AND IS NOT THE CAMERA — {"bounds":[w,s,e,n],"where":[{field,op,value}],"fields":[str],"limit":int,"cursor":str,"time":str} for features, {"bounds":[w,s,e,n],"width":int,"height":int,"where":[…],"unit":str} for a grid; add "kind":"vector"|"raster" when a layer offers both, and pass the same object on an op call to narrow ITS inputs. A key a layer cannot execute is refused by name with the set it accepts. READ `coverage` BEFORE YOU STATE ANYTHING ABOUT THE WORLD: only completeness:"all" means the window you asked for was fully answered; "partial" and "sample" carry the reason, and a dataset computed from others carries theirs (`derived`, `inputs`, `undeclaredInputs` = an input that never said). To page, send the `next` value back as acquire.cursor. THE OPS, with inputs and params (* = required): filter(1){where*:[{field,op:">="|">"|"<="|"<"|"=="|"!="|"contains"|"in"|"between","value"}]}; buffer(1){radiusKm*:num (negative = inward, areas only),steps}; clip(2: target, Polygon window){}; intersect(2: Polygon,Polygon){}; difference(2: Polygon,Polygon){}; union(2: Polygon,Polygon){} (every part of both inputs once — a∩b, a−B, b−A, each row tagged _overlaySide); dissolve(1: Polygon){by: column, omitted = one group}; relate(2: any,any){predicate*:"intersects"|"within"|"contains"|"disjoint"|"nearer-than",maxKm} = THE SPATIAL WHERE, keeping the rows of input 0, and nearer-than measures from the SHAPES and writes _distanceKm; aggregate(2: Polygon,any){stat*:"count"|"sum"|"mean"|"min"|"max"|"areaWeightedMean"|"median"|"percentile"|"stdev"|"majority",p (0–100, for percentile),field,outName,quantity:{kind,space,time,period,unit}} — declare `quantity` and the aggregation is CHECKED against what the numbers mean: a density cannot be plain-averaged (it answers needs-weight and names the stat that can), a category cannot be summed at all. An UNDECLARED quantity is not permission — the run is unchanged and stats.aggregation records that nobody said; sample(2: Point, GRID){band,method:"nearest"|"bilinear",outName}; zonal(2: Polygon, GRID){band,stat*:"mean"|"sum"|"min"|"max"|"count"|"classes",outName,total:"observations"|"areaIntegral"|"apportioned",quantity:{kind,space,time,period,unit}} = 区域内集計 — `total` PICKS WHICH TOTAL YOU MEAN: observations = Σ of the values, areaIntegral = Σ value·km² (this is how a density becomes a population), apportioned = Σ value·covered fraction (a pixel total split between the zones it straddles). The rule that fits is derived from `quantity`, and an undeclared quantity returns the rule name with a null value rather than a number nobody can defend; rasterMask(1: GRID){band,op*:">="|">"|"<="|"<"|"=="|"!="|"in"|"between",value*}; rasterDiff(2: GRID,GRID){band}; timeWindow(1){from,to,mode:"overlaps"|"within"}; join(2: target, table){leftField*,rightField*,fields,prefix,unmatched:"keep"|"drop",duplicates:"refuse"|"first"} (joins on IDENTIFIERS as text, and reports how many rows found a partner); spatialJoin(2: target, source){predicate*:"intersects"|"within"|"contains"|"nearer-than",maxKm,cardinality*:"all"|"first"|"refuse",fields,prefix,unmatched:"keep"|"drop"} = 空間結合 — 相手の属性ごと結び付ける（区域内の施設、災害範囲と地物）。cardinality* IS REQUIRED because one ward with forty facilities is the ORDINARY case: "all" = one row per pair, "first" = input 1\'s first match with _joinPartners saying how many there were, "refuse" = stop and name the row. nearer-than measures from the SHAPES and writes _distanceKm; nearestJoin(2: target, source){maxKm,idField,fields,prefix,unmatched} = 最近傍結合 — each feature\'s nearest one, with _nearestKm, _nearestRow and (when you pass idField) _nearestId. maxKm is a LIMIT, not a search radius, so a row with nothing inside it has NO partner; timeJoin(2: target, dated){relation:"overlaps"|"within"|"contains",at,from,to,ends:"exclusive"|"inclusive",cardinality*,fields,prefix,unmatched} = 当時の区域・観測時点の統計・期間が重なる出来事。INPUT 1 MUST DECLARE A TIME AXIS; at/from/to REPLACE input 0\'s own axis, so a table with no time column can still ask 「1871 年時点の区域」. The window is HALF-OPEN [from,to) and a bare year is that whole year; convert(1){field*,to*,from,outName,replace,difference} = 単位換算 — ASK THIS INSTEAD OF TYPING A FACTOR INTO compute: the source unit is the column\'s own statement (or `from`), the recipe keeps 換算前後の単位と使った変換 in provenance.resolved, and a pair that is not the same quantity is REFUSED by name (unit-incompatible / unit-unreadable / unit-not-stated) instead of being multiplied anyway. `difference` matters only for °C/°F/K — a 10 °C reading is 283.15 K, a 10 °C gap is 10 K; compute(1){outName*,expr*,replace}; resample(2: GRID, GRID){method*,rule:"finer"|"coarser"|"first"} = PUT INPUT 0 ONTO THE LATTICE OF INPUT 1 — this is what `grid-mismatch` is telling you to do, so rasterDiff/rasterCalc on grids from different sources is resample THEN the op; rasterCalc(2: GRID,GRID){expr*,bandA,bandB,outName,unit} where the expression names ONLY `a` and `b` (the two pixels), e.g. "(a - b) / b" — pass the SAME id twice for single-grid arithmetic; mosaic(2: GRID,GRID){overlap*,method*} = both extents on one sheet, overlap* saying what the pixels both cover become; rasterize(1){width*,height*,field,stat,bbox} = features onto a lattice YOU size (extent defaults to that of the data); polygonize(1: GRID){band,outName} = one area per run of equal values, and it REFUSES a grid of measurements; measure(1){what*:"area"|"length",crs,unit,outName} = area or length per row — omit `crs` for the geodesic answer, or name one (e.g. "EPSG:32654") to measure on that plane, and the distortion lands in the same row; validate(1){prefix} = what is wrong with each geometry, as codes in a column; repair(1){winding,prefix} = fix rings and say per row what was changed and what is still wrong; coverage(1: Polygon){overlaps:"forbid"|"report"|"allow",gaps:"forbid"|"report"|"allow",edges:"forbid"|"report"|"allow",gapToleranceKm,edgeToleranceKm,limit} = 被覆の検査 — IS THIS SET OF AREAS A PARTITION: ground two of them both cover, holes between neighbours, and shared borders that do not actually match. validate/repair answer about ONE shape; this is the question about the SET. NAME AT LEAST ONE CONDITION — a call that states nothing is refused (coverage-nothing-asked) instead of answering an empty green, and a condition you leave out is simply not computed. Each word is yours to choose: "forbid" = a violation, "report" = MEASURE IT WITHOUT CALLING IT WRONG (an overlap is not automatically an error — disputed ground, deliberate double cover and the seam between two records cannot be told apart by geometry), "allow" = do not look. THE ANSWER IS GEOMETRY, NOT A COUNT: one row per finding, carrying _coverage (which kind of finding), _coverageOf (the identities of the features it is about), _coverageTolerated and _areaKm2 — so a finding goes straight into the next step (measure it, draw it, cut it away with difference). Tolerances are km and default to 0 = measured exactly as written; profile(2: Polygon, any){band,field,quantity:{kind,space,time,period,unit},reading:"total"|"typical"|"composition"|"presence",asOf,boundary:"center"|"allTouched"|"fractional",weightBy:"memberArea"|"intersectionArea",total:"observations"|"areaIntegral"|"apportioned",outName} = 同じ区域・同じ条件で、出典をまたいで比べられる列を作る. Input 1 is EITHER features OR a grid — add "kind":"vector"|"raster" when a layer offers both, and a grid needs its window like any GRID slot — and the row says which answered. There is no new arithmetic: it runs aggregate or zonal, and what it adds is ⑴ CHOOSING the arithmetic from what the numbers mean, so `reading` says what you want to know rather than how to compute it (total / typical / composition / presence; omit it and the declared quantity decides, and a category is never averaged), ⑵ STATING the conditions beside the column — <outName>_source, _method, _time, _quantityFrom, plus _asOf and _timeMatch when you give asOf, ⑶ leaving a REASON where the values would be when this source cannot answer (<outName>_why), because a column of nulls reads as 「そこには何も無かった」. asOf is COMPARED WITH what the source declares and is never written into it. Ask again on the same zones with another source to build the group: the columns are prefixed with outName, so the second source cannot overwrite the first (output-column-in-use); compareZones(2: Polygon,Polygon){field,quantity,outName} = 区域区分が変わったときに何を同じ対象として比べるのか — every intersection of the two divisions as a row carrying BOTH identities (_compareA,_compareB), its area, and the share it is of each side (_compareShareOfA,_compareShareOfB), plus the ground that has no partner at all (_compare:"unmatched-a"|"unmatched-b") = 比べられない部分. Name `field` and the value is apportioned by area share, but only where the quantity can be (a population can; a density, a ratio or a category cannot), and the assumption travels in the row (_compareApportionBy,_compareApportionAssumption = uniform-within-source-unit) or the reason it was not done does (_compareApportionWhy). IT RETURNS NO VERDICT: never 「分割」「併合」「同一」. That judgement is a threshold, and the threshold is YOURS to argue from the shares — this layer cannot hold it. Dates are carried when the datasets state them and recorded as unstated when they do not; neither side is given the other side date; centroid(1){} = one Point per row at the spherical centre of mass (area-weighted for areas, length-weighted for lines) — it can fall OUTSIDE a crescent or an archipelago; pointOnSurface(1){} = one Point per row GUARANTEED inside the area / on the line, the one to label or pin; convexHull(1){by: column, omitted = one hull} = the spherical convex hull of each group; simplify(1){toleranceKm*} = Douglas–Peucker with a ground tolerance, every ring stays valid and stats.simplify says how many positions went (per row: shared borders between DIFFERENT rows are not kept identical); grid(1){shape*:"square"|"hexagon",cellKm*,clip,bbox} = equal-ground-area cells over the extent of input 0 (clipped to it when it is an area), each with _gridId/_gridRow/_gridCol/_areaKm2 — grid THEN aggregate(count or sum) IS the hexbin / fishnet analysis; reach(2: Polygon, any){band,field,quantity,reading,asOf,boundary,weightBy,total,outName} = 到達圏を他のデータと同じ土俵に乗せる — input 0 is catchments you already have (isochrones, service areas) and the evaluation is EXACTLY profile, column for column under the same conditions, because otherwise the answers are not comparable. What it adds is the ground the catchments SHARE: _reachOverlapKm2, _reachExclusiveKm2 and _reachOf per row, and stats.reach.sumDoubleCounts saying out loud that ADDING THE FACILITIES UP COUNTS THE SAME PEOPLE TWICE. The overlap is measured, not forbidden — catchments overlap as a matter of course, and a table that does not say so hands the reader an error they cannot see. A GRID slot takes a raster dataset, or a samplable map layer WITH {"sample":{"bounds":[w,s,e,n],"width":int,"height":int}} — the same three fields may be given inside `acquire` instead, but never in both at once — saying over what window and how finely to bake it. NOTHING IS DRAWN UNLESS YOU ASK: ' },
      /* (population-grid) the one population grid with VALUES — so 「その範囲の人口」 has an input */
      { in: 'spatial-analysis', at: 470, text: 'POPULATION (人口・その範囲に何人住んでいるか): "layer:population" is the 1 km grid of WorldPop (2000–2020) read as PEOPLE PER km² — so the population of zones is zonal(2: zones, "layer:population"){stat:"sum",total:"areaIntegral"} with "acquire":{"bounds":[w,s,e,n],"width":int,"height":int,"time":"YYYY"} (omit time = the latest year; the answer names the year it used). A plain sum of the density is refused on purpose. The 「人口密度（グリッド）」 map layer is a PICTURE of a different dataset (GPW) and has no values. ' },
      { in: 'spatial-analysis', at: 15, text: 'RASTER GRIDS: mosaic(2: GRID,GRID){overlap*:"first"|"second"|"min"|"max"|"mean",method*,rule:"finer"|"coarser"|"first",band}; the overlap rule is independent of resolution. Aligned cells are copied exactly, and a short extent across 180 degrees stays short. resample(2: GRID,GRID){method*,rule?}: put the first grid on the second grid or align their intersection with a stated rule. Read the dataset integrity record separately from drawing success. A verified spatial check covers its stated coordinate samples only. Aligned-grid checks establish the merge of the resampled grids and do not verify the original interpolation. A spatial failure produces no dataset ID; change the inputs or method only when justified by the reason. ' },
      /* (voronoi) 最寄り圏と、いちばん遠い場所 — its own fragment so the op list above is not one longer sentence */
      { in: 'spatial-analysis', at: 480, text: 'voronoi(2: Point sites, Polygon window){} = 最寄り圏とその中でいちばん遠い場所 / NEAREST-SITE REGIONS AND THE FARTHEST PLACE — the way to answer «where in X is farthest from any station / airport / hospital?», «which facility is nearest for every part of this prefecture?», «where is the biggest gap in this network?». It divides the GROUND of the window by which site is nearest on the sphere (great-circle distance; sites OUTSIDE the window still claim the land beside it, which is correct — the airport across the border IS the nearest one there) and returns one row per site with every column of the site plus _siteRow, _areaKm2 and _farthestKm/_farthestLng/_farthestLat (the point of that region farthest from its nearest site, and that distance). stats.farthestKm/farthestLng/farthestLat/farthestRow IS THE ANSWER for the whole window — the place farthest from every site, i.e. the centre of the largest circle with no site in it — and stats.farthestBoundKm proves nothing in the window is farther (the true value lies between the two; the gap is the 0.56 % error of the sphere against WGS-84, stats.sphereRelError, plus how far a drawn border may stand from the true one, stats.borderToleranceKm). Get the sites as points (a layer via acquire, data.query results imported, a file the reader opened) and the window as polygons (a country, a prefecture, a drawn area); to show the place, draw the dataset or put a pin at farthestLng/farthestLat. Rows sharing one position are one site (stats.coincidentRows); a site whose region misses the window has no row (stats.sitesOutsideWindow). It takes NO parameters. ' },
      /* (gis-semantic-layer) 意味の確認 — its own fragment, for the reason the voronoi one above is */
      { in: 'spatial-analysis', at: 495, text: 'MEANING CHECK (意味・比較の妥当性): every step already comes back with "semantic":{"warnings":[…]} when the join, overlay or aggregation is not meaningful from what the data STATES — e.g. a series counted inside TODAY\'S borders joined onto the shapes of a past year (present-day-basis-on-historical-shapes), two periods that do not overlap, two join keys that are different identifiers, an aggregation the column\'s quantity forbids. A warning does not stop the step; "strict":true refuses on a caution (semantic-mismatch). {"type":"gis","semantics":true,"inputs":[REF],…} with NO op DESCRIBES the dataset — what a row is a measurement of (scope), the borders the numbers were counted in (basis), which date is observed / target / published / acquired, the join-key kinds, the allowed aggregations, the terms — and lists under "unstated" what nobody has said; the same flag WITH an op and inputs only CHECKS that step and runs nothing. Silence is not approval: an unstated facet means the comparison is being made blind, so say that in the answer instead of presenting the joined figure as settled. ' },
      /* (gis-network) つながりとしての網 — its own fragment for the same reason */
      { in: 'spatial-analysis', at: 490, text: 'NETWORKS AS CONNECTIONS (港湾・鉄道・道路・電力網・海底ケーブル・航空路線・サプライチェーンを距離でなくつながりとして扱う): network(1: LineString routes){analysis,…} and networkDisrupt(2: LineString routes, Polygon zone){…}. Lines become a graph (nodes where they meet — snapKm joins nearby ends, nodesAt:"vertices" for road-like data — edges are the lines; weightField = cost, else length km; capacityField = capacity, else 1 each; nameFromField/nameToField name the nodes, edgeLabelField names the routes in the summaries at each line\'s start/end). analysis:"centrality" = who matters (_degree, _harmonic, _betweenness per node; output:"edges" gives edge betweenness = which route carries most). analysis:"maxflow" + from/to (node names, or "lng,lat" → nearest node) = the most that can pass, the flow on every edge (_flow, _utilisation) and the BOTTLENECK = the minimum cut (_inCut, stats.cutCapacity, stats.bottleneckRows). analysis:"alternatives" + from/to + k = the k best loop-free routes and what each costs over the best (_extraPct, _sharedWithBest) — the answer to «if this one is closed, what is next». networkDisrupt answers «if this zone stops, what is cut off and how badly?»: every edge the zone touches and every node inside it is removed, and the result compares the SAME network intact vs damaged — stats.componentsBefore/After, pairsLostPct (node pairs that can no longer reach each other), meanDetourPct (extra cost for those that still can), nodesIsolated, flowLossPct (when from/to are given), topNodesLost, topEdgesRemovedByLoad, topEdgesGainingLoad (where rerouted traffic lands); output "nodes" (default: _lostShare, _detourPct, _componentSizeAfter per node) or "edges" (_removed, _loadBefore, _loadAfter, _loadChange). To ask «which ports/industries suffer if the Taiwan Strait closes»: build the routes as a dataset (acquire or import), draw the strait as a polygon, run networkDisrupt, then join the lost-share nodes to ports or industrial areas with spatialJoin/nearestJoin and aggregate. Every number states its basis: stats.exact (every node used as a source) vs sourcesUsed (a seeded sample above maxSources, default 512), costBasis, capacityBasis ("unit" = edge-disjoint routes), edgesDroppedNoWeight (an edge whose named cost is missing is LEFT OUT, never given its length), capacityMissing (counted as 0), zoneUndecided. ' },
    ],
    schema: () => ({ type: 'object', properties: { op: str(), inputs: list(str()), params: obj(), title: str(), acquire: obj(), kind: one('vector', 'raster'), sample: obj(), semantics: bool(), strict: bool() }, required: ['inputs'] }),
    async run(a, dctx, K) { const L = K.L;
      { await window.IntMapLazy.need('gisCore'); const _G=window.IntMapGis&&window.IntMapGis.atlas; if(!_G) return R(false, warn(L('The GIS engine could not be loaded.','GIS エンジンを読み込めませんでした。','Die GIS-Engine konnte nicht geladen werden.','Не удалось загрузить GIS-движок.','No se pudo cargar el motor GIS.'))); const _gr=await _G.run(a, { signal: dctx?.signal }); const meta={datasetsRead:_gr.datasetsRead,datasetsCreated:_gr.datasetsCreated,...(_gr.ok?null:{code:_gr.why,...(_gr.detail?.resume?{resume:_gr.detail.resume}:null)})}; if(_gr.ok) meta.gis={op:_gr.op,dataset:_gr.dataset.id,count:_gr.dataset.count,drawn:!!_gr.drawn,record:_gr.dataset,semantic:_gr.semantic||_gr.semantics||null}; else if (_gr.detail?.spatialIntegrity) { meta.code = _gr.why; meta.gisIntegrity = _gr.detail.spatialIntegrity; } return R(_gr.ok,_gr.ok?markup`${_gr.html}`:warn(markup`${_gr.html}`),{meta}); }   /* (atlas-completion-verdict) `datasetsRead` — what the run read, stated by js/gis-ops.js run(); js/atlas-held-data.js reads it */
    },
  },
  {
    row: ['data.gisProject',            'gisProject',     'saveAnalysis,openAnalysis,rerunAnalysis,analysisProject',      'data',    'none',    'gis.project',            'explanation',         'persist', 'none'    , '',         'gisCore'],
    ui: { none: '2026-11-19' },
    /* ⚠⚠ THE PROJECT LAYER EXISTED AND ATLAS COULD NOT REACH IT. js/gis-project.js saves an analysis as
       its recipe, opens it again by re-running the recipe, and re-computes a chain downstream when one
       step's parameters change (setParams) — measured 2026-11-16 in a real browser: save → setParams →
       load all answer ok. None of it had a capability, so 「さっきの分析を保存して」「半径を 20 km に
       して計算し直して」 had nothing to call, while every op that MAKES the datasets did
       ([[intmap-atlas-can-run-the-ops-not-copies-of-them]]). This row is that door and nothing more:
       every action is one call of the project kernel, and the kernel's own refusals come back as they are.
       Column 7 'persist' — a project is written to IndexedDB; column 8 'none' — `remove` deletes a
       saved project and `open` replaces the session's datasets with the saved ones. */
    doc: [
      { in: 'spatial-analysis', at: 40, text: 'SAVE / REOPEN / RE-RUN AN ANALYSIS (分析の保存・再開・再計算): {"type":"gisProject","action":"save"|"list"|"open"|"rerun"|"remove"|"capture"|"pipelines"|"plan"|"region"|"runPipeline","name"?:str,"id"?:str,"dataset"?:ID,"params"?:{…},"region"?:[w,s,e,n],"pipeline"?:str,"step"?:str,"refresh"?:bool}. save stores the whole chain of this session (the imports with their content, every op as its recipe) under "name" and answers with its id; list names the saved ones; open re-runs a saved project (omit id = the latest) and reports which steps failed, which were reused and whether the engine of an op changed since it was saved; rerun changes the params of ONE step ("dataset" = the id that step produced, "params" = the new values, merged into the old) and recomputes everything downstream — the answer lists rebuilt / reused / failed, and a step whose upstream failed is marked stale, never silently kept; remove deletes a saved project. PIPELINES — an analysis kept as steps that re-run for ANOTHER REGION: capture ("dataset" = the id of the final result) turns the chain that made it into a pipeline (its acquisitions take the window as "$region", its ops chain by "$step:<id>") and answers with the pipeline id; pipelines lists them, or with "pipeline" describes one; plan ("pipeline", and "region" and/or "step"+"params") says which steps WOULD be recomputed and which reused, running nothing; region ("pipeline", "region":[w,s,e,n]) moves the area and recomputes ONLY the steps that use it and what is made from them — unrelated steps are reused, a failed step marks everything below it skipped; runPipeline re-runs ("refresh":true re-fetches live acquisitions too — a reused step is 「同じ手順」, not 「最新」). An import or Python result cannot be captured (no recipe) and is refused by name. save also stores the pipelines and open restores them. Use this rather than repeating every gis step when the reader says 「保存して」「この前の分析を開いて」「半径だけ変えてやり直して」. ' },
    ],
    schema: () => ({ type: 'object', properties: { action: one('save', 'list', 'open', 'rerun', 'remove', 'capture', 'pipelines', 'plan', 'region', 'runPipeline'), name: str(), id: str(), dataset: str(), params: obj(), region: list(num(-180, 180), 4, 4), pipeline: str(), step: str(), refresh: bool() }, required: ['action'] }),
    async run(a, dctx, K) { const L = K.L, esc = K.esc;
      await window.IntMapLazy.need('gisCore');
      const P = window.IntMapGisProject;
      if (!P) return R(false, warn(L('The analysis projects could not be loaded.', '分析プロジェクトを読み込めませんでした。')));
      const act = String(a.action || '');
      /* the kernel's answer is handed back whole: its fields are the facts (rebuilt / failed / stale …) */
      const say = (ok, text, out) => {
        const { datasetsCreated, ...details } = out;
        const meta = { gisProject: { action: act, ...details }, datasetsCreated };
        return R(ok, ok ? esc(text) : warn(esc(text) + ' (' + esc(String(out.why || 'failed')) + ')'), { meta });
      };
      if (act === 'save') { const PLs = window.IntMapGisPipeline; const nm = a.name == null ? '' : String(a.name);
        const r = (PLs && PLs.list().length) ? await PLs.save(nm) : await P.save(nm);   /* (pipeline) with pipelines defined they travel in the same record */
        return say(!!(r && r.ok), L('Saved the analysis' + (r && r.id ? ' as ' + r.id : '') + '.', '分析を保存しました' + (r && r.id ? '（' + r.id + '）' : '') + '。'), r || {}); }
      if (act === 'list') { const ls = await P.list(); const rows = (ls || []).map((p) => ({ id: p.id, name: p.name, savedAt: p.savedAt, datasets: p.datasets }));
        return say(true, L(rows.length + ' saved analyses.', '保存済みの分析は ' + rows.length + ' 件です。'), { projects: rows }); }
      if (act === 'open') { const r = await P.load(a.id == null || a.id === '' ? null : String(a.id));
        try { if (r && window.IntMapGisPipeline) r.pipelines = window.IntMapGisPipeline.restore(r).restored; } catch (_) { /* the datasets are back; the pipelines are reported absent */ }
        return say(!!(r && r.ok), L('Reopened ' + ((r && r.restored) || 0) + ' datasets' + (r && r.failed && r.failed.length ? ', ' + r.failed.length + ' failed' : '') + '.',
          ((r && r.restored) || 0) + ' 件のデータセットを再開しました' + (r && r.failed && r.failed.length ? '（' + r.failed.length + ' 件は失敗）' : '') + '。'), r || {}); }
      if (act === 'rerun') {
        if (a.dataset == null || a.dataset === '') return R(false, warn(esc(L('Name the dataset whose step should change (dataset).', '条件を変える段のデータセット（dataset）を指定してください。'))));
        const r = await P.setParams(String(a.dataset), (a.params && typeof a.params === 'object') ? a.params : {});
        return say(!!(r && r.ok), L('Recomputed ' + ((r && r.rebuilt && r.rebuilt.length) || 0) + ' datasets' + (r && r.failed && r.failed.length ? ', ' + r.failed.length + ' failed' : '') + '.',
          ((r && r.rebuilt && r.rebuilt.length) || 0) + ' 件のデータセットを再計算しました' + (r && r.failed && r.failed.length ? '（' + r.failed.length + ' 件は失敗）' : '') + '。'), r || {}); }
      /* (pipeline) the same door, one kernel: js/gis-analysis-pipeline.js. Its refusals come back by their own codes. */
      if (act === 'capture' || act === 'pipelines' || act === 'plan' || act === 'region' || act === 'runPipeline') {
        const PL = window.IntMapGisPipeline;
        if (!PL) return R(false, warn(L('The pipeline module could not be loaded.', 'パイプラインを読み込めませんでした。')));
        const pid = a.pipeline == null || a.pipeline === '' ? '' : String(a.pipeline);
        const need = (k, v) => (v == null || v === '') ? R(false, warn(esc(L('Missing: ', '不足: ') + k))) : null;
        let r = null, text = '';
        if (act === 'capture') { const m = need('dataset', a.dataset); if (m) return m; r = PL.capture(String(a.dataset), { id: pid || undefined, title: a.name, region: a.region }); text = L('Captured as pipeline ' + (r && r.id), 'パイプライン ' + (r && r.id) + ' として保存しました'); }
        else if (act === 'pipelines') { r = pid ? PL.describe(pid) : { ok: true, pipelines: PL.list() }; text = L('Pipelines', 'パイプライン'); }
        else if (act === 'plan') { const m = need('pipeline', pid); if (m) return m; r = PL.plan(pid, { region: a.region, params: (a.step && a.params) ? { [String(a.step)]: a.params } : null }); text = L('Plan (nothing was run)', '計画（実行はしていません）'); }
        else if (act === 'region') { const m = need('pipeline', pid) || need('region', a.region); if (m) return m; r = await PL.setRegion(pid, a.region, { signal: dctx?.signal }); text = L('Recomputed for the new region: ' + ((r && r.ran && r.ran.length) || 0) + ' ran, ' + ((r && r.reused && r.reused.length) || 0) + ' reused', '新しい地域で再計算: 実行 ' + ((r && r.ran && r.ran.length) || 0) + '・再利用 ' + ((r && r.reused && r.reused.length) || 0)); }
        else { const m = need('pipeline', pid); if (m) return m; r = await PL.run(pid, { refresh: !!a.refresh, signal: dctx?.signal }); text = L('Pipeline run: ' + ((r && r.ran && r.ran.length) || 0) + ' ran, ' + ((r && r.reused && r.reused.length) || 0) + ' reused', 'パイプライン実行: 実行 ' + ((r && r.ran && r.ran.length) || 0) + '・再利用 ' + ((r && r.reused && r.reused.length) || 0)); }
        return say(!!(r && r.ok), text, r || {});
      }
      if (act === 'remove') {
        if (a.id == null || a.id === '') return R(false, warn(esc(L('Name the saved analysis to remove (id).', '削除する保存済みの分析（id）を指定してください。'))));
        const r = await P.remove(String(a.id));
        return say(!!(r && r.ok), L('Removed the saved analysis.', '保存済みの分析を削除しました。'), r || {}); }
      return R(false, warn(esc(L('Unknown action: ', '不明な操作: ') + act)));
    },
  },
  {
    row: ['data.gisExport',             'gisExport',      'exportDataset,downloadDataset,saveDatasetAsFile,exportGis',   'data',    'none',    '',                       'explanation',         'persist', 'none'    , '',         'gisCore'],
    ui: { at: ['#btn-gis-panel'] },   /* the GIS panel holds its 「ファイルに書き出す」 */
    /* ⚠ THE DATASETS COULD BE MADE, DRAWN AND SAVED AS A PROJECT, AND NOT TAKEN AWAY. The GIS panel's
       「ファイルに書き出す」 calls js/gis-export.js; Atlas had no door to it, so 「この結果を KML で
       ください」 ended at a picture. This row is that door and nothing more — one write() call and the
       browser download of what it returned, with the writer's own refusals travelling back by name.
       Column 7 'persist' — a file lands on the reader's device, outside anything the session can
       undo; column 8 'none' — IntMap proposing a download by itself, after outside content has
       been in front of the model, is the case that needs the reader's word. `format` is NOT an enum
       here: js/gis-export.js's FORMATS is the declaration, it lives in a chunk this file cannot read
       at planning time, and a copy would be the second list that drifts — an omitted or unknown
       format is refused with every id the writer declares. */
    doc: [
      { in: 'spatial-analysis', at: 45, text: 'EXPORT A DATASET AS A FILE (ファイルに書き出す・ダウンロード): {"type":"gisExport","dataset":REF,"format":ID,"band"?:int,"dataType"?:str}. Saves one dataset of this session (a REF as for the gis step — usually the ID the last step answered with) to the reader\'s own device in the file format "format"; it answers with the file name and, FIRST, whatever that format could not keep (rows with no shape, values it has no notation for, a licence it has no place for). Omit "format" (or give an unknown one) and the refusal lists every format the writer offers; a format a dataset cannot be written in is refused by name — GPX holds points and lines only, so a dataset with polygons answers with how many and which types. "band" and "dataType" are for a grid (GeoTIFF). Time goes into a KML / GPX file only where the dataset declares it. Use for 「KML で書き出して」「GPX にして」「この結果をダウンロード」「GIS で開けるファイルに」, "export this as KML / GeoJSON / GeoPackage", "save the result as a file". Do NOT use it for a copy of the reader\'s account data (myDataExport) or to keep an analysis for later (gisProject). ' },
    ],
    schema: () => ({ type: 'object', properties: { dataset: str(), format: str(), band: int(0, 999), dataType: str() }, required: ['dataset'] }),
    async run(a, dctx, K) { 
      await window.IntMapLazy.need('gisCore');
      const _G = (window.IntMapGis || {}).atlas;
      if (!_G || typeof _G.export !== 'function') return R(false, warn(K.L('The GIS engine could not be loaded.', 'GIS エンジンを読み込めませんでした。')));
      const r = await _G.export(a);
      return r.ok ? R(true, markup`${r.html}`, { meta: { gisExport: { dataset: r.dataset && r.dataset.id, format: r.format, filename: r.filename, bytes: r.bytes, stated: r.stated }, datasetsRead: r.datasetsRead } }) : R(false, warn(markup`${r.html}`), r.datasetsRead?{meta:{datasetsRead:r.datasetsRead}}:undefined);
    },
  },
  /* ⚠⚠ (data-supply) THE GIS KERNEL COULD ONLY ACQUIRE WHAT THE APP ALREADY KNEW ABOUT. `data.gis`' refs are a
     dataset id or a layer of THIS map, so 「その地域の標高・洪水リスクのデータを探して」 had no first move — the
     catalogue lists the app's own holdings — and js/gis-geotiff.js's readUrl() (a Cloud-Optimised GeoTIFF read by
     HTTP range) had no caller at all. (Those readers landed as the url: / ogc: / stac: inputs of `gis`; what was
     still missing was the question that comes first.) This row asks the world's catalogues (STAC, OGC API –
     Features) which collections state they cover a place and period, and answers with the ref to read one with. ⚠ NOTHING HERE ASSERTS COMPLETENESS OF THE WORLD: the
     answer's `coverage` is js/gis-sources.js's verdict, `evidence` states what the collection states
     (extent, licence) and `worldCompleteness` is always "unproven". Column 7 'read' / 8 'none' as for `data.gis`:
     it fetches from third-party hosts the reader never named, but changes no setting and persists nothing. */
  {
    row: ['data.gisRemote',             'gisRemote',      'discoverData,findDatasets,searchDataCatalog,stacSearch,remoteCog,findImagery,satelliteScenes,findSatelliteData', 'data',    'none',    '',                       'explanation',         'read',    'none',   '',         'gisCore'],
    ui: { at: ['#btn-gis-panel'] },
    doc: [
      { in: 'spatial-analysis', at: 48, text: 'FIND DATA THAT IS NOT IN IntMap (世界のオープンデータカタログから、場所と期間に合うデータセットを探す): {"type":"gisRemote","action":"discover"|"search"|"inspect"|"items"|"scenes"|"acquire"|"status"|"catalogs"|"add"|"sources"|"facts","modality"?:"optical"|"sar"|"dem"|"lidar"|[..],"q"?:str,"bounds"?:[w,s,e,n],"time"?:str,"ref"?:"<catalog>/<collection>","catalogs"?:[id],"kinds"?:["stac"|"ogc-features"],"limit"?:int,"kind"?:"stac"|"ogc-features","url"?:str,"id"?:str,"label"?:str,"operator"?:str}. THIS IS THE FIRST MOVE when the data you need is not a layer or dataset IntMap already holds. facts = BEFORE JOINING OR COMPARING DATASETS THAT IntMap SHIPS (ref = a bundle name such as "maddison", or several separated by commas): what each states about itself — period (what the VALUES describe, not when they were fetched), extent, method, resolution, completeness, accuracy, cadence and whether that cadence was measured, stated, derived or only an estimate — and `unstated` lists what nobody stated (never read it as zero or as matching). With several refs, timeMismatch.pairs names the datasets whose periods do not overlap and the gap in years: a 2020 population joined to 2025 districts is two different worlds, so say so in the answer. discover = which COLLECTIONS of the world\'s open catalogues (STAC: Earth Search, Planetary Computer, NASA LP DAAC; OGC API – Features: Canada MSC, BGS) STATE that they cover the place (bounds) and period (time, a year or an ISO range) and match every word of q — each carries its licence VERBATIM or null (null = NOT STATED, never read it as open) and match.spatial / match.temporal = covers|overlaps|unstated; a catalogue that did not answer is listed with why and is NOT 「nothing there」. inspect = one collection\'s own statement, a sample item\'s assets (which are Cloud-Optimised GeoTIFFs, bands, units), `evidence` — worldCompleteness is ALWAYS "unproven": a catalogue cannot say it holds everything that exists — and `refs`: the input to READ it with the gis step: refs.features = "ogc:<…/collections/id>" (items as a vector dataset), refs.grids = ["url:<COG address>"] (a grid, with acquire.bounds/width/height). Discovery does not fetch data; reading is the gis step. add registers another STAC / OGC Features catalogue (kind stated, https public address) for this session. sources lists what IntMap\'s OWN sources state they can supply (window, time, conditions, end, extent) — null is NOT STATED, which is different from "cannot", and it asks nobody anything. Use for 「ベトナム北部の最高解像度の標高データを探して」「この地域で使える衛星画像のコレクション」, "find open elevation data for Kenya", "which catalogues hold flood data here". search = discover plus resolution / cloud / licence filters and the datasets already held in this session, ranked, with facet counts: "maxGsd"?:metres ("10 m or finer" = 10), "minGsd"?, "maxCloud"?:percent, "licensed"?:bool, "strict"?:bool (drop records that do not STATE the filtered fact; default keeps them marked unstated), "origins"?:["catalogue"|"held"], "items"?:bool (also list a few scenes), "until"?:"ready" with "width","height" (grid size) = do not wait for every catalogue: the first candidate whose actual reads cover the window and meet the requested filters is returned after its values are inspected while the slow catalogues keep answering, and you get it as `early` (analysis ready, datasets) plus a "follow" handle; call search again with "follow":"<handle>" (or action follow) for the finished list and switch if a later answer is finer or newer — which one to use is your call. Read actual coverage, parts and held dataset details from the tool DATA. items = the scenes of one STAC collection over bounds/time (ref required). Send its next value back as cursor to continue the same search. scenes = THE FIRST MOVE FOR 「この場所・この時期の衛星画像／SAR／LiDAR／標高は」: bounds (required) + time + modality (optical | sar | dem | lidar, one or several; default all four) + maxCloud (optical only) asks EVERY catalogue\'s collections of that kind that state they cover the place and period, then each one\'s scenes, newest first, and answers per kind with each scene\'s datetime, cloud, stated unusable shares (quality, verbatim property names), resolution, platform, radar mode/polarisation, its collection\'s licence VERBATIM with the licence link, and refs.grids (url:<COG>) that data.gis / the change and model routes read. DISTINCT ABSENCE AND SEARCH COVERAGE STATES are returned in "none" and you must say which: no-collection (no catalogue asked states that kind of data for the place — say so, e.g. no SAR before 2014 over Tokyo), no-scene (collections state it but hold no scene in the period; atOtherTimes lists what they hold at other dates, droppedByCloud what was too cloudy) and not-answered (a catalogue or collection did not answer — that is 「訊けなかった」, never 「無い」). A DEM is not a time series, so the period is not applied to it (periodApplied:false). Collections licensed non-commercial are listed in "excluded" and never offered; "proprietary" is STAC for 「the terms are at the licence link」 — give the link, do not call it open or closed. Scenes follows the catalogue pages up to the requested limit; search-incomplete means no match was seen and some pages or collections could not be checked. acquire = take ONE collection ref through every stage — discovered, access (can an anonymous reader take the file), fetched (all or part of the window), inspected (values looked at: empty / all nodata / outside the window), dataset — with "bounds", "width", "height" (grid) or "limit" (features); the answer is a STATE: analysis ready | ready-partial | not-ready, blockedAt, and why. status = the same states for what this session has touched (ref optional). NOTE: A DISCOVERED DATASET IS NOT AN ANALYSABLE DATASET: do not feed a ref to an analysis step unless its state is ready or ready-partial, and when ready-partial say which part is missing. blocked (login, 403, a sign-in page, needs signing) is NOT worked around: tell the reader it needs their account; unknown (timeout, unreachable, relay budget) is NOT 「無い」 and may be retried once later. To acquire a scene found by items or scenes, pass its collection ref, item ID and asset key. Each tile is its own dataset. Use coverage.missingBounds for gaps and item, datetime, cloud, gsd and validPixelFraction for each part for the observation you actually read. Apply maxCloud to the selected scenes, with strict:true to exclude unknown cloud. Do not treat different acquisition dates across tiles as one observation. Say plainly that results are what the catalogues STATE, and name the licence (or that none is stated). Do NOT use it for layers already on the map (use gis with layer:<id>). To inspect GIS datasets already registered for the current view, use data.gisRemote {"action":"search","origins":["held"],"inView":true} or give explicit bounds. The structured held record includes measured limits and readiness for later analysis. ' },
    ],
    schema: () => ({ type: 'object', properties: { action: one('discover', 'search', 'follow', 'inspect', 'items', 'scenes', 'acquire', 'status', 'catalogs', 'add', 'sources', 'facts'), modality: list(one('optical', 'sar', 'dem', 'lidar')), perModality: int(1, 50), q: str(), bounds: list(num()), inView: bool(), time: str(), ref: str(), limit: int(1, 1000), maxGsd: num(), minGsd: num(), maxCloud: num(), licensed: bool(), strict: bool(), items: bool(), origins: list(one('catalogue', 'held')), until: one('ready'), follow: str(), cursor: str(), filter: str(), width: int(1, 4096), height: int(1, 4096), asset: str(), item: str(), kind: one('stac', 'ogc-features'), kinds: list(one('stac', 'ogc-features')), catalogs: list(str()), url: str(), id: str(), label: str(), operator: str() } }),
    async run(a, dctx, K) { 
      await window.IntMapLazy.need('gisCore');
      const _G = (window.IntMapGis || {}).atlas;
      if (!_G || typeof _G.remote !== 'function') return R(false, warn(K.L('The GIS engine could not be loaded.', 'GIS エンジンを読み込めませんでした。')));
      let bounds = a.bounds;
      if (a.inView && bounds == null) {
        try {
          const box = K.GE().camera.getBounds();
          const west = box.getWest(), east = box.getEast();
          const wrap = (x) => ((x + 180) % 360 + 360) % 360 - 180;
          const span = east - west;
          bounds = [span >= 360 ? -180 : wrap(west), box.getSouth(), span >= 360 ? 180 : wrap(east), box.getNorth()];
        } catch (_) { bounds = null; }
        if (!bounds || !bounds.every(Number.isFinite)) {
          return R(false, warn(K.L('The current map bounds could not be read.', '現在の地図の範囲を読み取れませんでした。')), { meta: { code: 'view_bounds_unavailable' } });
        }
      }
      const r = await _G.remote({ ...a, bounds }, { signal: dctx?.signal });
      if (!r.ok) return R(false, warn(markup`${r.html}`), { meta: { code: r.why, ...(r.detail?.resume ? { resume: r.detail.resume } : {}) } });
      const meta = { action: a.action || 'discover', dataset: r.dataset?.id, coverage: r.coverage?.completeness };
      const acquisition = (hit) => ({
        ref: hit.ref, attempt: hit.state.attempt, datasets: hit.datasets, coverage: hit.coverage, analysis: hit.state.analysis, say: hit.state.say,
        parts: (hit.parts || []).map(({ state, ...part }) => ({ ...part, analysis: state?.analysis, blockedAt: state?.blockedAt, say: state?.say })),
      });
      const observed = r.early || (r.parts && r);
      if (observed) meta.acquisition = acquisition(observed);
      if (r.acquisitionAttempts?.length) meta.acquisitionAttempts = r.acquisitionAttempts.map(acquisition);
      if (a.action === 'items') Object.assign(meta, { items: r.items, next: r.next, asked: r.asked, continues: r.continues });
      if (a.action === 'scenes') Object.assign(meta, { result: r.result, asked: r.asked, excluded: r.excluded });
      if (r.entries) {
        const held = r.entries.filter((entry) => entry.origin === 'held');
        if (held.length) meta.held = held;
      }
      const result = meta.held || a.origins?.includes('held') ? { gisRemote: { held: meta.held || [], bounds } } : undefined;
      return R(true, markup`${r.html}`, { meta: { gisRemote: meta, ...(r.deliveryHtml ? { working: true, deliveryHtml: r.deliveryHtml } : {}), ...(r.datasetsCreated?.length ? { datasetsCreated: r.datasetsCreated } : {}) }, exec: result });
    },
  },
  /* ⚠⚠ (overture-maps) THE WORLD'S BUILDINGS, PLACES, ROADS AND BORDERS — read by the window you name. Overture Maps publishes ~90 M
     places, ~2.5 G buildings, addresses, administrative areas, roads and base-map features as GeoParquet; nobody loads that, so this
     row reads only the files, row groups and columns a window needs and registers the rows as a dataset (the input of `gis`). ⚠ IT
     ASSERTS NOTHING ABOUT THE WORLD: 'bbox-intersects' is exact for points and a superset for polygons, the answer's `coverage` is
     js/gis-sources.js's verdict, `worldCompleteness` is always "unproven", and the licence is the verbatim set the ROWS state (places
     CDLA-Permissive-2.0, buildings/roads ODbL-1.0, addresses CC BY 4.0 per country — never one guess for "Overture"). Column 7 'read' /
     8 'none' as for `data.gisRemote`: it fetches from third-party hosts the reader never named, but changes no setting and persists nothing. */
  {
    row: ['data.gisOverture',           'gisOverture',    'overtureMaps,worldBuildings,worldPlaces,buildingFootprints,geoparquet', 'data',    'none',    '',                       'explanation',         'read',    'none',   '',         'gisCore'],
    ui: { at: ['#btn-gis-panel'] },
    doc: [
      { in: 'spatial-analysis', at: 53, text: 'READ OVERTURE MAPS BY WINDOW: {"type":"gisOverture","action":"release"|"themes"|"plan"|"query"|"acquire","theme"?:str,"type_"?:str,"bounds"?:[w,s,e,n],"where"?:[{"field":str,"op":">="|">"|"<="|"<"|"=="|"!="|"contains"|"in"|"between","value":…}],"columns"?:[str],"limit"?:int,"release"?:str,"title"?:str}. 世界の建物・場所・道路・住所・境界を Overture Maps（オーバーチュア）から、指定した窓のぶんだけ読む（建物データ・場所データ）。themes lists which themes/types the latest release holds (read from its catalogue — never assume); plan names the FILES a window meets; query reads the rows and states what it read (row groups, MB, seconds) with up to 10 sample rows; acquire registers the rows as a dataset id for the next step (relate nearer-than, aggregate, draw). A condition field is a column or a dotted path (names.primary, taxonomy.primary, class, subtype, height). ALWAYS give bounds: an unbounded read of the planet is refused by being slow, not by a rule. Overture\'s place classes are POI classes — there is no "seaport" or "semiconductor" class; match names or use the base theme (infrastructure: pier, ferry_terminal …). Each row states its licence; "worldCompleteness" is always "unproven".' },
    ],
    schema: () => ({ type: 'object', properties: { action: one('release', 'themes', 'plan', 'query', 'acquire'), theme: str(), type_: str(), bounds: list(num()), where: { type: 'array', items: { type: 'object', properties: { field: str(), op: one('>=', '>', '<=', '<', '==', '!=', 'contains', 'in', 'between') }, required: ['field'] } }, columns: list(str()), limit: int(1, 1000000), first: { ...bool(), description: 'Preview only. With limit, stop after proving there are more rows and leave the total unknown. Omit for exact counts.' }, release: str(), title: str() } }),
    async run(a, dctx, K) { 
      await window.IntMapLazy.need('gisCore');
      const _G = (window.IntMapGis || {}).atlas;
      if (!_G || typeof _G.overture !== 'function') return R(false, warn(K.L('The GIS engine could not be loaded.', 'GIS エンジンを読み込めませんでした。')));
      const r = await _G.overture(Object.assign({}, a, { type: a.type_, signal: dctx?.signal, onBatch: dctx?.onProgress && (batch => dctx.onProgress({ done: batch.filesRead, total: batch.filesTotal, count: batch.count })) }));
      const scan = r.result || r;
      return r.ok ? R(true, markup`${r.html}`, { meta: { gisOverture: { action: a.action || 'plan', dataset: r.dataset?.id,
        count: scan.count, available: scan.available, truncated: scan.truncated, complete: scan.complete,
        coverage: r.coverage?.completeness }, datasetsCreated:r.datasetsCreated } }) : R(false, warn(markup`${r.html}`));
    },
  },
  {
    row: ['data.rank',                  'rank',           '',                                                            'data',    'paint',   'map.choropleth',         'map,explanation',     'session', 'none',   'metric',   ''],
    ui: { at: ['#countries-feed .stats-sort-sel'] },
    doc: [
      { in: 'country-statistics', at: 10, text: '{"type":"rank","metric":KEY,"order":"top"|"bottom","n":int}; ' },
      { in: 'metric-keys', at: undefined },   /* documented by the chunk's own text, not a fragment */
    ],
    schema: () => ({ type: 'object', properties: { metric: str(), order: one('top', 'bottom'), n: int(1, 40) }, required: ['metric'] }),
      /* ⚠ (#R740) THE KEY IS RESOLVED BEFORE ANYTHING USES IT. `_fillMetric(a.metric)` was handed
         whatever the planner typed, so 「life expectancy」 fetched nothing and the rank then said
         the metric was unavailable — a real metric reported as missing data. */
    async run(a, dctx, K) { const ensureData = K.ensureData, metSpec = K.metSpec, unknownMetric = K.unknownMetric, _fillMetric = K._fillMetric, clampN = K.clampN, rank = K.rank, L = K.L, lx = K.lx, listHtml = K.listHtml, metricResult = K.metricResult;
      { const _sp=metSpec(a.metric); if(!_sp) return unknownMetric(a.metric); await ensureData();
          try{ await _fillMetric(_sp.key); }catch(_){}   /* (#R105) load lazy WB metrics (lifeExp/internet/tfr) before ranking so it never falsely reports "metric unavailable" */
          const n=clampN(a.n); const ord=a.order==='bottom'?'bottom':'top'; const list=rank(_sp.key,ord,n); const t=(a.order==='bottom'?L('Lowest ','下位 ','Niedrigste ','Минимум ','Menor '):L('Top ','上位 ','Top ','Топ ','Top '))+n+' · '+lx(_sp.m.label);
          /* (atlas-answer-integrity) the subject, the data year and the source of exactly these rows travel with the result — js/atlas-metrics.js `metricResult` */
          const meta=(list&&list.length)?metricResult(_sp.key,list,'ranking:'+ord):null; const dy=meta&&meta.dataYear?markup`<div style="font-size:11px;color:var(--text-muted);margin:2px 0;">${L('Data year: ','データの年: ')}${meta.dataYear}</div>`:'';
          return R(!!(list&&list.length), markup`${listHtml(t,list,_sp.key)}${dy}`, meta?{meta}:null); }
    },
  },
  {
    row: ['data.ratio',                 'ratio',          '',                                                            'data',    'paint',   'map.choropleth',         'map,explanation',     'session', 'none',   'metric',   ''],
    ui: { none: '2026-11-16' },
    doc: [
      { in: 'country-statistics', at: 20, text: '{"type":"ratio","metricA":KEY,"metricB":KEY,"order":"top"|"bottom","n":int}; ' },
      { in: 'metric-keys', at: undefined },   /* documented by the chunk's own text, not a fragment */
    ],
    schema: () => ({ type: 'object', properties: { metricA: str(), metricB: str(), order: one('top', 'bottom'), n: int(1, 40) }, required: ['metricA', 'metricB'] }),
    async run(a, dctx, K) { const ensureData = K.ensureData, metSpec = K.metSpec, unknownMetric = K.unknownMetric, _fillMetric = K._fillMetric, clampN = K.clampN, ratio = K.ratio, lx = K.lx, listHtml = K.listHtml;
      { const _a=metSpec(a.metricA),_b=metSpec(a.metricB); if(!_a) return unknownMetric(a.metricA); if(!_b) return unknownMetric(a.metricB); await ensureData();
          try{ await _fillMetric(_a.key); await _fillMetric(_b.key); }catch(_){}
          const n=clampN(a.n); const list=ratio(_a.key,_b.key,a.order==='bottom'?'bottom':'top',n); const t=lx(_a.m.label)+' / '+lx(_b.m.label); return R(!!(list&&list.length), markup`${listHtml(t,(list||[]).map(r=>({code:r.code,name:r.name,val:r.val})),'_ratio')}`); }
    },
  },
  {
    row: ['data.relate',                'relate',         '',                                                            'data',    'paint',   'map.choropleth',         'map,explanation',     'session', 'none',   'metric',   ''],
    ui: { none: '2026-11-16' },
    doc: [
      { in: 'country-statistics', at: 30, text: '{"type":"relate","metricY":KEY,"metricX":KEY,"find":"low"|"high","n":int} = countries whose metricY is unusually LOW/HIGH for their metricX (regression residual; use for "Y relative to/for X", e.g. low HDI relative to GDP per capita = {"metricY":"hdi","metricX":"gdppc","find":"low"}); ' },
      { in: 'metric-keys', at: undefined },   /* documented by the chunk's own text, not a fragment */
    ],
    schema: () => ({ type: 'object', properties: { metricY: str(), metricX: str(), find: one('low', 'high'), n: int(1, 40) }, required: ['metricY', 'metricX'] }),
    async run(a, dctx, K) { const ensureData = K.ensureData, metSpec = K.metSpec, unknownMetric = K.unknownMetric, _fillMetric = K._fillMetric, clampN = K.clampN, relate = K.relate, L = K.L, lx = K.lx, listHtml = K.listHtml;
      { const _y=metSpec(a.metricY),_x=metSpec(a.metricX); if(!_y) return unknownMetric(a.metricY); if(!_x) return unknownMetric(a.metricX); await ensureData();
          try{ await _fillMetric(_y.key); await _fillMetric(_x.key); }catch(_){}
          const n=clampN(a.n); const list=relate(_y.key,_x.key,a.find==='high'?'high':'low',n);
          const t=(a.find==='high'?L('High ','高い ','Hoch ','Высокий ','Alto '):L('Low ','低い ','Niedrig ','Низкий ','Bajo '))+lx(_y.m.label)+' '+L('relative to','に対する','relativ zu','относительно','en relación con')+' '+lx(_x.m.label);
          return R(!!(list&&list.length), markup`${listHtml(t,list,_y.key)}`); }
    },
  },
  {
    row: ['data.countryCard',           'selectCountry',  'country',                                                     'data',    'panel',   'panel.country',          'panel',               'session', 'none',   'country',  ''],
    ui: { at: ['#countries-feed .stat-row[data-ccn]'] },
    doc: [
      { in: 'country', at: 10, text: '{"type":"selectCountry","country":str} (open its info card — its capital, population, area, GDP, currency, languages, neighbours and time zones, with Isolate / Time-series / Compare / AI brief; 国の情報カード: 首都・人口・面積・GDP・通貨・言語・隣国・時間帯); ' },
    ],
    /* genuinely interchangeable — the ONLY substitution repair may make */
    policy: { equivalents: ['data.timeSeries'] },
    schema: () => ({ type: 'object', properties: { country: str(), name: str(), place: str() }, anyOf: [{ required: ['country'] }, { required: ['name'] }, { required: ['place'] }] }), /* `selectCountry` */
    async run(a, dctx, K) { const ensureData = K.ensureData, resolveCountry = K.resolveCountry, showCountryDetail = K.showCountryDetail, GE = K.GE, esc = K.esc, L = K.L;
      { await ensureData(); const c=await resolveCountry(a.country||a.name||a.place); if(c&&c.code&&typeof showCountryDetail==='function'){ try{ showCountryDetail(c.code,c.name); }catch(_){} if(c.ll){ try{ GE().camera.flyTo({center:[c.ll.lng,c.ll.lat],zoom:Math.max(GE().camera.getZoom(),3.5),duration:1000}); }catch(_){} } return R(true, note(icon('flag')+' '+esc(c.name))); } return R(false, warn(L('Country not found','国が見つかりません','Land nicht gefunden','Страна не найдена','País no encontrado')+': '+esc(a.country||a.name||a.place||''))); }
    },
  },
  {
    row: ['data.timeSeries',            'timeSeries',     'timeseries',                                                  'data',    'panel',   'panel.timeseries',       'panel',               'session', 'none',   'country',  ''],
    ui: { at: ['[data-cpact="timeseries"]'] },
    doc: [
      { in: 'country', at: 20, text: '{"type":"timeSeries","country":str} (historical chart); ' },
    ],
    catalogueSilent: '2026-09-18',   /* ㉓'s ledger (#R802, measured that day): its `doc` does not yet name its own subject in both en and jp — delete this line when it does */
    schema: () => ({ type: 'object', properties: { country: str(), name: str(), place: str() }, anyOf: [{ required: ['country'] }, { required: ['name'] }, { required: ['place'] }] }),
    async run(a, dctx, K) { const ensureData = K.ensureData, resolveCountry = K.resolveCountry, showCountryDetail = K.showCountryDetail, L = K.L, esc = K.esc;
      { await ensureData(); const c=await resolveCountry(a.country||a.place||a.name); if(c&&c.code&&typeof showCountryDetail==='function'){ try{ showCountryDetail(c.code,c.name); }catch(_){}
          /* (country-analysis-unify) the comparison panel's time-series view with this one country (js/stats-compare.js timeline) —
             what the card's 「時系列グラフ」 opens too. It answers with the panel's state, so «opened» is the panel saying it is open
             on this country, not this call having been made. */
          let st=null; try{ await window.IntMapLazy.need('statsCompare'); const SC=window.IntMapStatsCompare; if(SC&&SC.timeline) st=SC.timeline(c.code); }catch(_){}
          const ok=!!(st&&st.open&&st.codes.indexOf(c.code)>=0);
          return R(ok, ok?note(icon('chart')+' '+L('Time-series','時系列','Zeitreihe','Динамика','Series temporales')+': '+esc(c.name)):warn('')); } return R(false, warn(L('Country not found','国が見つかりません','Land nicht gefunden','Страна не найдена','País no encontrado')+': '+esc(a.country||a.place||''))); }
    },
  },
  {
    row: ['data.populationIn', 'population', 'populationIn,popIn', 'data', 'paint', 'map.polygon', 'explanation,object,map', 'session', 'none', 'area', 'popArea'],
    policy: { headless: true },   /* a delegated worker gets the calculation without painting the reader's map */
    ui: { at: ['#tp-pop-btn'] },
    doc: [
      { in: 'data.populationIn', text: 'POPULATION IN AN AREA: {"type":"population","target"?:"drawn"|"radius","place"?:str,"radiusKm"?:num,"year"?:int} sums the WorldPop Global2 100 m population grid (2015–2030, including back-casts and projections). Without "year" it uses the year shown on the map. target:"drawn" selects the measured polygon; target:"radius" selects the placed circles. If the specified shape is absent, the result names what is missing. place alone uses its boundary; place+radiusKm makes a circle around it. The result gives the population, actual counted area and shape, data year, and whether any tiles were unavailable. The counted footprint is highlighted on the map and returned by its object ID. Multiple placed circles are summed with overlap counted in each circle. Use for 「この範囲の人口」「半径30 km以内の人口」 or “population within 30 km of a place.”\n' },
    ],
    schema: () => ({ type: 'object', properties: { target: one('drawn', 'area', 'polygon', 'radius', 'circle'), area: str(), place: str(), radiusKm: num(0), km: num(0), year: num(2015) }, anyOf: [{ required: ['target'] }, { required: ['area'] }, { required: ['place'] }, { required: ['radiusKm'] }, { required: ['km'] }] }),
    async run(a, dctx, K) {
      const {HOST,L,geocode,esc,_nomExtent}=K;
      const {estimate,circleGeom,resolveYear}=window.IntMapPopArea;
      const requestedYear=resolveYear ? resolveYear(a.year) : a.year;
      const target=String(a.target||a.area||'').toLowerCase();
      const points=(HOST.measurePoints||[]).map(point=>point.slice());
      const circles=HOST.radiusItems||[];
      const km=+a.radiusKm||+a.km||0;
      const draws=target==='drawn'||target==='area'||target==='polygon';
      const usesCircles=target==='radius'||target==='circle';
      let requestedTarget=null, label;
      let geometries;
      const missing=(message)=>R(false,warn(message),{
        meta:{code:'needs_input'}, exec:{population:{requestedTarget,areas:[]}}
      });
      if(draws || (!usesCircles && !a.place && points.length>=3 && !a.radiusKm)){
        requestedTarget='drawn';
        if(points.length<3) return missing(L('Draw a polygon before estimating its population.','人口を集計する多角形を先に描画してください。'));
        label=L('the drawn area','描画した範囲','das gezeichnete Gebiet','нарисованная область','el área dibujada');
        geometries=[{type:'Polygon',coordinates:[[...points,points[0]]]}];
      } else if(usesCircles || (!a.place && circles.length)){
        requestedTarget='radius';
        if(!circles.length) return missing(L('Place a radius circle before estimating its population.','人口を集計する半径円を先に地図に置いてください。'));
        label=L('Population inside the circle(s): ','円内の人口: ','Bevölkerung im Kreis: ','Население в круге: ','Población en el círculo: ').trim();
        geometries=circles.map(c=>circleGeom(c.center,c.radiusKm));
      } else if(a.place && km>0){
        requestedTarget='place-radius';
        const ll=await geocode(a.place);
        if(!ll) return missing(esc(a.place));
        label=(ll.name||a.place)+' · '+km+' km';
        geometries=[circleGeom([ll.lng,ll.lat],km)];
      } else if(a.place){
        requestedTarget='place-boundary';
        let extent=null;
        try{ extent=await _nomExtent(a.place); }catch(_){}
        if(!['Polygon','MultiPolygon'].includes(extent?.geojson?.type)){
          return missing(L('No boundary polygon found for','境界ポリゴンが見つかりません','Keine Grenze gefunden für','Не найдена граница','Sin límite para')+' '+esc(a.place));
        }
        label=extent.name||a.place;
        geometries=[extent.geojson];
      } else {
        return missing(L('Draw an area / place a circle first, or name a place.','先に範囲を描くか円を置くか、地名を指定してください。','Erst Gebiet zeichnen / Kreis setzen oder Ort nennen.','Сначала нарисуйте область/круг или укажите место.','Dibuja un área / círculo o indica un lugar.'));
      }

      const results=[], missingAreas=[];
      for(const [index, geometry] of geometries.entries()){
        dctx?.signal?.throwIfAborted();
        try{ results.push({index, result:await estimate(geometry,null,requestedYear)}); }
        catch(e){ missingAreas.push({index, code:e?.code||'lookup_failed', reason:e?.message||String(e)}); }
      }
      if(!results.length){
        const message=missingAreas.every(a=>a.code==='worldpop-busy')
          ? L('Population lookup failed (WorldPop busy) — try again.','人口を取得できませんでした（WorldPop混雑）— 再試行してください。','Bevölkerungsabfrage fehlgeschlagen — erneut.','Не удалось получить население — повторите.','Fallo al obtener población — reintenta.')
          : L('Population lookup failed','人口を取得できませんでした');
        return R(false,warn(esc(message)),{exec:{population:{requestedTarget,requestedYear,requestedGeometries:geometries,areas:[],missingAreas}}});
      }
      dctx?.signal?.throwIfAborted();

      const headless=dctx?.source==='atlas-worker';
      const painter=window._imHlPolys;
      const areaName=L('Counted area','集計範囲');
      const polyNames=[];
      const areas=results.map(({result,index})=>{
        const {geometry,areaKm2,requestedAreaKm2,bounds,pop,year,src,tiles,tilesOk}=result;
        const area={index,shape:geometry.type,geometry,requestedGeometry:geometries[index],areaKm2,requestedAreaKm2,bounds,pop,year,source:src,tiles,tilesOk};
        if(!headless && painter){
          const key='worldpop:'+JSON.stringify(geometry);
          let item=K._hlPolys.find(p=>p.key===key);
          if(!item){
            const name=geometries.length>1?areaName+' '+(index+1):areaName+' · '+label;
            item={geo:geometry,name,key,shapeBasis:'worldpop-coverage',w:3};
            K._hlPolys.push(item);
          }
          area.objectId=painter.tagId(item);
          polyNames.push(item.name);
        }
        return area;
      });
      const painted=!headless && !!painter && K.paintPolys() && K._verifyPolyPaint(K._hlPolys.length).ok;
      const objectIds=[...new Set(areas.map(area=>area.objectId).filter(Boolean))];
      const pop=areas.reduce((sum,area)=>sum+area.pop,0);
      const areaKm2=areas.reduce((sum,area)=>sum+area.areaKm2,0);
      const partial=missingAreas.length>0 || results.some(({result})=>result.partial);
      const sumOfCircles=requestedTarget==='radius' && geometries.length>1;
      const areaText=areaKm2.toLocaleString(undefined,{maximumSignificantDigits:areaKm2<1?3:6});
      const sources=[...new Set(areas.map(area=>area.source+' '+area.year))];
      const populationText=L('population: ','人口: ','Bevölkerung: ','население: ','población: ');
      const subject=requestedTarget==='radius'?esc(label)+' ':esc(label)+' — '+populationText;
      const html=note(icon('users')+' '+subject+'<b>'+esc(pop.toLocaleString())+'</b> · '+esc(sources.join(' / '))
        +' · '+areaName+' '+esc(areaText)+' km²'
        +(sumOfCircles?' · '+L('sum of circles (overlaps counted twice)','複数円の合算（重なりは二重計上）','Summe der Kreise','сумма кругов','suma de círculos'):'')
        +(partial?' · '+L('Partial coverage','一部範囲のみ集計'):'')
        +(!headless && !painted?' · '+L('Map highlight unavailable','地図の強調表示を確認できませんでした'):''));
      const meta={ partial, code:partial?'partial_coverage':undefined,
        ...(headless?{paintsNothing:true}:{unverified:!painted,painted:painted?{polys:polyNames}:undefined}) };
      return R(true,markup`${html}`,{
        objectIds,meta,exec:{status:partial?'partial':'completed',population:{requestedTarget,requestedYear,requestedGeometries:geometries,areas,missingAreas,pop,areaKm2,partial,sumOfCircles,highlighted:painted}}
      });
    },
  },
  /* (#R760) WHICH FIRST-LEVEL UNITS A SHAPE COVERS — prefectures, states, provinces, oblasts.
     Answered entirely from the bundled data/admin1-world.json.gz (4,515 units, in the repository
     since #R290), so it reaches no network: measured in this worktree at 32 prefectures in 121 ms
     for a 500 km circle on Tokyo.
     ⚠ OBSERVER 'none', AND THAT IS THE POINT (#R743). Computing which units a shape covers and
     PAINTING them are two capabilities. This one writes nothing and produces prose; an observer
     that measured the map would report a perfectly correct run as not_rendered, which is the
     defect #R743 removed from the GIS ops. Painting is map.highlight, given the names this returns.
     ⚠ COLUMN 9 IS EMPTY, NOT 'area'. The two argument shapes the case accepts — place + km, and a
     bare ring in points — are not both spellings of one target kind: hasTarget('area') reads
     area/target/place/region/polygon/radiusKm/km/bbox and NOT points, so a ring-only call would
     answer needs_input. Widening that list would widen it for data.populationIn as well. What
     refuses an argument-less call is the anyOf in js/atlas-schemas.js — before anything runs,
     which is what #R406 required of every capability that cannot act on an empty object. */
  {
    row: ['data.coverage',              'admin1Coverage', 'subdivisionsCovered,regionsCovered',                          'data',    'none',    '',                       'explanation',         'read',    'none',   '',         ''],
    ui: { none: '2026-11-16' },
    /* (#R760) `admin1Coverage`. TWO ARGUMENT SHAPES, AND THE anyOf IS THE WHOLE GATE: a circle is
       place AND km together (a place with no radius is a flyTo, not a coverage question), or the
       ring itself in `points`, spelled the way map.drawPolygon spells it — [lng,lat] pairs, three
       at minimum. The centre has THREE spellings and the radius TWO because the case really reads
       `a.place||a.country||a.name` and `a.km!=null?a.km:a.radiusKm` — rule (1): a single canonical
       name would reject the plans the dispatch was written to accept.
       `limit` is capped at the size of the bundled index — 4,515 units is every first-level unit
       IntMap ships, so a larger number could not name one more. It expires if the pack grows. */
    doc: [
      { in: 'data.coverage', text: 'FIRST-LEVEL SUBDIVISIONS A SHAPE COVERS (prefectures, states, provinces, oblasts, départements): {"type":"admin1Coverage","place":str,"km":num} = every first-level administrative unit whose REAL outline meets a circle of that radius around that place; {"type":"admin1Coverage","points":[[lng,lat],…closed ring…],"limit"?:int (default 200)} = the same question for a polygon supplied directly — the ring drawPolygon takes, [lng,lat] pairs with the first point repeated last. The answer lists each unit with its country and, where the record carries one, its ISO 3166-2 code. It is read from the index IntMap SHIPS (4,515 first-level units) and touches NO network: a 500 km circle on Tokyo answers 32 prefectures in 121 ms. Use for 「東京から半径500kmの円が覆う都道府県は？」, "which US states does this polygon cross", 「この範囲に入る州を列挙して」, "list the oblasts within 300 km of Kharkiv". THIS IS A GEOMETRIC QUESTION, NOT A STATISTICAL ONE, AND THE DIFFERENCE IS NOT A DETAIL. IntMap holds NO indicator whatsoever for first-level units: no population, no GDP, no area, no density — nothing below the country. So IntMap itself will not hand you a figure for a unit (population alone has `regionStat`) — but the figure does not have to be the one IntMap holds: when YOU hold or have fetched a table of values per unit (a CSV or Excel from a statistics office, rows from a page you read), {"type":"shadeAreas"} joins it to those same real outlines and shades them (「都道府県を高齢化率で色分けして」 / "shade the German states by GDP"), stating the source. {"type":"mapMetric"} — the choropleth by a catalogue KEY — shades WHOLE COUNTRIES with country figures only; aiming it at prefectures shades nothing at all. AND IT DOES NOT TOUCH THE MAP: computing which units a shape covers and PAINTING them are two separate actions. To SHOW them, take the unit names this returns and pass them to {"type":"highlight"} in a second call — the same first-level index resolves a name such as 「神奈川県」 or 「Belgorod Oblast」 to its real outline, so the list and the painting are both real and neither is a substitute for the other.\n' },
    ],
    schema: () => ({ type: 'object', properties: { place: str(), country: str(), name: str(), km: num(0), radiusKm: num(0), points: list(list(), 3), limit: int(1, 4515) }, anyOf: [{ required: ['place', 'km'] }, { required: ['place', 'radiusKm'] }, { required: ['country', 'km'] }, { required: ['name', 'km'] }, { required: ['points'] }] }),
    async run(a, dctx, K) { const ADM1 = K.ADM1, L = K.L, esc = K.esc, geocode = K.geocode;
      { const _cv=await ADM1.coverageAnswer(a,{L,geocode}); return R(_cv.ok,markup`${_cv.html}`,_cv.meta?{meta:_cv.meta}:null); }   /* ⚠ (#R760) WHICH first-level subdivisions a shape covers — 「which prefectures does a 500 km buffer round Tokyo cover」 spent 4 m 42 s on production 2026-09-16 and listed none, because the shipped index (4,515 units) could only be asked BY NAME. The body is js/atlas-admin1.js `coverageAnswer`; it does NOT paint (#R743) — the names go to `map.highlight`. */
    },
  },
  {
    row: ['data.satelliteCompare',      'satelliteCompare','satCompare,satChange',                                       'data',    'panelPaint','panel.satcompare',     'panel,map',           'session', 'none',   'place',    ''],
    ui: { at: ['#ai-satchange-btn'], login: true },
    /* two dates or nothing — `from`/`to` are DATES here, not endpoints */
    doc: [
      { in: 'data.satelliteCompare', text: 'SATELLITE CHANGE DETECTION: {"type":"satelliteCompare","dateA":"YYYY-MM-DD","dateB":"YYYY-MM-DD","place"?:str} = capture the dated satellite view at two dates and report the visual changes (construction, vessels, disasters, land use) with both frames shown. REQUIRES the satellite base with a dated provider to be active; if it is not, tell the user to switch to Satellite first. Use for "この2日付で衛星画像を比較", "what changed here between X and Y".\n' },
    ],
    schema: () => ({ type: 'object', properties: { dateA: str(), dateB: str(), before: str(), after: str(), from: str(), to: str(), place: str() }, anyOf: [{ required: ['dateA', 'dateB'] }, { required: ['before', 'after'] }, { required: ['from', 'to'] }] }),
      /* (#R119) SATELLITE CHANGE DETECTION inside the Atlas thread (absorbs the standalone panel feature —
         same capture + vision pipeline, result returned as a normal reply with both frames embedded). */
    async run(a, dctx, K) { const geocode = K.geocode, GE = K.GE, L = K.L, esc = K.esc, mdMini = K.mdMini;
      {
          if(!window._imSatCapture) return R(false, warn(''));
          if(a.place){ const ll=await geocode(a.place); if(ll){ try{ GE().camera.flyTo({center:[ll.lng,ll.lat],zoom:Math.max(GE().camera.getZoom(),11),duration:800}); }catch(_){} await new Promise(r=>setTimeout(r,1400)); } }
          const va=String(a.dateA||a.before||a.from||'').slice(0,10), vb=String(a.dateB||a.after||a.to||'').slice(0,10);
          if(!va||!vb) return R(false, warn(L('Give two dates (dateA / dateB, YYYY-MM-DD).','2つの日付（dateA / dateB、YYYY-MM-DD）を指定してください。','Zwei Daten angeben (dateA/dateB).','Укажите две даты (dateA/dateB).','Indica dos fechas (dateA/dateB).')));
          const cap=await window._imSatCapture(va,vb);
          if(cap.err) return R(false, warn(esc(cap.err)));
          let txt2=''; try{ txt2=await window._imSatAnalyze(va,vb,cap.imgA,cap.imgB); }catch(e){ return R(false, warn(esc((e&&e.message)||'AI error'))); }
          let hh='<div style="display:flex;gap:6px;margin:4px 0;"><figure style="margin:0;flex:1;"><img src="'+esc(IntMapSafe.url(cap.imgA,{allowData:true}))+'" style="width:100%;border-radius:8px;" alt=""><figcaption style="font-size:10px;color:var(--text-muted);text-align:center;">'+esc(va)+'</figcaption></figure>'
            +'<figure style="margin:0;flex:1;"><img src="'+esc(IntMapSafe.url(cap.imgB,{allowData:true}))+'" style="width:100%;border-radius:8px;" alt=""><figcaption style="font-size:10px;color:var(--text-muted);text-align:center;">'+esc(vb)+'</figcaption></figure></div>'
            +'<div style="font-size:12px;line-height:1.6;">'+mdMini(txt2||'')+'</div>';
          return R(true, hh); }
    },
  },
  {
    row: ['data.imageryInfo',           'imageryInfo',    'imageryAt,photoDate,satelliteDate,imagerySource',             'data',    'none',    '',                       'explanation',         'session', 'none',   '',         ''],
    ui: { at: ['#sat-controller'] },
    doc: [
      { in: 'data.satelliteCompare', at: 5, text: 'SATELLITE / AERIAL IMAGERY SUPPLY: {"type":"imageryInfo","place"?:str,"lng"?:num,"lat"?:num,"time"?:"YYYY"|"YYYY-MM-DD","provider"?:str,"apply"?:bool} = WHICH satellite or aerial pictures exist at that place and time (default the map centre, and the Chronos time when it is not live), WHEN each was taken, how sharp (m or cm per pixel) and on what licence — Esri World Imagery (capture date and resolution MEASURED per place), NASA GIBS (MODIS/VIIRS daily 250 m, HLS 30 m, Landsat WELD 30 m for 1984-2000), and regional national orthophotos: Japan GSI (latest + 1945-1990 dated series), USGS (US), PDOK (Netherlands, every year 2016-2026), swisstopo (Switzerland). The answer says per row whether the date is measured, chosen or only a declared range, cloud cover where a scene catalogue gives it (NASA HLS: the real acquisition time and cloud % at that point, or that no scene passed over it that day), whether the picture is really OF the asked day (a latest picture or a dated-range frame is NOT a picture of a given day and the answer says so), and whether commercial use is confirmed. Use it for 「この衛星画像はいつ撮影？」「解像度は？」「1980年頃の航空写真は？」「ここで一番鮮明な画像は？」/ "when was this picture taken", "how sharp is it", "is there an older photo of here". apply:true (with the satellite base on) switches to the best picture of that time, optionally from provider:<id> (e.g. gsi-1979, pdok-year, gibs-weld, gibs-viirs). Never state a capture date the answer did not give.\n' },
    ],
    schema: () => ({ type: 'object', properties: { place: str(), lng: lng(), lat: lat(), time: str(), provider: str(), apply: bool() } }),
    async run(a, dctx, K) { const M = await import('./imagery-atlas.js'); return M.imageryInfoRun(a, K); },   /* (sat-imagery-supply) the body lives with the registry it reads */
  },
  {
    row: ['data.layerValues',           'layerData',      'layerValue,layerQuery',                                       'data',    'none',    '',                       'explanation',         'read',    'none',   'point',    ''],
    commands: ['layers.data'],
    ui: { at: ['#ctx-menu'] },
    doc: [
      { in: 'data.layerValues', text: 'LAYER DATA (read the REAL values of the layers currently displayed): {"type":"layerData","place"?:str,"lng"?:num,"lat"?:num,"layer"?:str} = live value of each active data layer at that point (air temp, SST, wind, precipitation, snow depth, aerosol/NO2/CO, Köppen class, elevation, every NASA GIBS science raster — LST, sea ice, SST anomaly, NDVI, water vapour, clouds, chlorophyll, soil moisture… read from the actual tile pixel via the colormap — every visible country choropleth\'s value — the core stat fills AND all ~50 World-Bank choropleths, on- or off-screen — and active-fire detection: real FIRMS hot-spot pixel counts within ~15 km when the thermal layer is on) + the actual features in view for point layers (cameras, news, volcanoes, live aircraft, live ships, earthquakes with magnitude, data centers, pharma hubs). No place = the pinned point or map center. Use this whenever the user asks WHAT a displayed layer shows ("ここの気温は？", "what does this layer say here?", "画面内のカメラは？", "今見えている飛行機は？", "この辺で山火事ある？").\n' },
    ],
    schema: () => ({ type: 'object', properties: { place: str(), lng: lng(), lat: lat(), layer: str(), layers: list(str()) }, anyOf: [{ required: ['place'] }, { required: ['lat', 'lng'] }] }), /* `layerData` */
      /* (#R119) LAYER DATA — read the REAL values of displayed layers at a point, or the real features in view.
         This is the query side of the IntMapLayers contract. */
    async run(a, dctx, K) { const layerDoor = K.layerDoor, geocode = K.geocode, L = K.L, esc = K.esc, GE = K.GE;
      {
          const LY=window.IntMapLayers; if(!LY) return R(false, warn(''));
          const asked=a.layer?[String(a.layer)]:(Array.isArray(a.layers)?a.layers.map(String):null); const doors=asked?asked.map(s=>({q:s,d:layerDoor(s)})):null; const ids=doors?doors.map(x=>x.d&&x.d.read).filter(Boolean):null;   /* ⚠⚠⚠ (#R802) THE NAME ATLAS HOLDS IS THE PANEL'S NAME, AND THIS DOOR ONLY EVER ACCEPTED THE READING REGISTER'S OWN ids. Measured on production 2026-09-17, 「Compare the population density of Tokyo, Delhi and Lagos on the map.」: `data.layerValues` ran SEVENTEEN times, failed seventeen times and died at `step_budget`, while 「Population density (1 km grid)」 was on and drawn — `REG['Population density (1 km grid)']` is undefined, so `sampleAt` skipped it and this case told a reader who already had the layer on to turn a layer on. `layerDoor` reconciles the two registers; the sentences below say WHICH of five things went wrong. */
          /* point resolution: explicit place → geocode; "here" pin; else map centre */
          let px=null,py=null,pname='';
          if(a.place){ const ll=await geocode(a.place); if(ll){ px=ll.lng; py=ll.lat; pname=ll.name||a.place; } else return R(false, warn(L('IntMap could not place «','IntMap は「','IntMap konnte «','IntMap не смог найти «','IntMap no pudo ubicar «')+esc(String(a.place))+L('», so there is no point to read the layers at. Give coordinates, or name a place IntMap holds.','」を地図上に特定できなかったため、レイヤーを読む地点がありません。座標を指定するか、IntMap が持つ地名で言い直してください。','» verorten — kein Punkt, an dem die Ebenen gelesen werden könnten.','» — нет точки для чтения слоёв.','», así que no hay punto donde leer las capas.'))); }   /* ⚠⚠⚠ (#R802) A NAMED PLACE THAT DID NOT RESOLVE IS NOT 「the map centre」. Measured on this round's local build: `layerData {place:'Korean Peninsula'}` and `{place:'Amazon Basin'}` fell through to the camera centre and answered 「◈ map center — BWh · Hot desert」 — a reading of wherever the reader happened to be looking, handed back as an answer about the place they named. Falling through to the centre is right when NO place was named (#R119's 「here」 reading) and wrong the moment one was: it is the same sentence the layer half of this case says one line down about a named layer that resolved to nothing. */
          if(px==null&&a.lng!=null&&isFinite(+a.lng)){ px=+a.lng; py=+a.lat; }
          if(px==null&&K._herePoint&&isFinite(K._herePoint.lng)){ px=K._herePoint.lng; py=K._herePoint.lat; pname=K._herePoint.name||''; }
          if(px==null){ const c3=GE().camera.getCenter(); px=c3.lng; py=c3.lat; pname=L('map center','地図中心','Kartenmitte','центр карты','centro del mapa'); }
          const rows=(asked&&!ids.length)?[]:(await LY.sampleAt(px,py,(ids&&ids.length)?ids:null)); const vals=rows.filter(v=>v&&v.value!=null); const featLines=[];   /* (#R763) a row that was asked and could not answer carries `failed` and no value — 「訊けなかった」 is not a reading */   /* ⚠ (#R802) a NAMED layer that resolved to nothing is NOT widened back to 「all the active layers」: that answers a question nobody asked. */
          ((ids&&ids.length)?ids:LY.active()).forEach(id=>{ try{ const fs=LY.featuresIn(id,null); if(fs&&fs.length){ const nm2=(LY.state(id)||{}).label||id;
            const names=fs.slice(0,8).map(f=>{ const p2=f.properties||{}; const nm3=String(p2.name||((p2.mag!=null&&p2.place)?p2.place:'')||p2.title||p2.NAME||p2.callsign||p2.ident||p2.place||'').slice(0,40); return (p2.mag!=null&&nm3)?('M'+(+p2.mag).toFixed(1)+' '+nm3).slice(0,46):nm3; }).filter(Boolean);   /* (#R120) aircraft have a callsign, not a name; (#R121) quakes = M{mag} + place (their `title` already repeats the magnitude) */
            featLines.push(nm2+': '+fs.length+(names.length?(' — '+names.join(', ')+(fs.length>names.length?', …':'')):'')); } }catch(_){} });
          if(!vals.length&&!featLines.length){ const miss=(doors||[]).filter(x=>!x.d), mute=(doors||[]).filter(x=>x.d&&!x.d.read), off=(doors||[]).filter(x=>x.d&&x.d.read&&!x.d.on), nore=rows.filter(v=>v&&v.asked&&v.value==null&&!v.failed), blew=rows.filter(v=>v&&v.failed); const _dl=xs=>xs.map(x=>esc(x.d?x.d.label:x.q)).join(', '), _rl=xs=>xs.map(v=>esc(v.label||v.id)).join(', ');   /* ⚠ (#R802) FIVE DIFFERENT FACTS, FIVE DIFFERENT SENTENCES. The one sentence this case used to print told a reader with the layer already on to turn it on — the shape .agents/rules/one-pass-or-a-reason.md §2-1 calls 「the observer lied」, and Atlas rephrased and fired again seventeen times. ⚠ NONE OF THEM MOVES THE CAMERA: this capability is `read` in the CAPS table and must not change the map, so the fourth one STATES the repair and leaves the next step to Atlas. */
            if(miss.length) return R(false, warn(L('There is no layer called '+_dl(miss)+'. Name it as it appears in the layer panel, or ask for the layer list first.','「'+_dl(miss)+'」というレイヤーはありません。レイヤーパネルの表記で指定するか、先にレイヤー一覧を尋ねてください。','Es gibt keine Ebene namens '+_dl(miss)+'. Verwende die Bezeichnung aus dem Ebenen-Panel oder frage zuerst die Ebenenliste ab.','Слоя с именем '+_dl(miss)+' нет. Укажите название как в панели слоёв или сначала запросите список слоёв.','No existe ninguna capa llamada '+_dl(miss)+'. Usa el nombre del panel de capas o pide primero la lista de capas.')));   if(mute.length) return R(false, warn(L(_dl(mute)+': IntMap draws this layer but does not sample it at a point, so there is no value to read here. Ask for the features in view instead.',_dl(mute)+'：IntMap はこのレイヤーを描画しますが、地点の値としては提供していないため、ここで読み取れる値はありません。表示範囲内の地物を尋ねてください。',_dl(mute)+': IntMap zeichnet diese Ebene, tastet sie aber nicht punktweise ab — hier gibt es keinen Wert zu lesen.',_dl(mute)+': IntMap рисует этот слой, но не измеряет его в точке — значения здесь нет.',_dl(mute)+': IntMap dibuja esta capa pero no la muestrea en un punto, así que aquí no hay valor que leer.')));   if(off.length) return R(false, warn(L(_dl(off)+' can be read, but it is switched off, so nothing is loaded for it. Turn it on, then ask again.','「'+_dl(off)+'」は読み取り可能ですが、いまオフなのでデータが読み込まれていません。オンにしてからもう一度お尋ねください。',_dl(off)+' ist lesbar, aber ausgeschaltet — schalte sie ein und frage erneut.',_dl(off)+' читается, но слой выключен — включите его и спросите снова.',_dl(off)+' se puede leer, pero está apagada — actívala y vuelve a preguntar.')));
            if(nore.length) return R(false, warn(L(_rl(nore)+' was asked at '+esc(pname||(py.toFixed(3)+', '+px.toFixed(3)))+' and returned no value there. A raster layer only answers where its tiles are loaded, so if that point is off-screen or the map is zoomed out, move the map onto it first and ask again — this reading never moves the camera itself.','「'+_rl(nore)+'」に '+esc(pname||(py.toFixed(3)+', '+px.toFixed(3)))+' を問い合わせましたが、そこに値はありませんでした。ラスターのレイヤーはタイルが読み込まれている場所しか答えません。その地点が画面外、または縮尺が小さい場合は、先に地図をそこへ移動してからもう一度お尋ねください（この読み取り自体はカメラを動かしません）。',_rl(nore)+' wurde hier abgefragt und lieferte keinen Wert. Eine Rasterebene antwortet nur dort, wo ihre Kacheln geladen sind — bewege die Karte auf den Punkt und frage erneut.',_rl(nore)+' был опрошен здесь и не дал значения. Растровый слой отвечает только там, где загружены его тайлы — переместите карту на эту точку и спросите снова.',_rl(nore)+' fue consultada aquí y no devolvió valor. Una capa ráster solo responde donde sus teselas están cargadas — mueve el mapa sobre ese punto y vuelve a preguntar.')));   if(blew.length) return R(false, warn(L('Reading '+_rl(blew)+' failed at this point — the layer\'s own sampler threw. Try again in a moment.','「'+_rl(blew)+'」の読み取りに失敗しました（レイヤー側のサンプラが例外を返しました）。少し時間を置いてお試しください。','Das Lesen von '+_rl(blew)+' ist hier fehlgeschlagen — bitte gleich noch einmal versuchen.','Не удалось считать '+_rl(blew)+' в этой точке — повторите попытку.','La lectura de '+_rl(blew)+' falló en este punto — inténtalo de nuevo en un momento.')));
            return R(false, warn((LY.active().length?L('The layers that are on publish no readable value at this point.','現在オンのレイヤーは、この地点で読み取れる値を持っていません。','Die eingeschalteten Ebenen liefern an diesem Punkt keinen lesbaren Wert.','Включённые слои не дают читаемого значения в этой точке.','Las capas activas no dan ningún valor legible en este punto.'):L('No readable data on the active layers here. Turn a data layer on first.','ここで読み取れる表示中レイヤーのデータがありません。先にデータレイヤーをオンにしてください。','Keine lesbaren Layer-Daten hier.','Нет читаемых данных слоёв здесь.','Sin datos de capas legibles aquí.')   /* ⚠ (#R802) #R119's ORIGINAL SENTENCE, KEPT WORD FOR WORD — and now printed only on the ONE branch where it is true: no data layer is on at all, so 「turn a data layer on first」 asks for something the reader has not already done. Nine languages already carry this key (CONSTITUTION.md §0-3: narrowing what IntMap writes next is not licence to delete what a reader has); the four branches above are what used to be said in its place. */))); }
          let hh=note('◈ '+esc(pname||(py.toFixed(3)+', '+px.toFixed(3))));
          if(vals.length) hh+=note(vals.map(v=>'<b>'+esc(v.label)+'</b>: '+esc(String(v.value))).join('<br>'));   if(featLines.length) hh+=note(featLines.map(esc).join('<br>'));
          return R(true, hh); }
    },
  },
  {
    row: ['data.runways',               'runway',         'airports',                                                    'data',    'panel',   'panel.runway',           'panel',               'read',    'none',   'place',    ''],
    ui: { at: ['#ctx-menu'] },
    doc: [
      { in: 'tools-panels', at: 100, text: '{"type":"runway","place":str} (airport/runway search); ' },
    ],
    catalogueSilent: '2026-09-18',   /* ㉓'s ledger (#R802, measured that day): its `doc` does not yet name its own subject in both en and jp — delete this line when it does */
    chips: 'map.poi',   /* the map's on/off chip a completed run switches (js/atlas-console.js _ovlOf) */
    schema: () => ({ type: 'object', properties: { place: str() }, required: ['place'] }), /* `runway` */
    async run(a, dctx, K) { const geocode = K.geocode, GE = K.GE, esc = K.esc;
      { const ll=await geocode(a.place); if(ll){ try{ GE().camera.flyTo({center:[ll.lng,ll.lat],zoom:Math.max(GE().camera.getZoom(),7)}); }catch(_){} let ok=false; try{ if(window.RunwaySearch&&window.RunwaySearch.open){ window.RunwaySearch.open({lng:ll.lng,lat:ll.lat}); ok=true; } }catch(_){} return R(ok, ok?note(icon('plane')+' '+esc(ll.name||a.place||'')):warn('')); } return R(false, warn(esc(a.place||''))); }
    },
  },
  {
    row: ['data.wxModel',               'wxModel',        'weatherModel,forecastModel',                                  'data',    'wxModel', 'map.layer,map.layerOption',              'map,explanation',     'session', 'none',   '',         ''],
    ui: { at: ['.ec-model', '.wv-model'] },
    /* the layer id is resolved by `layerFor`, which also accepts the un-prefixed spelling */
    doc: [
      { in: 'layers', at: 70, text: '{"type":"wxModel","layer":"ec-temp"|"ec-precip"|"ec-wind"|"ec-gust"|"ec-cloud"|"ec-dew"|"ec-slp"|"ec-cape","model":"ecmwf_ifs"|"ncep_gfs013"|"dwd_icon"} = change WHICH FORECAST MODEL one weather layer reads. Each layer keeps its own model, so "compare GFS precipitation against the ECMWF pressure" is two calls on two layers. ECMWF IFS HRES is 9 km and 6 days; NOAA GFS is 13 km and 16 days; DWD ICON is 13 km and 5 days — say the horizon when it is why you chose one. NOT EVERY MODEL HAS EVERY FIELD: GFS 0.13 publishes no sea-level pressure, no CAPE and no dew point, and the call is REFUSED with a reason rather than emptying the map — do not promise a field a model does not carry. The map keeps showing the old model until the new one has actually painted, and the reply names the model and valid time that ARE on screen. Use for "気温をGFSで表示して", "switch the precipitation layer to ICON", "この降水量をヨーロッパモデルに". THIS CHOOSES WHICH FORECAST MODEL A LAYER READS — it does not say what the weather IS anywhere. For the observed and forecast weather AT ONE POINT (「その地点の天気」, "the forecast for a place") emit {"type":"weather","place":str}. ' },
    ],
    schema: () => ({ type: 'object', properties: { layer: str(), name: str(), model: one('ecmwf_ifs', 'ncep_gfs013', 'dwd_icon') }, anyOf: [{ required: ['layer', 'model'] }, { required: ['name', 'model'] }] }),
    async run(a, dctx, K) { const L = K.L;
      { const W=window.IntMapWeatherEC; if(!W||!W.setModel) return R(false,warn('')); const want=String(a.layer||a.name||'').trim(), mid=String(a.model||'').trim(); const cfg=W.layerFor(want)||W.layerFor('ec-'+want.replace(/^(dl-)?(ec-)?/,'')); if(!cfg) return R(false,warn(L('no such weather layer','その気象レイヤーはありません','keine solche Wetterebene','нет такого слоя погоды','no existe esa capa meteorológica'))); return W.setModel(cfg.id,mid).then(r=>R(!!(r&&r.ok), (r&&r.ok)?note(icon('cloud-rain')+' '+IntMapSafe.html((r.modelName||mid)+' · '+cfg.id+(r.validTime?(' · '+r.validTime):''))):warn(IntMapSafe.html((r&&r.code)||'')))); }
    },
  },
  {
    row: ['data.value',                 'value',          'stat,lookup',                                                 'data',    'none',    '',                       'explanation',         'read',    'none',   'country',  ''],
    ui: { at: ['#countries-feed .stat-row[data-ccn]'] },
    doc: [
      { in: 'country-statistics', at: 50, text: '{"type":"value","metric":KEY|"capital"|"currency"|"languages","country":str} = answer ONE country\'s ACTUAL stored figure/fact (use for "what is the population of X" / "capital of X"; omit "metric" for a full stat card of that country); ' },
      { in: 'metric-keys', at: undefined },   /* documented by the chunk's own text, not a fragment */
    ],
    schema: () => ({ type: 'object', properties: { country: str(), place: str(), name: str(), metric: str(), what: str() }, anyOf: [{ required: ['country'] }, { required: ['place'] }, { required: ['name'] }] }),
    async run(a, dctx, K) { const ensureData = K.ensureData, resolveCountry = K.resolveCountry, countryStats = K.countryStats, L = K.L, esc = K.esc, highlight = K.highlight, fitTo = K.fitTo, LA = K.LA, lx = K.lx, metSpec = K.metSpec, _fillMetric = K._fillMetric, fmtVal = K.fmtVal, METRICS = K.METRICS;
      { await ensureData(); const c=await resolveCountry(a.country||a.place||a.name);
          if(!c||!c.code||!countryStats[c.code]) return R(false, warn(L('Country not found','国が見つかりません','Land nicht gefunden','Страна не найдена','País no encontrado')+': '+esc(a.country||a.place||a.name||'')));
          const s=countryStats[c.code]; const mk=String(a.metric||a.what||'').trim();
          try{ highlight([c.code]); fitTo([c.code]); }catch(_){}
          const TXTF={capital:LA('Capital','首都','Hauptstadt','Столица','Capital'),currency:LA('Currency','通貨','Währung','Валюта','Moneda'),languages:LA('Languages','言語','Sprachen','Языки','Idiomas'),flag:LA('Flag','国旗','Flagge','Флаг','Bandera')};
          if(TXTF[mk]){ const v=s[mk]; return R(v!=null&&v!=='', '<div style="font-size:12.5px;line-height:1.6;"><b>'+esc(c.name)+'</b> — '+esc(lx(TXTF[mk]))+': <b>'+esc(v||'—')+'</b></div>'); }
          const _vs=metSpec(mk);   /* (#R740) XMET too — 「日本の平均寿命は？」 fell through to the stat card, which does not carry it */
          if(_vs){ try{ await _fillMetric(_vs.key); }catch(_){} const v=_vs.m.get(s); if(v==null||isNaN(v)) return R(false, warn(esc(c.name)+': '+L('no data for this metric','この指標のデータがありません','keine Daten für diese Kennzahl','нет данных по показателю','sin datos para esta métrica')));
            return R(true,'<div style="font-size:12.5px;line-height:1.6;"><b>'+esc(c.name)+'</b> — '+esc(lx(_vs.m.label))+': <b>'+esc(fmtVal(_vs.key,v))+'</b></div>'); }
          /* no / unknown metric → full compact stat card from everything we hold */
          let rowsH=''; for(const k in METRICS){ const v=METRICS[k].get(s); if(v==null||isNaN(v)) continue; rowsH+='<div style="display:flex;justify-content:space-between;gap:10px;"><span style="color:var(--text-muted);">'+esc(lx(METRICS[k].label))+'</span><b>'+esc(fmtVal(k,v))+'</b></div>'; }
          for(const k of ['capital','currency','languages']){ if(s[k]) rowsH+='<div style="display:flex;justify-content:space-between;gap:10px;"><span style="color:var(--text-muted);">'+esc(lx(TXTF[k]))+'</span><b>'+esc(s[k])+'</b></div>'; }
          return R(true,'<div style="font-weight:600;margin:2px 0 5px;">'+(s.flag?IntMapSafe.flag(s.flag)+' ':'')+esc(c.name)+'</div><div style="font-size:12px;line-height:1.7;">'+rowsH+'</div>'); }
    },
  },
  {
    row: ['data.compareStats',          'compareStats',   'compareCountries,statsCompare',                               'data',    'panel',   'panel.compare',          'panel',               'session', 'none',   'country',  ''],
    ui: { at: ['[data-cpact="compare"]'] },
    doc: [
      { in: 'country', at: 60, text: '{"type":"compareStats","countries":[str,… up to 10],"metrics"?:[str,…],"source"?:"wb"|"imf","view"?:"bar"|"timeseries"|"table","order"?:"added"|"desc"|"asc" (bar order; desc = largest first)} = side-by-side statistical comparison panel (~28 indicators; bar chart by default, switchable to overlaid time-series or a free rearrangeable table; use for "compare Japan and Korea", "日本とドイツを比較", "表で比較して"). When the user names SPECIFIC indicators (e.g. "compare the USA and China — GDP, defense and population"), pass them in "metrics" using these keys: gdp, gdppc, gdpppp, gdppcppp, growth, infl (inflation), unemp (unemployment), debt, cab (current account), pop (population), life (life expectancy), tfr (fertility), mil (military % GDP), milb (military spending $ — use for "defense"/"military"), co2, net (internet), urban, exp (exports), fdi, health, edu, rnd, renew, forest, hom (homicide), area, hdi, demi (democracy index). Omit "metrics" when no indicators are named (the defaults open).\n' },
    ],
    chips: 'panel.compare',   /* the map's on/off chip a completed run switches (js/atlas-console.js _ovlOf) */
    schema: () => ({ type: 'object', properties: { countries: loose(), country: str(), metrics: list(str()), source: one('wb', 'imf'), view: one('bar', 'bars', 'timeseries', 'ts', 'time-series', 'table', 'pivot'), mode: one('bar', 'bars', 'timeseries', 'ts', 'time-series', 'table', 'pivot'), order: one('added', 'desc', 'asc') }, anyOf: [{ required: ['countries'] }, { required: ['country'] }] }),
    async run(a, dctx, K) { const ensureData = K.ensureData, resolveCountry = K.resolveCountry, L = K.L, _cmpMetricKeys = K._cmpMetricKeys, esc = K.esc;
      { await ensureData(); await window.IntMapLazy.need('statsCompare');   /* (#R311) BEFORE _cmpMetricKeys — that resolver asks the panel for its real IND keys */
          const rawC=Array.isArray(a.countries)?a.countries:String(a.countries||a.country||'').split(/,|、|;| and | und | y | и |と| vs\.? |対/i).map(x=>x.trim()).filter(Boolean);
          const cds=[],missC=[]; for(const nm2 of rawC){ const c=await resolveCountry(nm2); if(c&&c.code){ if(cds.indexOf(c.code)<0) cds.push(c.code); } else missC.push(nm2); }
          if(!cds.length) return R(false, warn(L('Which countries should I compare?','どの国を比較しますか？','Welche Länder vergleichen?','Какие страны сравнить?','¿Qué países comparo?')));
          const viewM=({bar:'bar',bars:'bar',timeseries:'ts',ts:'ts','time-series':'ts',table:'table',pivot:'table'})[String(a.view||a.mode||'').toLowerCase()]||null;   /* (#R70) open straight into a view */
          /* (#R115) honour the REQUESTED indicators ("Compare … — GDP, defense and population" ignored them):
             resolve names/keys tolerantly (5 languages + synonyms) onto the panel's real IND keys. */
          const rawM=Array.isArray(a.metrics)?a.metrics.map(x=>String(x)):(a.metrics?[String(a.metrics)]:[]);
          const mkeys=[],missM=[];
          rawM.forEach(mm=>{ const mr=_cmpMetricKeys(mm); mr.keys.forEach(k=>{ if(mkeys.indexOf(k)<0) mkeys.push(k); }); mr.miss.forEach(x=>missM.push(x)); });
          const cmpCut=counted(cds,10);
          let okC=false; try{ if(window.IntMapStatsCompare&&window.IntMapStatsCompare.open){ window.IntMapStatsCompare.open(cmpCut.kept,mkeys.length?mkeys:null,(a.source==='imf'||a.source==='wb')?a.source:null,viewM,a.order||null);   /* (news-type-polish) the bar order — the same one button the reader has */ okC=true; } }catch(_){}
          /* (#R108/#R115) plain text, NO emoji in Atlas replies; name the indicators actually selected. */
          let mlbl=''; try{ if(okC&&mkeys.length&&window.IntMapStatsCompare.indLabel) mlbl=' — '+mkeys.map(k=>window.IntMapStatsCompare.indLabel(k)).join(', '); }catch(_){}
          const parts=[okC?note(L('Country comparison opened','国の比較を開きました','Ländervergleich geöffnet','Сравнение стран открыто','Comparación abierta')+' ('+Number(cmpCut.used)+')'+esc(mlbl)):warn('')];
          if(cmpCut.dropped) parts.push(warn(L('Only the first 10 countries are compared','比較は最大10か国です','Nur die ersten 10 Länder','Только первые 10 стран','Solo los primeros 10 países')+' — '+L(cmpCut.dropped+' left out: ',cmpCut.dropped+' か国を省きました: ')+esc(cmpCut.received>cmpCut.used?cds.slice(cmpCut.used).join(', '):'')));
          if(missC.length) parts.push(warn(L('Not found','見つからず','Nicht gefunden','Не найдено','No encontrado')+': '+esc(missC.join(', '))));
          if(missM.length) parts.push(warn(L('Not an available indicator','比較指標にない項目','Kein verfügbarer Indikator','Нет такого показателя','Indicador no disponible')+': '+esc(missM.join(', '))));
          return R(okC,markup`${parts}`,cmpCut.dropped?{ meta: { counted: { received: cmpCut.received, used: cmpCut.used, dropped: cmpCut.dropped }, userGoalSatisfied: false } }:undefined); }
    },
  },
  {
    row: ['data.exploreRelated',        'explore',        'findRelated,relatedMetrics',                                  'data',    'none',    '',                       'explanation',         'read',    'none',   'metric',   ''],
    ui: { none: '2026-11-16' },
    doc: [
      { in: 'data.exploreRelated', text: 'RELATED-INDICATOR DISCOVERY: {"type":"explore","metric":KEY,"n"?:int} — computes which other indicators statistically move with the given one across all countries (Spearman + Pearson on the real data, sample sizes, biggest exception country) and presents them WITHOUT causal claims (use for "少子化と関連する指標を探して", "what correlates with democracy?"). Combine with mapMetric/scoreMap freely.\n' },
      { in: 'metric-keys', at: undefined },   /* documented by the chunk's own text, not a fragment */
    ],
    schema: () => ({ type: 'object', properties: { metric: str(), target: str(), key: str(), name: str(), n: int(1, 40) }, anyOf: [{ required: ['metric'] }, { required: ['target'] }, { required: ['key'] }, { required: ['name'] }] }), /* `explore` */
    async run(a, dctx, K) { const ensureData = K.ensureData, metSpec = K.metSpec, unknownMetric = K.unknownMetric, _fillMetric = K._fillMetric, countryStats = K.countryStats, isRankableCountry = K.isRankableCountry, L = K.L, METRICS = K.METRICS, XMET = K.XMET, _pearson = K._pearson, _ranks = K._ranks, lx = K.lx, nm = K.nm;
      { /* (#R75) vision §10 — which indicators MOVE WITH a
          target metric, computed on the real country data (Pearson + Spearman), reported without causal claims. */
          const metric=a.metric||a.target||a.key||a.name, sp=metSpec(metric);
          if(!sp) return unknownMetric(metric);
          await ensureData();
          await _fillMetric(sp.key); await _fillMetric('lifeExp'); await _fillMetric('internet'); await _fillMetric('tfr');   /* lazy fields → WB bulk (sequential — WB throttles bursts) */
          const tv={}; for(const cd in countryStats){ const s=countryStats[cd]; if(!isRankableCountry(s)) continue; let v=sp.m.get(s); if(v==null||isNaN(v)) continue; if(sp.m.log&&v<=0) continue; tv[cd]=sp.m.log?Math.log(v):v; }
          if(Object.keys(tv).length<25) return R(false, warn(L('Not enough data for this metric','この指標はデータ不足です','Zu wenig Daten','Недостаточно данных','Datos insuficientes')));
          const ALL=Object.assign({},METRICS,XMET); const out=[];
          for(const k in ALL){ if(k===sp.key) continue; const m2=ALL[k]; const xs=[],ys=[],cds=[];
            for(const cd in tv){ const s=countryStats[cd]; let v=m2.get(s); if(v==null||isNaN(v)) continue; if(m2.log&&v<=0) continue; xs.push(m2.log?Math.log(v):v); ys.push(tv[cd]); cds.push(cd); }
            if(xs.length<25) continue;
            const r=_pearson(xs,ys); const rho=_pearson(_ranks(xs),_ranks(ys)); if(r==null||rho==null) continue;
            /* biggest outlier = country least explained by the linear fit (vision §10: 反証となる事例) */
            let mx2=0,mi=-1; const mxv=xs.reduce((s2,v)=>s2+v,0)/xs.length, myv=ys.reduce((s2,v)=>s2+v,0)/ys.length;
            const sdx=Math.sqrt(xs.reduce((s2,v)=>s2+(v-mxv)*(v-mxv),0)/xs.length)||1, sdy=Math.sqrt(ys.reduce((s2,v)=>s2+(v-myv)*(v-myv),0)/ys.length)||1;
            for(let i2=0;i2<xs.length;i2++){ const e=Math.abs(((ys[i2]-myv)/sdy)-r*((xs[i2]-mxv)/sdx)); if(e>mx2){ mx2=e; mi=i2; } }
            out.push({k,label:lx(m2.label),r,rho,n:xs.length,outlier:mi>=0?nm(countryStats[cds[mi]]):null}); }
          if(!out.length) return R(false, warn(L('No overlapping data to correlate','相関を計算できる重複データがありません','Keine überlappenden Daten','Нет пересекающихся данных','Sin datos superpuestos')));
          out.sort((x,y)=>Math.abs(y.rho)-Math.abs(x.rho));
          const top=out.slice(0,Math.max(3,Math.min(8,(+a.n||5))));
          const heading=markup`<div style="font-weight:600;margin:2px 0 5px;">${icon('link')} ${lx(sp.m.label)} — ${L('related indicators (all countries)','関連する指標（全カ国データ）','verwandte Indikatoren','связанные показатели','indicadores relacionados')}</div>`;
          const cards=top.map(t2=>{ const dir=t2.rho>0?'↗':'↘'; const st=Math.abs(t2.rho)>=0.7?L('strong','強い','stark','сильная','fuerte'):Math.abs(t2.rho)>=0.4?L('moderate','中程度','mittel','умеренная','moderada'):L('weak','弱い','schwach','слабая','débil');
            const exception=t2.outlier?' · '+L('biggest exception','最大の例外','größte Ausnahme','главное исключение','mayor excepción')+': '+t2.outlier:'';
            return markup`<div style="display:flex;gap:8px;align-items:baseline;padding:3px 0;border-top:1px solid rgba(128,128,128,0.12);font-size:12px;"><span style="flex:0 0 auto;font-weight:700;">${dir}</span><span style="flex:1;min-width:0;">${t2.label}<br><span style="font-size:10.5px;color:var(--text-muted);">ρ=${t2.rho.toFixed(2)} · r=${t2.r.toFixed(2)} · n=${t2.n}${exception}</span></span><span style="flex:0 0 auto;font-size:10.5px;color:var(--text-muted);">${st}</span></div>`; });
          const caveat=L('ρ = Spearman rank correlation, r = Pearson (log scale where the metric is log-distributed). Correlation is NOT causation — third factors (income, region) can drive both sides; the listed exception countries are good places to test any explanation.','ρ=スピアマン順位相関、r=ピアソン（対数分布の指標は対数変換）。相関は因果ではありません — 所得や地域など第三の要因が両方を動かしている可能性があります。「最大の例外」の国は説明を検証する良い材料です。','ρ=Spearman, r=Pearson (log wo markiert). Korrelation ist keine Kausalität.','ρ=Спирмен, r=Пирсон (лог. где отмечено). Корреляция — не причинность.','ρ=Spearman, r=Pearson (log donde corresponde). Correlación no es causalidad.');
          return R(true, note(markup`${heading}${cards}<div style="font-size:10px;color:var(--text-muted);margin-top:6px;line-height:1.5;">${caveat}</div>`)); }
    },
  },
  /* (#R395) THE VOLCANO SUBSYSTEM WAS RUNNABLE AND UNREACHABLE. js/beta-overlays.js has
     registered volcano.* kernel commands since #R353, and the registry had no row for any of
     them — so a reader could press the buttons and Atlas could not, which is precisely the
     five-disagreeing-lists failure this file exists to end. `data.layerValues` already answers
     «how many volcanoes are on screen» and these two do not overlap it: one opens the record for
     a NAMED volcano, the other narrows the catalog to a question.
     ⚠ THESE ROWS SIT ABOVE `dialog.answer` ON PURPOSE — tests/geo-navigation-checks.test.mjs #R347 ㉒ reads the `lazy`
     column with a regex that only matches rows ending in a comma, and the last row has none, so
     a row appended after it would never have its lazy module checked. */
  {
    row: ['data.volcano',               'volcano',        'volcanoCard,volcanoInfo',                                     'data',    'panel',   'panel.volcano',          'panel',               'session', 'none',   'text',     'volcanoIntel'],
    ui: { at: ['.volc-filter[data-vfilter]', '.volc-mode[data-vmode]'] },
    /* ══ (#R395) THE VOLCANO PAIR ══════════════════════════════════════════════════════════════
       One opens the record for a NAMED volcano — the case refuses with «name a volcano» when it
       has none. The other changes WHICH volcanoes are drawn, and refuses when told nothing to
       change: a colour mode, a filter flag, or the map's year. */
    doc: [
      { in: 'volcanoes', at: 10, text: '{"type":"volcano","name":EXACT_OR_PARTIAL_VOLCANO_NAME} = open that volcano’s intelligence card AND answer from its record — current level with the agency that published it, last eruption, largest recorded VEI, number of eruptions on record, type, country, elevation. Use for 「桜島の警戒レベルは？」「富士山について」, "tell me about Kilauea", "what is Etna doing". NAME ONE VOLCANO; this is not a search over all of them. ' },
    ],
    schema: () => ({ type: 'object', properties: { name: str(), text: str(), query: str(), place: str() }, anyOf: [{ required: ['name'] }, { required: ['text'] }, { required: ['query'] }, { required: ['place'] }] }),
    /* the same case as `volcanoFilter` — this spelling fell through to it in the dispatch switch */
    run: volcanoFilterRun,
  },
  /* (#R567) THE WORLD HERITAGE PAIR, and it is the volcano pair's shape for the volcano pair's
     reason: one opens the record for a NAMED property, the other narrows which properties are
     drawn. Column 10 is empty because the layer is not lazy — it lives in js/beta-overlays.js,
     which is eager, so both commands exist from boot rather than after a download. */
  {
    row: ['data.heritage',              'heritage',       'worldHeritage,heritageInfo',                                  'data',    'panel',   'panel.heritage',         'panel',               'session', 'none',   'text',     ''],
    ui: { at: ['[data-whscat]', '[data-whsdanger]'] },
    /* (#R567) THE WORLD HERITAGE PAIR. One opens the record for a NAMED property — the case
       refuses with «name a World Heritage site» when it has none. The other changes WHICH
       properties are drawn: `categories` NAMES THE ONES TO KEEP (the vocabulary is UNESCO's own
       and travels in the data file, so it is not enumerated here), `danger` narrows to the List
       in Danger, `clear` drops every narrowing. */
    doc: [
      { in: 'world-heritage', at: 10, text: '{"type":"heritage","name":EXACT_OR_PARTIAL_NAME} = fly to that property, open its card and answer from the List — category, states parties, year inscribed, criteria, danger status, and how many component parts it is drawn as. Use for 「アンコール・ワットは世界遺産？」「白川郷を見せて」, "show me Angkor", "tell me about the Bamiyan valley". NAME ONE PROPERTY; this is not a search over all of them. ' },
    ],
    schema: () => ({ type: 'object', properties: { name: str(), text: str(), query: str(), place: str(), id: int() }, anyOf: [{ required: ['name'] }, { required: ['text'] }, { required: ['query'] }, { required: ['place'] }, { required: ['id'] }] }),
    /* the same case as `heritageFilter` — this spelling fell through to it in the dispatch switch */
    run: heritageFilterRun,
  },
  /* ⚠⚠ (#R783) AND COLUMN 9 IS EMPTY HERE FOR THE SAME REASON, ONE SPELLING DOWN. It said
     'point', and `hasTarget('point')` reads `lng`+`lat`; this case reads `a.lon`
     (js/atlas-controls.js), its schema requires `lat`+`lon` (js/atlas-schemas.js) and the
     catalogue shows the reader-facing shape as `"lon"` (js/atlas-catalog-text.js) — so the
     coordinate every other reader of this capability calls `lon` was the one the target gate
     could not see, and a call carrying exactly what the schema demanded answered `needs_input`
     asking for the coordinate it had just been given. ⚠ THE SPELLING CONVERGES ON THE CASE,
     NOT ON THE GATE: teaching `hasTarget('point')` to accept `lon` would let a lat/lon call
     past the gate into the nine other point capabilities whose cases read `a.lng` only — the
     false refusal would move one level down instead of going away. With the column empty the
     gate is `required:['lat','lon']`, and the case still names its own refusal 「中心となる
     座標を指定してください」 rather than quietly taking the map centre (#R302). */
  /* (developer-embed) `openData`. `read` and `none`: it reads one file the build wrote beside the page and changes
     nothing on the map. Both arguments are optional — with neither it answers the whole offer. */
  {
    row: ['data.openData',              'openData',       'dataCatalog,openDataCatalog,downloadData,dataLicence',       'data',    'none',    '',                       'explanation',         'read',    'none',   '',         ''],
    ui: { at: ['#open-data'] },
    doc: [
      { in: 'tools-panels', at: 174, text: '{"type":"openData","dataset"?:str,"country"?:str} = THE OPEN DATA IntMap OFFERS FOR REUSE: the datasets the map is built from that a person may download and reuse, each with its download address, its licence AS ITS SOURCE STATES IT, what that licence requires (credit, share-alike, non-commercial) and the credit line to show — and the datasets IntMap does NOT offer, with the reason (no licence stated, or terms not known to permit redistribution). "dataset" narrows to the datasets whose name, credit or publisher contain the words; "country" (a name or ISO code) answers that country\'s file instead: which datasets say something about it and the terms of each. The answer also gives the developer page (the embed API and these files). Use for 「このデータをダウンロードできる？」「国境データのライセンスは？」「日本のデータを JSON で欲しい」「オープンデータはある？」, "can I download this data", "what licence is the country data under", "is there an API"; ' },
    ],
    schema: () => ({ type: 'object', properties: { dataset: str(), country: str() } }),
    async run(a, dctx, K) { const L = K.L, esc = K.esc, resolveCountrySync = K.resolveCountrySync;
      const ans = await openDataAnswer(a, { L, esc, resolveCountrySync });
      return R(ans.ok, markup`${ans.html}`, { meta: ans.meta });
    },
  },
  {
    row: ['data.radiationNear',        'radiationNear',  'measuringStations,doseNear',                                  'data',    'none',    '',                       'explanation',         'read',    'none',   '',         'radiationLayer'],
    ui: { none: '2026-11-16' },
    doc: [
      { in: 'measured-radiation', at: 20, text: '{"type":"radiationNear","lat":num,"lon":num,"km"?:num} = the monitoring stations around a point and what each of them is reading right now, nearest first — this is the join that makes 「原発 → 実測線量 → 風 → 拡散シミュレーション」 one chain: ask it for the readings around a plant before or after modelling a plume from it. It needs a REAL coordinate; resolve the place name first (highlight/compose already do that) rather than guessing one. THIS IS NOT THE PLUME SIMULATION. {"type":"sim","kind":"radiation",…} MODELS where material would travel under the wind; these two report what was MEASURED. Never answer a question about a real reading with the model, and never present the model’s output as a measurement. 50–200 nSv/h IS ORDINARY NATURAL BACKGROUND almost everywhere on earth — soil composition alone moves it by a factor of two — so do not describe a station in that band as elevated. The steps above it are the levels at which the networks THEMSELVES raise an alert. MOST NETWORKS PUBLISH NON-VALIDATED DATA, AND WEATHER MOVES THESE NUMBERS: BfS states that rain washing radon daughters out of the air and onto the ground raises a station by up to a FACTOR OF THREE for a few hours, and a failing instrument or ongoing calibration does the same. So a single elevated station — or even several nearby, since they share the weather — is not by itself evidence of a release. Say that when you report one, and check whether it is raining there before you call it anything else. VALUES ARE NOT COMPARABLE ACROSS A CALIBRATION CHANGE: BfS recomputed its whole network on 2025-07-01 and its readings rose 14–25% with no change in the radiation, so a German series that straddles that date has a step in it that is an artefact. A COUNTRY WITH NO DOTS IS A GAP IN OPEN-LICENSED COVERAGE, NOT A COUNTRY WITH NO RADIATION AND NOT A COUNTRY WITH NO MONITORING — the layer legend lists which networks answered, and 「no station within N km」 is a fact about the roster, never about safety. Europe in particular is thin here: the EU’s own EURDEP aggregate cannot be carried, because its data stays under each provider’s copyright and its only value-returning public endpoint is down.\n' },
    ],
    schema: () => ({ type: 'object', properties: { lat: num(-90, 90), lon: num(-180, 180), km: num(1, 1000) }, required: ['lat', 'lon'] }),
    /* the same case as `radiationNear` — shared with a spelling that fell through to it */
    run: radiationNearRun,
  },
  {
    row: ['data.companySites',          'companySites',   'companyFootprint,whoIsHere,companiesHere,industryMap',       'data',    'companySites', 'map.companySites',  'map,panel,explanation','session', 'none',   '',         'companyFootprint'],
    commands: ['company.footprint'],
    ui: { at: ['#btn-co-footprint'] },
    /* (ux-next) the company atlas read from the land: every published site of every company IntMap carries
       (data/companies/footprint.json, js/company-footprint.js). `query` counts without drawing; `show` (the default)
       also draws them and opens the card; `hide` takes them down. Never moves the camera. */
    doc: [
      { in: 'tools-panels', at: 345, text: 'COMPANY SITES (企業の拠点・企業の地図): {"type":"companySites","action"?:"show"|"query"|"hide","country"?:str,"groups"?:["hq"|"office"|"factory"|"rnd"|"logistics"|"other"],"sectors"?:[str],"inView"?:bool,"limit"?:int} = which of the companies in IntMap’s company atlas have published sites in a country (or in the part of the world on screen, inView:true), counted by company, by kind of site and by type (factory, refinery, power plant, data centre, mine…). action "show" (default) also draws every company’s sites on the map with a card listing the companies in view; "query" only counts; "hide" removes them. Use for 「日本に工場を持つ企業は？」「この地域にどの企業の拠点がある？」「半導体企業の拠点を地図に」, "which companies have factories in Mexico", "who operates here", "map every company’s refineries". Sectors are the company atlas keys (tech, semi, auto, energy, pharma…). Only the companies IntMap carries and only the sites their sources publish — say so; absence here is not absence on the ground. For ONE company’s profile and sites, open it by its name instead.\n' },
    ],
    schema: () => ({ type: 'object', properties: { action: one('show', 'query', 'hide'), country: str(), groups: list(one('hq', 'office', 'factory', 'rnd', 'logistics', 'other')), sectors: list(str()), inView: { type: 'boolean' }, limit: int(1, 50) } }),
    async run(a, dctx, K) { const L = K.L, esc = K.esc, GE = K.GE, ensureData = K.ensureData, resolveCountry = K.resolveCountry;
      const act = a.action || 'show', lim = a.limit || 12;
      const ok = await window.IntMapLazy.need('companyFootprint'); const F = ok && window.IntMapCompanyFootprint;
      if (!F) {
        const failure = window.IntMapLazy.downloadFailure?.('companyFootprint');
        return R(false, warn(L('The company atlas is not available', '企業アトラスを利用できません')), { meta: {
          code: 'MODULE_UNAVAILABLE', category: 'capability', retryable: !!failure, ...(failure || {}), produced: [], userGoalSatisfied: false
        } });
      }
      if (act === 'hide') { F.close(); return R(true, note('✓ ' + esc(L('Company sites removed from the map', '企業の拠点を地図から外しました')))); }
      let cc = null, cname = '';
      if (a.country) { try { await ensureData(); } catch (_) { } const c = await resolveCountry(a.country);
        if (!c || !c.code) return R(false, warn(L('Country not found', '国が見つかりません') + ': ' + esc(a.country)), { meta: { code: 'NOT_FOUND', category: 'input', retryable: false, semanticTarget: a.country, produced: [], userGoalSatisfied: false } });
        cc = String(c.code).toUpperCase(); cname = c.name || cc; }
      let box = null; if (a.inView) { try { const b = GE().camera.getBounds(); box = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]; } catch (_) { } }
      const groups = Array.isArray(a.groups) && a.groups.length ? a.groups : null, sectors = Array.isArray(a.sectors) && a.sectors.length ? a.sectors : null;
      /* A FILTER VALUE THE ATLAS DOES NOT HAVE IS A REFUSAL THAT NAMES WHAT IT DOES HAVE, NOT AN EMPTY ANSWER. Measured in production 2026-11-20 on 「半導体メーカーの工場」: sectors:["semiconductor"] returned «0 companies · 0 sites», the same words as «this world holds none» — the key is `semi`, which holds 24 companies and 134 sites. The vocabulary is read from the rows themselves (nothing is listed here), so a sector added to the atlas is accepted the day it is added. */
      const unavailable = () => R(false, warn(L('The company sites could not be loaded', '企業の拠点を読み込めませんでした')), { meta: { code: 'UPSTREAM_UNAVAILABLE', category: 'evidence', retryable: true, produced: [], userGoalSatisfied: false } });
      if (sectors || groups) { let all; try { all = await F.rows(dctx?.signal); } catch (_) { return unavailable(); } const rs = all && Array.isArray(all.rows) ? all.rows : null;
        if (rs) { const vocab = (k) => [...new Set(rs.map((r) => r[k]).filter(Boolean))].sort();
          const bad = [['sectors', 'sec', sectors], ['groups', 'group', groups]].map(([arg, col, want]) => { if (!want) return null; const have = vocab(col); const miss = want.filter((w) => have.indexOf(String(w)) < 0); return miss.length ? { arg, miss, have } : null; }).find(Boolean);
          if (bad) return R(false, warn(esc(L('Unknown ' + bad.arg + ': ' + bad.miss.join(', ') + '. The company atlas uses: ' + bad.have.join(', ') + '.', '未知の ' + bad.arg + ': ' + bad.miss.join('、') + '。企業アトラスが使う値: ' + bad.have.join('、') + '。'))), { meta: { code: 'INVALID_INPUT', category: 'input', retryable: false, semanticTarget: bad.miss.join(','), produced: [], userGoalSatisfied: false, validValues: { [bad.arg]: bad.have } } }); } }
      let q = null; try { q = await F.query({ cc, groups, sectors, box, limit: lim }, dctx?.signal); } catch (_) { q = null; }
      if (!q) return unavailable();
      if (act === 'show') { try { await F.open({ groups, sectors }, dctx?.signal); } catch (_) { } }
      const where = cname || (box ? L('the current view', '現在の表示範囲') : L('the world', '世界'));
      const nCo = q.totalCompanies, more = q.companies.length < nCo;
      let html = '<div style="font-weight:600;margin:2px 0 4px;">' + esc(where) + ' — ' + esc(L(q.sites + ' published sites of ' + nCo + ' companies', nCo + ' 社・公表された拠点 ' + q.sites + ' か所')) + '</div>';
      if (q.companies.length) html += '<ol style="margin:4px 0 6px 18px;padding:0;font-size:12px;line-height:1.5;">' + q.companies.map((c) => '<li>' + esc(c.name) + ' <span style="color:var(--text-muted)">' + esc(String(c.sites)) + '</span></li>').join('') + '</ol>' + (more ? '<div style="font-size:11px;color:var(--text-muted);">' + esc(L('…the ' + lim + ' with the most sites', '…拠点の多い上位 ' + lim + ' 社')) + '</div>' : '');
      html += '<div style="font-size:11px;color:var(--text-muted);">' + esc(L('Only the ' + q.of.companies + ' companies in IntMap’s company atlas, and only the sites their sources publish (profiles of ' + q.generatedAt + ').', 'IntMap の企業アトラスにある ' + q.of.companies + ' 社について、出典が公表している拠点だけです（プロフィール ' + q.generatedAt + ' 時点）。')) + '</div>';
      return R(true, html, { meta: { code: q.sites ? 'OK' : 'NO_RESULTS', category: q.sites ? 'ok' : 'evidence', retryable: false, semanticTarget: cc || (box ? 'view' : 'world'), produced: act === 'show' ? ['map', 'panel', 'explanation'] : ['explanation'], userGoalSatisfied: true,
        companySites: { country: cc, sites: q.sites, totalCompanies: nCo, groups: q.groups, types: q.types, countries: q.countries, companies: q.companies, of: q.of, asOf: q.generatedAt } } }); },
  },
  {
    row: ['data.companyTies',           'companyTies',    'companiesBetweenCountries,foreignCompanies,companiesAbroad,corporatePresence,whoseCompanies', 'data', 'paint', 'map.companyTies', 'map,explanation', 'session', 'none', 'country?', 'companyTies'],
    commands: ['company.ties'],
    ui: { at: ['.cfp-ties'] },
    /* (wave4-companies) the company atlas read by country PAIR: the country a company is headquartered in against the
       country each of its published sites stands in (js/company-ties.js over data/companies/footprint.json). With a
       country: «in» = whose companies operate there, «out» = where its companies operate; without one, every pair.
       It always draws (shaded partners + great-circle lines, claimed under 'map.companyTies', so the 'paint' verdict
       asks the renderer); "hide" takes it down. Never moves the camera. */
    doc: [
      { in: 'tools-panels', at: 920, text: 'COMPANIES BETWEEN COUNTRIES (企業でつながる国・外国企業・海外進出): {"type":"companyTies","action"?:"show"|"hide","country"?:str,"direction"?:"in"|"out","groups"?:["hq"|"office"|"factory"|"rnd"|"logistics"|"other"],"sectors"?:[str],"top"?:int} = reads the company atlas by country pair — a company counts for the country of its headquarters, a site for the country it stands in. With country and direction "in" (default): whose companies have published sites there, by home country, and what share of the sites there belong to companies headquartered elsewhere; direction "out": where the companies headquartered there have sites abroad, by host country, and what share of their sites are abroad. Without country: every cross-border pair, ranked by the number of companies joining them. Always draws the partner countries shaded and a line from home to host for each pair, with a card; "hide" removes them. groups narrows to kinds of site (factories only: ["factory"]); sectors are the company atlas keys (tech, semi, auto, energy, pharma…). Use for 「メキシコに工場を持つ外国企業はどこの国の会社？」「日本企業はどの国に進出している？」「ドイツの企業の海外拠点」「企業でつながる国を地図に」, "whose companies operate in Vietnam", "where do Korean companies have factories abroad", "the corporate links between countries". Only the companies IntMap carries and only the sites their sources publish — not investment statistics; say so. top lists only the first N partners/pairs (the counts and shares stay those of the whole reading, and the answer says how many there were) — omit it for the whole list. For the sites inside one country regardless of origin use companySites.\n' },
    ],
    schema: () => ({ type: 'object', properties: { action: one('show', 'hide'), country: str(), direction: one('in', 'out'), groups: list(one('hq', 'office', 'factory', 'rnd', 'logistics', 'other')), sectors: list(str()), top: int(1, 1000) } }),
    async run(a, dctx, K) { const L = K.L, esc = K.esc, ensureData = K.ensureData, resolveCountry = K.resolveCountry, nm = K.nm, countryStats = K.countryStats;
      const ok = await window.IntMapLazy.need('companyTies'); const T = ok && window.IntMapCompanyTies;
      if (!T) return R(false, warn(L('The company atlas is not available', '企業アトラスを利用できません')), { meta: { code: 'MODULE_UNAVAILABLE', category: 'capability', retryable: false, produced: [], userGoalSatisfied: false } });
      if (a.action === 'hide') { T.close(); return R(true, note('✓ ' + esc(L('Companies between countries removed from the map', '企業でつながる国を地図から外しました')))); }
      let cc = null, cname = '';
      if (a.country) { try { await ensureData(); } catch (_) { } const c = await resolveCountry(a.country);
        if (!c || !c.code) return R(false, warn(L('Country not found', '国が見つかりません') + ': ' + esc(a.country)), { meta: { code: 'NOT_FOUND', category: 'input', retryable: false, semanticTarget: a.country, produced: [], userGoalSatisfied: false } });
        cc = String(c.code).toUpperCase(); cname = c.name || cc; }
      const dir = a.direction === 'out' ? 'out' : 'in';
      const groups = Array.isArray(a.groups) && a.groups.length ? a.groups : null, sectors = Array.isArray(a.sectors) && a.sectors.length ? a.sectors : null;
      let q = null; try { q = await T.query({ country: cc, direction: dir, groups, sectors, top: a.top }); } catch (_) { q = null; }
      if (!q) return R(false, warn(L('The company sites could not be loaded', '企業の拠点を読み込めませんでした')), { meta: { code: 'UPSTREAM_UNAVAILABLE', category: 'evidence', retryable: true, produced: [], userGoalSatisfied: false } });
      try { await T.open({ country: cc, direction: dir, groups, sectors }); } catch (_) { }
      const name = (k) => { try { const s = countryStats && countryStats[k]; return (s && nm(s)) || k; } catch (_) { return k; } };
      const li = (label, n, sites) => '<li>' + esc(label) + ' <span style="color:var(--text-muted)">' + esc(L(n + ' companies · ' + sites + ' sites', n + ' 社 · ' + sites + ' か所')) + '</span></li>';
      let html, facts, hits;
      /* the headline is the card's own sentence (company-ties summaryText): a reading of nothing says so instead of
         «0 of 0 (null%)», and the two readers cannot word one reading two ways. Counts are of the WHOLE reading — `top`
         only cuts the list, and `listed` says how much of it is shown. */
      const head = '<div style="font-weight:600;margin:2px 0 4px;">' + esc(T.summary(q, L, () => cname)) + '</div>';
      const more = q.listed && q.listed.shown < q.listed.of ? '<div style="font-size:11px;color:var(--text-muted);">' + esc(L('The first ' + q.listed.shown + ' of ' + q.listed.of + ' are listed.', q.listed.of + ' 件のうち最初の ' + q.listed.shown + ' 件を挙げています。')) + '</div>' : '';
      if (q.kind === 'country') {
        hits = q.cross.sites;
        html = head;
        if (q.partners.length) html += '<ol style="margin:4px 0 6px 18px;padding:0;font-size:12px;line-height:1.5;">' + q.partners.map((p) => li(name(p.cc) + ' (' + p.companies.slice(0, 3).map((c) => c.name).join(', ') + (p.nCompanies > 3 ? ', …' : '') + ')', p.nCompanies, p.sites)).join('') + '</ol>';
        html += more;
        facts = { country: cc, direction: dir, listed: q.listed, sites: q.sites, companies: q.companies, domestic: q.domestic, cross: q.cross,
          partners: q.partners.map((p) => ({ cc: p.cc, companies: p.nCompanies, sites: p.sites, groups: p.groups, names: p.companies.map((c) => ({ id: c.id, name: c.name, sites: c.sites })) })) };
      } else {
        hits = q.listed ? q.listed.of : q.pairs.length;
        html = head;
        if (q.pairs.length) html += '<ol style="margin:4px 0 6px 18px;padding:0;font-size:12px;line-height:1.5;">' + q.pairs.map((p) => li(name(p.from) + ' → ' + name(p.to), p.nCompanies, p.sites)).join('') + '</ol>';
        html += more;
        facts = { country: null, listed: q.listed, sites: q.sites, cross: q.cross, pairs: q.pairs.map((p) => ({ from: p.from, to: p.to, companies: p.nCompanies, sites: p.sites })) };
      }
      html += '<div style="font-size:11px;color:var(--text-muted);">' + esc(L('Only the ' + q.of.companies + ' companies in IntMap’s company atlas and the sites their sources publish (profiles of ' + q.of.generatedAt + ') — not investment statistics.', 'IntMap の企業アトラスにある ' + q.of.companies + ' 社について、出典が公表している拠点だけです（プロフィール ' + q.of.generatedAt + ' 時点）。投資統計ではありません。')) + '</div>';
      return R(true, html, { meta: { code: hits ? 'OK' : 'NO_RESULTS', category: hits ? 'ok' : 'evidence', retryable: false, semanticTarget: cc || 'world', produced: ['map', 'explanation'], userGoalSatisfied: true,
        companyTies: Object.assign(facts, { of: q.of, asOf: q.of.generatedAt }) } }); },
  },
  {
    row: ['data.studio',                'dataStudio',     'tableToMap,mapMyTable,tableStudio,spreadsheetMap',            'data',    'dataStudio', 'map.dataStudio',     'map,panel',           'session', 'none',   '',         '',           'external'],
    ui: { at: ['.lst-toolrow[data-act="tool.dataStudio"]'] },
    /* (data-studio) THE READER'S OWN TABLE ON THE MAP — js/data-studio.js through its published controller. The table is read by the
       map's file door (CSV / TSV / Excel / pasted; an Atlas attachment by name), its place column is recognised by the values
       (js/table-bind.js: ISO codes, country names in every language the platform names regions in, GeoNames city names — an
       ambiguous name is reported, never guessed), countries are joined by key with the GIS layer's `join` and cities become
       points, one column is coloured by the map's classifier, and the result is a dataset for gis ops and a link (map state
       `ds`) that carries the table with no server. action:
         open    show the panel; with attachment (a file attached in this conversation) load that table into it
         bind    bind the table to places: column, kind (iso3 | iso2 | numeric | country | city; omitted = what the column's
                 cells were measured to be), within (a country column that narrows a city name)
         style   colour by field: mode categorical | graduated, method quantile | equal, classes
         link    the published link and its length      status   what the studio holds      clear   take the table off the map
       Column 11 'external' — the result carries the reader's table (its column names and unresolved cells): words a third party
       wrote. Every result that changes the map states want, read by the dataStudio observer AFTER the call. */
    doc: [
      { in: 'spatial-analysis', at: 30, text: '{"type":"dataStudio","action"?:"open"|"bind"|"style"|"link"|"status"|"clear","attachment"?:str,"column"?:str,"kind"?:"iso3"|"iso2"|"numeric"|"country"|"city","within"?:str,"field"?:str,"mode"?:"categorical"|"graduated","method"?:"quantile"|"equal","classes"?:int} = DATA STUDIO — THE READER\'S OWN TABLE ON THE MAP (データスタジオ・表を地図に・国別の塗り分け・都市別の塗り分け). For a spreadsheet or CSV that has NO coordinates but names places in a column — country names in any language, ISO 3166 alpha-2/alpha-3/numeric codes, or city names: open (with "attachment" = the name of a CSV/TSV/Excel file attached in this conversation, to load it) recognises the place column from its values and binds the rows; bind re-binds by a column you name; style colours the map by a column (graduated quantile/equal or categories) with a legend; link returns a share link that carries the table itself (nothing is stored on a server). Countries are joined to the Natural Earth outlines, cities become GeoNames points; an ambiguous city name is left unplaced unless a country column narrows it — status lists the unresolved rows. The bound table is a dataset: its id (status → datasetId) is an input of {"type":"gis"} (filter, aggregate, zonal …). Use for 「この表を国別に塗り分けて」「添付した Excel を地図に」「都市名の列で地図にして」「この地図をリンクで共有」, "map this spreadsheet by country", "colour my CSV by the population column". ' },
    ],
    /* the reader's own words for it (scored as spellings by the search — js/atlas-capabilities.js scoreParts) */
    phrases: () => ['データスタジオ', '表を地図に', '国別の塗り分け', '都市別の塗り分け'].concat(['spreadsheet', 'choropleth']),   /* the Japanese phrases, then the English words — two lists, not translations of each other */
    schema: () => ({ type: 'object', properties: { action: one('open', 'bind', 'style', 'link', 'status', 'clear'), attachment: str(), column: str(),
      kind: one('iso3', 'iso2', 'numeric', 'country', 'city'), within: str(), field: str(), mode: one('categorical', 'graduated'), method: one('quantile', 'equal'), classes: int(2) } }),
    async run(a, dctx, K) { return dataStudioRun(a, K); },
  },
  {
    row: ['data.worldFlows',            'worldFlows',     'countryFlows,countryConnections,migrationFlows,diaspora,migrantStock', 'data', 'panel', 'panel.worldFlows,camera,time', 'panel,explanation', 'session', 'none', 'country', ''],
    ui: { at: ['.lst-toolrow[data-act="tool.worldFlows"]'] },
    /* (wave4-mobility) WORLD FLOWS — who one country is connected to, each flow read from its own record at the latest year it
       states at or before the clock (js/world-flows.js over js/world-flows-core.js): PEOPLE (UN DESA International Migrant Stock
       2024 — how many born here live in each other country, or how many living here were born in each, mid-year 1990…2024), DATA
       (submarine cable systems landing in both countries and in service by the year — the cable record the map draws) and FLIGHTS
       (OpenFlights airline routes in June 2014). GOODS are the Trade flows layer's (js/world-packs.js): kind "trade" with `show`
       opens that layer on the country — one implementation of trade, two doors. Read-only unless `show` (the card and the arcs on the
       map; with `year`, the clock moves there). */
    doc: [
      { in: 'country', at: 600, text: '{"type":"worldFlows","country":str (a country name in English or Japanese, or ISO alpha-3 / alpha-2),"kind"?:"migration"|"cables"|"flights"|"trade" (omitted = all),"direction"?:"out"|"in" (migration: out = born here living abroad, in = living here born abroad; flights: routes departing / arriving; trade: exports / imports; ignored for cables),"year"?:int (the latest year the record states at or before it is read; omitted = the year of the clock, or the latest when the clock is live),"top"?:int (partners returned, default 10),"show"?:bool (open the World flows card and draw arcs to the partners on the map; with kind "trade", open the Trade flows layer on the country instead)} = WORLD FLOWS / 世界とのつながり — WHO ONE COUNTRY IS CONNECTED TO (its emigrants and immigrants, its submarine cables, its airline routes), with the value and share of each partner: migrant stock by country of birth / residence (UN DESA 2024 — a STOCK of people at mid-year, not a number of moves; years 1990, 1995 … 2020, 2024; the DESA total includes origins it does not attribute), submarine cable systems shared (a count of systems, not capacity; cables retired before today are not in the record) and airline routes (OpenFlights June 2014 — routes, not seats or passengers). Goods trade by partner is NOT read here: kind "trade" names the Trade flows layer (wp-dl-trade, CEPII BACI through the OEC) and opens it with show. Use for "where do Mexicans abroad live", "who lives in Japan from abroad", "フィリピン出身者はどこに住んでいる", "日本に住む外国出身者の出身国", "which countries are connected to Egypt by submarine cables", "how has the Indian diaspora changed since 1990". `readings[].partners` are the facts (value, share, onMap); a reading with ok:false and reason "before-record" means the record starts after that year — say so, do not substitute another year. Name the record and its caveat when you quote a number. ' },
    ],
    phrases: () => ['移民', '在外', '出身者', '外国出身', '世界とのつながり', '海底ケーブルでつながる'].concat(['emigrants', 'immigrants', 'diaspora', 'migrants from', 'born abroad', 'connected to']),
    schema: () => ({ type: 'object', properties: { country: str(), kind: one('migration', 'cables', 'flights', 'trade'), direction: one('out', 'in'), year: int(), top: int(1, 250), show: bool() }, required: ['country'] }),
    /* the run lives beside the card (js/world-flows.js), fetched on first use, so the Atlas chunk does not carry it */
    async run(a, dctx, K) { const F = await import('./world-flows.js'); return F.atlas(a, K); },
  },
  {
    row: ['data.sanctions',             'sanctions',      'sanctionsList,designatedParties,sanctionedCountries',          'data',    'shown',    'map.layerOption',        'explanation',         'session', 'none',   '',         ''],
    ui: { at: ['#dl-sanctions'] },
    /* (geopolitics-layers) WHO SANCTIONS WHOM — the designated-party lists of the U.S. (OFAC SDN), the UK (UK Sanctions List) and the
       EU (FSF), as data/sanctions.json holds them (scripts/build-sanctions.mjs) and the Sanctions layer draws them. The rule is
       js/geopolitics-core.js; the run is js/geopolitics-atlas.js, fetched on first use. Read-only unless `show`. */
    doc: [
      { in: 'country', at: 610, text: '{"type":"sanctions","country"?:str (a country name in English or Japanese, or ISO alpha-3 / alpha-2; omitted = the countries each list links most parties to),"authority"?:"US"|"UK"|"EU" (omitted = all three),"top"?:int,"show"?:bool (switch on the Sanctions layer and draw the lines — for one country when given)} = SANCTIONS / 経済制裁 — WHICH AUTHORITY DESIGNATES WHOM, AND WITH WHAT: the designated-party lists of the United States (OFAC Specially Designated Nationals — blocking), the United Kingdom (UK Sanctions List — the measures per party: asset freeze, travel ban, trust services, shipping, arms embargo …) and the European Union (financial sanctions list — freezing of funds), as they stand on the day IntMap read them. For a country: per authority the number of parties linked to it (by kind: individuals, entities, ships, aircraft), the measures, the regimes/programmes they are designated under, how many implement UN designations, and the first/last designation dates. A party is linked to the country of its listed address, else nationality, else ship flag (several addresses = counted in each country); parties no list places anywhere are counted as unplaced, not spread. These are lists of designated parties, NOT every trade restriction (sector-wide export bans and goods embargoes are not in them) — say so; and the UN Security Council list itself is not read (its terms are non-commercial), its designations appear where the UK/EU implement them. Use for 「ロシアに制裁しているのはどこ？」「イランへの制裁の内容」「北朝鮮の制裁対象」「EU の制裁対象国」, "who sanctions Iran", "what measures does the UK impose on Russia", "which countries does OFAC list the most parties in". Quote the list and its date when you give a number. ' },
    ],
    phrases: () => ['経済制裁', '制裁対象', '制裁リスト', '資産凍結', '禁輸'].concat(['sanctions', 'sanctioned', 'designated parties', 'asset freeze', 'SDN list']),
    schema: () => ({ type: 'object', properties: { country: str(), authority: one('US', 'UK', 'EU'), top: int(1, 60), show: bool() } }),
    async run(a, dctx, K) { const G = await import('./geopolitics-atlas.js'); return G.sanctions(a, K); },
  },
  {
    row: ['data.unVote',                'unVote',         'unGeneralAssemblyVote,unResolutionVote,howDidCountriesVote',   'data',    'shown',    'map.layerOption',        'explanation',         'session', 'none',   '',         ''],
    ui: { at: ['#dl-unvotes'] },
    /* (geopolitics-layers) ONE RECORDED VOTE OF THE UN GENERAL ASSEMBLY, every member's vote — data/unga-votes/ (Voeten, Strezhnev &
       Bailey, CC0; sessions 1–77, 1946-01 – 2023-09), the record the UN votes layer draws. Read-only unless `show` (the layer colours
       every member and the clock moves to the vote's day). */
    doc: [
      { in: 'country', at: 620, text: '{"type":"unVote","query"?:str (words of the resolution title, e.g. "Palestine", "nuclear test", "embargo Cuba"),"symbol"?:str (e.g. "A/RES/77/321"),"id"?:int (the record rcid),"date"?:"YYYY-MM-DD" (the last vote at or before),"year"?:int (limits the query),"from"?:"YYYY-MM-DD","to"?:"YYYY-MM-DD","finalOnly"?:bool (skip votes on amendments and paragraphs),"country"?:str (also return how this member voted),"limit"?:int (other matches returned),"show"?:bool (draw it: the UN votes layer colours every member — yes green, no red, abstain amber, absent grey — and the clock moves to the day of the vote)} = UN GENERAL ASSEMBLY VOTES / 国連総会の採決 — HOW EVERY MEMBER VOTED on a recorded vote of the General Assembly (1946 – 2023-09-01: Voeten, Strezhnev & Bailey, CC0): the symbol, date, title and description, the totals, the members that voted no / abstained / were absent, and one member\'s vote. With no selector: the last vote at or before the clock. Only RECORDED votes are in the record (a resolution adopted without a vote is not) and votes after 2023-09 are not in it; measured gaps: session 76 holds nothing after 2021-12-24 (the 2022 emergency special session votes on Ukraine, e.g. ES-11/1, are absent) and some early dates differ from the meeting day (the 1971 China representation votes are dated 7 October, the Assembly voted on 25 October); the record has no code for Serbia and keeps its seat under YUG «Yugoslavia» to 2023 — say so rather than inventing; symbols are written R/68/262 in older rows and A/RES/77/321 in newer ones, either is accepted; with several matches, name the one you used and offer the others (otherMatches). Members are drawn on today\'s outline of the country their code names (the USSR seat is Russia); states that no longer exist are listed, not drawn. Use for 「ウクライナ侵攻の国連決議で反対した国」「日本はこの決議にどう投票した？」「キューバ禁輸解除決議の採決結果」, "how did countries vote on the 2022 Ukraine resolution", "which countries voted against". ' },
    ],
    phrases: () => ['国連総会', '国連決議', '採決', '賛成', '反対', '棄権'].concat(['UN General Assembly', 'UN resolution', 'voted against', 'abstained', 'roll call']),
    schema: () => ({ type: 'object', properties: { query: str(), symbol: str(), id: int(), date: str(), year: int(), from: str(), to: str(), finalOnly: bool(), country: str(), limit: int(1, 40), show: bool() } }),
    async run(a, dctx, K) { const G = await import('./geopolitics-atlas.js'); return G.unVote(a, K); },
  },
  {
    row: ['data.borderCrossings',       'borderCrossings', 'borderControl,borderCheckpoint,landBorderCrossing',           'data',    'shown',    'map.layerOption',        'explanation',         'session', 'none',   'point',    ''],
    ui: { at: ['#dl-crossings'] },
    /* (geopolitics-layers) THE BORDER CONTROL POSTS NEAREST A POINT, with who may cross, how, and whether the published schedule is open
       at the clock's instant in the post's own zone — data/border-crossings.json (OpenStreetMap barrier=border_control; zones from
       timezone-boundary-builder). Read-only unless `show`. */
    doc: [
      { in: 'country', at: 630, text: '{"type":"borderCrossings","lng":num,"lat":num (the point to search from — resolve a border town or the name of a crossing to coordinates first),"limit"?:int (default 5),"show"?:bool (switch on the Border crossings layer)} = BORDER CROSSINGS / 国境検問所 — the border control posts OpenStreetMap maps nearest a point, nearest first with the distance: name, the hours as written, whether they are OPEN or CLOSED at the clock instant read in the post\'s own time zone (state: open | closed | unknown = the schedule itself says unknown | unread = a schedule form IntMap does not evaluate | unstated = OpenStreetMap gives no hours), who may cross (access:citizenship: all, international, local, interstate = citizens of the two states only, or country codes), the ways of crossing allowed (foot, car, lorry, bus …), the kind of control and when a mapper last checked it. NOT LIVE: a published schedule, not real-time status — say so. «unstated» is not «24 hours» and not «closed». Use for 「この近くで陸路で越境できる場所は？」「〇〇の国境検問所は今開いている？」「外国人が通れる検問所」, "nearest border crossing to X", "is the crossing open now", "can foreigners cross at …". ' },
    ],
    phrases: () => ['国境検問所', '越境', '陸路で国境', '国境を越え'].concat(['border crossing', 'border control', 'checkpoint', 'port of entry']),
    schema: () => ({ type: 'object', properties: { lng: lng(), lat: lat(), limit: int(1, 20), show: bool() }, required: ['lng', 'lat'] }),
    async run(a, dctx, K) { const G = await import('./geopolitics-atlas.js'); return G.borderCrossings(a, K); },
  },
  {
    /* column 7 'read': it registers a session dataset exactly as an import or a gis op does, and changes no setting the reader has to undo;
       column 10 'gisCore': the registry (window.IntMapData) lives in that lazy chunk. */
    row: ['data.table', 'dataTable', 'rowsToDataset,tableFromRows,registerTable,makeTable', 'data', 'none', '', 'explanation', 'read', 'none', '', 'gisCore'],
    ui: { none: '2026-11-20' },
    phrases: () => ['調べた値を表にする', '表をデータセットにする', '集めた値を分析できる形に', '行をデータセットに登録'].concat(['rows to a dataset', 'make a table from findings', 'register these rows', 'table of what I found']),
    doc: [
      { in: 'spatial-analysis', at: 50, text: 'ROWS YOU GATHERED → A DATASET (調べた値の表を、分析できるデータセットにする): {"type":"dataTable","title"?:str,"rows":[{col:value,…},…],"lat"?:str,"lng"?:str,"columns"?:{COL:{"unit"?:str,"quantity"?:{…},"from"?:str}},"time"?:str|{kind:"instant",field:COL,timeZone?:IANA}|{kind:"interval",startField?:COL,endField?:COL,timeZone?:IANA},"source"?:str,"licence"?:str} = the door for values that exist ONLY as your own findings — the fabs a worker found, the figure each source stated for each of them, the unit and the year it stated. It registers the rows as a dataset (the answer holds its id) that is then the input of every gis step: convert (units — declare the unit of a column here and convert reads it instead of you typing a factor), compute (a score from several columns), nearestJoin / spatialJoin / relate (distances to ports, airports, plants, cities), filter, aggregate, and drawing it on the map. Rows with lat/lng (or lon, latitude, longitude; name the columns with "lat"/"lng" otherwise) become points; a row with no position stays a row and is counted, never placed. SAY EACH VALUE\'S OWN UNIT AND YEAR: put the unit of a number column in "columns" and the year in its own column (or "time"), keep one column per quantity, and put the source URL in a "source" column per row so the table carries where each value came from; a value you could not establish is null — never a guess, never the neighbour\'s. Do not write the rows into a compute code string when this carries them: a figure typed into Python has no unit, no source and no check. 表にする・データセットに登録する（調べた値の表をデータセットにする、集めた値を分析できる形にする）。 THIS READS NOTHING FROM THE WORLD: it keeps what you give it. The answer reports how many rows have a position, which column it read for each axis, any declared column that no row has, and columns that hold text although a unit was declared (a value like "12 MW" is text — split it into number and unit).\n' },
    ],
    schema: () => ({ type: 'object', properties: { title: str(), rows: list(obj(), 1), lat: str(), lng: str(), columns: obj(), time: { anyOf: [
      str(),
      { type: 'object', properties: { kind: one('instant'), field: str(), timeZone: str() }, required: ['kind', 'field'] },
      { type: 'object', properties: { kind: one('interval'), startField: str(), endField: str(), timeZone: str() }, required: ['kind'] },
    ] }, source: str(), licence: str() }, required: ['rows'] }),
    async run(a, dctx, K) {
      const L = K.L, esc = K.esc;
      const built = toSpec(a || {});
      if (!built.ok) return R(false, warn(esc(built.reason)), { meta: { code: built.code, category: 'input', retryable: false, produced: [], userGoalSatisfied: false } });
      await window.IntMapLazy.need('gisCore');
      const D = window.IntMapData;
      if (!D || typeof D.add !== 'function') return R(false, warn(L('The dataset registry could not be loaded.', 'データセットの登録先を読み込めませんでした。')), { meta: { code: 'MODULE_UNAVAILABLE', category: 'capability', retryable: true, produced: [], userGoalSatisfied: false } });
      let rec;
      try { rec = D.add(built.spec); } catch (e) { return R(false, warn(esc(String((e && e.message) || e))), { meta: { code: 'REGISTER_FAILED', category: 'input', retryable: false, produced: [], userGoalSatisfied: false } }); }
      const s = built.stats;
      const notes = [];
      if (rec.timeRefused) notes.push(L('The time declaration could not be applied', '時刻の宣言を適用できませんでした') + ' (' + rec.timeRefused.why + ')');
      if (s.withoutPosition) notes.push(L(s.withoutPosition + ' row(s) have no usable position and stay as rows (not placed)', '位置を持たない行が ' + s.withoutPosition + ' 件あり、行のまま残しました（地図には置きません）'));
      if (s.badPosition) notes.push(L(s.badPosition + ' row(s) had a position outside the valid range or not a number', '位置が数でない・範囲外の行が ' + s.badPosition + ' 件あります'));
      if (s.unknownColumns.length) notes.push(L('declared columns no row has: ' + s.unknownColumns.join(', '), 'どの行にも無い列が宣言されています: ' + s.unknownColumns.join('、')));
      if (s.textWithUnit.length) notes.push(L('columns that hold text although a unit was declared: ' + s.textWithUnit.join(', '), '単位が宣言されているのに文字が入っている列: ' + s.textWithUnit.join('、')));
      const details = notes.length ? markup`<div class="atlas-gis-detail">${notes.flatMap((text, i) => i ? [markup`<br>`, text] : [text])}</div>` : '';
      const html = markup`<div class="atlas-gis-result"><b>${rec.title}</b> · ${rec.count} ${L('rows', '行')} · ${s.withPosition} ${L('with a position', '位置あり')} · <code>${rec.id}</code>${details}</div>`;
      return R(true, html, { meta: { code: 'OK', category: 'ok', retryable: false, produced: ['explanation'], userGoalSatisfied: true,
        gis: { op: 'table', dataset: rec.id, count: rec.count, drawn: false, record: { id: rec.id, title: rec.title, kind: rec.kind, count: rec.count, withGeometry: rec.withGeometry, geometryType: rec.geometryType, fields: rec.fields, time: rec.time, timeRefused: rec.timeRefused } },
        datasetsCreated: [{ id: rec.id, version: D.versionOf?.(rec.id) }],
        dataTable: { rows: s.rows, withPosition: s.withPosition, withoutPosition: s.withoutPosition, badPosition: s.badPosition, latColumn: s.latColumn, lngColumn: s.lngColumn, unknownColumns: s.unknownColumns, textWithUnit: s.textWithUnit } } });
    },
  },
  {
    row: ['data.classify', 'dataClassify', '', 'data', 'none', 'gis.dataset', 'explanation', 'session', 'none', '', 'gisCore'],
    ui: { none: '2026-12-04' },
    phrases: () => ['意味で分類', '本文を分類', '文章にラベルを付ける'].concat(['classify text', 'label rows by meaning', 'categorize records']),
    doc: [{ in: 'spatial-analysis', at: 51, text: 'CLASSIFY DATASET ROWS BY MEANING (データセットの行を意味で分類、本文を分類、文章にラベルを付ける): {"type":"dataClassify","dataset":"DATASET_ID","fields":["textColumn"],"question":"the criterion and any time/place scope","labels":["first meaning","second meaning"],"outputColumn":"category"} 本文の意味分類。行ごとのラベル付け・分類別件数を返す。 Adds a model classification to a derived dataset, retaining original geometry and fields. Choose actual columns and state how to distinguish labels in the question. Do exact date/numeric/spatial filters with GIS first. One call advances through the available rows until it finishes or can no longer proceed. Use asOf (ISO date or UTC timestamp) for relative time criteria. The result reports processing and coverage separately, plus the derived dataset id and counts of classified, insufficient, failed, too_large and pending rows. When partial and retryable, repeat on the original dataset after the reported wait if any. In compute.run pass classification.continuation as resume to continue, and grant state. Use the output status column to distinguish unavailable rows, and use the derived dataset id for GIS operations. Never describe incomplete coverage as complete. Parent Atlas runs this action.\n' }],
    schema: () => ({ type: 'object', properties: { dataset: str(), fields: list(str(), 1), question: str(), labels: list(str(), 2), outputColumn: str(), asOf: str(), resume: str() }, required: ['dataset', 'fields', 'question', 'labels', 'outputColumn'] }),
    async run(a, dctx, K) {
      const { L, esc } = K;
      const turn = modelCallKey(dctx, K);
      const signal = dctx?.signal ?? K.turnSignal?.();
      if (turn.parentTurnId) return R(false, warn(L('Ask the parent Atlas turn to classify the dataset.', '親のAtlasターンでデータセットを分類してください。')));
      const { classifyDataset } = await import('./atlas-data-classify.js');
      const D = await decisionRegistry();
      const onProgress = dctx?.progress && (({ done, total }) => dctx.progress({ done, total,
        text: L('Processed {done} of {total} rows', '{total} 行中 {done} 行を処理').replace('{done}', done).replace('{total}', total),
      }));
      const result = await classifyDataset({ ...a, registry: D, signal, deadlineAt: dctx?.deadlineAt, onProgress,
        ask: (prompt, request) => K.askAIJSONEnvelope(prompt, '', null, { ...turn, ...request, turnId: turn.turnId || dctx?.operationId, task: 'atlas_classify', webMode: 'off' }) });
      if (!result.record) {
        const message = {
          CLASSIFY_SOURCE: L('Choose a current, nonempty vector dataset.', '有効な行を持つベクターデータセットを選んでください。'),
          CLASSIFY_ARGUMENTS: L('Check the source fields, distinct labels, question and unused output column name.', '入力列、重複のないラベル、質問、未使用の出力列名を確認してください。'),
          CLASSIFY_RUNNING: L('Classification of these rows is already running.', 'この分類はすでに実行中です。'),
          CLASSIFY_SOURCE_READ: L('Atlas could not read the rows. Filter the source dataset and try again.', '行を読み込めませんでした。元のデータセットを絞り込んで再試行してください。'),
          CLASSIFY_SOURCE_CHANGED: L('The source dataset changed during classification. Retry with the current version.', '分類中に元データが変わりました。現在の版で再試行してください。'),
          CLASSIFY_RESUME: L('This continuation does not match the current classification. Use its latest result or start again with the current data.', 'この再開情報は現在の分類と一致しません。最新の分類結果を使うか、現在のデータで分類を始めてください。'),
        }[result.code];
        return R(false, warn(message), { meta: { code: result.code, userGoalSatisfied: false } });
      }
      const { record, counts, labels, outputColumn, complete, retryable, halt, progressKey, issues, continuation, published } = result;
      const covered = complete && counts.insufficient + counts.too_large === 0;
      const message = complete
        ? L('Prepared classification dataset ', '分類データセットを作成しました ')
        : L('Prepared partial classification dataset ', '途中までの分類データセットを作成しました ');
      return R(true, note(esc(message + record.id)), {
        exec: { status: complete ? 'completed' : 'partial' },
        meta: { code: complete ? 'OK' : 'CLASSIFICATION_PARTIAL', category: complete ? 'ok' : 'partial', retryable, progressKey,
          produced: ['explanation'], userGoalSatisfied: covered,
          classification: { dataset: record.id, version: D.versionOf(record.id), counts, labels, column: outputColumn,
            statusColumn: outputColumn + '_status', probabilityColumn: outputColumn + '_probability',
            complete, covered, retryable, halt, issues, continuation },
          ...(published ? { datasetsCreated: [{ id: record.id, version: D.versionOf(record.id) }] } : {}),
        },
      });
    },
  },
  {
    row: ['data.decide', 'dataDecide', '', 'data', 'none', '', 'explanation', 'read', 'none', '', 'gisCore'],
    ui: { none: '2026-12-04' },
    phrases: () => ['候補を選別', '原文の箇所を抽出', '該当する文章を探す', '添付の原文', '列を選ぶ'].concat(['select relevant candidates', 'extract original passages', 'choose dataset fields', 'extract from held web evidence']),
    doc: [{ in: 'spatial-analysis', at: 58, text: '{"type":"dataDecide","question":str} — select relevant candidates or extract original passages (候補を選別、原文の箇所を抽出). Pass a question and exactly one input. For selection, candidatesRef {kind:"datasets"|"capabilities",ids?:[id],version?:str} reads existing entries, or {kind:"dataset-fields",dataset:id,version:str,ids?:[field]} reads a held column list. An exact ID or unique name resolves directly. Use multiple:true to select several, or pass explicit candidates [{id,description}] as before. Selection reports its basis, matched IDs and any gap. For extraction, sourceRef {kind:"web"|"attachment"|"result",id:str,version:str,range?:{start,end}} uses the edition printed by its store. For PDF attachments specify one-based page; for tool results path can name one text field. A dataset cell is sourceRef {kind:"dataset-text",dataset:id,version:str,row:int,field:str,range?:{start,end}}, or the existing dataset,row,field arguments. Ranges are half-open UTF-16. Pass extraction.nextSourceRef for the remaining window. Literal quotes are checked against the edition; model positions are window-relative Unicode code points and sourceRange is absolute UTF-16. 本文を転記せず、保持元が示す版を参照します。PDF はページ番号を、表は行と列を渡します。抽出範囲と未処理分が結果に入ります。 The parent Atlas turn runs this action.\n' }],
    schema: () => ({ type: 'object', properties: {
      question: str(), multiple: bool(),
      candidates: list({ type: 'object', properties: { id: str(), description: str() }, required: ['id', 'description'] }, 2, 24),
      candidatesRef: { type: 'object', properties: { kind: one('datasets', 'dataset-fields', 'capabilities'),
        dataset: str(), version: str(), category: str(), ids: list(str(), 1) }, required: ['kind'] },
      sourceRef: { type: 'object', properties: { kind: one('web', 'attachment', 'result', 'dataset-text'),
        id: str(), dataset: str(), version: str(), row: int(1), field: str(), page: int(1), path: str(),
        range: { type: 'object', properties: { start: int(0), end: int(1) }, required: ['start', 'end'] },
      }, required: ['kind', 'version'] },
      dataset: str(), row: int(1), field: str(),
    }, required: ['question'] }),
    async run(a, dctx, K) {
      const { decideFromData } = await import('./atlas-data-decide.js');
      return decideFromData(a, dctx, K, decisionRegistry);
    },
  },
];

/* ══ (developer-embed) THE OPEN DATA — what IntMap offers for reuse, under which terms ═══════════════════
   Reads the catalogue the build writes (scripts/public-api.mjs → api/v1/catalog.json, beside the page) — the SAME
   file the developer page's table and a developer's fetch read, so Atlas cannot describe a different offer. With
   `dataset`, the datasets whose id, credit or publisher contain the words (and the withheld ones, with why); with
   `country`, that country's file (api/v1/countries/<CODE>.json): which datasets say something about it and the
   terms of each. A catalogue that cannot be read is said to be unreadable — never «there is no open data». */
export async function openDataAnswer(a, H) {
  const L = H.L, esc = H.esc;
  const base = (() => { try { return new URL('api/v1/', document.baseURI).href; } catch (_) { return 'api/v1/'; } })();
  const get = (rel) => jsonWithin(base + rel, clockFor(base + rel), { cache: 'no-cache' });
  const href = (u) => IntMapSafe.url(u);
  let cat;
  try { cat = await get('catalog.json'); }
  catch (e) { return { ok: false, html: note(L('The open-data catalogue could not be read', 'オープンデータのカタログを読めませんでした') + ' (' + esc(base + 'catalog.json') + ': ' + esc(e.message) + ').'), meta: { openData: { readable: false, url: base + 'catalog.json' } } }; }
  const terms = (t) => [t.credit ? L('credit required', '出典表示が必要') : null, t.shareAlike ? L('share-alike', '継承') : null, !t.commercial ? L('non-commercial', '非営利') : null].filter(Boolean).join(', ') || L('no conditions', '条件なし');
  const row = (d) => markup`<li><b>${d.id}</b> — ${d.licences.join(', ')} (${terms(d.terms)})${d.credit.length ? '; ' + L('credit', '出典') + ': ' + d.credit.join(' · ') : ''}; <a href="${href(d.files[0].url)}" target="_blank" rel="noopener">${d.files[0].url}</a></li>`;
  const facts = { readable: true, catalog: base + 'catalog.json', developers: new URL('../../developers.html', base).href, offered: cat.datasets.length, withheld: cat.withheld.length };
  const sections = [];
  if (a.country) {
    const c = H.resolveCountrySync ? H.resolveCountrySync(String(a.country)) : null;
    const code = (c && c.code) || (/^[A-Za-z]{3}$/.test(String(a.country)) ? String(a.country).toUpperCase() : null);
    if (!code) return { ok: false, html: note(L('No country by that name: ', 'その名前の国が見つかりません: ') + esc(a.country)), meta: { openData: facts } };
    let f;
    try { f = await get('countries/' + code + '.json'); }
    catch (e) { return { ok: false, html: note(L('No open-data file for ', 'オープンデータのファイルがありません: ') + esc(code) + ' (' + esc(e.message) + ')'), meta: { openData: Object.assign(facts, { country: code }) } }; }
    const ids = Object.keys(f.terms);
    const url = base + 'countries/' + code + '.json';
    const rows = ids.map((id) => { const t = f.terms[id]; return markup`<li><b>${id}</b> — ${t.licences.join(', ')} (${terms(t)})${t.creditLine?.length ? '; ' + L('credit', '出典') + ': ' + t.creditLine.join(' · ') : ''}</li>`; });
    sections.push(markup`${f.name.en}${f.name.jp ? ' / ' + f.name.jp : ''} — <a href="${href(url)}" target="_blank" rel="noopener">${url}</a><ul>${rows}</ul>`);
    facts.country = { code, file: url, datasets: ids, sections: f.sections.length };
  } else {
    const q = String(a.dataset || '').trim().toLowerCase();
    const hit = (d) => !q || [d.id, ...d.credit, ...d.upstreams.map((u) => u.publisher || '')].some((s) => String(s).toLowerCase().includes(q));
    const shown = cat.datasets.filter(hit), held = cat.withheld.filter((w) => !q || w.id.toLowerCase().includes(q));
    sections.push(markup`${L(cat.datasets.length + ' datasets are offered for reuse and ' + cat.withheld.length + ' are not.', '再利用できるデータセット ' + cat.datasets.length + ' 件、出していないもの ' + cat.withheld.length + ' 件。')}`);
    if (shown.length) sections.push(markup`<ul>${shown.map(row)}</ul>`);
    if (held.length) sections.push(markup`<div>${L('Not offered', '出していないもの')}:</div><ul>${held.map((w) => markup`<li><b>${w.id}</b> — ${w.reason}${w.detail ? ': ' + w.detail : ''}</li>`)}</ul>`);
    if (q && !shown.length && !held.length) sections.push(markup`<div>${L('No dataset matches «' + a.dataset + '».', '«' + a.dataset + '» に当たるデータセットはありません。')}</div>`);
    facts.matched = shown.map((d) => ({ id: d.id, licences: d.licences, terms: d.terms, credit: d.credit, url: d.files[0].url }));
    facts.withheldMatched = held;
  }
  const title = L('Open data IntMap offers for reuse', 'IntMap が再利用のために出しているオープンデータ');
  const html = markup`<div style="font-weight:600;margin:2px 0 6px;">${title}</div><div style="font-size:12px;line-height:1.6;">${sections}<div style="margin-top:6px;">${L('For developers: ', '開発者向け: ')}<a href="${href(facts.developers)}" target="_blank" rel="noopener">${facts.developers}</a></div></div>`;
  return { ok: true, html, meta: { openData: facts } };
}

export async function volcanoFilterRun(a, dctx, K) { const doVolcano = K.doVolcano;
      return doVolcano(a);
}

export async function heritageFilterRun(a, dctx, K) { const doHeritage = K.doHeritage;
      return doHeritage(a);   /* (#R567) ON THIS LINE, not a new one: js/atlas-console.js stands at 4,908 against a ceiling of 4,910 that only ever comes down (#R199/#R318/#R491), and a subject whose answers are thirty lines long belongs in js/atlas-controls.js beside doVolcano anyway. */   /* (#R395) the answers are in js/atlas-controls.js — this file's ceiling is full (#R199/#R318) and a subject that needs thirty lines belongs beside the other control-surface helpers */   /* (#R395) the answers are in js/atlas-controls.js — this file's ceiling is full (#R199/#R318) and a subject that needs thirty lines belongs beside the other control-surface helpers */
}

export async function radiationNearRun(a, dctx, K) { const doRadiationObs = K.doRadiationObs;
      return doRadiationObs(a);   /* (#R585) MEASURED radiation — the body is in js/atlas-controls.js for the same ceiling reason. ⚠ NOT the plume simulation, which is `sim`/`radiation` above; docs/RADIATION.md says why they must stay two answers */
}

/* ══ (data-studio) data.studio — js/data-studio.js through its published controller ═══════════════════════════
   Every result that changes the map carries `want` (js/atlas-capabilities.js `dataStudio`): the state it set out to reach,
   so a table that did not land on the map is not called done. The studio's own sentences for its refusals are used
   (reasonText) — one set of words for the panel and for Atlas. */
async function dataStudioRun(a, K) {
  const L = K.L, esc = K.esc;
  let M = null; try { M = (await import('./data-studio.js')).studio(K.HOST); } catch (_) { M = null; }
  if (!M || typeof M.state !== 'function') return R(false, warn(esc(L('The data studio could not be loaded', 'データスタジオを読み込めませんでした'))));
  const act = String(a.action || (a.field ? 'style' : (a.column ? 'bind' : 'open'))).trim();
  const fail = (r) => R(false, warn(esc(M.reasonText((r && (r.why || r.reason)) || '', r))), { dataStudio: M.state() });
  const summary = () => {
    const s = M.state(); const out = [];
    if (s.source) out.push(s.source.name + ' · ' + L(s.source.rows + ' rows', s.source.rows + ' 行') + ' · ' + s.source.columns.join(', '));
    if (s.binding) out.push(L('Bound by ', '結び付けた列: ') + s.binding.column + ' (' + s.binding.kind + ') — ' + L(s.binding.resolved + ' of ' + s.binding.total + ' rows placed', s.binding.total + ' 行中 ' + s.binding.resolved + ' 行') + (s.binding.unresolved ? ' · ' + L('unresolved: ', '未解決: ') + s.binding.sample.map((u) => u.cell + ' (' + u.why + ')').join(', ') : ''));
    else if (s.detected && s.detected.columns.length) out.push(L('Place columns found: ', '場所の列の候補: ') + s.detected.columns.map((c) => c.name + ' ' + c.kind + ' ' + Math.round(c.ratio * 100) + '%').join(', '));
    if (s.style) out.push(L('Coloured by ', '塗り分けた列: ') + s.style.field + ' (' + s.style.mode + (s.style.method ? ', ' + s.style.method : '') + (s.legend ? ', ' + s.legend.classes + ' ' + L('classes', '階級') : '') + ')');
    if (s.datasetId) out.push(L('Dataset ', 'データセット ') + s.datasetId + (s.drawn ? '' : ' · ' + L('not on the map', '地図に出ていません')));
    if (s.problem) out.push(s.problem.text);
    return out.length ? markup`<div style="font-size:12.5px;line-height:1.5;margin-top:4px;">${out.flatMap((text, i) => i ? [markup`<br>`, text] : [text])}</div>` : '';
  };
  if (act === 'open') {
    M.open();
    if (a.attachment) {
      const rec = await ATTACH_LOG.openNamed(K._curTurn, a.attachment);
      if (!rec) { const n = ATTACH_LOG.names(K._curTurn); return R(false, warn(esc(L('No attachment called that. In this conversation: ' + (n.join(', ') || 'none'), 'その名前の添付はありません。この会話にあるのは: ' + (n.join('、') || 'なし'))))); }
      const r = await M.loadAttachment(rec); if (!r.ok) return fail(r);
      return R(true, markup`${note('✓ ' + esc(L('Loaded into the data studio: ', 'データスタジオに読み込みました: ')) + esc(rec.name))}${summary()}`, { want: { open: true, loaded: true }, dataStudio: M.state() });
    }
    return R(true, markup`${note('✓ ' + esc(L('Data studio opened', 'データスタジオを開きました')))}${summary()}`, { want: { open: true }, dataStudio: M.state() });
  }
  if (act === 'status') return R(true, markup`${summary() || L('The data studio holds no table yet', 'データスタジオにはまだ表がありません')}`, { dataStudio: M.state() });
  if (act === 'bind') {
    const r = await M.bind({ column: a.column, kind: a.kind, within: a.within }); if (!r.ok) return fail(r);
    const b = M.state().binding;
    return R(true, markup`${note('✓ ' + esc(L('Table bound to places', '表を場所に結びました')))}${summary()}`, { want: { binding: { column: b.column, kind: b.kind }, drawn: true }, dataStudio: M.state() });
  }
  if (act === 'style') {
    const r = await M.style({ field: a.field, mode: a.mode, method: a.method, classes: a.classes }); if (!r || !r.ok) return fail(r);
    const st = M.state().style;
    return R(true, markup`${note('✓ ' + esc(L('Map coloured', '地図を塗り分けました')))}${summary()}`, { want: { style: { field: st.field, mode: st.mode }, drawn: true }, dataStudio: M.state() });
  }
  if (act === 'link') {
    const r = M.link(); if (!r.ok) return fail(Object.assign({ why: r.reason }, r));
    return R(true, note('✓ ' + esc(L('Link to this map', 'この地図のリンク'))) + ' · ' + esc(r.chars.toLocaleString()) + ' ' + esc(L('characters', '文字')) + '<div style="font-size:12px;word-break:break-all;margin:4px 0;"><a href="' + esc(IntMapSafe.url(r.url)) + '">' + esc(r.url.length > 300 ? r.url.slice(0, 300) + '…' : r.url) + '</a></div>' + '<div style="font-size:11.5px;opacity:.75">' + esc(L('The link itself holds the table\'s places and values; whoever has it can read them.', 'リンクそのものに表の場所と値が入っています。受け取った人は中身を読めます。')) + '</div>', { dataStudio: M.state() });
  }
  if (act === 'clear') { M.clear(); return R(true, note('✓ ' + esc(L('Table taken off the map', '表を地図から外しました'))), { want: { drawn: false }, dataStudio: M.state() }); }
  return R(false, warn(esc(L('Unknown action: ', '不明な操作: ') + act)));
}
