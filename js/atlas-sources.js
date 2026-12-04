/* ============================================================================
 *  IntMap · Atlas — external evidence sources — leaders, live news, POI catalogues  (#R199)
 * ----------------------------------------------------------------------------
 *  Every network source Atlas quotes: Wikidata heads of state/government, GDELT and Google-News
 *  article fetches, Wikipedia summaries, the Overpass POI selector table (#R69) and the Wikidata POI
 *  query (#R80). Pure fetch-and-normalise — no drawing — so nothing here can touch the map by accident.
 *
 *  Lifted out of js/atlas-console.js's 178-line block verbatim (#R199). It is a REAL ES module:
 *  nothing registers it on window.IntMapModules and nothing depends on load order — js/atlas-console.js
 *  names it in an `import`, so the bundler resolves the binding and orders the graph.
 *
 *  Everything the block used to read from the console's closure arrives through `CTX` (and the app's
 *  live host through `HOST`), rebound below under the ORIGINAL names so the body stays byte-identical.
 *  tests/atlas-console-kernel-checks.test.mjs (#R199) re-derives that byte-identity from the two files on every commit.
 * ==========================================================================*/
import { overpassQuery } from './overpass.js';   /* the one Overpass client, with a clock — js/overpass.js */
import { fetchViaProxy } from './proxy-fetch.js';   /* (#R452) the app's ONE relay ladder — see _fetchText below */
import { IntMapLang } from './lang-registry.js';
import { asBox, hasArea, splitBox } from './gis-catalog-search.js';
import { jsonWithin } from './fetch-deadline.js';

export function makeAtlasSources(HOST, CTX) {
  const _fetchJSON=CTX._fetchJSON, askAIJSON=CTX.askAIJSON, countryStats=CTX.countryStats, nm=CTX.nm;
    /* ══ (#R318) THE WIKIPEDIA LANGUAGE EDITION, DERIVED — NOT A FIVE-ROW TABLE ══════════════════
       Two call sites below picked a wikipedia.org host from a literal {jp,de,ru,es} map, so a reader
       of Traditional Chinese, Simplified Chinese, French or Korean was silently sent to the ENGLISH
       Wikipedia however complete their UI was. The edition is not a new fact: it is the ISO-639
       subtag of the BCP-47 tag the registry already carries for every language it has.
       ⚠ THE SUBTAG, NOT THE TAG. There is ONE Chinese Wikipedia and it converts between scripts
       itself, so both zh-Hant and zh-Hans resolve to zh.wikipedia.org — and zh-hans.wikipedia.org,
       which the app's own code was composing, does not exist and never answered. Stripping the
       script subtag is what makes the derivation right for nine languages instead of seven. */
    function wikiLang(code){ try{ return String(IntMapLang.htmlTag(code)||'en').split('-')[0].toLowerCase()||'en'; }catch(_){ return 'en'; } }
    async function _leaderData(codes){ try{
      const iso=(codes||[]).filter(Boolean).slice(0,4); if(!iso.length) return null;
      const langQ=(HOST.lang==='jp'?'ja':HOST.lang)+',en';
      const q='SELECT ?iso ?hogLabel ?hosLabel WHERE { VALUES ?iso {'+iso.map(c=>' "'+String(c).replace(/[^A-Z]/g,'')+'"').join('')+' } ?c wdt:P298 ?iso. OPTIONAL{ ?c wdt:P6 ?hog. } OPTIONAL{ ?c wdt:P35 ?hos. } SERVICE wikibase:label { bd:serviceParam wikibase:language "'+langQ+'". } }';
      const ctl=new AbortController(); const tt=setTimeout(()=>ctl.abort(),9000);
      let j=null; try{ const r=await fetch('https://query.wikidata.org/sparql?format=json&query='+encodeURIComponent(q),{headers:{Accept:'application/sparql-results+json'},signal:ctl.signal}); j=await r.json(); } finally{ clearTimeout(tt); }
      const rows=(j&&j.results&&j.results.bindings)||[]; if(!rows.length) return null;
      const by={}; rows.forEach(b=>{ const k=b.iso&&b.iso.value; if(!k) return; const e=by[k]=by[k]||{hog:new Set(),hos:new Set()};
        if(b.hogLabel&&b.hogLabel.value&&!/^Q\d+$/.test(b.hogLabel.value)) e.hog.add(b.hogLabel.value);
        if(b.hosLabel&&b.hosLabel.value&&!/^Q\d+$/.test(b.hosLabel.value)) e.hos.add(b.hosLabel.value); });
      const out=[]; for(const k in by){ const e=by[k]; const nmC=(countryStats[k]&&nm(countryStats[k]))||k; const seg=[];
        if(e.hog.size) seg.push('head of government (PM/chancellor): '+Array.from(e.hog).join(' / '));
        if(e.hos.size) seg.push('head of state (president/monarch): '+Array.from(e.hos).join(' / '));
        if(seg.length) out.push('- '+nmC+': '+seg.join(' · ')); }
      return out.length?out.join('\n'):null; }catch(_){ return null; } }
    /* ---- (#R62) LIVE WEB SEARCH ("ネット検索を積極的に活用し、内部情報にこだわらない") — GDELT DOC 2.0 (global
       news search across ~all outlets, last 72 h, CORS-open) + Wikipedia REST summaries. This is what fixes the
       "provided data is insufficient to describe current events around Taiwan" class of reply: the loaded RSS
       feed is no longer the only news source. ---- */
    /* ⚠⚠ (#R464) `budgetMs` IS NOT OPTIONAL DECORATION — IT WAS BEING COMPUTED AND THROWN AWAY.
       js/atlas-console.js works out `wLeft()` before every one of these calls, but had no way to
       HAND it over, so each call silently took the full EVIDENCE_BUDGET_MS: the 20 s WEB_BUDGET_MS
       decided only whether to START another attempt, never how long one could run, and three
       sequential attempts cost 42 s inside a 20 s budget. Production measured 8.0 s x3 of relay
       racing plus 6.1 / 7.0 / 6.7 s of direct attempts — about 45 s — for zero bytes. */
    /* ⚠⚠ (#R464) AND THE DEFAULT IS GDELT'S OWN NUMBER, NOT THE ONE EVERY OTHER HOST USES. Falling
       through to EVIDENCE_BUDGET_MS (14 s) is shorter than the deadline supabase/functions/gdelt-relay
       gives its own upstream read (25 s), so a COLD call would be aborted at 14 s — and a cold call
       is precisely the one that fills the shared cache. Every site would keep paying full price
       forever while looking like it was merely unlucky. */
    /* ⚠⚠⚠ (#R769) `note` IS HOW 「取得できなかった」 STOPS LOOKING LIKE 「ニュースが無かった」.
       This function returned null for both, and js/atlas-console.js could only say 「取得不可:
       ライブWebニュース」 when GDELT AND Google News were both empty — with no way to say which of
       the two things had happened. Measured in production 2026-09-17: all six rungs of the ladder
       refused and the reader was shown nothing at all. One of those is IntMap's plumbing failing
       and the other is a fact about the world (#R763 drew the same line for numeric layers). */
    async function _gdeltNews(q2,sink,timespan,budgetMs,note,context){ const query=String(q2||'').trim(); if(!query) return null;   /* (#R113d) optional timespan (default 3d) so a brief can widen the window */
      const j=await _fetchJSON('https://api.gdeltproject.org/api/v2/doc/doc?query='+encodeURIComponent(query)+'&mode=artlist&maxrecords=14&format=json&timespan='+encodeURIComponent(timespan||'3d')+'&sort=hybridrel',(budgetMs>0?budgetMs:CTX.WEB_BUDGET_MS),note,context);
      const arts=j&&j.articles; if(!Array.isArray(arts)){ if(note?.reason==='ok') note.reason='invalid-feed'; return null; } if(!arts.length) return null;
      const seen=new Set(); const rows2=[];
      for(const a2 of arts){ const t2=String(a2.title||'').trim(); if(!t2||seen.has(t2)) continue; seen.add(t2);
        let when=''; try{ const s2=String(a2.seendate||''); if(s2.length>=8) when=s2.slice(0,4)+'-'+s2.slice(4,6)+'-'+s2.slice(6,8); }catch(_){}
        try{ if(sink&&a2.url) sink.push({url:a2.url,title:t2,src:(a2.domain||''),date:when,dateType:'gdelt_seen_date',origin:'gdelt',lang:String(a2.language||''),country:String(a2.sourcecountry||'')}); }catch(_){}   /* (#R79) real URL → source card; (#R113) date → evidence record; (#R131) seendate is the GDELT SEEN date, not the event date */
        rows2.push('- '+t2.slice(0,150)+' ['+(a2.domain||'?')+(when?(' · '+when):'')+']'); if(rows2.length>=12) break; }
      return rows2.length?rows2.join('\n'):null; }
    /* (#R64) second live-news engine: Google News RSS search (multi-language, topic-aware). GDELT alone failed
       for non-English topics ("取得不可: ライブWebニュース" in the Greece report) — the ladder is now
       GDELT (EN topic) → Google News RSS (user language + English). Fetched via the CORS-proxy ladder. */
    /* ⚠⚠⚠ (#R452) THIS WAS A THIRD COPY OF THE RELAY LADDER, AND IT WAS THE PRE-#R212 ONE.
       It walked three proxies SEQUENTIALLY at 9 s each, cleared its own deadline the moment the
       headers arrived (so the body read was bounded by nothing), and — because #R216's Edge Function
       lives in js/proxy-fetch.js and this copy had never heard of it — sent every Google-News request
       Atlas ever made to a stranger's uptime, direct-first, from an origin news.google.com refuses.
       Measured on the live site: the direct attempt is a CORS refusal, corsproxy.io answers 403/503,
       api.allorigins.win takes ~8.7 s. Two locales × three proxies = ~55 s for ONE evidence fetch,
       and `analyze` makes several. The app has ONE answer to 「this host sends no ACAO header」 and
       it is js/proxy-fetch.js: our own relays (since own-fetch-relay there is nothing public behind them), a clock
       on the body, and a budget for the whole ladder. Google News RSS is a feed, which is exactly what
       that module already verifies before declaring a winner. */
    async function _fetchText(url,note,context){ return fetchViaProxy(url,{budgetMs:CTX.EVIDENCE_BUDGET_MS,signal:context?.signal ?? CTX.turnSignal?.(),note}); }
    /* ⚠ (#R769) A FACTORY, NOT A NOTE — this engine tries up to TWO editions, and one shared note
       would let the second attempt's verdict speak for the first. Measured shape of the bug: the
       reader's edition answers with no matching story ('ok'), the English fallback is then refused,
       and the pair reports 'refused' — 「取得できなかった」 printed over a source that answered.
       One note per ATTEMPT is the same rule js/atlas-console.js applies to the block as a whole. */
    async function _gnewsNews(q2,sink,mkNote,edition,context){ const query=String(q2||'').trim(); if(!query) return null;
      /* (#R318) NINE EDITIONS, NOT FOUR — a reader of zh / zh-Hans / fr / ko was searching the US
         English edition of Google News for a query in their own language.
         ⚠ THIS TABLE STAYS LITERAL, and the two Chinese rows are the reason: hl is Google's UI
         locale and wants a REGION ('zh-TW' / 'zh-CN'), while ceid is country:language and wants
         the SCRIPT ('TW:zh-Hant' / 'CN:zh-Hans'). No single registry field carries both, so a
         derivation would have to special-case exactly the languages it exists to get right.
         'en' is a row here rather than a repeated literal, so the fallback below names it once. */
      const LOCS={en:['en','US','US:en'],jp:['ja','JP','JP:ja'],de:['de','DE','DE:de'],ru:['ru','RU','RU:ru'],es:['es','ES','ES:es'],
                  zh:['zh-TW','TW','TW:zh-Hant'],'zh-hans':['zh-CN','CN','CN:zh-Hans'],fr:['fr','FR','FR:fr'],ko:['ko','KR','KR:ko']};
      /* (atlas-research-search) `edition` = [hl, gl, ceid] names ONE edition outright — the caller (research.search) chose the language the sources write in; nothing else is tried */
      const locs=(Array.isArray(edition)&&edition.length===3)?[edition]:[LOCS[HOST.lang]||LOCS.en]; if(!(Array.isArray(edition)&&edition.length===3)&&HOST.lang!=='en'&&LOCS[HOST.lang]) locs.push(LOCS.en);
      for(const loc of locs){ try{
        const note=typeof mkNote==='function'?mkNote():undefined;
        const xml=await _fetchText('https://news.google.com/rss/search?q='+encodeURIComponent(query)+'&hl='+loc[0]+'&gl='+loc[1]+'&ceid='+encodeURIComponent(loc[2]),note,context);
        if(!xml) continue;
        const doc=new DOMParser().parseFromString(xml,'text/xml'); if(doc.querySelector('parsererror') || !doc.querySelector('rss > channel')){ if(note) note.reason='invalid-feed'; continue; }
        const items=Array.prototype.slice.call(doc.querySelectorAll('item'),0,12); const rows2=[]; const seen=new Set();
        for(const it of items){ const t2=(it.querySelector('title')&&it.querySelector('title').textContent||'').trim(); if(!t2||seen.has(t2)) continue; seen.add(t2);
          const src=(it.querySelector('source')&&it.querySelector('source').textContent)||''; let when='';
          try{ const d=it.querySelector('pubDate')&&it.querySelector('pubDate').textContent; if(d) when=new Date(d).toISOString().slice(0,10); }catch(_){}
          try{ if(sink){ const lk=(it.querySelector('link')&&it.querySelector('link').textContent||'').trim(); if(lk) sink.push({url:lk,title:t2,src:(src||''),date:when,dateType:'publication_date',origin:'gnews',lang:String(loc[0]||''),country:String(loc[1]||'')}); } }catch(_){}   /* (#R79) real URL → source card; (#R113) date → evidence record; (#R131) pubDate is the article date, not the event date */
          rows2.push('- '+t2.slice(0,150)+' ['+(src||'?')+(when?(' · '+when):'')+']'); }
        if(rows2.length) return rows2.join('\n'); }catch(_){} }
      return null; }
    async function _wikiSummary(topic){ const t2=String(topic||'').trim(); if(!t2) return null;
      const langW=wikiLang(HOST.lang);   /* (#R318) nine languages, from the registry's BCP-47 tag */
      let j=await _fetchJSON('https://'+langW+'.wikipedia.org/api/rest_v1/page/summary/'+encodeURIComponent(t2.replace(/ /g,'_')));
      if(!(j&&j.extract)&&langW!=='en') j=await _fetchJSON('https://en.wikipedia.org/api/rest_v1/page/summary/'+encodeURIComponent(t2.replace(/ /g,'_')));
      return (j&&j.extract)?String(j.extract).slice(0,900):null; }
    /* ---- (#R62) POI mapping ("○○にある石油施設を表示して" → REAL facilities on the map, not a point search):
       natural-language kind → OpenStreetMap Overpass selectors → pins + labels + click popups. ---- */
    const POI_KINDS=[
      [/oil|petrol|refin|石油|製油|原油|erdöl|raffiner|нефт|petróle|refiner/i,['nwr["man_made"="petroleum_well"]','nwr["industrial"~"oil|refinery|petroleum",i]','nwr["man_made"="works"]["product"~"oil|petroleum|fuel",i]','nwr["man_made"="storage_tank"]["content"~"oil|fuel",i]','nwr["landuse"="industrial"]["name"~"oil|petrol|refiner|石油",i]']],
      [/\blng\b|natural gas|gas plant|天然ガス|ガス施設|erdgas|газов|gas natural/i,['nwr["industrial"~"gas|lng",i]','nwr["man_made"="gasometer"]','nwr["man_made"="works"]["product"~"gas|lng",i]']],
      [/nuclear|原子力|原発|kernkraft|atomkraft|аэс|атомн|nuclear/i,['nwr["power"="plant"]["plant:source"="nuclear"]']],
      [/wind farm|wind power|風力|windkraft|windpark|ветро|eólic/i,['nwr["power"="plant"]["plant:source"="wind"]']],
      [/solar|太陽光|メガソーラー|solarpark|солнечн/i,['nwr["power"="plant"]["plant:source"="solar"]']],
      [/power (plant|station)|発電所|kraftwerk|электростанц|central eléctrica|centrales/i,['nwr["power"="plant"]']],
      [/dam|ダム|staudamm|плотин|presa/i,['nwr["waterway"="dam"]']],
      [/airport|airfield|空港|飛行場|flughafen|аэропорт|aeropuerto/i,['nwr["aeroway"="aerodrome"]']],
      [/port|harbou?r|港湾|港|hafen|порт|puerto/i,['nwr["landuse"="harbour"]','nwr["harbour"="yes"]','nwr["industrial"="port"]']],
      [/military|army base|軍事|基地|駐屯地|militär|военн|militar/i,['nwr["landuse"="military"]','nwr["military"="base"]','nwr["military"="airfield"]']],
      [/mine|mining|鉱山|炭鉱|bergwerk|шахт|рудник|mina/i,['nwr["landuse"="quarry"]','nwr["man_made"="mineshaft"]','nwr["industrial"="mine"]']],
      [/steel|製鉄|stahlwerk|сталелит|acería|acero/i,['nwr["man_made"="works"]["product"~"steel|iron",i]','nwr["industrial"~"steel",i]']],
      [/factor(y|ies)|works|plant\b|工場|fabrik|завод|fábrica/i,['nwr["man_made"="works"]']],
      [/hospital|病院|krankenhaus|больниц|госпитал|hospital/i,['nwr["amenity"="hospital"]']],
      [/universit|大学|университет|universidad/i,['nwr["amenity"="university"]']],
      [/stadium|スタジアム|競技場|stadion|стадион|estadio/i,['nwr["leisure"="stadium"]']],
      [/prison|刑務所|gefängnis|тюрьм|prisión|cárcel/i,['nwr["amenity"="prison"]']],
      [/lighthouse|灯台|leuchtturm|маяк|faro/i,['nwr["man_made"="lighthouse"]']],
      [/embass|大使館|botschaft|посольств|embajada/i,['nwr["office"="diplomatic"]']],
      [/train station|railway station|駅|bahnhof|вокзал|estación/i,['nwr["railway"="station"]']],
      [/desalination|淡水化|entsalzung|опреснит|desalinizadora/i,['nwr["man_made"="works"]["product"~"water",i]','nwr["name"~"desalination|淡水化",i]']],
      [/data ?cent(er|re)|データセンター|rechenzentrum|дата-центр|centro de datos/i,['nwr["telecom"="data_center"]','nwr["man_made"="data_center"]','nwr["building"="data_center"]']]
    ];
    function poiSelectors(kindStr){ const s2=String(kindStr||''); for(const k of POI_KINDS){ if(k[0].test(s2)) return {sel:k[1],named:true}; }
      const safe=s2.replace(/["\\]/g,'').trim(); if(!safe) return null; return {sel:['nwr["name"~"'+safe+'",i]'],named:false}; }
    /* ⚠ (#R589) A RAW OVERPASS QUERY. `look_at_map` asks «what named features overlap this frame»,
       which is not a POI-kind search, so `overpassPOIs` below cannot serve it. Both go through
       js/overpass.js — no file but that one spells an Overpass endpoint. `ms`, when given, LOWERS the
       budget the query's own [timeout:] declares; a failure THROWS. */
    const overpassRaw=(q,ms,signal)=>overpassQuery(q,{budgetMs:ms,signal:signal||CTX.turnSignal?.()});
    const POI_OUTPUT_LIMIT = 600;
    const boxOf = box => asBox([box?.[0]?.[0], box?.[0]?.[1], box?.[1]?.[0], box?.[1]?.[1]]);
    const coordinate = value => {
      const text = String(value);
      if (!text.includes('e-')) return text;
      const [digits, exponent] = text.split('e-');
      const sign = digits.startsWith('-') ? '-' : '';
      return sign + '0.' + '0'.repeat(Number(exponent) - 1) + digits.replace(/^[-]|\./g, '');
    };

    async function overpassPOIs(kindStr,box,lite,areaRel,signal){
      const kinds = Array.isArray(kindStr) ? kindStr : [kindStr];
      const plans = kinds.map(kind => {
        const source = poiSelectors(kind);
        return source && { source, selectors: lite ? source.sel.slice(0, 2) : source.sel };
      });
      if (!plans.length || plans.some(plan => !plan)) return null;
      /* (#R64) whole-admin-area coverage ("地点が一部地域だけ"): when the place resolved to a real OSM admin
         relation (a country/state), query by AREA — every tagged facility in the whole territory, not a clamped
         bbox slice — and return up to 600 features instead of 90. */
      const useArea=!!areaRel;
      const extent = !useArea && boxOf(box);
      const scopes = useArea ? ['(area.__a)'] : extent ? splitBox(extent).filter(hasArea).map(({ w, s, e, n }) => '(' + [s, w, n, e].map(coordinate).join(',') + ')') : [];
      if (!scopes.length) return null;
      // Overpass emits each output instruction in order. A count before its
      // bounded features preserves matching kinds and each kind's coverage.
      const batched = plans.length > 1;
      const groups = plans.map(({ selectors }) => '(' + selectors.flatMap(selector => scopes.map(scope => selector + scope + ';')).join('') +
        ');' + (batched ? 'out count;' : '') + 'out center ' + POI_OUTPUT_LIMIT + ';');
      const q2='[out:json][timeout:'+(lite?60:25)+'];'+(useArea?('area('+(3600000000+(+areaRel))+')->.__a;'):'')+groups.join('');
      const j=await overpassQuery(q2,{signal:signal||CTX.turnSignal?.()}).catch(()=>null);
      if(!j||!Array.isArray(j.elements)) return null;
      if (!batched) {
        const answer = poiRows(j.elements, j.elements.length >= POI_OUTPUT_LIMIT, plans[0]);
        return Array.isArray(kindStr) ? [answer] : answer;
      }
      let at = 0;
      const out = [];
      for (const plan of plans) {
        const marker = j.elements[at++];
        const rawTotal = marker?.tags?.total, total = Number(rawTotal);
        if (marker?.type !== 'count' || rawTotal == null || !Number.isSafeInteger(total) || total < 0) return null;
        const delivered = Math.min(total, POI_OUTPUT_LIMIT);
        const rows = j.elements.slice(at, at + delivered);
        if (rows.length !== delivered || rows.some(row => row.type === 'count')) return null;
        out.push(poiRows(rows, total > delivered, plan));
        at += delivered;
      }
      return at === j.elements.length ? out : null;
    }

    function poiRows(elements, truncated, plan) {
      const out=[],seen=new Set();
      for(const el of elements){ const lat=(el.lat!=null)?el.lat:(el.center&&el.center.lat), lon=(el.lon!=null)?el.lon:(el.center&&el.center.lon); if(lat==null||lon==null) continue;
        const osm = el.type && el.id != null ? el.type + '/' + el.id : '';
        if (osm && seen.has(osm)) continue;
        if (osm) seen.add(osm);
        const t2=el.tags||{}; const nm2=t2.name||t2['name:en']||t2.operator||'';
        /* (#R72) keep the OSM wikipedia/wikidata/website tags so the pin popup can offer a real detail link */
        out.push({lng:+lon,lat:+lat,name:nm2,kind:t2.man_made||t2.industrial||t2.power||t2.amenity||t2.aeroway||t2.military||t2.landuse||t2.leisure||t2.railway||'',
          /* (world-object-graph) the element's OWN id — `node/123` — travels with the pin: the identity of the thing in OSM, which a
             later search, a renamed label or a refined coordinate does not change */
          osm,
          wiki:t2.wikipedia||'',wd:t2.wikidata||'',web:t2.website||t2['contact:website']||''}); if(out.length>=POI_OUTPUT_LIMIT) break; }
      out._partial=plan.selectors.length < plan.source.sel.length;
      out._truncated=truncated;
      return out; }
    /* (#R63) AI fallback for facilities OpenStreetMap doesn't tag ("ネット検索等から地図にマッピング"): a
       strict-JSON list of REAL notable facilities with best-estimate coordinates, clamped to the search box and
       clearly labelled as AI-estimated in the reply. */
    async function aiFacilities(kindStr,placeName,box){ let out=null;
      try{ const j=await askAIJSON('Facility type: "'+kindStr+'"\nArea: '+(placeName||'the bounding box below')+'\nBounding box (lng/lat): W '+(+box[0][0]).toFixed(2)+', S '+(+box[0][1]).toFixed(2)+', E '+(+box[1][0]).toFixed(2)+', N '+(+box[1][1]).toFixed(2),
        'You output ONLY strict JSON (no prose). List REAL, notable facilities of the requested type inside the given area: {"found":[{"name":str,"lng":num,"lat":num},...]} up to 25 entries. Coordinates must be your best real estimate INSIDE the bounding box. Skip anything you are not reasonably sure actually exists — an empty list is better than an invented site. If you know none, return {"found":[]}.');
        if(j&&Array.isArray(j.found)){ out=j.found.filter(f=>f&&f.name&&isFinite(+f.lng)&&isFinite(+f.lat)&&+f.lng>=+box[0][0]-0.5&&+f.lng<=+box[1][0]+0.5&&+f.lat>=+box[0][1]-0.5&&+f.lat<=+box[1][1]+0.5).map(f=>({lng:+f.lng,lat:+f.lat,name:String(f.name).slice(0,80),kind:'AI'})).slice(0,25); } }catch(_){}
      return out; }
    /* (#R69) SECOND independent facility source ("なんでもかんでもOpen Street Mapで済ませようとするな"):
       Wikidata. Curated encyclopedic entities with verified coordinates — a genuinely different dataset from
       OSM's crowd-tagged geometry. Country searches filter by ISO3 (P17 country whose P298 = the code, so no
       QID lookup round-trip); everything else uses the search bbox. Runs in PARALLEL with Overpass and the
       results are MERGED (name/proximity dedupe) with per-source counts in the reply so the basis is explicit.
       QIDs verified live against wbsearchentities + query.wikidata.org (2026-07). */
    const WD_KINDS=[
      [/oil|petrol|refin|石油|製油|原油|erdöl|raffiner|нефт|petróle|refiner/i,['Q12353044']],                    /* oil refinery */
      [/nuclear|原子力|原発|kernkraft|atomkraft|аэс|атомн/i,['Q134447']],                                        /* nuclear power plant */
      [/wind farm|wind power|風力|windkraft|windpark|ветро|eólic/i,['Q194356']],                                 /* wind farm */
      [/solar|太陽光|メガソーラー|solarpark|солнечн/i,['Q2298412']],                                             /* solar power plant */
      [/power (plant|station)|発電所|kraftwerk|электростанц|central eléctrica|centrales/i,['Q159719','Q134447','Q194356','Q2298412']],
      [/dam|ダム|staudamm|плотин|presa/i,['Q12323']],
      [/airport|airfield|空港|飛行場|flughafen|аэропорт|aeropuerto/i,['Q1248784']],
      [/port|harbou?r|港湾|港|hafen|порт|puerto/i,['Q44782']],
      [/military|army base|軍事|基地|駐屯地|militär|военн|militar/i,['Q245016','Q18691599']],                    /* military base + installation */
      [/mine|mining|鉱山|炭鉱|bergwerk|шахт|рудник|mina/i,['Q820477']],
      [/steel|製鉄|stahlwerk|сталелит|acería|acero/i,['Q2069494']],                                              /* steel mill */
      [/hospital|病院|krankenhaus|больниц|госпитал/i,['Q16917']],
      [/universit|大学|университет|universidad/i,['Q3918']],
      [/stadium|スタジアム|競技場|stadion|стадион|estadio/i,['Q483110']],
      [/prison|刑務所|gefängnis|тюрьм|prisión|cárcel/i,['Q40357']],
      [/lighthouse|灯台|leuchtturm|маяк|faro/i,['Q39715']],
      [/embass|大使館|botschaft|посольств|embajada/i,['Q3917681']],
      [/train station|railway station|駅|bahnhof|вокзал|estación/i,['Q55488']],
      [/desalination|淡水化|entsalzung|опреснит|desalinizadora/i,['Q51932686']],
      [/data ?cent(er|re)|データセンター|rechenzentrum|дата-центр|centro de datos/i,['Q671224']]
    ];
    async function wikidataPOIs(kindStr,box,iso3,signal){
      let qids=null; for(const k of WD_KINDS){ if(k[0].test(String(kindStr||''))){ qids=k[1]; break; } }
      if(!qids) return null;   /* kind has no curated Wikidata class → OSM/AI handle it */
      const langWD=({jp:'ja'})[HOST.lang]||HOST.lang||'en';
      const cls='VALUES ?cls { '+qids.map(q=>'wd:'+q).join(' ')+' } ?item wdt:P31 ?cls. ';
      const extent = !iso3 && boxOf(box);
      const boxes = extent ? splitBox(extent).filter(hasArea) : [];
      if (!iso3 && !boxes.length) return null;
      const scope=iso3
        ?('?country wdt:P298 "'+String(iso3).replace(/[^A-Z]/g,'')+'". ?item wdt:P17 ?country; wdt:P625 ?coord. ')
        : boxes.map(({ w, s, e, n }) =>
          '{ SERVICE wikibase:box { ?item wdt:P625 ?coord. bd:serviceParam wikibase:cornerSouthWest "Point(' +
          [w, s].map(coordinate).join(' ') + ')"^^geo:wktLiteral. bd:serviceParam wikibase:cornerNorthEast "Point(' +
          [e, n].map(coordinate).join(' ') + ')"^^geo:wktLiteral. } }').join(' UNION ') + ' ';
      /* (#R72) also pull the Wikipedia ARTICLE sitelink (UI language, then English) so the pin popup can link to it */
      const wikiHost=wikiLang(HOST.lang);   /* (#R318) 'zh-hans.wikipedia.org' does not exist — wikiLang() strips the script subtag */
      const q2='SELECT ?item ?itemLabel ?coord ?artL ?artE WHERE { '+cls+scope
        +'OPTIONAL { ?artL schema:about ?item; schema:isPartOf <https://'+wikiHost+'.wikipedia.org/>. } '
        +'OPTIONAL { ?artE schema:about ?item; schema:isPartOf <https://en.wikipedia.org/>. } '
        +'SERVICE wikibase:label { bd:serviceParam wikibase:language "'+langWD+',en". } } LIMIT 400';
      try{
        const j = await jsonWithin('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q2), 26000,
          { headers: { Accept: 'application/sparql-results+json' }, signal: signal || CTX.turnSignal?.() });
        const rows=j?.results?.bindings; if(!Array.isArray(rows)) return null;
        const out=[];
        for(const b of rows){ try{
          const m=/Point\(([-0-9.eE]+) ([-0-9.eE]+)\)/.exec((b.coord&&b.coord.value)||''); if(!m) continue;
          const nm2=(b.itemLabel&&b.itemLabel.value)||''; if(!nm2||/^Q\d+$/.test(nm2)) continue;   /* bare QID = no usable label */
          const art=(b.artL&&b.artL.value)||(b.artE&&b.artE.value)||'';
          const qid=((b.item&&b.item.value)||'').split('/').pop();
          out.push({lng:+m[1],lat:+m[2],name:nm2.slice(0,90),kind:'Wikidata',wikiUrl:art,wd:/^Q\d+$/.test(qid)?qid:''});
        }catch(_){} }
        return out;   /* [] = source answered, nothing tagged; null = source failed */
      }catch(_){ return null; } }
  return { overpassRaw, _gdeltNews, _gnewsNews, _leaderData, _wikiSummary, aiFacilities, overpassPOIs, wikidataPOIs };
}
