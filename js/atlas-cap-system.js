/* ============================================================================
 *  IntMap · Atlas capabilities — the `system.*` namespace   (js/atlas-cap-system.js)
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
import { str, bool, one, int, loose, noArgs } from './atlas-caps.js';
import { IntMapLang } from './lang-registry.js';
import { icon } from './icons.js';   /* (icon-system) the one icon set — js/icons.js */
import { statusPage, whatsNew } from './layer-state.js';   /* (shell-experience) the status page, read as text by `diagnose`; (ops-next) the what's-new list, read by `whatsNew` */
import { registryConsistency, missingUiEntries, probeAiProxy } from './atlas-selfcheck.js';   /* (atlas-os) what the diagnosis can see of Atlas itself */
import { capabilityEntries } from './atlas-caps.js';
import { R, note, warn } from './atlas-legacy-result.js';

const markup = IntMapSafe.markup;   /* (atlas-result-module) the capability reply and its two sentences, imported rather than handed in as K.R / K.note / K.warn */

/* ══ (atlas-os) ATLAS ITSELF — the registry it booted with, the AI relay, the buttons its commands name ═══
   js/atlas-selfcheck.js holds the three readings; this renders them. Each line is green, red, or GREY for
   «could not observe» — a reading that did not happen is never shown as either of the other two. */
async function atlasSelf(K) {
  const L = K.L, esc = K.esc;
  const facts = {}; let ok = true;
  const dot = (b) => markup`<span style="color:${b == null ? 'var(--text-muted)' : (b ? '#34c759' : '#ff3b30')}">${icon('dot')}</span>`;
  let h = markup`<div style="font-weight:600;margin:10px 0 6px;">${L('Atlas itself', 'Atlas 自身')}</div><div style="font-size:12px;line-height:1.75;">`;
  /* ① the registry against the modules */
  let rc = null;
  try { const M = await import('./atlas-caps-modules.js'); rc = registryConsistency(capabilityEntries(M.CAPABILITY_MODULES), K.CAPS); } catch (_) { rc = null; }
  facts.registry = rc;
  if (!rc) h = markup`${h}${dot(null)} ${L('Capability registry: could not be read', '能力の登録: 読めませんでした')}<br>`;
  else {
    const bad = rc.implementedUnregistered.length + rc.registeredWithoutEntry.length + rc.spellingDrift.length;
    if (bad) ok = false;
    h = markup`${h}${dot(!bad)} ${L('Capability registry', '能力の登録')}: ${rc.registered} ${L('registered', '件が登録')} · ${rc.entries} ${L('implemented', '件が実装')}`;
    if (rc.implementedUnregistered.length) h = markup`${h}<br>${icon('warning')} ${L('implemented but not in the registry Atlas searches (the page carries stale generated rows)', '実装されているが、Atlas が検索する登録に無い（生成された行が古い）')}: ${rc.implementedUnregistered.join(', ')}`;
    if (rc.registeredWithoutEntry.length) h = markup`${h}<br>${icon('warning')} ${L('registered but with nothing to run', '登録されているが実行するものが無い')}: ${rc.registeredWithoutEntry.join(', ')}`;
    if (rc.spellingDrift.length) h = markup`${h}<br>${icon('warning')} ${L('dispatch spelling differs', '呼び名が食い違う')}: ${rc.spellingDrift.map((d) => d.id + ' (' + d.entry + ' / ' + d.registry + ')').join(', ')}`;
    h = markup`${h}<br>`;
  }
  /* ② the AI relay */
  let ai = null; try { const W = (typeof window !== 'undefined') ? window : globalThis; ai = await probeAiProxy((typeof fetch === 'function') ? fetch : null, W.SUPABASE_URL, W.SUPABASE_ANON_KEY, 8000); } catch (_) { ai = { state: 'unobservable' }; }
  facts.aiProxy = ai;
  if (ai.state === 'reachable') h = markup`${h}${dot(true)} ${L('AI relay (ai-proxy)', 'AI 中継（ai-proxy）')}: ${L('reachable', '到達可能')} · ${ai.ms}ms<br>`;
  else if (ai.state === 'unobservable') h = markup`${h}${dot(null)} ${L('AI relay (ai-proxy)', 'AI 中継（ai-proxy）')}: ${L('could not be observed from this page (not the same as down)', 'このページからは観測できませんでした（停止とは限りません）')}<br>`;
  else { ok = false; h = markup`${h}${dot(false)} ${L('AI relay (ai-proxy)', 'AI 中継（ai-proxy）')}: ${L('answered with an error', 'エラーを返しました')} ${String(ai.status)}${ai.error ? markup` (${ai.error})` : ''}<br>`; }
  /* ③ the buttons the kernel's commands declare */
  let ui = null; try { ui = missingUiEntries((typeof window !== 'undefined') ? window.IntMapOS : null, (typeof document !== 'undefined') ? document : null); } catch (_) { ui = null; }
  facts.uiEntries = ui;
  if (!ui) h = markup`${h}${dot(null)} ${L('UI entries: could not be read', 'UI の入口: 読めませんでした')}<br>`;
  else {
    if (ui.missing.length) ok = false;
    h = markup`${h}${dot(!ui.missing.length)} ${L('UI entries', 'UI の入口')}: ${ui.declared} ${L('commands declare a button', '件のコマンドがボタンを宣言')}${ui.missing.length ? markup` · ${icon('warning')} ${L('button not on the page', 'ボタンがページに無い')}: ${ui.missing.map((m) => m.cmd + ' (#' + m.btn + ')').join(', ')}` : ' · ' + L('all present', 'すべて在る')}<br>`;
  }
  h = markup`${h}</div>`;
  return { ok, html: h, facts };
}

export default [
  {
    row: ['system.diagnose',            'diagnose',       'health,selfCheck,systemStatus,status',                        'system',  'none',    '',                       'explanation',         'read',    'none',   '',         ''],
    ui: { at: ['#btn-status-page'] },
    /* ── clearing, outlining, the first-class panels ────────────────────────────────────────── */
    doc: [
      { in: 'more-features', at: 90, text: '{"type":"diagnose"} (IntMap SELF-DIAGNOSIS — checks news-feed freshness, whether enabled layers are actually painting, whether the live data APIs are reachable, and ATLAS ITSELF — whether the capability registry this page booted with matches the capability modules (a capability implemented but missing from what you can search is named), whether the AI relay answers, and whether every command that declares a toolbar button still has it on the page; a reading that could not be made is reported as unobservable, never as down; use for "diagnose", "any issues?", "システムの状態", "データは最新？", "何か問題ある？"). Its result also carries the page 「IntMap のいま」 (IntMap, now): this device (online; stored for offline use), every layer that could not be drawn and why, LAST NIGHT\'S CHECK of every data source (which are not answering, since when, when each last answered) and when Atlas\'s own answers were last evaluated. To SHOW that page to the reader: {"type":"module","name":"IntMapStatus","method":"open"}.\n' + 'REACHABLE AREA / ISOCHRONE — the ONLY correct answer to a travel-TIME question: ' },
    ],
    schema: () => (noArgs('diagnose')),
      /* ⚠⚠ (#R296) TWO CASES STOOD HERE. `disaster`/`flood`/`ashfall` — 「4つのうち、放射性物質拡散シミュ
         レーションを残し全削除」: what survives is `radiation`, its own capability; the tsunami spelling it
         forwarded is `tsunami`. `earthReplay` — 「存在意義が不明だから全削除」: `timeTravel` sets the date. */
      /* (#R80) vision §17 — IntMap self-diagnosis: news freshness + layer paint integrity + live-API reachability. */
    async run(a, dctx, K) { const healthCheck = K.healthCheck, L = K.L, esc = K.esc;
      {
          const H=await healthCheck({probe:true}); const dot=b=>markup`<span style="color:${b?'#34c759':'#ff3b30'}">${icon('dot')}</span>`;   /* (icon-system) one status dot, coloured — green reachable, red not */
          let h=markup`<div style="font-weight:600;margin:2px 0 6px;">${L('Data & connection status','データ・接続状態','Daten- & Verbindungsstatus','Данные и соединение','Estado de datos y conexión')}</div><div style="font-size:12px;line-height:1.75;">`;
          h = markup`${h}${dot(!H.news.stale)} ${L('News feed','ニュース','Nachrichten','Новости','Noticias')}: ${H.news.count ? markup`${H.news.count} ${L('articles','件','Artikel','статей','artículos')}${H.news.ageH==null?(' — '+L('undated','日付なし','ohne Datum','без дат','sin fecha')):(' — '+L('newest','最新','neuste','свежесть','más reciente')+' '+H.news.ageH+'h')}${H.news.stale ? markup` ${icon('warning')} ${L('may have stopped updating','更新停止の可能性','evtl. keine Updates','возможно не обновляется','quizá no se actualiza')}` : ''}` : L('not loaded yet','未読込','noch nicht geladen','ещё не загружено','no cargado')}<br>`;
          h = markup`${h}${dot(H.layers.bad===0)} ${L('Layers','レイヤー','Ebenen','Слои','Capas')}: ${H.layers.on} ${L('on','オン','an','вкл','activas')}${H.layers.bad ? markup` ${icon('warning')} ${H.layers.bad} ${L('not painting','未描画','nicht gezeichnet','не отрисованы','sin pintar')}${H.layers.badN.length?(' ('+H.layers.badN.join(', ')+')'):''}` : ' — '+L('all painting','全て描画','alle ok','все ок','todas ok')}<br>`;
          if(H.endpoints){ Object.keys(H.endpoints).forEach(k=>{ const e=H.endpoints[k]; if(e.ok==null){ h = markup`${h}<span style="color:var(--text-muted)">${icon('dot')}</span> ${k}: ${L('not observed yet','未観測')}<br>`; return; } h = markup`${h}${dot(e.ok)} ${k}: ${e.ok?(L('reachable','到達可能','erreichbar','доступно','accesible')+' · '+e.ms+'ms'):(e.status===429?(L('rate-limited','レート制限','ratenbegrenzt','лимит запросов','límite de tasa')+' (429)'):e.status?(L('error','エラー','Fehler','ошибка','error')+' '+e.status):(L('unreachable','到達不可','nicht erreichbar','недоступно','inaccesible')))}<br>`; }); }
          else h = markup`${h}<span style="color:var(--text-muted)">${icon('dot')}</span> ${L('Live APIs: not probed','ライブAPI: 未確認','Live-APIs: nicht geprüft','Живые API: не проверены','APIs: sin comprobar')}<br>`;
          h = markup`${h}</div>`;
          /* (shell-experience) …and the status page's own reading, as text: the same model js/service-status.js draws for the
             reader — last night's check of every supplier, Atlas's own evaluation, offline readiness, the layers that failed and why */
          try{ const P=await statusPage.describe(); if(P&&P.text) h = markup`${h}<div style="font-size:12px;line-height:1.6;margin-top:8px;white-space:pre-wrap;">${P.text}</div>`; }catch(_){}
          const A=await atlasSelf(K); h = markup`${h}${A.html}`;
          const allOk=H.ok&&A.ok;
          h = markup`${h}${note(allOk?('✓ '+L('All systems normal.','すべて正常です。','Alle Systeme normal.','Все системы в норме.','Todo normal.')):(icon('warning')+' '+L('Some data sources need attention (red). Atlas uses fallbacks where it can.','一部のデータ源に問題があります（赤）。可能な範囲でAtlasは代替に切り替えます。','Einige Datenquellen brauchen Aufmerksamkeit (rot). Atlas nutzt Ausweichquellen.','Некоторые источники требуют внимания (красное). Atlas использует запасные варианты.','Algunas fuentes requieren atención (rojo). Atlas usa alternativas.')))}`;
          return R(true, h, { meta: { diagnose: { data: !!H.ok, atlas: A.facts } } }); }
    },
  },
  {
    row: ['system.connections',         'connections',    'pageConnections,networkActivity,thirdParties,whoIsThisPageTalkingTo', 'system', 'none', '',                   'explanation',         'read',    'none',   '',         ''],
    ui: { at: ['#btn-connections'] },
    doc: [
      { in: 'more-features', at: 91, text: '{"type":"connections","show"?:true} = WHICH SITES THIS PAGE HAS ACTUALLY CONTACTED SINCE IT OPENED, as the browser itself reports them (every request of the page, every WebSocket, background workers\' requests while the offline helper is active, and attempts the security policy refused), each held against IntMap\'s published statement of where its code connects and what each place is sent (Privacy Policy §4): grouped by what is sent (nothing / the map area / a chosen point / search words / an article URL / what you write), and naming any host the statement does not name or contradicts. Also says what the list cannot see. This is the connection TRANSPARENCY list of IntMap — 「このページの通信」 (outbound connections, third parties). Use for 「このページはどこと通信している？」「外部に何を送っている？」「第三者に位置情報を送っている？」「通信の透明性」, "who is this page talking to?", "what does IntMap send to third parties?", "network activity". show:true also opens the live list (Settings ▸ Privacy ▸ This page\'s connections) for the reader; ' },
    ],
    /* the reader's own words for it (scored as spellings by the search — js/atlas-capabilities.js scoreParts) */
    phrases: () => ['このページの通信', '通信の透明性', '外部への送信'].concat(['transparency', 'outbound']),   /* the Japanese phrases, then the English words — two lists, not translations of each other */
    schema: () => ({ type: 'object', properties: { type: { type: 'string', enum: ['connections'] }, show: bool() } }),
    async run(a, dctx, K) { const esc = K.esc, HOST = K.HOST;
      const lang = HOST.lang, T = IntMapLang.pick(() => lang);
      const M = await import('./connections-panel.js');
      const D = await M.describe(lang);
      const m = D.model;
      const tone = { ok: '#34c759', warn: 'var(--widget-warning,#ff9f0a)', bad: 'var(--widget-danger,#ff3b30)' };
      let h = '<div style="font-weight:600;margin:2px 0 4px;">' + esc(m.headline) + '</div><div style="font-size:11.5px;opacity:.75;margin:0 0 6px;">' + esc(m.sub) + '</div>';
      for (const s of m.sections) {
        if (s.id === 'coverage') continue;
        h += '<div style="font-size:11px;font-weight:600;opacity:.75;margin:8px 0 2px;">' + esc(s.title) + ' · ' + s.rows.length + '</div><div style="font-size:12px;line-height:1.6;">'
          + s.rows.slice(0, 12).map((r) => '<span style="color:' + (tone[r.tone] || 'var(--text-muted)') + '">' + icon('dot') + '</span> ' + esc(r.title) + (r.detail ? ' <span style="opacity:.7;">— ' + esc(r.detail) + '</span>' : '')).join('<br>')
          + (s.rows.length > 12 ? '<br><span style="opacity:.7;">' + esc(T('… and ' + (s.rows.length - 12) + ' more in the full list', '…ほか ' + (s.rows.length - 12) + ' 件（一覧に全件）')) + '</span>' : '') + '</div>';
      }
      const cov = m.sections.find((s) => s.id === 'coverage');
      if (cov) h += note(esc(cov.rows.filter((r) => r.tone !== 'ok').map((r) => r.title + ': ' + r.detail).join(' / ')));
      let shown = false;
      if (a && a.show) { try { await M.open(); shown = true; } catch (_) { shown = false; } }
      if (shown) h += note(esc(T('The live list is open.', 'ライブの一覧を開きました。')));
      return R(true, h, { meta: { connections: D.facts } });
    },
  },
  {
    /* (wave4-sales) WILL INTMAP WORK HERE — the readiness check (js/readiness-check.js) run on the reader's own device and
       network: the drawing context the map engine needs, and one request to every host the browser code requests (the
       derived connection ledger's probes), sorted by the same rule readiness.html uses (index.html's preconnect = what the
       map opens with; the backend; the data layers), each host it could not reach joined to last night's check. */
    row: ['system.readiness',           'readiness',      'networkCheck,deploymentCheck,schoolNetwork,allowlist,firewallCheck,readinessCheck', 'system', 'none', '', 'explanation',  'read',    'none',   '',         ''],
    ui: { at: ['#rd-start'] },
    doc: [
      { in: 'more-features', at: 800, text: '{"type":"readiness","scope"?:"essential"|"all"} = NETWORK AND DEVICE CHECK BEFORE ADOPTING INTMAP — runs, on THIS device and THIS network, the check an organisation (school, newsroom, company, town hall) needs before deciding to use IntMap: whether the browser offers the drawing context the map needs (and whether it is hardware accelerated), background workers, an offline copy; and sends ONE request to each outside service the IntMap page loads, reporting which were reached and which were not — sorted into what the map opens with (base map, imagery, typefaces), IntMap\'s own backend (Atlas, sign-in, forms) and the data layers — and, for each one not reached, whether last night\'s check found that service answering (then it is likely blocked on this network and IT should allow it) or silent too (then it is likely the service). scope:"essential" asks only what the map opens with and the backend (seconds); the default asks all. Not reached is an observed failure; no answer in time is reported apart. Its result links the full page (readiness.html) with the list of addresses to allow and a report to copy or attach to an enquiry. Use for 「学校のネットワークで使える？」「導入前に確認したい」「フィルターで何を許可すればいい？」「接続診断」, "will IntMap work on our network?", "what do we need to allow in our firewall?", "readiness check".\n' },
    ],
    phrases: () => ['接続診断', '導入前の確認', '学校のネットワーク', '許可リスト'].concat(['readiness', 'allowlist', 'firewall']),   /* the Japanese phrases, then the English words — two lists, not translations of each other */
    schema: () => ({ type: 'object', properties: { type: { type: 'string', enum: ['readiness'] }, scope: one('essential', 'all') } }),
    async run(a, dctx, K) { const esc = K.esc, L = K.L;
      const C = await import('./readiness-check.js');
      const P = await import('./connections-panel.js');
      const ledger = await P.loadLedger();
      if (!ledger || ledger.unreadable) {
        return R(false, warn(L('The list of services IntMap loads could not be read, so nothing was checked.', 'IntMap が読み込む接続先の一覧を読めなかったため、何も確認していません。')), { meta: { code: 'SOURCE_UNREADABLE', category: 'upstream', retryable: true, produced: [], userGoalSatisfied: false } });
      }
      const W = (typeof window !== 'undefined') ? window : globalThis;
      const firstView = C.firstViewHosts(Array.prototype.map.call(document.querySelectorAll('link[rel="preconnect"]'), (l) => l.href));
      let backend = ''; try { backend = new URL(W.SUPABASE_URL).hostname; } catch (_) { backend = ''; }
      let probes = C.probeRows(ledger.hosts, { firstView, backend });
      if (a && a.scope === 'essential') probes = probes.filter((p) => p.tier !== 'layer');
      const device = C.deviceReport(document, W);
      const results = await C.probeAll(probes, {});
      let lastNight = null;
      if (results.some((r) => r.verdict !== 'reached')) {
        try { const S = await import('./service-status.js'); const b = await S.loadStatus(); if (S.usable(b)) lastNight = (h) => S.upstreamFor(b, h); } catch (_) { lastNight = null; }
      }
      const m = C.assess(device, results, lastNight);
      const renderMessages = {
        initialization_failed: L('The map renderer could not start.', '地図の描画を初期化できませんでした。'),
        context_lost: L('Map drawing paused because the graphics context was lost.', '描画コンテキストが失われたため、地図の描画が一時停止しました。'),
        unavailable: L('The active renderer is unavailable.', '現在の地図描画エンジンを利用できません。'),
      };
      const dot = (c) => markup`<span style="color:${c}">${icon('dot')}</span>`;
      const G = '#34c759', A = 'var(--widget-warning,#ff9f0a)', X = 'var(--widget-danger,#ff3b30)';
      const head = m.overall === 'ready' ? L('IntMap works on this device and network.', 'この端末とネットワークで IntMap を使えます。')
        : m.overall === 'partial' ? L('The map works here, but some services were not reached.', '地図は使えますが、一部の接続先に到達できませんでした。')
          : L('The map will not work properly here yet.', 'このままでは地図が正しく表示されません。');
      const tierName = { first: L('What the map opens with', '地図を開くのに必要なもの'), backend: L('Atlas, sign-in and forms', 'Atlas・ログイン・フォーム'), layer: L('Data layers', 'データレイヤー') };
      const state = (r) => r.verdict === 'timeout' ? L('no answer in time', '時間内に応答なし') : L('not reached', '到達できず');
      let h = markup`<div style="font-weight:600;margin:2px 0 6px;">${head}</div><div style="font-size:12px;line-height:1.75;">`;
      h = markup`${h}${dot(device.map ? G : X)} ${L('Map drawing', '地図の描画')} (${device.context}): ${device.map ? L('available', '使用可能') : L('not available', '使用不可')}<br>`;
      const rendererStatus = renderMessages[device.renderer?.state];
      if (rendererStatus) h = markup`${h}${dot(X)} ${rendererStatus}<br>`;
      if (device.map && device.accelerated != null) h = markup`${h}${dot(device.accelerated ? G : A)} ${device.accelerated ? L('drawing uses the graphics processor', '描画に GPU を使用') : L('drawing runs in software — slow', '描画がソフトウェア処理 — 動作が遅い')}<br>`;
      h = markup`${h}${dot(device.workers ? G : X)} ${L('Background work (Web Workers)', 'バックグラウンド処理（Web Worker）')}: ${device.workers ? L('available', '使用可能') : L('not available', '使用不可')}<br>`;
      for (const t of C.TIERS) { const c = m.tiers[t]; if (!c.total) continue;
        h = markup`${h}${dot(c.reached === c.total ? G : t === 'layer' ? A : X)} ${tierName[t]}: ${c.reached} / ${c.total} ${L('reached', '件に到達')}<br>`; }
      h = markup`${h}</div>`;
      const list = (rows, title) => markup`${rows.length ? markup`<div style="font-size:11px;font-weight:600;opacity:.75;margin:8px 0 2px;">${title} · ${rows.length}</div><div style="font-size:12px;line-height:1.6;">${rows.slice(0, 12).map((r, i) => markup`${i ? markup`<br>` : ''}${r.host} <span style="opacity:.7;">— ${L(r.what, r.whatJp)} (${state(r)})</span>`)}${rows.length > 12 ? markup`<br><span style="opacity:.7;">${L('… and ' + (rows.length - 12) + ' more on the check page', '…ほか ' + (rows.length - 12) + ' 件（診断ページに全件）')}</span>` : ''}</div>` : ''}`;
      h = markup`${h}${list(m.allow, L('Not reached from here — likely blocked on this network; allow these', 'この端末から到達できず — このネットワークで遮断されている可能性（許可が必要）'))}`;
      h = markup`${h}${list(m.supplierDown, L('Not reached, and silent in last night\'s check too — likely the service', '到達できず、昨夜の確認でも応答なし — 提供元の不調の可能性'))}`;
      if (m.missing.length && !lastNight) h = markup`${h}${note(esc(L('Last night\'s check could not be read, so it is not known whether these are blocked here or down at the service.', '昨夜の確認を読めなかったため、ここで遮断されているのか提供元の不調なのかは分かりません。')))}`;
      h = markup`${h}${note('<a href="./readiness.html" target="_blank" rel="noopener">' + esc(L('Open the full check — the list of addresses to allow and a report to copy or send with an enquiry', '診断ページを開く — 許可が必要なアドレスの一覧と、コピー・相談に添付できる結果')) + '</a>')}`;
      const facts = { overall: m.overall, device, checked: m.checked, reached: m.reached, scope: (a && a.scope) || 'all',
        tiers: Object.fromEntries(C.TIERS.map((t) => [t, { total: m.tiers[t].total, reached: m.tiers[t].reached }])),
        notReached: m.missing.map((r) => ({ host: r.host, tier: r.tier, verdict: r.verdict, supplier: r.supplier })), lastNightRead: !!lastNight };
      /* the check RAN and its result is the answer — a host it could not reach is a finding, never this operation failing */
      return R(true, h, { meta: { readiness: facts } });
    },
  },
  {
    /* (wave4-security) 「この端末に保存されているもの」— what this browser holds for IntMap, held against the ledger derived from
       every storage write in the code (js/device-storage-panel.js). Read only: deleting is the reader's own two-tap action
       in the list, never a model's — so the row reads and opens, and the capability says where the delete lives. */
    row: ['system.deviceStorage',       'deviceStorage',  'storedOnThisDevice,localData,browserStorage,whatIsStoredHere,cookies', 'system', 'none', '', 'explanation', 'read', 'none', '', ''],
    ui: { at: ['#btn-device-storage'] },
    doc: [
      { in: 'more-features', at: 840, text: '{"type":"deviceStorage","show"?:true} = WHAT THIS BROWSER KEEPS FOR INTMAP, read from the browser itself (every localStorage and sessionStorage key, every IndexedDB database the browser lists, every Cache Storage store with its number of files, cookies, and the browser\'s own estimate of the space used), each held against IntMap\'s ledger derived from every storage write in its code: grouped by kind — sign-in and keys (e.g. a reader\'s own AIS or satellite keys, the sign-in session) / what the reader made / a record of what they did / preferences / copies and housekeeping — with what each item is and its size, NEVER its contents. Names IntMap\'s code does not write are listed separately (the site address is shared with other pages). Says what it cannot see. Use for 「この端末に何が保存されている？」「ブラウザに残っているデータ」「Cookie は使っている？」「API キーはどこに保存？」, "what does IntMap store on my device?", "local storage", "does IntMap use cookies?". show:true also opens the list (Settings ▸ Privacy ▸ Stored on this device), where the reader can delete one item or «Forget this device»; deleting is done there by the reader, not by Atlas; ' },
    ],
    phrases: () => ['この端末に保存', '端末のデータ', 'ローカル保存', 'クッキー'].concat(['storage', 'cookies', 'localstorage']),   /* the Japanese phrases, then the English words — two lists, not translations of each other */
    schema: () => ({ type: 'object', properties: { type: { type: 'string', enum: ['deviceStorage'] }, show: bool() } }),
    async run(a, dctx, K) { const esc = K.esc, HOST = K.HOST;
      const lang = HOST.lang, T = IntMapLang.pick(() => lang);
      const M = await import('./device-storage-panel.js');
      const D = await M.describe(lang);
      const m = D.model;
      const tone = { ok: '#34c759', warn: 'var(--widget-warning,#ff9f0a)', bad: 'var(--widget-danger,#ff3b30)' };
      let h = '<div style="font-weight:600;margin:2px 0 4px;">' + esc(m.headline) + '</div><div style="font-size:11.5px;opacity:.75;margin:0 0 6px;">' + esc(m.sub) + '</div>';
      for (const s of m.sections) {
        if (s.id === 'coverage') continue;
        h += '<div style="font-size:11px;font-weight:600;opacity:.75;margin:8px 0 2px;">' + esc(s.title) + ' · ' + s.rows.length + '</div><div style="font-size:12px;line-height:1.6;">'
          + s.rows.slice(0, 12).map((r) => '<span style="color:' + (tone[r.tone] || 'var(--text-muted)') + '">' + icon('dot') + '</span> ' + esc(r.title) + (r.detail ? ' <span style="opacity:.7;">— ' + esc(r.detail) + '</span>' : '')).join('<br>')
          + (s.rows.length > 12 ? '<br><span style="opacity:.7;">' + esc(T('… and ' + (s.rows.length - 12) + ' more in the full list', '…ほか ' + (s.rows.length - 12) + ' 件（一覧に全件）')) + '</span>' : '') + '</div>';
      }
      const cov = m.sections.find((s) => s.id === 'coverage');
      if (cov) h += note(esc(cov.rows.filter((r) => r.tone !== 'ok').map((r) => r.title + ': ' + r.detail).join(' / ')));
      let shown = false;
      if (a && a.show) { try { await M.open(); shown = true; } catch (_) { shown = false; } }
      h += note(esc(shown ? T('The list is open — each item can be deleted there, or all of IntMap\'s at once with «Forget this device».', '一覧を開きました。項目ごとに、または「この端末から消去」でまとめて消せます。')
        : T('To delete an item: Settings ▸ Privacy ▸ Stored on this device.', '消すには: 設定 ▸ プライバシー ▸ この端末に保存されているもの。')));
      return R(true, h, { meta: { deviceStorage: D.facts } });
    },
  },
  {
    /* (ops-next) 「新着」— what changed in IntMap, from whats-new.json (scripts/whats-new.mjs writes it at build from the
       reader's lines every merge's record carries). Read only: the list is IntMap's own words about itself. */
    row: ['system.whatsNew',            'whatsNew',       'whatsnew,changelog,releaseNotes,updates,newFeatures',          'system',  'none',    '',                       'explanation',         'read',    'none',   '',         ''],
    ui: { at: ['#btn-whats-new'] },
    doc: [
      { in: 'more-features', at: 92, text: '{"type":"whatsNew","since"?:"YYYY-MM-DD","limit"?:int} = 新着・更新情報 — WHAT\'S NEW IN INTMAP: the changes a reader can see, newest first, each with its date and the change (pull request) it came from — the same list as Settings ▸ 「新着」, the updates page and its Atom feed. Use for "what\'s new", "what changed recently", "any new features?", 「最近何が変わった？」「新機能は？」「更新情報」. Entries this device has not shown yet are marked unread. To SHOW the list to the reader: {"type":"module","name":"IntMapWhatsNew","method":"open"}.\n' },
    ],
    schema: () => ({ type: 'object', properties: { since: str(), limit: int(1, 200) } }),
    async run(a, dctx, K) { const L = K.L, esc = K.esc, HOST = K.HOST;
      const since = /^\d{4}-\d{2}-\d{2}$/.test(String(a.since || '')) ? String(a.since) : undefined;
      const limit = Number.isInteger(a.limit) ? a.limit : undefined;
      let D = null;
      try { D = await whatsNew.describe({ since, limit, lang: HOST.lang }); } catch (_) { D = null; }
      if (!D || !D.ok) {
        return R(false, warn(L('The list of changes could not be read.', '更新情報を読めませんでした。')), { meta: { code: 'SOURCE_UNREADABLE', category: 'upstream', retryable: true, produced: [], userGoalSatisfied: false } });
      }
      let h = '<div style="font-weight:600;margin:2px 0 6px;">' + icon('sparkle') + ' ' + esc(L('What’s new in IntMap', 'IntMap の新着')) + ' <span style="font-size:11px;color:var(--text-muted);font-weight:400;">' + esc(D.entries.length + ' / ' + D.total) + '</span></div>';
      if (!D.entries.length) h += '<div style="font-size:12px;">' + esc(since ? L('Nothing announced since ' + since + '.', since + ' 以降のお知らせはありません。') : L('Nothing has been announced yet.', 'まだお知らせはありません。')) + '</div>';
      h += D.entries.map((e) => '<div style="font-size:12.5px;line-height:1.5;margin:4px 0;"><span style="color:var(--text-muted);font-size:11px;">' + esc(e.date) + (e.unread ? ' · ' + esc(L('not yet seen here', 'この端末では未読')) : '') + '</span><br>' + esc(e.text) + (e.url ? ' <a href="' + esc(IntMapSafe.url(e.url)) + '" target="_blank" rel="noopener" style="font-size:11px;">#' + esc(e.pr) + '</a>' : '') + '</div>').join('');
      return R(true, h, { exec: { whatsNew: { entries: D.entries.map((e) => ({ id: e.id, date: e.date, text: e.text, pr: e.pr, unread: e.unread })), total: D.total } },
        meta: { code: 'OK', category: 'ok', retryable: false, produced: ['explanation'], userGoalSatisfied: true } });
    },
  },
  {
    /* (field-speed) 「IntMap はどれくらい速く開く？」— how long readers wait for the map to become usable, by release and
       device, whether the newest release is slower than the one before (scripts/field-speed.mjs decides; the status page
       carries it), and how long THIS visit took (index.html's launch-screen record). Read only: every number is a
       measurement that already exists, and one that could not be read is said to be unread, never guessed. */
    row: ['system.speed',               'speed',          'fieldSpeed,loadTime,startupTime,performance,howFast',          'system',  'none',    '',                       'explanation',         'read',    'none',   '',         ''],
    ui: { at: ['#btn-status-page'] },
    doc: [
      { in: 'more-features', at: 880, text: '{"type":"speed"} = 読者の手元での速さ — HOW FAST INTMAP OPENS FOR READERS, measured on real page loads (anonymous counts, by release): for phones and for computers, how long half of readers and 3 in 4 readers waited until the map could be used, for the newest release with enough page loads; whether the newest well-measured release is SLOWER (or faster, or settles the map less often) than the release before it; and how long THIS visit took. Use for "how fast is IntMap?", "did the last update make it slower?", "why is it slow to start?", 「IntMap は速い？」「起動に何秒かかる？」「最近遅くなった？」「今回の起動は何秒？」. The same reading is the 「読者の手元で開く速さ」 section of the status page {"type":"module","name":"IntMapStatus","method":"open"}.\n' },
    ],
    schema: () => (noArgs('speed')),
    async run(a, dctx, K) { const L = K.L, esc = K.esc;
      /* the status page's own model (describe): its speed section and this visit's row — no second reading of the bundle */
      let P = null;
      try { P = await statusPage.describe(); } catch (_) { P = null; }
      const secs = P && P.status && P.status.sections;
      const sp = secs && secs.find((x) => x.id === 'speed');
      if (!sp) return R(false, warn(L('The speed record could not be read.', '速さの記録を読めませんでした。')), { meta: { code: 'SOURCE_UNREADABLE', category: 'upstream', retryable: true, produced: [], userGoalSatisfied: false } });
      const visit = ((secs.find((x) => x.id === 'device') || { rows: [] }).rows).find((r) => r.icon === 'gauge') || null;
      const rows = sp.rows.concat(visit ? [visit] : []);
      /* a muted row says the record is unread or empty — an honest answer, but not a measurement */
      const ok = sp.rows.some((r) => r.tone !== 'muted') || !!visit;
      let h = '<div style="font-weight:600;margin:2px 0 6px;">' + icon('gauge') + ' ' + esc(L('How fast IntMap opens for readers', '読者の手元で開く速さ')) + '</div>';
      h += rows.map((r) => '<div style="font-size:12.5px;line-height:1.5;margin:4px 0;">' + esc(r.title + (r.detail ? ' — ' + r.detail : '')) + '</div>').join('');
      return R(true, h, { exec: { speed: { rows: rows.map((r) => ({ tone: r.tone, title: r.title, detail: r.detail })) } },
        meta: { code: ok ? 'OK' : 'SOURCE_UNREADABLE', category: ok ? 'ok' : 'upstream', retryable: !ok, produced: ['explanation'], userGoalSatisfied: ok } });
    },
  },
  {
    row: ['system.module',              'module',        '',                                                          'system',  'panel',   'panel.any',              'panel',               'session', 'none',   '',         ''],
    ui: { none: '2026-11-19' },
    doc: [
      { in: 'system.module', text: (c) => 'MODULE fallback (advanced — open/close any IntMap subsystem panel by name, incl. ones with no toolbar button): {"type":"module","name":"IntMapX","method":"open"|"toggle"|"close"|"clear"}. Use only when no specific action or "control" fits. Available modules: ' + c.moduleCatalog() + '\n' },
    ],
    /* (§14) a FALLBACK: reachable, but not a user-facing feature — kept out of the search's front rank so it cannot crowd out a real capability */
    policy: { fallback: true },
    catalogueSilent: '2026-09-18',   /* ㉓'s ledger (#R802, measured that day): its `doc` does not yet name its own subject in both en and jp — delete this line when it does */
    schema: () => ({ type: 'object', properties: { name: str(), method: one('open', 'toggle', 'close', 'clear', 'exit', 'refresh', 'render') }, required: ['name'] }),
    async run(a, dctx, K) { const doModule = K.doModule;
      return doModule(a);
    },
  },
  {
    /* THE APP'S OWN COMMANDS, ALL OF THEM. The buttons, the palette and the layer legends act through commands
       registered on the kernel (window.IntMapOS.register — a layer's filter, a time step, a panel). Until 2026-11-25
       Atlas could run one only when a capability had been written around it (map.volcanoFilter around
       volcano.filter, …), so a command nobody had wrapped was out of its reach while the reader could press it.
       This reaches every registered command by its id, the same call the button makes; the list is read from the
       kernel when asked, so a command registered tomorrow is reachable tomorrow. dev-notes/2026-11-25-generic-capabilities.md */
    row: ['system.command',             'command',        'appCommand,kernelCommand',                                    'system',  'control', 'ui.any',                 'panel',               'session', 'none',   '',         ''],
    ui: { none: '2026-11-25' },
    doc: [
      { in: 'system.control', at: 10, text: 'APP COMMANDS: {"type":"command","id"?:str,"params"?:{…}} (アプリの操作コマンド · 命令の一覧 · ボタン・パレット・レイヤーの凡例が押すのと同じ命令を実行). Without "id": every command registered on the kernel, with its label and group, read at that moment. With "id": runs that command with "params", exactly as the button that owns it does, and returns what the command returned (a count shown, a state, ok:false with its reason). A command the kernel does not hold is answered with that fact. The commands are what the page can do through its own controls; anything they change, the reader can change back the same way.\n' },
    ],
    schema: () => ({ type: 'object', properties: { id: str(), params: loose() } }),
    async run(a, dctx, K) { const L = K.L, esc = K.esc;
      const OS = (typeof window !== 'undefined') && window.IntMapOS;
      if (!OS || typeof OS.list !== 'function') return R(false, warn(L('The command kernel is not available.', '命令の核が使えません。')));
      const id = a.id != null ? String(a.id).trim() : (a.cmd != null ? String(a.cmd).trim() : '');
      if (!id) {
        const all = OS.list().sort().map((c) => { const m = (OS.meta && OS.meta(c)) || {}; return { id: c, label: m.label || '', group: m.group || '' }; });
        const h = '<div style="font-size:12px;line-height:1.55;">' + all.map((c) => '<b>' + esc(c.id) + '</b>' + (c.label ? ' — ' + esc(c.label) : '')).join('<br>') + '</div>';
        return R(true, h, { exec: { commands: all } });
      }
      if (!OS.has(id)) return R(false, warn(esc(L('No command «' + id + '» is registered. Without an id, this lists the ones that are.', '「' + id + '」という命令は登録されていません。id を省くと登録済みの命令を一覧します。'))));
      let out;
      try { out = await OS.exec(id, { source: 'atlas', params: (a.params && typeof a.params === 'object') ? a.params : {} }); }
      catch (e) { return R(false, warn(esc(id + ': ' + ((e && e.message) || 'error')))); }
      const ok = !(out && out.ok === false);
      let shown = ''; try { shown = JSON.stringify(out === undefined ? { ok } : out).slice(0, 1200); } catch (_) { shown = String(ok); }
      return R(ok, '<div style="font-size:12px;">' + (ok ? '✓ ' : '') + '<b>' + esc(id) + '</b> ' + esc(shown) + '</div>', { exec: { command: { id, result: out === undefined ? null : out } } });
    },
  },
  {
    row: ['system.control',             'control',        '',                                                            'system',  'control', 'ui.any',                 'panel',               'session', 'none',   '',         ''],
    ui: { none: '2026-11-19' },
    doc: [
      { in: 'system.control', text: 'UNIVERSAL fallback for anything not listed above (so EVERY operation is possible): {"type":"control","target":"<on-screen control name or #id>","value"?:str|num,"on"?:bool} — finds & clicks/sets/toggles any button, checkbox, dropdown, slider, date picker or input. Useful addressable patterns (every UI element is named, incl. per-layer micro-controls): "favorite: <layer name>" (★), "date: <layer name>" with value "YYYY-MM-DD" (change a dated raster layer\'s date — e.g. 「気温レイヤーの日付を2023-06-01に」), "close legend: <name>", "opacity: <layer>". Prefer a specific action; otherwise ALWAYS use "control" rather than refusing.\n' },
    ],
    /* (§14) a FALLBACK: reachable, but not a user-facing feature — kept out of the search's front rank so it cannot crowd out a real capability */
    policy: { fallback: true },
    schema: () => ({ type: 'object', properties: { target: str(), value: loose(), on: bool(), submit: bool() }, required: ['target'] }),
    async run(a, dctx, K) { const doControl = K.doControl;
      return doControl(a);
    },
  },
];
