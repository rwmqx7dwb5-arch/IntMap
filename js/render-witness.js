/* ============================================================================
 *  IntMap · DID IT REACH THE SCREEN?  (render.witness)
 * ----------------------------------------------------------------------------
 *  `render.drawn()` (js/geo-engine.js) answers 「is it in the renderer」: the source exists, holds
 *  features, and a layer reading it is not `visibility:none`. That is necessary and not sufficient —
 *  a surface in exactly that state is still invisible when
 *      · every reader's opacity is 0,
 *      · the camera is outside every reader's minzoom/maxzoom,
 *      · its features lie outside the viewport,
 *      · the renderer raised an error for its source or layer (a tile or paint that failed),
 *  and Atlas used to say 「描きました」 in all five. This file asks the renderer — the thing that
 *  painted — about each, and, when asked, compares the frame with and without the surface.
 *  A frame with changed pixels confirms visibility. Identical frames leave visibility unconfirmed:
 *  the renderer may still be loading a source, or the surface may blend into its background.
 *  ⚠ OPACITY, NOT VISIBILITY. Measured in a real MapLibre (2026-11-24): a layer set `visibility:none` builds no
 *  buckets, so showing it again re-parses its tiles in a worker — the "on" frame after the toggle was still the
 *  "off" picture and the surface read as covered when it was plainly on screen. A paint property is applied in the
 *  same render, so the two frames really are one change apart — but MapLibre FADES a paint change over
 *  `<prop>-transition` (300 ms by default), so a render straight after it still draws the old opacity (measured: the
 *  "off" frame was pixel-identical to the "on" one). The transition is set to 0 first and put back after.
 *
 *  ⚠ A WITNESS MAY ONLY WEAKEN A CLAIM WITH SOMETHING IT OBSERVED (.agents/rules/one-pass-or-a-reason.md §5).
 *  `unconfirmed` is 「could not tell」 (no frame came, a hidden tab, an expression-valued opacity, an
 *  engine without the member) and is never reported as a failure. `not_seen` carries the observed
 *  reason. Only members BOTH adapters implement are read (getStyle, getPaint, sourceData, getBounds,
 *  getZoom, project, queryRenderedFeatures, redraw, setVisible), so MapLibre and Cesium answer the same.
 *
 *  ⚠ NO IMPORTS, NO GLOBALS. Everything arrives in `deps`; geo-engine imports this on demand (it is a
 *  lazy chunk — nothing at start-up pays for it) and tests/atlas-visible-features-checks.test.mjs runs it
 *  against fake adapters in Node.
 * ==========================================================================*/

export function makeRenderWitness(deps) {
  deps = deps || {};
  /* the opacity paint properties each layer type is DRAWN with — a layer is transparent only when every
     one of them is 0 (a circle with opacity 0 and a stroke at 1 is still a ring on the screen) */
  const OPACITY = {
    fill: ['fill-opacity'], line: ['line-opacity'], circle: ['circle-opacity', 'circle-stroke-opacity'],
    symbol: ['icon-opacity', 'text-opacity'], raster: ['raster-opacity'], heatmap: ['heatmap-opacity'],
    'fill-extrusion': ['fill-extrusion-opacity'], hillshade: ['hillshade-exaggeration'],
  };
  const PIXEL_DELTA = 6;       /* 0..255 channel difference a point must change by to count as changed. Observed: antialiasing noise of an UNCHANGED re-render is 0 (same task, same state) — the margin is for 8-bit rounding of blended layers */

  function num(v) { return typeof v === 'number' && isFinite(v) ? v : null; }

  /* 0 → the property resolves to a literal zero; 1 → a literal above zero; null → an expression / unset-with-default
     (cannot tell without evaluating it — and not evaluating it is not a reason to report it invisible) */
  function opacityOf(a, layer) {
    const props = OPACITY[layer.type]; if (!props) return null;
    let anyPositive = false, anyUnknown = false;
    for (const p of props) {
      let v; try { v = a.getPaint(layer.id, p); } catch (_) { v = undefined; }
      if (v === undefined) { v = layer.paint ? layer.paint[p] : undefined; }
      if (v === undefined) { if (p === 'hillshade-exaggeration') { anyUnknown = true; continue; } anyPositive = true; continue; }   /* unset = the spec default, which is 1 for every opacity here */
      const n = num(v);
      if (n === null) { anyUnknown = true; continue; }
      if (n > 0) anyPositive = true;
    }
    if (anyPositive) return 1;
    return anyUnknown ? null : 0;
  }

  function zoomWindow(layer, z) {
    if (z === null) return null;
    const lo = num(layer.minzoom), hi = num(layer.maxzoom);
    if (lo !== null && z < lo) return false;
    if (hi !== null && z >= hi) return false;
    return true;
  }

  function extentOf(data, project) {
    let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
    const walk = c => {
      if (!Array.isArray(c)) return;
      if (Number.isFinite(c[0]) && Number.isFinite(c[1])) {
        const point=project ? project(c) : {x:c[0],y:c[1]};
        if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
        west=Math.min(west,point.x); east=Math.max(east,point.x);
        south=Math.min(south,point.y); north=Math.max(north,point.y);
      } else for (const part of c) walk(part);
    };
    const visit = g => {
      if (!g) return;
      if (g.type === 'GeometryCollection') (g.geometries || []).forEach(visit);
      else walk(g.coordinates);
    };
    if (data?.type === 'FeatureCollection') (data.features || []).forEach(f => visit(f?.geometry));
    else if (data?.type === 'Feature') visit(data.geometry);
    else visit(data);
    return Number.isFinite(west) ? { west, east, south, north } : null;
  }

  // One point query per source class. Tile fragments and repeated style layers are hits, not feature counts.
  function classify(a, features, bounds, hits, options, width, height, covered) {
    if (!Array.isArray(features)) return;
    const labelOf = f => f?.properties?.class ?? f?.properties?.name ?? f?.properties?.target;
    const classKey = f => f?.properties?.classId ?? f?.properties?.class ?? f?.properties?.target
      ?? (f?.properties?.author === 'atlas' ? f.properties.name : undefined);
    const groups = new Map(), samples = new Map();
    function sample(coords) {
      if (!Array.isArray(coords)) return;
      if (typeof coords[0] !== 'number') {
        for (const child of coords) { const pos = sample(child); if (pos) return pos; }
        return;
      }
      const point = a.project(coords);
      if (point && point.x >= 0 && point.y >= 0 && point.x < width && point.y < height &&
          !(covered && point.x >= covered.left && point.x < covered.right && point.y >= covered.top && point.y < covered.bottom)) return [point.x, point.y];
    }
    for (const feature of features) {
      const key = classKey(feature);
      if (key == null || key === '') continue;
      let group = groups.get(key);
      if (!group) {
        group = { id: key, name: labelOf(feature) ?? key, features: 0, geometryTypes: [], outsideViewport: 0, viewportHits: 0, representative: null };
        groups.set(key, group);
      }
      group.features++;
      const type = feature.geometry?.type;
      if (type && !group.geometryTypes.includes(type)) group.geometryTypes.push(type);
      if (intersectsView(extentOf(feature), bounds) === false) group.outsideViewport++;
      else if (!samples.has(key)) {
        const point = sample(feature.geometry?.coordinates);
        if (point) samples.set(key, { point, type });
      }
    }
    for (const hit of hits) { const group = groups.get(classKey(hit)); if (group) group.viewportHits++; }
    for (const [key, sample] of samples) {
      const group = groups.get(key), { point } = sample;
      const picked = a.queryRenderedFeatures(point, options);
      if (!Array.isArray(picked)) continue;
      const sameClass = picked.find(f => classKey(f) === key && (labelOf(f) ?? key) === group.name);
      const observed = sameClass ?? picked[0];
      const type = sameClass?.geometry?.type;
      const matched = !sameClass ? false : type && sample.type ? sample.type.replace(/^Multi/, '') === type.replace(/^Multi/, '') : null;
      group.representative = { point, matched, name: labelOf(observed) ?? null, geometryType: observed?.geometry?.type ?? null };
    }
    if (groups.size) return Array.from(groups.values());
  }

  function intersectsView(g, b) {
    // The bounding boxes can prove disjointness. A hit is only possible overlap.
    if (!g || !b) return null;
    const west = b.getWest(), east = b.getEast(), south = b.getSouth(), north = b.getNorth();
    if (![west, east, south, north].every(Number.isFinite)) return null;
    if (g.north < south || g.south > north) return false;
    const end = east < west ? east + 360 : east;
    const firstCopy = Math.ceil((west - g.east) / 360);
    return g.west + 360 * firstCopy <= end;
  }

  // A flat, ground-level GeoJSON layer cannot reach a viewport separated
  // from its geometry even after allowing for the stroke, blur and translation.
  // Keep the pixel check when the projection or paint cannot bound that reach.
  function bufferedViewport(a, readers, source, width, height, zoom) {
    if (!width || !height || zoom === null || a.id !== 'maplibre' ||
        a.getPitch?.() !== 0 || a.getTerrain?.() ||
        source?.type !== 'geojson' || source.cluster) return null;
    // An omitted MapLibre projection is Mercator. Null is the adapter's
    // signal that it could not read the projection.
    const projection = a.getProjection?.();
    if (projection !== undefined && projection?.type !== 'mercator' && a.globeness?.() !== 0) return null;
    const reach = paintReach(a, readers);
    if (reach === null) return null;
    // MapLibre simplifies and quantizes GeoJSON in tile coordinates. Allow its
    // tolerance plus a tile pixel for rounding, magnified by overzoom, and a
    // screen pixel for antialiasing. Defaults match the renderer's GeoJSON source.
    const pad = reach + 1 + ((source.tolerance ?? 0.375) + 1) * 2 ** Math.max(0, Math.ceil(zoom) - (source.maxzoom ?? 18));
    if (!Number.isFinite(pad)) return null;
    const corners = [[-pad, -pad], [width + pad, -pad], [-pad, height + pad], [width + pad, height + pad]]
      .map(point => a.unproject?.(point));
    if (!corners.every(p => p && Number.isFinite(p.lng) && Number.isFinite(p.lat))) return null;
    const lon = corners.map(p => p.lng), lat = corners.map(p => p.lat);
    return { getWest:()=>Math.min(...lon), getEast:()=>Math.max(...lon), getSouth:()=>Math.min(...lat), getNorth:()=>Math.max(...lat) };
  }

  function paintReach(a, readers) {
    let reach = 0;
    for (const l of readers) {
      const paint = (p, fallback) => a.getPaint(l.id, l.type + '-' + p) ?? fallback;
      const shift = paint('translate', [0, 0]);
      if (!Array.isArray(shift) || shift.length !== 2 || !shift.every(Number.isFinite)) return null;
      let size = 0;
      if (l.type === 'line') {
        const width = paint('width', 1), gap = paint('gap-width', 0);
        const offset = paint('offset', 0), blur = paint('blur', 0);
        const join = Math.max(2, a.getLayout?.(l.id, 'line-miter-limit') ?? 2,
          a.getLayout?.(l.id, 'line-round-limit') ?? 1.05);
        if (![width, gap, offset, blur, join].every(Number.isFinite)) return null;
        size = (Math.abs(width) + Math.abs(gap) + Math.abs(offset)) * join + Math.abs(blur);
      } else if (l.type === 'circle') {
        const radius = paint('radius', 5), stroke = paint('stroke-width', 0), blur = paint('blur', 0);
        if (![radius, stroke, blur].every(Number.isFinite)) return null;
        size = (Math.abs(radius) + Math.abs(stroke)) * (1 + Math.abs(blur));
      } else if (l.type !== 'fill') return null;
      reach = Math.max(reach, size + Math.hypot(...shift));
    }
    return reach;
  }

  const objectId = feature => feature?.properties?.id ?? feature?.id;

  // Bounds in backing pixels. A nearby feature that could also account for
  // a changed pixel prevents that pixel from certifying either identity.
  function featureBoxes(a, hits, readers, canvas) {
    const sx=canvas.width/(canvas.clientWidth || canvas.width);
    const sy=canvas.height/(canvas.clientHeight || canvas.height);
    const reach=paintReach(a,readers);
    if (reach===null || (a.id==='maplibre' && (a.getPitch?.() || a.getTerrain?.() || a.globeness?.()>0))) return [];
    // The extra map pixels cover tile-coordinate quantization and antialiasing.
    const pad=reach+3;
    const boxes=[];
    for (const hit of hits) {
      const b=extentOf(hit.geometry,c=>a.project(c));
      if (!b) return [];
      const box={id:objectId(hit) ?? Symbol(), left:Math.max(0,Math.floor((b.west-pad)*sx)),
        right:Math.min(canvas.width,Math.ceil((b.east+pad)*sx)), top:Math.max(0,Math.floor((b.south-pad)*sy)),
        bottom:Math.min(canvas.height,Math.ceil((b.north+pad)*sy))};
      if (box.left>=box.right || box.top>=box.bottom) return [];
      boxes.push(box);
    }
    return boxes;
  }

  // Bound the readback arrays even when a cloud, polygon or raster spans the
  // viewport. Local tests allocate only the portions of these tiles they touch.
  const TILE=256;
  function pixelRegions(boxes) {
    const tiles=new Map();
    for (const box of boxes) {
      for (let y=Math.floor(box.top/TILE)*TILE;y<box.bottom;y+=TILE) {
        for (let x=Math.floor(box.left/TILE)*TILE;x<box.right;x+=TILE) {
          const key=x+':'+y, prior=tiles.get(key);
          const left=Math.max(x,box.left), top=Math.max(y,box.top), right=Math.min(x+TILE,box.right), bottom=Math.min(y+TILE,box.bottom);
          if (prior) {
            prior.left=Math.min(left,prior.left); prior.top=Math.min(top,prior.top);
            prior.right=Math.max(right,prior.right); prior.bottom=Math.max(bottom,prior.bottom);
            prior.boxes.push(box);
          } else tiles.set(key,{left,top,right,bottom,boxes:[box]});
        }
      }
    }
    return [...tiles.values()];
  }

  function compareFrames(a, readers, covered, hits, requested, isolate) {
    const seen=new Set();
    if (typeof a.redraw !== 'function' || !deps.makeCanvas || (!isolate && typeof a.setPaint !== 'function')) return { ran: false, seen, changed:0, looked:0, peakReadBytes:0 };
    const props = []; readers.forEach(l => (OPACITY[l.type] || []).forEach(p => { if (p !== 'hillshade-exaggeration') props.push([l.id, p]); }));
    if (!props.length && !isolate) return { ran: false, seen, changed:0, looked:0, peakReadBytes:0 };
    const canvas=a.getCanvas(), w=canvas.width, h=canvas.height;
    if (!w || !h) return { ran: false, seen, changed:0, looked:0, peakReadBytes:0 };
    const targets=new Set(requested);
    const boxes=isolate ? [] : featureBoxes(a,hits,readers,canvas);
    const was=!isolate && props.map(([id,p])=>a.getPaint(id,p));
    const transitions=!isolate && props.map(([id,p])=>a.getPaint(id,p+'-transition'));
    const sx=w/(canvas.clientWidth || w), sy=h/(canvas.clientHeight || h);
    const blocked=(x,y)=>covered && (x+.5)/sx>=covered.left && (x+.5)/sx<covered.right && (y+.5)/sy>=covered.top && (y+.5)/sy<covered.bottom;
    const inside=(b,x,y)=>x>=b.left && x<b.right && y>=b.top && y<b.bottom;
    let changed=0, coveredChanged=0, looked=0, peakReadBytes=0;
    const context=c=>c.getContext('2d',{willReadFrequently:true});
    const differs=(before,after,i)=>Math.abs(before[i]-after[i])>=PIXEL_DELTA ||
      Math.abs(before[i+1]-after[i+1])>=PIXEL_DELTA || Math.abs(before[i+2]-after[i+2])>=PIXEL_DELTA ||
      Math.abs(before[i+3]-after[i+3])>=PIXEL_DELTA;
    function compare(bounds, identify, full=false) {
      const regions=full?[]:pixelRegions(bounds);
      let rows;
      if (full) {
        // Read whole rows in bands until the surface is seen. Paired RGBA arrays stay within 4 MiB at 4K.
        const bandPixels=isolate ? Math.floor(4194304/12) : 524288;
        rows=Math.max(1,Math.floor(bandPixels/w));
        for (let top=0;top<h;top+=rows) regions.push({left:0,top,right:w,bottom:Math.min(h,top+rows)});
      }
      // Only the first frame needs a retained snapshot. Once opacity is zero,
      // read bands straight from the live second frame through one scratch canvas.
      const scratch=deps.makeCanvas(full?w:Math.min(TILE,w),full?Math.min(rows,h):Math.min(TILE,h));
      const beforeFrame=full?deps.makeCanvas(w,h):null;
      let restore, checkBand;
      try {
        const off=context(scratch), on=beforeFrame && context(beforeFrame);
        if (on) on.drawImage(canvas,0,0,w,h,0,0,w,h);
        else for (const tile of regions) {
          const width=tile.right-tile.left, height=tile.bottom-tile.top;
          tile.canvas=deps.makeCanvas(width,height);
          tile.on=context(tile.canvas);
          tile.on.drawImage(canvas,tile.left,tile.top,width,height,0,0,width,height);
        }
        if (isolate) restore=isolate();
        else props.forEach(([id,p])=>{ a.setPaint(id,p+'-transition',{duration:0,delay:0}); a.setPaint(id,p,0); });
        a.redraw();
        for (const tile of regions) {
          const width=tile.right-tile.left, height=tile.bottom-tile.top;
          off.clearRect(0,0,width,height);
          off.drawImage(canvas,tile.left,tile.top,width,height,0,0,width,height);
          const x0=full?tile.left:0, y0=full?tile.top:0;
          const before=(on||tile.on).getImageData(x0,y0,width,height).data;
          const after=off.getImageData(0,0,width,height).data;
          peakReadBytes=Math.max(peakReadBytes,before.byteLength+after.byteLength);
          if (full && !covered) {
            looked+=width*height;
            for (let i=0;i<before.length;i+=4) if (differs(before,after,i)) changed++;
            if (changed) {
              if (isolate) checkBand={ tile, width, height, before, after };
              break;
            }
            continue;
          }
          const priorCovered=coveredChanged;
          for (let row=0;row<height;row++) for (let col=0;col<width;col++) {
            const x=tile.left+col, y=tile.top+row;
            const i=(row*width+col)*4;
            if (blocked(x,y)) {
              if (isolate && differs(before,after,i)) coveredChanged++;
              continue;
            }
            if (!full && !tile.boxes.some(b=>inside(b,x,y))) continue;
            looked++;
            if (!differs(before,after,i)) continue;
            changed++;
            if (!identify) continue;
            let owner;
            for (const b of tile.boxes) {
              if (!inside(b,x,y)) continue;
              if (owner!==undefined && owner!==b.id) { owner=undefined; break; }
              owner=b.id;
            }
            if (targets.has(owner)) seen.add(owner);
          }
          if (isolate && (changed || coveredChanged>priorCovered)) checkBand={ tile, width, height, before, after };
          if (full && changed) break;
          if (!full) tile.canvas.width=0;
        }
      } finally {
        if (isolate) {
          try { restore?.(); } catch (_) { checkBand=null; changed=0; coveredChanged=0; }
        } else props.forEach(([id,p],i)=>{ try { a.setPaint(id,p,was[i]); } catch (_) {} });
        try { a.redraw(); } catch (_) { if(isolate){ checkBand=null; changed=0; coveredChanged=0; } }
        if (!isolate) props.forEach(([id,p],i)=>{ try { a.setPaint(id,p+'-transition',transitions[i]); } catch (_) {} });
        try {
          if (checkBand) {
            // A moving background cannot certify an object. Require its pixels
            // to return in the same place when the original feature is restored.
            const { tile, width, height, before, after }=checkBand;
            const off=context(scratch);
            off.clearRect(0,0,width,height);
            off.drawImage(canvas,tile.left,tile.top,width,height,0,0,width,height);
            const restored=off.getImageData(0,0,width,height).data;
            peakReadBytes=Math.max(peakReadBytes,before.byteLength+after.byteLength+restored.byteLength);
            changed=0; coveredChanged=0;
            for (let row=0;row<height;row++) for (let col=0;col<width;col++) {
              const i=(row*width+col)*4;
              if (!differs(before,after,i) || differs(before,restored,i) || !differs(after,restored,i)) continue;
              if (blocked(tile.left+col,tile.top+row)) coveredChanged++;
              else changed++;
            }
          }
        } finally {
          scratch.width=0;
          if (beforeFrame) beforeFrame.width=0;
          regions.forEach(tile=>{ if (tile.canvas?.width) tile.canvas.width=0; });
        }
      }
    }
    if (boxes.length) compare(boxes,targets.size>0);
    // A broader comparison supports only the surface verdict.
    if (isolate || (!changed && !targets.size && (boxes.length===0 || looked<w*h))) compare([{left:0,top:0,right:w,bottom:h}],false,true);
    return {ran:looked>0 || coveredChanged>0,changed,coveredChanged,looked,seen,peakReadBytes};
  }

  function compareGeometry(a, readers, covered, hits, requested) {
    const evidence = compareFrames(a, readers, covered, hits, requested);
    if (!evidence.seen || !requested.length || evidence.seen.size === requested.length) return evidence;
    const hitLayers = new Set(hits.map(hit => hit.layer?.id).filter(Boolean));
    if (hitLayers.size < 2) return evidence;
    // Where bounds overlap, test only the layer that drew the unresolved candidate.
    // Changes on the other layers cannot then be mistaken for a change to that candidate.
    for (const reader of readers) {
      if (!hitLayers.has(reader.id)) continue;
      const missing = new Set(requested.filter(id => !evidence.seen.has(id)));
      const layerHits = hits.filter(hit => hit.layer?.id === reader.id);
      if (!layerHits.some(hit => missing.has(objectId(hit)))) continue;
      const single = compareFrames(a, [reader], covered, layerHits, [...missing]);
      if (!single.ran) continue;
      evidence.ran = true;
      evidence.looked += single.looked;
      evidence.changed += single.changed;
      evidence.peakReadBytes = Math.max(evidence.peakReadBytes, single.peakReadBytes);
      for (const id of single.seen) evidence.seen.add(id);
    }
    return evidence;
  }

  /**
   * look(drawnResult, q) -> Promise<{ observable, surfaces: {id: Seen}, seen: [], notSeen: [], unconfirmed: [] }>
   *   Seen = { state, verdict:'seen'|'not_seen'|'unconfirmed'|'not_drawn', reason, opacity, inZoom, inView, rendered, pixels, errors }
   * `a` is the adapter, `drawn` is `render.drawn(q)`'s answer (the first question stays the renderer's own),
   * `errors(ids)` returns what the renderer reported against those ids, `frame(fn)` runs fn inside a tick.
   */
  async function look(a, drawn, q, errors, frame, readViewport) {
    q = q || {};
    const out = { observable: !!(drawn && drawn.observable), surfaces: {}, seen: [], notSeen: [], unconfirmed: [] };
    if (!out.observable || !a) return out;
    const ids = Object.keys(drawn.surfaces || {});
    for (const id of ids) {
      const s = drawn.surfaces[id];
      const rec = { owners: (s.owners || []).slice(), state: s.state, rev: s.rev, features: s.features, verdict: 'unconfirmed', reason: 'no_frame', opacity: null, inZoom: null, inView: null, rendered: null, pixels: null, errors: [] };
      if (s.viewport) rec.viewport = { ...s.viewport, observedGeneration: null };
      if (s.state === 'unknown') rec.reason = 'could_not_ask';
      else if (s.state !== 'drawn') { rec.verdict = 'not_drawn'; rec.reason = s.state; }
      out.surfaces[id] = rec;
    }
    const inspect = live => {
      if (!live) return;
      let style, zoom = null, canvas;
      try { style = a.getStyle(); zoom = num(a.getZoom()); canvas = a.getCanvas(); } catch (_) {}
      const layers = style?.layers || [];
      let bounds;
      const view = () => bounds === undefined ? (bounds = a.getBounds?.() ?? null) : bounds;
      const moving = a.isAnimating?.();
      out.observedAt = new Date().toISOString();
      try {
        const center = a.getCenter?.();
        if (center && Number.isFinite(center.lng) && Number.isFinite(center.lat)) {
          out.camera = { lng: center.lng, lat: center.lat, zoom, pitch: num(a.getPitch?.()), bearing: num(a.getBearing?.()) };
        }
      } catch (_) {}
      for (const id of ids) {
        const rec = out.surfaces[id];
        if (rec.state !== 'drawn') continue;
        if (rec.viewport) {
          const live = readViewport?.(id);
          if (!live?.ready || live.version !== rec.viewport.version || live.generation !== rec.viewport.generation) {
            rec.reason = 'viewport_pending';
            continue;
          }
          rec.viewport = { ...live, observedGeneration: live.generation };
        }
        const readers = layers.filter(l => { try { return l?.source === id && a.isVisible(l.id); } catch (_) { return false; } });
        rec.errors = errors ? errors([id, ...readers.map(l => l.id)]) : [];
        const ops = readers.map(l => opacityOf(a, l));
        rec.opacity = ops.length && ops.every(v => v === 0) ? 0 : (ops.some(v => v === 1) ? 1 : null);
        const liveReaders = readers.filter(l => zoomWindow(l, zoom) !== false);
        rec.inZoom = readers.length && !liveReaders.length ? false : (liveReaders.some(l => zoomWindow(l, zoom) === true) ? true : null);
        const width = canvas?.clientWidth || canvas?.width, height = canvas?.clientHeight || canvas?.height;
        let covered = null;
        const hits = [];
        const requested = q.objectIds?.[id];
        const geometryReaders = requested?.length && liveReaders.some(l=>l.type!=='symbol')
          ? liveReaders.filter(l=>l.type!=='symbol') : liveReaders;
        let isolated, data, buffered;
        const sourceData = () => data === undefined ? (data = a.sourceData?.(id) ?? null) : data;
        const paintView = () => buffered === undefined
          ? (buffered = bufferedViewport(a, liveReaders, style?.sources?.[id], width, height, zoom)) : buffered;
        if (width && height && liveReaders.length) {
          try {
            const options = { layers: liveReaders.map(l => l.id) };
            const panel = q.occluder?.(), rect = canvas.getBoundingClientRect?.();
            let areas = [[0, 0, width, height]];
            if (panel && rect?.width > 0 && rect.height > 0) {
              const left = Math.max(0, (panel.left - rect.left) * width / rect.width);
              const right = Math.min(width, (panel.right - rect.left) * width / rect.width);
              const top = Math.max(0, (panel.top - rect.top) * height / rect.height);
              const bottom = Math.min(height, (panel.bottom - rect.top) * height / rect.height);
              if (right > left && bottom > top) {
                covered = { left, right, top, bottom };
                areas = [[0, 0, width, top], [0, bottom, width, height], [0, top, left, bottom], [right, top, width, bottom]]
                  .filter(([l,t,r,b]) => r > l && b > t);
              }
            }
            for (const [l,t,r,b] of areas) {
              const batch = a.queryRenderedFeatures([[l,t], [r,b]], options);
              if (!Array.isArray(batch)) throw new Error('Rendered features unavailable');
              for (const hit of batch) hits.push(hit);
            }
            if (!moving && requested?.length) {
              const observed = new Set(hits.map(objectId));
              if (q.pixels !== false) {
                // Cesium box picking samples nine pixels. Its indexed entities are the candidates,
                // and a rendered pixel difference is the observation.
                const candidates = a.id==='cesium' ? requested : requested.filter(fid=>observed.has(fid));
                isolated = a.witnessObjects?.(id, geometryReaders, candidates);
                if (a.id==='cesium') for (const fid of isolated?.keys() || []) observed.add(fid);
              }
              const missing = requested.filter(x => !observed.has(x));
              const objects = rec.objects = { seen: requested.filter(x => observed.has(x)), unconfirmed: missing };
              if (missing.length) {
                const allHits = covered ? a.queryRenderedFeatures([[0, 0], [width, height]], options) : hits;
                const allIds = new Set((allHits || []).map(objectId));
                const unresolved = new Set(missing.filter(x => !allIds.has(x)));
                const outside = new Set();
                const objectView = (q.pixels !== false && paintView()) || view();
                for (const f of objectView ? sourceData()?.features || [] : []) {
                  const fid = objectId(f);
                  if (unresolved.has(fid) && intersectsView(extentOf(f), objectView) === false) outside.add(fid);
                }
                objects.covered = missing.filter(x => allIds.has(x));
                objects.outside = missing.filter(x => !allIds.has(x) && outside.has(x));
                objects.unconfirmed = missing.filter(x => !allIds.has(x) && !outside.has(x));
              }
            }
            if (Array.isArray(hits)) {
              rec.rendered = hits.length;
              if (!moving) {
                const classes = classify(a, sourceData()?.features, view(), hits, options, width, height, covered);
                if (classes) rec.classes = classes;
              }
            }
          } catch (_) {}
        }
        if (rec.rendered > 0) rec.inView = true;
        else if (!moving) {
          try {
            const extent = extentOf(sourceData());
            rec.inView = intersectsView(extent, view());
            if (q.pixels !== false && rec.rendered === 0 && rec.inView === false && intersectsView(extent, paintView()) === false) {
              rec.verdict = 'not_seen'; rec.reason = 'viewport';
            }
          } catch (_) {}
        }
        if (rec.opacity === 0) { rec.verdict = 'not_seen'; rec.reason = 'opacity_0'; continue; }
        if (moving) { rec.reason = 'camera_moving'; continue; }
        if (rec.inZoom === false) { rec.verdict = 'not_seen'; rec.reason = 'zoom_range'; continue; }
        if (rec.verdict === 'not_seen') continue;
        if (q.pixels === false && rec.rendered > 0) { rec.verdict = 'seen'; rec.reason = 'rendered'; continue; }
        if (q.pixels !== false && liveReaders.length && (!rec.objects || rec.objects.seen.length)) {
          try {
            // Labels can extend far beyond their anchor. With named objects,
            // compare the drawable geometry while leaving labels as they are.
            const readerIds=new Set(geometryReaders.map(l=>l.id));
            const geometryHits=hits.filter(hit=>!hit.layer?.id || readerIds.has(hit.layer.id));
            const candidates = rec.objects?.seen || [];
            const cmp = a.id==='cesium' && rec.objects ? { ran:false, seen:new Set(), changed:0, looked:0, peakReadBytes:0 }
              : compareGeometry(a, geometryReaders, covered, geometryHits, candidates);
            const panelCovered = [];
            for (const fid of candidates) {
              const isolate = isolated?.get(fid);
              if (!isolate || cmp.seen?.has(fid)) continue;
              const exact = compareFrames(a, [], covered, [], [], isolate);
              if (!exact.ran) continue;
              cmp.ran = true;
              cmp.looked += exact.looked;
              cmp.changed += exact.changed;
              cmp.peakReadBytes = Math.max(cmp.peakReadBytes, exact.peakReadBytes);
              if (exact.changed) cmp.seen.add(fid);
              else if (exact.coveredChanged) panelCovered.push(fid);
            }
            if (cmp.ran) rec.pixels = { changed: cmp.changed, looked: cmp.looked, peakReadBytes:cmp.peakReadBytes };
            if (rec.objects) {
              const obscured = new Set(panelCovered);
              if (obscured.size) rec.objects.covered = (rec.objects.covered || []).concat(panelCovered);
              rec.objects.unconfirmed.push(...rec.objects.seen.filter(id=>!cmp.seen?.has(id) && !obscured.has(id)));
              rec.objects.seen=rec.objects.seen.filter(id=>cmp.seen?.has(id));
            }
          } catch (_) {}
        }
        if (rec.pixels?.changed > 0) { rec.verdict = 'seen'; rec.reason = 'pixels_changed'; }
        else if (rec.inView === false && rec.rendered === 0) { rec.verdict = 'not_seen'; rec.reason = 'viewport'; }
        else if (rec.errors.length) rec.reason = 'renderer_error';
        else rec.reason = rec.pixels ? 'no_pixel_change' : 'no_frame';
      }
    };
    if (ids.some(id => out.surfaces[id].state === 'drawn') && frame) {
      await new Promise(resolve => {
        try {
          frame(live => {
            if (live && a.id==='cesium' && q.pixels!==false) {
              // Cesium invokes this callback inside Scene.render's postRender.
              // Draw a fresh baseline after that frame unwinds so comparisons
              // do not re-enter the scene's frame state or drawing buffer.
              queueMicrotask(() => {
                try { a.triggerRepaint?.(); a.redraw(); inspect(true); }
                catch (_) {} finally { resolve(); }
              });
            } else {
              try { inspect(live); } finally { resolve(); }
            }
          });
        } catch (_) { resolve(); }
      });
    }
    ids.forEach(id => {
      const rec = out.surfaces[id];
      if (q.pixels!==false && rec.objects && (!rec.pixels || rec.opacity===0)) {
        rec.objects.unconfirmed.push(...rec.objects.seen);
        rec.objects.seen=[];
      }
      if (rec.objects?.outside?.length || rec.objects?.covered?.length) {
        rec.verdict = 'not_seen';
        rec.reason = rec.objects.covered.length ? 'panel_covered' : 'viewport';
      } else if (rec.verdict === 'seen' && q.objectIds?.[id]?.length && (!rec.objects || rec.objects.unconfirmed.length)) {
        rec.verdict = 'unconfirmed';
        rec.reason = 'requested_features_unconfirmed';
      }
      if (rec.verdict === 'seen') out.seen.push(id);
      else if (rec.verdict === 'not_seen' || rec.verdict === 'not_drawn') out.notSeen.push(id);
      else out.unconfirmed.push(id);
    });
    return out;
  }

  return { look };
}
