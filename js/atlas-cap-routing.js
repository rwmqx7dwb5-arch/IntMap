import { IntMapSafe } from './safe-html-module.js';
import { constraintMessage } from './transit-constraints.js';
/* ============================================================================
 *  IntMap · Atlas capabilities — the `routing.*` namespace   (js/atlas-cap-routing.js)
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
import { str, bool, num, one, list, lat, lng, loose } from './atlas-caps.js';
import { routeFacts } from './atlas-result-facts.js';
import { validCoordinatePair } from './atlas-geo-object.js';
import { flatPlaceBounds } from './atlas-geo-ledger.js';
import { fileCardHtml, offerFile } from './atlas-cap-file.js';   /* (atlas-capability-inputs) the one card a file is handed over on */
import { IntMapLang } from './lang-registry.js';
import { icon, withIcons } from './icons.js';   /* (icon-system) the one icon set — js/icons.js */
import { R, note, warn } from './atlas-legacy-result.js';   /* (atlas-result-module) the capability reply and its two sentences, imported rather than handed in as K.R / K.note / K.warn */

const markup = IntMapSafe.markup;

function routeAreaKey(ring) {
  const points = ring.map(p => JSON.stringify(p));
  if (points[0] === points.at(-1)) points.pop();
  const first = points.reduce((a, b) => b < a ? b : a);
  let key = null;
  for (const order of [points, points.slice().reverse()]) {
    for (let i = 0; i < order.length; i++) {
      if (order[i] !== first) continue;
      const candidate = order.slice(i).concat(order.slice(0, i)).join(',');
      if (key == null || candidate < key) key = candidate;
    }
  }
  return key;
}

const stationTypes = /^(station|halt|stop_position|tram_stop|ferry_terminal|bus_station|platform)$/;
const isStation = (place) => stationTypes.test(place?.sourceFeatureType || place?.kind || '');
const text = (value) => typeof value === 'string' ? value.trim() : '';
const textList = (values) => (Array.isArray(values) ? values : []).map(text).filter(Boolean);

function routeEndpointSchema() {
  return { anyOf:[str(), { type:'object', properties:{
    stableId:str(), name:str(), lng:lng(), lat:lat(), aliases:list(str(), 1),
    stationBounds:list(num(), 4, 4),
    stopRefs:list({ type:'object', required:['id'], anyOf:[{ required:['publicationId'] }, { required:['archiveUrl'] }],
      properties:{ id:str(), publicationId:str(), archiveUrl:str() } }, 1),
  }, anyOf:[{ required:['stableId'] }, { required:['name'] }] }] };
}

function scheduleArchiveUrl(value) {
  try {
    const url = new URL(value);
    return (url.protocol === 'https:' || url.protocol === 'http:') && !url.username && !url.password ? url.href : '';
  } catch (_) { return ''; }
}

function stationStopRefs(values) {
  if (!Array.isArray(values)) return [];
  const refs = new Map();
  for (const ref of values) {
    const id = text(ref?.id), publicationId = text(ref?.publicationId);
    const archiveUrl = scheduleArchiveUrl(ref?.archiveUrl);
    if (!id || !(publicationId || archiveUrl) || (ref.archiveUrl != null && !archiveUrl)) continue;
    refs.set(JSON.stringify([publicationId, archiveUrl, id]), { id, ...(publicationId && { publicationId }), ...(archiveUrl && { archiveUrl }) });
  }
  return [...refs.values()];
}

function routeEndpoint(place, requested) {
  const station = isStation(place);
  const name = (station && place.canonicalName) || place.name || (typeof requested === 'string' ? requested : text(requested?.name));
  const point = { lng:+place.lng, lat:+place.lat, name };
  const aliases = [...new Set([typeof requested === 'string' ? requested : requested?.name, place.name,
    ...textList(place.aliases), ...textList(requested?.aliases), ...Object.values(place.names || {})].map(text))]
    .filter((alias) => alias && alias !== name);
  if (aliases.length) point.aliases = aliases;
  if (station) {
    if (place.stableId) point.stableId = place.stableId;
    point.stationPoint = { lng:point.lng, lat:point.lat };
    const pointFeature = place.source === 'nominatim' && (/^N\d+$/.test(place.ref || '') || /^osm:node:/.test(place.stableId || ''));
    const bounds = (!pointFeature && flatPlaceBounds(place.bbox)) || flatPlaceBounds(requested?.stationBounds);
    if (bounds && validCoordinatePair(...bounds.slice(0, 2)) && validCoordinatePair(...bounds.slice(2))
      && bounds[0] !== bounds[2] && bounds[1] < bounds[3]) point.stationBounds = bounds;
    const stopRefs = stationStopRefs(requested?.stopRefs);
    if (stopRefs.length) point.stopRefs = stopRefs;
  }
  return point;
}

function scheduleStop({ name, aliases, stationBounds, stationPoint, stopRefs }, publication) {
  if (publication && stopRefs?.length) {
    const archiveUrl = scheduleArchiveUrl(publication.published.downloadUrl);
    const matching = new Set(stopRefs.filter((ref) => (!ref.publicationId || ref.publicationId === publication.id)
      && (!ref.archiveUrl || ref.archiveUrl === archiveUrl)).map((ref) => ref.id));
    if (matching.size === 1) return { id:matching.values().next().value };
  }
  return aliases || stationBounds || stationPoint ? { name, ...(aliases && { aliases }),
    ...(stationBounds && { stationBounds }), ...(stationPoint && { stationPoint }) } : name;
}

/* A missing bundled journey or shape is a finding about the data checked. Reuse the same
   ordered places in a public schedule acquisition; a catalogue extent alone never verifies a trip. */
function publishedShapeHandoff(request, route) {
  if (request.mode !== 'transit' || ['cancelled', 'invalid_request'].includes(route?.status) ||
      request.transitModes?.length === 0 ||
      (route?.ok && (request.geometry !== 'published' || route.drawing?.publishedAlignment))) return undefined;
  const date = typeof request.time === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(request.time) ? request.time : null;
  const stops = [request.from, ...request.via, request.to];
  const fileArgs = (gtfs, source) => ({ draw:false, select:{ geometry:'LineString', gtfs },
    ...(source?.url && { sourceUrl:source.url }), ...(source?.licence && { licence:source.licence }) });
  const gaps = (route?.legs || []).flatMap((leg, legIndex) => {
    if (leg.walk || leg.shapeBasis === 'published') return [];
    const fromStop = leg.stopTimes?.[0], toStop = leg.stopTimes?.at(-1);
    const tripIds = leg.tripId ? [leg.tripId] : leg.tripIds || [];
    const stableEndpointIds = fromStop?.stopId && toStop?.stopId;
    const serviceDate = leg.serviceDate || date;
    const args = fileArgs({
      ...(serviceDate && { date:serviceDate }),
      ...(leg.agencyName && { agencyName:leg.agencyName }),
      ...(leg.routeId && { routeId:leg.routeId }),
      ...(leg.directionId != null && { directionId:leg.directionId }),
      ...(leg.shapeId && { shapeId:leg.shapeId }),
      ...(tripIds.length && { tripId:tripIds[0] }),
      ...(stableEndpointIds ? { stopIds:[fromStop.stopId, toStop.stopId] } : {
        stops: [fromStop || { name:leg.from }, toStop || { name:leg.to }].map(({name, lng, lat}) =>
          Number.isFinite(lng) && Number.isFinite(lat) ? {name, stationPoint:{lng, lat}} : name),
      }),
    }, leg.geometrySource);
    return [{ legIndex, from:leg.from, to:leg.to, routeId:leg.routeId, tripIds, shapeId:leg.shapeId,
      shapeStatus:leg.shapeStatus || leg.shapeBasis, source:leg.geometrySource, args }];
  });
  const journeySelection = (lead) => ({ ...(date && { date }),
    ...(request.agencyName && { agencyName: request.agencyName }),
    ...(request.transitModes && { transitModes: request.transitModes }),
    stops: stops.map((stop) => scheduleStop(stop, lead)),
  });
  const wholeJourney = fileArgs(journeySelection());
  const candidates = gaps.length ? [] : (route?.diagnostics?.known?.candidates || []).flatMap((lead) => {
    const publication = lead.published;
    if (!publication?.downloadUrl || !publication.available || !publication.licence?.commercial
        || lead.modeEvidence === 'different' || lead.dateEvidence === 'outside-window') return [];
    const gtfs = journeySelection(lead);
    const args = { ...fileArgs(gtfs, {url:publication.sourceUrl, licence:publication.licence.spdx}), url:publication.downloadUrl,
      ...(publication.updated && { updated:publication.updated }) };
    if (publication.hasShapes === false) args.select = { gtfs };
    return [{ id:lead.id, publisher:publication.publisher, modeEvidence:lead.modeEvidence, dateEvidence:lead.dateEvidence,
      hasShapes:publication.hasShapes, args }];
  });
  return {
    capability: 'web.fetchFile',
    condition: gaps.length
      ? 'Use each gap’s selection with its own publisher and service date. Keep the already verified legs. Feed identifiers apply only to that publisher’s archive.'
      : 'Use a publisher schedule to verify the requested stops, direction, date and shape. Offered files have verified publisher metadata; trip coverage is still open.',
    reason: route?.ok ? 'published_geometry_missing' : route?.status || 'provider_unavailable',
    target: { stops, transitModes: request.transitModes, ...(request.agencyName && { agencyName: request.agencyName }),
      ...(request.time && { time:request.time, arriveBy:request.arriveBy, ...(request.timeZone && { timeZone:request.timeZone }) }) },
    dateBasis: date ? 'requested-service-day' : request.time ? 'resolve-in-publisher-time-zone' : 'service-day-unspecified',
    args: gaps[0]?.args || candidates[0]?.args || wholeJourney,
    ...(route?.timetable?.date && { bundledServiceDay: { date: route.timetable.date, timeZone: route.timetable.tz } }),
    ...(gaps.length && { gaps }),
    ...(candidates.length && { candidates }),
  };
}

export default [
  /* ⚠ (#R740) `isochrone`, NOT `paint` — a reachable area that is on the map is rendered whether
     or not the count moved. The measurement and the general rule are at the observer below. */
  {
    row: ['routing.isochrone',          'isochrone',      'reach,reachability,reachable,catchment',                      'routing', 'isochrone','map.isochrone',         'map',                 'session', 'none',   'place',    ''],
    commands: ['sim.reach'],
    ui: { at: ['.lst-toolrow[data-act="sim.reach"]'] },
    /* ── routing ────────────────────────────────────────────────────────────────────────────── */
    doc: [
      { in: 'more-features', at: 100, text: '{"type":"isochrone","place"?:str,"lng"?:num,"lat"?:num,"mode"?:"auto"|"pedestrian"|"bicycle"|"transit","minutes"?:num|[num,…] (1-120 minutes; up to 4 nested contours; default [15,30])} = paints everywhere that can ACTUALLY BE REACHED inside the time budget, traced over the REAL road network (Valhalla / OpenStreetMap) — a true reachability area, NOT a distance circle. "auto" drives the roads, "pedestrian" walks the footpaths, "bicycle" takes the cycleways; "transit" follows the operator’s PUBLISHED TIMETABLE of the day (real departures, transfers included, walking or — "access":"bike" — cycling to and from stops; "departAt":ISO date-time picks the day, within the ~2 weeks the shipped timetables cover) where licensed timetables connect. The same transitModes, agencyName and maxWalkM conditions as directions apply. Use timeZone for an explicit IANA zone when departAt has no offset. SCHEDULED not live; elsewhere it falls back to the OSM rail network speed estimate. The origin may be a place name, "現在地" / "my location" (the device GPS), "here" (the point the user clicked), or explicit lng/lat. Give several times at once for nested bands ("minutes":[15,30,60]). Use for 「現在地から徒歩一時間で行ける範囲」「車で30分の範囲」「駅から徒歩15分圏内」「到達圏」, "how far can I walk in an hour", "30 minute drive from X", "reachable area / catchment / isochrone".\n' + 'MULTI-STOP ROUTE OPTIMISATION: ' },
    ],
    /* #R115: non-equivalent substitutions the planner has actually made, recorded so it cannot make them again */
    policy: { forbidden: ['map.radius'] },
    chips: 'map.isochrone',   /* the map's on/off chip a completed run switches (js/atlas-console.js _ovlOf) */
    schema: () => ({ type: 'object', properties: { place: str(), from: str(), origin: str(), center: str(), lng: lng(), lat: lat(), minutes: loose(), time: num(1, 120), mins: num(1, 120), mode: str(), profile: str(), by: str(), departAt: str(), timeZone: str(), access: str(), transitModes: list(str()), agencyName: str(), maxWalkM: num(0) }, anyOf: [{ required: ['place'] }, { required: ['from'] }, { required: ['origin'] }, { required: ['center'] }, { required: ['lat', 'lng'] }] }),
    async run(a, dctx, K) { const geocode = K.geocode, whereMiss = K.whereMiss, L = K.L, esc = K.esc, GE = K.GE;
      {   /* ⚠ (#R278) lng/lat used to be DROPPED here: every sibling case (rfCoverage, earthquake, tsunami, nightSky, sunHours…) reads explicit coordinates first, this one only ever called geocode(a.place||…), and geocode('') falls back to the last place or the map centre. So {type:'isochrone',lng:136.934,lat:35.133} answered «✓ 60分の到達圏» and drew it at 10°E 20°N — measured, not supposed. A wrong place reported as success is the same lie as a circle reported as a reach. */
          /* ⚠ (#R299) …AND WITH NO PLACE NAMED IT ASKED `geocode('')`, whose documented answer is the last place or THE MAP CENTRE
             (js/atlas-geo-resolve.js): 「到達圏」 alone drew an area around whatever was on screen and reported it. A name, a coordinate or the reader's own pinned point — otherwise the question comes back. */
          const _org=a.place||a.from||a.origin||a.center; const ll=(a.lng!=null&&a.lat!=null&&isFinite(+a.lng)&&isFinite(+a.lat))?{lng:+a.lng,lat:+a.lat,name:String(a.place||a.from||'')}:(_org?await geocode(_org):((typeof K._herePoint!=='undefined'&&K._herePoint)?K._herePoint:null)); if(!ll) return R(false, warn(markup`${whereMiss(markup`${L('From where? Give a place.','どこから？地点を指定してください。','Von wo? Ort angeben.','Откуда? Укажите место.','¿Desde dónde? Indica un lugar.')} ${a.place||a.from||''}`, a.place||a.from||a.origin||a.center)}`));
          const rawM=String(a.mode||a.profile||a.by||'').toLowerCase();
          if(/transit|train|rail|metro|subway|tram|bus|ferry|電車|鉄道|地下鉄|列車|バス|フェリー|公共/.test(rawM)){   /* (#R91) rail reachability isochrone */
            const implicitMode = /metro|subway|地下鉄/.test(rawM) ? 'SUBWAY' : /tram/.test(rawM) ? 'TRAM'
              : /bus|バス/.test(rawM) ? 'BUS' : /ferry|フェリー/.test(rawM) ? 'FERRY'
              : /train|rail|電車|鉄道|列車/.test(rawM) ? 'RAIL' : null;
            const transitModes = a.transitModes?.length ? a.transitModes : implicitMode ? [implicitMode] : undefined;
            const constrained = a.departAt != null || a.timeZone != null || a.transitModes?.length || a.agencyName || a.maxWalkM != null;
            let tmin=Array.isArray(a.minutes)?Math.max.apply(null,a.minutes.map(Number)):(+a.minutes||+a.time||+a.mins||60);
            try{ GE().camera.flyTo({center:[ll.lng,ll.lat],zoom:Math.max(8,11-tmin/20)}); }catch(_){}
            /* ══ THE PUBLISHERS' TIMETABLES FIRST (js/transit-planner.js): a reach that follows the real departures of the day,
               transfers included, walking (or cycling, "access":"bike") to and from stops — NOT the OSM-rail speed estimate below, which stays only where no shipped timetable covers the point. */
            try{ await window.IntMapLazy.need('transitTimetable'); const TT=window.IntMapTransitTimetable;
              if(TT&&TT.covers(ll)){
                const _mm=(Array.isArray(a.minutes)?a.minutes.map(Number):[tmin]).filter(x=>isFinite(x)&&x>0&&x<=120);
                const _tt=await TT.reach({ origin:ll, minutes:_mm.length?_mm:[60], time:a.departAt, timeZone:a.timeZone, transitModes,
                  agencyName:a.agencyName, maxWalkM:a.maxWalkM, mode:/bike|bicycle|cycl|自転車/.test(String(a.access||''))?'bike':'walk' });
                if (_tt?.reason === 'invalid-time') return R(false, warn(L('Give a valid departure date and time with its UTC offset.', '出発日時を UTC オフセット付きで指定してください。')));
                if(_tt&&_tt.reason==='date-outside-window') return R(false, warn(esc(L('That date is outside the published timetable we hold ('+_tt.window.start+' to '+_tt.window.end+') — choose a date inside it.','その日付は保持している公表時刻表の範囲外です（'+_tt.window.start+'〜'+_tt.window.end+'）— この範囲の日付を指定してください。'))));
                if(_tt&&_tt.ok){ await window.IntMapLazy.need('transitReach'); const _dr=await window.IntMapTransitReach.drawTimetable(_tt);
                  if(_dr){ const _at=(_tt.attribution||[]).map(x=>L('Timetables','時刻表')+': '+x.publisher+', '+x.licence+', '+x.via).join(' / ');
                    const _bd=_tt.crossesBorder?(L(' It runs over a border: reachable in '+_tt.countries.join(', ')+'.',' 国境をまたいで到達できます: '+_tt.countries.join('、')+'。')):'';
                    const conditions = [
                      _tt.passengerConditions?.includes('phone-agency') && L('Some calculated travel times include boarding or alighting arranged by phone with the operator.', '一部の停留所の所要時間は、乗降時に事業者へ電話で手配する経路に基づきます。'),
                      _tt.passengerConditions?.includes('coordinate-with-driver') && L('Some calculated travel times include boarding or alighting arranged with the driver.', '一部の停留所の所要時間は、乗降時に運転手へ申し出る経路に基づきます。'),
                      _tt.mappedTransferStops > 0 && L('Some transfers use mapped walking links (© OpenStreetMap contributors, ODbL).', '一部の乗換は徒歩網を使用しています（© OpenStreetMap contributors、ODbL）。'),
                      _tt.frequencyDependentStops > 0 && L('Some stops rely on frequency service with a wait estimated at half the published headway.', '一部の停留所への到達では、頻度運行の待ち時間を公表間隔の半分と見積もっています。'),
                    ].filter(Boolean);
                    return R(true, note(icon('train')+' '+esc(ll.name||a.place||'')+' — '+esc(_tt.minutes.join(' / '))+' '+L('min by public transport (timetable)','分・公共交通の到達圏（時刻表）'))
                      +note(_tt.stops.length+' '+esc(L('stops reached on the '+_tt.date+' timetable (scheduled departures, transfers included — not live: no real-time feed is read). The rest of each budget is walked (or cycled), a straight-line estimate, so the outline is an approximation of street reach.',' か所の停留所に到達（'+_tt.date+'の公表時刻表・乗換込み。リアルタイム情報は取得していないため遅延は反映されません）。残りの時間は徒歩（または自転車）で、直線距離からの目安のため外形は道路到達の近似です。'))+esc(_bd)+(_at?(' '+esc(_at)+'.'):'')) + markup`${conditions.map((text) => note(esc(text)))}`); } } } }catch(_){}
            if (constrained || (implicitMode && implicitMode !== 'RAIL')) return R(false, warn(L('No published timetable area could be confirmed for those conditions.', 'その条件で到達できる範囲を公表時刻表で確認できませんでした。')));
            let tr=null; try{ await window.IntMapLazy.need('transitReach'); tr=await window.IntMapTransitReach.open({lng:ll.lng,lat:ll.lat},tmin); }catch(_){}
            if(tr&&tr.ok) return R(true, note(icon('train')+' '+esc(ll.name||a.place||'')+' — '+Number(tr.minutes)+' '+L('min by rail','分・鉄道到達圏','Min per Bahn','мин по ж/д','min en tren'))+note(tr.stations.length+' '+L('stations reachable within the time budget, riding the REAL OSM rail network (edge time = length ÷ line-class speed) — colored green→orange by minutes. Not a live timetable.','駅に時間内で到達可能。実在のOSM鉄道網を辿り（所要＝距離÷路線種別速度）、緑→橙で所要時間を色分け。実時刻表ではありません。','Bahnhöfe im Zeitbudget erreichbar (echtes OSM-Bahnnetz).','станций достижимо (реальная ж/д сеть OSM).','estaciones alcanzables (red ferroviaria real OSM).')));
            return R(false, warn(withIcons(L('No rail reachable here in that time (or the rail-data service is busy). Try a point nearer a station, or {icon:car}/{icon:walk}.','この時間で到達できる鉄道が見つかりません（またはデータ混雑）。駅の近くや車・徒歩をお試しください。','Kein Bahnnetz erreichbar.','Ж/д недоступна.','Sin ferrocarril alcanzable.'))));
          }
          const mode=/walk|foot|徒歩|pedestr|zu ?fu|пешк|a ?pie/.test(rawM)?'pedestrian':(/bike|bicycle|cycl|自転車|\brad\b|вело|bici/.test(rawM)?'bicycle':'auto');
          let mins=[]; if(Array.isArray(a.minutes)) mins=a.minutes.map(Number); else if(a.minutes!=null) mins=[+a.minutes]; else if(a.time!=null) mins=[+a.time]; else if(a.mins!=null) mins=[+a.mins];
          const _asked=mins.length; mins=mins.filter(x=>isFinite(x)&&x>0&&x<=120); if(!mins.length&&_asked) return R(false, warn(L('The reachable area is computed for 1 to 120 minutes — ask again inside that range.','到達圏は1〜120分の範囲で計算します。その範囲で指定してください。','Erreichbarkeit wird für 1 bis 120 Minuten berechnet — bitte in diesem Bereich fragen.','Зона доступности считается на 1–120 минут — укажите время в этом диапазоне.','El área alcanzable se calcula de 1 a 120 minutos — pídelo dentro de ese rango.')));   /* ⚠ (#R278) it used to silently fall back to [15,30] here, so 「3時間で行ける範囲」 drew a 30-minute area under a ✓ — the same lie as the circle */ if(!mins.length) mins=[15,30];
          try{ GE().camera.flyTo({center:[ll.lng,ll.lat],zoom:Math.max(9,12-Math.max.apply(null,mins)/15)}); }catch(_){}
          let r=null; try{ r=await window.IntMapIsochrone.run({lng:ll.lng,lat:ll.lat},{mode,minutes:mins}); }catch(_){}
          const ic=mode==='pedestrian'?icon('walk'):mode==='bicycle'?icon('bicycle'):icon('car');
          if(r&&r.ok) return R(true, note(icon('target')+' '+ic+' '+esc(ll.name||a.place||'')+' — '+esc(r.minutes.join(' / '))+' '+L('min reachable','分の到達圏','Min erreichbar','мин зона','min alcanzable'))
            +note(withIcons(L('Reachable area along the REAL road network (Valhalla / OpenStreetMap) — drive / walk / cycle, not a distance circle. Adjust mode & time in the {icon:target} panel.','実際の道路網に沿った到達圏（Valhalla／OpenStreetMap）— 車・徒歩・自転車で、距離の円ではありません。モードと時間は{icon:target}パネルで調整できます。','Erreichbarkeit entlang des echten Straßennetzes (Valhalla/OSM) — Auto/Fuß/Rad, kein Distanzkreis.','Зона доступности по реальной дорожной сети (Valhalla/OSM) — авто/пешком/вело, не круг.','Área alcanzable por la red vial real (Valhalla/OSM) — coche/pie/bici, no un círculo.'))));
          return R(false, warn(((r&&r.reason==='render')?L('The reachable area was computed, but the map layer could not be created (the map style was still loading) — try again in a moment.','到達圏は計算できましたが、地図レイヤーを作成できませんでした（地図の読み込み中）— 少し待って再試行してください。','Die Erreichbarkeit wurde berechnet, aber die Kartenebene konnte nicht angelegt werden (Kartenstil lädt noch) — gleich erneut versuchen.','Зона доступности рассчитана, но слой карты не удалось создать (стиль карты ещё загружается) — повторите через момент.','El área alcanzable se calculó, pero no se pudo crear la capa del mapa (el estilo aún se está cargando) — inténtalo en un momento.'):L('Could not compute the reachable area (routing service busy) — try again.','到達圏を算出できませんでした（サービス混雑）— 再試行してください。','Erreichbarkeit fehlgeschlagen — erneut versuchen.','Не удалось рассчитать — попробуйте снова.','No se pudo calcular — reintenta.')))); }
    },
  },
  {
    /* (atlas-completion) observed by `seaRoute` — the sea-route engine's own state for THIS call's operation — not by
       `route`, which reads the land router (js/routing.js) and so called a drawn sea route 「no_route」 and a stale land
       route 「ok」. It draws the route on the map, so it promises the route and the map — what it verifies; the panel it opens is not. */
    row: ['routing.setEndpoints',       'route',          '',                                                            'routing', 'seaRoute','map.route',              'route,map',           'session', 'none',   'place',    ''],
    ui: { none: '2026-11-16' },
    doc: [
      { in: 'tools-panels', at: 70, text: '{"type":"route","from":str,"to":str} = MARITIME/sea route only (ships); ' },
    ],
    catalogueSilent: '2026-09-18',   /* ㉓'s ledger (#R802, measured that day): its `doc` does not yet name its own subject in both en and jp — delete this line when it does */
    schema: () => ({ type: 'object', properties: { from: str(), to: str() }, required: ['from', 'to'] }), /* `route` = the MARITIME route */
    async run(a, dctx, K) { const geocode = K.geocode, GE = K.GE, L = K.L, esc = K.esc, whereMiss = K.whereMiss;
      /* ⚠ (atlas-completion) BOTH ENDS, OR NOTHING. A route needs two points; one resolved end used to set a start on the
         panel and report ok:true. And the answer waits for the route: IntMapRoute.run() resolves after the search AND the
         drawing, and its operation id travels in meta.seaRoute so the verdict reads THIS run, not an older route. */
      const A = await geocode(a.from), B = await geocode(a.to);
      if (!A || !B) {
        const miss = [!A ? a.from : null, !B ? a.to : null].filter((x) => x != null && String(x).trim());
        const need = L('Need start & destination', '始点と終点が必要', 'Start & Ziel nötig', 'Нужны старт и финиш', 'Origen y destino');
        return R(false, warn(miss.length ? markup`${miss.map((m, i) => markup`${i ? ' ' : ''}${whereMiss(markup`${need}`, m)}`)}` : esc(need)), { meta: { code: 'PLACE_NOT_FOUND', unresolved: miss.map(String) } });
      }
      const SR = window.IntMapRoute;
      if (!SR || typeof SR.run !== 'function') return R(false, warn(L('The sea-route engine is not available.', '海路の計算機能を利用できません。')), { meta: { code: 'unavailable' } });
      try { if (SR.open) SR.open(); } catch (_) { }
      let r = null;
      try { r = await SR.run({ from: [A.lng, A.lat], to: [B.lng, B.lat] }); } catch (_) { r = { ok: false, opId: null, reason: 'error' }; }
      try { GE().camera.fitBounds([[Math.min(A.lng, B.lng), Math.min(A.lat, B.lat)], [Math.max(A.lng, B.lng), Math.max(A.lat, B.lat)]], { padding: 80, duration: 900 }); } catch (_) { }
      const meta = { seaRoute: { opId: r && r.opId != null ? r.opId : null, km: (r && r.km) || null, reason: (r && r.reason) || null } };
      const head = icon('ship') + ' ' + esc(L('Sea route', '海路', 'Seeroute', 'Морской путь', 'Ruta marítima')) + ': ' + esc(A.name || a.from || '') + ' → ' + esc(B.name || a.to || '');
      /* computed but not on the map is the verdict's to call (partial / not_rendered), read from the engine's state */
      if (r && (r.ok || r.reason === 'not_rendered')) return R(true, note(head + (r.km ? ' · ' + Math.round(r.km).toLocaleString() + ' km' : '')), { meta });
      const why = { on_land: L('no navigable water near one of the points', '一方の地点の近くに航行可能な海域がありません'),
        no_sea_route: L('no sea route connects the two points', '2 地点を結ぶ海路がありません'),
        no_land_data: L('the land mask is not loaded yet — try again', '陸地データの読み込み中です。再試行してください'),
        superseded: L('a newer route replaced this one before it finished', '完了前に新しいルートに置き換えられました') }[r && r.reason] || L('the route could not be computed', 'ルートを計算できませんでした');
      return R(false, warn(head + ' — ' + esc(why)), { meta: Object.assign({ code: (r && r.reason) || 'failed' }, meta) });
    },
  },
  {
    row: ['routing.optimizeStops',      'optimizeRoute',  'tsp,multiStop,optimize,optimizeStops',                        'routing', 'route',   'map.route',              'route,map,panel',     'session', 'none',   'points',   ''],
    ui: { none: '2026-11-16' },
    doc: [
      { in: 'more-features', at: 110, text: '{"type":"optimizeRoute","places"?:[str,…] (2-12 stops; omit to use the pins already on the map),"mode"?:"driving"|"walking"|"cycling"} = the SHORTEST ORDER to visit several places (nearest-neighbour + 2-opt), then actually routed on the OSM road network (OSRM) with the total distance and time; the first stop is kept as the start. Use for 「A・B・Cを最短で回る順番」, "best order to visit X, Y and Z", "optimize this trip".\n' + 'OBJECT MANAGER: ' },
    ],
    schema: () => ({ type: 'object', properties: { places: loose(), points: loose(), stops: loose(), mode: str(), profile: str() }, anyOf: [{ required: ['places'] }, { required: ['points'] }, { required: ['stops'] }] }), /* `optimizeRoute` */
    async run(a, dctx, K) { const geocode = K.geocode, HOST = K.HOST, L = K.L, _tspOrder = K._tspOrder, esc = K.esc, GE = K.GE;
      {
          let names=[]; if(Array.isArray(a.places)) names=a.places; else if(Array.isArray(a.points)) names=a.points; else if(Array.isArray(a.stops)) names=a.stops; else if(typeof a.places==='string') names=a.places.split(/[,、，]/); else if(typeof a.stops==='string') names=a.stops.split(/[,、，]/);
          names=names.map(x=>String(x).trim()).filter(Boolean).slice(0,12);
          const rawM2=String(a.mode||a.profile||'').toLowerCase(); const mode2=/walk|foot|徒歩|zu ?fu|пешк|a ?pie/.test(rawM2)?'walking':(/bike|bicycle|cycl|自転車|\brad\b|вело|bici/.test(rawM2)?'cycling':'driving');
          let pts=[];
          if(names.length){ for(const nm of names){ try{ const g=await geocode(nm); if(g) pts.push({lng:g.lng,lat:g.lat,name:g.name||nm}); }catch(_){} } }
          else if(typeof HOST.userPins!=='undefined' && HOST.userPins && HOST.userPins.length>=2){ pts=HOST.userPins.map((p,i)=>({lng:p.lng,lat:p.lat,name:L('Pin','ピン','Pin','Метка','Pin')+' '+(i+1)})); }
          if(pts.length<2) return R(false, warn(L('Give me at least 2 places to visit (comma-separated), or drop pins first.','巡回する地点を2つ以上（カンマ区切り）指定するか、先にピンを置いてください。','Mind. 2 Orte (kommagetrennt) angeben oder Pins setzen.','Укажите ≥2 места через запятую или поставьте метки.','Indica ≥2 lugares separados por comas o coloca pines.')));
          const ord=_tspOrder(pts); const seq=ord.map(i=>pts[i]);
          const mi=mode2==='walking'?icon('walk'):mode2==='cycling'?icon('bicycle'):icon('car');
          let r=null; try{ r=await window.IntMapRouting.route({lng:seq[0].lng,lat:seq[0].lat},{lng:seq[seq.length-1].lng,lat:seq[seq.length-1].lat},{mode:mode2,via:seq.slice(1,-1).map(p=>({lng:p.lng,lat:p.lat}))}); }catch(_){}
          const listHtml=seq.map((p,i)=>'<div style="display:flex;gap:8px;align-items:baseline;padding:3px 0;border-top:1px solid rgba(128,128,128,0.1);"><span style="flex:0 0 auto;width:20px;height:20px;border-radius:50%;background:var(--primary-fill);color:#fff;font-size:11px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;">'+(i+1)+'</span><span style="flex:1;min-width:0;font-size:12.5px;">'+esc(p.name)+'</span></div>').join('');
          let summ=''; if(r&&r.ok&&r.distance!=null){ const km=r.distance/1000, mn=Math.round(r.duration/60), h=Math.floor(mn/60), rm=mn%60; summ=mi+' <b>'+(h?(h+' h '+rm+' min'):(mn+' min'))+'</b> · '+(km<10?km.toFixed(1):Math.round(km).toLocaleString())+' km'; }
          else { try{ GE().camera.fitBounds([[Math.min.apply(null,seq.map(p=>p.lng)),Math.min.apply(null,seq.map(p=>p.lat))],[Math.max.apply(null,seq.map(p=>p.lng)),Math.max.apply(null,seq.map(p=>p.lat))]],{padding:70,duration:900}); }catch(_){} }
          return R(true, note(icon('compass')+' '+L('Optimized order','最短順路','Optimierte Reihenfolge','Оптимальный порядок','Orden óptimo')+' · '+pts.length+' '+L('stops','地点','Stopps','точек','paradas'))
            +(summ?('<div style="font-size:13px;margin:3px 0 4px;">'+summ+'</div>'):'')
            +'<div>'+listHtml+'</div>'
            +note(r&&r.ok? L('Ordered shortest-first (nearest-neighbor + 2-opt), then driven on the OSM road network (OSRM). The first stop is fixed as the start.','最近傍＋2-optで最短順に並べ替え、OSMの道路網（OSRM）で経路化。最初の地点を起点に固定します。','Kürzeste Reihenfolge (Nächster-Nachbar + 2-opt), auf dem OSM-Straßennetz (OSRM).','Кратчайший порядок (ближайший сосед + 2-opt) по дорожной сети OSM (OSRM).','Orden más corto (vecino más cercano + 2-opt) por la red vial OSM (OSRM).')
              : L('Ordered shortest-first (nearest-neighbor + 2-opt). Road routing is busy — the optimized ORDER is shown; try again for the drawn route.','最近傍＋2-optで最短順に並べ替えました。道路経路サービスが混雑中 — 順路は表示済み、描画は再試行してください。','Reihenfolge optimiert; Straßenrouting ausgelastet.','Порядок оптимизирован; дорожный маршрут занят.','Orden optimizado; el enrutamiento está ocupado.'))); }
    },
  },
  {
    row: ['routing.route',              'directions',     'roadRoute,navigate,drivingRoute,walkingRoute,transitRoute',   'routing', 'route',   'map.route',              'route,map,panel',     'session', 'none',   'place',    'routeUi'],
    commands: ['tool.directions'],
    phrases: () => ['電車で', '鉄道で', '電車で行く', '電車で行き', '鉄道で行き', '乗り換え', '何時の便', '何時発'].concat(['by train', 'by rail', 'train timetable', 'train departure', 'transit itinerary']),
    ui: { at: ['.lst-toolrow[data-act="tool.directions"]', '#route-panel .rtp-go'] },
    /* `directions` — both endpoints, in any of the spellings the case reads for the destination */
    doc: [
      { in: 'tools-panels', at: 60, text: '{"type":"directions","from":str|station,"to":str|station,"mode"?:"driving"|"walking"|"cycling"|"transit","via"?:[str|station,…],"time"?:"ISO date-time with offset or local wall time at the departure/arrival endpoint","timeZone"?:str (IANA zone for local wall time),"arriveBy"?:bool (true = "time" is the ARRIVAL deadline, e.g. "9時までに着きたい" — transit only),"avoid"?:["toll"|"motorway"|"ferry",…] (driving only — e.g. "有料道路を避けて" → ["toll"], "高速を使わずに" → ["motorway"]),"avoidAreas"?:[[[lng,lat],…closed ring…],…] (areas the route MUST NOT enter — road modes only, honoured through Valhalla; each ring is [lng,lat] pairs, first point repeated last),"transitModes"?:[str,…] (broad RAIL, SUBWAY, TRAM, BUS or FERRY, or specific HIGHSPEED_RAIL, LONG_DISTANCE_TRAIN, NIGHT_RAIL, REGIONAL_RAIL or a published GTFS code as a string. "高速鉄道だけ" → ["HIGHSPEED_RAIL"], "電車だけで" → ["RAIL"]),"agencyName"?:str (transit only, the requested operator), "maxWalkM"?:num (transit only — the furthest the traveler will walk to or from a stop, in meters: "あまり歩きたくない" → 400)} = REAL Google/Apple-Maps-style directions: driving/walking/cycling via OSRM (turn-by-turn on OpenStreetMap) OR — with mode "transit" (train / 電車 / 鉄道 / subway / bus / 公共交通) — public-transit routing over licensed operator timetables that verifies the arrival deadline and permitted modes, drawing each leg color-coded (walk dotted, rail blue, subway orange, tram green, bus purple) with a transfer-by-transfer leg list. ALWAYS pass mode:"transit" when the user says train/電車/鉄道/subway/bus/公共交通 — never silently route them on roads. Use for "東京から大阪への経路", "電車で新宿から横浜", "directions from A to B", "how do I get from X to Y by train". When the user wants to see their transit route, request geometry:"published" first; "itinerary" allows explicitly labelled stop-sequence sketches when sufficient for the request. For intercity rail requests naming cities, use the operator’s service to establish the boarding and alighting stations. Pass each verified station as {stableId} from the conversation ledger or {name,lng,lat,aliases?,stationBounds?} from the source. Include stopRefs:[{id,publicationId? or archiveUrl?}] for stop IDs observed in their exact publication. Via points are mandatory in the given order. If bundled timetables cannot supply the journey or required alignment, observed.next carries the same ordered places and service-day basis into web.fetchFile. Verify coverage and reuse rights with the publisher using routeDiagnostics.known as leads, use published station spellings or IDs in the selector, and draw the resulting saved line by feature ID and version. ' },
    ],
    /* #R115: non-equivalent substitutions the planner has actually made, recorded so it cannot make them again */
    policy: { forbidden: ['sim.flyAnimate', 'map.drawLine'] },
    chips: 'map.route',   /* the map's on/off chip a completed run switches (js/atlas-console.js _ovlOf) */
    schema: () => ({ type: 'object', properties: { from: routeEndpointSchema(), to: routeEndpointSchema(), place: routeEndpointSchema(), destination: routeEndpointSchema(), via: list(routeEndpointSchema()), mode: str(), profile: str(), time: str(), timeZone: str(), datetime: str(), depart: str(), arrive: str(), arriveBy: bool(), avoid: loose(), avoids: loose(), exclude: loose(), avoidArea: list(), avoidAreas: list(), transitModes: list(str()), agencyName: str(), maxWalkM: num(0), geometry: one('published', 'itinerary') }, anyOf: [{ required: ['from', 'to'] }, { required: ['from', 'place'] }, { required: ['from', 'destination'] }] }),
    async run(a, dctx, K) { const L = K.L, geocode = K.geocode, GE = K.GE, HOST = K.HOST, esc = K.esc;
      {
          /* (#R85d) FULL Google/Apple-Maps-style routing UI INSIDE the Atlas message — NO popup ("よけいなポップアップを
             増設するな。Atlas内のメッセージでUIやれ"). */
          /* ⚠⚠ (#R296) 「交通手段選択タブを表示しないように」「返答の冒頭の文言は削除」 — both were the header:
             the question restated and a second mode switch in a transcript. EMPTIED not deleted: six branches prefix it. */
          /* ⚠⚠ (#R299) A BARE 「経路案内」 OPENS THE PANEL — the parser rule that lands here says so in as many words («open the empty
             directions panel»), and this branch only ever printed a sentence: the one ask that is a REQUEST FOR THE TOOL got told to type more. `IntMapRouteUI` is lazy — fetched as js/map-ui.js's row does. */
          if(!a.from&&!a.to&&!a.place){ let ok=false; try{ await window.IntMapLazy.need('routeUi'); ok=!!(window.IntMapRouteUI&&window.IntMapRouteUI.open()); }catch(_){}
            return R(ok, note(icon('compass')+' '+L('Tell me a start and destination — e.g. "directions from Tokyo to Osaka" or "電車で新宿から横浜".','出発地と目的地を教えてください（例：「東京から大阪への経路」「電車で新宿から横浜」）。','Nenne Start und Ziel.','Укажите начало и цель.','Dime origen y destino.'))+(ok?note(L('The route planner is open on the map — fill in the two fields there, or say the places here.','経路パネルを地図上に開きました。パネルに入力するか、ここで地点を伝えてください。','Der Routenplaner ist geöffnet — dort ausfüllen oder die Orte hier nennen.','Планировщик маршрута открыт — заполните поля там или назовите места здесь.','El planificador de rutas está abierto — complétalo allí o dime los lugares aquí.')):''), {meta:{panelOnly:ok,code:ok?'ok':'unavailable'}}); }
          /* (#R125) endpoint resolution hardened for rail asks: an exact Shinkansen-station name resolves to the
             REAL station (geocode fuzzy-matched 仙台駅 to a POI named 仙太鮨…), and a query ending in 駅/station
             whose non-station hit does not contain the base name retries with the base (city) name. */
          const _geoEP=async (input)=>{
            const q = text(typeof input === 'string' ? input : input?.name);
            const stableId = text(input?.stableId);
            if (stableId) {
              const known = K.GLEDGER?.resolve(stableId);
              return known?.stableId === stableId && isStation(known) && validCoordinatePair(known.lng, known.lat) ? known : null;
            }
            if(!q) return null;
            if (typeof input !== 'string') {
              if (validCoordinatePair(input.lng, input.lat)) return { name:q, lng:input.lng, lat:input.lat, kind:'station' };
              if (input.lng != null || input.lat != null) return null;
            }
            const known = K.GLEDGER?.resolve(q);
            if (isStation(known) && validCoordinatePair(known.lng, known.lat)) return known;
            if (typeof input !== 'string') {
              let verified = null;
              try { verified = await geocode(q, { disambiguate:true }); } catch (_) {}
              return isStation(verified) && validCoordinatePair(verified.lng, verified.lat) ? verified : null;
            }
            try{ const st=window.IntMapRouting.stationLL&&window.IntMapRouting.stationLL(q); if(st) return {...st,kind:'station'}; }catch(_){}
            let g=null; try{ g=await geocode(q); }catch(_){}
            const m=q.match(/^(.{2,}?)(駅|\s+station)$/i);
            if(m){ const base=m[1].trim();
              if(!g||(!isStation(g)&&g.name&&String(g.name).indexOf(base)<0)){ try{ const g2=await geocode(base); if(g2) g=g2; }catch(_){} } }
            /* (#R126) 経路10-10 §6.3: SAME-NAME disambiguation — if the hit is far from the current view (>500 km)
               and a same-name candidate exists near the view, prefer the near one ("Potsdam" from a Germany view must
               be Potsdam DE, not Potsdam NY; verified the old path picked the US village). */
            try{ if(g&&GE().hasRenderer()&&GE().camera.getCenter){ const c=GE().camera.getCenter(); const dKm=(a,b)=>{const R=6371,x=(b[0]-a[0])*Math.PI/180*Math.cos((a[1]+b[1])/2*Math.PI/180),y=(b[1]-a[1])*Math.PI/180;return R*Math.sqrt(x*x+y*y);};
              if(dKm([c.lng,c.lat],[+g.lng,+g.lat])>500&&window.IntMapRouting.geoNear){ const n=await window.IntMapRouting.geoNear(q);
                if(n&&dKm([c.lng,c.lat],[+n.lng,+n.lat])<dKm([c.lng,c.lat],[+g.lng,+g.lat])/3) g=n; } } }catch(_){}
            return validCoordinatePair(g?.lng, g?.lat) ? g : null; };
          const A=await _geoEP(a.from); const B=await _geoEP(a.to||a.place||a.destination);   /* the journey rides on the result (js/atlas-result-facts.js routeFacts) — with only the cards, Atlas re-ran the route seven times for the duration */
          const rawMode=String(a.mode||a.profile||(a.type==='walkingRoute'?'walking':a.type==='transitRoute'?'transit':'')).toLowerCase();
          const isTr=/transit|train|rail|public|metro|subway|tram|bus|ferry|電車|鉄道|地下鉄|バス|公共|列車/.test(rawMode);
          const mode=isTr?'transit':(({car:'driving',drive:'driving',driving:'driving',foot:'walking',walk:'walking',walking:'walking',bike:'cycling',cycle:'cycling',cycling:'cycling'})[rawMode]||'driving');
          /* (#R296) still recorded: a follow-up 「徒歩で」 re-routes the last journey through this. */
          K._lastRouteCtx={from:a.from,to:(a.to||a.place||a.destination),via:a.via};
          const _hdr='';
          if(!A||!B) return R(false, _hdr+warn(L('Could not find one of those places','地点を特定できませんでした','Ort nicht gefunden','Место не найдено','Lugar no encontrado')),
            {meta:{code:'unresolved_endpoint',unresolved:[!A&&a.from,!B&&(a.to||a.place||a.destination)].filter(Boolean)}});
          const required=Array.isArray(a.via)?a.via:[];
          const via=await Promise.all(required.map(_geoEP));
          const unresolved=required.filter((_,i)=>!via[i] || !Number.isFinite(+via[i].lng) || !Number.isFinite(+via[i].lat));
          if(unresolved.length) return R(false, warn(esc(L('Could not locate the required waypoints', '必須の経由地を特定できませんでした'))+' · '+esc(unresolved.map((input) => typeof input === 'string' ? input : input?.name || input?.stableId || '').join(' / '))),
            {meta:{code:'unresolved_waypoint',unresolved}});
          /* (#R132) §7.3: parse an avoid list (array or comma/space string) → toll/motorway/ferry for OSRM exclude= */
          let _avoid=null; { let av=a.avoid||a.avoids||a.exclude; if(typeof av==='string') av=av.split(/[,、\s]+/); if(Array.isArray(av)){ _avoid=av.map(x=>{ x=String(x).toLowerCase(); return /toll|有料/.test(x)?'toll':/motorway|highway|freeway|高速/.test(x)?'motorway':/ferry|フェリー/.test(x)?'ferry':''; }).filter(Boolean); if(!_avoid.length) _avoid=null; } }
          /* (#R184) the three request-shaping options this round added, passed straight through:
             a keep-out AREA (Valhalla exclude_polygons — road modes only), the transit modes MOTIS may
             use, and a walking cap. Each is validated here rather than trusted, because they come from
             a planner's JSON. */
          const _areas=(Array.isArray(a.avoidAreas)?a.avoidAreas:(a.avoidArea?[a.avoidArea]:[]))
            .map(r2=>Array.isArray(r2)?r2.filter(p=>Array.isArray(p)&&isFinite(+p[0])&&isFinite(+p[1])).map(p=>[+p[0],+p[1]]):[])
            .filter(r2=>r2.length>=4).slice(0,8);
          const implicitTransitMode={
            train:'RAIL', rail:'RAIL', 電車:'RAIL', 鉄道:'RAIL', 列車:'RAIL',
            subway:'SUBWAY', metro:'SUBWAY', 地下鉄:'SUBWAY', tram:'TRAM', bus:'BUS', バス:'BUS', ferry:'FERRY',
          }[rawMode];
          const hasTransitModes=Array.isArray(a.transitModes)||!!implicitTransitMode;
          const _tmodes=(Array.isArray(a.transitModes)?a.transitModes:implicitTransitMode?[implicitTransitMode]:[])
            .map((value) => text(value).toUpperCase()).filter(Boolean);
          const _mw=(a.maxWalkM!=null&&isFinite(+a.maxWalkM)&&+a.maxWalkM>=0)?Math.min(5000,+a.maxWalkM):null;
          /* Keep the route endpoint tolerance for geocoder jitter. The actual
             boundaries sent to the provider keep their full coordinate precision. */
          const agencyName=isTr ? text(a.agencyName) : '';
          const timeZone=isTr ? text(a.timeZone) : '';
          const target={from:routeEndpoint(A,a.from),to:routeEndpoint(B,a.to||a.place||a.destination),via:via.map((stop,i)=>routeEndpoint(stop,required[i])),mode};
          const evidenceKey = [target.from, ...target.via, target.to].map(({stableId, stopRefs}) => [stableId || '',
            (stopRefs || []).map(({id, publicationId, archiveUrl}) => JSON.stringify([publicationId, archiveUrl, id])).sort()]);
          const time = a.time || a.datetime || a.depart || a.arrive;
          const arriveBy = !!(a.arriveBy || a.arrive);
          const coordinates = [A, ...via, B].map(({ lng, lat }) => (+lng).toFixed(4) + ',' + (+lat).toFixed(4)).join(';');
          const areaKey = _areas.length ? JSON.stringify([...new Set(_areas.map(routeAreaKey))].sort()) : '-';
          const _jKey = 'routing.route|' + mode + '|' + [
            coordinates, [...new Set(_avoid || [])].sort().join(',') || '-',
            hasTransitModes ? [...new Set(_tmodes)].sort().join(',') : '-', _mw ?? '-', areaKey, time || '-',
            arriveBy ? 'arrive' : 'depart',
          ].join('|') + (isTr && a.geometry ? '|' + a.geometry : '') +
            (agencyName ? '|agency:' + encodeURIComponent(agencyName) : '') +
            (timeZone ? '|zone:' + encodeURIComponent(timeZone) : '') +
            (isTr && evidenceKey.some(([stableId, refs]) => stableId || refs.length) ? '|station:' + JSON.stringify(evidenceKey) : '');
          let r=null; try{ r=await window.IntMapRouting.route(target.from,target.to,
            Object.assign({mode,via:target.via,geometry:isTr?a.geometry:undefined,time,arriveBy,avoid:_avoid},
              agencyName?{agencyName}:{}, timeZone?{timeZone}:{}, _areas.length?{avoidAreas:_areas}:{},
              hasTransitModes?{transitModes:_tmodes}:{},
              _mw!=null?{maxWalkM:_mw}:{})); }catch(_){}
          const resultMeta={resultKey:_jKey,routeDrawing:r?.drawing,routeTarget:target,routeDiagnostics:r?.diagnostics};
          const routeRequest={...target,...(agencyName && {agencyName}),...(timeZone && {timeZone}),time,arriveBy,
            transitModes:hasTransitModes?_tmodes:undefined,geometry:a.geometry,avoid:_avoid,avoidAreas:_areas,maxWalkM:_mw};
          const next=publishedShapeHandoff(routeRequest,r);
          const resultFacts={routeRequest,route:routeFacts(r),routeDiagnostics:r?.diagnostics,...(next&&{next})};
          if(r?.ok&&r.transit){
            const totMin=Math.round(r.duration/60), hrs=Math.floor(totMin/60), rem=totMin%60, dur=hrs?(hrs+' h '+rem+' min'):(totMin+' min'); const tf=Number(r.transfers)||0;
            const _ic=m=>{ m=String(m||'').toUpperCase(); return /WALK|FOOT/.test(m)?icon('walk'):/SUBWAY|METRO/.test(m)?icon('train'):/TRAM|LIGHT_RAIL|STREETCAR/.test(m)?icon('train'):/BUS|COACH/.test(m)?icon('bus'):/FERRY|BOAT/.test(m)?icon('ship'):/HIGHSPEED|LONG_DISTANCE/.test(m)?icon('train'):/RAIL|TRAIN|REGIONAL|SUBURBAN|NIGHT/.test(m)?icon('train'):icon('train'); };
            const _tm=iso=>{ try{ const d=new Date(iso); return isFinite(d.getTime())?d.toLocaleTimeString(IntMapLang.locale(HOST.lang,"en-GB"),{hour:'2-digit',minute:'2-digit'}):''; }catch(_){ return ''; } };
            const seq=(r.legs||[]).map(l=>_ic(l.mode)+(l.route&&!l.walk?(' '+esc(l.route)):'')).join(' → ');
            /* ⚠ (#R291) NOT WRITTEN HERE ANY MORE (§17): this and js/routing.js's `legRows()` had drifted apart — Atlas badged a live leg, the panel did not. */
            const _cardOpt=()=>({lang:HOST.lang,units:(typeof HOST.unitMode!=='undefined'?HOST.unitMode:'metric'),tz:(HOST.userTZ&&HOST.userTZ!=='auto')?HOST.userTZ:''});
            const _legRow=(l)=>window.IntMapRouteCards.legRows([l],_cardOpt());
            const legHtml=(r.legs||[]).map(_legRow).join('');
            const summ=r.railEstimate?('<b>~'+dur+'</b> · '+Math.round(r.railKm).toLocaleString()+' km'+(r.lines&&r.lines.length?(' · '+r.lines.slice(0,3).map(esc).join(' → ')):(' '+L('by rail','鉄道','per Bahn','по ж/д','por vía')))):('<b>'+(r.jrEstimate?'~':'')+dur+'</b> · '+tf+' '+L('transfer'+(tf===1?'':'s'),'回乗換','Umst.','пересадок','transb.')+(r.startTime?(' · '+_tm(r.startTime)+'→'+_tm(r.endTime)):''));
            /* (#R86) list EVERY alternative itinerary (Google/Apple-Maps style — the Berlin→Amsterdam screenshot); the
               selected one is expanded, tapping another redraws it on the map via IntMapRouting.selectAlt. */
            const alts=(!r.railEstimate&&r.alternatives&&r.alternatives.length>1)?r.alternatives:null;
            let body;
            if(alts){ const selI=r.sel||0;
              /* ⚠ (#R291) the SHARED cards (§17) — one renderer, two surfaces. */
              /* ⚠ (#R298) …and the SAME SHAPE: the chosen card OPENS, exactly as it does in the panel.
                 It was a sibling block here and an in-card block there — one renderer, two layouts. */
              body=window.IntMapRouteCards.altCards(alts,Object.assign(_cardOpt(),{sel:selI,setId:r.routeSetId,transit:true,
                detail:(i2,a2)=>IntMapSafe.trusted(window.IntMapRouteCards.legRows(a2.legs,_cardOpt()))}));
            } else { body='<div style="font-size:13px;margin:3px 0 3px;">'+summ+'</div><div style="font-size:12px;margin-bottom:4px;">'+seq+'</div><div style="max-height:220px;overflow:auto;">'+legHtml+'</div>'; }
            /* the own-timetable answer: whose timetable, scheduled-not-live, which walks are estimates, and any border crossed */
            const ttNote=()=>{ const t=r.timetable||{}; const at=(t.attribution||[]).map(x=>L('Timetables','時刻表')+': '+x.publisher+', '+x.licence+', '+x.via).join(' / ');
              const bd=t.borders&&t.borders.crossings&&t.borders.crossings.length?t.borders.crossings.map(c=>{ const p=c.post; return c.from+' → '+c.to+(p&&p.name?(' ('+L('nearest border post','最寄りの国境検問所')+': '+p.name+(p.hours?', '+p.hours:'')+')'):''); }).join('; '):'';
              return L('Public-transit trip plan from the operator’s PUBLISHED TIMETABLE — scheduled departures for '+(t.date||'that day')+', not live (no real-time feed is read, so delays and cancellations are not reflected). Walks use published station connections or mapped walking links where available. Other walks are estimated from straight-line distance.','公共交通の経路は事業者が公表した時刻表に基づきます（'+(t.date||'その日')+'の定期ダイヤ）。リアルタイム情報は取得していないため、遅延・運休は反映されません。徒歩は公表された駅通路または地図上の徒歩網があれば利用し、それ以外は直線距離から見積もります。')+(bd?(' '+L('Border crossed: ','通過する国境: ')+bd+'.'):'')+(at?(' '+at+'.'):''); };
            let h=_hdr+(alts?('<div style="font-size:11px;color:var(--text-muted);margin:2px 0 5px;">'+alts.length+' '+L('options — tap one to show it on the map','件の候補 — タップで地図に表示','Optionen — zum Anzeigen antippen','вариантов — нажмите, чтобы показать','opciones — toca para ver en el mapa')+'</div>'):'')+body
              +note(r.provider==='timetable' ? esc(ttNote()) : r.jrEstimate
                ? L('Intercity Japan rail: real Shinkansen lines and stations, with times estimated from the operators’ published timetables (express pattern + service frequency) — not live times. Local segments use open GTFS (Transitous) where available; where none exists (e.g. Nagoya) they are distance-based estimates, marked as such. The line between stations is schematic.','日本の都市間鉄道: 実在の新幹線路線・停車駅に基づき、所要時間は各社の公表時刻表（速達パターン＋運行頻度）からの概算です（リアルタイムではありません）。ローカル区間は公開GTFS（Transitous）があれば実データ、無い地域（例: 名古屋圏）は距離ベースの目安と明記しています。駅間の線形は概略です。','Japan-Fernverkehr: echte Shinkansen-Linien/Bahnhöfe, Zeiten aus den veröffentlichten Fahrplänen geschätzt (kein Echtzeitfahrplan). Lokale Abschnitte per offenem GTFS, sonst gekennzeichnete Distanzschätzung. Linienverlauf zwischen Bahnhöfen schematisch.','Междугородние ж/д Японии: реальные линии и станции синкансэна, время — оценка по опубликованным расписаниям (не в реальном времени). Местные участки — открытый GTFS, иначе помеченная оценка по расстоянию. Линия между станциями схематична.','Tren interurbano de Japón: líneas y estaciones reales de Shinkansen, tiempos estimados de los horarios publicados (no en vivo). Tramos locales con GTFS abierto o estimación marcada. Trazado entre estaciones esquemático.')
                : r.railEstimate
                ? L('Routed along the REAL rail network (OpenStreetMap), naming the actual lines and stations it rides (walk to the nearest station). JR/Shinkansen publish no open timetable (GTFS), so the time is estimated from typical speeds per line class (high-speed / conventional) — not a live schedule.','実在の鉄道網（OpenStreetMap）に沿って路線名・駅名まで特定した「列車が走る経路」です（最寄り駅までは徒歩）。JR・新幹線等は公開時刻表（GTFS）が無いため、所要時間は路線種別（新幹線／在来線）の標準速度からの概算で、実際の時刻表ではありません。','Entlang des echten Schienennetzes (OSM), mit echten Linien- und Bahnhofsnamen — Zeit ist aus typischen Geschwindigkeiten geschätzt, kein Fahrplan.','Проложено по реальной ж/д сети (OSM) с реальными названиями линий и станций — время оценено по типовым скоростям, не расписание.','Trazado por la red ferroviaria real (OSM), con nombres reales de líneas y estaciones — tiempo estimado por velocidades típicas, no horario.')
                : r.realtime
                ? L('Public-transit routing (Transitous / MOTIS) — includes REAL-TIME updates for this trip (live departures / delays where the operator publishes them).','公共交通の経路検索（Transitous／MOTIS）— この旅程はリアルタイム運行情報（事業者が公開する実時刻・遅延）を含みます。','ÖPNV (Transitous/MOTIS) — mit ECHTZEIT-Daten für diese Verbindung (Live-Abfahrten/Verspätungen).','Транзит (Transitous/MOTIS) — с данными в РЕАЛЬНОМ ВРЕМЕНИ по этому маршруту (задержки/отправления).','Transporte (Transitous/MOTIS) — con datos en TIEMPO REAL para este viaje (salidas/retrasos).')
                : L('Public-transit routing (Transitous / MOTIS) — timetable-based (no real-time data for this trip).','公共交通の経路検索（Transitous／MOTIS）— 時刻表ベース（この旅程のリアルタイム情報はありません）。','ÖPNV (Transitous/MOTIS) — fahrplanbasiert (keine Echtzeitdaten für diese Verbindung).','Транзит (Transitous/MOTIS) — по расписанию (без данных реального времени).','Transporte (Transitous/MOTIS) — según horario (sin datos en tiempo real para este viaje).'));   /* (#R103) dropped the "walk dotted / colour-coded" wording per request; (#R132) §2.4/§9.6 honest live-vs-timetable */
            if(r.shapeGap) h+=note(L('Some ride-segment shapes could not be retrieved — those legs are listed above but not drawn on the map (no straight-line substitutes).','一部の乗車区間の形状を取得できませんでした — 該当区間は行程に表示しますが、地図には描画しません（直線での代用はしません）。','Einige Fahrt-Abschnittsformen fehlen — diese Abschnitte stehen in der Liste, werden aber nicht gezeichnet (kein Geraden-Ersatz).','Форма части участков недоступна — они в списке, но не рисуются на карте (без замены прямыми).','No se pudo obtener la forma de algunos tramos — se listan pero no se dibujan (sin sustitutos en línea recta).'));
            if(r.legs?.some((l)=>l.shapeBasis==='stop_sequence')&&!r.jrEstimate) h+=note(L('Some ride segments show the scheduled stop sequence as an approximate line.','一部の乗車区間は、時刻表の停車順を概略線で表示しています。'));
            return R(true, h, {meta:resultMeta, exec:resultFacts}); }
          if(!r||!r.ok){ const stt=(r&&r.status)||'provider_unavailable';
            const fail=(html)=>R(false, _hdr+html, {meta:{...resultMeta,code:stt},exec:resultFacts});
            /* (#R126) 経路10-10 §2.5/§16.8: typed statuses get their OWN honest message instead of one "not found" */
            if(stt==='cancelled') return fail(note(L('Superseded by a newer route request.','新しい経路リクエストに置き換えられました。','Durch eine neuere Routenanfrage ersetzt.','Заменено более новым запросом маршрута.','Sustituido por una solicitud de ruta más reciente.')));
            if(stt==='provider_timeout'||stt==='provider_unavailable'||stt==='rate_limited'){
              const m2=stt==='rate_limited'?L('Too many requests — wait a moment and try again.','リクエストが多すぎます — 少し待って再試行してください。','Zu viele Anfragen — kurz warten und erneut versuchen.','Слишком много запросов — подождите и повторите.','Demasiadas solicitudes — espera y reintenta.')
                :stt==='provider_timeout'?L('The routing service timed out — try again.','経路サービスがタイムアウトしました — 再試行してください。','Zeitüberschreitung beim Routingdienst — erneut versuchen.','Тайм-аут сервиса маршрутов — повторите.','El servicio de rutas agotó el tiempo — reintenta.')
                :L('The routing service is unreachable right now (outage or network) — the route was NOT computed. Try again shortly.','経路サービスに接続できません（障害またはネットワーク）— 経路は計算されていません。しばらくして再試行してください。','Routingdienst nicht erreichbar — Route NICHT berechnet. Später erneut versuchen.','Сервис маршрутов недоступен — маршрут НЕ рассчитан. Повторите позже.','Servicio de rutas no disponible — la ruta NO se calculó. Reintenta en breve.');
              return fail(warn(esc(m2))); }
            if(stt==='no_open_timetable') return fail(warn(L('The bundled timetables do not cover this journey.','この旅程は内蔵時刻表の対象外です。')));
            if(stt==='timetable_window') return fail(warn(L('The requested date is outside the bundled timetable window.','指定日は内蔵時刻表の収録期間外です。')));
            if(stt==='transit_waypoint_unserved') return fail(warn(L('The bundled timetable has no usable stop for a required waypoint.','必須の経由地に対応する停留所が内蔵時刻表にありません。')));
            if(stt==='invalid_request') return fail(warn(L('Check the requested places and time.','指定した地点と時刻を確認してください。')));
            const constraintNote=isTr && constraintMessage(r?.constraints,L);
            if(constraintNote) return fail(warn(esc(constraintNote)));
            if(isTr) return fail(warn(L('No public-transit journey matched in the sources checked.','確認した資料からは条件に合う公共交通の旅程が見つかりませんでした。')));
            const snapTx=(r&&r.snapKm)?(' '+L('One point is ~'+r.snapKm+' km from the nearest routable road (outside road-data coverage / across water).','一方の地点が最寄りの経路可能な道路から約'+r.snapKm+' km離れています（道路データ対象外／水域越えの可能性）。','Ein Punkt liegt ~'+r.snapKm+' km von der nächsten routbaren Straße (außerhalb der Abdeckung).','Точка в ~'+r.snapKm+' км от ближайшей дороги (вне покрытия).','Un punto está a ~'+r.snapKm+' km de la carretera más cercana (fuera de cobertura).')):'';
            return fail(warn(L('No route found (no road connection between these points).','経路が見つかりません（この2地点間に陸路の接続がありません）。','Keine Route gefunden (keine Straßenverbindung).','Маршрут не найден (нет дорожного соединения).','Sin ruta (sin conexión por carretera).')+esc(snapTx))); }
          /* (#R132) 経路10-10 §7.1/§10/§12/§16: road reply mirrors transit — selectable alternative cards
             (fastest/shortest/+X min) in the SAME .atl-trips/.atl-trip structure the existing selectAlt handler
             drives (data-rset), plus rich turn-by-turn (IntMapRouting.maneuver) with lane guidance and step→map. */
          const _rdur=sec=>{ const t=Math.round(sec/60),hh=Math.floor(t/60),mm=t%60; return hh?(hh+' h '+mm+' min'):(t+' min'); };
          const _rkm=m=>{ const k=m/1000; return (k<10?k.toFixed(1):Math.round(k).toLocaleString())+' km'; };
          const _mvr=s=>{ try{ return window.IntMapRouting.maneuver(s); }catch(_){ return {icon:'↑',text:String(s.name||''),lane:''}; } };
          /* ⚠ (#R291) same rule as `_legRow`: one step renderer, so glyphs, lanes and units match. `data-si` is unchanged. */
          const _cardOpt2=()=>({lang:HOST.lang,units:(typeof HOST.unitMode!=='undefined'?HOST.unitMode:'metric'),tz:(HOST.userTZ&&HOST.userTZ!=='auto')?HOST.userTZ:''});
          const _stepList=(steps)=>window.IntMapRouteCards.stepRows(steps,Object.assign(_cardOpt2(),{maneuver:_mvr}));
          const ralts=(r.alternatives&&r.alternatives.length>1)?r.alternatives:null;
          let h=_hdr;
          if(ralts){ h+='<div style="font-size:11px;color:var(--text-muted);margin:2px 0 5px;">'+ralts.length+' '+L('routes — tap one to show it on the map','経路候補 — タップで地図に表示','Routen — zum Anzeigen antippen','маршрутов — нажмите, чтобы показать','rutas — toca para ver en el mapa')+'</div>'
              /* ⚠ (#R291) THE SAME CARDS THE PANEL DRAWS (§17), with the same `data-rset` / `data-ai`. */
              +window.IntMapRouteCards.altCards(ralts,Object.assign(_cardOpt2(),{sel:0,setId:r.routeSetId,transit:false,
                detail:(i2,a2)=>IntMapSafe.trusted(_stepList(a2.steps))}));   /* (#R298) the card opens — see routing-cards.refreshDetail */
          } else { h+='<div style="font-size:13px;margin:3px 0 5px;"><b>'+_rdur(r.duration)+'</b> · '+_rkm(r.distance)+'</div>'
              +'<div style="max-height:220px;overflow:auto;font-size:11.5px;line-height:1.5;" class="atl-rsteps" data-rset="'+esc(r.routeSetId||'')+'">'+_stepList(r.steps)+'</div>'; }
          h+=note(r.provider==='valhalla'
            /* ⚠ (#R296) 「「所要時間は交通状況を含まない標準値です。」だけでいい」 — it drops the provider's name and a phrase the reader knows. */
            ? L('Times are typical (no live traffic).','所要時間は交通状況を含まない標準値です。','Zeiten sind typisch (kein Live-Verkehr).','Время типовое (без пробок).','Los tiempos son típicos (sin tráfico).')
            : L('Times are typical (no live traffic).','所要時間は交通状況を含まない標準値です。','Zeiten sind typisch (kein Live-Verkehr).','Время типовое (без пробок).','Los tiempos son típicos (sin tráfico).'));
          if(r.avoidDropped) h+=warn(L('Could not apply the avoid options (routing service busy) — showing the normal route.','回避条件を適用できませんでした（経路サービス混雑）— 通常経路を表示。','Meiden-Optionen nicht anwendbar (Dienst ausgelastet) — normale Route.','Не удалось применить исключения — обычный маршрут.','No se pudieron aplicar las exclusiones — ruta normal.'));
          return R(true, h, {meta:resultMeta, exec:resultFacts}); }
    },
  },
  {
    row: ['routing.drone',              'drone',          '',                                                            'routing', 'route',   'map.drone',              'route,map,panel',     'session', 'none',   '',         ''],
    commands: ['sim.drone'],
    ui: { at: ['.lst-toolrow[data-act="sim.drone"]', '#dn-calc'] },
    /* `drone` with nothing opens the planner; `action` is compared lower-cased, so the catalogue's
       own `followTerrain` would fail an enum — it stays a string */
    doc: [
      { in: 'tools-panels', at: 130, text: '{"type":"drone","action"?:"plan"|"open"|"close"|"compute"|"followTerrain"|"clear","from"?:str,"to"?:str,"via"?:[str,…],"alt"?:num (altitude for every waypoint, default 80),"ref"?:"agl"|"amsl" (what "alt" is measured from — default "agl", above the ground),"aircraft"?:"micro"|"prosumer"|"heavylift"|"fixedwing","name"?:str} = DRONE FLIGHT PLANNING over the real terrain: builds a waypoint route from the named places, samples the DEM along it, and answers with the ground distance, the 3-D path length, the estimated flight time, the highest point (AMSL and AGL), the lowest ground clearance, the estimated battery use, and EVERY point where the plan breaks one of the aircraft\'s limits, with the reason and the place. Altitudes are never ambiguous: "agl" is above the ground under that point, "amsl" is above sea level, and both are reported. action "followTerrain" raises the route (and inserts waypoints over ridges) until it clears the aircraft\'s minimum ground clearance everywhere; "compute" re-runs the numbers; "clear" empties the route. Use for "東京駅から羽田空港までドローンの経路を作って", "plan a drone flight from A to B at 100 m", "高度120mで富士山周辺を飛ばせて", "make the drone route follow the terrain" (action:"followTerrain"); action "prepare" (or "check") fetches the operational data and re-runs every check that is on; naming one of "wind" | "link" | "nofly" | "reserve" | "sites" turns that check on and runs it. WHAT EACH CHECK IS: "wind" reads the REAL forecast wind at the flight altitude (Open-Meteo model levels 10/80/120/180 m, at the hour the leg is actually flown) and folds the along-track component into ground speed, time and energy, reporting head/tail/crosswind; "link" walks the terrain back to the ground station with earth curvature and refraction applied and answers BOTH "does the radio reach" (free-space path loss against the link budget) and "where does line of sight break" (first-Fresnel clearance + knife-edge diffraction); "nofly" checks the route against airports, heliports, military areas, nuclear plants, prisons, nature reserves and national parks from OpenStreetMap with their conventional advisory buffers — say clearly that this is ADVISORY and not an airspace clearance; "reserve" adds the energy needed to fly HOME again into the same wind and checks the round trip against the usable battery; "sites" finds EMERGENCY LANDING SITES by measuring DEM slope on open OSM land and keeping only those the aircraft can actually reach at its rated descent rate. action "compare" computes three real plans over the same waypoints (shortest / least power / safest) and reports the distance, time, energy and violations of each; action "rth" appends a RETURN-TO-LAUNCH leg that climbs to the route’s own highest terrain plus the aircraft’s minimum clearance before transiting home; action "conflicts" checks the current route against the other SAVED routes in 3-D and in TIME and reports the closest approach. Use for "風を考慮して", "check the wind on this route" (action:"wind"), "通信が届くか確認して" (action:"link"), "飛行禁止区域にかからないか" (action:"nofly"), "帰りの電池は足りる？" (action:"reserve"), "緊急着陸できる場所を出して" (action:"sites"), "最短と最省電力と最安全を比べて" (action:"compare"), "離陸地点に戻る経路を作って" (action:"rth"), "他の機体とぶつからないか" (action:"conflicts"); ' },
    ],
    schema: () => ({ type: 'object', properties: { action: str(), from: str(), to: str(), via: list(str()), alt: num(), ref: one('agl', 'amsl'), aircraft: one('micro', 'prosumer', 'heavylift', 'fixedwing'), name: str() } }),
      /* (#R174) DRONE NAVIGATION — the Atlas face of js/drone-nav.js. Every number in the reply comes
         from the same compute() the panel shows; Atlas never re-derives one, and it never claims a
         route is flyable when the planner said otherwise. */
    run: droneRun,
  },
  /* (atlas-capability-inputs) THE ROUTE PANEL'S «GPX» / «GEOJSON» BUTTONS, FOR ATLAS. js/routing-ui.js has carried them since the route panel was
     built (`.rtp-exp`), reading the selected alternative through js/routing.js `_routeExport`; nothing in the capability table reached them, so
     «save this route for my GPS» ended in a sentence about how to press a button. The file is the one the buttons write — built by the same
     function from the same payload — and its ordered segments and coordinates are read back before the card says so. As with
     file.create nothing is downloaded until the reader presses Save. */
  {
    row: ['routing.export',             'routeExport',    'exportRoute,downloadRoute,routeGpx,routeGeoJson,saveRoute,routeFile', 'routing', 'none', '', 'explanation', 'persist', 'none', '', ''],
    ui: { at: ['.rtp-exp[data-f]'] },
    doc: [
      { in: 'tools-panels', at: 135, text: '{"type":"routeExport","format"?:"gpx"|"geojson" (default gpx)} = SAVE THE ROUTE ON SCREEN AS A FILE / 経路を GPX・GeoJSON で書き出す — the alternative the reader has selected (road, transit or rail; the start, stops and destination as named waypoints, the mode, provider and avoid options) becomes a GPX 1.1 or GeoJSON file for a GPS, a bike computer or another map. The reply is a card with Save; nothing is downloaded until it is pressed. Needs a route: call routing.route first when there is none. ' },
    ],
    schema: () => ({ type: 'object', properties: { format: one('gpx', 'geojson') } }),
    async run(a, dctx, K) { const L = K.L, esc = K.esc;
      const RT = window.IntMapRouting;
      if (!RT || !RT.hasRoute || !RT.hasRoute()) return R(false, warn(esc(L('There is no route on the map to export — ask for a route first.', '書き出せる経路が地図にありません。先に経路を求めてください。'))), { meta: { code: 'NEEDS_INPUT' } });
      const fmt = /geo/i.test(String(a.format || '')) ? 'geojson' : 'gpx';
      const payload = RT.exportPayload();
      let text = null; try { text = RT._routeExport(fmt,payload); } catch (_) { text = null; }
      if (text == null) return R(false, warn(esc(L('The route could not be written out.', '経路を書き出せませんでした。'))));
      const result = window.IntMapRouteExport.verifyGeometry(text,fmt,payload);
      if(!result.verified) return R(false, warn(esc(L('The file does not preserve the route geometry.', '書き出したファイルに経路の形状が正しく保持されていません。'))),
        {meta:{code:'geometry_readback_failed',...result}});
      const bytes = new TextEncoder().encode(text), mime = fmt === 'gpx' ? 'application/gpx+xml' : 'application/geo+json';
      const card = await offerFile('intmap-route.' + fmt, mime, bytes);
      const ja = !!(K.HOST && K.HOST.lang === 'jp');
      const kb = Math.max(1, Math.round(bytes.length / 1024)) + ' KB';
      const status = markup`<span style="color:var(--ok,#248a3d)">✓ ${ja
        ? '書き出したファイルを読み直して確認しました（' + result.segments + ' 区間・' + result.points + ' 点）'
        : 'Verified from the file (' + result.segments + ' segments, ' + result.points + ' track points)'}</span>`;
      const html = fileCardHtml(ja, { id: card.id, name: card.name, facts: (fmt === 'gpx' ? 'GPX 1.1' : 'GeoJSON') + ' · ' + kb, status, canOpen: false });
      return R(true, html, { meta: { file: { id: card.id, name: card.name, format: fmt, bytes: bytes.length,
        routeSetId:payload.routeSetId,routeRevision:payload.routeRevision,shapeGap:payload.shapeGap,...result } } });
    },
  },
];

/* (science-instruments) THE DRONE PLANNER'S ONE DOOR, exported so `map.tool` {"name":"drone"} reaches it with
   arguments instead of toggling the panel through a word match of its own (js/atlas-cap-map.js). */
export async function droneRun(a, dctx, K) { const L = K.L, geocode = K.geocode, esc = K.esc, GE = K.GE;
      { try{ await window.IntMapLazy.need('drone'); }catch(_){} const D=window.IntMapDrone;   /* (startup-weight) the planner is fetched on demand — js/lazy-modules.js */
          if(!D) return R(false, warn(L('Drone planner unavailable','ドローン航法を使えません','Drohnenplaner nicht verfügbar','Планировщик дрона недоступен','Planificador de dron no disponible')));
          const act=String(a.action||(a.from||a.to?'plan':'open')).toLowerCase();
          if(act==='close'){ D.close(); return R(true, note(icon('drone')+' '+L('Closed','閉じました','Geschlossen','Закрыто','Cerrado'))); }
          if(act==='clear'){ D.clearRoute(); D.open(); return R(true, note(icon('drone')+' '+L('Route cleared','経路を消去しました','Route gelöscht','Маршрут очищен','Ruta borrada'))); }
          if(act==='plan'){
            const names=[a.from].concat(Array.isArray(a.via)?a.via:(a.via?[a.via]:[])).concat([a.to]).filter(x=>x!=null&&String(x).trim()!=='');
            if(names.length<2) return R(false, warn(L('Need a start and a destination','出発地と目的地が必要です','Start und Ziel nötig','Нужны старт и цель','Se necesitan origen y destino')));
            const pts=[]; for(const n of names){ const ll=await geocode(n); if(!ll) return R(false, warn(esc(String(n)))); pts.push(ll); }
            D.newRoute();
            if(a.aircraft) D.usePreset(String(a.aircraft).toLowerCase());
            const ref=(String(a.ref||'agl').toLowerCase()==='amsl')?'amsl':'agl';
            D.setTypedRef(ref);
            const alt=isFinite(+a.alt)?+a.alt:80;
            pts.forEach(p=>D.addWaypoint(p.lng,p.lat,alt,ref));
            if(a.name) D.setRoute(Object.assign(D.route(),{name:String(a.name).slice(0,60)}));
            D.open();
            const res=await D.compute();
            try{ const lats=pts.map(p=>p.lat), lngs=pts.map(p=>p.lng);
              GE().camera.fitBounds([[Math.min.apply(null,lngs),Math.min.apply(null,lats)],[Math.max.apply(null,lngs),Math.max.apply(null,lats)]],
                {padding:90,pitch:Math.max(GE().camera.getPitch(),55),duration:900}); }catch(_){}
            if(!res) return R(false, warn(''));
            const bad=res.violations.filter(v=>v.severity==='critical'||v.severity==='error');
            const head=icon('drone')+' '+esc(D.route().name)+' · '+(res.dist3DM/1000).toFixed(2)+' km · '+Math.round(res.timeS/60)+' min · '+Math.round(res.batteryPct)+'% '+esc(L('battery','バッテリー','Akku','батарея','batería'));
            return R(true, (bad.length?warn(head+'\n'+bad.map(v=>'· '+esc(v.text)).join('\n')):note(head+' · ✓ '+L('all conditions met','全条件を満たします','alle Bedingungen erfüllt','все условия выполнены','todas las condiciones cumplidas')))); }
          if(act==='followterrain'||act==='follow'){ D.open(); const res=await D.followTerrain();
            if(!res) return R(false, warn(L('No route to adjust','調整する経路がありません','Keine Route','Нет маршрута','No hay ruta')));
            return R(true, note(icon('mountain')+' '+L('Adjusted to the terrain','地形に沿わせました','An das Gelände angepasst','Подогнано под рельеф','Ajustado al terreno')+' · '+D.route().wp.length+' '+L('waypoints','ウェイポイント','Wegpunkte','точек','puntos'))); }
          if(act==='compute'||act==='recompute'){ D.open(); const res=await D.compute();
            if(!res) return R(false, warn(L('No route yet','経路がまだありません','Noch keine Route','Маршрута ещё нет','Aún no hay ruta')));
            return R(true, note(icon('drone')+' '+(res.dist3DM/1000).toFixed(2)+' km · '+Math.round(res.timeS/60)+' min · '+res.violations.length+' '+L('findings','指摘','Hinweise','замечаний','hallazgos'))); }
          /* (#R184) the operational checks and the three route actions. Everything below reads its
             answer back out of IntMapDroneOps rather than restating the request, so a reply cannot
             claim a check that did not run. */
          const O=window.IntMapDroneOps;
          const needOps=/^(wind|link|radio|nofly|restricted|reserve|return|sites|landing|prepare|check|compare|variants|rth|returnhome|returntohome|conflicts|conflict|traffic)$/.test(act);
          if(needOps&&!O) return R(false, warn(L('The drone operations module is unavailable','ドローンの運航条件モジュールを利用できません','Das Betriebsmodul ist nicht verfügbar','Модуль эксплуатации недоступен','El módulo de operaciones no está disponible')));
          if(needOps) D.open();
          if(act==='prepare'||act==='check'||act==='wind'||act==='link'||act==='radio'||act==='nofly'||act==='restricted'||act==='reserve'||act==='return'||act==='sites'||act==='landing'){
            /* naming ONE check turns that check on; "prepare"/"check" runs whatever is already on */
            const only={ wind:'wind', link:'link', radio:'link', nofly:'nofly', restricted:'nofly',
                         reserve:'reserve', return:'reserve', sites:'sites', landing:'sites' }[act];
            if(only){ const patch={}; patch[only]=true; O.setEnabled(patch); }
            await O.prepare();
            const s=O.state();
            const bits=[];
            if(s.enabled.wind&&s.wind.report) bits.push(L('wind','風','Wind','ветер','viento')+' '+(Math.round(s.wind.report.maxSpeed*10)/10)+' m/s ('+(s.wind.src||'—')+')');
            if(s.enabled.link&&s.link.report&&s.link.report.worstMarginDb!=null) bits.push(L('link margin','リンク余裕','Funkreserve','запас связи','margen del enlace')+' '+Math.round(s.link.report.worstMarginDb)+' dB, '+s.link.report.losBreaks+' '+L('line-of-sight breaks','箇所で視通が途切れ','Sichtabbrüche','разрывов видимости','cortes de visión'));
            if(s.enabled.nofly&&s.nofly.report) bits.push(s.nofly.report.hits+' '+L('restricted areas within their buffers','件の制限区域が離隔内','Sperrgebiete im Richtabstand','запретных зон в пределах буфера','zonas restringidas dentro del margen'));
            if(s.enabled.sites) bits.push(s.sites.reachable+'/'+s.sites.n+' '+L('landing sites reachable','件の着陸地点に到達可能','erreichbare Landeplätze','достижимых площадок','lugares de aterrizaje alcanzables'));
            if(s.enabled.reserve&&s.reserve&&s.reserve.roundTripWh!=null) bits.push(L('round trip','往復','Umlauf','круг','ida y vuelta')+' '+s.reserve.roundTripWh.toFixed(1)+' Wh');
            const res2=D.result();
            const bad2=res2?res2.violations.filter(v=>v.severity==='critical'||v.severity==='error'):[];
            return R(true, (bad2.length?warn(''):note('✓ '))+esc(bits.join(' · ')||L('checks run','点検しました','geprüft','проверено','comprobado'))
              +(bad2.length?('\n'+bad2.map(v=>'· '+esc(v.text)).join('\n')):'')); }
          if(act==='compare'||act==='variants'){
            const c=await O.compareVariants();
            if(!c) return R(false, warn(L('Need a route with at least two waypoints','ウェイポイントが2点以上の経路が必要です','Route mit mindestens zwei Wegpunkten nötig','Нужен маршрут минимум с двумя точками','Se necesita una ruta con dos puntos')));
            const line=c.variants.map(v=>esc(v.name+': '+(v.dist3DM/1000).toFixed(2)+' km · '+Math.round(v.timeS/60)+' min · '+v.energyWh.toFixed(1)+' Wh · '+v.violations)+' '+icon('warning')).join('\n· ');
            return R(true, note('⇄ '+L('Route comparison','経路の比較','Routenvergleich','Сравнение маршрутов','Comparación de rutas')+'\n· '+line)); }
          if(act==='rth'||act==='returnhome'||act==='returntohome'){
            const rr=await O.returnToHome();
            if(!rr) return R(false, warn(L('No route to return from','帰投元の経路がありません','Keine Route','Нет маршрута','No hay ruta')));
            if(rr.alreadyHome) return R(true, note('✓ '+L('The route already ends at the launch point','経路はすでに離陸地点で終わっています','Die Route endet bereits am Startpunkt','Маршрут уже заканчивается в точке взлёта','La ruta ya termina en el punto de despegue')));
            return R(true, note('⤺ '+L('Return leg added','帰投区間を追加しました','Rückflug ergänzt','Возврат добавлен','Tramo de regreso añadido')+' — '+Math.round(rr.safeAmsl)+' m AMSL · '+(rr.result?((rr.result.dist3DM/1000).toFixed(2)+' km · '+Math.round(rr.result.batteryPct)+'%'):''))); }
          if(act==='conflicts'||act==='conflict'||act==='traffic'){
            const cf=await O.checkConflicts();
            if(!cf) return R(false, warn(L('No route to check','点検する経路がありません','Keine Route','Нет маршрута','No hay ruta')));
            if(!cf.checked) return R(true, note('✓ '+L('There is no other saved route to check against','照合できる保存済みの経路がありません','Keine zweite gespeicherte Route','Нет второго сохранённого маршрута','No hay otra ruta guardada')));
            if(!cf.conflicts) {
              const checked=Number(cf.checked);
              return R(true, note('✓ '+L('No conflict with the '+checked+' other saved route(s)','ほかの保存済み経路 '+checked+' 本との干渉はありません','Kein Konflikt mit '+checked+' anderen Routen','Конфликтов с '+checked+' маршрутами нет','Sin conflicto con las otras '+checked+' rutas')));
            }
            return R(true, warn(Number(cf.conflicts)+' '+L('conflict(s)','件の干渉','Konflikte','конфликтов','conflictos')+'\n'
              +cf.minima.filter(m=>m.conflict).map(m=>'· '+esc(m.name||m.route)+': '+Math.round(m.horizM)+' m / '+Math.round(m.vertM)+' m / '+Math.round(m.timeS)+' s').join('\n'))); }
          D.open(); return R(true, note(icon('drone')+' '+L('Drone planner open','ドローン航法を開きました','Drohnenplaner geöffnet','Планировщик открыт','Planificador abierto'))); }
}
