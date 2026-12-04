/* ============================================================================
 *  IntMap · ATLAS — the ONE shape every operation returns  (#R318)   window.IntMapActionResult
 * ----------------------------------------------------------------------------
 *  「呼び出したことではなく、実際の状態変化・描画・計算結果を観測して成功を判断する。」
 *
 *  Up to #R311 an Atlas action answered `{ok, html}`. Two things follow from that shape and both
 *  of them are defects the diary keeps re-reporting:
 *
 *    · `ok` is a HAND-WRITTEN boolean. `catch(_){}` followed by `return R(true, …)` is syntactically
 *      indistinguishable from a verified success, and #R268/#R296/#R309 are all the same story —
 *      a function that ran, returned, and changed nothing.
 *    · `html` is the RESULT. A structured outcome cannot be derived from a rendered string, so the
 *      repair loop, the goal validator and the nine-language renderer each re-parsed prose.
 *
 *  This file replaces both. `status` is the single fact; `ok` is a READ-ONLY DERIVATION of it
 *  (`status === 'completed'`), so a caller cannot write a success it did not observe — an assignment
 *  throws, in module strict mode, at the line that tried. And the user-visible sentence is built by
 *  `render()` FROM the structure, in whichever of the nine languages is current, never carried in it.
 *
 *  ⚠ THE EIGHT STATUSES ARE NOT A STYLE CHOICE. Each one exists because a real turn ended there and
 *  the old shape had to call it either true or false:
 *      completed  — postcondition observed.               partial    — some targets, not all.
 *      running    — started, still going (progress).       failed     — did not happen; code says why.
 *      needs_input— a required input is missing.           cancelled  — the caller aborted it.
 *      superseded — a newer turn replaced this one.
 *      unobserved — it RAN, and whether it took effect could not be observed (the renderer was not
 *                   drawing, the surface could not be read). Not a failure and not a completion.
 *  ⚠ (atlas-turn-engine) `unobserved` WAS SPELT `partial` + code `not_rendering` UNTIL IT WAS ITS OWN
 *  STATUS. `partial` means 「some of it is still owed」, and js/atlas-agent.js lets a partial call be
 *  made again for exactly that reason — so a call that had done its whole job on a page that was not
 *  compositing was re-run as if it had not (.agents/rules/one-pass-or-a-reason.md §4, the third
 *  question). Its own status is what lets the loop answer a repeat with 「already done, the effect
 *  could not be observed」 instead of running it again. `ok` stays a derivation of `completed`: an
 *  effect nobody saw is not claimed as one.
 *
 *  ⚠ MESSAGES ARE POSITIONAL FOR FIVE LANGUAGES AND KEYED FOR THE REST. That is `pick()`'s contract
 *  (js/lang-registry.js): index 0-4 come from the tuple, 5+ from the locale file's inline table keyed
 *  by the ENGLISH string. So a message here is a 5-tuple and its English member is the locale key —
 *  the same rule as every other L(…) call site in the app. `npm run check:i18n` reads it that way.
 * ==========================================================================*/
import './safe-html.js';
import { note, warn } from './atlas-legacy-result.js';

const { markup, isMarkup } = globalThis.IntMapSafe;

export function makeAtlasResults(HOST) {
  return (function () {
    var API = {};

    /* ── the eight statuses, and which of them are terminal ─────────────────────────────────── */
    var STATUSES = ['completed', 'running', 'needs_input', 'partial', 'unobserved', 'failed', 'cancelled', 'superseded'];
    var TERMINAL = { completed: 1, partial: 1, unobserved: 1, failed: 1, cancelled: 1, superseded: 1 };
    /* A status that still owes the user something. The planner may not close a turn on one of these
       without either resuming it (needs_input) or reporting it as unfinished (running). */
    var OPEN = { running: 1, needs_input: 1 };

    API.STATUSES = STATUSES.slice();
    API.isTerminal = function (s) { return !!TERMINAL[String(s || '')]; };
    API.isOpen = function (s) { return !!OPEN[String(s || '')]; };

    /* ⚠ THE TUPLES ARE BUILT WITH pickArgs(), NOT WRITTEN AS ARRAY LITERALS. An array of five
       translations is invisible to every i18n instrument in this repo — nothing indexes it by
       language, so the four languages past the fifth slot silently read English and no percentage
       anywhere can see it. scripts/i18n-pair-audit.mjs calls that the OPEN GAP and ratchets on it.
       `pickArgs()` is the same tuple held as a CALL, and `L.arr()` resolves it through `pick()`
       itself — positionally for five, from the locale's inline table for the rest. Identical at
       run time; visible to the gate. */
    /* ⚠ THIS EXACT SHAPE, AND NOT AN IIFE. scripts/i18n-helpers.mjs reads the BINDING to decide
       whether a call is a translation call, and the guarded `(root.IntMapLang && …pickArgs()) || fn`
       form is the one it resolves — #R251 fixed it for js/space-cosmos.js and js/engine-select.js,
       which guard for the same reason this file does. Wrapped in an IIFE it resolves to nothing and
       all 29 tuples below are reported as an OPEN GAP again. The fallback is for the audit script,
       which imports this module with no window. */
    var _root = (typeof window !== 'undefined') ? window : {};
    var LA = (_root.IntMapLang && _root.IntMapLang.pickArgs()) || function () { return Array.prototype.slice.call(arguments); };

    /* ── message catalogue ──────────────────────────────────────────────────────────────────────
       key → [en, ja, de, ru, es]. English doubles as the locale key for zh-Hant / zh-Hans / fr / ko.
       {n} / {name} / {what} are substituted from messageParams. */
    var MESSAGES = {
      'atlas.result.completed':      LA('Done.', '完了しました。', 'Erledigt.', 'Готово.', 'Hecho.'),
      'atlas.result.completed.named': LA('{what} — done.', '{what} — 完了しました。', '{what} — erledigt.', '{what} — готово.', '{what} — hecho.'),
      'atlas.result.running':        LA('Still running…', '実行中です…', 'Läuft noch…', 'Выполняется…', 'En curso…'),
      'atlas.result.running.progress': LA('Still running — {done} of {total}.', '実行中 — {total} 件中 {done} 件。', 'Läuft — {done} von {total}.', 'Выполняется — {done} из {total}.', 'En curso — {done} de {total}.'),
      'atlas.result.partial':        LA('Partly done — {done} of {total}.', '一部のみ完了 — {total} 件中 {done} 件。', 'Teilweise erledigt — {done} von {total}.', 'Выполнено частично — {done} из {total}.', 'Parcialmente hecho — {done} de {total}.'),
      /* (atlas-turn-engine) en + jp only — IntMap-authored text (CONSTITUTION.md §7); `pick()` reads English for the rest */
      'atlas.result.unobserved':     LA('Done, but IntMap could not see whether it took effect.', '実行しましたが、効果を確認できませんでした。'),
      'atlas.result.failed':         LA('That did not happen.', 'これは実行されませんでした。', 'Das ist nicht passiert.', 'Это не выполнено.', 'Eso no ocurrió.'),
      'atlas.result.cancelled':      LA('Cancelled.', '中止しました。', 'Abgebrochen.', 'Отменено.', 'Cancelado.'),
      'atlas.result.superseded':     LA('Replaced by your newer request.', '新しい依頼に置き換えられました。', 'Durch die neuere Anfrage ersetzt.', 'Заменено более новым запросом.', 'Reemplazado por tu nueva petición.'),
      'atlas.result.needs_input':    LA('I need one more thing before I can do that.', 'これを実行するには、もう1つ必要です。', 'Dafür fehlt noch eine Angabe.', 'Для этого нужно ещё кое-что.', 'Falta un dato para poder hacerlo.'),

      /* codes — why a status is what it is. These are the honest sentences the old `warn('⚠')` hid. */
      'atlas.code.not_rendered':     LA('It was calculated but nothing was drawn on the map.', '計算はできましたが、地図には何も描かれませんでした。', 'Berechnet, aber nichts auf der Karte gezeichnet.', 'Рассчитано, но на карте ничего не нарисовано.', 'Se calculó, pero no se dibujó nada en el mapa.'),
      'atlas.code.not_visible':      LA('It is on the map but currently hidden.', '地図上にはありますが、いまは表示されていません。', 'Auf der Karte, aber gerade ausgeblendet.', 'На карте, но сейчас скрыто.', 'Está en el mapa, pero oculto ahora.'),
      'atlas.code.no_change':        LA('Nothing on the map changed.', '地図は何も変わりませんでした。', 'Auf der Karte hat sich nichts geändert.', 'На карте ничего не изменилось.', 'Nada cambió en el mapa.'),
      /* (#R768) NOT a failure of the request — the page was not drawing, so the move could not happen
         or be seen. It names what the reader can do about it, because that is the only thing that will. */
      'atlas.code.not_rendering':    LA('The map was not drawing — IntMap is in the background, so the view could not move. Bring IntMap to the front and ask again.', '地図が描画されていませんでした——IntMap が背面にあるため、表示を動かせませんでした。IntMap を前面にして、もう一度お尋ねください。', 'Die Karte hat nicht gezeichnet — IntMap ist im Hintergrund, die Ansicht konnte sich nicht bewegen. Hol IntMap nach vorn und frag erneut.', 'Карта не отрисовывалась — IntMap в фоне, поэтому вид не сдвинулся. Откройте IntMap на переднем плане и спросите снова.', 'El mapa no estaba dibujando: IntMap está en segundo plano y la vista no pudo moverse. Pon IntMap al frente y vuelve a preguntar.'),
      'atlas.code.already_clear':    LA('There was nothing of that kind to remove — the map is already in the state asked for.', '消す対象はありませんでした——地図はすでに求められた状態です。', 'Es gab nichts dergleichen zu entfernen — die Karte ist bereits im gewünschten Zustand.', 'Удалять было нечего — карта уже в запрошенном состоянии.', 'No había nada de ese tipo que quitar: el mapa ya está en el estado pedido.'),
      'atlas.code.already_there':    LA('The map was already showing what you asked for.', '地図はすでに、ご要望の表示になっていました。', 'Die Karte zeigte bereits das Gewünschte.', 'Карта уже показывала то, что вы просили.', 'El mapa ya mostraba lo que pediste.'),
      'atlas.code.unavailable':      LA('That is not available right now.', 'いまは利用できません。', 'Das ist gerade nicht verfügbar.', 'Сейчас это недоступно.', 'Eso no está disponible ahora.'),
      'atlas.code.unknown_capability': LA('I do not have that operation.', 'その操作は持っていません。', 'Diesen Vorgang habe ich nicht.', 'У меня нет такой операции.', 'No tengo esa operación.'),
      'atlas.code.bad_args':         LA('The values given for that operation were not usable.', 'その操作に渡された値が使えませんでした。', 'Die übergebenen Werte waren unbrauchbar.', 'Переданные значения непригодны.', 'Los valores dados no eran utilizables.'),
      'atlas.code.ambiguous_target': LA('Several things match — which one?', '複数該当します。どれですか。', 'Mehrere Treffer — welcher?', 'Несколько совпадений — какое?', 'Hay varias coincidencias, ¿cuál?'),
      'atlas.code.timeout':          LA('It did not finish in time.', '時間内に終わりませんでした。', 'Es wurde nicht rechtzeitig fertig.', 'Не завершилось вовремя.', 'No terminó a tiempo.'),
      'atlas.code.threw':            LA('It stopped with an error.', 'エラーで停止しました。', 'Es ist mit einem Fehler gestoppt.', 'Остановлено из-за ошибки.', 'Se detuvo con un error.'),
      'atlas.code.needs_confirm':    LA('That one needs your confirmation first.', 'これは先に確認が必要です。', 'Dafür ist zuerst deine Bestätigung nötig.', 'Сначала нужно твоё подтверждение.', 'Eso necesita tu confirmación primero.'),

      /* input requests — what is missing, said plainly */
      'atlas.input.point':           LA('Tap the point on the map you mean.', '地図上で対象の地点をタップしてください。', 'Tippe den gemeinten Punkt auf der Karte an.', 'Коснитесь нужной точки на карте.', 'Toca en el mapa el punto que quieres.'),
      'atlas.input.polyline':        LA('Draw the line on the map.', '地図上に線を描いてください。', 'Zeichne die Linie auf der Karte.', 'Нарисуйте линию на карте.', 'Dibuja la línea en el mapa.'),
      'atlas.input.polygon':         LA('Draw the area on the map.', '地図上に範囲を描いてください。', 'Zeichne den Bereich auf der Karte.', 'Нарисуйте область на карте.', 'Dibuja el área en el mapa.'),
      'atlas.input.choice':          LA('Choose one:', '1つ選んでください:', 'Wähle eines:', 'Выберите одно:', 'Elige uno:'),
      'atlas.input.text':            LA('Tell me the value to use.', '使用する値を教えてください。', 'Nenne mir den zu verwendenden Wert.', 'Укажите значение.', 'Dime el valor a usar.'),
      'atlas.input.number':          LA('Tell me the number to use.', '使用する数値を教えてください。', 'Nenne mir die Zahl.', 'Укажите число.', 'Dime el número a usar.'),
      'atlas.input.confirm':         LA('Reply yes to go ahead, or say what to do instead.', '進めてよければそう答えてください。別のやり方がよければそう言ってください。', 'Antworte mit Ja, um fortzufahren, oder sag, was stattdessen zu tun ist.', 'Ответьте «да», чтобы продолжить, или скажите, что сделать вместо этого.', 'Responde sí para continuar, o di qué hacer en su lugar.'),
      /* (atlas-outside-mark) the confirmation is the reader's PRESS, read by IntMap — not words Atlas interprets, and not the
         same call made again (js/atlas-console.js `_confirmPress`). Written by IntMap: en + jp (CONSTITUTION.md §7). */
      /* A confirmation says WHAT it will do. A button that does not is a blind approval — the reader cannot judge it, so it
         protects nothing. One line per operation that asks (the ones that publish, send or delete); `{what}` is the thing the
         call names. js/atlas-executor.js picks `atlas.confirm.what.<capability id>`; a check makes every asking row have one. */
      'atlas.input.confirm_press':   LA('Run {what}?', '{what} を実行します。'),
      'atlas.confirm.what.map.clearAll':      LA('Clear everything drawn on the map: pins, shading, rings and routes.', '地図に描いたピン・塗り・円・ルートをすべて消します。'),
      'atlas.confirm.what.mcp.act':           LA('Run the tool {what} on an external MCP server. It may send data out or change something there.', '外部MCPサーバーのツール {what} を実行します。データを外部へ送る・向こう側を変更する可能性があります。'),
      'atlas.confirm.what.mcp.servers':       LA('Ask the external MCP servers you registered for their tool lists. This contacts those servers.', '登録した外部MCPサーバーにツール一覧を問い合わせます。そのサーバーへ通信します。'),
      'atlas.confirm.what.mcp.call':          LA('Run the read-only tool {what} on an external MCP server. The request leaves IntMap.', '外部MCPサーバーの読み取り専用ツール {what} を実行します。リクエストは IntMap の外へ出ます。'),
      'atlas.confirm.what.mcp.connect':       LA('Add, sign in to, sign out of, switch on or off, or remove an external MCP server ({what}) in this browser.', '外部MCPサーバー（{what}）をこのブラウザで追加・サインイン・サインアウト・オンオフ・削除します。'),
      'atlas.confirm.what.places.remove':     LA('Delete {what} from your saved places. This cannot be undone.', 'マイプレイスから {what} を削除します。元に戻せません。'),
      'atlas.confirm.what.knowledge.forget':  LA('Delete kept knowledge from this device. This cannot be undone.', '端末に残した蓄積知識を削除します。元に戻せません。'),
      'atlas.confirm.what.knowledge.setting': LA('Change how kept knowledge is stored. Clearing it, or deleting the copy in your account, cannot be undone.', '蓄積知識の保存方法を変えます。消去やアカウント上のコピーの削除は元に戻せません。'),
      'atlas.confirm.what.places.unwatch':    LA('Stop watching {what}.', '{what} の見守りを止めます。'),
      'atlas.confirm.what.places.publish':    LA('Publish your saved places. Anyone with the link can see them.', '保存した場所を公開します。リンクを知っている人は誰でも見られます。'),
      'atlas.confirm.what.community.list':    LA('List this map in Community maps, where everyone can see it.', 'この地図をコミュニティマップに載せます。誰でも見られます。'),
      'atlas.confirm.what.navigation.start':  LA('Start navigation to {what} in another app.', '{what} への経路案内を別のアプリで開始します。'),
      'atlas.confirm.what.jobs.start':        LA('Start a job on the server that keeps running after you close this tab. It uses AI and web search on the IntMap account, up to a cost cap for the job, and what you asked goes to the AI provider.', 'タブを閉じても続く仕事をサーバで始めます。IntMap の AI とウェブ検索を、1 件の費用の上限まで使い、依頼の内容は AI の提供元へ送られます。'),
      'atlas.confirm.what.jobs.resume':       LA('Run again only the parts of a background job that did not finish. It uses AI and web search on the IntMap account, within that job cost cap, and what the job asked goes to the AI provider.', '終わらなかった部分だけ、サーバの仕事をもう一度走らせます。IntMap の AI とウェブ検索を、その仕事の費用の上限まで使い、依頼の内容は AI の提供元へ送られます。'),
      'atlas.confirm.what.research.hereNow':  LA('Read your current position and look up what is happening around it. The position goes to the data services that answer.', '現在地を読み取り、周辺で今起きていることを調べます。現在地は調べる先のデータサービスへ送られます。'),
      'atlas.confirm.what.web.sessionGrant':  LA('Let Atlas operate a website for you in a real browser for the next few hours: it can look, click and type, but it cannot send, buy or post, and it never types a password.', 'Atlas が実ブラウザでウェブサイトを操作することを、数時間だけ許可します。見て・クリック・入力はできますが、送信・購入・投稿はできず、パスワードも入力しません。'),
      'atlas.confirm.what.system.control':    LA('Press {what}. It posts, sends or deletes something that cannot be taken back.', '{what} を押します。投稿・送信・削除など、取り消せない操作です。'),
      'atlas.confirm.run':           LA('Run', '実行'),
      'atlas.confirm.cancel':        LA("Don't", 'やめる'),
      'atlas.confirm.declined':      LA('Not run — you chose not to.', '実行しませんでした（取りやめ）。'),
      'atlas.confirm.expired':       LA('This confirmation has expired. Ask again to run it.', 'この確認は期限切れです。実行するにはもう一度依頼してください。'),

      /* goal validation — the sentence a turn ends on when the goal was not met */
      'atlas.goal.map_missing':      LA('You asked for this on the map, and it is not on the map yet.', '地図上でのご要望ですが、まだ地図に出ていません。', 'Auf der Karte gewünscht — dort ist es noch nicht.', 'Вы просили на карте — там этого ещё нет.', 'Lo pediste en el mapa y aún no está en el mapa.'),
      'atlas.goal.explanation_missing': LA('You asked for an explanation, and I only operated the map.', 'ご要望は説明でしたが、地図を操作しただけでした。', 'Du wolltest eine Erklärung — ich habe nur die Karte bedient.', 'Вы просили объяснение — я лишь управлял картой.', 'Pediste una explicación y solo manejé el mapa.'),
      'atlas.goal.action_missing':   LA('You asked me to do something, and I only wrote about it.', 'ご要望は操作でしたが、文章で答えただけでした。', 'Du wolltest eine Aktion — ich habe nur darüber geschrieben.', 'Вы просили действие — я только написал о нём.', 'Pediste una acción y solo escribí sobre ella.'),
      'atlas.goal.targets_missing':  LA('Not every target was reached: {names}', 'すべての対象には届きませんでした: {names}', 'Nicht jedes Ziel wurde erreicht: {names}', 'Достигнуты не все цели: {names}', 'No se alcanzaron todos los objetivos: {names}')
    };

    API.MESSAGES = MESSAGES;
    API.messageKeys = function () { return Object.keys(MESSAGES).sort(); };
    /* The English member of every tuple — what `check:i18n` has to find in each locale file. */
    API.messageEnglish = function () { return Object.keys(MESSAGES).sort().map(function (k) { return MESSAGES[k][0]; }); };

    function fill(s, params) {
      if (!params) return s;
      return String(s).replace(/\{([a-z0-9_]+)\}/gi, function (m, k) {
        var v = params[k];
        return (v === undefined || v === null) ? m : String(v);
      });
    }

    /* text(key, params, L) — L is the caller's `pick()` function (5 positional + inline fallback). */
    API.text = function (key, params, L) {
      var row = MESSAGES[key];
      if (!row) return '';
      var s;
      try { s = (L && L.arr) ? L.arr(row) : (L ? L.apply(null, row) : row[0]); } catch (_) { s = row[0]; }
      return fill(s, params);
    };

    /* ── the constructor ────────────────────────────────────────────────────────────────────────
       Everything is optional except `status`. `ok` is installed as an enumerable GETTER: it
       serialises like a field, reads like the old one, and CANNOT be assigned — the whole point. */
    var _seq = 0;
    API.newOperationId = function (prefix) {
      _seq++;
      var t = 0; try { t = Date.now(); } catch (_) { t = 0; }
      return String(prefix || 'op') + '-' + t.toString(36) + '-' + _seq;
    };

    API.make = function (o) {
      o = o || {};
      var status = String(o.status || 'failed');
      if (STATUSES.indexOf(status) < 0) status = 'failed';
      var r = {
        operationId: o.operationId || API.newOperationId(),
        capabilityId: o.capabilityId || '',
        status: status,
        code: o.code || (status === 'completed' ? 'ok' : ''),
        messageKey: o.messageKey || '',
        messageParams: o.messageParams || {},
        observed: o.observed || {},
        produced: Array.isArray(o.produced) ? o.produced.slice() : [],
        objectIds: Array.isArray(o.objectIds) ? o.objectIds.slice() : [],
        unresolved: Array.isArray(o.unresolved) ? o.unresolved.slice() : [],
        candidates: Array.isArray(o.candidates) ? o.candidates.slice() : [],
        inputRequest: o.inputRequest || null,
        progress: o.progress || null,
        undoToken: o.undoToken || null,
        evidenceRefs: Array.isArray(o.evidenceRefs) ? o.evidenceRefs.slice() : [],
        meta: Object.assign({ semanticTarget: '', temporalMode: '', validTime: null, retrievedAt: null }, o.meta || null)
      };
      /* html is CARRIED, never authoritative — legacy dispatch cases still produce a rendered
         fragment and the reply pane still shows it. It is not what `ok` is derived from. */
      if (o.html) r.html = o.html;
      Object.defineProperty(r, 'ok', {
        enumerable: true, configurable: false,
        get: function () { return this.status === 'completed'; }
      });
      return r;
    };

    /* Shorthands for the eight endings, so a call site never spells a status by hand. */
    API.completed = function (o) { return API.make(Object.assign({}, o, { status: 'completed', code: (o && o.code) || 'ok' })); };
    API.failed = function (o) { return API.make(Object.assign({}, o, { status: 'failed' })); };
    API.partial = function (o) { return API.make(Object.assign({}, o, { status: 'partial' })); };
    API.unobserved = function (o) { return API.make(Object.assign({}, o, { status: 'unobserved' })); };
    API.running = function (o) { return API.make(Object.assign({}, o, { status: 'running' })); };
    API.cancelled = function (o) { return API.make(Object.assign({}, o, { status: 'cancelled' })); };
    API.superseded = function (o) { return API.make(Object.assign({}, o, { status: 'superseded' })); };
    API.needsInput = function (o) {
      o = o || {};
      var req = o.inputRequest || {};
      return API.make(Object.assign({}, o, {
        status: 'needs_input',
        code: o.code || 'needs_input',
        /* ⚠ THE REQUEST IS EXTENDED, NOT REBUILT. An earlier version listed the five fields it knew
           about and silently dropped the rest — including `pendingArgs`, which is everything the
           user already said. Resuming from nothing is not resuming; it is asking again. */
        inputRequest: Object.assign({}, req, {
          kind: String(req.kind || 'point'),
          promptKey: req.promptKey || ('atlas.input.' + String(req.kind || 'point')),
          promptParams: req.promptParams || {},
          constraints: req.constraints || {},
          resumeToken: req.resumeToken || API.newOperationId('resume')
        })
      }));
    };

    /* ── the compatibility bridge, both ways ────────────────────────────────────────────────────
       fromLegacy: a `{ok, html, meta, exec, objectIds}` from a not-yet-migrated dispatch case.
       ⚠ A legacy `ok:true` is a CLAIM, not an observation — so it maps to `completed` only when the
       case supplied no contrary evidence. `meta.unverified` (the #R142 flag the layer toggle already
       sets when the map never changed) is exactly such evidence, and it lands on `partial`, which is
       what "I did the thing and could not see it happen" has always meant. */
    API.fromLegacy = function (r, capabilityId, operationId) {
      r = r || {};
      var exec = r.exec || null;
      var meta = r.meta || {};
      var status;
      if (r.ok === false) status = 'failed';
      else if (meta.unverified) status = 'partial';
      else if (exec && exec.status && STATUSES.indexOf(exec.status) >= 0) status = exec.status;
      else status = 'completed';
      /* highlight's #R157 exec block already speaks this language — carry it across rather than
         re-deriving it: `resolved`/`unresolved` become targets, `availableIdentifiers` candidates. */
      var unresolved = [];
      if (exec && Array.isArray(exec.unresolved)) unresolved = exec.unresolved.slice();
      var candidates = [];
      if (exec && Array.isArray(exec.availableIdentifiers)) candidates = exec.availableIdentifiers.slice();
      if (status === 'completed' && unresolved.length) status = 'partial';
      return API.make({
        operationId: operationId,
        capabilityId: capabilityId || '',
        status: status,
        code: meta.code || (status === 'completed' ? 'ok' : (r.ok === false ? 'failed' : '')),
        html: r.html || '',
        observed: exec ? { exec: exec } : {},
        produced: Array.isArray(meta.produced) ? meta.produced.slice() : [],
        objectIds: Array.isArray(r.objectIds) ? r.objectIds.slice() : [],
        unresolved: unresolved,
        candidates: candidates,
        meta: {
          semanticTarget: meta.semanticTarget || '',
          temporalMode: meta.temporalMode || '',
          validTime: meta.validTime || null,
          retrievedAt: meta.retrievedAt || null
        }
      });
    };

    /* toLegacy: what runActions / _atlCompose still consume while the migration runs. */
    API.toLegacy = function (r) {
      if (!r) return { ok: false, html: '' };
      var out = { ok: r.status === 'completed', html: r.html || '' };
      out.meta = Object.assign({}, r.meta, {
        code: r.code || '',
        status: r.status,
        operationId: r.operationId,
        capabilityId: r.capabilityId,
        produced: r.produced.slice()
      });
      /* #R142's flag, re-derived: anything that did not reach `completed` must suppress the
         planner's optimistic sentence, which is exactly what `unverified` does today. */
      if (r.status !== 'completed') out.meta.unverified = true;
      if (r.objectIds.length) out.objectIds = r.objectIds.slice();
      if (r.unresolved && r.unresolved.length) out.unresolved = r.unresolved.slice();   /* (atlas-result-delivery) the names it could not place reach the model */
      if (r.observed && r.observed.exec) out.exec = r.observed.exec;
      return out;
    };

    /* ── rendering: the structure → one sentence, in the language in play ─────────────────────── */
    function pickMessageKey(r) {
      if (r.messageKey) return r.messageKey;
      if (r.status === 'partial' && r.progress) return 'atlas.result.partial';
      if (r.status === 'running' && r.progress) return 'atlas.result.running.progress';
      if (r.status === 'needs_input') return 'atlas.result.needs_input';
      return 'atlas.result.' + r.status;
    }
    function paramsOf(r) {
      var p = Object.assign({}, r.messageParams);
      if (r.progress) {
        if (p.done === undefined && r.progress.done != null) p.done = r.progress.done;
        if (p.total === undefined && r.progress.total != null) p.total = r.progress.total;
      }
      return p;
    }

    /* render(result, ui) — ui = {L, esc, atlas, note, warn}. Returns an HTML fragment.
       ⚠ It reads ONLY the structure. There is no path here from a planner's `say`. */
    API.render = function (r, ui) {
      if (!r) return '';
      ui = ui || {};
      var L = ui.L, esc = ui.esc || globalThis.IntMapSafe.html;
      var wrap = function (warning, text) {
        if (ui.atlas) return warning ? warn(globalThis.IntMapSafe.html(text)) : note(globalThis.IntMapSafe.html(text));
        var format = warning ? ui.warn || ui.note : ui.note;
        return format ? format(esc(text)) : markup`<div>${text}</div>`;
      };
      var lines = [];
      var head = API.text(pickMessageKey(r), paramsOf(r), L);
      var good = (r.status === 'completed');
      if (head) lines.push(wrap(!good, good ? '✓ ' + head : head));
      if (r.code && r.code !== 'ok') {
        var why = API.text('atlas.code.' + r.code, r.messageParams, L);
        if (why) lines.push(wrap(true, why));
      }
      if (r.status === 'needs_input' && r.inputRequest) {
        var ask = API.text(r.inputRequest.promptKey, r.inputRequest.promptParams, L);
        if (ask) lines.push(wrap(false, ask));
      }
      /* (atlas-outside-mark) a confirmation is answered by a press: the two buttons carry the operation they answer, and
         js/atlas-console.js runs the pending call with confirmed:true only when Run is pressed on THAT operation */
      if (r.status === 'needs_input' && r.code === 'needs_confirm' && r.operationId) {
        var run = API.text('atlas.confirm.run', null, L), cancel = API.text('atlas.confirm.cancel', null, L);
        lines.push(markup`<div class="atl-confirm" role="group" data-atl-confirm="${r.operationId}"><button type="button" class="atl-confirm-btn on" data-confirm="run">${run}</button><button type="button" class="atl-confirm-btn" data-confirm="no">${cancel}</button></div>`);
      }
      var nameOf = function (c) { return String(typeof c === 'string' ? c : (c && (c.label || c.name || c.id)) || ''); };
      var candidates = r.candidates.slice(0, 8).map(nameOf).filter(Boolean);
      if (candidates.length) lines.push(wrap(false, candidates.join(' · ')));
      var unresolved = r.unresolved.slice(0, 8).map(nameOf).filter(Boolean);
      if (unresolved.length) lines.push(wrap(true, API.text('atlas.goal.targets_missing', { names: unresolved.join(' · ') }, L)));
      /* An injected renderer can still provide its legacy string. The shared Atlas renderers return markup. */
      return lines.length && lines.every(isMarkup) ? markup`${lines}` : lines.join('');
    };

    try { window.IntMapActionResult = API; } catch (_) { /* non-browser (the audit script) */ }
    return API;
  })();
}
