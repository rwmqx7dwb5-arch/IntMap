/* ============================================================================
 *  IntMap · Atlas capabilities — the `news.*` namespace   (js/atlas-cap-news.js)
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
import { IntMapSafe } from './safe-html-module.js';
import { worldObjects } from './atlas-world-objects.js';   /* (world-objects) the company and its news events, as real-world objects */
const WO = worldObjects;   /* the one session index (js/atlas-world-objects.js) */
import { str, int, bool, one, noArgs, list, num } from './atlas-caps.js';
import { R, warn } from './atlas-legacy-result.js';   /* (atlas-result-module) the capability reply and its two sentences, imported rather than handed in as K.R / K.note / K.warn */

const markup = IntMapSafe.markup;

/* (news-intelligence) the windows the news pulse counts over — the facade's own (js/news-intel.js WINDOWS); a
   request between two of them takes the next one up and SAYS so, rather than quietly answering another question */
const NEWS_WINDOWS = [1, 3, 7, 14];
function newsWindowDays(a) {
  const raw = a.days != null ? String(a.days) : String(a.window || '');
  const m = /(\d+(?:\.\d+)?)\s*(h|hour|hours|時間|d|day|days|日|w|week|weeks|週)?/i.exec(raw);
  let days = 7;
  if (m) { const v = +m[1], u = (m[2] || 'd').toLowerCase(); days = /^(h|hour|hours|時間)$/.test(u) ? v / 24 : /^(w|week|weeks|週)$/.test(u) ? v * 7 : v; }
  else if (/week|週/i.test(raw)) days = 7; else if (/today|今日|24/i.test(raw)) days = 1;
  const pick = NEWS_WINDOWS.find((w) => w >= days - 1e-9) || NEWS_WINDOWS[NEWS_WINDOWS.length - 1];
  return { days: pick, note: (m && Math.abs(pick - days) > 1e-9) ? ('window ' + raw + ' → ' + pick + ' d (the pulse counts 1, 3, 7 or 14 days)') : '' };
}
/* a category the reader named, as the key js/news-events.js uses — 'all' when none, null when it names nothing */
async function newsCategoryKey(c) {
  const want = String(c || '').trim(); if (!want) return 'all';
  try { await window.IntMapLazy.need('newsEvents'); } catch (_) { }
  const E = window.IntMapNewsEvents; if (!E) return 'all';
  const norm = (x) => String(x).toLowerCase().replace(/[^a-z0-9぀-ヿ一-鿿]+/g, '');
  if (norm(want) === 'all') return 'all';
  const cats = E.categories();
  const hit = cats.find((k) => norm(k.key) === norm(want) || norm(k.label) === norm(want)) || cats.find((k) => norm(k.key).indexOf(norm(want)) >= 0 || norm(k.label).indexOf(norm(want)) >= 0);
  return hit ? hit.key : null;
}

export default [
  /* (#R386) 出来事のカテゴリで News の一覧と地図を同時に絞る。docs/NEWS-EVENTS.md §9/§10。
     ⚠ observer は `paint`、produces は `map,explanation` ——research.events と同じ形である。
        最初は `panel` / `panel,map` と書いたが、capability audit の `map-verified` が
        **正しく赤くした**: 地図を約束するなら、地図を見る観測者でなければならない。
        この操作が実際に変えるのは `news-points` のピンと、返す件数の説明である。
     ⚠ `lazy` は js/lazy-modules.js に実在する id でなければならない（#R347 が 4 件の
        「存在しない lazy を名指しした行」を測っている）。`newsEvents` はそこに在る。 */
  {
    row: ['news.category',              'newsCategory',   'newsFilter,eventCategory',                                    'data',    'paint',   'panel.news',             'map,explanation',     'session', 'none',   'text',     'newsEvents', 'external'],
    ui: { at: ['#news-cat-chips .news-cat-chip[data-cat]'] },
    doc: [
      { in: 'news.category', text: 'NEWS CATEGORY FILTER: {"type":"newsCategory","text":str} \u2014 narrows the News list AND the map pins to ONE event category, or "all" to clear it. The eight categories are world, politics, business, technology, science_health, climate_weather, disasters, society (their localised names work too). Use when the user asks to see only one kind of news \u2014 \u300c\u707d\u5bb3\u306e\u30cb\u30e5\u30fc\u30b9\u3060\u3051\u8868\u793a\u3057\u3066\u300d, "show me just the business events", "clear the news filter". It filters what is ALREADY loaded: it does not fetch a new topic (use mapReport for that) and it does not answer a question (use events or analyze). The reply states how many events and how many pins remain, so an empty category is REPORTED rather than looking like a broken filter.\n' },
    ],
    schema: () => ({ type: 'object', properties: { text: str(), category: str(), q: str() }, anyOf: [{ required: ['text'] }, { required: ['category'] }, { required: ['q'] }] }), /* `newsCategory`; "all" clears the filter */
      /* (#R386) news.category — 一覧と地図を同時に絞る（docs/NEWS-EVENTS.md §9/§10）。述語は
         js/news-events.js の `passes()` 1 本なので片方だけに効く状態が作れない。⚠ **観測してから
         名乗る**: 件数とピンの本数を state provider から読み、0 件なら `partial` にする。 */
    async run(a, dctx, K) { const L = K.L, HOST = K.HOST, fetchData = K.fetchData, esc = K.esc;
      {
          const want=String(a.text||a.category||a.q||'').trim();
          if(!want) return R(false, warn(L('Name a category','カテゴリ名を指定してください','Kategorie angeben','Укажите категорию','Indique una categoría')), {meta:{code:'NEEDS_INPUT',category:'input',retryable:true,produced:[],userGoalSatisfied:false}});
          const okLazy=await window.IntMapLazy.need('newsEvents');
          const E=okLazy&&window.IntMapNewsEvents;
          if(!E) return R(false, warn(L('The events surface is not available','出来事の一覧が利用できません','Die Ereignisansicht ist nicht verfügbar','Лента событий недоступна','La vista de sucesos no está disponible')), {meta:{code:'MODULE_UNAVAILABLE',category:'capability',retryable:false,produced:[],userGoalSatisfied:false}});
          if(!(typeof HOST.newsSurfaceMode==='function'&&HOST.newsSurfaceMode()==='events')){ try{ if(typeof fetchData==='function') await fetchData(); }catch(_){} }
          const cats=E.categories();
          const norm=(x)=>String(x).toLowerCase().replace(/[^a-z0-9]+/g,'');
          const hit=(norm(want)==='all'||norm(want)===norm(L('All','すべて','Alle','Все','Todas')))
            ? {key:'all',label:L('All','すべて','Alle','Все','Todas')}
            : cats.find(c=>norm(c.key)===norm(want)||norm(c.label)===norm(want))
              || cats.find(c=>norm(c.key).indexOf(norm(want))>=0||norm(c.label).indexOf(norm(want))>=0);
          if(!hit) return R(false, warn(L('No such event category','そのカテゴリはありません','Keine solche Kategorie','Такой категории нет','No existe esa categoría')+': '+esc(want)+' — '+cats.map(c=>esc(c.label)).join(' · ')), {meta:{code:'NOT_FOUND',category:'input',retryable:true,semanticTarget:want,produced:[],userGoalSatisfied:false}});
          E.setCategory(hit.key);
          const st=E.state()||{};
          const n=Number(st.visibleEventCount)||0, pins=Number(st.visiblePinCount)||0;
          let html='<div style="font-weight:600;margin:2px 0 4px;">'+esc(hit.label)+'</div>';
          html+='<div style="font-size:11px;color:var(--text-muted);line-height:1.55;">'
            +n+' '+L('matching events','件の出来事','passende Ereignisse','подходящих событий','sucesos coincidentes')+' · '+pins+' '+L('pins','ピン','Pins','меток','pines')
            +(st.unplacedCount?(' · '+Number(st.unplacedCount)+' '+L('with no location','地点不明','ohne Ort','без места','sin ubicación')):'')
            +(st.multiSourceCount?(' · '+Number(st.multiSourceCount)+' '+L('reported by 2+ independent outlets','は独立2媒体以上が報道','von 2+ unabhängigen Quellen','сообщили 2+ независимых источника','con 2+ medios independientes')):'')
            +'</div>';
          const produced=[]; if(n) produced.push('panel'); if(pins) produced.push('map');
          return R(true, html, {meta:{code:n?'OK':'NO_RESULTS',category:n?'ok':'evidence',retryable:!n,semanticTarget:hit.key,
            produced,userGoalSatisfied:!!n,partial:!(n&&pins)}}); }
    },
  },

  /* ══ (news-intelligence) THE NEWS PULSE, THE COUNTRY BRIEF, OUTAGES BESIDE THE NEWS, COMPANIES IN THE NEWS,
     AND WHETHER THE COLLECTION IS ALIVE ═══════════════════════════════════════════════════════════════════
     docs/NEWS-EVENTS.md §16. The arithmetic is js/news-intel-core.js; the body is js/news-intel.js (lazy) behind
     the boot facade window.IntMapNewsIntel (js/news-pulse.js). These runs pick the arguments, call the facade and
     word the answer — they decide no fact. ⚠ A COUNT IS NOT A JUDGEMENT: every answer that ranks countries says
     that it counts what IntMap's news sources reported, so a quiet country is not presented as a calm one. */
  {
    row: ['news.pulse',                 'newsPulse',      'countryNews,newsByCountry,newsHeat',                          'data',    'layer',   'map.layer',              'map,explanation',     'session', 'none',   '',         'newsIntel'],
    commands: ['newspulse.rank', 'newspulse.toggle'],
    ui: { at: ['#dl-newspulse'] },
    doc: [
      { in: 'events', at: 30, text: 'NEWS PULSE BY COUNTRY: {"type":"newsPulse","window"?:"24h"|"3d"|"7d"|"14d","mode"?:"volume"|"rising","category"?:str,"n"?:int,"show"?:bool} — how many news EVENTS were FIRST REPORTED in each country over the window (from IntMap\'s own event table, every event it holds, not only the 200 in the News list), or with "mode":"rising" which countries rose most against the window before it. Shows the Layers row 「国ごとのニュースの脈」 unless "show":false, and REPLIES with the ranking and the totals. It follows the Chronos clock (the window ends at the clock\'s instant), so "what was in the news the week of 20 September" is the same call with the clock moved. Use for 「いま世界でニュースが多い国は？」, 「先週より報道が増えている国」, "where is the news this week", "which countries are rising in the news", "show me disaster news by country". The counts are what IntMap\'s news SOURCES reported, so a country with few events may simply be little covered — say so; never call it calm.\n' },
    ],
    schema: () => ({ type: 'object', properties: { window: str(), days: int(1, 14), mode: one('volume', 'rising'), category: str(), n: int(1, 40), show: bool() } }),
    async run(a, dctx, K) { const L = K.L, esc = K.esc;
      const N = window.IntMapNewsIntel;
      if (!N) return R(false, warn(L('The news pulse is not available', 'ニュースの脈を利用できません')), { meta: { code: 'MODULE_UNAVAILABLE', category: 'capability', retryable: false, produced: [], userGoalSatisfied: false } });
      const w = newsWindowDays(a);
      const mode = String(a.mode || '').toLowerCase() === 'rising' ? 'rising' : 'volume';
      const cat = await newsCategoryKey(a.category);
      if (cat === null) return R(false, warn(L('No such event category', 'そのカテゴリはありません') + ': ' + esc(a.category)), { meta: { code: 'NOT_FOUND', category: 'input', retryable: true, semanticTarget: String(a.category || ''), produced: [], userGoalSatisfied: false } });
      const show = a.show !== false;
      if (show) { await N.setOn(true); await N.setOptions({ windowDays: w.days, mode, category: cat }); }
      const r = await N.ranking({ windowDays: w.days, mode, category: cat, limit: a.n || 10 });
      if (!r || !r.ok) return R(false, warn(L('The news collection could not be reached — this does not mean nothing happened', 'ニュースの収集に到達できませんでした（何も起きていないという意味ではありません）')), { meta: { code: 'UPSTREAM_UNAVAILABLE', category: 'evidence', retryable: true, produced: [], userGoalSatisfied: false } });
      const wl = w.days === 1 ? L('24 h', '24時間') : L('{n} days', '{n}日').replace('{n}', String(w.days));
      let html = '<div style="font-weight:600;margin:2px 0 4px;">' + esc(mode === 'rising' ? L('Rising in the news — last {w}', 'ニュースが増えている国 — 直近{w}').replace('{w}', wl) : L('Most news events — last {w}', 'ニュースの出来事が多い国 — 直近{w}').replace('{w}', wl)) + '</div>';
      if (w.note) html += '<div style="font-size:11px;color:var(--text-muted);">' + esc(w.note) + '</div>';
      html += '<ol style="margin:4px 0 6px 18px;padding:0;font-size:12px;line-height:1.55;">' + r.top.map((c) => {
        const ch = c.change && c.change.kind === 'new' ? L('new', '新規') : (c.change && c.change.ratio ? ((c.change.ratio >= 1 ? '+' : '') + Math.round((c.change.ratio - 1) * 100) + '%') : '');
        return '<li>' + esc(c.country) + ' — ' + esc(L('{n} events', '{n} 件').replace('{n}', String(c.events))) + ' (' + esc(L('{p} before', '前の期間 {p}').replace('{p}', String(c.previous))) + (ch ? ', ' + esc(ch) : '') + ')</li>';
      }).join('') + '</ol>';
      html += '<div style="font-size:11px;color:var(--text-muted);line-height:1.5;">' + esc(L('{t} events first reported in the window across {c} countries ({u} with no place, {x} at sea). These are counts of what IntMap’s news sources reported; a country with few events may simply be little covered.', '期間中に新しく報じられた出来事 {t} 件・{c} か国（地点不明 {u} 件・海上 {x} 件）。IntMap のニュース源が報じたものの件数で、件数の少ない国は報道が少ないだけの場合があります。')
        .replace('{t}', String(r.total)).replace('{c}', String(r.countries)).replace('{u}', String(r.unplaced)).replace('{x}', String(r.atSea))) + '</div>';
      const n = r.top.length;
      return R(true, html, { meta: { code: n ? 'OK' : 'NO_RESULTS', category: n ? 'ok' : 'evidence', retryable: false, semanticTarget: mode + ':' + w.days + ':' + cat,
        produced: show ? ['map', 'explanation'] : ['explanation'], userGoalSatisfied: !!n, pulse: r } }); },
  },
  {
    row: ['news.brief',                 'newsBrief',      'countryBrief,countryNewsBrief,dailyBrief',                    'data',    'panel',   'panel.newsBrief',        'panel,explanation',   'session', 'none',   'country',  'newsIntel', 'external'],
    commands: ['newspulse.brief'],
    ui: { at: ['[data-nint-k]'] },
    doc: [
      { in: 'events', at: 40, text: 'COUNTRY NEWS BRIEF: {"type":"newsBrief","country":str,"window"?:"24h"|"3d"|"7d"|"14d"} — opens the brief of ONE country and replies with its facts: how many news events were first reported there in the window and in the window before, how many were reported by 2+ independent outlets, the categories, the most-reported events (headline, place, time, number of outlets), and the internet outages IODA measured in that country over the same days, each with the news first reported there around it (reported together — NOT shown to be connected; never say one caused the other). Use for 「イランの今週のニュースをまとめて」, 「ブラジルの日報」, "brief me on the news in Nigeria this week", "what happened in Japan in the last 3 days". It reads IntMap\'s whole event table, not only the loaded News list.\n' },
    ],
    schema: () => ({ type: 'object', properties: { country: str(), place: str(), window: str(), days: int(1, 14) }, anyOf: [{ required: ['country'] }, { required: ['place'] }] }),
    async run(a, dctx, K) { const L = K.L, esc = K.esc;
      const N = window.IntMapNewsIntel;
      const q = String(a.country || a.place || '').trim();
      if (!q) return R(false, warn(L('Name a country', '国名を指定してください')), { meta: { code: 'NEEDS_INPUT', category: 'input', retryable: true, produced: [], userGoalSatisfied: false } });
      if (!N) return R(false, warn(L('The news brief is not available', 'ニュースの日報を利用できません')), { meta: { code: 'MODULE_UNAVAILABLE', category: 'capability', retryable: false, produced: [], userGoalSatisfied: false } });
      const w = newsWindowDays(a);
      await N.setOptions({ windowDays: w.days });
      const r = await N.brief(q);
      if (!r || !r.ok) return R(false, warn(L('No such country', 'その国が見つかりません') + ': ' + esc(q)), { meta: { code: 'NOT_FOUND', category: 'input', retryable: true, semanticTarget: q, produced: [], userGoalSatisfied: false } });
      const wl = r.windowDays === 1 ? L('24 h', '24時間') : L('{n} days', '{n}日').replace('{n}', String(r.windowDays));
      let html = '<div style="font-weight:600;margin:2px 0 4px;">' + esc(r.country) + ' — ' + esc(L('news brief, last {w}', 'ニュースの日報・直近{w}').replace('{w}', wl)) + '</div>';
      html += '<div style="font-size:12px;line-height:1.55;">' + esc(L('{n} events first reported ({p} in the window before) · {m} by 2+ independent outlets', '新しく報じられた出来事 {n} 件（直前の期間 {p} 件）・独立した2媒体以上 {m} 件').replace('{n}', String(r.events)).replace('{p}', String(r.previous)).replace('{m}', String(r.multiSource))) + '</div>';
      if (r.top && r.top.length) html += '<ul style="margin:4px 0 6px 18px;padding:0;font-size:12px;line-height:1.5;">' + r.top.map((e) => '<li>' + esc(e.title) + ' <span style="color:var(--text-muted)">(' + esc([e.place, e.sources + ' ' + L('outlets', '媒体')].filter(Boolean).join(' · ')) + ')</span></li>').join('') + '</ul>';
      if (r.outagesReachable === false) html += '<div style="font-size:11px;color:var(--text-muted);">' + esc(L('IODA could not be reached — this is not an all-clear', 'IODA に到達できませんでした（障害が無いという意味ではありません）')) + '</div>';
      else if (r.outages && r.outages.length) html += '<div style="font-size:11.5px;line-height:1.5;">' + esc(L('{n} internet outage event(s) measured by IODA in this window — shown beside the news reported around them, not as their cause.', 'この期間に IODA が計測したインターネット障害 {n} 件 — 前後に報じられたニュースと並べており、原因としてではありません。').replace('{n}', String(r.outages.length))) + '</div>';
      return R(true, html, { meta: { code: r.events ? 'OK' : 'NO_RESULTS', category: r.events ? 'ok' : 'evidence', retryable: false, semanticTarget: r.key,
        produced: ['panel', 'explanation'], userGoalSatisfied: true, brief: r } }); },
  },
  {
    row: ['news.outages',               'outageNews',     'internetOutageNews,outagesAndNews',                           'data',    'none',    '',                       'explanation',         'read',    'none',   '',         'newsIntel'],
    ui: { none: '2026-11-16' },
    doc: [
      { in: 'events', at: 50, text: 'INTERNET OUTAGES BESIDE THE NEWS: {"type":"outageNews","days"?:1-14,"n"?:int} — the internet outage EVENTS IODA (Georgia Tech) measured in every country over the last days (start, duration, the signal that saw it, its score), each with the number of news events first reported in that country from the day before to the day after. Read live from IODA, never stored. Use for 「最近ネット遥断があった国とそのときのニュース」, "which countries had internet outages this week, and was there news". The count is what was REPORTED TOGETHER, not what was reported ABOUT the outage, and never a cause; for whether a place is offline RIGHT NOW use the internet-health layer (nethlth.report). If IODA cannot be reached say exactly that — it is not an all-clear.\n' },
    ],
    schema: () => ({ type: 'object', properties: { days: int(1, 14), n: int(1, 50) } }),
    async run(a, dctx, K) { const L = K.L, esc = K.esc;
      const N = window.IntMapNewsIntel;
      if (!N) return R(false, warn(L('The news pulse is not available', 'ニュースの脈を利用できません')), { meta: { code: 'MODULE_UNAVAILABLE', category: 'capability', retryable: false, produced: [], userGoalSatisfied: false } });
      const r = await N.outageNews({ days: a.days, limit: a.n });
      if (!r || !r.ok) return R(false, warn(L('IODA could not be reached — this is not an all-clear', 'IODA に到達できませんでした（障害が無いという意味ではありません）')), { meta: { code: 'UPSTREAM_UNAVAILABLE', category: 'evidence', retryable: true, produced: [], userGoalSatisfied: false } });
      let html = '<div style="font-weight:600;margin:2px 0 4px;">' + esc(L('Internet outages measured by IODA — last {d} days', 'IODA が計測したインターネット障害 — 直近{d}日').replace('{d}', String(r.days))) + '</div>';
      html += r.outages.length ? '<ul style="margin:4px 0 6px 18px;padding:0;font-size:12px;line-height:1.5;">' + r.outages.map((o) => '<li>' + esc(o.country) + ' — ' + esc(o.start.slice(0, 16).replace('T', ' ')) + ' UTC · ' + esc(o.signal)
        + (o.newsEventsAround != null ? ' · ' + esc(L('{n} news events reported there around it', '前後にその国で報じられた出来事 {n} 件').replace('{n}', String(o.newsEventsAround))) : '') + '</li>').join('') + '</ul>'
        : '<div style="font-size:12px;">' + esc(L('IODA recorded no outage events in this window', 'この期間、IODA は障害イベントを記録していません')) + '</div>';
      html += '<div style="font-size:11px;color:var(--text-muted);">' + esc(L('Source: IODA (Georgia Tech), read live and not stored. News counts are what was reported together, not a cause.', '出典: IODA（ジョージア工科大学）。その場で読み、保存していません。ニュースの件数は同時に報じられたもので、原因ではありません。')) + '</div>';
      return R(true, html, { meta: { code: r.outages.length ? 'OK' : 'NO_RESULTS', category: 'ok', retryable: false, produced: ['explanation'], userGoalSatisfied: true, outages: r } }); },
  },
  {
    row: ['news.health',                'newsHealth',     'newsFreshness,ingestHealth',                                  'data',    'none',    '',                       'explanation',         'read',    'none',   '',         'newsEvents'],
    commands: ['nethlth.report', 'nethlth.signals'],
    ui: { at: ['#news-ingest-health'] },
    doc: [
      { in: 'events', at: 60, text: 'IS THE NEWS CURRENT: {"type":"newsHealth"} — when IntMap\'s news collection last ran successfully, its rhythm, and which processing steps are failing (fetch, locate, embed, assign, link, entities, summarise, prune). Use for 「ニュースは最新？」, "is the news up to date", "why are there no new events". It distinguishes 「no update for N hours」 (the collection answered and has stalled) from 「could not check」 (the status could not be read — say exactly that, never that it is down).\n' },
    ],
    schema: () => noArgs('newsHealth'),
    async run(a, dctx, K) { const L = K.L, esc = K.esc;
      const ok = await window.IntMapLazy.need('newsEvents');
      const E = ok && window.IntMapNewsEvents;
      if (!E || !E.health) return R(false, warn(L('The news surface is not available', 'ニュースを利用できません')), { meta: { code: 'MODULE_UNAVAILABLE', category: 'capability', retryable: false, produced: [], userGoalSatisfied: false } });
      const h = await E.health();
      const when = h.lastOkAt ? new Date(h.lastOkAt).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '';
      let line;
      if (h.state === 'unverified') line = L('Could not check the news collection’s status — this does not mean it is down.', 'ニュース収集の状態を確認できませんでした（止まっているという意味ではありません）。');
      else if (h.state === 'stale') line = L('No successful update since {t} — the collection has stalled.', '{t} 以降、更新に成功していません（収集が止まっています）。').replace('{t}', when);
      else if (h.state === 'fresh') line = L('Last successful update {t}.', '最後に更新に成功したのは {t}。').replace('{t}', when);
      else line = L('No run of the news collection is recorded.', 'ニュース収集の実行記録がありません。');
      let html = '<div style="font-size:12px;line-height:1.55;">' + esc(line) + '</div>';
      if (h.rhythmMs) html += '<div style="font-size:11px;color:var(--text-muted);">' + esc(L('Runs every {m} min ({f}).', '{m} 分ごとに実行（{f}）。').replace('{m}', String(Math.round(h.rhythmMs / 60000))).replace('{f}', h.rhythmFrom === 'schedule' ? L('its schedule', '予定表') : L('the measured gap between runs', '実行間隔の実測'))) + '</div>';
      if (h.failing && h.failing.length) html += '<div style="font-size:11px;">' + esc(L('Steps failing now: {s}', '現在失敗している段: {s}').replace('{s}', h.failing.join(', '))) + '</div>';
      if (h.skipped && h.skipped.length) html += '<div style="font-size:11px;color:var(--text-muted);">' + esc(L('Steps switched off: {s}', '止めてある段: {s}').replace('{s}', h.skipped.join(', '))) + '</div>';
      return R(h.state !== 'unverified', html, { meta: { code: h.state === 'unverified' ? 'UNOBSERVED' : 'OK', category: h.state === 'unverified' ? 'evidence' : 'ok', retryable: h.state === 'unverified', produced: ['explanation'], userGoalSatisfied: h.state !== 'unverified', health: { state: h.state, lastOkAt: when || null, failing: h.failing, skipped: h.skipped } } }); },
  },
  {
    row: ['news.company',               'companyNews',    'newsAboutCompany,companyEvents',                              'data',    'panel',   'panel.company',          'panel,explanation',   'session', 'none', 'text',     'companyPanel', 'external'],
    commands: ['company.open', 'company.close'],
    ui: { at: ['[data-cop-tab="news"]'] },
    doc: [
      { in: 'events', at: 70, text: 'A COMPANY IN THE NEWS: {"type":"companyNews","company":str} — the news events whose headline or description names that company (matched against the company atlas\'s own roster by its registered name, its ticker with an exchange, or its common name with its capital letter; every match carries the sentence it rests on), opened on the company panel\'s News tab, with a line on the map from the company\'s nearest published site to each event. Use for 「トヨタの最近のニュース」, 「TSMC が出てくる出来事を地図で」, "news about Boeing", "where is Nike in the news". Only companies in the company atlas can be asked; a company it does not hold is NOT FOUND, not 「no news」.\n' },
    ],
    schema: () => ({ type: 'object', properties: { company: str(), text: str() }, anyOf: [{ required: ['company'] }, { required: ['text'] }] }),
    async run(a, dctx, K) { const L = K.L, esc = K.esc;
      const q = String(a.company || a.text || '').trim();
      if (!q) return R(false, warn(L('Name a company', '企業名を指定してください')), { meta: { code: 'NEEDS_INPUT', category: 'input', retryable: true, produced: [], userGoalSatisfied: false } });
      const ok = await window.IntMapLazy.need('companyPanel');
      const D = ok && window.IntMapCompanyData, P = ok && window.IntMapCompanyPanel;
      if (!D || !P || !window.IntMapNewsIntel) return R(false, warn(L('The company atlas is not available', '企業アトラスを利用できません')), { meta: { code: 'MODULE_UNAVAILABLE', category: 'capability', retryable: false, produced: [], userGoalSatisfied: false } });
      try { await D.index(); } catch (_) { }
      let row = null; try { row = D.get(q) || D.resolve(q) || null; } catch (_) { row = null; }
      if (!row || !row.id) return R(false, warn(L('That company is not in the company atlas', 'その企業は企業アトラスにありません') + ': ' + esc(q)), { meta: { code: 'NOT_FOUND', category: 'input', retryable: false, semanticTarget: q, produced: [], userGoalSatisfied: false } });
      await P.open(row.id, { focus: 'news' });
      const r = await window.IntMapNewsIntel.companyEvents(row.id);
      if (!r.ok) return R(false, warn(L('The news for this company could not be loaded', 'この企業のニュースを読み込めませんでした')), { meta: { code: 'UPSTREAM_UNAVAILABLE', category: 'evidence', retryable: true, produced: ['panel'], userGoalSatisfied: false } });
      const n = r.items.length;
      let html = '<div style="font-weight:600;margin:2px 0 4px;">' + esc(row.n || row.id) + ' — ' + esc(L('{n} news events name it', 'この企業が出てくる出来事 {n} 件').replace('{n}', String(n))) + '</div>';
      if (n) html += '<ul style="margin:4px 0 6px 18px;padding:0;font-size:12px;line-height:1.5;">' + r.items.slice(0, 8).map((x) => '<li>' + esc(x.row.representative_title || '') + ' <span style="color:var(--text-muted)">(' + esc([x.row.rep_place_name_en, (x.row.first_published_at || '').slice(0, 10)].filter(Boolean).join(' · ')) + ')</span></li>').join('') + '</ul>';
      else html += '<div style="font-size:12px;">' + esc(L('No event kept by IntMap (the last 30 days) names this company.', 'IntMap が保持している出来事（直近30日）に、この企業が出てくるものはありません。')) + '</div>';
      /* (world-objects) the company (positioned at its headquarters when the profile is loaded) and each news event that names it, each event `mentions` the company (the edge is written on the event, which is the side that carries the sentence it rests on) */
      let prof = null; try { prof = await D.profile(row.id); } catch (_) { /* no profile → the company object has no position, and says so */ }
      const { company: wCo, sites: wSites } = WO.fromCompanyProfile(row, prof);   /* the company, positioned as its profile knows it, and its sites tied `operated_by` */
      const wEv = r.items.slice(0, 20).map((x) => WO.fromEventRow(x.row, { links: wCo ? [{ rel: 'mentions', ref: wCo.ref, source: 'IntMap news' + (x.matchedBy ? ' (matched by ' + x.matchedBy + ')' : '') }] : [], facts: { matchedBy: x.matchedBy } })).filter(Boolean);
      WO.register([wCo].concat(wSites, wEv).filter(Boolean));
      return R(true, html, { exec: wCo ? { worldObjects: { subject: wCo.ref, objects: [WO.brief(wCo)], totals: { news_event: n } } } : undefined, meta: { code: n ? 'OK' : 'NO_RESULTS', category: n ? 'ok' : 'evidence', retryable: false, semanticTarget: row.id, produced: n ? ['panel', 'map', 'explanation'] : ['panel', 'explanation'], userGoalSatisfied: true,
        events: r.items.slice(0, 20).map((x) => ({ title: x.row.representative_title, place: x.row.rep_place_name_en, firstReported: x.row.first_published_at, matchedBy: x.matchedBy, evidence: x.evidence, publicId: x.row.public_id })) } }); },
  },
  /* ══ (news-story) A STORY — THE EVENTS WHOSE HEADLINES NAME THE SAME WORDS, PLAYED ON A TIMELINE AND THE MAP ════════
     docs/NEWS-EVENTS.md §17. The words are chosen by js/news-story-core.js suggest() from the headline (or given), the
     events are public.news_story's, the days / places / countries / spread are the core's; js/news-story.js draws the
     card and the map behind the boot door window.IntMapNewsIntel.story. This run picks the arguments and words the
     answer. ⚠ A STORY IS A STATED QUERY: the reply says «headlines naming …», never that the events are one story. */
  {
    row: ['news.story',                 'newsStory',      'followStory,storyline,storyTimeline,eventThread,newsThread',  'data',    'panel',   'panel.newsStory,camera', 'panel,explanation',   'session', 'none',   'text?',    'newsStory', 'external'],
    commands: ['newsstory.open'],
    ui: { at: ['#ev-story'] },
    doc: [
      { in: 'events', at: 45, text: 'FOLLOW A NEWS STORY: {"type":"newsStory","event"?:publicId,"text"?:str,"terms"?:[str],"play"?:bool} — every news EVENT of the last 60 days whose HEADLINE NAMES THE SAME WORDS, in time order, opened as a card with a playable timeline (new events per day) and drawn on the map: each report at its place, coloured by when it was first reported, and each newly reached place joined to the nearest place reported before it (the order of the reports — never a cause). Give "event" (a public id — the event the reader has open is used when none is given), or "text" (a headline, or the words of a topic such as "Sudan ceasefire"), or "terms" (the words themselves, lower case). From a headline the words are SUGGESTED (names in it that other headlines also use); the reply says which words were used and offers the other threads. Replies with the number of events, first and latest report, the busiest day, how many places and countries it reached and in what order, the farthest report from the first, and the events. Use for 「この出来事の続報を追って」, 「スーダン停戦の流れを時系列で」, "follow this story", "how did the AfD story spread", "play the Iran war story on the map", "show the timeline of the Vanuatu ferry sinking". It follows the Chronos clock (the story ends at the clock\'s instant). Say that the story is the events whose headlines name the words — not a judgement that they are one story.\n' },
    ],
    schema: () => ({ type: 'object', properties: { event: str(), text: str(), terms: list(str(), 1, 6), play: bool() } }),
    async run(a, dctx, K) { const L = K.L, esc = K.esc, HOST = K.HOST;
      const N = window.IntMapNewsIntel;
      if (!N || typeof N.story !== 'function') return R(false, warn(L('The news story is not available', 'ニュースのストーリーを利用できません')), { meta: { code: 'MODULE_UNAVAILABLE', category: 'capability', retryable: false, produced: [], userGoalSatisfied: false } });
      const terms = Array.isArray(a.terms) ? a.terms : (typeof a.terms === 'string' ? a.terms.split(/[,\s]+/) : []);
      let text = String(a.text || '').trim(), from = String(a.event || '').trim();
      /* no words and no event named: the event the reader has open (js/news-events.js state — observed on the page) */
      if (!text && !terms.length && !from) { try { await window.IntMapLazy.need('newsEvents'); const s = window.IntMapNewsEvents && window.IntMapNewsEvents.state(); from = (s && s.selectedEventId) || ''; } catch (_) { } }
      if (from && !text) {
        try {
          const { data } = await HOST.DB.from('news_events').select('public_id,representative_title').eq('public_id', from).limit(1);
          if (data && data[0]) text = String(data[0].representative_title || '');
        } catch (_) { }
        if (!text) return R(false, warn(L('No such news event', 'その出来事が見つかりません') + ': ' + esc(from)), { meta: { code: 'NOT_FOUND', category: 'input', retryable: false, semanticTarget: from, produced: [], userGoalSatisfied: false } });
      }
      if (!text && !terms.length) return R(false, warn(L('Name an event, a headline or the words of the story', '出来事・見出し・ストーリーの語のどれかを指定してください')), { meta: { code: 'NEEDS_INPUT', category: 'input', retryable: true, produced: [], userGoalSatisfied: false } });
      const r = await N.story({ text, terms, from: from || null });
      if (!r || r.ok === false) return R(false, warn(L('The news collection could not be reached — this does not mean there is no story', 'ニュースの収集に到達できませんでした（ストーリーが無いという意味ではありません）')), { meta: { code: 'UPSTREAM_UNAVAILABLE', category: 'evidence', retryable: true, produced: [], userGoalSatisfied: false } });
      if (a.play && r.events > 1) { try { const b = await N.storyReady(); if (b) b.play(); } catch (_) { } }
      const fmtD = (iso) => (iso ? String(iso).slice(0, 10) : '');
      let html = '<div style="font-weight:600;margin:2px 0 4px;">' + esc(r.naming) + '</div>';
      if (!r.terms.length) {
        html += '<div style="font-size:12px;line-height:1.55;">' + esc(L('No name in this headline is shared by enough other events to make a thread on its own. The card shows its words; choose some to follow them.', 'この見出しには、それだけで流れになるほど他の出来事と共有されている名前がありません。カードに語を並べたので、選ぶとその語で追えます。')) + '</div>';
      } else if (!r.events) {
        html += '<div style="font-size:12px;line-height:1.55;">' + esc(L('No event of the last 60 days has all of these words in its headline.', '直近60日に、これらの語をすべて見出しに含む出来事はありません。')) + '</div>';
      } else {
        html += '<div style="font-size:12px;line-height:1.55;">' + esc(L('{n} events from {a} to {b} · busiest day {p} ({k}) · reached {c} countries and {q} places · farthest report {f} km from the first', '{n} 件・{a}〜{b}・最も多い日 {p}（{k} 件）・{c} か国 {q} 地点に広がり・初報から最も遠い報道は {f} km')
          .replace('{n}', String(r.events) + (r.cut ? '+' : '')).replace('{a}', fmtD(r.firstReported)).replace('{b}', fmtD(r.latest)).replace('{p}', r.peakDay ? r.peakDay.day : '').replace('{k}', String(r.peakDay ? r.peakDay.n : 0))
          .replace('{c}', String(r.countries.length)).replace('{q}', String(r.places)).replace('{f}', String(r.farthestKm))) + '</div>';
        if (r.countries.length) html += '<div style="font-size:11.5px;color:var(--text-muted);margin-top:2px;">' + esc(L('Countries in the order first reported: ', '最初に報じられた順の国: ')) + esc(r.countries.slice(0, 10).map((c) => c.country).join(' → ')) + '</div>';
        html += '<ul style="margin:4px 0 6px 18px;padding:0;font-size:12px;line-height:1.5;">' + r.timeline.slice(-8).map((e) => '<li>' + esc(fmtD(e.firstReported)) + ' — ' + esc(e.title) + (e.place ? ' <span style="color:var(--text-muted)">(' + esc(e.place) + ')</span>' : '') + '</li>').join('') + '</ul>';
      }
      if (r.choices && r.choices.length > 1) html += '<div style="font-size:11px;color:var(--text-muted);">' + esc(L('Other threads: ', '他の流れ: ')) + esc(r.choices.filter((c) => c.terms.join(',') !== r.terms.join(',')).slice(0, 3).map((c) => c.terms.join(' + ') + ' (' + c.events + ')').join(' · ')) + '</div>';
      html += '<div style="font-size:11px;color:var(--text-muted);line-height:1.5;">' + esc(L('A story here is every event whose headline names these words; IntMap does not judge that they are one story.', 'ここでのストーリーは、見出しにこれらの語を含む出来事のすべてで、IntMap が 1 つの話だと判定したものではありません。')) + '</div>';
      const n = r.events || 0;
      return R(true, html, { meta: { code: n ? 'OK' : 'NO_RESULTS', category: n ? 'ok' : 'evidence', retryable: false, semanticTarget: (r.terms || []).join(','),
        produced: ['panel', 'explanation'], userGoalSatisfied: !!r.terms.length, story: r } }); },
  },
  /* ══ (news-event-history) THE LONG RECORD — EVENTS KEPT FOR YEARS, ASKED BY TIME, PLACE, FACILITY AND KIND ═══════════
     docs/NEWS-EVENTS.md §19. public.news_event_history keeps the events worth keeping (reported by 2+ independent source
     families, or tied to a world-graph object / company, or starred) long after the 30-day events and the 72-hour articles
     are gone. This reads it through news_history_search; nothing is drawn and the clock does not move.
     ⚠ THE ARCHIVE HAS A START: the reply carries coverage_from, and an empty answer for an earlier period is «the archive
     does not reach back that far», never «nothing happened». ⚠ A `thread` is one facility's series (the facility the text
     names, or the same company in the same 1-degree cell); another event in the same region is another thread. */
  {
    row: ['news.history',               'newsHistory',    'pastEvents,eventArchive,facilityTimeline,eventsSince,newsArchive', 'data',    'none',    '',                       'explanation',         'read',    'none',   '',         '',         'external'],
    ui: { none: '2026-11-20' },
    doc: [
      { in: 'events', at: 47, text: 'THE LONG RECORD OF NEWS EVENTS / 過去の出来事の履歴: {"type":"newsHistory","q"?:"words that must all appear","from"?:"YYYY-MM-DD","to"?:"YYYY-MM-DD","bbox"?:[west,south,east,north],"kinds"?:["plan"|"construction_start"|"operational"|"expansion"|"closure"|"acquisition"|"other"],"worldRef"?:"facility:wd-Q…","company"?:companyId,"thread"?:threadKey} — events kept for YEARS (not just the live 30 days), each with a permanent id, time, place, the world-graph objects and companies its text names, its source links and its update log. Filter by time, a bounding box you choose for a region (e.g. Southeast Asia ≈ [92,-11,141,29]), the kind the HEADLINE reports (plan → construction_start → operational / expansion / closure / acquisition), one facility (worldRef) or one company, and words. Rows sharing a "thread" are ONE facility\'s series in time order; rows in the same region with different threads are different events — never merge them. Replies with the matches newest first, the total count, and WHAT THE ARCHIVE COVERS (coverage_from … coverage_to). Use for 「2010年以降の東南アジアの半導体工場の建設・閉鎖・買収」, 「このLNG基地の計画から稼働までの経緯」, "factory closures in Vietnam since 2020", "what happened at this terminal over the years". If the period asked starts before coverage_from, SAY the archive starts then — an empty answer for earlier years means the archive does not reach back, not that nothing happened. The kind comes from the headline wording and may be "other"; do not state more than the headline and the source links say.\n' },
    ],
    phrases: () => ['過去の出来事', '出来事の履歴', '建設・閉鎖・買収', '工場の建設', '着工から稼働'].concat(['past events', 'event history', 'since 2010', 'plant closures', 'construction and closure']),
    schema: () => ({ type: 'object', properties: { q: str(), from: str(), to: str(), bbox: list(num(-180, 180), 4, 4), kinds: list(str(), 1, 7), worldRef: str(), company: str(), thread: str(), limit: int(1, 1000) } }),
    async run(a, dctx, K) { const L = K.L, esc = K.esc, HOST = K.HOST;
      const day = (s) => { const t = Date.parse(String(s || '').trim()); return Number.isFinite(t) ? new Date(t).toISOString() : null; };
      if (a.from && !day(a.from)) return R(false, warn(L('"from" must be a date such as 2010-01-01', '"from" は 2010-01-01 のような日付で指定してください')), { meta: { code: 'BAD_INPUT', category: 'input', retryable: true, produced: [], userGoalSatisfied: false } });
      if (a.to && !day(a.to)) return R(false, warn(L('"to" must be a date such as 2024-12-31', '"to" は 2024-12-31 のような日付で指定してください')), { meta: { code: 'BAD_INPUT', category: 'input', retryable: true, produced: [], userGoalSatisfied: false } });
      let res;
      try {
        res = await HOST.DB.rpc('news_history_search', { p_q: a.q || null, p_from: day(a.from), p_to: day(a.to), p_bbox: Array.isArray(a.bbox) && a.bbox.length === 4 ? a.bbox : null,
          p_kinds: Array.isArray(a.kinds) && a.kinds.length ? a.kinds : null, p_world_ref: a.worldRef || null, p_company: a.company || null, p_thread: a.thread || null, p_limit: a.limit || 100 }, { get: true });
      } catch (_) { res = { error: true }; }
      if (!res || res.error || !res.data) return R(false, warn(L('The event record could not be read — this does not mean nothing happened', '出来事の記録を読めませんでした（何も起きていないという意味ではありません）')), { meta: { code: 'UPSTREAM_UNAVAILABLE', category: 'evidence', retryable: true, produced: [], userGoalSatisfied: false } });
      const d = res.data, rows = Array.isArray(d.rows) ? d.rows : [], cf = d.coverage_from ? String(d.coverage_from).slice(0, 10) : '';
      const reachesBack = !a.from || !cf || day(a.from) >= Date.parse(d.coverage_from);
      let html = '<div style="font-weight:600;margin:2px 0 4px;">' + esc(L('{n} events in the long record', '長期の記録に {n} 件').replace('{n}', String(d.total || 0))) + '</div>';
      html += '<div style="font-size:11.5px;color:var(--text-muted);">' + esc(L('The record covers {a} to {b} ({k} events kept)', '記録の範囲: {a} 〜 {b}（保存 {k} 件）').replace('{a}', cf).replace('{b}', d.coverage_to ? String(d.coverage_to).slice(0, 10) : '').replace('{k}', String(d.archived || 0))) + '</div>';
      if (!reachesBack) html += '<div style="font-size:12px;line-height:1.55;color:var(--warn,#b45309);">' + esc(L('You asked from {f}, but the record starts {a}: earlier years are not in it — that is a limit of the record, not evidence that nothing happened.', '{f} 以降を尋ねられましたが、記録は {a} から始まります。それ以前は記録にありません（何も起きなかったという意味ではありません）。').replace('{f}', String(a.from).slice(0, 10)).replace('{a}', cf)) + '</div>';
      html += '<ul style="margin:4px 0 6px 18px;padding:0;font-size:12px;line-height:1.5;">' + rows.slice(0, 40).map((e) => '<li>' + esc(String(e.occurred_at).slice(0, 10)) + ' <b>' + esc(e.kind) + '</b> — ' + esc(e.title) + (e.place_name ? ' <span style="color:var(--text-muted)">(' + esc(e.place_name) + ')</span>' : '') + (e.world_refs && e.world_refs.length ? ' <span style="color:var(--text-muted)">[' + esc(e.world_refs.join(', ')) + ']</span>' : '') + '</li>').join('') + '</ul>';
      if (rows.length > 40) html += '<div style="font-size:11px;color:var(--text-muted);">' + esc(L('{n} more are in the result data.', 'あと {n} 件は結果データにあります。').replace('{n}', String(rows.length - 40))) + '</div>';
      html += '<div style="font-size:11px;color:var(--text-muted);line-height:1.5;">' + esc(L('The kind is read from each headline\'s wording and may be "other"; rows with the same thread are one facility\'s series, rows in the same region with different threads are different events.', '種別は見出しの文言から読み取ったもので "other" のこともあります。thread が同じ行は 1 つの施設の経緯、同じ地域でも thread が違う行は別の出来事です。')) + '</div>';
      return R(true, html, { meta: { code: d.total ? 'OK' : 'NO_RESULTS', category: d.total ? 'ok' : 'evidence', retryable: false, semanticTarget: a.q || a.thread || a.worldRef || 'all',
        produced: ['explanation'], userGoalSatisfied: true, history: { total: d.total, coverageFrom: d.coverage_from, coverageTo: d.coverage_to, reachesBack, rows } } }); },
  },
  {
    row: ['news.edition',              'newsEdition',    'todayOnTheMap,dailyEdition,newsDigest,todaysNews,dayInNews',  'data',    'panel',   'panel.newsEdition,camera', 'panel,explanation', 'session', 'none',   '',         'newsEdition', 'external'],
    commands: ['newsedition.open'],
    ui: { at: ['#news-edition-entry'] },
    doc: [
      { in: 'events', at: 400, text: 'TODAY ON THE MAP (the day\'s news edition): {"type":"newsEdition","day"?:"YYYY-MM-DD","play"?:bool} — every news EVENT reported during the 24 hours up to the Chronos clock\'s instant (or, with "day", during that UTC day of the ~30-day archive), ranked by the number of INDEPENDENT OUTLETS that have reported it, opened as a card and drawn on the map (the top ten numbered, every other placed event as a dot). Replies with the window, how many events (new in the window / continuing from earlier / by 2+ outlets), HOW MANY WERE FIRST REPORTED SINCE THE READER\'S LAST VISIT (this browser opened the edition then) and which of the top ten they are, the top ten (headline, place, outlets, first report), the topics and the countries reported from, and the edition\'s link. "play":true flies the camera to the top ten in order. Use for 「世界で何が起きた？」, 「前回から何が新しい？」, 「最も多く報じられた出来事」, 「10月5日のニュースまとめ」, "what happened in the world today", "what\'s new since I last looked", "today\'s top news on the map", "news digest for yesterday". It follows the Chronos clock. Say that the rank counts outlets — it is not a judgement of importance — and that for a past day the counts are the events\' counts now.\n' },
    ],
    /* the reader's own words for it — 「今日」 is here and not in the catalogue text: five blocks already carry it, so as a
       documentation term it ranks nothing (DOC_TERM_MAX_DF) and only takes the word from the capability that had it */
    phrases: () => ['今日のニュース', '今日の世界', '前回から新しい', 'ニュースのまとめ'].concat(['today on the map', 'news digest', 'top news today', 'since i last looked', 'what happened today']),   /* the Japanese phrases, then the English words — two lists, not translations of each other */
    schema: () => ({ type: 'object', properties: { day: str(), play: bool() } }),
    async run(a, dctx, K) { const L = K.L, esc = K.esc;
      const N = window.IntMapNewsIntel;
      if (!N || typeof N.edition !== 'function') return R(false, warn(L('Today on the map is not available', '今日の世界を利用できません')), { meta: { code: 'MODULE_UNAVAILABLE', category: 'capability', retryable: false, produced: [], userGoalSatisfied: false } });
      const day = String(a.day || '').trim();
      const r = await N.edition(Object.assign(day ? { day } : {}, a.play ? { play: true } : {}));
      if (r && r.error === 'no_such_day') return R(false, warn(L('There is no edition for that day — give a past or present day as YYYY-MM-DD', 'その日の版はありません。過去か今日の日付を YYYY-MM-DD で指定してください') + ': ' + esc(day)), { meta: { code: 'NEEDS_INPUT', category: 'input', retryable: true, semanticTarget: day, produced: [], userGoalSatisfied: false } });
      if (!r || r.ok === false) return R(false, warn(L('The news collection could not be read — this does not mean there was no news', 'ニュースの収集を読めませんでした（ニュースが無かったという意味ではありません）')), { meta: { code: 'UPSTREAM_UNAVAILABLE', category: 'evidence', retryable: true, produced: [], userGoalSatisfied: false, errorKind: r && r.errorKind } });
      const when = r.kind === 'day' ? L('{d} (UTC)', '{d}（UTC）').replace('{d}', String(r.day)) : L('24 hours to {t} UTC', '{t} UTC までの 24 時間').replace('{t}', String(r.until || '').slice(0, 16).replace('T', ' '));
      let html = '<div style="font-weight:600;margin:2px 0 4px;">' + esc(r.kind === 'day' ? L('The day on the map', 'この日の世界') : L('Today on the map', '今日の世界')) + ' — ' + esc(when) + '</div>';
      if (!r.events) html += '<div style="font-size:12px;line-height:1.55;">' + esc(L('The news collection has no event reported during this window.', 'この期間に報じられた出来事は、ニュースの収集にありません。')) + '</div>';
      else {
        html += '<div style="font-size:12px;line-height:1.55;">' + esc(L('{n} events · {a} new · {b} continuing · {m} by 2+ independent outlets', '{n} 件・新しく {a} 件・以前から続く {b} 件・独立した2媒体以上 {m} 件')
          .replace('{n}', String(r.events) + (r.cut ? '+' : '')).replace('{a}', String(r.newInWindow)).replace('{b}', String(r.continuing)).replace('{m}', String(r.multiSource))) + '</div>';
        if (r.newSinceLastVisit != null) html += '<div style="font-size:12px;line-height:1.55;">' + esc(L('{n} reached the news collection since your last visit ({t} UTC) — {k} of the top ten', '前回（{t} UTC）以降にニュースの収集へ届いたもの {n} 件——上位10件のうち {k} 件').replace('{n}', String(r.newSinceLastVisit)).replace('{t}', String(r.lastVisit || '').slice(0, 16).replace('T', ' ')).replace('{k}', String(r.newSinceLastVisitInTop))) + '</div>';
        else if (r.lastVisit) html += '<div style="font-size:12px;line-height:1.55;">' + esc(L('The number that reached the news collection since your last visit could not be counted — this is not zero', '前回以降にニュースの収集へ届いた件数を数えられませんでした（0 件という意味ではありません）')) + '</div>';
        html += '<ol style="margin:4px 0 6px 18px;padding:0;font-size:12px;line-height:1.5;">' + r.top.map((e) => '<li>' + esc(e.title) + ' <span style="color:var(--text-muted)">(' + esc([e.place || e.country, e.outlets + ' ' + L('outlets', '媒体'), e.newInWindow ? '' : L('continuing from earlier', '以前から続く')].filter(Boolean).join(' · ')) + ')</span></li>').join('') + '</ol>';
        if (r.countries && r.countries.length) html += '<div style="font-size:11.5px;color:var(--text-muted);">' + esc(L('Reported most from: ', '報道の多い国: ')) + esc(r.countries.slice(0, 6).map((c) => c.country + ' ' + c.events).join(' · ')) + '</div>';
      }
      html += '<div style="font-size:11px;color:var(--text-muted);line-height:1.5;">' + esc(L('Ranked by the number of independent outlets that have reported each event — a count, not a judgement of importance.', '各出来事を報じた独立した媒体の数の順——数であって、重要度の判定ではありません。')) + '</div>';
      return R(true, html, { meta: { code: r.events ? 'OK' : 'NO_RESULTS', category: r.events ? 'ok' : 'evidence', retryable: false, semanticTarget: r.day || 'latest',
        produced: ['panel', 'explanation'], userGoalSatisfied: true, edition: r } }); },
  },
  /* ══ (news-with-history) A NEWS EVENT'S GROUND, READ AGAINST ITS HISTORY ══════════════════════════════════════════
     The SAME record the event card's «This place's past» draws (js/event-past.js): who held the event's point
     (js/place-history.js), the recorded wars that reached it (js/war-layer.js atPoint) and the national elections fought
     there (js/elections.js atPoint). An event placed only on a country's representative point gets the country's wars
     and elections and no point timeline, and the answer says why. Read-only: nothing is drawn, the clock does not move. */
  {
    row: ['news.eventPast',             'eventPast',      'eventPlacePast,eventHistory,newsPlaceHistory,eventBackground', 'data',    'none',    '',                       'explanation',         'read',    'none',   'text?',    'newsEvents'],
    ui: { none: '2026-11-19' },
    doc: [
      { in: 'events', at: 46, text: 'A NEWS EVENT\'S PLACE IN HISTORY / この出来事の土地の過去: {"type":"eventPast","event"?:publicId} — the ground a live news event stands on, read against IntMap\'s historical records: (1) WHO HELD THAT EXACT POINT, oldest first (the same record as time.placeHistory: polities with spans, edge kinds, record IDs, and the gaps no record covers); (2) THE GROUND IN THE RECORDED WARS — for each of the wars IntMap draws day by day, which side the war record puts the point on from which day to which day (the record\'s control and dated front lines, the rules the war layer paints by — a side means the state was a PARTY, not that fighting reached the point) and the war\'s dated events in the country the point lay in (where something is recorded); (3) THE NATIONAL ELECTIONS FOUGHT THERE — the newest election of each chamber whose districts contain the point, with the seat totals and the district\'s own result. Precision is the event\'s own: an event placed on a COUNTRY (or a first-level unit, an organisation, or with no stated precision) has only a representative point, so it gets no point timeline; its wars are asked of the country\'s PRESENT LAND — every state that held part of it during each war, with shareOfPresentLandPct and its side — and a period with predecessorRecord:true is the record of a state that held that land then, NOT of this country (say «as part of the USSR», never that the country itself fought); then the country\'s national elections — and the answer says so (place.level, place.why). The same mark is on a point\'s periods when the state then is not the state that holds the point now. The event the reader has open is used when none is named. Answer only from what it returns: the war record is a handful of wars, not every conflict — a war it does not list is one IntMap has no record of, never «there was none»; quote a gap as a gap. Use for 「この出来事の場所の歴史は」「このニュースの土地は昔どこの国だった」「この場所で過去に戦争は」「ここの選挙区は誰が勝った」「what is the history of where this happened」. ' },
    ],
    phrases: () => ['この出来事の場所の歴史', 'この土地の過去', 'ニュースの場所の歴史', 'この場所で過去に戦争', 'この出来事の選挙区'].concat(['history of where this happened', 'event place history', 'past of this news place']),   /* the Japanese phrases, then the English words — two lists, not translations of each other */
    schema: () => ({ type: 'object', properties: { event: str() } }),
    async run(a, dctx, K) { const L = K.L, esc = K.esc, HOST = K.HOST;
      let pid = String(a.event || '').trim();
      try { await window.IntMapLazy.need('newsEvents'); } catch (_) { }
      const NE = window.IntMapNewsEvents;
      if (!NE || typeof NE.itemByPublicId !== 'function') return R(false, warn(L('The news events are not available', 'ニュースの出来事を利用できません')), { meta: { code: 'MODULE_UNAVAILABLE', category: 'capability', retryable: false, produced: [], userGoalSatisfied: false } });
      /* no event named: the event the reader has open (js/news-events.js state — observed on the page) */
      if (!pid) { try { const s = NE.state(); pid = (s && s.selectedEventId) || ''; } catch (_) { } }
      if (!pid) return R(false, warn(L('Name a news event, or open one', 'ニュースの出来事を指定するか、開いてください')), { meta: { code: 'NEEDS_INPUT', category: 'input', retryable: true, produced: [], userGoalSatisfied: false } });
      let item = null;
      try { item = await NE.itemByPublicId(pid); }
      catch (_) { return R(false, warn(L('The news collection could not be reached — this does not mean the event does not exist', 'ニュースの収集に到達できませんでした（出来事が無いという意味ではありません）')), { meta: { code: 'UPSTREAM_UNAVAILABLE', category: 'evidence', retryable: true, produced: [], userGoalSatisfied: false } }); }
      if (!item) return R(false, warn(L('No such news event', 'その出来事が見つかりません') + ': ' + esc(pid)), { meta: { code: 'NOT_FOUND', category: 'input', retryable: false, semanticTarget: pid, produced: [], userGoalSatisfied: false } });
      const EP = await import('./event-past.js');
      let lang = 'en'; try { lang = HOST.lang || 'en'; } catch (_) { lang = 'en'; }
      const place = EP.eventPlace(item);
      const rec = await EP.readPast(place);
      try { EP.ensureCss(); } catch (_) { }
      const exec = { eventPast: Object.assign({ event: pid }, EP.forAtlas(rec)) };
      const ok = place.level !== 'none';
      return R(ok, markup`<div><b>${L('This place’s past', 'この土地の過去') + (place.name ? ' — ' + place.name : '')}</b>${EP.pastHtml(rec, lang, { inert: true })}</div>`,
        { exec, meta: { code: ok ? 'OK' : 'NO_RESULTS', category: ok ? 'ok' : 'evidence', retryable: false, semanticTarget: pid, produced: ['explanation'], userGoalSatisfied: ok } });
    },
  },
];
