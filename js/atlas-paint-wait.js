/* ============================================================================
 *  Atlas · «can it be drawn yet» — ONE wait for every painter
 * ----------------------------------------------------------------------------
 *  Highlight, polygons, lines, pins and factions each tried once and then polled in
 *  600–700 ms steps (up to 6–8 times) — twelve copies of the same judgement. A map that
 *  became drawable 50 ms after the first try still cost a whole step. The engine already
 *  answers the question (`GE().whenCanDraw()`, js/geo-engine.js: resolves the moment the style
 *  can take a source, on the style's own events); this module only asks it.
 *
 *  `paint()` returns truthy when it drew. It is called at once; if that did not draw, the engine
 *  is awaited and `paint()` is called again; with `{data:true}` (highlight needs the country
 *  table) a still-false answer waits for `ensureData()` and tries once more.
 *
 *  The fence is the one number. The loops it replaces waited at most 8 x 700 = 5.6 s, and
 *  `whenCanDraw` never answers in a tab with no animation frames (it says so itself), so without
 *  a fence the honest «map still loading» reply would never be given. It stops a map that will
 *  not become ready; it is not a step anyone waits out.
 * ==========================================================================*/
export const DRAW_FENCE_MS = 6000;

export function makePaintWhenDrawable({ whenCanDraw, ensureData, fenceMs = DRAW_FENCE_MS, setTimer = setTimeout }) {
  return async function paintWhenDrawable(paint, o) {
    let ok = !!paint();
    if (ok) return true;
    let timer = null;
    try {
      await Promise.race([Promise.resolve().then(whenCanDraw), new Promise((r) => { timer = setTimer(r, fenceMs); })]);
    } catch (_) { /* the paint below says whether it worked */ }
    if (timer != null) { try { clearTimeout(timer); } catch (_) { /* a stub timer */ } }
    ok = !!paint();
    if (ok || !(o && o.data)) return ok;
    try { await ensureData(); } catch (_) { /* the paint below says whether it worked */ }
    return !!paint();
  };
}
