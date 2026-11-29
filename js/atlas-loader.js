/* ============================================================================
 *  IntMap · REACHING FOR ATLAS FETCHES ATLAS — window.IntMapAtlas   (#R224)
 * ----------------------------------------------------------------------------
 *  「モバイル版がまだ劇的に遅い。もっと爆速に。快適な使用が困難なレベル。ブラウザが落ちることもある。」
 *  (iPhone / iOS Safari, confirmed with the reader.)
 *
 *  ══ WHY THIS FILE EXISTS ════════════════════════════════════════════════════════════════════════
 *  js/atlas-console.js is the single largest file in the boot bundle — 658 kB of a 3.67 MB main chunk
 *  (#R218's measurement) — and js/app-body.js mounted it eagerly on every session, including the many
 *  that never open the panel. It is the ninth on-demand module now (js/lazy-modules.js).
 *
 *  ⚠ THE DANGER WAS NEVER THE DOWNLOAD, IT IS THE ELEVEN OTHER FILES THAT CALL `window.IntMapConsole`.
 *  Atlas is this app's control plane (STANDING: 全機能はAtlasから操作できること), so the Countries
 *  panel's AI brief, the map's right-click «Ask Atlas», the Tools panel, ⌘K, the keyboard 'a', the
 *  sidebar tab, the workspace window and the `atlas.*` OS commands all reach for it — and every one of
 *  them was written as `window.IntMapConsole && …`, which against a lazy kernel means "silently do
 *  nothing" rather than "open Atlas". So they do not test for the global any more: they come through
 *  here, and this fetches the kernel and then makes the call.
 *
 *  ⚠ A `close`-SHAPED CALL MUST NOT FETCH. The flight simulator closes Atlas when it takes over, and
 *  downloading 658 kB in order to close a panel that was never opened is the same defect pointed the
 *  other way — those call sites keep their plain `window.IntMapConsole &&` guard, deliberately.
 *  ⚠ `hint()` is for a hover or a press: it starts the fetch before the click resolves, so the panel
 *  opens as immediately as it did when it was in the bundle.
 *
 *  ⚠ IT IS ITS OWN FILE BECAUSE js/app-body.js HAS A LINE CEILING (tests/shell-app-body-modules-checks.test.mjs #R200 ⑤, 4,400) whose
 *  whole point is that a new subject goes to a new file (#R199/#R200). This is a new subject.
 * ==========================================================================*/
import { IntMapGeoEngine } from './geo-engine.js';
window.IntMapAtlas = (function () {
  'use strict';
  let firstOpenAt = null, inputMeasured = false;
  function timeFirstPress(button) {
    let pressed = null;
    button.addEventListener('pointerdown', () => { pressed = performance.now(); }, { passive: true });
    button.addEventListener('pointercancel', () => { pressed = null; }, { passive: true });
    button.addEventListener('click', event => {
      if (!inputMeasured && event.isTrusted) firstOpenAt = pressed ?? performance.now();
      pressed = null;
    }, { capture: true });
  }
  function observeInput() {
    if (firstOpenAt == null || inputMeasured || typeof requestAnimationFrame !== 'function') return;
    requestAnimationFrame(() => {
      const input = document.querySelector('#atlas-panel .atl-in');
      if (!input || input.disabled || input.readOnly || !input.getClientRects().length) { firstOpenAt = null; return; }
      if (!inputMeasured && firstOpenAt != null) {
        try { performance.measure('atlas.open_to_input', { start: firstOpenAt, end: performance.now() }); }
        catch (_) { /* Older browsers can still open the panel. */ }
        inputMeasured = true;
      }
    });
  }
  function need() {
    try { return window.IntMapLazy.need('atlasConsole').then(function () { return window.IntMapConsole || null; }); }
    catch (_) { return Promise.resolve(window.IntMapConsole || null); }
  }
  return {
    /* has the kernel already arrived? For callers that only want to know, and must not cause a fetch. */
    loaded: function () { return !!window.IntMapConsole; },
    ensure: need,
    hint: function () { try { if (!window.IntMapConsole) window.IntMapLazy.hint('atlasConsole'); } catch (_) { } },
    /* call a method on the kernel, fetching it first. Resolves to the method's return value, or null
       when the kernel could not be had — the same "nothing happened" the old guards gave, except that
       now it only happens when the download genuinely failed. */
    call: function (fn) {
      const a = Array.prototype.slice.call(arguments, 1);
      /* ⚠ SYNCHRONOUS WHEN THE KERNEL IS ALREADY HERE. `need().then(…)` always defers by at least a
         microtask, and that is a behaviour change nobody asked for: the sidebar's Atlas tab used to
         mount inside the click, and with an unconditional promise it mounted one turn later — so
         anything reading `#atlas-panel .atl-chat` straight after the click found nothing (measured:
         tests/r145.spec.js ⑦ went red in CI on exactly that). Deferring is the price of FETCHING;
         once the kernel is loaded there is nothing to wait for. Still returns a promise, so the two
         paths look the same to a caller that awaits. */
      const opening = fn === 'mountTab' || fn === 'open' || fn === 'toggle';
      // Only a reader's press starts this clock; restoring a tab at boot can mount it too.
      const now = window.IntMapConsole;
      if (now) {
        try { return Promise.resolve(typeof now[fn] === 'function' ? now[fn].apply(now, a) : null); }
        catch (_) { return Promise.resolve(null); }
        finally { if (opening) observeInput(); }
      }
      return need().then(function (C) {
        try { return (C && typeof C[fn] === 'function') ? C[fn].apply(C, a) : null; } catch (_) { return null; }
        finally { if (opening) observeInput(); }
      });
    },
    /* The entry points js/app-body.js used to wire inline, moved here with the subject. Called once,
       from the same point in the boot the kernel used to be mounted at.
       ⚠ THE TAB IS PREFETCHED ON `pointerdown`, NOT ON `click`. A tap resolves its click a good
       100–200 ms after the finger lands, and on a phone that head start is the difference between
       "Atlas opens" and "Atlas opens after a pause" — the download that used to happen at boot now
       happens during the gesture that asks for it. */
    wire: function () {
      const A = window.IntMapAtlas;
      try {
        const ab = document.getElementById('btn-atlas');
        if (ab) { ab.onclick = function () { A.call('toggle'); };
          timeFirstPress(ab);
          ab.addEventListener('pointerenter', A.hint, { passive: true }); }
      } catch (_) { }
      /* (ux-next) Ctrl/⌘+K is the command palette now (js/keyboard-shortcuts.js → js/command-palette.js): ONE entrance to
         every action, layer, place, company, example map — and Atlas, which is its last row and what Ctrl/⌘+K does again
         inside it. The single key «A» still opens Atlas directly. It was #R42's «Ctrl/⌘+K opens Atlas» here. */
      try {
        const cb = document.getElementById('btn-community');
        if (cb) { timeFirstPress(cb); cb.addEventListener('pointerdown', A.hint, { passive: true });
          cb.addEventListener('pointerenter', A.hint, { passive: true }); }
      } catch (_) { }
      /* ══ ⚠ AND ON A DESKTOP IT IS WARMED LONG AFTER BOOT, ON PURPOSE ══════════════════════════
         The instruction this round answers is about a PHONE (「モバイル版がまだ劇的に遅い…ブラウザが
         落ちることもある」, iPhone / iOS Safari), and a phone is where 658 kB of parse and the heap it
         leaves behind actually cost something — iOS Safari kills a tab on memory, not on bytes. A
         desktop was never the complaint, Atlas is the most-used panel there, and making the first
         ⌘K wait for a download would be trading one regression for another. So: phones and
         Save-Data sessions download it only when the reader reaches for it; a desktop warms it once
         the app is fully interactive and the browser says it is idle.
         ⚠ The boot path is clear on EVERY device either way — this cannot run before `idle`. */
      try {
        /* ⚠ THE UA, NOT THE WIDTH — Architecture.md §9's own rule, and this round is why it is worth
           restating: "how much RAM does this device have" is a UA question, "how wide is the layout"
           is a width question, and a warm-up is about RAM. Measured while writing this: a hidden
           browser pane reports `innerWidth: 0`, which a width test calls a phone. A narrow desktop
           window is not a phone either — the RAM is the same RAM. */
        const phone = /Mobi|Android|iPhone|iPad/.test(navigator.userAgent);
        let save = false;
        try { const c = navigator.connection; save = !!(c && (c.saveData === true || /(^|-)2g$/.test(c.effectiveType || ''))); } catch (_) { }
        /* ⚠ (share-embed-distribution) …AND NOT IN AN EMBED. An embed (?embed=1, js/embed-mode.js) is a
           read-only frame on somebody else's page with no Atlas panel in it, so the 658 kB warm-up would
           be downloaded and parsed for nothing in every frame, on every page that carries one. A reader
           who wants Atlas follows 「Open in IntMap」, which is the app and warms it as above.
           The question is js/ui-device.js `embedded()` — the one answer every start-up path reads. */
        const embed = window.IntMapDevice.embedded();
        if (!phone && !save && !embed) {
          /* ⚠ A PLAIN TIMER, NOT `requestIdleCallback`. An idle callback on a page whose main thread
             never goes quiet fires only at its timeout, and stacking that on top of the map's own
             `idle` made the warm-up arrive tens of seconds late (measured: three browser specs timed
             out at 45 s waiting for a global that was still queued). What the boot path needs is that
             this cannot run BEFORE first paint; four seconds after the modules land is long past it,
             and the map's own idle brings it forward when the map settles sooner. */
          try { IntMapGeoEngine.events.once('idle', () => setTimeout(A.hint, 1200)); } catch (_) { }
          setTimeout(A.hint, 4000);
        }
      } catch (_) { }
    },
  };
})();
