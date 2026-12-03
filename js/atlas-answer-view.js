/* ============================================================================
 *  IntMap · Atlas — THE VIEW AN ANSWER WAS DRAWN IN  (#R543)
 * ----------------------------------------------------------------------------
 *  window.IntMapAnswerView — put the map back the way it was when a particular reply drew it.
 *
 *  ══ WHAT WAS ALREADY THERE, AND WHAT WAS NOT ══════════════════════════════════════════════════
 *  #R118/#R122/#R125 already give every Atlas reply its own overlay snapshot and a chip that paints
 *  it again, with independent coexistence and clone layers. So «show me that answer's shapes again»
 *  has worked for a long time. What the snapshot never carried is the VIEW those shapes were drawn
 *  in — where the camera was, what the clock was set to, which layers were on, which basemap and
 *  projection. Turning the chip back on therefore repainted the geometry over WHEREVER the reader
 *  had since moved to, and — this is the part that matters for this app — over WHATEVER YEAR the
 *  clock had since been moved to. IntMap's subject is largely historical: a reply about 1950 whose
 *  shapes are repainted over a 2026 basemap is not that reply's map, it is a different claim.
 *
 *  ⚠ SO THIS IS NOT A SECOND MECHANISM. The capture is one more field on the same bubble the
 *  overlay snapshot already hangs from (js/atlas-console.js), and it is `IntMapAtlasState.snapshot`
 *  — the state observer that has read camera, time and activeLayers since #R397 — rather than a
 *  private reader that could drift from it. This file is only the half that observer never had: an
 *  applier.
 *
 *  ══ ⚠⚠ ADDITIVE ON LAYERS, EXACT ON EVERYTHING ELSE ═══════════════════════════════════════════
 *  Camera, clock, basemap and projection are restored exactly: they are single-valued, the reader
 *  asked for this, and every one of them is reversible by the same controls that set them.
 *  LAYERS ARE TURNED ON AND NEVER OFF. Switching off a layer the reader enabled after that answer
 *  is destroying work they did, to reach a state they did not ask to be returned to in that
 *  respect — and unlike the camera, nothing on screen tells them it happened or how to undo it.
 *  `apply()` therefore reports what it turned on AND what is on that the answer did not have, so
 *  the caller can say so rather than pretend the view is identical.
 *
 *  ⚠ AND IT NEVER CLAIMS MORE THAN IT DID. Every step is reported in `applied` or `skipped` with a
 *  reason; a renderer that is not loaded, a clock that is not present and a layer whose checkbox no
 *  longer exists are all `skipped`, not silent successes.
 *
 *  ══ ⚠ WHY THIS FILE EXPORTS NOTHING ═══════════════════════════════════════════════════════════
 *  A lazily-loaded module registers its factory on `window.IntMapModules` and exports no name, the
 *  way js/atlas-query.js does. The alternative fails a real invariant rather than a style rule:
 *  tests/layer-boot-graph-checks.test.mjs #R175 ③ requires every `export` in js/ to be imported BY NAME by some other js/ module, and
 *  the only file that could do that here is js/atlas-console.js — whose static import would fold
 *  this whole module back into its chunk, which is the 4,901-byte ceiling this round went out of
 *  its way to stay under. So the door is the registration, and a node check reaches the factory
 *  through `window.IntMapModules` after setting `globalThis.window` — which is also how it proves
 *  the module EVALUATES rather than merely parses (#R505).
 * ==========================================================================*/

import { MapState, viewOf } from './map-state.js';

export function atlasAnswerView(HOST, CTX) {
  CTX = CTX || {};
  const G = (n) => { try { return window[n]; } catch (_) { return null; } };
  const GE = CTX.GE || (() => G('IntMapGeoEngine'));
  const TIME = () => (CTX.time || G('IntMapTime'));
  const OS = () => (CTX.os || G('IntMapOS'));
  const DOC = () => (CTX.doc || (typeof document !== 'undefined' ? document : null));

  const node = (id) => DOC()?.getElementById(id);
  const active = (id) => node(id)?.classList.contains('active');
  const base = () => (MapState.owns('base') ? MapState.read('base') : HOST?.mapType) ??
    (active('btn-view-sat') ? 'sat' : active('btn-view-map') ? 'map' : undefined);
  const baseMatches = (want) => {
    if (base() !== want) return false;
    const engine = GE();
    if (engine?.render?.available?.() === false) return false;
    const layers = engine?.layers;
    return !layers?.has?.('layer-sat') || (layers.getLayout('layer-sat', 'visibility') === 'visible') === (want === 'sat');
  };
  const terrain = () => {
    const engine = GE();
    if (engine?.render?.available?.() && engine.scene?.getTerrain) return !!engine.scene.getTerrain();
    return (MapState.owns('terrain') ? MapState.read('terrain') : HOST?.terrain3D) ?? active('btn-view-3d');
  };
  const projection = () => {
    const rendered = GE()?.camera?.getProjection?.()?.type;
    if (rendered === 'mercator' || rendered === 'flat') return 'flat';
    if (rendered === 'globe') return 'globe';
    return HOST?.proj ?? (active('btn-view-flat') ? 'flat' : active('btn-view-globe') ? 'globe' : undefined);
  };
  async function command(id, params) {
    try {
      const result = await OS()?.exec(id, { source: 'restore', params });
      return result !== false && result?.ok !== false;
    } catch (_) { return false; }
  }

  /* ── what an answer's view snapshot is: exactly the three sections the state observer already
        provides. Kept as a named list so the capture site and this file cannot drift apart. ───── */
  const SECTIONS = ['camera', 'time', 'activeLayers'];

  async function apply(snap, opts = {}) {
    const applied = [], skipped = [];
    const note = (list, what, why) => list.push(why ? (what + ': ' + why) : what);
    if (!snap || typeof snap !== 'object') return { ok: false, applied, skipped: ['no snapshot'] };
    let requested = 0;
    const verify = async (what, same, run) => {
      requested++;
      try {
        if (same()) return;
        if (await run() !== false && same()) { note(applied, what); return; }
      } catch (_) { /* The requested state will be reported as unresolved. */ }
      note(skipped, what, 'state not observed');
    };

    /* 1) BASEMAP and PROJECTION first — both restyle the map, and doing them after the camera move
          would make the fly land and then flicker. */
    const cam = snap.camera || null;
    if (cam && cam.base) {
      const want = cam.base === 'satellite' ? 'sat' : cam.base;
      await verify('basemap', () => baseMatches(want), async () => {
        if (!await command('view.base.' + want)) return false;
        if (!baseMatches(want)) await HOST?.aiWaitMapIdle?.(5000);
      });
    }
    if (cam && cam.projection) {
      const want = cam.projection;
      const wantTerrain = want === '3d-terrain';
      const wantProjection = wantTerrain ? cam.mapProjection : want;
      if (wantProjection) await verify('projection', () => projection() === wantProjection, () => command('view.proj.' + wantProjection));
      await verify('terrain', () => (terrain() === true) === wantTerrain, () => command('view.terrain.set', { on: wantTerrain }));
    }

    /* 2) THE CLOCK. For this app this is the half that makes the restoration mean anything: the
          shapes of 1950 over the basemap of 2026 are not the answer's map. */
    const T = TIME(), t = snap.time || null;
    if (t) {
      const instant = Date.parse(t.instant || t.travelDate || '');
      await verify('time', () => t.live ? T?.isLive?.() === true : T?.isLive?.() === false && +T?.get?.() === instant, () => {
        if (t.live) return T?.setNow?.({ source: 'restore' });
        if (Number.isFinite(instant)) return T?.set?.(new Date(instant), { source: 'restore', allowFuture: true });
        return false;
      });
    }

    /* 3) LAYERS — ON only. See the header: switching one off destroys work the reader did after
          this answer, silently and with nothing on screen saying it happened. */
    const wantIds = new Set();
    for (const layer of Array.isArray(snap.activeLayers) ? snap.activeLayers : []) {
      const id = layer?.id;
      if (!id || wantIds.has(id)) continue;
      wantIds.add(id);
      await verify('layer ' + id, () => node(id)?.checked === true &&
        (layer.painted === false || G('IntMapLayerAudit')?.check?.(id) !== false), async () => {
        const cb = node(id);
        if (!cb) return false;
        if (!cb.checked) {
          cb.__imRestored = 1;
          try { if (!await command('layer.on', { id })) return false; }
          finally { delete cb.__imRestored; }
        }
        if (G('IntMapLayerAudit')?.check?.(id) === false) await HOST?.aiWaitMapIdle?.(2500);
      });
    }

    /* what is on now that this answer did not have — reported, never switched off */
    const extra = [];
    try {
      const d = DOC();
      if (d) Array.prototype.forEach.call(d.querySelectorAll('#layer-dropdown input[type=checkbox]'), (cb) => {
        if (cb.checked && !wantIds.has(cb.id)) extra.push(cb.id);
      });
    } catch (_) { /* the panel is not open; nothing to report */ }

    /* 4) THE CAMERA last, so the flight lands on the map the steps above have finished building. */
    if (cam && [cam.lat, cam.lng, cam.zoom].every(Number.isFinite)) {
      const target = { center: [cam.lng, cam.lat], zoom: cam.zoom, bearing: +cam.bearing || 0, pitch: +cam.pitch || 0 };
      const closeAngle = (a, b, tolerance) => Math.abs((((a - b) % 360) + 540) % 360 - 180) < tolerance;
      await verify('camera', () => {
        const view = viewOf(GE(), HOST);
        return view && closeAngle(view.lng, cam.lng, 1e-5) && Math.abs(view.lat - cam.lat) < 1e-5 &&
          Math.abs(view.zoom - target.zoom) < 1e-3 && closeAngle(view.bearing, target.bearing, 1e-2) &&
          Math.abs(view.pitch - target.pitch) < 1e-2;
      }, async () => {
        const camera = GE()?.camera;
        if (opts.duration !== 0 && camera?.flyTo && HOST?.aiWaitMapIdle) {
          camera.flyTo({ ...target, duration: opts.duration ?? 900 });
          await HOST.aiWaitMapIdle(2500);
        } else camera?.jumpTo?.(target);
      });
    }

    return { ok: requested > 0 && skipped.length === 0, applied, skipped, extraLayers: extra };
  }

  return { apply, SECTIONS };
}
