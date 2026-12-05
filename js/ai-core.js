/* ============================================================================
 *  IntMap · Atlas AI transport, quota and settings  (#R169)
 * ----------------------------------------------------------------------------
 *  Moved VERBATIM out of the index.html DOMContentLoaded closure (Architecture.md §3.1).
 *  Every statement here is a DECLARATION — the factory runs no app code, so it can be
 *  instantiated with the other #R168/#R169 factories right after `map` exists.
 *  The only edit to the moved text is that free references to closure variables became
 *  HOST.<member> reads/writes.
 * ==========================================================================*/
import { IntMapGeoEngine } from './geo-engine.js';
import { IntMapLang } from './lang-registry.js';
import { icon } from './icons.js';   /* (icon-system) the one icon set — js/icons.js */
import { readWithin } from './fetch-deadline.js';   /* (fetch-deadline-layer) the model catalogue's read ends — see MODELS_CLOCK_MS */

export function aiCore(HOST){
  const saveAIConfig=()=>{ try{ localStorage.setItem('intmap_ai_config',JSON.stringify(HOST.aiConfig)); }catch(_){} };
  /* (#R27) Account-based AI: the first-party server proxy is ALWAYS configured (see INTMAP_AI_PROXY
     below), so the engine is always "ready" to RECEIVE a click. The real gate — login required + the
     per-day free quota — is enforced in aiGate() at click time and authoritatively re-checked on the
     server. Buttons therefore never appear greyed-out as "needs key" (BYOK is retired). */
  function aiReady(){ return (typeof aiProxyOn==='function') ? aiProxyOn() : true; }
  function aiVisionReady(){ return aiReady(); }
  function aiErrSnippet(txt){ try{ const j=JSON.parse(txt); return (j.error&&(j.error.message||j.error.code))||JSON.stringify(j).slice(0,180); }catch(_){ return String(txt||'').slice(0,180); } }
  function aiProxyOn(){ try{ return !!(window.INTMAP_AI_PROXY && window.INTMAP_AI_PROXY.url); }catch(_){ return false; } }
  const aiJP=()=>(typeof HOST.lang!=='undefined'&&HOST.lang==='jp');
  function aiToday(){ try{ return new Date().toISOString().slice(0,10); }catch(_){ return ''; } }
  /* (#R31) Developer = unlimited AI. Enabled by localStorage intmap_dev='1' (set at sign-in by
     js/auth-ui.js), by running on a local dev origin, or by the server reporting an unlimited limit.
     This lifts the CLIENT-side gate; for a truly unlimited server quota, the ai-proxy function also grants
     the dev user id/email an unlimited plan (DEV_USER_IDS / DEV_EMAILS secret) — see DEV-NOTES. */
  function aiDev(){ try{ if(localStorage.getItem('intmap_dev')==='1') return true;
    /* (#R36) ROOT CAUSE of "開発者なのに無制限が設定欄のグラフに反映されない（まだ変わっていない）": the dev flag was
       only set by logging in with the owner email, but the developer runs this build LOCALLY (file:// or
       localhost) without logging in → aiDev() stayed false → the graph showed the 5/day quota. Treat the local
       dev environment itself as the developer context. The PUBLIC site is served from its real domain, so
       end-users on the deployed site are unaffected (their quota is unchanged). */
    const proto=location.protocol, h=location.hostname;
    if(proto==='file:'||h==='localhost'||h==='127.0.0.1'||h==='[::1]'||h===''){ try{ localStorage.setItem('intmap_dev','1'); }catch(_){} return true; }
    /* ⚠ THE SERVER'S ANSWER, NOT A COPY OF THE RULE. This used to re-implement the entitlement on the
       client by comparing the signed-in e-mail to a literal compiled into a public repo. ai-proxy
       already REPORTS the plan's daily limit in every response (`limit`), and the unlimited plan is
       the only one that is astronomically large — so "am I unlimited" is a question the server has
       already answered, and reading its answer cannot drift from it the way a second copy of the rule
       can. js/auth-ui.js still sets `intmap_dev` at sign-in (checked above) so the graph is right
       before the first call, and it does that from a hash rather than from the address. */
    const lim=(HOST.aiUsage&&HOST.aiUsage.limit)||0; return lim>=1e6; }catch(_){ return false; } }
  function aiDailyLimit(){ return (HOST.aiUsage && HOST.aiUsage.limit) || HOST.AI_FREE_DAILY; }
  /* ══ (#R722) THE DEVELOPER'S MODEL PICK ════════════════════════════════════════════════════════
     「わたし（開発者アカウント）は設定画面からモデルを自由に変えられるように」。What is stored here is a
     REQUEST, not a permission: the server re-decides from the signed-in account id (DEV_USER_IDS)
     and drops the field for everyone else, so writing this key in a console buys nothing. It lives
     in window.imAiModel so that js/app-body.js's saveSettings() carries it into the account record
     and it follows the reader to their other devices. */
  function aiModelPick(){ try{ const m=window.imAiModel; if(m&&typeof m==='object'&&m.model) return { provider:String(m.provider||''), model:String(m.model) }; }catch(_){} return null; }
  function aiSetModelPick(provider,model){ try{ window.imAiModel = model ? { provider:String(provider||''), model:String(model) } : null; window.imSaveSettings&&window.imSaveSettings(); }catch(_){} }
  /* The JWT + anon key, in one place. The catalogue call and the answer call are the same door. */
  async function aiAuthHeaders(){
    const cfg=window.INTMAP_AI_PROXY||{};
    const headers={'Content-Type':'application/json'};
    if(cfg.headerName && cfg.headerValue) headers[cfg.headerName]=cfg.headerValue;
    let token='';
    try{ const r=await window.sb.auth.getSession(); token=(r&&r.data&&r.data.session&&r.data.session.access_token)||''; }catch(_){}
    if(window.SUPABASE_ANON_KEY){ headers['apikey']=window.SUPABASE_ANON_KEY; if(!token) headers['Authorization']='Bearer '+window.SUPABASE_ANON_KEY; }
    if(token) headers['Authorization']='Bearer '+token;
    return headers;
  }
  /* The catalogue, asked of the server, which asks the providers (ai-proxy listModels). Never a list
     written in this file: a list here would be a photograph of the day it was typed. */
  async function aiFetchModels(){
    const cfg=window.INTMAP_AI_PROXY||{}; if(!cfg.url) throw new Error('no proxy');
    const r=await readWithin(cfg.url,MODELS_CLOCK_MS,{method:'POST',headers:await aiAuthHeaders(),body:JSON.stringify({op:'models'})});
    if(!r.ok) throw new Error('models '+r.status);
    return JSON.parse(r.text);
  }
  /* (fetch-deadline-layer) MODELS_CLOCK_MS — derived, not measured: ai-proxy answers `op:'models'` only after it has asked
     the three providers ONE AFTER ANOTHER, each under its own 15 s clock (supabase/functions/ai-proxy/models.ts listModels,
     providerCall(…, 15_000)) = 45 s at worst, plus the round trip. Past that the server has answered or will not; the panel
     then prints the failure instead of waiting for ever. Expires with the provider count or that 15 s in models.ts (the canonical numbers). */
  const MODELS_CLOCK_MS=50000;
  /* ══ (#R722) THE PICKER PAINTS WHAT THE PROVIDERS SAY THEY HAVE ════════════════════════════════
     ⚠ The catalogue is fetched, not assumed, and it is fetched ONCE per page: the answer is the same
     for every repaint of this panel (the panel repaints on every language change and after every
     call, aiSetUsage → aiRenderSettings), and asking three provider APIs on each of those would
     spend a request per keystroke of the language switch.
     ⚠ «available: false» is printed as the reason it is false ("no key" / "list 403"), never as an
     empty <select> — an empty list that says nothing is indistinguishable from a provider that
     genuinely has no models, which is the shape #R565 measured. */
  let _modelCat=null, _modelCatErr='';
  async function aiPaintModelPicker(){
    const box=document.getElementById('ai-model-pick'); if(!box) return;
    const note=document.getElementById('ai-model-note');
    const L=IntMapLang.pick(() => HOST.lang);
    if(!_modelCat && !_modelCatErr){
      try{ _modelCat=await aiFetchModels(); }catch(e){ _modelCatErr=String((e&&e.message)||e); }
      if(!document.getElementById('ai-model-pick')) return;   /* the panel closed while we asked */
    }
    if(_modelCatErr){ if(note) note.textContent=L('Could not read the model catalogue: ','モデル一覧を取得できませんでした： ')+_modelCatErr; return; }
    const cat=_modelCat||{}, provs=Array.isArray(cat.providers)?cat.providers:[];
    /* ⚠ (#R736) A STORED PICK THE CATALOGUE NO LONGER OFFERS IS NOT A PICK. The owner may withdraw a
       model from what is offered (ai-proxy `WITHDRAWN`), and a provider may simply stop publishing one.
       Either way the account that had chosen it would otherwise keep sending it for ever — the <select>
       cannot show a value it has no <option> for, so the panel would read 「Server default」 while the
       calls kept naming the withdrawn model. Held ONLY when the provider's row is AVAILABLE: an
       unreachable provider publishes an empty list, and dropping the pick on that would lose the
       reader's choice to a network error. */
    { const pk=aiModelPick();
      const row0=pk?provs.find(p=>p.provider===pk.provider):null;
      if(pk&&pk.model&&row0&&row0.available&&Array.isArray(row0.models)&&row0.models.length&&row0.models.indexOf(pk.model)<0) aiSetModelPick(pk.provider,''); }
    const pick=aiModelPick();
    const def=cat.serverDefault||{};
    const curProv=(pick&&pick.provider)||def.provider||(provs[0]&&provs[0].provider)||'';
    const pv=document.getElementById('ai-model-provider'), mi=document.getElementById('ai-model-id');
    if(!pv||!mi) return;
    pv.innerHTML=provs.map(p=>`<option value="${aiEsc(p.provider)}"${p.provider===curProv?' selected':''}${p.available?'':' disabled'}>`+
      aiEsc(p.provider+(p.available?'':' — '+(p.note||'unavailable')))+`</option>`).join('');
    const row=provs.find(p=>p.provider===pv.value)||{models:[]};
    const ids=row.models||[];
    /* The server's own model is offered as an explicit choice rather than as an empty state, so
       "go back to what everyone else gets" is one click and is spelled out. */
    mi.innerHTML=`<option value="">`+aiEsc(L('Server default','サーバー既定')+(def.model?' — '+def.model:''))+`</option>`+
      ids.map(id=>`<option value="${aiEsc(id)}"${(pick&&pick.model===id)?' selected':''}>`+aiEsc(id)+`</option>`).join('');
    const say=()=>{ if(!note) return; const p2=aiModelPick();
      note.textContent=p2?L('Chosen: ','選択中： ')+p2.model:L('Using the server default.','サーバー既定を使用中。'); };
    say();
    pv.onchange=()=>{ aiSetModelPick(pv.value,''); aiPaintModelPicker(); };
    mi.onchange=()=>{ aiSetModelPick(pv.value,mi.value); say(); };
  }

  function aiUsesLeft(){ if(aiDev()) return Infinity; if(HOST.aiUsage.date!==aiToday()) return aiDailyLimit(); return Math.max(0, aiDailyLimit() - (HOST.aiUsage.used||0)); }
  function aiSetUsage(used, limit){
    HOST.aiUsage.date=aiToday();
    if(typeof used==='number') HOST.aiUsage.used=used;
    if(typeof limit==='number' && limit>0) HOST.aiUsage.limit=limit;
    try{ aiRenderSettings(); }catch(_){}
  }
  /* ══ (#R491) THE TERM GLOSS COUNTS SEPARATELY, AND THE MIRROR IS SEPARATE TOO ═══════════════
     Looking a word up inside an Atlas answer runs on its own daily counter (public.ai_gloss_usage;
     the limits are GLOSS_PLAN_LIMITS in supabase/functions/ai-proxy/config.ts, which is authoritative
     — the number below is what the UI assumes until the first response says otherwise, exactly the
     relationship HOST.AI_FREE_DAILY has with PLAN_LIMITS).
     ⚠ IT IS ITS OWN OBJECT AND NOT A FIELD OF HOST.aiUsage: every asynchronous gate in this file
     reads that one, and a gloss that moved it would turn a reader with 58 lookups left into a
     reader with no questions left. The two lanes must not be able to block each other — that is
     the whole point of the lane. */
  const AI_GLOSS_FREE_DAILY = 60;
  let _glossUsage={ date:'', used:0, limit:AI_GLOSS_FREE_DAILY };
  function aiGlossLimit(){ return _glossUsage.limit || AI_GLOSS_FREE_DAILY; }
  function aiGlossLeft(){ if(aiDev()) return Infinity; if(_glossUsage.date!==aiToday()) return aiGlossLimit(); return Math.max(0, aiGlossLimit() - (_glossUsage.used||0)); }
  function aiGlossOverQuota(){ try{ return _glossUsage.date===aiToday() && aiGlossLeft()<=0; }catch(_){ return false; } }
  function aiSetGlossUsage(used, limit){
    _glossUsage.date=aiToday();
    if(typeof used==='number') _glossUsage.used=used;
    if(typeof limit==='number' && limit>0) _glossUsage.limit=limit;
  }
  /* ⚠ (#R447)'s rule, applied to the second counter: only a number the server sent may be written,
     and when the mirror says «none left» the ROW is re-read before anybody is turned away. */
  async function aiFetchGlossUsage(){
    try{
      if(!HOST.user || !window.sb){ return; }
      const { data } = await window.sb.from('ai_gloss_usage').select('count').eq('user_id',HOST.user.id).eq('usage_date',aiToday()).maybeSingle();
      aiSetGlossUsage(data && typeof data.count==='number' ? data.count : 0, aiGlossLimit());
    }catch(_){}
  }
  function aiGlossLimitMsg(){ try{ return IntMapLang.t(HOST.lang,
    'You have used today’s free term lookups. Your Atlas questions are unaffected.',
    '本日の用語解説の無料回数を使い切りました。Atlasへの質問回数には影響しません。',
    'Die kostenlosen Begriffserklärungen für heute sind aufgebraucht. Ihre Atlas-Fragen sind davon nicht betroffen.',
    'Бесплатные разборы терминов на сегодня исчерпаны. На ваши вопросы к Atlas это не влияет.',
    'Has agotado las consultas de términos gratuitas de hoy. Tus preguntas a Atlas no se ven afectadas.'); }
    catch(_){ return 'You have used today’s free term lookups. Your Atlas questions are unaffected.'; } }
  /* ══ (#R753) WHERE BOTH DAILY COUNTERS STAND — ONE DESCRIPTION, TWO READERS ═══════════════════
     The Settings panel used to be the only surface that showed the remaining uses, so the numbers
     were read straight out of the two mirrors by the one function that painted them. The account
     menu now shows them too, and a second reader that reached into `HOST.aiUsage` itself would be a
     second copy of «what counts as a use, and what is the limit» — the shape .agents/rules/
     no-ad-hoc-hardcoding.md §2-3 forbids. So the question is answered HERE, once, and both surfaces
     read the answer. ⚠ `left` is Infinity for the developer account (aiUsesLeft / aiGlossLeft
     already say so); `dev` is what a caller should branch on, never a comparison against 1e6. */
  function aiUsageSummary(){
    const dev=aiDev();
    const aLim=aiDailyLimit(), gLim=aiGlossLimit();
    const aLeft=aiUsesLeft(), gLeft=aiGlossLeft();
    return {
      dev,
      ai:    { left:aLeft, limit:aLim, used:dev?0:Math.max(0,aLim-aLeft) },
      gloss: { left:gLeft, limit:gLim, used:dev?0:Math.max(0,gLim-gLeft) },
    };
  }
  /* Re-read BOTH server rows. #R447's rule applies to the second lane exactly as to the first: a
     surface that states a number states one the server sent. Never rejects — a panel must open. */
  async function aiRefreshUsage(){
    try{ await aiFetchUsage(); }catch(_){}
    try{ await aiFetchGlossUsage(); }catch(_){}
    return aiUsageSummary();
  }
  /* ══ (#R318) WHICH LANGUAGE THE MODEL MUST ANSWER IN — moved here from js/app-body.js ═══════
     It belongs with the transport: every prompt this file sends carries it, and the app shell it
     used to live in has no line to spare (tests/news-module-split-checks.test.mjs (#R168) #8). ⚠ IT USED TO TELL THREE OF THE NINE
     LANGUAGES TO ANSWER IN ENGLISH — `t()` is positional for five and falls back to the locale's
     inline table for the rest, where 'English' is correctly translated (zh 英文) or absent (fr/ko),
     so the instruction «Write your ENTIRE response in <name> only» named the wrong language. The
     name a MODEL needs is the English one, and js/lang-registry.js derives it. */
  function _aiLangName(){ try{ return IntMapLang.englishName(HOST.lang); }catch(_){ return 'English'; } }
  function _aiLangLine(){ const L=_aiLangName(); return ' IMPORTANT: Write your ENTIRE response in '+L+' only — every sentence, heading and bullet must be in '+L+', regardless of the language of the input or these instructions. Do not reply in English unless '+L+' is English.'; }   /* (#R285 追記) THE THIRD COPY OF THE REGISTER RULE lived right here, and #R285 missed it: it looked for hand-written IDENTITY lines and this is a hand-written REGISTER line. It carried the escape the specification supersedes (「ただし常に自然な敬語」), and it is appended to four prompts — all four of which now open with personaPrompt(), whose `address` clause owns the register. What this line is FOR (the reply-language lock) is untouched. */
  function aiLoginMsg(){ return aiJP()?'AI機能を使うにはログインが必要です。':'Please log in to use AI features.'; }
  function aiLimitMsg(){ return aiJP()?'本日の無料AI使用回数に達しました。':'You have reached today’s free AI limit.'; }
  /* (supporter-funnel) raised at the two places a signed-in reader is TOLD today's questions are gone
     (the click-time gate, the two askAI gates, and ai-proxy's own 429 «limit») — never for turn_calls or the gloss lane.
     js/supporter.js listens; this file does not know what it does with it. */
  function aiLimitReached(){ try{ window.dispatchEvent(new CustomEvent('intmap:ai-limit')); }catch(_){} }
  /* (#R318) NOT the daily limit — this one request asked the model more times than a request may.
     It means IntMap's own repair loop is stuck, so it must never read as "you are out of uses":
     the reader has not spent anything they did not intend to. Nine languages, through the registry
     (five positional, the rest from each locale's inline table keyed by the English string). */
  function aiTurnCallsMsg(){ try{ return IntMapLang.t(HOST.lang,
    'This request needed too many tries — nothing more was used from your daily allowance. Please rephrase it and try again.',
    'この依頼で試行が多くなりすぎました。1日の利用回数はこれ以上消費していません。言い方を変えてもう一度お試しください。',
    'Diese Anfrage brauchte zu viele Versuche — von deinem Tageskontingent wurde nichts weiter verbraucht. Bitte formuliere sie neu.',
    'Этот запрос потребовал слишком много попыток — дневной лимит больше не расходовался. Переформулируйте и попробуйте снова.',
    'Esta petición necesitó demasiados intentos; no se consumió nada más de tu cuota diaria. Reformúlala e inténtalo de nuevo.'); }
    catch(_){ return 'This request needed too many tries — nothing more was used from your daily allowance. Please rephrase it and try again.'; } }
  /* Fetch today's usage for the logged-in user (RLS lets a user read only their own row). Lets the
     gate block + the Settings panel show "残り N/5" BEFORE any AI request is spent. */
  async function aiFetchUsage(){
    try{
      if(!HOST.user || !window.sb){ return; }
      const { data } = await window.sb.from('ai_usage').select('count').eq('user_id',HOST.user.id).eq('usage_date',aiToday()).maybeSingle();
      aiSetUsage(data && typeof data.count==='number' ? data.count : 0, aiDailyLimit());
    }catch(_){}
  }
  /* ══ (#R447) THE COUNTER IS A MIRROR OF THE SERVER'S ROW — NEVER A GUESS ═══════════════════
     Observed in production 2026-08-25: Atlas answered «本日の無料AI使用回数に達しました。» with NOT ONE
     network request made, while public.ai_usage for that account read count = 0. The number came
     from here. A 429 that ai-proxy did not write used to be believed anyway — the handler in
     aiCallServerFull wrote `used = the limit` into this mirror — and neither of ai-proxy's own
     429s can even happen at count 0 (`limit` needs a row already AT the limit; `turn_calls` needs
     a turn whose first call charged, so ≥ 1), which is what proves the number was invented rather
     than received. Both of ai-proxy's 429s carry `used`; anything else is a 429 from IN FRONT of
     the function and says nothing about the reader's day.

     So: ① only a number the server sent may be written to the mirror (aiSetUsage), and ② when the
     mirror says «no uses left», the row is RE-READ before anybody is turned away — public.ai_usage
     is readable by its owner under RLS, so the authority is one small SELECT away. Reloading the
     page used to be the only way back: nothing re-synced except a login or opening Settings. */
  let _aiUsageSyncAt=0, _aiUsageSyncing=null;
  const _aiNow=()=>{ try{ return Date.now(); }catch(_){ return 0; } };
  /* the ONE spelling of the client-side quota rule — three hand-written copies of it is how a stale
     mirror got to refuse a whole turn inside a file that never asks the server (js/atlas-console.js). */
  function aiOverQuota(){ try{ return HOST.aiUsage.date===aiToday() && aiUsesLeft()<=0; }catch(_){ return false; } }
  /* Re-read today's row. Throttled, coalesced, and it never rejects — a gate must not depend on it. */
  function aiResyncUsage(){
    if(_aiUsageSyncing) return _aiUsageSyncing;
    const now=_aiNow();
    if(now && (now-_aiUsageSyncAt)<10000) return Promise.resolve();
    _aiUsageSyncAt=now;
    _aiUsageSyncing=Promise.resolve().then(()=>aiFetchUsage()).catch(()=>{}).then(()=>{ _aiUsageSyncing=null; });
    return _aiUsageSyncing;
  }
  /* «Is this reader out of uses?» — asked of the SERVER whenever the mirror says yes. Every
     asynchronous gate uses this one; aiGate() stays synchronous (it is called from click handlers)
     and re-syncs in the background so the next click is answered from the server's number. */
  async function aiQuotaBlocked(){
    if(!aiOverQuota()) return false;
    try{ await aiResyncUsage(); }catch(_){}
    return aiOverQuota();
  }
  /* The single click-time gate every AI feature runs FIRST. Extensible: future paid plans only need to
     raise the limit the server returns (aiUsage.limit) — no per-feature change. */
  function aiGate(){
    if(typeof HOST.user==='undefined' || !HOST.user){ try{ HOST.openAuthModal(aiLoginMsg()); }catch(_){ try{ aiToast(aiLoginMsg()); }catch(__){} } return false; }
    if(aiOverQuota()){ try{ aiResyncUsage(); }catch(_){}   /* (#R447) ask the row, so a stale mirror costs one click and not a reload */
      try{ aiToast(aiLimitMsg()); }catch(_){} aiLimitReached(); return false; }
    return true;
  }
  /* (#R113) Map a typed PROVIDER error (ai-proxy 502/503) to a clear, localized message. These are DISTINCT from
     the IntMap daily free-use limit (HTTP 429) — a Google-side 429 must never be shown as "out of free uses". */
  function aiProviderErrMsg(code, message, info){
    const _pl=IntMapLang.pick(()=>HOST.lang);
    /* ⚠ (atlas-completion) A FAILURE THE SERVER CALLS NOT RETRYABLE IS NOT «TEMPORARILY UNAVAILABLE».
       ai-proxy answers a provider's 400 (and an unclassified failure) as provider_unavailable with
       retryable:false — and this map turned every one of them into «try again shortly», which the reader
       did, to the same refusal. The code still names the failure; the sentence follows what the server
       said about retrying it, with the provider's status when it gave one. */
    if(code==='provider_unavailable'&&info&&info.retryable===false){
      const ps=(info.meta&&typeof info.meta.providerStatus==='number')?(' ('+info.meta.providerStatus+')'):'';
      return _pl('The AI service could not process this request'+ps+'. This is not a temporary outage — sending the same request again will not help.',
        'AIサービスはこのリクエストを処理できませんでした'+ps+'。一時的な障害ではないため、同じリクエストを再送しても解決しません。');
    }
    const M={
      provider_rate_limit:_pl('The AI service is busy right now — please try again in a moment (this is not your IntMap usage limit).','AIサービスが混雑しています。少し待って再試行してください（IntMapの利用回数上限ではありません）。','Der KI-Dienst ist gerade ausgelastet — bitte gleich erneut versuchen (nicht Ihr IntMap-Limit).','Сервис ИИ сейчас перегружен — повторите через мгновение (это не ваш лимит IntMap).','El servicio de IA está ocupado — inténtalo de nuevo en un momento (no es tu límite de IntMap).'),
      provider_quota:_pl('The AI provider quota was reached — this is separate from your IntMap free uses. Please try again later.','AIプロバイダ側の利用上限に達しました（あなたのIntMap無料利用枠とは別です）。後ほど再試行してください。','Das Kontingent des KI-Anbieters ist erschöpft — getrennt von Ihren IntMap-Freinutzungen. Später erneut versuchen.','Достигнут лимит провайдера ИИ — это отдельно от бесплатных использований IntMap. Повторите позже.','Se alcanzó la cuota del proveedor de IA — es independiente de tus usos gratuitos de IntMap. Inténtalo más tarde.'),
      provider_empty:_pl('The AI returned an empty response — please try again.','AIが空の応答を返しました。もう一度お試しください。','Die KI lieferte eine leere Antwort — bitte erneut versuchen.','ИИ вернул пустой ответ — повторите попытку.','La IA devolvió una respuesta vacía — inténtalo de nuevo.'),
      provider_malformed:_pl('The AI response was malformed — please try again.','AIの応答が不正な形式でした。もう一度お試しください。','Die KI-Antwort war fehlerhaft — bitte erneut versuchen.','Ответ ИИ был некорректным — повторите попытку.','La respuesta de la IA fue incorrecta — inténtalo de nuevo.'),
      provider_blocked:_pl('The AI safety filter blocked that. Try rephrasing it as a public-information, broad-area analysis (e.g. an approximate zone or reach rings for defense/preparedness) rather than precise targeting.','AIの安全フィルタによりブロックされました。正確な標的指定ではなく、公開情報に基づく広域の分析（例：おおよそのゾーンや到達圏の表示など、防災・脅威評価目的）として言い換えてお試しください。','Der KI-Sicherheitsfilter hat das blockiert. Formulieren Sie es als öffentlich-informationsbasierte, großräumige Analyse (z. B. eine ungefähre Zone oder Reichweitenringe für Verteidigung/Vorsorge) statt als präzise Zielerfassung.','Фильтр безопасности ИИ заблокировал это. Переформулируйте как анализ по открытым данным для широкой области (например, приблизительная зона или кольца досягаемости для обороны/готовности), а не точное целеуказание.','El filtro de seguridad de la IA lo bloqueó. Reformúlalo como un análisis de información pública y de área amplia (p. ej., una zona aproximada o anillos de alcance para defensa/preparación) en lugar de una localización precisa de objetivos.'),
      provider_unavailable:_pl('The AI service is temporarily unavailable — please try again shortly.','AIサービスが一時的に利用できません。少し後に再試行してください。','Der KI-Dienst ist vorübergehend nicht verfügbar — bitte gleich erneut versuchen.','Сервис ИИ временно недоступен — повторите вскоре.','El servicio de IA no está disponible temporalmente — inténtalo pronto.'),
      /* (atlas-unbounded-turns) IntMap's own MONEY fences (ai-proxy 409) — not the provider's quota and not the daily question count; sending again will not help */
      turn_cost:_pl('This request has reached the most one question may spend with the AI provider. Narrow it, or ask in smaller parts.','この依頼は、1つの質問がAI提供元に使える上限に達しました。範囲を絞るか、小分けにして質問してください。'),
      request_cost:_pl('The remaining budget for this request could not cover another AI call.','依頼全体の残り予算では、次のAI呼び出しの費用を予約できませんでした。'),
      spend_unavailable:_pl('The remaining request budget could not be checked.','依頼の残額を確認できませんでした。'),
      day_cost:_pl('Your account has reached today’s AI spending limit. It resets tomorrow (UTC).','このアカウントは本日のAI利用額の上限に達しました。明日（UTC）にリセットされます。'),
      invalid_structured_output:_pl('The AI structured output was invalid — please try again.','AIの構造化出力が不正でした。もう一度お試しください。','Die strukturierte KI-Ausgabe war ungültig — bitte erneut versuchen.','Структурированный вывод ИИ был неверным — повторите попытку.','La salida estructurada de la IA no era válida — inténtalo de nuevo.')
    };
    return M[code] || ('AI: '+(message||code||'error'));
  }
  /* ══ (atlas-completion) A FAILED CALL KEEPS WHAT THE SERVER SAID ABOUT IT ══════════════════════════
     The thrown Error used to carry a sentence and (sometimes) a code. What the server ALSO said —
     whether retrying can help, the HTTP status, the classification in `meta` — was dropped here, so
     every reader upstream (js/atlas-agent.js trace.transportErrorInfo / finalError) had only the sentence.
     `retryable` is the server's own value when it gave one; otherwise it is read off the status the way
     ai-proxy itself classifies (429 / 5xx / no answer at all = a retry may help, any other 4xx = it will not).
     `meta` keeps only flat scalar fields, each string bounded: the server's meta is already free of the
     provider's body (providers/openai.ts keeps bodyLen, not the body), and nothing nested is passed on. */
  function aiSafeMeta(m){
    if(!m||typeof m!=='object') return undefined;
    const o={}; let any=false;
    Object.keys(m).forEach(k=>{ const v=m[k];
      if((typeof v==='number'&&isFinite(v))||typeof v==='boolean'){ o[k]=v; any=true; }
      else if(typeof v==='string'){ o[k]=v.slice(0,120); any=true; } });
    return any?o:undefined;
  }
  function aiRetryableStatus(status){ return status===0||status===429||status>=500; }
  function aiFail(message, code, status, retryable, meta){
    const e=new Error(message);
    if(code) e.code=String(code);
    e.status=+status||0;
    e.retryable=(typeof retryable==='boolean')?retryable:aiRetryableStatus(e.status);
    const m=aiSafeMeta(meta); if(m) e.meta=m;
    return e;
  }
  /* the network itself failed (no HTTP answer): the error is the platform's own, annotated, never replaced — an abort stays an abort */
  function aiNetFail(e){
    if(e&&e.name!=='AbortError'&&typeof e==='object'){ try{ if(!e.code) e.code='network'; e.status=0; e.retryable=true; }catch(_){} }
    return e;
  }
  /* (#R132) FULL-envelope server call: returns {text, meta, citations} for a SINGLE call (no reliance on the global
     window._aiLastMeta, which a concurrent call can overwrite) and accepts opts.signal for real AbortController
     cancellation (a timed-out / cancelled region-resolution call now aborts the underlying fetch instead of leaving
     it running in the background). aiCallServer stays a thin text-only wrapper so every existing caller is unchanged. */
  /* ══ (#R350) EVERY CALL CARRIES ITS OWN ID ══════════════════════════════════════════════════
     The analyse path used to read window._aiLastMeta / window._aiLastCitations AFTER awaiting its
     answer — which is whichever call replied LAST, not this one. Two analyses in flight therefore
     swapped citations, and nothing in the UI could tell. A callId is minted here, travels in the
     envelope, and js/atlas-evidence.js refuses a citation stamped with a different one. */
  let _aiCallSeq=0;
  function aiNewCallId(){ _aiCallSeq++; let t=0; try{ t=Date.now(); }catch(_){ t=0; } return 'c'+t.toString(36)+'-'+_aiCallSeq; }
  /* (atlas-stream-replay) ONE KEY PER STREAMED REQUEST. Not the callId: a caller may pass its own callId
     (opts.callId), and a key that two requests share would hand one of them the other's answer. The key
     is minted here, where the request is, and nowhere else. */
  function aiNewReplayKey(){
    try{ if(typeof crypto!=='undefined'&&crypto&&typeof crypto.randomUUID==='function') return 'r'+crypto.randomUUID(); }catch(_){}
    let s='r'+Date.now().toString(36)+'-';
    try{ const b=new Uint8Array(12); crypto.getRandomValues(b); for(const x of b) s+=x.toString(16).padStart(2,'0'); }catch(_){ s+=Math.random().toString(36).slice(2)+Math.random().toString(36).slice(2); }
    return s;
  }
  async function aiCallServerFull(prompt, system, imgs, opts){
    const callId=opts?.callId?String(opts.callId):aiNewCallId();
    if(!opts?.turnId) return aiCallServerRequest(prompt, system, imgs, opts, callId, false);
    const { observeAtlasProviderCall, requestKeyFor } = await import('./atlas-run-ledger.js');
    opts = { ...opts, requestKey: requestKeyFor(opts.parentTurnId || opts.turnId) };
    return observeAtlasProviderCall(opts, callId, (tracked) => aiCallServerRequest(prompt, system, imgs, opts, callId, tracked));
  }
  async function aiCallServerRequest(prompt, system, imgs, opts, callId, tracked){
    const cfg=window.INTMAP_AI_PROXY||{};
    /* Attach the Supabase session JWT + anon apikey so the function can identify the user + enforce quota. */
    const headers=await aiAuthHeaders();
    const body={ prompt, system:system||'', images:(imgs||[]), lang:(typeof HOST.lang!=='undefined'?HOST.lang:'en') };
    const decisionReceipt = !!opts?.turnId && (opts.task === 'atlas_classify' || opts.task === 'atlas_decide');
    /* (#R113) task-aware contract: tell the proxy WHICH feature this is (output budget / JSON+structured-output
       mode / web policy are chosen per-task server-side) instead of one MAX_TOKENS + one boolean for everything. */
    if(opts){
      if(opts.task) body.task=String(opts.task);
      /* webMode: 'off' | 'auto' | 'required'. Back-compat: a bare {web:true} maps to 'auto'. */
      body.webMode = opts.webMode ? String(opts.webMode) : (opts.web ? 'auto' : 'off');
      if(body.webMode!=='off') body.web=true;   /* keep the legacy boolean in sync for the Anthropic native-search path */
      if(opts.requestedCount!=null && isFinite(+opts.requestedCount)) body.requestedCount=+opts.requestedCount;
      if(opts.schema && typeof opts.schema==='object') body.schema=opts.schema;
      if(opts.decisionMode) body.decisionMode=opts.decisionMode;
      if(opts.effortHint) body.effortHint=String(opts.effortHint);   /* (#R117) complexity hint → planner/analysis may think at "high" server-side */
      /* (atlas-unbounded-turns) the output budget Atlas chose for THIS request; ai-proxy honours it on the Atlas turn and worker tasks, up to the model's documented ceiling */
      if(typeof opts.maxOutputHint==='number'&&isFinite(opts.maxOutputHint)&&opts.maxOutputHint>0) body.maxOutputHint=Math.floor(opts.maxOutputHint);
      if(opts.imageDetail) body.imageDetail=String(opts.imageDetail);   /* (#R156) "high" → OpenAI input_image detail:high (small-text/math OCR); server clamps by task */
      /* ══ (#R540) THE TWO ATTACHMENT CHANNELS — DELIBERATELY NOT THE PROMPT ═══════════════════
         Until now an attached file's text was concatenated into `prompt` by js/atlas-console.js, and
         ai-proxy slices `prompt` at MAX_PROMPT — so the content was cut with nothing said. `files`
         (extracted text) and `docs` (a PDF the provider reads itself) each get their own bound
         server-side, the way `system` did in #R285. js/atlas-attach.js decides what a file IS. */
      if(Array.isArray(opts.files)&&opts.files.length) body.files=opts.files;
      if(Array.isArray(opts.docs)&&opts.docs.length) body.docs=opts.docs;
      if(Array.isArray(opts.docRefs)&&opts.docRefs.length) body.docRefs=opts.docRefs;   /* (atlas-mainloop-reliability) the documents an earlier call of this turn put at the provider — named instead of re-sent (supabase/functions/ai-proxy/doc-refs.ts) */
      /* ══ (atlas-native-tools) PROTOCOL 2 — THE ATLAS TURN AS ITEMS AND NATIVE FUNCTIONS ══════════════════════
         js/atlas-agent.js composeInput builds `input`; `tools` are the functions Atlas holds. ai-proxy
         answers with `output` (the provider's items) and meta.protocol 2. Forwarded only when asked for,
         so every other caller's body is byte-for-byte what it was. */
      if(opts.protocol===2&&Array.isArray(opts.input)){ body.protocol=2; body.input=opts.input; if(Array.isArray(opts.tools)) body.tools=opts.tools; if(opts.toolChoice) body.toolChoice=String(opts.toolChoice);
        if(opts.initialEffort!==undefined) body.initialEffort=opts.initialEffort;
        /* (atlas-live-stream) someone is watching this turn — ai-proxy answers as a stream of previews and one `done` (aiReadStream) */
        if(opts.stream&&typeof opts.stream.onEvent==='function'){ body.stream=true;
          /* (atlas-stream-replay) …and the key its answer is held under, so a retry after a broken stream receives that answer instead of a new one */
          body.replayKey=aiNewReplayKey(); } }
      /* (atlas-delegation-efficiency) a WORKER asks to be answered as a stream: not to show anything — to be inside the window a streamed answer gets
         (ai-proxy ask.ts streamWanted). Its replay key stays the header one js/atlas-delegate.js states (a duplicate of THIS request is answered from the first),
         so none is minted here. */
      if(opts.parentTurnId&&opts.stream&&typeof opts.stream.onEvent==='function'&&!body.stream) body.stream=true;
      /* ══ (#R318) THE TURN KEY — ONE USER REQUEST, ONE USE ══════════════════════════════════════
         Atlas finishes one question with up to three calls: the planner, then up to two bounded
         repairs (or, for an image, the read and its self-check re-read). Every one of them used to
         consume a separate daily use, so a single question could cost three and nothing said so.
         Calls stamped with the same key belong to ONE turn and the FIRST of them pays.
         ⚠ IT IS A HEADER, NOT A BODY FIELD, because the server consumes the quota before it parses
         the body (so an over-quota caller's body is never parsed). ⚠ AND IT IS NOT TRUSTED: the
         server binds it to the account, caps how many calls one key may carry and expires it. */
      if(opts.requestKey && opts.requestKey!==(opts.parentTurnId || opts.turnId)) headers['x-intmap-request']=String(opts.requestKey).slice(0,120);
      if(opts.turnId) headers['x-intmap-turn']=String(opts.turnId).slice(0,120);
      if(tracked) headers['x-intmap-call']=callId;
      /* (atlas-delegation) a worker's call names the reader turn that opened it — js/atlas-delegate.js; ai-proxy decides how it is paid for */
      if(opts.parentTurnId) headers['x-intmap-parent-turn']=String(opts.parentTurnId).slice(0,120);
      /* (model-options) the model Atlas asked THIS worker to run on; ai-proxy honours it only when it is one of the offered, priced models */
      if(opts.parentTurnId&&opts.modelHint) headers['x-intmap-model']=String(opts.modelHint).slice(0,80);
      /* …and the key its answer is held under (ai-proxy replayKeyFor): a SECOND executor starting the same worker request — a reloaded page,
         a server resuming the delegation — receives the first one's answer instead of buying another. A worker call only; every other body/header is unchanged. */
      if(opts.parentTurnId&&opts.replayKey) headers['x-intmap-replay']=String(opts.replayKey).slice(0,120);
      if (decisionReceipt) headers['x-intmap-replay'] = aiNewReplayKey();
      /* (#R491) …and the LANE, for the identical reason: which counter pays is decided before the
         body is read. The server verifies this header against `task` once it HAS read the body. */
      if(opts.lane) headers['x-intmap-lane']=String(opts.lane).slice(0,16);
    }
    /* (#R722) …and the developer's model pick, if this account has made one. It is sent for every
       task, because "全部" is what was asked for: whatever this account asks the proxy — an answer, a
       gloss, an image read, a place resolution — runs on the model it chose. The unattended cron
       jobs carry no account and so keep the AI_MODEL secret. The server ignores the field unless the
       signed-in id is a developer's. */
    { const mp=aiModelPick(); if(mp){ body.model=mp.model; if(mp.provider) body.provider=mp.provider; } }
    const fetchOpts={method:'POST',headers,body:JSON.stringify(body)};
    if(opts&&opts.signal) fetchOpts.signal=opts.signal;   /* (#R132) real Abort */
    let r, decisionBody;
    // One receipt retry after transport loss uses the same key and the same request. A continuation
    // asking for unresolved rows makes its own request and receives a different key.
    for (let receive = 0; ; receive++) {
      try {
        r = await fetch(cfg.url, fetchOpts);
        if (decisionReceipt && r.ok) decisionBody = await r.json();
        break;
      } catch (error) {
        if (!decisionReceipt || receive || opts?.signal?.aborted || error?.name === 'AbortError') throw aiNetFail(error);
      }
    }
    /* ══ (atlas-live-stream) A STREAMED ANSWER IS THE SAME ANSWER, READ AS IT IS MADE ══════════════════
       ai-proxy sends previews (think / text / call / search / reset) and ends with ONE `done` event whose
       {status, body} is exactly what it would have answered without streaming. aiReadStream hands the
       previews to the caller and turns `done` back into that Response, so EVERY line below — the 401,
       both 429s, the typed provider errors, the protocol-2 check, the quota mirror — reads a streamed
       answer and a plain one identically. Refusals before the provider call (auth, quota, a bad body)
       are never streamed, so they reach those lines as the plain JSON they always were.
       ⚠ A STREAM THAT STOPS WITHOUT `done` ANSWERED NOTHING HERE — but the server went on and answered
       (it runs the request to its end and settles it). So the retry is a RE-RECEIPT, not a re-run
       (atlas-stream-replay): ONCE, without streaming, under the same turn key and with the same
       replay key in `x-intmap-replay`. ai-proxy hands back the answer it already produced (no provider
       call, no charge), waits for it if the first request is still running, and runs the request
       again only after a failure it observed — the envelope's `streamReplay` is the server's own
       statement of which (meta.replay: replayed | rerun | unheld), or `unreported` when the server
       said nothing (one older than the replay key). The caller is told (`onEvent('reset')`) so the
       previews it showed are withdrawn, and the envelope says `streamRetried`.
       ⚠ A STOP THE READER PRESSED IS NOT A BROKEN STREAM: an abort propagates. */
    let _streamRetried=false;
    if(body.stream&&r.ok&&/text\/event-stream/i.test(String((r.headers&&r.headers.get&&r.headers.get('content-type'))||''))){
      try{ r=await aiReadStream(r, opts.stream); }
      catch(e){
        if((e&&e.name==='AbortError')||(opts&&opts.signal&&opts.signal.aborted)) throw e;
        if(!(e&&e.code==='stream_broken')) throw e;
        try{ opts.stream.onEvent('reset',{reason:'stream_broken'}); }catch(_){}
        delete body.stream; fetchOpts.body=JSON.stringify(body);
        if(body.replayKey) fetchOpts.headers={...headers,'x-intmap-replay':String(body.replayKey)};
        try{ r=await fetch(cfg.url,fetchOpts); }catch(e2){ throw aiNetFail(e2); } _streamRetried=true;
      }
    }
    if(r.status===401){ try{ HOST.openAuthModal(aiLoginMsg()); }catch(_){} throw aiFail(aiLoginMsg(),'auth_required',401,false); }
    if(r.status===429){
      /* ⚠ (#R447) READ THE BODY ONCE AND KEEP IT. This used to consume the response with r.json()
         and drop everything when that threw — so the one 429 nobody could account for left nothing
         to account for it BY. window._aiLast429 is what the next occurrence gets diagnosed from. */
      let raw=''; try{ raw=await r.text(); }catch(_){ raw=''; }
      let j=null; try{ j=JSON.parse(raw); }catch(_){ j=null; }
      /* ⚠ (#R447) ONLY IntMap'S OWN QUOTA MAY WRITE THE QUOTA MIRROR. ai-proxy answers 429 in exactly
         two places and both name themselves; a 429 from in front of the function (a platform / edge
         rate limit) knows nothing about the reader's day, and reading it as "your free uses are gone"
         is what pinned a page whose server-side count was 0. */
      const mine=!!(j&&(j.error==='limit'||j.error==='turn_calls'||j.error==='gloss_limit'));
      try{ window._aiLast429={ at:_aiNow(), attributed:mine, error:(j&&j.error)||null,
        used:(j&&typeof j.used==='number')?j.used:null, body:String(raw||'').slice(0,300) }; }catch(_){}
      if(!mine){ try{ aiResyncUsage(); }catch(_){}   /* the row, not a guess */
        throw aiFail(aiProviderErrMsg('provider_rate_limit'),'provider_rate_limit',429,true); }
      /* ⚠ (#R491) THE GLOSS 429 IS ANSWERED FIRST AND NEVER TOUCHES THE QUESTION MIRROR. It is
         IntMap's own 429 (so it must not be read as a platform rate limit), it carries its own two
         numbers, and it says nothing whatever about how many questions the reader has left. */
      if(j.error==='gloss_limit'){ if(typeof j.glossUsed==='number') aiSetGlossUsage(j.glossUsed, j.glossLimit); throw aiFail(aiGlossLimitMsg(),'gloss_limit',429,false); }
      if(typeof j.used==='number') aiSetUsage(j.used, j.limit); else { try{ aiResyncUsage(); }catch(_){} }
      /* (#R318) two different 429s. "limit" = the day's free uses are gone. "turn_calls" = THIS one
         request has already asked the model as many times as a request may — a bug in the repair
         loop, not a bill the reader owes, so it must not read as "you are out of uses". */
      if(j.error==='turn_calls') throw aiFail(aiTurnCallsMsg(),'turn_calls',429,false);
      aiLimitReached(); throw aiFail(aiLimitMsg(),'limit',429,false); }
    if(!r.ok){
      /* (#R113) a typed PROVIDER error (502/503) is NOT the IntMap daily limit — surface a clear, distinct message
         (and never mislabel a Google-side 429 as "out of free uses"). */
      /* (atlas-completion) the body is read ONCE as text: r.json() consumed it, so the snippet line below always read nothing */
      let raw=''; try{ raw=await r.text(); }catch(_){ raw=''; }
      let ej=null; try{ ej=JSON.parse(raw); }catch(_){ ej=null; }
      if(ej&&ej.error){ const money=['request_cost','turn_cost','day_cost'].includes(ej.error);
        const info={ retryable:money?false:((typeof ej.retryable==='boolean')?ej.retryable:undefined), meta:money?{...ej.meta,...ej.spend}:ej.meta };
        throw aiFail(aiProviderErrMsg(ej.error, ej.message, info), String(ej.error), r.status, info.retryable, info.meta); }   /* (atlas-native-tools) the proxy's own code travels with the message · (atlas-completion) and its retryable, status and meta */
      throw aiFail('AI '+r.status+': '+aiErrSnippet(raw), 'http_'+r.status, r.status);
    }
    const j=decisionReceipt ? decisionBody : await r.json().catch(()=>null);
    /* ⚠ (atlas-legacy-protocol-removal) A TURN THAT ASKED FOR PROTOCOL 2 AND DID NOT GET IT DID NOT GET AN ANSWER. The
       Atlas turn used to read this as «an ai-proxy older than protocol 2» and switch the session to a
       one-string transport; every deployed ai-proxy speaks protocol 2, so what reaches here now is a
       body that did not parse or carries no meta — a malformed answer, said as one, never an empty
       reply for the loop to hand back to the model as if it had written nothing. */
    if(opts&&opts.protocol===2&&!(j&&typeof j==='object'&&j.meta&&j.meta.protocol===2)){ try{ aiResyncUsage(); }catch(_){}   /* the row, not a guess: a body that did not parse carries no count */
      throw aiFail(aiProviderErrMsg('provider_malformed'),'provider_malformed',r.status,true); }
    if(j==null) return {text:'',meta:null,citations:[],callId,turnId:String((opts&&opts.turnId)||''),task:String((opts&&opts.task)||'free_text')};
    if(typeof j.used==='number') aiSetUsage(j.used, j.limit);
    if(typeof j.glossUsed==='number') aiSetGlossUsage(j.glossUsed, j.glossLimit);   /* (#R491) the gloss lane names its own numbers; the question mirror above never sees them */
    const meta=(j&&typeof j==='object'&&j.meta&&typeof j.meta==='object')?j.meta:null;
    const citations=(j&&typeof j==='object'&&Array.isArray(j.citations))?j.citations:[];
    /* (#R114/#R131) still mirror to the globals for the many existing readers, but the ENVELOPE is authoritative per call. */
    try{ window._aiLastMeta=meta; }catch(_){}
    try{ window._aiLastCitations=citations; }catch(_){}
    let text='';
    if(typeof j==='string') text=j;
    else if(typeof j.text==='string') text=j.text;
    else if(j.content&&Array.isArray(j.content)) text=j.content.map(b=>b.text||'').join('');
    else if(j.choices&&j.choices[0]) text=(j.choices[0].message&&j.choices[0].message.content)||j.choices[0].text||'';
    return {text, meta, citations, callId, turnId:String((opts&&opts.turnId)||''), task:String((opts&&opts.task)||'free_text'),
      output:(j&&Array.isArray(j.output))?j.output:null,   /* (atlas-native-tools) a protocol-2 turn's items */
      streamRetried:_streamRetried||undefined,   /* (atlas-live-stream) the stream broke and this answer came from the one plain retry */
      /* (atlas-stream-replay) …and what that retry was, as the server states it: replayed (the first request's own answer), rerun (after an observed failure), unheld — never guessed here */
      streamReplay:_streamRetried?((meta&&meta.replay&&typeof meta.replay==='object')?meta.replay:{kind:'unreported'}):undefined};
  }
  /* ══ (atlas-live-stream) aiReadStream(response, {onEvent}) → the `done` answer as a Response ═════════
     Server-sent events, decoded as they arrive (a chunk may end inside a line or inside a character).
     Every event but `done` is a preview and goes to onEvent(name, data); `done` becomes the Response the
     caller reads. A body that ends — or a connection that fails — before `done` throws `stream_broken`;
     an abort throws the AbortError the reader raised. */
  async function aiReadStream(r, hooks){
    const rd=r.body&&r.body.getReader?r.body.getReader():null;
    if(!rd){ const _e=new Error(aiProviderErrMsg('provider_unavailable')); _e.code='stream_broken'; throw _e; }
    const dec=new TextDecoder('utf-8'); let buf='', ev='', data=[], done=null;
    const emit=()=>{ if(!data.length&&!ev){ return; } const name=ev||'message'; let d=null; try{ d=JSON.parse(data.join('\n')); }catch(_){ d=null; } ev=''; data=[];
      if(name==='done'){ if(d&&typeof d==='object') done=d; return; }
      try{ if(hooks&&typeof hooks.onEvent==='function') hooks.onEvent(name,d||{}); }catch(_){} };
    const line=(l)=>{ if(l===''){ emit(); return; } if(l.charCodeAt(0)===58) return; const c=l.indexOf(':'); const f=c<0?l:l.slice(0,c); let v=c<0?'':l.slice(c+1); if(v.charCodeAt(0)===32) v=v.slice(1);
      if(f==='event') ev=v; else if(f==='data') data.push(v); };
    try{
      for(;;){ const st=await rd.read(); if(st.done) break; buf+=dec.decode(st.value,{stream:true});
        let i; while((i=buf.search(/\r\n|\n|\r/))>=0){ const two=buf.charCodeAt(i)===13&&buf.charCodeAt(i+1)===10; if(!two&&buf.charCodeAt(i)===13&&i===buf.length-1) break; line(buf.slice(0,i)); buf=buf.slice(i+(two?2:1)); }
        if(done) break; }
      buf+=dec.decode(); if(buf){ line(buf); } line('');
    }catch(e){ if(e&&e.name==='AbortError') throw e; if(!done){ const _e=new Error(aiProviderErrMsg('provider_unavailable')); _e.code='stream_broken'; throw _e; } }
    if(!done){ const _e=new Error(aiProviderErrMsg('provider_unavailable')); _e.code='stream_broken'; throw _e; }
    try{ const _c=rd.cancel(); if(_c&&_c.catch) _c.catch(()=>{}); }catch(_){}
    return new Response(JSON.stringify(done.body==null?null:done.body),{status:(+done.status>=200&&+done.status<600)?+done.status:500,headers:{'content-type':'application/json'}});
  }
  async function aiCallServer(prompt, system, imgs, opts){ return (await aiCallServerFull(prompt, system, imgs, opts)).text; }
  /* ---- Unified entry point used by every AI feature ---- */
  async function askAI(prompt, systemPrompt, imageDatas, opts){
    const imgs=(imageDatas||[]).filter(Boolean);
    /* Account-based path (always on). Gate first so we never spend a network round-trip when the user
       is logged out / over quota, and so the auth modal opens immediately. */
    if(!HOST.user){ try{ HOST.openAuthModal(aiLoginMsg()); }catch(_){} throw new Error(aiLoginMsg()); }
    if(await aiQuotaBlocked()){ aiLimitReached(); throw new Error(aiLimitMsg()); }   /* (#R447) the SERVER's number, re-read when the mirror says no */
    if(aiProxyOn()) return aiCallServer(prompt, systemPrompt, imgs, opts);
    throw new Error(aiLimitMsg());
  }
  async function askAIJSON(prompt, systemPrompt, imageDatas, opts){ opts=opts||{}; if(!opts.task) opts.task='json_extract';   /* (#R113) JSON call → server JSON/structured-output mode by default */
    return aiParseJSON(await askAI(prompt, systemPrompt, imageDatas, opts)); }
  /* (#R132) ENVELOPE variants — same gating as askAI/askAIJSON but return {text|data, meta, citations} for a SINGLE
     call (no reliance on the global window._aiLastMeta a concurrent call could clobber) and forward opts.signal for
     real AbortController cancellation. Used by the region resolver so one resolve reads exactly its own meta/citations. */
  async function askAIEnvelope(prompt, systemPrompt, imageDatas, opts){
    const imgs=(imageDatas||[]).filter(Boolean);
    if(!HOST.user){ try{ HOST.openAuthModal(aiLoginMsg()); }catch(_){} throw aiFail(aiLoginMsg(),'auth_required',401,false); }
    if(await aiQuotaBlocked()){ aiLimitReached(); throw aiFail(aiLimitMsg(),'limit',429,false); }   /* (#R447) the same one answer */
    if(aiProxyOn()) return aiCallServerFull(prompt, systemPrompt, imgs, opts);
    throw aiFail(aiLimitMsg(),'proxy_unconfigured',0,false); }
  async function askAIJSONEnvelope(prompt, systemPrompt, imageDatas, opts){ opts=opts||{}; if(!opts.task) opts.task='json_extract';
    const env=await askAIEnvelope(prompt, systemPrompt, imageDatas, opts);
    /* (#R350) …and the CALL IDENTITY travels with it. Without callId the caller cannot tell its own
       provider citations from a concurrent call's, which is what window._aiLastCitations could never do. */
    return { data:aiParseJSON(env.text), text:env.text, meta:env.meta, citations:env.citations, callId:env.callId, turnId:env.turnId, task:env.task, output:env.output||null, streamRetried:env.streamRetried, streamReplay:env.streamReplay }; }
  /* ══ (#R491) askAIGloss — THE ONE ENTRY POINT OF THE SEPARATE LANE ═════════════════════════
     Deliberately NOT built on askAI/askAIEnvelope: those two gate on aiQuotaBlocked(), which asks
     whether the reader has QUESTIONS left — and a lane that stopped working because the reader had
     asked ten questions would be the exact failure this whole design exists to prevent. It gates on
     its own counter instead, with the same «re-read the row before turning anyone away» rule.
     Returns { data, text } — `data` is the GLOSS_SCHEMA object ai-proxy holds the model to. */
  async function askAIGloss(prompt, systemPrompt, opts){
    if(!HOST.user){ try{ HOST.openAuthModal(aiLoginMsg()); }catch(_){} throw new Error(aiLoginMsg()); }
    if(!aiProxyOn()) throw new Error(aiLimitMsg());
    if(aiGlossOverQuota()){ try{ await aiFetchGlossUsage(); }catch(_){} if(aiGlossOverQuota()) throw new Error(aiGlossLimitMsg()); }
    const o=Object.assign({}, opts||{}, { task:'gloss', lane:'gloss', webMode:'off' });
    const env=await aiCallServerFull(prompt, systemPrompt||'', null, o);
    return { data:aiParseJSON(env.text), text:env.text, callId:env.callId, left:aiGlossLeft() };
  }
  function aiParseJSON(raw){
    if(raw==null) return null;
    let s=String(raw).trim();
    // The fence is an envelope only when it wraps the response. A JSON string may contain its own code fences.
    const fence=s.match(/^```(?:json)?\s*([\s\S]*?)```$/i); if(fence) s=fence[1].trim();
    const seg=s.match(/[\[{][\s\S]*[\]}]/); if(seg) s=seg[0];
    try{ return JSON.parse(s); }catch(_){ try{ return JSON.parse(s.replace(/,\s*([\]}])/g,'$1')); }catch(__){ return null; } }
  }
  /* ---- Shared UI: toast + report popup (used by all four features) ---- */
  /* (layer-failure-state) the app's ONE toast and live region is js/notify.js (window.IntMapNotify): one element,
     one clock, announced once. This function is kept — imToast, _toast and every HOST.aiToast reader reach it —
     and delegates. It used to own #ai-toast itself, on a 4,600 ms clock of its own and with no aria-live. */
  function aiToast(msg){ try{ window.IntMapNotify.show(msg); }catch(_){} }
  function aiEsc(s){ return window.IntMapSafe.html(s); }   /* the one encoder (index.html IntMapSafe) */
  /* Generic report popup. opts:{title, sub, images:[{src,caption}]}. Returns an api
     with setLoading()/setBody(text)/setError(msg,onRetry)/close(). */
  function aiReport(opts){
    opts=opts||{};
    let ov=document.getElementById('ai-report-modal');
    if(!ov){ ov=document.createElement('div'); ov.id='ai-report-modal'; ov.className='modal-overlay'; document.body.appendChild(ov);
      ov.addEventListener('click',e=>{ if(e.target===ov) ov.style.display='none'; }); }
    const imgsHtml=(opts.images&&opts.images.length)?`<div class="ai-report-imgs">${opts.images.map(im=>`<figure><img src="${aiEsc(window.IntMapSafe.url(im.src,{allowData:true}))}" alt="${aiEsc(im.caption||'')}">${im.caption?`<figcaption>${aiEsc(im.caption)}</figcaption>`:''}</figure>`).join('')}</div>`:'';
    ov.innerHTML=`<div class="modal-content">
      <div class="ai-report-head">${icon('sparkle')} <span>${aiEsc(opts.title||'AI')}</span></div>
      ${opts.sub?`<div class="ai-report-sub">${aiEsc(opts.sub)}</div>`:''}
      ${imgsHtml}
      <div class="ai-report-body loading" id="ai-report-body"><span class="ai-spin"></span><span>${aiEsc(HOST.t('aiThinking'))}</span></div>
      <div class="ai-report-actions" id="ai-report-actions"></div>
    </div>`;
    ov.style.display='flex';
    /* (a11y-shared-dialog) registered (idempotent — the overlay is reused): Escape, a Tab trap, focus back */
    window.IntMapDialog.adopt(ov,{ label:String(opts.title||'AI') });
    const bodyEl=ov.querySelector('#ai-report-body'), actEl=ov.querySelector('#ai-report-actions');
    const api={
      el:ov,
      close(){ ov.style.display='none'; },
      setLoading(msg){ bodyEl.className='ai-report-body loading'; bodyEl.innerHTML=`<span class="ai-spin"></span><span>${aiEsc(msg||HOST.t('aiThinking'))}</span>`; actEl.innerHTML=''; },
      setBody(text){ bodyEl.className='ai-report-body'; bodyEl.textContent=String(text||'');
        actEl.innerHTML=`<button id="ai-rep-copy">${aiEsc(HOST.t('aiCopy'))}</button><button class="primary" id="ai-rep-close">${aiEsc(HOST.t('aiClose'))}</button>`;
        actEl.querySelector('#ai-rep-close').onclick=api.close;
        actEl.querySelector('#ai-rep-copy').onclick=ev=>{ try{ navigator.clipboard.writeText(String(text||'')); ev.target.textContent=HOST.t('aiCopied'); }catch(_){} };
      },
      setError(msg,onRetry){ bodyEl.className='ai-report-body'; bodyEl.innerHTML=`<span style="color:#ff453a">${icon('warning')} ${aiEsc(HOST.t('aiError'))}</span><br><span style="font-size:12px;color:var(--text-muted)">${aiEsc(msg||'')}</span>`;
        actEl.innerHTML=(onRetry?`<button id="ai-rep-retry">${aiEsc(HOST.t('aiRetry'))}</button>`:'')+`<button class="primary" id="ai-rep-close">${aiEsc(HOST.t('aiClose'))}</button>`;
        actEl.querySelector('#ai-rep-close').onclick=api.close;
        const rb=actEl.querySelector('#ai-rep-retry'); if(rb) rb.onclick=()=>{ api.setLoading(); onRetry(); };
      }
    };
    return api;
  }
  /* ---- (#R27) Settings modal: AI section — account-based, NO key/provider/model picker ----
     Built-in AI: nothing to configure. We only show login state + today's free-use counter. */
  function aiRenderSettings(){
    const wrap=document.getElementById('ai-settings-body'); if(!wrap) return;
    /* ⚠ (#R466) wired HERE, not at factory level: this file's factory only ever DECLARES
       (tests/engine-app-shell-split-checks.test.mjs (#R169) #4). The first paint is also the first moment there is anything to repaint. */
    if(!aiRenderSettings._lang){ aiRenderSettings._lang=1; try{ window.addEventListener('intmap-lang',()=>{ try{ aiRenderSettings(); }catch(_){} }); }catch(_){} }
    const jp=aiJP();
    /* (#R34) DEV = UNLIMITED — check this FIRST. It used to sit BELOW the "not logged in" early-return, so a
       developer (intmap_dev flag, or logged in but currentUser not yet populated) saw the login prompt instead
       of the unlimited state ("開発者なので無制限に / 設定欄のグラフに反映されていない"). */
    if(aiDev()){
      const L=IntMapLang.pick(() => HOST.lang);
      const pick=aiModelPick();
      wrap.innerHTML=
        /* (#R101) the "✨ Built-in AI is ready…" line duplicated the section hint above — removed (de-dup + no ✨). */
        `<div class="ai-row" style="font-size:13px;color:var(--text-main);font-weight:600;">`+
          aiEsc(IntMapLang.t(HOST.lang,'Developer account — unlimited AI usage.','開発者アカウント — AI利用は無制限です。','Entwicklerkonto — unbegrenzte KI-Nutzung.','Аккаунт разработчика — использование ИИ без ограничений.','Cuenta de desarrollador — uso de IA ilimitado.'))+
          `<div style="height:7px;border-radius:5px;background:var(--input-bg);overflow:hidden;margin-top:8px;"><div style="height:100%;width:100%;background:linear-gradient(90deg,#34c759,#0a84ff);"></div></div>`+
        `</div>`+
        /* (#R722) the model picker — developer only, and the server says so too. */
        `<div class="ai-row" id="ai-model-pick" style="margin-top:12px;font-size:12.5px;line-height:1.6;">`+
          `<div style="font-weight:600;color:var(--text-main);">`+aiEsc(L('Model for this account','このアカウントのモデル'))+`</div>`+
          `<div style="color:var(--text-muted);font-size:11.5px;margin:3px 0 7px;">`+
            aiEsc(L('Applies to every AI call you make. Scheduled background jobs keep the server model.',
                    'あなたが行う全ての AI 呼び出しに効きます。自動実行のバックグラウンド処理はサーバー既定のままです。'))+`</div>`+
          `<select id="ai-model-provider" aria-label="${aiEsc(L('AI provider','AI の提供元'))}" style="width:100%;margin-bottom:6px;"></select>`+
          `<select id="ai-model-id" aria-label="${aiEsc(L('Model','モデル'))}" style="width:100%;"></select>`+
          `<div id="ai-model-note" style="color:var(--text-muted);font-size:11px;margin-top:6px;">`+
            aiEsc(pick?L('Chosen: ','選択中： ')+pick.model:L('Loading the catalogue…','一覧を読み込み中…'))+`</div>`+
        `</div>`;
      aiPaintModelPicker();
      return;
    }

    if(typeof HOST.user==='undefined' || !HOST.user){
      wrap.innerHTML=
        /* (#R33) The in-Settings "Log in / Sign up" button was removed as redundant (use the header's Log in
           button). Only the explanatory line remains. (desktop-one-entry) It names the button by its label, not
           by a position: «top-right» was wrong on a desktop, where the button heads the left sidebar. */
        `<div class="ai-row" style="font-size:12px;color:var(--text-muted);line-height:1.5;">`+
          aiEsc(jp?'AI機能（要約・翻訳・位置解析・画像比較など）は、「ログイン」ボタンからログインすると無料でご利用いただけます（1日'+HOST.AI_FREE_DAILY+'回まで）。APIキーは不要です。'
                  :'AI features (summaries, translation, locating, image compare…) are free once you log in with the Log in button — up to '+HOST.AI_FREE_DAILY+' uses per day. No API key needed.')+
        `</div>`;
      return;
    }
    const left=aiUsesLeft(), lim=aiDailyLimit(), used=Math.max(0, lim-left);
    const pct=lim>0?Math.round((used/lim)*100):0;
    const bar=`<div style="height:7px;border-radius:5px;background:var(--input-bg);overflow:hidden;margin-top:8px;"><div style="height:100%;width:${pct}%;background:${left>0?'var(--primary-fill)':'#ff453a'};transition:width .25s;"></div></div>`;
    wrap.innerHTML=
      /* (#R101) the "✨ Built-in AI is ready…" line duplicated the section hint above — removed (de-dup + no ✨). */
      `<div class="ai-row" style="font-size:13px;color:var(--text-main);font-weight:600;">`+
        aiEsc(jp?('本日の無料利用： 残り '+left+' / '+lim+' 回')
                :('Today’s free uses: '+left+' / '+lim+' left'))+
        bar+
        (left<=0?`<div style="font-size:11.5px;color:#ff453a;margin-top:7px;font-weight:500;">`+aiEsc(aiLimitMsg())+`</div>`:'')+
      `</div>`;
  }
  /* ⚠ (#R466) this block is painted when Settings OPENS, and the language <select> that decides which
     of these sentences is right sits three groups above it in the same dialog — so «Developer account
     — unlimited AI usage.» / the login line / the counter stayed in the language the dialog was opened
     in. Nothing here is user-editable, so a full repaint is the whole fix. */
  function aiSaveSettings(){ saveAIConfig(); try{ aiSyncFeatureButtons(); }catch(_){} }
  function aiSyncFeatureButtons(){ HOST.aiButtonSyncers.forEach(fn=>{ try{ fn(); }catch(_){} }); }
  /* Toggle a busy spinner + disabled state on an .ai-action-btn (shared by all features). */
  function aiSetBtnBusy(btn,busy,label){
    if(!btn) return;
    if(busy){ if(!btn.dataset.olabel) btn.dataset.olabel=btn.textContent; btn.disabled=true; btn.innerHTML='<span class="ai-spin"></span><span>'+aiEsc(label||btn.dataset.olabel)+'</span>'; }
    else { btn.disabled=false; if(btn.dataset.olabel!=null){ btn.textContent=btn.dataset.olabel; delete btn.dataset.olabel; } }
  }
  /* (#R171) through the engine's event contract — this file no longer names the renderer at all. */
  function aiWaitMapIdle(timeout){ return new Promise(res=>{ const E=IntMapGeoEngine; if(!E){ res(); return; } let done=false;
    const fin=()=>{ if(done)return; done=true; try{ E.events.off('idle',fin); }catch(_){} res(); };
    try{ E.events.on('idle',fin); }catch(_){ } setTimeout(fin,timeout||4500); }); }
  return { _aiLangLine, _aiLangName, aiDev, aiEsc, aiFetchUsage, aiGate, aiLimitMsg, aiLoginMsg, aiParseJSON, aiQuotaBlocked, aiReady, aiRefreshUsage, aiRenderSettings, aiReport, aiSaveSettings, aiSetBtnBusy, aiSyncFeatureButtons, aiToast, aiToday, aiUsageSummary, aiUsesLeft, aiVisionReady, aiWaitMapIdle, askAI, askAIGloss, askAIJSON, askAIJSONEnvelope };
}
