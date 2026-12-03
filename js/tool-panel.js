/* ============================================================================
 *  IntMap · Measure / radius tool panel & map context menu  (#R168)
 * ----------------------------------------------------------------------------
 *  The tool panel that drives the measure, radius and area tools, the GeoJSON features it puts
 *  on the map, and the map right-click context menu. Writes tool state through the host: three
 *  RW members already existed for the Atlas kernel (#R165), four are new.
 *
 *  Moved VERBATIM out of the index.html DOMContentLoaded closure: the only edit is that free
 *  references to closure variables became HOST.<member> reads (Architecture.md §3.1). The
 *  extraction was done by script and reversed byte-for-byte against the original text.
 * ==========================================================================*/
import { IntMapGeoEngine } from './geo-engine.js';
import { IntMapLang } from './lang-registry.js';
import { IntMapTables } from './tables.js';
import { icon } from './icons.js';   /* (icon-system) the one icon set — js/icons.js */

export function toolPanel(HOST){
  function bearingHTML(a,b){ const d=HOST.bearingDeg(a,b); return `${d.toFixed(1)}° <span class="unit-sub">(${HOST.compassDir(d)})</span>`; }

  /* (#R167) moved verbatim to js/tables.js — see Architecture.md §3.1. */
  const {RADIUS_PRESETS}=IntMapTables;

  /* Radius color quick-presets (#R7): R / G / B one-tap swatches alongside the custom color picker. */
  const RADIUS_COLOR_PRESETS=[{col:'#ff3b30',lbl:'R'},{col:'#34c759',lbl:'G'},{col:'#007aff',lbl:'B'}];
  /* (#R171) 3-D volume swatches. A translucent box in the air reads very differently from a flat circle,
     so these are picked for contrast against terrain and satellite imagery rather than copied from the
     radius set — blue, orange, green, magenta. The colour picker beside them takes anything else. */
  const V3D_COLORS=['#0a84ff','#ff9500','#34c759','#ff2d55'];
  /* (#R172) the altitude units the band can be typed in — metres are wrong for most of what this tool is
     good for (a 10-14 km airway, a 35,786 km geostationary shell, a 400 ft drone ceiling). */
  const V3D_UNITS=['m','km','ft','mi'];

  function buildToolFeatures(){
    /* radius circles (saved) — antimeridian + pole safe (#6,#5) */
    const f=[];
    HOST.radiusItems.forEach(c=>{
      try{
        const steps=c.radiusKm>3000?256:160;
        HOST.diskFillPolys(c.center,c.radiusKm,steps).forEach(poly=>{
          f.push({type:'Feature',geometry:{type:'Polygon',coordinates:poly},properties:{color:c.color,opacity:c.opacity,noStroke:true}}); });
        HOST.diskOutlineLines(c.center,c.radiusKm,steps).forEach(ln=>{
          f.push({type:'Feature',geometry:{type:'LineString',coordinates:ln},properties:{color:c.color,ringline:true}}); });
        f.push({type:'Feature',geometry:{type:'Point',coordinates:c.center},properties:{color:c.color}});
      }catch(e){}
    });
    /* live measure/area/radius preview */
    if(HOST.toolMode==='measure'){
      const all=HOST.measurePoints;
      for(let i=1;i<all.length;i++){
        try{ f.push(turf.greatCircle(turf.point(all[i-1]),turf.point(all[i]),{npoints:64})); }
        catch(e){ f.push(turf.lineString([all[i-1],all[i]])); }
      }
      /* Close-affordance (#47): when ≥3 points and the cursor is hovering near the FIRST point,
         highlight it so it's obvious the next click closes the shape (vs. adding a new point). */
      HOST.measurePoints.forEach((p,i)=>f.push(turf.point(p, (i===0&&HOST.measureSnapClose&&HOST.measurePoints.length>=3)?{snap:true}:{})));
      /* Dashed preview from the last fixed point to the live cursor */
      if(HOST.liveCursor && HOST.measurePoints.length>=1){
        const last=HOST.measurePoints[HOST.measurePoints.length-1];
        try{ const gc=turf.greatCircle(turf.point(last),turf.point(HOST.liveCursor),{npoints:32}); gc.properties={...(gc.properties||{}),preview:true}; f.push(gc); }
        catch(e){ f.push({type:'Feature',geometry:{type:'LineString',coordinates:[last,HOST.liveCursor]},properties:{preview:true}}); }
      }
    } else if(HOST.toolMode==='area'||HOST.toolMode==='volume'){   /* (#R170) the 3-D volume footprint previews like an area ring */
      if(HOST.measurePoints.length>=3){
        /* Great-circle polygon, antimeridian + pole safe (#5): build the ring in continuous lon,
           then split into pieces that each stay inside [-180,180] (no seam-jump fill bug). */
        try{
          const ring=HOST._gcRingUnwrapped(HOST.measurePoints,48);
          HOST._splitPolyToWindows(ring).forEach(r=>f.push({type:'Feature',geometry:{type:'Polygon',coordinates:[r]},properties:{color:'#007aff',opacity:0.18,noStroke:true}}));
          HOST._splitLineToWindows(ring).forEach(ln=>f.push({type:'Feature',geometry:{type:'LineString',coordinates:ln},properties:{color:'#007aff',ringline:true}}));
        }catch(e){ try{ f.push(turf.polygon([[...HOST.measurePoints,HOST.measurePoints[0]]],{color:'#007aff',opacity:0.18,noStroke:true})); }catch(_){} }
      } else if(HOST.measurePoints.length>=2){
        try{
          const gc=turf.greatCircle(turf.point(HOST.measurePoints[0]),turf.point(HOST.measurePoints[1]),{npoints:48});
          f.push(gc);
        }catch(e){ f.push(turf.lineString(HOST.measurePoints)); }
      }
      HOST.measurePoints.forEach(p=>f.push(turf.point(p)));
      /* Dashed preview while drawing area: great-circle line to cursor + closing arc */
      if(HOST.liveCursor && HOST.measurePoints.length>=1){
        const last=HOST.measurePoints[HOST.measurePoints.length-1];
        try{ const gc=turf.greatCircle(turf.point(last),turf.point(HOST.liveCursor),{npoints:32}); gc.properties={...(gc.properties||{}),preview:true}; f.push(gc); }
        catch(e){ f.push({type:'Feature',geometry:{type:'LineString',coordinates:[last,HOST.liveCursor]},properties:{preview:true}}); }
        if(HOST.measurePoints.length>=2){
          try{ const gc=turf.greatCircle(turf.point(HOST.liveCursor),turf.point(HOST.measurePoints[0]),{npoints:32}); gc.properties={...(gc.properties||{}),preview:true}; f.push(gc); }
          catch(e){ f.push({type:'Feature',geometry:{type:'LineString',coordinates:[HOST.liveCursor,HOST.measurePoints[0]]},properties:{preview:true}}); }
        }
      }
    }
    return f;
  }

  function ringPerimeter(p){ if(p.length<2)return 0; let s=HOST.totalDistance(p); if(p.length>=3)s+=turf.distance(turf.point(p[p.length-1]),turf.point(p[0]),{units:'kilometers'}); return s; }

  function updateToolPanel(){
    const p=document.getElementById('tool-panel'); if(!HOST.toolMode){ p.style.display='none'; return; } p.style.display='block';
    const titles={measure:icon('ruler')+' '+HOST.t('measure'),area:icon('set-square')+' '+HOST.t('areaTool'),radius:icon('radius')+' '+HOST.t('radius'),volume:icon('cube')+' '+HOST.t('vol3dTool')}; let body='';
    if(HOST.toolMode==='measure'){
      const tot=HOST.hasTurf()?HOST.totalDistance(HOST.measurePoints):0; let brg='';
      if(HOST.measurePoints.length>=2){
        const a=HOST.measurePoints[HOST.measurePoints.length-2], b=HOST.measurePoints[HOST.measurePoints.length-1];
        brg=`<div class="tp-row"><span>${HOST.t('bearing')} (${IntMapLang.t(HOST.lang,'last leg','最終区間','letzter Abschnitt','последний отрезок','último tramo')})</span><b>${bearingHTML(a,b)}</b></div>`;
        if(HOST.measurePoints.length>=3){
          const s=HOST.measurePoints[0], e=HOST.measurePoints[HOST.measurePoints.length-1];
          brg+=`<div class="tp-row"><span>${IntMapLang.t(HOST.lang,'start → end','始点→終点','Start → Ende','начало → конец','inicio → fin')}</span><b>${bearingHTML(s,e)}</b></div>`;
        }
      }
      body=`<div class="tp-row"><span>${HOST.t('points')}</span><b>${HOST.measurePoints.length}</b></div><div class="tp-row"><span>${HOST.t('total')}</span><b>${HOST.distHTML(tot)}</b></div>${brg}${HOST.measurePoints.length>=2?`<button class="ai-action-btn" id="tp-profile">${icon('chart')} ${HOST.t('elevProfile')}</button><button class="ai-action-btn" id="tp-finalize">✓ ${HOST.t('finalizeMeas')}</button>`:''}`;
    } else if(HOST.toolMode==='area'){
      const pe=HOST.hasTurf()?ringPerimeter(HOST.measurePoints):0, ar=(HOST.hasTurf()&&HOST.measurePoints.length>=3)?HOST.ringArea(HOST.measurePoints):0;
      body=`<div class="tp-row"><span>${HOST.t('points')}</span><b>${HOST.measurePoints.length}</b></div><div class="tp-row"><span>${HOST.t('perimeter')}</span><b>${HOST.distHTML(pe)}</b></div><div class="tp-row"><span>${HOST.t('area')}</span><b>${ar?HOST.areaHTML(ar):'—'}</b></div><div class="tp-row" id="tp-pop-row" style="display:none;"><span>${HOST.t('popInArea')}</span><b id="tp-pop-val">—</b></div>${HOST.measurePoints.length>=3?`<button class="ai-action-btn" id="tp-pop-btn">${HOST.t('popInArea')}</button><button class="ai-action-btn" id="news-area-btn">${icon('pin')} ${HOST.t('newsInArea')}</button><button class="ai-action-btn" id="ai-summarize-btn">${icon('news')} ${HOST.t('aiSumBtn')}</button><button class="ai-action-btn" id="tp-profile">${icon('chart')} ${HOST.t('elevProfile')}</button><button class="ai-action-btn" id="tp-finalize">✓ ${HOST.t('finalizeMeas')}</button>`:''}`;
    } else if(HOST.toolMode==='volume'){
      /* (#R170) 3-D VOLUME — trace a footprint, give it a base and a top ALTITUDE, and the box is drawn
         at true scale in the air. The two altitude fields are metres above SEA LEVEL in both terrain
         states (js/volume3d.js compensates when 3-D terrain is on); the ground row shows the elevation
         it subtracted, so the number the user typed and the box they see are never in disagreement.
         (#R171) Rebuilt: a shape picker (the footprint is no longer only straight edges), colour and
         opacity, and — the actual defect — derived numbers that refresh IN PLACE. See v3dSync below. */
      const V=window.IntMapVolume3D;
      const _L=IntMapLang.pick(()=>HOST.lang);
      const drag=!!(V&&V.ownsGesture&&V.ownsGesture());
      /* Only the click-vertex shape takes its footprint from measurePoints; a stroke shape owns its own.
         (#R172) …and it goes through syncClicks, which refuses to replace a ring it did not create. The old
         setRing() call ran on EVERY panel re-render, so an Atlas-drawn volume lost its footprint the moment
         anything refreshed the panel — the box stayed on screen while the panel read "Points 0". */
      if(V&&!drag){ try{ V.syncClicks(HOST.measurePoints); }catch(_){} }
      const st=V?V.state():{points:0,base:1000,top:3000,shape:'polygon',color:'#0a84ff',opacity:0.45};
      const SHAPES=[['polygon',_L('Polygon','多角形','Polygon','Полигон','Polígono')],
                    ['freehand',_L('Freehand','フリーハンド','Freihand','От руки','A mano')],
                    ['circle',_L('Circle','円','Kreis','Круг','Círculo')],
                    ['rect',_L('Rectangle','長方形','Rechteck','Прямоугольник','Rectángulo')]];
      const HINTS={ polygon:_L('Click 3 or more points on the map to trace the footprint.','地図を3点以上クリックして底面を描いてください。','Klicke 3 oder mehr Punkte, um die Grundfläche zu zeichnen.','Отметьте 3 и более точек, чтобы задать основание.','Haz clic en 3 o más puntos para trazar la base.'),
        freehand:_L('Press and drag on the map to trace any outline.','地図を押したままなぞると、自由な形の底面を描けます。','Auf der Karte gedrückt ziehen, um eine beliebige Form zu zeichnen.','Проведите по карте, удерживая кнопку, чтобы обвести любой контур.','Mantén pulsado y arrastra en el mapa para trazar un contorno libre.'),
        circle:_L('Drag from the center outwards to size the circle.','中心から外へドラッグすると円の大きさが決まります。','Vom Mittelpunkt nach außen ziehen, um den Kreis aufzuziehen.','Потяните от центра наружу, чтобы задать радиус.','Arrastra desde el centro hacia fuera para fijar el radio.'),
        rect:_L('Drag from one corner to the opposite one.','一方の角から対角へドラッグしてください。','Von einer Ecke zur gegenüberliegenden ziehen.','Потяните от одного угла к противоположному.','Arrastra de una esquina a la contraria.') };
      const shapeRow=`<div class="v3d-shapes" id="v3d-shapes">`+SHAPES.map(s=>`<button type="button" class="v3d-shape${st.shape===s[0]?' on':''}" data-shape="${s[0]}">${s[1]}</button>`).join('')+`</div>`;
      body=shapeRow
        +`<div class="tp-row"><span>${HOST.t('points')}</span><b id="v3d-pts">${Number(st.points)}</b></div>`
        +`<div class="tp-row"><span>${HOST.t('area')}</span><b id="v3d-area">—</b></div>`
        /* (#R172) the band's unit is the user's choice now — the heading says which one is in the fields */
        +`<div class="v3d-band"><span class="tp-sub" id="v3d-unit-lbl" style="margin:0;min-width:0;">${_L('Altitude band above sea level','高度の範囲（海抜）','Höhenband über NN','Диапазон высот над уровнем моря','Franja de altitud sobre el nivel del mar')}</span>`
        +`<select id="v3d-unit" class="v3d-unitsel" aria-labelledby="v3d-unit-lbl">${V3D_UNITS.map(u=>`<option value="${u}"${st.unit===u?' selected':''}>${u}</option>`).join('')}</select></div>`
        /* (#R171) the fields are STACKED under their labels in a 2-column grid with min-width:0 — laid out
           side by side they were 160 px each inside a 282 px panel and the second one was cut off.
           (#R172) no min/max: the altitude has no ceiling any more ("上限の高度は無しに"). */
        +`<div class="v3d-alt"><label><span>${_L('from','下端','von','от','desde')}</span><input type="number" id="v3d-base" step="${V?Number(V.fieldStep()):100}" inputmode="decimal" value="${V?Number(V.fieldValue(st.base)):Math.round(st.base)}"></label>`
        +`<label><span>${_L('to','上端','bis','до','hasta')}</span><input type="number" id="v3d-top" step="${V?Number(V.fieldStep()):100}" inputmode="decimal" value="${V?Number(V.fieldValue(st.top)):Math.round(st.top)}"></label></div>`
        +`<div class="tp-row"><span>${_L('Thickness','厚さ','Dicke','Толщина','Grosor')}</span><b id="v3d-thick">—</b></div>`
        +`<div class="tp-row" id="v3d-gnd-row" style="display:none;"><span>${_L('Ground below','地表面の標高','Boden darunter','Высота земли','Suelo debajo')}</span><b id="v3d-gnd">—</b></div>`
        +`<div class="tp-row"><span>${_L('Volume','体積','Volumen','Объём','Volumen')}</span><b id="v3d-vol">—</b></div>`
        /* (#R171) colour + opacity, mirroring the radius tool's controls so the two feel like one app */
        +`<div class="v3d-style"><span class="v3d-slbl">${HOST.t('color')}</span>`
        +`<div class="rad-presets">${V3D_COLORS.map(c=>`<button type="button" class="rad-preset${String(st.color).toLowerCase()===c?' on':''}" data-v3dcol="${c}" style="background:${c}"></button>`).join('')}</div>`
        +`<input type="color" id="v3d-color" value="${IntMapSafe.html(st.color)}" title="${_L('Custom color','カスタム色','Eigene Farbe','Свой цвет','Color personalizado')}"></div>`
        +`<div class="v3d-style"><span class="v3d-slbl" id="v3d-op-lbl">${HOST.t('opacity')}</span>`
        +`<input type="range" id="v3d-op" aria-labelledby="v3d-op-lbl" min="0.05" max="0.95" step="0.05" value="${Number(st.opacity)}" style="flex:1;min-width:0;accent-color:var(--primary-color);"></div>`
        /* (#R174) The "Solid" checkbox is GONE ("わざわざSolidを選択制なんてするな") — a volume is a closed
           body, full stop. In its place, the thing a clicked polygon actually lacked: an END. */
        +`<button class="ai-action-btn" id="v3d-seal" style="display:none;"></button>`
        +`<div class="tp-hint" id="v3d-hint">${HINTS[st.shape]||HINTS.polygon}</div>`
        /* (#R183) 「完了した立体を保存して次を描ける」 — the draft becomes a saved object and the
           footprint clears, keeping the altitudes/colour so a series is quick to draw. */
        +`<button class="ai-action-btn" id="v3d-save" style="display:none;">＋ ${_L('Save & draw next','保存して次を描く','Speichern & nächstes','Сохранить и следующий','Guardar y dibujar otro')}</button>`
        +`<button class="ai-action-btn" id="v3d-keep" style="display:none;">✓ ${_L('Keep on map','地図に残す','Auf der Karte behalten','Оставить на карте','Mantener en el mapa')}</button>`
        /* the saved-object list. Rebuilt in place by v3dList() so typing in a neighbouring field
           never rebuilds the whole panel out from under the cursor (the #R171 defect). */
        +`<div id="v3d-objs"></div>`;
    } else if(HOST.toolMode==='radius'){
      let opts=`<option value="">${HOST.t('presetNone')}</option>`;
      RADIUS_PRESETS.forEach(grp=>{ opts+=`<optgroup label="${IntMapSafe.html(IntMapLang.pick(()=>HOST.lang).arr(grp.g))}">`+grp.items.map(it=>`<option value="${Number(it[1])}">${IntMapSafe.html(it[0])} — ${Number(it[1])} km</option>`).join('')+`</optgroup>`; });
      let list='';
      if(HOST.radiusItems.length){
        list=`<div class="tp-sub">${HOST.radiusItems.length} ${HOST.t('radius')}</div><div class="radius-list">`+HOST.radiusItems.map((c,i)=>`<div class="radius-list-item"><span class="rl-sw" style="background:${IntMapSafe.html(c.color)}"></span><span class="rl-main">${Number(c.radiusKm)} km · ${c.center[1].toFixed(2)}°,${c.center[0].toFixed(2)}°</span><button aria-label="${IntMapLang.t(HOST.lang,'Delete','削除','Löschen','Удалить','Eliminar')}" class="rl-del" data-radiusdel="${IntMapSafe.html(c.id)}">×</button></div>`).join('')+`</div><button class="tp-clear" data-im-click="radiusClearAll" style="margin-top:6px;">${HOST.t('removeAll')}</button>`;
      }
      body=`<div class="tp-row radius-control"><input type="range" id="radius-range" aria-label="${HOST.t('radius')}" min="1" max="20000" step="10" value="${Math.min(20000,HOST.radiusKm)}"><div class="radius-row"><button type="button" id="radius-dec" class="rad-step" title="${IntMapLang.t(HOST.lang,'Decrease','小さく','Kleiner','Мельче','Reducir')}">−</button><input type="number" id="radius-num" aria-label="${HOST.t('radius')}" min="1" value="${Number(HOST.radiusKm)}"><button type="button" id="radius-inc" class="rad-step" title="${IntMapLang.t(HOST.lang,'Increase','大きく','Größer','Крупнее','Aumentar')}">＋</button><select id="radius-unit" aria-label="${IntMapLang.t(HOST.lang,'Unit','単位')}" style="background:var(--input-bg);color:var(--text-main);border:1px solid var(--glass-border,rgba(128,128,128,0.25));border-radius:6px;padding:2px 4px;font-size:11.5px;"><option value="km">km</option><option value="mi">mi</option></select></div></div>
        <div class="rad-stats"><div class="rad-stat"><label>${HOST.t('circumference')}</label><b id="rad-c">${HOST.distHTML(2*Math.PI*HOST.radiusKm)}</b></div><div class="rad-stat"><label>${HOST.t('area')}</label><b id="rad-a">${HOST.areaHTML(Math.PI*HOST.radiusKm*HOST.radiusKm)}</b></div></div><!-- (#R147) dropped the redundant Radius tile (already shown in the slider + number field) to declutter ("項目数が増え、煩雑…UIを整理") -->
        <details class="tp-more"><summary>${IntMapLang.t(HOST.lang,'Style &amp; presets','スタイル・プリセット','Stil und Vorlagen','Стиль и пресеты','Estilo y ajustes')}</summary>
        <div class="tp-sub" id="radius-preset-lbl" style="margin-top:4px;">${HOST.t('presetLbl')}</div><select class="tp-select" id="radius-preset" aria-labelledby="radius-preset-lbl">${opts}</select>
        <div class="radius-color-row"><span>${HOST.t('color')}</span><div class="rad-presets">${RADIUS_COLOR_PRESETS.map(c=>`<button type="button" class="rad-preset${HOST.radiusColor.toLowerCase()===c.col?' on':''}" data-col="${c.col}" title="${c.lbl}" style="background:${c.col}"></button>`).join('')}</div><input type="color" id="radius-color" value="${IntMapSafe.html(HOST.radiusColor)}" title="${IntMapLang.t(HOST.lang,'Custom color','カスタム色','Eigene Farbe','Свой цвет','Color personalizado')}"><span class="tp-sub" id="radius-op-lbl" style="margin:0;">${HOST.t('opacity')}</span><input type="range" id="radius-op" aria-labelledby="radius-op-lbl" min="0" max="0.6" step="0.02" value="${Number(HOST.radiusOpacity)}" style="flex:1; accent-color:var(--primary-color);"></div></details>
        ${HOST.radiusItems.length?'':`<div class="tp-hint">${HOST.t('radiusHint')}</div>`}${list}${HOST.radiusItems.length?`<div class="rad-actions"><button class="rad-act" id="tp-pop-btn"><span class="ra-l">${HOST.t('popInArea')}</span></button><button class="rad-act" id="news-area-btn"><span class="ra-l">${icon('pin')} ${HOST.t('newsInArea')}</span></button><button class="rad-act" id="ai-summarize-btn"><span class="ra-l">${icon('news')} ${HOST.t('aiSumBtn')}</span></button></div>`:''}<div class="tp-row" id="tp-pop-row" style="display:none;"><span>${HOST.t('popInArea')}</span><b id="tp-pop-val">—</b></div>`;   /* (#R40/#R142/#R146) circles persist; style/colour/opacity in the "Style" disclosure; 3 area actions in a compact grid (not stacked); usage hint hidden once a circle exists */
    }
    const footBtns = (HOST.toolMode!=='radius')
      ? `<div class="tp-foot-btns">${HOST.measurePoints.length?`<button class="tp-clear" id="tp-undo">↶ ${HOST.t('undoPt')}</button>`:''}<button class="tp-clear" id="tp-clear">${HOST.t('clear')}</button></div>`
      : '';
    p.innerHTML=`<div class="tp-header"><span class="tp-title">${titles[HOST.toolMode]}</span><span class="tp-hd-btns"><button class="tp-min-btn" title="${IntMapLang.t(HOST.lang,'Minimize','最小化','Minimieren','Свернуть','Minimizar')}">–</button><button class="tp-close" title="${HOST.t('close')}">×</button></span></div>${body}${footBtns}`;
    p.classList.toggle('tp-radius', HOST.toolMode==='radius');   /* (#R22) drives the compact mobile radius layout */
    if(p.dataset.collapsed==='1'){ p.classList.add('tp-collapsed'); }   /* (#R34) keep minimized state across re-renders */
    p.querySelector('.tp-close').onclick=HOST.exitTool; HOST.makeDraggable(p,p.querySelector('.tp-header'));
    /* (#R34) Minimize button ("Enable − in Radius") — collapses the panel to just its header so the tool no
       longer covers the centre crosshair on mobile ("Radius widget is too big so it hides the cross pointer"). */
    { const mb=p.querySelector('.tp-min-btn'); if(mb) mb.onclick=(e)=>{ e.stopPropagation(); const on=p.classList.toggle('tp-collapsed'); p.dataset.collapsed=on?'1':'0'; mb.title=(on?IntMapLang.t(HOST.lang,'Expand','展開','Ausklappen','Развернуть','Expandir'):IntMapLang.t(HOST.lang,'Minimize','最小化','Minimieren','Свернуть','Minimizar')); }; }   /* (#R35) icon (line↔box) is drawn by CSS off .tp-collapsed — no text –/+ */
    { const sb=p.querySelector('#ai-summarize-btn'); if(sb){ sb.classList.toggle('ai-needs-key',!HOST.aiReady()); sb.title=HOST.aiReady()?'':HOST.t('aiNoKey');
      /* (#R119) the area summary now runs INSIDE the Atlas thread (analyze scope:"drawn-area" = news in the area +
         displayed-layer values + WorldPop population, one conversation surface). The legacy popup stays as fallback. */
      /* (#R224) Atlas is on demand — warm it as soon as this panel is built, so the press is instant */
      try{ if(window.IntMapAtlas) window.IntMapAtlas.hint(); }catch(_){}
      sb.onclick=()=>{ try{ if(window.IntMapConsole&&window.IntMapConsole.runDirect){
          const q5=IntMapLang.t(HOST.lang,'Summarize and analyze the situation inside the drawn area','描画した範囲内の状況を要約・分析して','Fasse die Lage im gezeichneten Gebiet zusammen','Сводка по нарисованной области','Resume la situación del área dibujada');
          window.IntMapConsole.runDirect(q5,[{type:'analyze',question:q5,scope:'drawn-area'}]); return; } }catch(_){}
        aiSummarizeArea(); }; } }
    { const nb=p.querySelector('#news-area-btn'); if(nb) nb.onclick=()=>{ try{ window._searchNewsInArea(); }catch(_){} }; }
    { const fb=p.querySelector('#tp-finalize'); if(fb) fb.onclick=()=>{ try{ window._finalizeMeasurement(); }catch(_){} }; const pb=p.querySelector('#tp-profile'); if(pb) pb.onclick=()=>{ try{ window._elevationProfile(); }catch(_){} }; }
    /* (#R118) population inside the drawn polygon / placed circle(s) — WorldPop 100m grid (see IntMapPopArea) */
    { const pb2=p.querySelector('#tp-pop-btn');
      const pbL=(txt)=>{ if(!pb2) return; const l=pb2.querySelector('.ra-l'); if(l) l.textContent=txt; else pb2.textContent=txt; };   /* (#R146) label lives in a .ra-l span (grid ellipsis) — update the span, not the button */
      const showRes=(popv,yr,src,multi)=>{ const row=p.querySelector('#tp-pop-row'), val=p.querySelector('#tp-pop-val');
        if(row&&val){ row.style.display=''; val.innerHTML=Number(popv).toLocaleString()+' <span style="font-size:10px;color:var(--text-muted);">('+IntMapSafe.html(src)+' '+IntMapSafe.html(yr)+(multi?' · Σ':'')+')</span>'; } };
      /* (#R122/#R139) PROGRESS BAR — the WorldPop summation runs as a server-side task (~10-30 s). The old
         time-based ease-out DECELERATED toward 92% and snapped to 100%, which read as meaningless
         ("100%に近づくほど遅くなる／グラフの意味を成さない"); every number here is measured instead.
         (#R254) …and it is measured for EVERY area now, not only continental ones: js/sims.js tiles every sum,
         so `onProg` reports tiles-done/total whatever the size, and multiple radius circles advance per finished
         circle (each circle's own tiling fills its band). That is what let the bespoke indeterminate sweep go —
         see window._imProgCtl (js/onboarding.js) for why it had to. */
      const _progLbl=()=>IntMapLang.t(HOST.lang,'Summing the WorldPop population grid…','WorldPop人口グリッドを集計中…','WorldPop-Bevölkerungsraster wird summiert…','Суммирование сетки населения WorldPop…','Sumando la cuadrícula de población WorldPop…');
      /* ══ ⚠⚠ (#R252) THE BAR WAS BEING INSERTED INTO A THREE-COLUMN GRID ═══════════════════════════
         「Summing the WorldPop population grid…の進捗バーがおかしい。」 The anchor was `#tp-pop-btn`, and
         since #R146 that button is one of three `.rad-act` children of `.rad-actions`, which is
         `display:grid; grid-template-columns:repeat(3,1fr)` (css/intmap.css). So `insertBefore` did not
         put the bar UNDER the button — it made it the second CELL of that grid. Measured in the shipped
         build at the panel's real 282 px width: the progress box came out 90 px wide (one third), sat
         between the first and second buttons, and pushed the third button onto a second row (its top
         went 8 → 96). The label 「Summing the WorldPop population grid…」 then ellipsised to nothing in
         90 px, which is the whole of the report.
         ⚠ THE ANCHOR IS THE GRID, NOT THE BUTTON. The bar is a full-width readout, so it belongs after
         the whole action row; `closest('.rad-actions')` finds it in the radius panel and falls back to
         the button itself everywhere the button is a plain block child (js/map-tools.js's draw panel
         uses an `.ai-action-btn` in normal flow and was never affected). */
      const _mkProg=()=>{ let box=p.querySelector('.tp-prog'); if(!box){ box=document.createElement('div'); box.className='tp-prog'; box.style.cssText='margin:7px 0 2px;';
          box.innerHTML='<div style="display:flex;justify-content:space-between;gap:8px;font-size:10.5px;color:var(--text-muted);margin-bottom:3px;"><span class="tp-prog-lbl" style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"></span><b class="tp-prog-pct" style="flex:0 0 auto;">0%</b></div><div style="height:7px;border-radius:4px;background:rgba(128,128,128,0.22);overflow:hidden;"><div class="tp-prog-fill" style="height:100%;width:0%;background:var(--prog-grad);transition:width .2s;"></div></div>';
          const anchor=(pb2&&pb2.closest&&pb2.closest('.rad-actions'))||pb2;
          if(anchor&&anchor.parentNode) anchor.parentNode.insertBefore(box,anchor.nextSibling); else p.appendChild(box); }
        /* a REUSED box still carries the previous run's fill/percentage — start every run from zero
           (the controller's own `shown` does, so leaving the DOM at 100 % showed a full bar for the
           first instant of the next summation). */
        box.querySelector('.tp-prog-lbl').textContent=_progLbl();
        { const f=box.querySelector('.tp-prog-fill'); if(f) f.style.width='0%'; const c=box.querySelector('.tp-prog-pct'); if(c) c.textContent='0%'; }
        box.style.display='block'; return box; };
      if(pb2) pb2.onclick=async()=>{ const box=_mkProg(); const P=window._imProgCtl(box); P.busy();
        const onProg=(f)=>P.set(f);   /* fires only when the area is large enough to be TILED → real tiles-done fraction */
        try{
          pb2.disabled=true; pbL(HOST.t('popCalcing'));
          await window.IntMapLazy.need('popArea');   /* (startup-weight) js/sims.js is fetched on demand — js/lazy-modules.js */
          if(HOST.toolMode==='area'&&HOST.measurePoints.length>=3){
            const geom={type:'Polygon',coordinates:[[...HOST.measurePoints,HOST.measurePoints[0]]]};
            const r=await window.IntMapPopArea.estimate(geom, onProg); P.done(); setTimeout(()=>{ box.style.display='none'; },450);
            showRes(r.pop,r.year,r.src,false); pb2.style.display='none'; return; }
          if(HOST.toolMode==='radius'&&HOST.radiusItems.length){ let tot=0, yr=2020, src='WorldPop'; const N=HOST.radiusItems.length;
            for(let i=0;i<N;i++){ if(N>1) P.set(i/N); else P.busy();
              const c=HOST.radiusItems[i]; const g=window.IntMapPopArea.circleGeom(c.center,c.radiusKm);
              const r=await window.IntMapPopArea.estimate(g, (N>1)?(f=>P.set((i+Math.max(0,Math.min(1,f)))/N)):onProg); tot+=r.pop; yr=r.year; src=r.src;
              if(N>1) P.set((i+1)/N); }
            P.done(); setTimeout(()=>{ box.style.display='none'; },450);
            showRes(tot,yr,src,N>1); pb2.style.display='none'; return; }
          box.style.display='none'; pb2.disabled=false; pbL(HOST.t('popInArea'));
        }catch(e){ box.style.display='none'; pb2.disabled=false; pbL(HOST.t('popFail')); setTimeout(()=>{ try{ pbL(HOST.t('popInArea')); }catch(_){} },2600); } }; }
    /* ⚠ SEC: the circle's id used to be pasted into an onclick STRING; it is a data-attribute now,
       wired the same way as every other control in this panel (see js/app-body.js for the full note). */
    p.querySelectorAll('[data-radiusdel]').forEach(b=>{ b.onclick=()=>window.removeRadiusItem(b.getAttribute('data-radiusdel')); });
    const cl=p.querySelector('#tp-clear'); if(cl) cl.onclick=()=>{ HOST.measurePoints=[]; if(HOST.toolMode==='area'){ HOST.toolMode='measure'; try{ HOST._syncToolBtns(); }catch(_){} }
      try{ if(HOST.toolMode==='volume'&&window.IntMapVolume3D) window.IntMapVolume3D.clear(); }catch(_){}   /* (#R170) drop the extruded box with its footprint */
      HOST.hideMeasureTip(); HOST.refreshTool(); updateToolPanel(); };
    const un=p.querySelector('#tp-undo'); if(un) un.onclick=()=>window._measureUndo();
    if(HOST.toolMode==='volume'){
      /* (#R170) live altitude editing: every keystroke re-extrudes, so the box grows/shrinks as you type.
         (#R171) …except it did not, because `apply()` ended in updateToolPanel(), which rewrites the whole
         panel's innerHTML — DESTROYING the input the user was typing into. Measured on a fresh profile:
         typing "2500" into the base field left the value "2" and document.activeElement back on BODY after
         the very first keystroke. That is the reported "まともに数値入力ができない／UIが壊れている".
         The derived numbers are refreshed IN PLACE now; nothing under the cursor is ever replaced. */
      const V=window.IntMapVolume3D;
      const bI=p.querySelector('#v3d-base'), tI=p.querySelector('#v3d-top');
      const _L=IntMapLang.pick(()=>HOST.lang);
      const sync=()=>{ if(!V) return; const st=V.state();
        const set=(id,html)=>{ const el=p.querySelector(id); if(el) el.innerHTML=html; };
        set('#v3d-pts', String(Number(st.points)));
        set('#v3d-area', st.areaM2>0?HOST.areaHTML(st.areaM2/1e6):'—');
        set('#v3d-thick', IntMapSafe.html(V.fmtAlt(st.thickness)));
        set('#v3d-vol', IntMapSafe.html(V.fmtVolume()));
        const gr=p.querySelector('#v3d-gnd-row');
        if(gr){ if(st.ground!=null){ gr.style.display=''; set('#v3d-gnd', IntMapSafe.html(V.fmtAlt(st.ground))); } else gr.style.display='none'; }
        const hint=p.querySelector('#v3d-hint');
        if(hint&&st.terrain&&st.ground==null&&st.points>=3) hint.textContent=_L('Reading the terrain elevation…','地表面の標高を取得中…','Geländehöhe wird gelesen…','Чтение высоты рельефа…','Leyendo la altitud del terreno…');
        else if(hint&&st.sealed) hint.textContent=_L('Footprint finished — map clicks no longer add points.','底面の描画を完了しました。地図をクリックしても点は追加されません。','Grundfläche fertig — Klicks fügen keine Punkte mehr hinzu.','Основание готово — клики больше не добавляют точки.','Base terminada: los clics ya no añaden puntos.');
        const kp2=p.querySelector('#v3d-keep'); if(kp2) kp2.style.display=st.points>=3?'':'none';
        /* (#R174) the polygon's full stop. Shown only for the clicked shape (a stroke ends when the finger
           lifts) and only once there is a footprint to finish; pressing it again re-opens it, so nothing
           the button does is irreversible. */
        const sb=p.querySelector('#v3d-seal');
        if(sb){ const show=(st.shape==='polygon')&&(st.points>=3||st.sealed);
          sb.style.display=show?'':'none';
          sb.textContent=st.sealed
            ? '✎ '+_L('Resume drawing','描画を再開','Weiterzeichnen','Продолжить рисование','Seguir dibujando')
            : '✓ '+_L('Finish drawing','描画を完了','Zeichnen beenden','Завершить рисование','Terminar el dibujo'); }
        const sv=p.querySelector('#v3d-save'); if(sv) sv.style.display=st.points>=3?'':'none';
        v3dList();
      };
      /* (#R183) THE SAVED-OBJECT LIST — 「オブジェクト一覧から選択・非表示・削除／後から高度・色・
         透明度を編集／体積値を常時表示／クリックして選択」.
         Rebuilt in place inside #v3d-objs rather than by re-rendering the panel, for the reason #R171
         established: the panel re-renders on every keystroke in a neighbouring field, and rebuilding
         it would move the cursor out of whatever the user is typing in. The volume of each body and
         the running total are shown on every refresh, so "体積値を常時表示" is satisfied by the list
         itself and not by having to select something. */
      const v3dList=()=>{ if(!V||!V.list) return; const box=p.querySelector('#v3d-objs'); if(!box) return;
        const objs=V.list();
        if(!objs.length){ box.innerHTML=''; return; }
        const sel=V.selected();
        const esc=(s)=>window.IntMapSafe.html(s);
        box.innerHTML=`<div class="tp-sub" style="margin-top:8px;">${objs.length} ${_L('objects','オブジェクト','Objekte','объектов','objetos')}`
          +` · ${_L('total','合計','gesamt','всего','total')} <b style="color:var(--text-main);">${esc(V.fmtVolumeOf(V.totalVolumeM3()))}</b></div>`
          +`<div class="radius-list">`+objs.map(o=>
            `<div class="radius-list-item${o.id===sel?' v3d-sel':''}" role="button" tabindex="0" aria-pressed="${o.id===sel?'true':'false'}" data-v3d="${esc(o.id)}" style="${o.id===sel?'outline:1.5px solid var(--primary-color);border-radius:8px;':''}cursor:pointer;">`
            +`<span class="rl-sw" style="background:${esc(o.color)};${o.visible?'':'opacity:0.25;'}"></span>`
            +`<span class="rl-main" style="${o.visible?'':'opacity:0.45;'}">${esc(o.name)}<br>`
            +`<span style="font-size:10px;color:var(--text-muted);">${esc(o.band)} · ${esc(o.volume)}</span></span>`
            +`<button class="rl-del" data-v3dvis="${esc(o.id)}" title="${o.visible?_L('Hide','非表示','Ausblenden','Скрыть','Ocultar'):_L('Show','表示','Einblenden','Показать','Mostrar')}">${o.visible?icon('eye'):'⚊'}</button>`
            +`<button class="rl-del" data-v3ddel="${esc(o.id)}" title="${_L('Delete','削除','Löschen','Удалить','Eliminar')}">×</button></div>`).join('')
          +`</div>`
          +(sel?(()=>{ const o=objs.find(x=>x.id===sel); if(!o) return '';
              /* editing a SAVED body afterwards: the same three controls the draft has, bound to it */
              return `<div class="v3d-alt" style="margin-top:6px;">`
                +`<label><span>${_L('from','下端','von','от','desde')}</span><input type="number" id="v3d-o-base" step="${Number(V.fieldStep())}" inputmode="decimal" value="${Number(V.fieldValue(o.low))}"></label>`
                +`<label><span>${_L('to','上端','bis','до','hasta')}</span><input type="number" id="v3d-o-top" step="${Number(V.fieldStep())}" inputmode="decimal" value="${Number(V.fieldValue(o.high))}"></label></div>`
                +`<div class="v3d-style"><span class="v3d-slbl">${HOST.t('color')}</span>`
                +`<input type="color" id="v3d-o-color" aria-label="${HOST.t('color')}" value="${esc(o.color)}"></div>`
                +`<div class="v3d-style"><span class="v3d-slbl">${HOST.t('opacity')}</span>`
                +`<input type="range" id="v3d-o-op" aria-label="${HOST.t('opacity')}" min="0.05" max="0.95" step="0.05" value="${Number(o.opacity)}" style="flex:1;min-width:0;accent-color:var(--primary-color);"></div>`; })():'')
          +`<button class="tp-clear" id="v3d-clearall" style="margin-top:6px;">${HOST.t('removeAll')}</button>`;
        box.querySelectorAll('[data-v3d]').forEach(el=>{ el.onclick=(ev)=>{ if(ev.target.closest('button')) return;
          V.select(el.getAttribute('data-v3d')===V.selected()?null:el.getAttribute('data-v3d')); v3dList(); }; });
        box.querySelectorAll('[data-v3dvis]').forEach(b=>{ b.onclick=(ev)=>{ ev.stopPropagation(); V.setObjVisible(b.getAttribute('data-v3dvis')); v3dList(); }; });
        box.querySelectorAll('[data-v3ddel]').forEach(b=>{ b.onclick=(ev)=>{ ev.stopPropagation(); V.removeObj(b.getAttribute('data-v3ddel')); v3dList(); }; });
        const ca=box.querySelector('#v3d-clearall'); if(ca) ca.onclick=()=>{ V.removeAll(); v3dList(); };
        const ob=box.querySelector('#v3d-o-base'), ot=box.querySelector('#v3d-o-top'),
              oc=box.querySelector('#v3d-o-color'), oo=box.querySelector('#v3d-o-op');
        /* the same "not a number yet" discipline the draft's fields use (#R172): '' / '-' / '.' are
           states a real keyboard passes through and must reach the model unconverted */
        const _toM2=(raw)=>{ const s=String(raw==null?'':raw).trim();
          if(s===''||s==='-'||s==='+'||s==='.'||s==='-.') return s;
          const n=Number(s); return isFinite(n)?V.fromUnit(n):s; };
        /* Refresh only the DERIVED TEXT while a field is being typed into. Calling v3dList() here
           would rebuild these very inputs and throw the caret out of the one under the cursor —
           #R171's defect, which is why the draft's fields refresh in place too. */
        const retext=()=>{ const now=V.list(); const hd=box.querySelector('.tp-sub');
          if(hd) hd.innerHTML=`${now.length} ${_L('objects','オブジェクト','Objekte','объектов','objetos')}`
            +` · ${_L('total','合計','gesamt','всего','total')} <b style="color:var(--text-main);">${esc(V.fmtVolumeOf(V.totalVolumeM3()))}</b>`;
          now.forEach(o=>{ const row=box.querySelector('[data-v3d="'+o.id+'"] .rl-main span'); if(row) row.textContent=o.band+' · '+o.volume; }); };
        const applyO=()=>{ V.updateObj(sel,{base:_toM2(ob&&ob.value),top:_toM2(ot&&ot.value)}); retext(); };
        if(ob) ob.oninput=applyO; if(ot) ot.oninput=applyO;
        /* …and settle the field to what the model actually holds on blur/Enter, where the clamp
           becomes visible and can never fight the keyboard (same as the draft's `settle`) */
        const settleO=(el,get)=>{ if(!el) return; const w=()=>{ try{ el.value=V.fieldValue(get()); }catch(_){} };
          el.onchange=w; el.onblur=w; el.onkeydown=(e)=>{ if(e.key==='Enter'){ e.preventDefault(); applyO(); w(); el.blur(); } }; };
        settleO(ob,()=>{ const o=(V.list().find(x=>x.id===sel)||{}); return o.low; });
        settleO(ot,()=>{ const o=(V.list().find(x=>x.id===sel)||{}); return o.high; });
        if(oc) oc.oninput=()=>{ V.updateObj(sel,{color:oc.value});
          const sw=box.querySelector('[data-v3d="'+sel+'"] .rl-sw'); if(sw) sw.style.background=oc.value; };
        if(oo) oo.oninput=()=>{ V.updateObj(sel,{opacity:parseFloat(oo.value)}); };
      };
      sync();
      /* A stroke shape finishes without any map click, so the module tells the panel directly. */
      try{ if(V&&V.onDone) V.onDone(sync); }catch(_){}
      /* (#R172) the fields are in the CHOSEN UNIT; the model is always metres. A half-typed value ('', '-',
         '.') must still reach setAltitudes unchanged so its _num() guard can keep the old number — converting
         it here first would turn '' into 0 m and re-introduce exactly the bug #R171 fixed. */
      const _toM=(raw)=>{ const s=String(raw==null?'':raw).trim();
        if(s===''||s==='-'||s==='+'||s==='.'||s==='-.') return s;      /* not a number yet — pass it through */
        const n=Number(s); return isFinite(n)?V.fromUnit(n):s; };
      const applyAlt=()=>{ if(!V) return; V.setAltitudes(_toM(bI&&bI.value), _toM(tI&&tI.value)); sync(); };
      if(bI) bI.oninput=applyAlt; if(tI) tI.oninput=applyAlt;
      /* On blur / Enter, write the value the model actually holds back into the field — that is where the
         clamp becomes visible, and it is late enough that it can never fight the keyboard. */
      const settle=(el,get)=>{ if(!el) return; const w=()=>{ try{ el.value=V.fieldValue(get()); }catch(_){} };
        el.onchange=w; el.onblur=w; el.onkeydown=(e)=>{ if(e.key==='Enter'){ e.preventDefault(); applyAlt(); w(); el.blur(); } }; };
      settle(bI, ()=>V.base()); settle(tI, ()=>V.top());
      /* unit picker — the band is unchanged, only how it is written. Rewrite both fields in the new unit
         (and their step), then refresh the derived rows; nothing about the volume moves. */
      { const uS=p.querySelector('#v3d-unit');
        if(uS) uS.onchange=()=>{ if(!V) return; V.setUnit(uS.value);
          try{ if(bI){ bI.value=V.fieldValue(V.base()); bI.step=V.fieldStep(); }
               if(tI){ tI.value=V.fieldValue(V.top()); tI.step=V.fieldStep(); } }catch(_){}
          sync(); }; }
      { const sb=p.querySelector('#v3d-seal'); if(sb) sb.onclick=()=>{ if(!V) return; V.seal(!V.isSealed()); sync(); }; }
      /* shape picker — switching starts a fresh footprint (see setShape) */
      p.querySelectorAll('.v3d-shape').forEach(b=>{ b.onclick=()=>{ if(!V) return;
        V.setShape(b.getAttribute('data-shape'));
        HOST.measurePoints=[]; HOST.refreshTool();
        updateToolPanel(); }; });
      /* colour + opacity — repaint only, so these never rebuild the panel either */
      const col=p.querySelector('#v3d-color'), op=p.querySelector('#v3d-op');
      const mark=()=>p.querySelectorAll('[data-v3dcol]').forEach(b=>b.classList.toggle('on',(b.getAttribute('data-v3dcol')||'').toLowerCase()===String(V&&V.color()).toLowerCase()));
      if(col) col.oninput=()=>{ if(V) V.setStyle(col.value,null); mark(); };
      if(op) op.oninput=()=>{ if(V) V.setStyle(null,parseFloat(op.value)); };
      p.querySelectorAll('[data-v3dcol]').forEach(b=>{ b.onclick=()=>{ const c=b.getAttribute('data-v3dcol'); if(V) V.setStyle(c,null); if(col) col.value=c; mark(); }; });
      const kp=p.querySelector('#v3d-keep'); if(kp) kp.onclick=()=>{ try{ if(V) V.keep(); }catch(_){} };
      /* (#R183) save the finished body and start the next one. The measure tool's clicked vertices are
         cleared alongside the module's ring, otherwise the very next panel refresh would push them back
         in through syncClicks and the "cleared" footprint would reappear. */
      { const sv=p.querySelector('#v3d-save'); if(sv) sv.onclick=()=>{ if(!V||!V.commit) return;
          const id=V.commit(); if(!id) return;
          HOST.measurePoints=[]; try{ HOST.refreshTool(); }catch(_){}
          try{ if(bI) bI.value=V.fieldValue(V.base()); if(tI) tI.value=V.fieldValue(V.top()); }catch(_){}
          sync(); }; }
      /* 「クリックして選択」 — a click on a saved footprint selects it. Bound once, guarded by the tool
         being open, and it does NOT swallow the click: the measure tool still gets its vertex, because
         a click that both selects an object and extends the footprint is what the user asked for when
         the two overlap. Point-in-polygon lives in js/volume3d.js (pickAt) so the test is exact and
         renderer-independent. */
      if(!updateToolPanel._v3dClick){ updateToolPanel._v3dClick=true;
        try{ IntMapGeoEngine.events.on('click',(e)=>{
          try{ if(HOST.toolMode!=='volume') return; const W=window.IntMapVolume3D; if(!W||!W.pickAt) return;
            const ll=e&&e.lngLat; if(!ll) return;
            const hit=W.pickAt(ll.lng,ll.lat);
            if(hit){ W.select(hit===W.selected()?null:hit); try{ HOST.refreshTool(); }catch(_){} }
          }catch(_){}
        }); }catch(_){}
      }
    }
    if(HOST.toolMode==='radius'){
      const r=p.querySelector('#radius-range'), n=p.querySelector('#radius-num'), op=p.querySelector('#radius-op'), pre=p.querySelector('#radius-preset'), col=p.querySelector('#radius-color');
      /* (#R11) When a circle is "active" (just dropped, esp. from a pin / map-click popup), the slider /
         color / opacity edit THAT circle live — not just the defaults for the next one. */
      const applyActive=()=>{ if(!window._activeRadiusId) return; const c=HOST.radiusItems.find(x=>x.id===window._activeRadiusId); if(c){ c.radiusKm=HOST.radiusKm; c.color=HOST.radiusColor; c.opacity=HOST.radiusOpacity; HOST.refreshTool(); } };
      /* (#R15d) Radius input unit toggle (km/mi) — imperial is selectable even when the app default is
         metric. The slider stays km internally; only the number field + its unit follow the toggle. */
      const unitSel=p.querySelector('#radius-unit'); if(unitSel && (window.unitMode==='imperial')) unitSel.value='mi';
      const rImp=()=>!!(unitSel && unitSel.value==='mi');
      const dispVal=(km)=> rImp()? Math.round(km/1.60934*100)/100 : km;
      const refresh=()=>{ const rc=p.querySelector('#rad-c'), ra=p.querySelector('#rad-a'); if(rc) rc.innerHTML=HOST.distHTML(2*Math.PI*HOST.radiusKm); if(ra) ra.innerHTML=HOST.areaHTML(Math.PI*HOST.radiusKm*HOST.radiusKm); };   /* (#R147) radius tile removed */
      const setR=(v,fromInput)=>{ HOST.radiusKm=v; if(!fromInput)n.value=dispVal(v); r.value=Math.min(20000,v); refresh(); applyActive(); };
      r.oninput=()=>setR(Math.max(1,+r.value));
      n.oninput=()=>{ const raw=parseFloat(n.value); if(!isNaN(raw)&&raw>0){ const km=rImp()? raw*1.60934 : raw; setR(km,true); } };
      /* (#R33) −/＋ steppers for the radius (10% per tap, min 1km). */
      { const dec=p.querySelector('#radius-dec'), inc=p.querySelector('#radius-inc');
        const step=(f)=>{ const nv=Math.max(1, Math.round(HOST.radiusKm*f)); setR(nv); };
        if(dec) dec.onclick=()=>step(0.9); if(inc) inc.onclick=()=>step(1.1111); }
      if(unitSel){ unitSel.onchange=()=>{ n.value=dispVal(HOST.radiusKm); }; unitSel.value=rImp()?'mi':'km'; n.value=dispVal(HOST.radiusKm); }
      op.oninput=()=>{ HOST.radiusOpacity=parseFloat(op.value); applyActive(); };
      const markPreset=()=>{ p.querySelectorAll('.rad-preset').forEach(b=>b.classList.toggle('on',(b.getAttribute('data-col')||'').toLowerCase()===HOST.radiusColor.toLowerCase())); };
      col.oninput=()=>{ HOST.radiusColor=col.value; markPreset(); applyActive(); };
      /* R / G / B quick presets (#R7) — one tap sets the circle color; the swatch ring shows the
         active choice. The color picker remains for any custom color. */
      p.querySelectorAll('.rad-preset').forEach(b=>{ b.onclick=()=>{ HOST.radiusColor=b.getAttribute('data-col'); col.value=HOST.radiusColor; markPreset(); applyActive(); }; });
      pre.onchange=()=>{ const v=parseFloat(pre.value); if(v>0) setR(v); };
    }
  }

  async function aiSummarizeArea(){
    if(!HOST.aiGate()) return;
    if(!HOST.hasTurf()){ HOST.aiToast(IntMapLang.t(HOST.lang,'Turf.js unavailable','Turf.js（図形計算）を読み込めませんでした')); return; }
    let inside=null;
    if(HOST.toolMode==='radius'){
      if(!HOST.radiusItems.length){ HOST.aiToast(HOST.t('aiSumNoArea')); return; }
      inside=(lng,lat)=>HOST.radiusItems.some(c=>{ try{ return turf.distance(turf.point(c.center),turf.point([lng,lat]),{units:'kilometers'})<=c.radiusKm; }catch(_){ return false; } });
    } else if(HOST.toolMode==='area'){
      if(HOST.measurePoints.length<3){ HOST.aiToast(HOST.t('aiSumNoArea')); return; }
      let poly; try{ poly=turf.polygon([[...HOST.measurePoints,HOST.measurePoints[0]]]); }catch(_){ HOST.aiToast(HOST.t('aiSumNoArea')); return; }
      inside=(lng,lat)=>{ try{ return turf.booleanPointInPolygon(turf.point([lng,lat]),poly); }catch(_){ return false; } };
    } else { return; }
    const seen=new Set(), picked=[];
    HOST.newsFeatures.forEach(f=>{ const c=f.geometry&&f.geometry.coordinates, p=f.properties||{}; if(!c||!inside(c[0],c[1])) return; const k=p.link||p.title; if(seen.has(k)) return; seen.add(k); picked.push(p); });
    const uniq=picked.slice(0,40);
    if(!uniq.length){ HOST.aiToast(HOST.t('aiSumNoNews')); return; }
    HOST._aiAreaSummarize(uniq,'aiSumTitle');
  }

  /* ══ (#R204) THE RIGHT-CLICK MENU IS GROUPED, NOT LISTED ═══════════════════════════════════════
     「地図を右クリックしたときのポップアップが煩雑になっているから整理して」

     It had grown to fifteen buttons in one flat run with a single divider in the middle, added one
     round at a time (#R8c, #R9, #R15c, #R40, #R42, #R176 …) — so "Street View here" sat next to
     "Terrain & water flow" and nothing said which of them was an action on the point and which
     opened a simulator. Nothing is removed and nothing is renamed: the same fifteen entries are
     put under four headings that say what the group is FOR, in the order a hand reaches for them.

       この地点        — the coordinate itself: ask, look, pin, copy, share, post
       計測            — the two tools that START from the clicked point
       ここの情報      — live lookups about the point: weather, runways
       解析・シミュレーション — the five things that open a model of it

     The heading style (`.ctx-head`) is the one the coordinate line has always used, so this needed
     no CSS. `--sheet-cover` clamping and the scroll cap below already handle a menu taller than the
     visible map, which four extra heading rows make slightly more likely on a phone.

     ══ (#R205) …AND THAT WAS NOT 整理, IT WAS SORTING ══════════════════════════════════════════════
     Reported again, word for word, with the verdict on the round above: 「いや分類しただけで整理とか
     あほか」. Fair — #R204 made twenty rows out of fifteen. The four headings are now BUTTONS: each
     one owns the entries beneath it, every section starts closed, and opening one closes the others.
     The open menu is the coordinate plus four rows. Nothing is removed, nothing is renamed, and the
     `items` array below is byte-for-byte the same list it was — only how it is rendered changed.
     ⚠ the coordinate is its own row (`coord`) rather than being welded to the first heading: it is a
     FACT about the click, not a group you can open, and it has to stay visible when everything is
     collapsed. */
  /* ══ (#R499) THE FOUR THINGS place() USED TO ASK THE DOM EVERY CAMERA FRAME ═══════════════════
     Factory scope rather than inside showContextMenu, because the menu is a singleton and so is the
     bottom sheet it clamps against: a per-open cache would be re-warmed on every right-click and the
     `--sheet-cover` key would be re-read from a computed style each time. See the ⚠ box on place(). */
  /* ⚠ built on first use, not here: tests/news-module-split-checks.test.mjs (#R168) #4 requires a factory body to DECLARE and call
     nothing while it runs (a factory that works at construction time makes the module's cost a
     property of being imported). One MediaQueryList for the life of the page either way. */
  let _mq, _cover=null, _coverKey=null;
  function _mqSmall(){ if(_mq===undefined){ try{ _mq=window.matchMedia(window.IntMapDevice.COMPACT); }catch(_){ _mq=null; } } return _mq; }
  function _rt(){ try{ return window.IntMapRuntime; }catch(_){ return null; } }
  function _boxOf(el){ const R=_rt(); if(R&&R.box) return R.box(el); return el.getBoundingClientRect(); }
  function _sheetCover(mcEl){
    let key=''; try{ key=(mcEl.style.getPropertyValue('--sheet-cover')||'')+'|'+(document.body.className||''); }catch(_){}
    if(_cover!=null&&key===_coverKey) return _cover;
    _coverKey=key;
    try{ _cover=parseFloat(getComputedStyle(mcEl).getPropertyValue('--sheet-cover'))||0; }catch(_){ _cover=0; }
    return _cover; }
  /* a style write invalidates layout even when it assigns the string that is already there (#R311).
     ⚠ the guard compares against the INLINE declaration rather than a remembered copy — reading
     `el.style.left` is a CSSOM read and costs no layout, and a copy would go stale the moment
     anything else wrote to the same box. */
  function _set(el,prop,v){ try{ if(el.style[prop]===v) return; }catch(_){} el.style[prop]=v; }
  function showContextMenu(point,lngLat){
    const m=document.getElementById('ctx-menu'); let mc=_boxOf(document.getElementById('map-container'));   /* (#R210) `let`: place() re-reads it */
    const L=IntMapLang.pick(()=>HOST.lang);
    /* ══ (#R216) THE MENU SAYS WHICH POINT ONCE, AT THE TOP ═══════════════════════════════════════
       「『この地点: 35.986°N 137.863°E / この地点』ってなんやねんネーミングセンス悪すぎ。右クリック
        したときに、『この』『ここの』『ここ』が多すぎて気持ち悪い。」 — and counted, it was: the
       coordinate row said 「この地点」, the first heading said 「この地点」 again, and then eleven of the
       fifteen entries opened with 「ここ」「ここの」「この」. Every one of them was pointing at the same
       fact, which the row at the top already states.
       So the coordinate stands alone (it IS the subject of the menu), the headings name what the
       group is for, and each entry names only what it DOES. Nothing is removed and nothing changes
       behaviour — `items` is the same fifteen actions in the same order. */
    const items=[
      {coord:HOST.fmtLL(lngLat.lng,lngLat.lat),label2:HOST.t('ctxThisPoint')},
      {h:L('Actions','操作','Aktionen','Действия','Acciones'),head:true},
      /* (#R224) on-demand kernel: askHere if it has one, otherwise just open it */
      {label:`${L('Ask Atlas','Atlasに聞く','Atlas fragen','Спросить Atlas','Preguntar a Atlas')}`, action:()=>{ try{ if(window.IntMapAtlas){ window.IntMapAtlas.ensure().then(C=>{ try{ if(C&&C.askHere) C.askHere(lngLat); else if(C&&C.open) C.open(); }catch(_){} }); } else if(window.IntMapConsole&&window.IntMapConsole.askHere) window.IntMapConsole.askHere(lngLat); }catch(_){} }},
      {label:`${icon('person-standing')} ${L('Street View','ストリートビュー','Street View','Просмотр улиц','Street View')}`, action:()=>{ window.IntMapLazy.need('streetView').then(()=>{ try{ window.IntMapStreetView&&window.IntMapStreetView.open({lng:lngLat.lng,lat:lngLat.lat}); }catch(_){} }); }},
      {label:`${icon('pin')} ${HOST.t('ctxDropPin')}`, action:()=>{ const id=HOST.addPin(lngLat.lng,lngLat.lat); HOST.openPinPopup(id); }},
      /* (#R8c) Alt-projection viewer removed (MapLibre renders only Mercator/Globe). (#R9) "Copy link to
         this view" removed per request — the live-permalink hash still restores a reload. */
      {label:`${icon('clipboard')} ${HOST.t('ctxCopy')}`, action:()=>{ try{ navigator.clipboard.writeText(`${lngLat.lat.toFixed(5)}, ${lngLat.lng.toFixed(5)}`); }catch(_){} }},
      /* (#R40/#R42) Share the EXACT current state (position, zoom, projection, base map, layers, time-travel,
         compare) as a link — opens the surfaced IntMapShare panel (link shown + copy + native share). */
      {label:`${icon('link')} ${L('Share the view','表示を共有','Ansicht teilen','Поделиться видом','Compartir la vista')}`, action:()=>{ try{ window.IntMapShare&&window.IntMapShare.open(); }catch(_){} }},
      {label:`${icon('chat')} ${HOST.t('ctxPostHere')}`, action:()=>{ if(!HOST.requireLogin()) return; HOST.pendingPostLoc=[lngLat.lng,lngLat.lat]; HOST.communityAddArmed=false; HOST.openComposeModal(); }},
      {h:L('Measure','計測','Messen','Измерение','Medir'),head:true},
      {label:`${icon('ruler')} ${HOST.t('ctxMeasureFrom')}`, action:()=>{ if(HOST.toolMode!=='measure') HOST.setTool('measure'); HOST.measurePoints=[[lngLat.lng,lngLat.lat]]; HOST.refreshTool(); updateToolPanel(); }},
      {label:`${icon('radius')} ${L('Draw a radius','半径を描く','Radius zeichnen','Начертить радиус','Dibujar un radio')}`, action:()=>{ try{ window._radiusFromPoint(lngLat.lng,lngLat.lat); }catch(_){} }},
      {h:L('Live info','現地の情報','Aktuelle Infos','Данные на месте','Datos en vivo'),head:true},
      /* (place-dossier · place-card-unify) the ONE place card — what the map knows about this point and what is happening there
         now (js/place-dossier.js, fetched by this click). «Place profile» and «Right now» were two entries opening two cards for
         the same point; its other doors are the search card, «Here, now» on the phone sheet's home, the installed icon's
         shortcut, the share sheet and Atlas's research.placeProfile / research.hereNow */
      {label:`${icon('note')} ${L('About the place','地点について')}`, action:()=>{ import('./place-dossier.js').then(m=>m.openPlaceDossier(HOST,{lng:lngLat.lng,lat:lngLat.lat})).catch(()=>{ try{ HOST.imToast(L('The place profile could not be loaded','地点プロファイルを読み込めませんでした')); }catch(_){} }); }},
      /* (community-next) «something on the map is wrong here» — js/map-corrections.js, fetched by this click (its doors are this
         entry, the place profile card and Atlas's corrections.report); the card attaches the point, the view and the year */
      {label:`${icon('flag')} ${L('Report a map error','地図の誤りを報告')}`, action:()=>{ import('./map-corrections.js').then(m=>m.openCorrection(HOST,{lng:lngLat.lng,lat:lngLat.lat})).catch(()=>{ try{ HOST.imToast(L('The report form could not be loaded','報告フォームを読み込めませんでした')); }catch(_){} }); }},
      {label:`${icon('cloud-sun')} ${L('Weather (live)','天気（最新）','Wetter (aktuell)','Погода (сейчас)','El tiempo (ahora)')}`, action:()=>{ try{ window.IntMapWeather&&window.IntMapWeather.open(lngLat); }catch(_){} }},
      {label:`${icon('plane')} ${L('Find runways','滑走路を検索','Landebahnen suchen','Найти ВПП','Buscar pistas')}`, action:()=>{ try{ window.RunwaySearch&&window.RunwaySearch.open(lngLat); }catch(_){} }},
      {h:L('Analysis & simulation','解析・シミュレーション','Analyse & Simulation','Анализ и моделирование','Análisis y simulación'),head:true},
      {label:`${icon('antenna')} ${L('Line of sight (radar shadow)','見通し線解析（レーダー死角）','Sichtlinie (Radarschatten)','Линия видимости (радиотень)','Línea de visión (sombra de radar)')}`, action:()=>{ window.IntMapLazy.need('los').then(()=>{ try{ window.IntMapLOS&&window.IntMapLOS.open(lngLat); }catch(_){} }); }},
      {label:`${icon('target')} ${L('Reachable area (drive/walk/cycle)','到達圏（車/徒歩/自転車）','Erreichbarkeit (Auto/Fuß/Rad)','Зона доступности (авто/пешком/вело)','Área alcanzable (coche/pie/bici)')}`, action:()=>{ try{ window.IntMapIsochrone&&window.IntMapIsochrone.open(lngLat); }catch(_){} }},
      /* (#R176) The three simulators this round added. They live HERE and in Atlas — not in the Measure
         menu, which is where the drone planner was and which the user rejected outright. */
      {label:`${icon('mountain')}${icon('drop')} ${L('Terrain & water flow','地形編集・水流シミュレーター','Gelände & Wasser bearbeiten','Рельеф и водоток','Terreno y flujo de agua')}`, action:()=>{ window.IntMapLazy.need('terrainWater').then(()=>{ try{ window.IntMapTerrainWater&&window.IntMapTerrainWater.open({lng:lngLat.lng,lat:lngLat.lat}); }catch(_){} }); }},
      /* (#R232) 🌐 removed with the panel header's — same feature, same instruction. */
      {label:`${L('Earthquake simulator (set as epicentre)','地震シミュレーター（震源に設定）','Erdbeben-Simulator (als Epizentrum)','Симулятор землетрясений (как эпицентр)','Simulador de terremotos (como epicentro)')}`, action:()=>{ window.IntMapLazy.need('seismic').then(()=>{ try{ window.IntMapSeismic&&window.IntMapSeismic.open({lng:lngLat.lng,lat:lngLat.lat}); }catch(_){} }); }},
      /* ⚠ (#R298) THE PANEL OPENS ON THE POINT THAT WAS TAPPED, not on the map centre and then the
         point. `open()` with no argument names the camera's centre in its own heading, so between
         the two calls the reader was shown numbers for a place they did not pick. */
      {label:`${icon('sunset')} ${L('Sunlight hours & shade','日照時間・影を解析','Sonnenstunden & Schatten','Часы солнца и тени','Horas de sol y sombra')}`, action:()=>{ window.IntMapLazy.need('sun').then(()=>{ try{ if(window.IntMapSun){ window.IntMapSun.open({lng:lngLat.lng,lat:lngLat.lat}); if(window.IntMapSun.analysePoint) window.IntMapSun.analysePoint(lngLat.lng,lngLat.lat); } }catch(_){} }); }},
      /* (#R208) 「ある地点からの星空」— the all-sky view a person standing here has, with the skyline
         measured off the DEM so the ground really does hide the part of the sky it hides. */
      /* ══ (#R255) ONE ENTRY, TWO VIEWS — THE SWITCH IS THE PANEL'S OWN ══════════════════════════════
         「星空を見ると立って星空を見るは同じものに統合しろ。切り替えボタンで切り替わるように。」
         #R214 added the standing view as a SECOND menu item on the argument that «a mode hidden
         inside a panel is not the point». The panel has carried a labelled dome/stand segmented
         control in its header ever since (js/night-sky.js, `.ns-modes`), so the second entry was two
         doors into one room — and the room already had the switch.
         ⚠ NOTHING IS REMOVED. Both views, the keyboard controls, `IntMapNightSky.setMode` and Atlas's
         `standHere` / `skyStanding` spellings are untouched; only the duplicate door is. The panel
         opens in whichever view was last used, so «stand» is one click away and stays chosen. */
      {label:`${icon('sparkle')} ${L('Night sky','星空を見る','Sternhimmel','Звёздное небо','El cielo nocturno')}`, action:()=>{ window.IntMapLazy.need('nightSky').then(()=>{ try{ window.IntMapNightSky&&window.IntMapNightSky.open({lng:lngLat.lng,lat:lngLat.lat}); }catch(_){} }); }},
      /* (#R15c) Sea-route feature removed per request — repeatedly mis-routed (shallow endpoints / linear /
         cut across land). The IntMapRoute engine stays defined but is no longer reachable from the UI. */
      ...(HOST.userPins.length?[{divider:true},{label:`${icon('trash')} ${HOST.t('ctxClearPins')} (${HOST.userPins.length})`, action:HOST.clearAllPins}]:[])
    ];
    /* ══ (#R205) THE HEADINGS BECAME THE MENU ═══════════════════════════════════════════════════════
       Each `head` opens a section that holds the entries after it; every section starts CLOSED and
       only one is open at a time, so the popup is the coordinate + four rows (+ the pin row when
       there are pins) instead of twenty. `items` and its indices are untouched — the button's
       `data-act` is still its position in that array, for the reason in the ⚠ below — so nothing
       about what the menu DOES changed.
       ⚠ the button's index is its position in `items`, taken from the map's own index — `indexOf`
       returns the FIRST equal element, which two identically-labelled entries would collide on. */
    let html='', open=false, gi=0;
    items.forEach((it,i)=>{
      if(it.coord){ html+=`<div class="ctx-coord" title="${IntMapSafe.html(it.label2||'')}">${icon('pin')} ${IntMapSafe.html(it.coord)}</div>`; return; }
      if(it.head){ if(open) html+='</div>'; gi++; open=true;
        html+=`<button class="ctx-grp" data-grp="${gi}" aria-expanded="false"><span>${IntMapSafe.html(it.h)}</span><span class="ctx-chev">${icon('chevronR')}</span></button>`
             +`<div class="ctx-sec" data-sec="${gi}" hidden>`; return; }
      if(it.divider){ if(open){ html+='</div>'; open=false; } html+=`<div class="ctx-divider"></div>`; return; }
      html+=`<button data-act="${i}">${it.label}</button>`;
    });
    if(open) html+='</div>';
    m.innerHTML=html;
    m.querySelectorAll('button[data-act]').forEach(b=>{ b.onclick=()=>{ const i=+b.getAttribute('data-act'); items[i].action(); m.style.display='none'; }; });
    m.querySelectorAll('.ctx-grp').forEach(b=>{ b.onclick=()=>{
      const g=b.getAttribute('data-grp'), sec=m.querySelector(`.ctx-sec[data-sec="${g}"]`), was=b.getAttribute('aria-expanded')==='true';
      m.querySelectorAll('.ctx-grp').forEach(o=>o.setAttribute('aria-expanded','false'));
      m.querySelectorAll('.ctx-sec').forEach(o=>{ o.hidden=true; });
      if(!was){ b.setAttribute('aria-expanded','true'); if(sec) sec.hidden=false; }
      /* re-clamp: the menu just changed height and may now hang off the bottom */
      try{ const R=_rt(); if(R&&R.remeasure) R.remeasure(m); }catch(_){}   /* (#R499) WE changed it — do not wait for the observer */
      try{ place(); }catch(_){}
    }; });
    m.style.display='block';
    try{ const R=_rt(); if(R&&R.remeasure) R.remeasure(m); }catch(_){}     /* (#R499) a menu that was just rebuilt is a new size */
    place();
    /* (#R17) On mobile the bottom sheet covers the lower map; clamp the menu into the VISIBLE area above it
       (and cap its height so a long menu scrolls) — it was overflowing behind the sheet / off-screen.
       (#R205) …and it is a function now, because expanding a section changes the height after the fact. */
    /* ══ ⚠⚠⚠ (#R499) THE WRITE→READ→WRITE SANDWICH, ON EVERY CAMERA FRAME ════════════════════════
       #R210 made the menu follow the point rather than the screen — correct, and it put `place()` on
       the camera. #R234 registered it in the WRITE phase and said why. What neither noticed is what
       the body does in that phase, once per frame, for as long as the menu is open:
           getBoundingClientRect(#map-container)   ← read
           getComputedStyle(#map-container)        ← read (a style recalculation, not a cheap one)
           m.style.maxHeight = …                   ← WRITE, unconditionally, the same string as before
           m.getBoundingClientRect()               ← read — now FORCED, by the write above it
           m.style.left/top = …                    ← write
       That is the exact shape js/runtime.js's header exists to remove, hidden inside one callback
       where the phase split could not see it — and it is the shape #R498 found in the crosshair.
       Every input is now taken the way #R498 took the crosshair's:
         · the container's box and the menu's own box from the observer (js/runtime.js §5), so a
           frame in which nothing resized asks the DOM nothing at all;
         · `--sheet-cover` from the INLINE declaration string plus `body.className` — a CSSOM read
           that costs no recalculation — with the computed value re-taken only when that key moves
           (js/mobile-ui.js writes the declaration, js/playground.js overrides it with !important);
         · the media query held as ONE MediaQueryList instead of being re-created per frame;
         · and all four writes guarded, because assigning the string that is already there still
           invalidates layout — which is what made the read after it a forced one.
       ⚠ THE PLACEMENT IS UNCHANGED. Same clamps, same `availBottom`, same anchor re-projection.
       ⚠ A CHANGE THIS FUNCTION CAUSES ITSELF IS NOT OBSERVED IN TIME, so the two callers that know
       they changed the menu — opening it, and expanding a section — say `remeasure` first. */
    function place(){
      /* (#R210) re-read: this now runs on every map move AND on window resize, so a rect captured
         at open time would clamp against a container size that no longer exists. */
      try{ const r=_boxOf(document.getElementById('map-container')); if(r&&r.width) mc=r; }catch(_){}
      let availBottom=mc.height; try{ const mcEl=document.getElementById('map-container'); const cover=_sheetCover(mcEl); const _m=_mqSmall(), isM=!!(_m&&_m.matches); if(isM&&cover>0){ availBottom=mc.height-cover-8; _set(m,'maxHeight',Math.max(160,availBottom-56)+'px'); _set(m,'overflowY','auto'); } else { _set(m,'maxHeight',''); _set(m,'overflowY',''); } }catch(_){}
      const rect=_boxOf(m);
      /* ══ (#R210) THE MENU BELONGS TO THE POINT, NOT TO THE SCREEN ═════════════════════════════
         「右クリック時のポップアップは、画面に固定ではなく地点に固定するように。」 It was placed once at
         the pixel the pointer was over and then stayed there while the map moved underneath, so
         the coordinate at the top of it stopped describing what it was sitting on. Re-project the
         lngLat each time instead; `point` is only the fallback for a frame where the renderer
         cannot answer (engine swap, style reload). The clamping below is unchanged — a menu
         anchored near the edge still has to stay on screen. */
      let anchor=point;
      try{ const pj=IntMapGeoEngine&&IntMapGeoEngine.coords.project([lngLat.lng,lngLat.lat]);
        if(pj&&isFinite(pj.x)&&isFinite(pj.y)) anchor=pj; }catch(_){}
      let x=anchor.x, y=anchor.y;
      if(x+rect.width>mc.width) x=mc.width-rect.width-8;
      if(y+rect.height>availBottom) y=availBottom-rect.height-8;
      _set(m,'left',Math.max(8,x)+'px'); _set(m,'top',Math.max(8,y)+'px');
    }
    /* (#R210) …and it keeps following. Registered ONCE on the element (the menu is a singleton and
       every closer in the app just sets display:none), so the handler is inert whenever it is
       hidden and there is nothing to unsubscribe. `_ctxPlace` is re-pointed by each open, so the
       listener always drives the CURRENT menu's placement rather than the first one's. */
    m._ctxPlace=place;
    if(!m._ctxFollow){
      m._ctxFollow=()=>{ try{ if(m.style.display==='block'&&m._ctxPlace) m._ctxPlace(); }catch(_){} };
      /* ⚠ (#R234) ONE camera subscription for the whole program (js/runtime.js), not a fifth pair of
         `events.on` here — and it is registered in the WRITE phase because `place()` measures the menu
         (`getBoundingClientRect`) and then sets `left`/`top`. The guard inside means the hidden menu
         costs a function call and nothing else, which is what it cost before. */
      try{ const R=window.IntMapRuntime;
        if(R) R.onCamera('toolpanel.ctxmenu',m._ctxFollow);
        else { const E=IntMapGeoEngine;
          ['move','zoom','rotate','pitch','resize'].forEach(ev=>{ try{ E.events.on(ev,m._ctxFollow); }catch(_){} }); }
      }catch(_){}
      try{ window.addEventListener('resize',m._ctxFollow); }catch(_){}
    }
  }

  /* The names index.html still calls: it keeps a hoisted shim for each (#R168). */
  return { updateToolPanel, buildToolFeatures, showContextMenu };
}
