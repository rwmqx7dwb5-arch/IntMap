/* ============================================================================
 *  IntMap · ATLAS — the reply a capability's `run` hands back: R(ok, html, extra)   (atlas-result-module)
 * ----------------------------------------------------------------------------
 *  Every capability ends `return R(ok, html, extra)`. js/atlas-results.js `fromLegacy` turns that into
 *  the structured result (status from what was observed, never from `ok` alone); `html` rides along as
 *  the fragment the reply pane shows.
 *
 *  ⚠ WHY IT IS A MODULE AND NOT `K.R`. R, note and warn used to be closures of js/atlas-console.js handed to
 *  each capability as `K.R` / `K.note` / `K.warn`. A call through an object handed in cannot be followed to
 *  one function (scripts/output-taint.mjs: «a call through an object handed in (HOST.N, K.N) cannot be
 *  resolved»), so nothing could judge what the 1,100 calls put into the reply. Imported, every call names
 *  THIS module's function — the step scripts/output-taint.mjs needs to judge each call's `html` where it is
 *  written. No state, no dependency but the icon set: the Atlas kernel, the capability modules and the
 *  panels that answer for Atlas (js/world-flows.js …) all import the same functions.
 * ==========================================================================*/
import './safe-html.js';
import { icon } from './icons.js';   /* (icon-system) the one icon set */

/** R(ok, html, extra) -> { ok, html, ...extra } — `extra` e.g. { meta, exec, objectIds } (#R119: a creating action exposes what it made) */
export function R(ok, html, extra) {
  const result = Object.assign({ ok: !!ok, html: '' }, extra || null);
  result.html = html && String(html) ? globalThis.IntMapSafe.trusted(html) : '';
  return result;
}

/* ── the one marker a tool's SENTENCE carries (js/atlas-turn-results.js `forReader` says why; `proseSplit` there reads it) ──
   A comment pair, not a class: it survives any HTML a caller builds around it, it renders nothing, and it is split with no
   DOM — so the node checks run the same code the browser does. */
const P_OPEN = '<!--atl:p-->', P_CLOSE = '<!--/atl:p-->';
export function proseMark(h) { return P_OPEN + h + P_CLOSE; }

/* The two sentences a capability writes. Imported for the same reason R is: handed in as `K.note` / `K.warn`, a call could
   not be followed to these bodies, and the gate counted every `warn(esc(…))` as unjudged.
   note — (atlas-answer-surface) a SENTENCE a tool wrote, marked so the reply can leave it to Atlas's own words once those exist.
   warn — (#R43) a failure, VISIBLE: an attention colour, and (icon-system) it draws its own mark — the ⚠ every caller used to
   spell at the front of its message. */
export function note(s) { return globalThis.IntMapSafe.trusted(proseMark('<div style="font-size:11.5px;color:var(--text-muted);margin:3px 0;">' + s + '</div>')); }
export function warn(s) { return globalThis.IntMapSafe.trusted(proseMark('<div style="font-size:11.5px;color:#ff9f0a;margin:3px 0;font-weight:600;">' + icon('warning') + ' ' + s + '</div>')); }
