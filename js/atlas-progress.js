/* ============================================================================
 *  IntMap · Atlas — THE WORK TRACE   window-less module, mounted by js/atlas-console.js
 * ----------------------------------------------------------------------------
 *  「Atlasの回答中に、なにをいまAtlasがやってるのかみえずらいから、ChatGPTやClaudeのような、
 *    作業中のことがよく見えるUIに。」
 *
 *  ══ ⚠⚠⚠ WHAT THE READER COULD NOT SEE, AND WHY — THE DEFECT, MEASURED ══════════════════════
 *  Atlas already knew every step it took. Three separate records held the whole path while the turn
 *  was running, and NOT ONE OF THEM WAS SHOWN TO THE READER:
 *
 *    ① js/atlas-executor.js emits ten lifecycle phases per operation (planned → validating →
 *       started → progress → completed / partial / failed / cancelled / superseded), each carrying
 *       the capability id, the turn and the source. `API.on(fn)` has been a public subscription
 *       since #R318. Before this file, the Atlas panel subscribed to it ZERO times.
 *    ② js/atlas-agent.js calls `opts.onStep({step, calls})` after every planner round-trip — the
 *       one place that knows 「Atlas has just decided to do these N things」. Its only consumer was
 *       `_atlasDbg.steps`, a DEVELOPER diagnostics object. The reader's own turn was being traced
 *       into a debug panel.
 *    ③ js/atlas-state.js `recordOperation` files args, status, produced and `ms` per operation.
 *
 *  What the reader got instead was ONE WORD that overwrote itself: `.atl-stage`, a single span
 *  holding one of seven nouns, replaced at every step. So (a) nothing that had already happened was
 *  on screen — a six-step turn showed one word at a time and left no trace of the other five — and
 *  (b) WHICH word it was came from `_STAGE_OF(a)`, a hand-written list of about thirty legacy
 *  `type` spellings with `return 'think'` for everything else.
 *
 *  ⚠ MEASURED (#R723, against the 138 rows of js/atlas-capabilities.js): that list named 29
 *  capabilities. THE OTHER 109 SAID 「考え中」 WHILE DOING SOMETHING ELSE — `data.weather`,
 *  `settings.language`, `map.choropleth`, `layers.opacity`, `research.askHere` and 104 more. The
 *  indicator was not merely thin; for four capabilities in five it was WRONG, and the reader had no
 *  way to tell those two cases apart.
 *
 *  ══ WHAT THIS FILE IS, THEREFORE ════════════════════════════════════════════════════════════
 *  A reader-facing view of records that already existed. It ADDS NO KNOWLEDGE and it decides
 *  nothing about the turn: it subscribes, it appends, and it never writes back.
 *
 *    · ROWS ARE OPENED BY EVENTS, NOT BY CALL SITES. A row exists because the executor said an
 *      operation began. So a capability reached through a path this file has never heard of still
 *      appears — which is the whole difference from `_STAGE_OF`, whose knowledge was a list.
 *    · THE WORD COMES FROM THE CAPABILITY'S OWN CATEGORY (column 4 of the registry table), not from
 *      a list of spellings. There are fourteen categories and the registry is the one that says
 *      which; `tests/atlas-progress-checks.test.mjs (#R723)` ② fails if any category the registry
 *      uses has no word here, so the 109 silent capabilities cannot come back one capability at a
 *      time. ⚠ The words themselves are IntMap's own prose and cannot be derived from anything —
 *      what is derived is the SET OF KEYS, and that is what the gate measures.
 *    · NOTHING IS ERASED. The trace is a SIBLING of the reply bubble (`insertAdjacentElement`,
 *      the same way the per-message tool bar has been a sibling since #R298), so `_atlCompose`'s
 *      `ai.innerHTML = head + body` cannot wipe it. That is also why it survives the answer and
 *      stays openable afterwards, which is the ChatGPT / Claude behaviour being asked for.
 *    · ⚠⚠⚠ ONE LIVE WORD, AND IT IS THE TRACE'S OWN HEAD (#R744). #R723 left the live word inside
 *      the bubble and gave the trace a head of its own — 「Working」 plus the turn's total elapsed
 *      time — so a working turn showed the reader TWO live indicators for one state, in two places.
 *      Measured on the live site: 「Working 40.5s」 above the bubble and a shimmering 「Researching」
 *      below it, at the same instant, about the same step. The word now lives in the head, which is
 *      what the reader expands to see the steps behind it.
 *      ⚠ THE TURN'S TOTAL STAYS. It was 「Working」 that duplicated the live word, not the clock:
 *      no other element says how long the whole turn has been running, and the per-row times are
 *      not that number (they cover the operations, never the waits between them — #R723 measured
 *      13.6 s of rows inside a 57.2 s turn before the planner waits had rows of their own).
 *    · ⚠ `.atl-stage` KEEPS ITS SECOND JOB, WHICH IS THE ONE IT CANNOT DELEGATE. Since #R313 that
 *      class is not only the live label, it is THE MARKER for 「this bubble is still working」 —
 *      `js/atlas-console.js`'s cancel scan and `js/atlas-turn-continuity.js`'s `markCancelled` both
 *      look for `.atl-b.a .atl-stage`, and `markCancelled` replaces exactly that span with the
 *      Stopped note. So the span STAYS A DESCENDANT OF THE BUBBLE and keeps carrying the marker;
 *      what left it is the TEXT. An empty marker is still findable, still replaceable, and draws
 *      nothing — so there is one graphic per state, which is what #R313 asked for.
 *
 *  ⚠ NO BACK-TICKS ANYWHERE IN THIS FILE — CONSTITUTION §2. The CSS is built from quoted strings
 *  and `+`, for the same reason js/atlas-styles.js is.
 * ==========================================================================*/
import './safe-html.js';   /* publishes globalThis.IntMapSafe — stageHtml leaves as a markup object */
import { everyTick } from './runtime.js';   /* (#R408) the one timer wheel — the elapsed clock is not a private setInterval */


export function makeAtlasProgress(HOST, deps) {
  deps = deps || {};
  const L = deps.L || ((en) => en);
  const esc = deps.esc || ((s) => String(s == null ? '' : s));
  const capsOf = (typeof deps.capabilities === 'function') ? deps.capabilities : (() => null);
  /* the developer view (js/ai-core.js aiDev: localhost, the owner's account, or intmap_dev=1) — raw failures and cost belong to it, not to a reader */
  const isDev = (typeof deps.dev === 'function') ? deps.dev : (() => false);
  const schemasOf = (typeof deps.schemas === 'function') ? deps.schemas : (() => null);
  function schemaOf(capId) {
    const S = schemasOf();
    return (S && typeof S.schemaFor === 'function') ? S.schemaFor(String(capId || '')) : null;
  }

  /* ── THE PHASES THAT ARE NOT A CAPABILITY ──────────────────────────────────────────────────
     A turn is not only operations. Waiting for the planner, reading an attached image and
     re-checking a claim are things Atlas really does, and no capability id names them — so they
     are named here and nowhere else. `think` is the one a pending reply opens with.
     ⚠ INSIDE THE FACTORY, NOT AT MODULE LEVEL (tests/layer-boot-graph-checks.test.mjs #R175 ③): a constant at the top of a module
     is state every importer shares, and an export nothing imports by name is dead code. There is
     also no second list of the CATEGORY keys here — `categoryWords()` reads the table itself, and
     a hand-kept copy of those keys would be the duplicate source of truth this round removes. */
  const TRACE_PHASES = ['think', 'read', 'verify', 'write'];
  /* The words. ⚠ Five positional arguments (en, jp, de, ru, es) is the app's L(…) contract
     (js/lang-registry.js); the remaining four languages resolve through their `inline` table keyed
     by the English string, so a translation that has not landed yet degrades per string. */
  const PHASE_WORD = {
    think: () => L('Thinking', '考え中', 'Denke nach', 'Думаю', 'Pensando'),
    read: () => L('Reading the image', '画像を精読中', 'Lese das Bild', 'Читаю изображение', 'Leyendo la imagen'),
    verify: () => L('Verifying', '検算中', 'Verifiziere', 'Проверяю', 'Verificando'),
    write: () => L('Writing the answer', '回答を作成中', 'Schreibe die Antwort', 'Пишу ответ', 'Escribiendo la respuesta')
  };
  const CATEGORY_WORD = {
    map: () => L('Drawing on the map', '地図に描画', 'Zeichne auf der Karte', 'Рисую на карте', 'Dibujando en el mapa'),
    layers: () => L('Switching layers', 'レイヤーを切り替え', 'Ebenen umschalten', 'Переключаю слои', 'Cambiando capas'),
    view: () => L('Moving the view', '視点を移動', 'Ansicht bewegen', 'Перемещаю вид', 'Moviendo la vista'),
    panel: () => L('Opening a panel', 'パネルを開く', 'Panel öffnen', 'Открываю панель', 'Abriendo un panel'),
    data: () => L('Looking up data', 'データを照会', 'Daten abfragen', 'Запрашиваю данные', 'Consultando datos'),
    mcp: () => L('Asking an external MCP server', '外部MCPサーバーに照会', 'Frage einen externen MCP-Server ab', 'Запрашиваю внешний MCP-сервер', 'Consultando un servidor MCP externo'),
    research: () => L('Researching', '調査中', 'Recherchiere', 'Изучаю', 'Investigando'),
    settings: () => L('Changing a setting', '設定を変更', 'Einstellung ändern', 'Меняю настройку', 'Cambiando un ajuste'),
    sim: () => L('Running a simulation', 'シミュレーションを実行', 'Simulation läuft', 'Запускаю симуляцию', 'Ejecutando una simulación'),
    routing: () => L('Working out a route', '経路を計算', 'Route berechnen', 'Прокладываю маршрут', 'Calculando una ruta'),
    time: () => L('Setting the clock', '時刻を設定', 'Uhr stellen', 'Ставлю время', 'Ajustando el reloj'),
    system: () => L('Checking the app', 'アプリを確認', 'App prüfen', 'Проверяю приложение', 'Comprobando la app'),
    ui: () => L('Adjusting the interface', '画面を調整', 'Oberfläche anpassen', 'Настраиваю интерфейс', 'Ajustando la interfaz'),
    dialog: () => L('Asking you', 'あなたに質問', 'Frage dich', 'Спрашиваю вас', 'Preguntándote'),
    photo: () => L('Matching the photo', '写真を照合', 'Foto abgleichen', 'Сверяю фото', 'Comparando la foto'),
    account: () => L('Reading your account data', 'アカウントのデータを確認'),
    places: () => L('Working with My places', 'マイプレイスを操作'),
    corrections: () => L('Working with map error reports', '地図の誤り報告を確認'),
    community: () => L('Working with Community maps', 'みんなの地図を操作')
  };

  /* wordFor(capabilityId) — the reader's word for one operation, via the registry's category.
     ⚠ An id this build's registry does not know is NOT given a made-up word: it falls back to the
     id's own namespace, and failing that to 「作業中」. Saying 「考え中」 for it would be the defect
     this file exists to remove, one row at a time. */
  function wordFor(capId, strict) {
    const id = String(capId || '');
    let cat = '';
    try { const caps = capsOf(); const c = caps && caps.resolve ? caps.resolve(id) : null; if (c && c.category) cat = c.category; } catch (_) { cat = ''; }
    if (!cat && id.indexOf('.') > 0) cat = id.slice(0, id.indexOf('.'));
    const w = CATEGORY_WORD[cat];
    if (w) return w();
    return strict ? '' : L('Working', '作業中', 'Arbeite', 'Работаю', 'Trabajando');
  }
  /* knownWordFor(capId) — the word ONLY when the registry's category names one, else ''. A preview that has
     nothing real to say must say nothing: 「次: 作業中, 作業中, 作業中」 was three copies of the fallback. */
  function knownWordFor(capId) { return wordFor(capId, true); }

  /* ── THE MARKER, AND THE LIVE LABEL THAT IS NO LONGER IN IT ────────────────────────────────
     `.atl-stage` had both of #R313's jobs until #R744: the shimmering word AND the marker meaning
     「this bubble has not answered yet」. The word moved to the trace head (see paintHead) because
     two live words in two places is what the reader was actually shown; THE MARKER DID NOT MOVE,
     because it is what `js/atlas-console.js`'s cancel scan finds and what `markCancelled` replaces
     with the Stopped note, and both of those name a descendant of the bubble.
     ⚠ It carries the phase it was opened for as data rather than as text: a marker that says
     nothing is still the answer to 「is this reply finished?」, and `:empty` takes it off the page. */
  function stageHtml(kind) {
    return globalThis.IntMapSafe.markup`<span class="atl-stage" role="status" aria-live="polite" data-phase="${String(kind || 'think')}"></span>`;
  }
  function setStage(el, kind) {
    try {
      if (!el || !el.querySelector) return;
      /* ⚠ (#R313) STILL A NO-OP ONCE REAL CONTENT HAS REPLACED THE PLACEHOLDER. The marker IS
         「this reply is not finished」, so a phase arriving late must not relabel an answer that
         has already landed — the guard is the same class it always was. */
      if (!el.querySelector('.atl-stage')) return;
      setLive(el, (PHASE_WORD[kind] || PHASE_WORD.think)());
    } catch (_) { }
  }
  /* setLive(el, text) — the live word, whether it names a phase or an OPERATION. One writer and one
     element, so the two can never disagree. */
  function setLive(el, text, subject) {
    try {
      const tr = traces.get(el); if (!tr || tr.done) return;
      if (subject !== undefined || tr.liveWord !== String(text || '')) tr.liveDetail = subject || '';
      tr.liveWord = String(text || '');
      paintHead(tr);
    } catch (_) { }
  }

  const SVG_OK = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m4 12.5 5.5 5.5L20 6"/></svg>';
  const SVG_BAD = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  const SVG_WARN = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M12 7v7"/><path d="M12 17.5v.01"/></svg>';
  const SVG_CHEV = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>';

  const SVG_MISS = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M7 12h10"/></svg>';   /* a step that brought nothing back: calm, not an alarm */
  const SVG_SAY = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>';   /* (atlas-live-stream) a note Atlas wrote on the way */
  const MARK = { run: '', ok: SVG_OK, fail: SVG_BAD, warn: SVG_WARN, skip: SVG_BAD };
  /* status → row state. The eight statuses are js/atlas-results.js's, not a set invented here. */
  const STATE_OF = {
    completed: 'ok', partial: 'warn', unobserved: 'warn', needs_input: 'warn', running: 'run',
    failed: 'fail', cancelled: 'skip', superseded: 'skip'
  };

  const traces = new WeakMap();   /* reply bubble → its trace record */
  let current = null;             /* the bubble the executor's events belong to */
  let subscribed = false;

  /* fmtMs(ms) — one duration, as the reader reads it.
     ⚠⚠⚠ THE MINUTE AND THE SECOND ARE ONE NUMBER, ROUNDED ONCE. Production measured this head
     printing 「1m58s → 1m59s → 1m60s → 2m00s」 (#R746): the old form took the minute with
     `floor(n/60000)` and the second with `round((n % 60000)/1000)` — two roundings of one quantity,
     which disagree for the half-second before every whole minute (119,500–119,999 ms gives minute 1
     and second 60). It was not a rare race: it happened for 0.5 s of every minute a turn ran, on a
     head repainted four times a second. The same split put 「60.0s」 on the screen just below the
     boundary. So the duration is rounded ONCE, to whole seconds, and the minutes and seconds are
     then read off that one number — a carry cannot be lost between two of them when there is one.
     ⚠ The tenth-of-a-second form keeps its own boundary at 59,950 ms, which is where it would
     otherwise render 「60.0s」: below it a tenth is what a row's duration deserves, and at it the
     answer is already a minute. */
  function fmtMs(ms) {
    const n = Math.max(0, +ms || 0);
    if (n < 59950) return (Math.round(n / 100) / 10).toFixed(1) + 's';
    const s = Math.round(n / 1000);
    return Math.floor(s / 60) + 'm' + String(s % 60).padStart(2, '0') + 's';
  }
  function now() { try { return Date.now(); } catch (_) { return 0; } }

  /* open(bubble) — start a trace above this reply. Idempotent: a repair pass that re-enters the
     same bubble continues the SAME trace, because it is the same turn's work. */
  function open(bubble) {
    if (!bubble || !bubble.insertAdjacentElement) return null;
    /* ⚠ A NEW REPLY ENDS THE PREVIOUS TRACE, WHATEVER ELSE HAPPENED. A turn can leave by paths this
       file does not enumerate (an abort, a superseding message, a throw), and a trace still spinning
       an hour later would be this file telling the reader something false. So the invariant is not
       「every exit calls done()」 — it is 「only one trace is ever live」, enforced here. */
    if (current && current !== bubble) { try { done(current); } catch (_) { } }
    current = bubble;
    let tr = traces.get(bubble);
    if (tr && tr.el && tr.el.parentNode) return tr;
    let el = null;
    try {
      el = document.createElement('div');
      el.className = 'atl-trace';
      el.innerHTML = '<button class="atl-trace-head" type="button" aria-expanded="false">'
        + '<span class="atl-trace-chev">' + SVG_CHEV + '</span>'
        + '<span class="atl-trace-sum"></span>'
        + '<span class="atl-trace-ms"></span></button>'
        /* (atlas-progress-one) THE PLAN STANDS HERE, between the head and the rows — js/atlas-plan.js
           makePlanView renders into it. It was a card on the map until the reader counted four progress
           indicators for one turn; the plan is the turn's work, so it is in the record of the work. */
        + '<div class="atl-trace-plan"></div>'
        + '<div class="atl-trace-rows" role="list"></div>';
      bubble.insertAdjacentElement('beforebegin', el);
      const head = el.querySelector('.atl-trace-head');
      if (head) head.addEventListener('click', () => {
        try {
          const on = el.classList.toggle('open');
          const t0 = traces.get(bubble); if (t0) t0.userToggled = true;
          head.setAttribute('aria-expanded', on ? 'true' : 'false');
        } catch (_) { }
      });
    } catch (_) { return null; }
    tr = { el: el, rows: [], lastGroup: null, devNotes: 0, liveDetail: '', byOp: Object.create(null), t0: now(), pendingAct: null, done: false, liveWord: '', how: '' };
    traces.set(bubble, tr);
    paintHead(tr);
    try {
      /* ⚠ ONE KEY, NOT ONE PER TRACE. The wheel supersedes a repeated key (js/runtime.js), and 「one
         live trace」 is already the invariant `open` enforces — so a fresh key per reply would be a
         second answer to the same question, and the one that leaks if an exit is ever missed. */
      tr.stopTick = everyTick('atl-trace', 250,
        () => { if (tr.done) { stopClock(tr); return; } paintHead(tr); });
    } catch (_) { }
    return tr;
  }
  function stopClock(tr) { try { if (tr.stopTick) { tr.stopTick(); tr.stopTick = null; } } catch (_) { } }

  /* paintHead(tr) — WHAT THE HEAD SAYS IS WHAT IS HAPPENING (#R744), not a second noun for it.
     While the turn runs the head carries the live word in `.atl-stage`'s shimmer — the indicator
     #R313 measured on chatgpt.com — and expanding that head is how the reader sees the steps behind
     it. When the answer lands the word is replaced by the count, which is the only thing a finished
     trace can still tell you. The turn's elapsed total stands at the other end of the same line,
     running while the turn runs and frozen at the end: it is the one number no row carries, because
     rows time OPERATIONS and a turn is mostly the waits between them.
     ⚠ THE SPAN IS REUSED, NOT REWRITTEN. Assigning innerHTML here would build a NEW element every
     time a step changed the word, and a new element restarts the CSS animation at 0% — the sweep
     would jump backwards at every step instead of running. That matters four times a second here,
     because the clock above repaints this head on every tick whether the word changed or not. */
  function paintHead(tr) {
    try {
      if (!tr || !tr.el) return;
      const sum = tr.el.querySelector('.atl-trace-sum');
      const ms = tr.el.querySelector('.atl-trace-ms');
      if (ms) ms.textContent = fmtMs((tr.doneAt || now()) - tr.t0);
      if (!sum) return;
      const n = tr.rows.filter((r) => !r.say && (!r.group || r.first)).length;   /* (atlas-live-stream) a note Atlas wrote is not a step it took. A step is a PURPOSE: consecutive operations of one kind are one */
      if (!tr.done) {
        let s = sum.querySelector('.atl-stage');
        if (!s) {
          sum.textContent = ''; sum.setAttribute('data-end', '');
          s = document.createElement('span');
          s.className = 'atl-stage';
          s.setAttribute('role', 'status'); s.setAttribute('aria-live', 'polite');
          sum.appendChild(s);
        }
        const w = String(tr.liveWord || PHASE_WORD.think());
        if (s.textContent !== w) s.textContent = w;
        /* what the model call is saying while it runs (js/atlas-live.js) stands beside the live word — it is not a history row of its own */
        let ld = sum.querySelector('.atl-trace-livedet');
        if (!ld) { ld = document.createElement('span'); ld.className = 'atl-trace-livedet'; sum.appendChild(ld); }
        if (ld.textContent !== String(tr.liveDetail || '')) ld.textContent = String(tr.liveDetail || '');
        return;
      }
      {
        const s = sum.querySelector('.atl-stage');
        if (s && s.parentNode) s.parentNode.removeChild(s);
        /* (atlas-progress-one) HOW THE TURN ENDED IS SAID HERE AND NOWHERE ELSE — 「Answered」/「Stopped」
           used to be said by the map HUD, which is gone while this head can be seen (js/atlas-live.js). */
        const how = ENDWORD[tr.how] ? ENDWORD[tr.how]() : '';
        const cnt = n === 1
            ? L('1 step', '1 ステップ', '1 Schritt', '1 шаг', '1 paso')
            /* ⚠ ITS OWN KEY, NOT THE BARE 'steps'. That English string is already in the inline
               tables, put there for js/tsunami.js and js/viewshed.js where it counts SIMULATION
               steps — fr renders it «pas», the right word for a time step and the wrong one for a
               work trace («étapes»), and the two call sites already disagree in Japanese (ステップ
               vs 段). One English spelling standing for two meanings is #R277's shape, so the count
               travels INSIDE the string and each language that needs a different word can have one. */
            : L('{n} steps', '{n} ステップ', '{n} Schritte', '{n} шагов', '{n} pasos').split('{n}').join(String(n));
        /* two words side by side, spaced by the layout — not joined with a middle dot (a separator is a mark the reader has to parse) */
        const key = how + '' + cnt;
        if (sum.getAttribute('data-end') !== key) {
          sum.setAttribute('data-end', key);
          sum.textContent = '';
          [how, cnt].forEach((t, i) => { if (!t) return; const e = document.createElement('span'); e.className = i ? 'atl-trace-n' : 'atl-trace-how'; e.textContent = t; sum.appendChild(e); });
        }
      }
    } catch (_) { }
  }

  /* addRow(tr, {word, detail, state}) — one line of the trace. */
  function addRow(tr, spec) {
    if (!tr || !tr.el) return null;
    let row = null;
    try {
      const host = tr.el.querySelector('.atl-trace-rows');
      if (!host) return null;
      row = document.createElement('div');
      row.className = 'atl-trace-row ' + (spec.state || 'run');
      row.setAttribute('role', 'listitem');
      row.innerHTML = '<span class="atl-trace-mark">' + (MARK[spec.state || 'run'] || '') + '</span>'
        + '<span class="atl-trace-word"></span>'
        + '<span class="atl-trace-det"></span>'
        + '<span class="atl-trace-t"></span>';
      row.querySelector('.atl-trace-word').textContent = String(spec.word || '');
      row.querySelector('.atl-trace-det').textContent = String(spec.detail || '');
      host.appendChild(row);
    } catch (_) { return null; }
    const rec = { row: row, t0: now(), state: spec.state || 'run', word: String(spec.word || '') };
    tr.lastGroup = null;   /* a note, a phase or any row of its own ends the run of operations before it */
    tr.rows.push(rec);
    paintHead(tr);
    return rec;
  }
  /* ── ONE ROW PER PURPOSE, THE CALLS BEHIND IT ON DEMAND ────────────────────────────────────────
     The trace listed one row per tool call: 9 steps for one question, 4 of them 「考え中」 and 3 of them 「視点を移動」
     in a row, so what was being DONE (the river drawn, the view fitted to it, a length looked up) was buried under how
     it was done. An operation row is opened by the executor's event and belongs to a GROUP: consecutive operations whose
     word (the registry's category) is the same are one line saying that purpose once, with their subjects; the calls
     are still there, under it, and open only when the reader opens that line. The key is the category's word — what the
     registry already says about the capability — never a list of capability ids. */
  const GROUP_RANK = { run: 0, fail: 1, warn: 2, skip: 3, ok: 4 };
  function groupOf(tr, key) {
    if (tr.lastGroup && tr.lastGroup.key === key) return tr.lastGroup;
    const host = tr.el.querySelector('.atl-trace-rows'); if (!host) return null;
    const el = document.createElement('div');
    el.className = 'atl-trace-group';
    const head = document.createElement('div'), ops = document.createElement('div');
    head.className = 'atl-trace-row group run'; head.setAttribute('role', 'listitem'); head.tabIndex = -1;
    head.innerHTML = '<span class="atl-trace-mark"></span><span class="atl-trace-word"></span><span class="atl-trace-det"></span><span class="atl-trace-t"></span>';
    ops.className = 'atl-trace-ops'; ops.setAttribute('role', 'list');
    el.appendChild(head); el.appendChild(ops);
    host.appendChild(el);
    const g = { key: key, el: el, head: head, ops: ops, recs: [] };
    function toggle() {
      if (!g.el.classList.contains('multi') && !g.el.classList.contains('has-details')) return;
      head.setAttribute('aria-expanded', String(g.el.classList.toggle('open')));
    }
    head.addEventListener('click', toggle);
    head.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      if (head.getAttribute('role') !== 'button') return;
      e.preventDefault();
      toggle();
    });
    tr.lastGroup = g;
    return g;
  }
  function paintGroup(g) {
    try {
      let st = 'ok';
      g.recs.forEach((r) => { const k = r.state === 'miss' ? 'fail' : r.state; if ((GROUP_RANK[k] != null ? GROUP_RANK[k] : 9) < GROUP_RANK[st]) st = k; });
      const calm = st === 'fail';
      g.head.className = 'atl-trace-row group ' + (calm ? 'miss' : st);
      g.el.classList[g.recs.length > 1 ? 'add' : 'remove']('multi');
      const expandable = g.recs.length > 1 || g.el.classList.contains('has-details');
      if (expandable) {
        g.head.setAttribute('role', 'button');
        g.head.setAttribute('tabindex', '0');
        g.head.setAttribute('aria-expanded', String(g.el.classList.contains('open')));
      }
      const m = g.head.querySelector('.atl-trace-mark'); if (m) m.innerHTML = calm ? SVG_MISS : (MARK[st] || '');
      g.head.querySelector('.atl-trace-word').textContent = g.recs[0] ? g.recs[0].word : '';
      const subs = []; g.recs.forEach((r) => { if (r.subject && subs.indexOf(r.subject) < 0) subs.push(r.subject); });
      const shown = subs.slice(0, 2).join(L(', ', '、'));
      g.head.querySelector('.atl-trace-det').textContent = shown + (subs.length > 2 ? L(' +' + (subs.length - 2), ' ほか' + (subs.length - 2) + '件') : '');
      let ms = 0; g.recs.forEach((r) => { ms += (r.ms != null ? r.ms : (now() - r.t0)); });
      const t = g.head.querySelector('.atl-trace-t'); if (t) t.textContent = fmtMs(ms);
    } catch (_) { }
  }
  function appendDetail(host, label, text) {
    const box = document.createElement('details');
    const head = document.createElement('summary');
    const value = document.createElement('pre');
    box.className = 'atl-trace-detail';
    head.textContent = label;
    value.textContent = text;
    box.appendChild(head); box.appendChild(value);
    host.appendChild(box);
  }

  /* An operation row, filed under the group of its word. */
  function addOp(tr, spec) {
    if (!tr || !tr.el) return null;
    const g = groupOf(tr, String(spec.word || ''));
    if (!g) return null;
    const row = document.createElement('div');
    row.className = 'atl-trace-row run'; row.setAttribute('role', 'listitem');
    row.innerHTML = '<span class="atl-trace-mark"></span><span class="atl-trace-word"></span><span class="atl-trace-det"></span><span class="atl-trace-t"></span>';
    row.querySelector('.atl-trace-det').textContent = String(spec.detail || '');
    g.ops.appendChild(row);
    if (spec.raw.length) {
      g.el.classList.add('has-details');
      spec.raw.forEach(({ label, text }) => appendDetail(g.ops, label, text));
    }
    const rec = { row: row, t0: now(), state: 'run', word: String(spec.word || ''), subject: String(spec.detail || ''), group: g, first: g.recs.length === 0 };
    g.recs.push(rec); tr.rows.push(rec);
    paintGroup(g); paintHead(tr);
    return rec;
  }
  function closeRow(rec, state, ms) {
    try {
      if (!rec || !rec.row) return;
      /* ⚠ A READER IS NOT SHOWN A RED CROSS FOR A STEP THAT BROUGHT NOTHING BACK. The failure is a fact for the model that
         chose the step (it gets the raw result) and for the developer view; the reader is told in the answer, and only when
         it changed what the answer could say. The mark stays truthful — a dash, 「nothing came back」 — and the row keeps its word. */
      const calm = state === 'fail';   /* ⚠ ALWAYS CALM: whose account is open does not decide what a reader is shown — the raw failure is devNote()'s */
      rec.state = state; rec.ms = ms != null ? ms : (now() - rec.t0);
      rec.row.className = 'atl-trace-row ' + (calm ? 'miss' : state);
      const m = rec.row.querySelector('.atl-trace-mark'); if (m) m.innerHTML = calm ? SVG_MISS : (MARK[state] || '');
      const t = rec.row.querySelector('.atl-trace-t');
      if (t) t.textContent = fmtMs(rec.ms);
      if (rec.group) paintGroup(rec.group);
    } catch (_) { }
  }

  /* ── PARALLEL WORK, AS LINES UNDER THE ROW THAT STARTED IT ───────────────────────────────────
     A delegating operation (js/atlas-cap-research.js research.delegate) runs several workers at once and reports them through
     the executor's progress(p) as `p.tasks: [{id, state}]`. One row cannot say that; each worker is a line under the operation
     that owns it, with the same marks, so two workers running together read as two things happening together. The line is
     written from the tasks, never from p.text (which carries the spend, a developer's number). */
  const TASK_STATE = { running: 'run', retrying: 'run', waiting: 'pending', done: 'ok', partial: 'warn', failed: 'fail', refused: 'fail', unobservable: 'warn', cancelled: 'skip' };
  const TASK_WORD = {
    running: () => L('Working', '作業中'), retrying: () => L('Trying again', '再試行中'),
    waiting: () => L('Waiting', '待機中'), done: () => L('Done', '完了'),
    partial: () => L('Partly done', '一部のみ'), failed: () => L('Nothing came back', '結果なし'),
    refused: () => L('Nothing came back', '結果なし'), unobservable: () => L('Not confirmed', '確認できず'),
    cancelled: () => L('Stopped', '停止しました')
  };
  function paintTasks(rec, tasks) {
    try {
      if (!rec || !rec.row || !Array.isArray(tasks) || !tasks.length) return;
      let box = rec.subs;
      if (!box) {
        box = document.createElement('div'); box.className = 'atl-trace-subs'; box.setAttribute('role', 'list');
        rec.row.insertAdjacentElement('afterend', box); rec.subs = box;
        if (rec.group) rec.group.el.classList.add('has-subs', 'open');   /* parallel workers are the point of the row: shown, not folded */
      }
      box.textContent = '';
      tasks.forEach((t) => {
        const st = TASK_STATE[t && t.state] || 'run';
        const calm = st === 'fail';
        const line = document.createElement('div');
        line.className = 'atl-trace-row atl-trace-sub ' + (calm ? 'miss' : st); line.setAttribute('role', 'listitem');
        const m = document.createElement('span'); m.className = 'atl-trace-mark'; m.innerHTML = calm ? SVG_MISS : (MARK[st] || '');
        const w = document.createElement('span'); w.className = 'atl-trace-word'; w.textContent = String((t && t.id) || '');
        const d = document.createElement('span'); d.className = 'atl-trace-det'; d.textContent = (TASK_WORD[t && t.state] || TASK_WORD.running)();
        line.appendChild(m); line.appendChild(w); line.appendChild(d); box.appendChild(line);
      });
    } catch (_) { }
  }

  /* step(bubble, action) — the console is about to run this action. The row itself is opened by the
     executor's event; what only the caller has is the action's ARGUMENT, so that is all this takes.
     ⚠ It is not the row's identity. `runActions` awaits each action in turn, so at most one
     Atlas-sourced operation is ever in flight — which is why 「the next row」 is a fact, not a guess. */
  function step(bubble, action) {
    const tr = traces.get(bubble); if (!tr) return;
    tr.pendingAct = action || null;   /* the ARGUMENTS, kept whole — which of them to show is not this call site’s question */
  }

  /* Read the display subject from the capability's own schema, in declaration order.
     A body with a content media type or a URL is an input to inspect in the expanded
     operation, separate from the short text that names its purpose. */
  function traceArgs(capId, action) {
    const raw = [];
    let subject = '';
    if (!action) return { subject, raw };
    let props;
    try { props = schemaOf(capId)?.properties; } catch (_) { }
    Object.entries(props || {}).forEach(([key, prop]) => {
      const text = action[key];
      if (prop?.type !== 'string' || prop.enum?.length || typeof text !== 'string' || !text.trim()) return;
      const isUrl = /^[a-z][a-z\d+.-]*:\/\//i.test(text.trim());
      if (prop.contentMediaType || isUrl) {
        raw.push({ label: isUrl ? L('Source URL', '取得先 URL') : L('Input details', '入力内容'), text });
      } else if (!subject) {
        subject = text.trim().slice(0, 48);
      }
    });
    return { subject, raw };
  }

  function detailFor(capId, action) { return traceArgs(capId, action).subject; }

  /* phase(bubble, kind) — a non-capability phase: the planner wait, the image read, the re-check.
     It both opens a row and drives the live word, so the two can never disagree. */
  function phase(bubble, kind) {
    const tr = traces.get(bubble); if (!tr || tr.done) return;
    /* ⚠ IDEMPOTENT PER PHASE. A turn asks the planner once per step, and the call sites that say
       「the planner is being asked now」 overlap: the reply is opened with a thinking row AND the
       first model call announces itself. Two rows for one wait would be a 0.0s row above the real
       one — the reader would be counting the trace's own bookkeeping as work Atlas did. */
    if (tr.live && tr.live.state === 'run' && tr.live.kind === kind) return;
    if (!tr.live && tr.thinkKind === kind && tr.liveWord === (PHASE_WORD[kind] || PHASE_WORD.think)()) return;
    const w = (PHASE_WORD[kind] || PHASE_WORD.think)();
    if (tr.live && tr.live.state === 'run') closeRow(tr.live, 'ok');
    /* ⚠ 「考え中」 IS NOT A THING THAT WAS DONE. Waiting for the planner and writing the answer are the state of the head, said by the live word;
       they leave no row (4 of 9 rows in the measured turn were 「考え中」 and the work was the other 5). Reading an image and re-checking a claim
       are work with an object, so they stay. */
    if (kind === 'think' || kind === 'write' || TRACE_PHASES.indexOf(kind) < 0) { tr.live = null; tr.thinkKind = kind; }
    else { tr.live = addRow(tr, { word: w, state: 'run' }); if (tr.live) tr.live.kind = kind; }
    /* ⚠ NOT THROUGH setStage. That one guards on the bubble's marker, which `_atlCompose` erases
       between tools; the head is the trace's own, and a phase must reach it whether or not the
       marker happens to be re-armed at this instant. TRACE_PHASES is what keeps a kind this file
       does not name from being announced as itself. */
    setLive(bubble, (PHASE_WORD[TRACE_PHASES.indexOf(kind) >= 0 ? kind : 'think'])());
  }

  /* plan(bubble, info) — js/atlas-agent.js has just finished a planner round-trip and chosen
     `info.calls`. Closing the thinking row here is what makes the elapsed time on it real. */
  function plan(bubble, info) {
    const tr = traces.get(bubble); if (!tr || tr.done) return;
    if (tr.live && tr.live.state === 'run') closeRow(tr.live, 'ok');
    tr.live = null;
    const n = (info && Array.isArray(info.calls)) ? info.calls.filter(Boolean).length : 0;
    if (!n) phase(bubble, 'write');
  }

  /* watch(EXEC) — ONE subscription for the whole panel, routed to whichever reply is live.
     ⚠ NOT one subscription per turn. A per-turn subscribe/unsubscribe pair is a lifecycle, and a
     lifecycle is a thing to get wrong — #R623's broken lock and #R667's two meanings of one `null`
     are both that shape. There is exactly one live reply at a time (that is what `open` enforces),
     so there is exactly one place for an event to go, and it is read off `current` rather than
     captured. Idempotent: mounting Atlas twice does not double-count a step. */
  function watch(EXEC) {
    if (subscribed || !EXEC || typeof EXEC.on !== 'function') return () => { };
    subscribed = true;
    return EXEC.on((ev) => {
      try {
        if (!ev || !ev.operationId || !current) return;
        const bubble = current;
        const tr = traces.get(bubble); if (!tr || tr.done) return;
        const st = STATE_OF[ev.phase] || null;
        let rec = tr.byOp[ev.operationId];
        if (!rec) {
          if (ev.phase === 'cancelled' || ev.phase === 'superseded') return;   /* never opened here; do not invent a row for something that did not start */
          if (tr.live && tr.live.state === 'run') { closeRow(tr.live, 'ok'); tr.live = null; }
          const word = wordFor(ev.capabilityId);
          const args = traceArgs(ev.capabilityId, tr.pendingAct);
          rec = addOp(tr, { word, detail: args.subject, raw: args.raw });
          tr.pendingAct = null;
          if (rec) {
            tr.byOp[ev.operationId] = rec;
            setLive(bubble, word, args.subject);
          }
        }
        if (st && st !== 'run') { closeRow(rec, st); if (tr.live === rec) tr.live = null; }
        /* a capability that runs for a while says what it is doing through the executor's progress(p) → `ev.progress.text`, shown on its own row
           (research.delegate: which worker is running, which has ended, what it has cost so far). Only the row of that operation, only while it runs. */
        else if (ev.phase === 'progress' && ev.progress && rec.row) {
          if (Array.isArray(ev.progress.tasks) && ev.progress.tasks.length) paintTasks(rec, ev.progress.tasks);
          else if (typeof ev.progress.text === 'string') { const d = rec.row.querySelector('.atl-trace-det'); if (d) d.textContent = ev.progress.text.slice(0, 160); }
        }
      } catch (_) { }
    });
  }

  /* live(bubble) — PUT THE MARKER BACK while this turn is still working.
     ⚠⚠⚠ THIS IS A BUG FIX, NOT DECORATION. `runActions` ends with `_atlCompose(ai)`, which assigns
     `ai.innerHTML`, so from the FIRST tool call onwards the bubble held no `.atl-stage` at all —
     and that class is two things: the word the reader watches, and the marker meaning 「this bubble
     is still working」. So after tool 1, (a) the indicator was gone for the rest of the turn no
     matter how long it ran, and (b) `js/atlas-console.js`'s cancel scan and
     `js/atlas-turn-continuity.js`'s `markCancelled` could no longer FIND the reply to stop. Both
     halves were invisible because `setStage` guards on the very class that had been erased, so the
     mechanism failed silently and looked like a no-op. */
  function live(bubble) {
    try {
      const tr = traces.get(bubble); if (!tr || tr.done) return;
      if (bubble.querySelector && bubble.querySelector('.atl-stage')) return;
      const s = document.createElement('span');
      s.className = 'atl-stage'; s.setAttribute('role', 'status'); s.setAttribute('aria-live', 'polite');
      bubble.appendChild(s);   /* ⚠ (#R744) NO TEXT: the word is in the trace head. This is the marker only. */
    } catch (_) { }
  }

  /* done(bubble) — the answer has landed. Collapse to the summary line and stop the clock.
     ⚠ It does NOT remove the trace: 「what did it do」 is a question a reader asks after reading. */
  function done(bubble) {
    const tr = traces.get(bubble); if (!tr || tr.done) return;
    tr.rows.forEach((r) => { if (r.state === 'run') closeRow(r, 'ok'); });
    tr.live = null;
    tr.done = true; tr.doneAt = now();
    tr.liveWord = '';
    if (current === bubble) current = null;
    stopClock(tr);
    paintHead(tr);
    /* ⚠ THE MARKER GOES AWAY HERE AND NOWHERE ELSE. `live()` re-arms `.atl-stage` after every
       compose, including the compose that renders the finished answer, so without this the cancel
       scan would still count a bubble that had already answered as working. Removing it is what
       makes the class mean what #R313 says it means. A Stopped note that replaced it is not
       touched. (#R744: the shimmering 「考え中」 that used to be left under a landed reply is gone
       from here too — paintHead puts the step count where the word was, on this same call.) */
    try { const s = bubble.querySelector && bubble.querySelector('.atl-stage'); if (s && s.parentNode) s.parentNode.removeChild(s); } catch (_) { }
    try {
      if (!tr.userToggled) { tr.el.classList.remove('open'); const head = tr.el.querySelector('.atl-trace-head'); if (head) head.setAttribute('aria-expanded', 'false'); }
      /* a turn with no steps has nothing to show — unless the plan stands in it (atlas-progress-one) */
      const pl = tr.el.querySelector('.atl-trace-plan');
      if (!tr.rows.length && !tr.devNotes && !tr.workingBox && !(pl && pl.children && pl.children.length)) tr.el.remove();
    } catch (_) { }
  }

  /* ── (atlas-live-stream) WHAT THE MODEL CALL IS DOING WHILE IT RUNS ──────────────────────────
     The thinking row used to be one word and a clock for the whole of a model call — the longest
     wait in a turn, with nothing in it. js/atlas-live.js now hears the call as it streams and puts
     what it hears in that row's detail column: the latest headline of the model's reasoning summary,
     then 「次: …」 once it has named the functions it is about to call. A statement about the call in
     flight, so it lives on the row that times that call and goes when the row closes. */
  /* (ui-feedback-nov17) `label` is the repeated word in front of the content (「次:」): it is its own span
     at weight 400, so the content beside it can be the heavier of the two without either going grey. */
  function detail(bubble, text, label) {
    const tr = traces.get(bubble); if (!tr || tr.done) return;
    const rec = (tr.live && tr.live.state === 'run') ? tr.live : null;
    if (!rec || !rec.row) { tr.liveDetail = (label ? String(label) + ' ' : '') + String(text || '').slice(0, 120); paintHead(tr); return; }
    try {
      const d = rec.row.querySelector('.atl-trace-det'); if (!d) return;
      d.textContent = '';
      if (label) { const l = document.createElement('span'); l.className = 'atl-trace-lbl'; l.textContent = String(label); d.appendChild(l); }
      d.appendChild(document.createTextNode(String(text || '').slice(0, 160)));
    } catch (_) { }
  }
  /* say(bubble) → a row for what Atlas wrote ON THE WAY — 「まず〜を確認します」. #R663 keeps such a
     note out of the answer; it is still something Atlas said, in order, between the things it did,
     and the trace is the record of that order. sayText fills it while it is being written. */
  function say(bubble, text) {
    const tr = traces.get(bubble); if (!tr || tr.done) return null;
    const rec = addRow(tr, { word: '', detail: '', state: 'ok' });
    if (!rec || !rec.row) return null;
    rec.say = true;
    try { rec.row.classList.add('say'); const m = rec.row.querySelector('.atl-trace-mark'); if (m) m.innerHTML = SVG_SAY; } catch (_) { }
    sayText(rec, text);
    return rec;
  }
  function sayText(rec, text) {
    try { const d = rec && rec.row && rec.row.querySelector('.atl-trace-det'); if (d) d.textContent = String(text || ''); } catch (_) { }
  }
  /* unsay(bubble, rec) — (atlas-completion-verdict) the row of a reply that was a CANDIDATE for the answer, taken out when the turn accepted it:
     the same words are now the answer itself (js/atlas-live.js end), and the trace keeps only what was said on the way. A candidate the turn
     handed back is not taken out — it stays where it was written, as a note. */
  function unsay(bubble, rec) {
    const tr = traces.get(bubble); if (!tr || !rec) return;
    try { if (rec.row && rec.row.parentNode) rec.row.parentNode.removeChild(rec.row); } catch (_) { }
    const i = tr.rows.indexOf(rec); if (i >= 0) tr.rows.splice(i, 1);
    if (tr.live === rec) tr.live = null;
    paintHead(tr);
  }

  /* Results excluded from the finished answer are still available under its work steps. */
  function workingResults(bubble, results) {
    const tr = traces.get(bubble);
    if (!tr) return;
    const entries = (Array.isArray(results) ? results : []).filter((r) => typeof r?.text === 'string' && r.text.trim());
    const old = tr.working || [];
    if (old.length === entries.length && old.every((r, i) => r.label === entries[i].label && r.text === entries[i].text)) return;
    tr.working = entries;
    if (tr.workingBox) tr.workingBox.remove();
    tr.workingBox = null;
    if (!entries.length) return;
    const host = tr.el.querySelector('.atl-trace-rows');
    if (!host) return;
    const box = document.createElement('div');
    box.className = 'atl-trace-results';
    const heading = document.createElement('div');
    heading.textContent = L('Results and tool output', '成果物・調査結果', 'Ergebnisse und Meldungen', 'Результаты и сообщения', 'Resultados y mensajes');
    box.appendChild(heading);
    entries.forEach(({ label, text }) => appendDetail(box, label || L('Tool result', '操作結果'), text));
    host.appendChild(box);
    tr.workingBox = box;
  }

  function workingControls(bubble, controls) {
    const tr = traces.get(bubble);
    if (!tr || !controls || tr.controls?.isConnected) return;
    const host = tr.el.querySelector('.atl-trace-rows');
    if (!host) return;
    host.appendChild(controls);
    tr.controls = controls;
  }

  /* devNote(bubble, text) — what only a developer needs about this turn (what it cost, which model, a step's raw failure). It goes to the console
     always and, in the developer view, into the trace's own expanded area: the reader's default screen carries none of it, whoever is signed in. */
  function devNote(bubble, text) {
    try {
      const line = String(text == null ? '' : text).replace(/\s+/g, ' ').trim(); if (!line) return;
      try { console.info('[atlas]', line); } catch (_) { }
      const tr = traces.get(bubble); if (!tr || !tr.el || !isDev()) return;
      let box = tr.el.querySelector('.atl-trace-dev');
      if (!box) { box = document.createElement('div'); box.className = 'atl-trace-dev'; tr.el.appendChild(box); }
      const d = document.createElement('div'); d.className = 'atl-trace-devline'; d.textContent = line.slice(0, 600); box.appendChild(d);
      tr.devNotes++;
    } catch (_) { }
  }

  /* ── (atlas-progress-one) WHAT THE OTHER TWO VIEWS READ FROM THIS ONE ───────────────────────────
     js/atlas-live.js shows a one-line pill on the map ONLY when this trace cannot be seen, and it says
     what this head says — so it asks this file for the word rather than keeping its own. js/atlas-plan.js
     draws the plan's steps inside the trace with the same marks the rows wear. */
  const ENDWORD = {
    answered: () => L('Answered', '回答しました', 'Beantwortet', 'Ответ готов', 'Respondido'),
    error: () => L('Could not answer', '回答できませんでした', 'Keine Antwort möglich', 'Не удалось ответить', 'No se pudo responder'),
    cancelled: () => L('Stopped', '停止しました', 'Angehalten', 'Остановлено', 'Detenido'),
    superseded: () => L('Stopped', '停止しました', 'Angehalten', 'Остановлено', 'Detenido')
  };
  /* outcome(bubble, how) — js/atlas-live.js end(): 'answered' | 'error' | 'cancelled' | 'superseded'.
     The cancel path calls done() first (the Stopped note must stand where the word stood), so a trace
     that has already finished is repainted, not left without its ending. */
  function outcome(bubble, how) {
    const tr = traces.get(bubble); if (!tr) return;
    tr.how = ENDWORD[how] ? String(how) : '';
    if (tr.done) paintHead(tr);
  }
  function traceEl(bubble) { const tr = bubble ? traces.get(bubble) : null; return (tr && tr.el) || null; }
  /* the word the head shows now: the live word while the turn runs, the ending word after it */
  function liveWord(bubble) {
    const tr = bubble ? traces.get(bubble) : null; if (!tr) return '';
    /* the ending is the ending from the moment it is known — js/atlas-console.js ends the stream (outcome) a
       moment before it calls done() */
    if (tr.done || ENDWORD[tr.how]) return ENDWORD[tr.how] ? ENDWORD[tr.how]() : '';
    return String(tr.liveWord || PHASE_WORD.think());
  }
  /* the mark element a row of this trace wears for a state — handed to the plan's step rows so a tick is one tick */
  function markEl(state) {
    const m = document.createElement('span');
    m.className = 'atl-trace-mark';
    m.innerHTML = MARK[state] || '';
    return m;
  }

  return { open, step, phase, plan, watch, done, live, devNote, workingResults, workingControls, stageHtml, setStage, setLive, wordFor, knownWordFor, detailFor, detail, say, sayText, unsay,
    outcome, traceEl, liveWord, markEl, endWord: (how) => (ENDWORD[how] ? ENDWORD[how]() : ''),
    /* ⚠ (#R744) phaseWord() EXISTS BECAUSE A CHECK NEEDS THE WORD, NOT THE MARKUP. #R723 ② asked
       「does any capability announce itself as thinking?」 by testing stageHtml('think') for the
       capability's word; the marker no longer carries text, so that question would now be answered
       「no」 by an empty string — true, vacuous, and blind to the defect it was written for. The
       word itself is what the check is about, so the word is what is offered. */
    phaseWord: (k) => (PHASE_WORD[k] || PHASE_WORD.think)(),
    categoryWords: () => Object.keys(CATEGORY_WORD), phaseWords: () => Object.keys(PHASE_WORD) };
}

/* ⚠ CSS IN QUOTED STRINGS ONLY (CONSTITUTION §2 — a back-tick here would blank the site).
   Concatenated into the panel's sheet by js/atlas-styles.js. */
export const ATLAS_PROGRESS_CSS =
  '#atlas-panel .atl-trace{margin:-3px 0 4px;padding:0;}'
  + '#atlas-panel .atl-trace-head{display:flex;align-items:center;gap:6px;width:100%;background:none;border:none;'
  + 'padding:3px 4px 3px 2px;margin:0;cursor:pointer;color:var(--text-muted);font:inherit;font-size:12px;font-weight:400;text-align:left;border-radius:7px;}'
  + '#atlas-panel .atl-trace-head:hover{background:var(--input-bg);}'
  + '#atlas-panel .atl-trace-chev{display:inline-flex;transition:transform .16s ease;}'
  + '#atlas-panel .atl-trace.open .atl-trace-chev{transform:rotate(90deg);}'
  + '#atlas-panel .atl-trace-sum .atl-trace-n{margin-left:8px;}'
  + '#atlas-panel .atl-trace-ms{margin-left:auto;font-variant-numeric:tabular-nums;font-weight:400;opacity:.8;}'
  /* ⚠ (#R744) THE HEAD'S WORD IS THE SHIMMER, AT THE HEAD'S OWN SIZE. js/atlas-styles.js gives
     .atl-stage 12.5px and a padding of its own for the place it used to stand in; here it is one
     word inside an 11.5px button, so it inherits the button's type and adds no box.
     ⚠ AND IT YIELDS THE LINE, NOT THE CLOCK: the elapsed total is a fixed handful of digits and the
     word is arbitrarily long, so it is the word that ellipsises when the panel is narrow. */
  + '#atlas-panel .atl-trace-sum{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}'
  + '#atlas-panel .atl-trace-head .atl-stage{font-size:inherit;font-weight:inherit;padding:0;}'
  + '#atlas-panel .atl-trace-livedet{margin-left:8px;opacity:.75;}'
  + '#atlas-panel .atl-trace-group .atl-trace-ops{display:none;margin:0 0 2px 18px;}'
  + '#atlas-panel .atl-trace-group>.group[role=button]{cursor:pointer;}'
  + '#atlas-panel .atl-trace-group.open .atl-trace-ops,#atlas-panel .atl-trace-group.has-subs .atl-trace-ops{display:block;}'
  + '#atlas-panel .atl-trace-group .atl-trace-ops .atl-trace-row{font-size:11.5px;}'
  + '#atlas-panel .atl-trace-dev{display:none;margin:2px 4px 4px 4px;padding-top:4px;border-top:1px solid var(--glass-border,rgba(128,128,128,0.2));font-size:11px;line-height:1.5;color:var(--text-muted);}'
  + '#atlas-panel .atl-trace.open .atl-trace-dev{display:block;}'
  + '#atlas-panel .atl-trace:not(.open) .atl-trace-plan{display:none;}'
  + '#atlas-panel .atl-trace-rows{display:none;padding:2px 4px 4px 4px;}'
  + '#atlas-panel .atl-trace.open .atl-trace-rows{display:block;}'
  + '#atlas-panel .atl-trace-results{margin-top:5px;}'
  + '#atlas-panel .atl-trace-detail{padding:2px 0;font-size:11.5px;color:var(--text-muted);}'
  + '#atlas-panel .atl-trace-detail summary{cursor:pointer;}'
  + '#atlas-panel .atl-trace-detail pre{max-height:12em;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;margin:4px 0;}'
  + '#atlas-panel .atl-trace-row{display:flex;align-items:baseline;gap:6px;padding:2px 0;font-size:12px;line-height:1.5;color:var(--text-muted);}'
  + '#atlas-panel .atl-trace-mark{flex:0 0 12px;display:inline-flex;align-items:center;justify-content:center;height:12px;position:relative;top:1px;}'
    /* (ui-feedback-nov17) 「完了のチェックのほうが、いま動いている行より目を引く」. A finished step is the
     calm part of the record: its tick is the system green pulled halfway to the theme's muted text, so
     it reads as green in both themes without out-shouting the one row that is still moving. */
  + '#atlas-panel .atl-trace-row.ok .atl-trace-mark{color:color-mix(in srgb,#30d158 52%,var(--text-muted));opacity:.85;}'
  + '#atlas-panel .atl-trace-row.miss .atl-trace-mark{opacity:.6;}'
  + '#atlas-panel .atl-trace-subs{margin:0 0 2px 18px;}'
  + '#atlas-panel .atl-trace-sub{font-size:11.5px;padding:1px 0;}'
  + '#atlas-panel .atl-trace-row.warn .atl-trace-mark{color:#ff9f0a;}'
  + '#atlas-panel .atl-trace-row.fail .atl-trace-mark,#atlas-panel .atl-trace-row.skip .atl-trace-mark{color:#ff453a;}'
  /* the in-flight row: a small ring, so 「which of these is happening now」 needs no reading */
  + '#atlas-panel .atl-trace-row.run .atl-trace-mark::before{content:"";width:9px;height:9px;border-radius:50%;'
  + 'border:2px solid currentColor;border-top-color:transparent;animation:atl-trace-spin .7s linear infinite;}'
  + '@keyframes atl-trace-spin{to{transform:rotate(360deg);}}'
    /* (ui-feedback-nov17) THE ROW THAT IS MOVING IS THE BRIGHTEST THING IN THE TRACE: full text colour, its
     content at 600 and its ring in the accent. Labels (「考え中」「次:」) and the clocks stay at 400 and
     the work itself at 500 — the three are told apart by WEIGHT, not by a darker grey. */
  + '#atlas-panel .atl-trace-row.run{color:var(--text-main);}'
  + '#atlas-panel .atl-trace-row.run .atl-trace-mark{color:var(--primary-color);}'
  + '#atlas-panel .atl-trace-word{flex:0 0 auto;white-space:nowrap;font-weight:400;}'
  + '#atlas-panel .atl-trace-det{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--text-main);font-weight:500;opacity:.8;}'
  + '#atlas-panel .atl-trace-row.run .atl-trace-det{font-weight:600;opacity:1;}'
  + '#atlas-panel .atl-trace-lbl{flex:0 0 auto;white-space:nowrap;font-weight:400;color:var(--text-muted);}'
  + '#atlas-panel .atl-trace-t{flex:0 0 auto;font-variant-numeric:tabular-nums;font-weight:400;opacity:.6;}'
  /* (atlas-progress-one) THE PLAN, INSIDE THE TRACE. Its head (goal and N/M) stays when the trace is
     folded — the one line a finished multi-step turn still has to say; its steps open with the rows and
     wear the rows' own marks (the same vocabulary: tick, ring, cross, spinner). */
  + '#atlas-panel .atl-trace-plan:empty{display:none;}'
  + '#atlas-panel .atl-trace-plan{margin:4px 0 8px;padding:8px 11px 6px;background:var(--input-bg);border:1px solid var(--glass-border,rgba(128,128,128,0.2));border-radius:12px;}'
  + '#atlas-panel .atl-plan-head{display:flex;align-items:baseline;gap:6px;font-size:12px;line-height:1.5;color:var(--text-main);}'
  + '#atlas-panel .atl-plan-goal{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600;}'
  + '#atlas-panel .atl-plan-count{flex:0 0 auto;font-variant-numeric:tabular-nums;font-weight:400;color:var(--text-muted);}'
  + '#atlas-panel .atl-plan.bad .atl-plan-count{color:#ff453a;}'
  + '#atlas-panel .atl-plan.warn .atl-plan-count{color:#ff9f0a;}'
  + '#atlas-panel .atl-plan-steps{list-style:none;margin:4px 0 0;padding:0;}'
  + '#atlas-panel .atl-trace:not(.open) .atl-plan-steps{display:none;}'
  + '#atlas-panel .atl-plan-step{border-radius:6px;}'
  + '#atlas-panel .atl-plan-step.cur{color:var(--text-main);}'
  + '#atlas-panel .atl-plan-step.can{cursor:pointer;}'
  + '#atlas-panel .atl-plan-step.can .atl-trace-word{text-decoration:underline;text-decoration-color:rgba(127,127,127,0.5);text-underline-offset:2px;}'
  + '#atlas-panel .atl-plan-step.can:hover,#atlas-panel .atl-plan-step.can:focus-visible{background:var(--input-bg);outline:none;}'
  + '#atlas-panel .atl-trace-row.pending .atl-trace-mark::before,#atlas-panel .atl-trace-row.noop .atl-trace-mark::before{content:"";width:7px;height:7px;border-radius:50%;border:1.4px solid currentColor;opacity:.55;}'
  + '#atlas-panel .atl-trace-row.noop .atl-trace-mark::before{border-style:dashed;}'
  + '@media (prefers-reduced-motion:reduce){#atlas-panel .atl-trace-row.run .atl-trace-mark::before{animation:none;}'
  + '#atlas-panel .atl-trace-chev{transition:none;}}';
