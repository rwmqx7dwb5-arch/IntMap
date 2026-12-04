/* ============================================================================
 *  IntMap · Atlas — the full-control action surface — real UI controls and module methods  (#R199)
 * ----------------------------------------------------------------------------
 *  How Atlas presses the app's own buttons: the kernel-first execution path (#R82), the control
 *  finder/executor and its catalogue, the window.IntMap* module method dispatcher, and the UI-name sweep
 *  that reports controls Atlas cannot name (window.IntMapUIAudit).
 *
 *  Lifted out of js/atlas-console.js's 105-line block verbatim (#R199). It is a REAL ES module:
 *  nothing registers it on window.IntMapModules and nothing depends on load order — js/atlas-console.js
 *  names it in an `import`, so the bundler resolves the binding and orders the graph.
 *
 *  Everything the block used to read from the console's closure arrives through `CTX` (and the app's
 *  live host through `HOST`), rebound below under the ORIGINAL names so the body stays byte-identical.
 *  tests/atlas-console-kernel-checks.test.mjs (#R199) re-derives that byte-identity from the two files on every commit.
 * ==========================================================================*/
import { IntMapSafe } from './safe-html-module.js';
import { everyTick } from './runtime.js';   /* (#R408) the one timer wheel — see js/runtime.js */
import { IntMapLang } from './lang-registry.js';
import { worldObjects } from './atlas-world-objects.js';   /* (world-objects) a volcano's record, named by the same ref as every other real-world object */
const WO = worldObjects;   /* the one session index (js/atlas-world-objects.js) */
import { icon } from './icons.js';   /* (icon-system) the one icon set — js/icons.js */
import { R, note, warn } from './atlas-legacy-result.js';   /* (atlas-result-module) the capability reply and its two sentences, imported rather than handed in as K.R / K.note / K.warn */
export function makeAtlasControls(HOST, CTX) {
  const L=CTX.L, _ctlTogHtml=CTX._ctlTogHtml, esc=CTX.esc;
    /* ---- generic UI helpers for the full-control action set ---- */
    const clickId=id=>{ const el=document.getElementById(id); if(el){ el.click(); return true; } return false; };
    /* (#R82) kexec = run an OS KERNEL command directly (the inverted path: Atlas → kernel → engine, no UI-click
       simulation), falling back to a UI click only if the kernel/command isn't available. Both Atlas and the UI
       button converge on the SAME registered command. */
    const kexec=(cmd,fallbackBtnId,params)=>{ try{ if(window.IntMapOS&&window.IntMapOS.has&&window.IntMapOS.has(cmd)){ const r=window.IntMapOS.exec(cmd,{source:'atlas',params}); return !(r&&r.ok===false); } }catch(_){} return fallbackBtnId?clickId(fallbackBtnId):false; };
    function setSel(id,val){ const el=document.getElementById(id); if(!el) return false; el.value=val; el.dispatchEvent(new Event('change',{bubbles:true})); return true; }
    /* ---- (#R42d) UNIVERSAL control layer so Atlas can operate ANY control in IntMap, not just the enumerated
       semantic actions ("all actions, literally"). It fuzzy-matches a target name/id against EVERY button,
       checkbox/radio, select, slider and text input in the live DOM (visible OR inside a closed panel — direct
       DOM ops + dispatched events still run the real handler) and clicks/sets/toggles it. ---- */
    function _assocLabel(el){ try{ if(el.id){ const l=document.querySelector('label[for="'+el.id+'"]'); if(l) return l.textContent||''; } const grp=el.closest&&(el.closest('.setting-group')||el.closest('label')); if(grp&&grp!==el){ const l=grp.tagName==='LABEL'?grp:grp.querySelector('label'); if(l) return l.textContent||''; } let p=el.previousElementSibling; let k=0; while(p&&k++<2){ if(p.tagName==='LABEL') return p.textContent||''; p=p.previousElementSibling; } }catch(_){} return ''; }
    function _ctlLabel(el){ const opts=(el.tagName==='SELECT')?'':(el.textContent||''); return ((el.id||'')+' '+opts+' '+_assocLabel(el)+' '+(el.getAttribute&&(el.getAttribute('title')||'')||'')+' '+(el.getAttribute&&(el.getAttribute('aria-label')||'')||'')+' '+(el.getAttribute&&(el.getAttribute('data-i18n')||el.getAttribute('data-i18n-title')||'')||'')+' '+(el.placeholder||'')).toLowerCase().replace(/\s+/g,' ').trim(); }
    /* (atlas-screen-reach) WHAT `control` CAN PRESS, AS ONE SELECTOR — and the same one `IntMapUIAudit.reach()` measures the
       page against, so a control the page builds that this list misses is counted instead of being invisible to both. */
    const _CTL_SEL='button, input, select, textarea, [role="button"], [role="option"], [role="switch"], [role="radio"], [role="checkbox"], [role="tab"], [role="menuitem"], summary, a[href^="#"], .view-btn, .mode-btn, .ios-segment-btn, .dash-nav-btn, .lyr-head';
    function _ctlEls(){ return [].slice.call(document.querySelectorAll(_CTL_SEL)); }
    function findControl(target){ const q=String(target||'').toLowerCase().trim(); if(!q) return null; let best=null,bs=0; const all=[];
      _ctlEls().forEach(el=>{ if(el.disabled) return; if((el.type==='checkbox'||el.type==='radio')&&el.closest&&el.closest('#layer-dropdown')) return; /* layers use the `layer` action */ const id=(el.id||'').toLowerCase(); const lab=_ctlLabel(el); let sc=0;
        if(id&&id===q) sc=100; else if(lab===q) sc=96; else if(id&&q===id.replace(/^(btn-|cb-|setting-|dl-)/,'')) sc=92;
        else if(lab.indexOf(q)>=0&&q.length>1) sc=62+Math.min(22,q.length); else if(id&&id.indexOf(q)>=0&&q.length>2) sc=58;
        else { const qt=q.split(/\s+/).filter(w=>w.length>1); if(qt.length){ const hit=qt.filter(w=>lab.indexOf(w)>=0||id.indexOf(w)>=0).length; if(hit) sc=45*hit/qt.length; } }
        if(sc>0 && el.offsetParent===null) sc*=0.6; /* prefer a VISIBLE control over a hidden duplicate (e.g. desktop btn vs mobile proxy); hidden still wins if it's the only match (settings in a closed modal) */
        if(sc>0) all.push({el:el, sc:sc});
        if(sc>bs){ bs=sc; best=el; } });
      /* ⚠ (#R320) …AND WHAT THE RUNNER-UP SCORED. `doControl` used to take `best` whatever the
         field looked like, so "settings" with four near-identical matches pressed one of them and
         reported success. §14: 「複数候補が近い場合は勝手に一つを選ばない」. The THRESHOLD is a
         ratio, not a constant: an exact id (100) next to a word match (62) is not a tie, and two
         label matches at 62 and 61 are. Hidden duplicates are already discounted ×0.6 above, so a
         desktop button and its mobile proxy do not read as a tie either. */
      all.sort(function(a2,b2){ return b2.sc-a2.sc; });
      const near=all.filter(function(c){ return c.sc>=22 && c.sc>=bs*0.92; });
      _lastControlField={ best:best, score:bs, near:near, all:all };
      return bs>=22?best:null; }
    /* ══ (atlas-outward-effects) WHAT PRESSING IT DOES — DECLARED BY THE ELEMENT, NOT LISTED HERE ════════════════
       `data-effect` on the control itself: 'outward' (sends or publishes something on the reader's behalf — a post,
       a vote, feedback, an email, a credential change), 'destructive' (deletes what cannot be restored), 'private'
       (writes only the reader's own state, undoable), 'none' (a shared handler's branch that writes nothing).
       ⚠ THIS FILE HOLDS NO LIST OF DANGEROUS BUTTONS (.agents/rules/no-ad-hoc-hardcoding.md): the markup that
       wires a write says what it writes, and tests/atlas-outward-effects-checks.test.mjs refuses a click/change/Enter
       handler that reaches a Supabase write, an rpc, an auth change or a POSTed Edge Function while its element
       declares nothing. js/atlas-executor.js 4b asks controlEffect() BEFORE anything is pressed. */
    function _effectOf(el){ try{ return String((el&&el.getAttribute&&el.getAttribute('data-effect'))||'').trim().toLowerCase(); }catch(_){ return ''; } }
    function controlEffect(a){ try{ return _effectOf(findControl(a&&a.target)); }catch(_){ return ''; } }
    /* the field the last findControl() saw — read by doControl to answer `ambiguous_target`, and by
       controlCatalog to rank. Not state: it is overwritten by every call and read only right after. */
    let _lastControlField=null;
    function controlCandidates(target){ try{ findControl(target); const f=_lastControlField;
      if(!f||f.near.length<2) return [];
      return f.near.slice(0,6).map(function(c){ const el=c.el;
        return { id:el.id||'', label:String(_assocLabel(el)||el.textContent||'').replace(/\s+/g,' ').trim().slice(0,48), score:Math.round(c.sc) }; });
    }catch(_){ return []; } }
    function doControl(a){ const el=findControl(a.target);
      /* ⚠ (#R320) SEVERAL THINGS MATCH — WHICH ONE? Returning the top score was how a request for
         one control pressed another and reported success. The candidates travel back in `meta` so
         the kernel can answer `needs_input` with them (js/atlas-capabilities.js, `control`). */
      if(el){ const cand=(_lastControlField&&_lastControlField.near.length>=2)?controlCandidates(a.target):[];
        if(cand.length>=2) return R(false, warn(L('Several controls match','複数の操作対象が一致します','Mehrere Bedienelemente passen','Совпадает несколько элементов','Coinciden varios controles')+': '+esc(cand.map(function(c){ return c.label||c.id; }).join(' · '))), {meta:{code:'ambiguous_target', candidates:cand}}); }
      if(!el) return R(false, warn(L('Control not found','操作対象が見つかりません','Steuerung nicht gefunden','Элемент не найден','Control no encontrado')+': '+esc(a.target||'')));
      const tag=el.tagName.toLowerCase(), nm=esc(a.target||el.id||(el.textContent||'').trim().slice(0,24));
      /* (atlas-outward-effects) what pressing it DOES, as the element itself declares it — carried in the result so
         the turn record says «this sent something» rather than only «a control was pressed». The decision to ask the
         reader first was taken BEFORE this line, by js/atlas-executor.js 4b through controlEffect() above. */
      const _eff=_effectOf(el), X=_eff?{meta:{effect:_eff}}:null;
      /* ⚠ FOUR OTHER CASES FALL BACK TO THIS FUNCTION (a layer name, a tool name, an unknown action type in
         js/atlas-console.js) and none of them is `system.control`, so the executor asked none of them what the
         element does. A fallback that lands on a control declaring it sends or deletes does not press it: the
         one road to such a control is the `control` action (a.type), whose effect 4b has already judged. */
      if((_eff==='outward'||_eff==='destructive')&&a.type!=='control') return R(false, warn(esc(L('“{x}” sends or deletes something, so it is pressed only when it is named as a control.','「{x}」は送信または削除を行うため、操作対象として名指しされたときだけ押します。','„{x}“ sendet oder löscht etwas und wird nur gedrückt, wenn es als Bedienelement genannt wird.','«{x}» отправляет или удаляет данные и нажимается, только когда названо как элемент управления.','«{x}» envía o elimina algo, así que solo se pulsa cuando se nombra como control.').split('{x}').join(a.target||el.id||''))), X);
      try{
        if(tag==='select'){ if(a.value!=null){ const v=String(a.value).toLowerCase(); const opts=[].slice.call(el.options); const o=opts.find(o=>String(o.value).toLowerCase()===v)||opts.find(o=>(o.textContent||'').toLowerCase().indexOf(v)>=0); if(!o) return R(false, warn(nm+': '+L('option not found','選択肢なし','Option fehlt','нет варианта','sin opción')+' "'+esc(a.value)+'"')); el.value=o.value; el.dispatchEvent(new Event('change',{bubbles:true})); } return R(true, note('✓ '+nm+(a.value!=null?(' = '+esc(a.value)):'')), X); }
        if(el.type==='checkbox'||el.type==='radio'){ const want=(a.on!=null)?(a.on!==false):!el.checked; if(el.checked!==want){ el.checked=want; el.dispatchEvent(new Event('change',{bubbles:true})); } return R(el.checked===want, note('✓ '+nm+': '+(want?'on':'off'))+_ctlTogHtml(a.target||el.id,el), X); }   /* (#R152) attach an on/off switch for any checkbox control */
        if(el.type==='range'||el.type==='number'){ if(a.value!=null){ el.value=a.value; el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true})); } return R(true, note('✓ '+nm+(a.value!=null?(' = '+esc(a.value)):''))); }
        /* (#R77) dated-layer date/month inputs (「気温レイヤーの日付を2023-06-01に」) were unreachable — click() did nothing useful */
        if(el.type==='date'||el.type==='month'){ if(a.value!=null){ let v=String(a.value).trim(); if(el.type==='month') v=v.slice(0,7); else v=v.slice(0,10);
            el.value=v; el.dispatchEvent(new Event('input',{bubbles:true})); el.dispatchEvent(new Event('change',{bubbles:true}));
            return R(el.value===v, el.value===v?note('✓ '+nm+' = '+esc(v)):warn(nm+': '+L('value rejected (out of range?)','値が受理されません（範囲外？）','Wert abgelehnt','значение отклонено','valor rechazado')+' '+esc(v))); }
          return R(true, note('✓ '+nm)); }
        if(tag==='textarea'||(tag==='input'&&(!el.type||/^(text|search|email|url)$/.test(el.type)))){ if(a.value!=null){ el.focus(); el.value=a.value; el.dispatchEvent(new Event('input',{bubbles:true})); if(a.submit!==false){ el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',keyCode:13,bubbles:true})); } } return R(true, note('✓ '+nm), X); }
        el.click(); return R(true, note('✓ '+nm), X);
      }catch(_){ return R(false, warn(nm)); } }
    /* Compact catalog of the main controls (buttons + selects), fed to the AI so it can target ANY of them by
       name via {"type":"control",...}. Layer checkboxes are omitted (the `layer` action covers them). */
    const CTL_MAX=140;
    /* how well one catalogue LINE answers the request. The same words `findControl` scores, so the
       list the planner is shown and the control it would reach cannot disagree. */
    function _ctlRelevance(line, q){ const l=String(line).toLowerCase();
      if(l.indexOf(q)>=0) return 100;
      let sc=0; q.split(/[\s,、。]+/).forEach(function(w){ if(w.length>1&&l.indexOf(w)>=0) sc+=20; });
      return sc; }
    /* ══ (atlas-outward-effects) A FIELD'S NAME, AND WHAT MAY NOT BECOME ONE ═════════════════════════════════════
       This line used to read `label || title || placeholder || id`, and this catalogue goes to the MODEL. The delete-
       account dialog (js/auth-ui.js) sets its field's placeholder to the reader's own address, so the address rode
       into every prompt the dialog was open for. The order is now the element's authored names — aria-label, its
       <label>, its data-i18n key, its title — and the placeholder only as a last resort, and NEVER for a field that
       holds personal information: an email/password/tel type, or an autocomplete token naming the person. That is a
       property of the field, so it covers every such field, not the one that was found. */
    const _PERSONAL_AC=/(^|\s)(email|username|current-password|new-password|one-time-code|tel|tel-[a-z-]+|name|given-name|family-name|additional-name|nickname|street-address|address-line\d|postal-code|bday[a-z-]*|cc-[a-z-]+)(\s|$)/;
    function _isPersonalField(el){ try{ const ty=String(el.getAttribute('type')||el.type||'').toLowerCase(); if(ty==='email'||ty==='password'||ty==='tel') return true;
      return _PERSONAL_AC.test(String(el.getAttribute('autocomplete')||'').toLowerCase()); }catch(_){ return true; } }
    function _fieldName(el){ const g=k=>(el.getAttribute&&el.getAttribute(k))||'';
      return g('aria-label')||_assocLabel(el)||g('data-i18n')||g('title')||(_isPersonalField(el)?'':(el.placeholder||''))||el.id||''; }
    function controlCatalog(forRequest){ try{ const seen=new Set(), out=[];
      _ctlEls().forEach(el=>{ const tag=el.tagName.toLowerCase(); if(el.type==='checkbox'||el.type==='radio') return; if(el.closest&&el.closest('#layer-dropdown')&&tag!=='select') return;
        let nm=(tag==='select'||tag==='input'||tag==='textarea')?_fieldName(el):((el.textContent||'').replace(/\s+/g,' ').trim()||(el.getAttribute&&(el.getAttribute('title')||el.getAttribute('aria-label')||''))||el.id||''); nm=String(nm).replace(/\s+/g,' ').slice(0,28).trim(); if(!nm||nm.length<2) return;
        const key=(el.id||nm).toLowerCase(); if(seen.has(key)) return; seen.add(key);
        out.push(nm+(el.id?(' [#'+el.id+']'):'')+(tag==='select'?' (select)':'')); });
      /* ⚠⚠ (#R320) THIS USED TO BE `out.slice(0,140)` — DOM ORDER. Which controls existed for the
         planner was decided by where they happened to sit in the document, and #R318's audit listed
         that as one of the five disagreeing catalogues: a control at position 141 was, to Atlas, a
         control IntMap did not have. Two things changed and both matter:
           · when a REQUEST is given, the population is SCORED against it and the best are kept —
             the same scorer `findControl` uses, so what is offered is what would be found;
           · whatever is dropped is COUNTED and SAID. A silently truncated list reads to the model
             as a complete one, which is the whole mechanism this round is removing.
         ⚠ THE CAP ITSELF STAYS, because the prompt has a real byte budget (ai-proxy MAX_SYSTEM).
         A cap that ADMITS what it dropped is a budget; one that does not is a hole. */
      let kept=out, dropped=0;
      if(out.length>CTL_MAX){
        const q=String(forRequest||'').toLowerCase().trim();
        if(q){ const scored=out.map(function(o){ return { o:o, sc:_ctlRelevance(o, q) }; });
          scored.sort(function(a2,b2){ return b2.sc-a2.sc; });
          kept=scored.slice(0,CTL_MAX).map(function(x){ return x.o; }); }
        else kept=out.slice(0,CTL_MAX);
        dropped=out.length-kept.length;
      }
      return kept.join('; ')+(dropped?('  … and '+dropped+' more on-screen control(s) not listed here — name one and it will still be found'):''); }catch(_){ return ''; } }
    /* ==== (#R77) FULL UI⇄Atlas integration ("IntMapのUIすべてとAtlasが統合されるように" / vision §1·§17·第六段階).
       Measured baseline: 538 interactive elements, 192 had NO accessible name — unreachable by any Atlas path
       (128 favourite ★ per layer row, 21 legend-close ×, per-layer date inputs, opacity sliders, unlabeled
       checkboxes). Fix = a NAMING SWEEP that derives an aria-label from each element's real context (its layer
       row text, its legend's title, its container heading). aria-label feeds _ctlLabel/findControl directly, so
       named = reachable via {"type":"control"} — and the sweep re-runs periodically, so elements created later
       (legends open lazily) and FUTURE features are integrated the moment they appear (§17). ==== */
    function _rowLbl(el){ try{ const row=el.closest&&(el.closest('.lyr-row')||el.closest('label')); if(!row) return '';
      const sp=row.querySelector('span[data-i18n], span.ec-lbl, span[id$="-lbl"], .geo-label')||row.querySelector('span');
      return String((sp?sp.textContent:row.textContent)||'').replace(/\s+/g,' ').trim().slice(0,40); }catch(_){ return ''; } }
    /* (#R466) every name the sweep writes is STAMPED as its own, so a language change can take back
       exactly what this function wrote and nothing that any other file authored deliberately. */
    function _name(el,txt){ try{ el.setAttribute('aria-label',txt); el.setAttribute('data-imname','1'); }catch(_){} }
    function _uiNameSweep(){ try{ const jp=HOST.lang==='jp';
      document.querySelectorAll('button.lyr-star:not([aria-label])').forEach(b=>{ const l2=_rowLbl(b); if(l2) _name(b,(IntMapLang.t(HOST.lang,'favorite: ','お気に入り: ','Favorit: ','избранное: ','favorito: '))+l2); });
      document.querySelectorAll('input.lyr-op:not([aria-label])').forEach(i2=>{ const l2=_rowLbl(i2); if(l2) _name(i2,(IntMapLang.t(HOST.lang,'opacity: ','不透明度: ','Deckkraft: ','непрозрачность: ','opacidad: '))+l2); });
      document.querySelectorAll('input.dl-date:not([aria-label])').forEach(i2=>{ let l2=_rowLbl(i2);
        if(!l2){ const lg=i2.closest('[id^="data-legend-"]'); if(lg) l2=lg.id.replace(/^data-legend-/,''); }   /* date inputs live in the layer's LEGEND, not its row */
        if(l2) _name(i2,(IntMapLang.t(HOST.lang,'date: ','日付: ','Datum: ','дата: ','fecha: '))+l2); });
      document.querySelectorAll('#layer-dropdown input[type=checkbox]:not([aria-label])').forEach(i2=>{ const l2=_rowLbl(i2); if(l2) _name(i2,l2); });
      document.querySelectorAll('button.layer-popup-x:not([aria-label])').forEach(b=>{ let nm2='';
        const box=b.closest('[id^="data-legend-"]')||b.closest('[id$="-legend"]')||b.closest('[id^="legend"]')||b.closest('.layer-popup')||b.closest('.data-legend');
        if(box){ /* first heading candidate that contains REAL text (skip the ⋮⋮ drag handle) */
          let t3=''; try{ [].slice.call(box.querySelectorAll('b, strong, .lgd-t, span')).some(h=>{ const x2=String(h.textContent||'').replace(/\s+/g,' ').trim(); if(/\p{L}/u.test(x2)&&x2.length>=2){ t3=x2; return true; } return false; }); }catch(_){}
          nm2=(t3||String(box.id||'').replace(/^data-legend-/,'')).slice(0,32); }
        _name(b,(IntMapLang.t(HOST.lang,'close legend: ','凡例を閉じる: ','Legende schließen: ','закрыть легенду: ','cerrar leyenda: '))+(nm2||'legend')); });
      document.querySelectorAll('input.sl-legend-range:not([aria-label]), input.sl-num:not([aria-label])').forEach(i2=>{ _name(i2,IntMapLang.t(HOST.lang,'sea level rise (m)','海面上昇 (m)','Meeresspiegelanstieg (m)','подъём уровня моря (м)','subida del nivel del mar (m)')); });
      /* generic, in this order, because an element's OWN name outranks anything this sweep can guess:
         (1) a title with real content IS the name — copy it; (2) only a button whose WHOLE text is a
         close glyph is a close button; (3) an icon-only button without a title gets NOTHING.
         ⚠ (#R740) MEASURED in production: 441 elements carried data-imname and 13 of them announced
         "close: …" while their own title said otherwise — .atl-go (which SENDS the question),
         .atl-map-toggle ("Show / hide on the map"), .atl-jump ("Jump to latest"), .alc-x ("Hide") and
         the nine .accent-sw swatches ("Default"/"Indigo"/…). The old guard read
         `if(t2&&!/^[××✖xX]$/.test(t2)) return`, so a button whose content is an SVG (t2==='') was never
         CHECKED for the glyph, only assumed to be one: the test meant to confirm "it is a ×" passed
         exactly those elements that have no × at all. A wrong name is worse than no name — the audit
         reports the unnamed ones honestly, whereas Atlas resolves controls BY aria-label, so the handle
         "close: atlas panel" on the Send button let "close the Atlas panel" submit a question instead. */
      document.querySelectorAll('button:not([aria-label]), [role="button"]:not([aria-label])').forEach(b=>{ try{
        const ttl=String(b.getAttribute('title')||'').replace(/\s+/g,' ').trim();
        if(ttl.length>=2){ _name(b,ttl.slice(0,64)); return; }   /* stamped like every other _name, so `intmap-lang` takes it back and re-reads the retranslated title */
        const t2=(b.textContent||'').replace(/\s+/g,''); if(!/^[××✖xX]$/.test(t2)) return;   /* no glyph (incl. empty = icon only) ⇒ not shown to be a close button ⇒ leave it unnamed */
        if(b.id&&b.id.length>3) return;
        const host=b.closest&&b.closest('[id]'); if(!host||!host.id) return;
        _name(b,(IntMapLang.t(HOST.lang,'close: ','閉じる: ','schließen: ','закрыть: ','cerrar: '))+host.id.replace(/[-_]/g,' ').slice(0,32)); }catch(_){} });
      document.querySelectorAll('input[type=file]:not([aria-label])').forEach(i2=>{ _name(i2,IntMapLang.t(HOST.lang,'file: ','ファイル: ','Datei: ','файл: ','archivo: ')+String(i2.accept||'upload').replace(/[.,]/g,' ').replace(/\s+/g,' ').trim().slice(0,32)); });
      /* unnamed generic checkboxes/radios outside the layer panel: take the row text they sit in */
      document.querySelectorAll('input[type=checkbox]:not([aria-label]), input[type=radio]:not([aria-label])').forEach(i2=>{ try{
        if(i2.closest('#layer-dropdown')||i2.closest('#atlas-panel')) return; const l2=_rowLbl(i2); if(l2) _name(i2,l2); }catch(_){} });
    }catch(_){} }
    /* ⚠ (#R466) THE SWEEP NAMES ONLY WHAT HAS NO NAME (`:not([aria-label])`), so the first language an
       element ever appeared in is the language its accessible name — and therefore the handle Atlas
       finds it by — keeps for the rest of the session. MEASURED: after switching to French with
       Settings open, the news-language checkboxes still announced "English"/"Japanese" and every
       ×-button still announced "close: …". It now takes back its OWN labels (`data-imname`, written
       by _name above) and runs again. Deferred a tick because updateI18n() dispatches `intmap-lang`
       BEFORE it repaints the rows these names are derived from — the same reason a dozen other
       listeners in this repository wait 20–30 ms. */
    window.addEventListener('intmap-lang',()=>setTimeout(()=>{ try{
      document.querySelectorAll('[data-imname]').forEach(el=>{ try{ el.removeAttribute('aria-label'); el.removeAttribute('data-imname'); }catch(_){} });
      _uiNameSweep();
    }catch(_){} },40));
    /* permanent §17 diagnostic: how much of the UI can Atlas actually address? Names elements first, then counts. */
    /* (atlas-screen-reach) THE OTHER DIRECTION: PAGE → `control`. `run()` below asks «has it a name»; this asks «would findControl
       even look at it». A page element is a CONTROL when the platform or its author says it takes an act (a native
       interactive, an ARIA widget role, a tab stop, an onclick, an in-page anchor, or `cursor:pointer`); one that is a
       control and matches neither _CTL_SEL nor sits inside something that does is a screen function `control` cannot reach. */
    function _reach(){ const seen=new Set(), out=[]; let total=0;
      const WIDGET='button,input,select,textarea,summary,[role="button"],[role="option"],[role="switch"],[role="radio"],[role="checkbox"],[role="tab"],[role="menuitem"],[role="link"],[onclick],[tabindex]:not([tabindex^="-"]),a[href]';
      /* a tab stop is a CONTROL only when it says it is a widget (no role, or a widget role); a card/landmark/canvas that merely takes focus (role listitem, region…) is structure, and what it holds is counted on its own */
      const WIDGET_ROLE=/^(button|option|switch|radio|checkbox|tab|menuitem|link|slider|spinbutton|combobox|textbox|searchbox|treeitem|gridcell)$/;
      const inPage=el=>!(el.closest&&(el.closest('#atlas-panel')||el.closest('[inert]')));
      const consider=(el,why)=>{ if(seen.has(el)||el.disabled||!inPage(el)) return; seen.add(el);
        if(el.tagName.toLowerCase()==='a'&&el.href&&el.href.split('#')[0]!==location.href.split('#')[0]&&!/^javascript:/i.test(el.getAttribute('href')||'')) return; /* a link to another document is content, not a function of this page: following it leaves the page Atlas is operating */
        { const r=el.getAttribute('role'); if(r&&!WIDGET_ROLE.test(r)&&!el.matches('button,input,select,textarea,summary,a[href]')) return; }
        if(el.type==='hidden') return;
        total++; if(el.matches(_CTL_SEL)||(el.closest&&el.closest(_CTL_SEL))) return;
        out.push({ tag:el.tagName.toLowerCase(), id:el.id||'', cls:String(el.className&&el.className.baseVal!=null?el.className.baseVal:el.className||'').split(/\s+/)[0]||'', role:el.getAttribute('role')||'', why:why, text:(el.textContent||el.getAttribute('aria-label')||'').replace(/\s+/g,' ').trim().slice(0,30) }); };
      [].slice.call(document.querySelectorAll(WIDGET)).forEach(el=>consider(el,'semantic'));
      [].slice.call(document.querySelectorAll('body *')).forEach(el=>{ if(seen.has(el)) return; try{ if(getComputedStyle(el).cursor==='pointer'&&!el.closest('a[href],button,[role],[onclick],summary,label,select')) consider(el,'cursor'); }catch(_){} });
      return { total:total, unreached:out.length, list:out }; }
    window.IntMapUIAudit={ sweep:_uiNameSweep, reach:_reach,
      run(){ _uiNameSweep(); const seen=new Set(); let total=0,named=0; const un=[];
        [].slice.call(document.querySelectorAll('button, input, select, textarea, [role="button"], [onclick]')).forEach(el=>{
          if(seen.has(el)||el.disabled) return; seen.add(el);
          if(el.closest&&el.closest('#atlas-panel')) return; total++;
          /* named = SOME candidate is a usable (≥2-char) handle — a "★"/"×" glyph alone is not, but its aria-label is */
          const cands=[(el.textContent||''),el.getAttribute('title')||'',el.getAttribute('aria-label')||'',el.getAttribute('placeholder')||'',el.id||''];
          const lab=cands.map(x2=>String(x2).replace(/\s+/g,' ').trim()).find(x2=>x2.length>=2)||'';
          if(lab) named++; else un.push(el.tagName.toLowerCase()+(el.id?('#'+el.id):'')+'.'+String(el.className||'').split(' ')[0]); });
        return {total,named,unnamed:un.length,coverage:total?Math.round(named/total*100):100,unnamedList:un.slice(0,40)}; } };
    setTimeout(()=>{ _uiNameSweep(); everyTick('atlas-controls:ui-name-sweep',20000,_uiNameSweep); },3500);   /* legends & future panels appear lazily — keep integrating them */   /* ⚠ (#R408) the `!document.hidden` test moved INTO the wheel, which is the same predicate: it guarded this timer and nothing else (the 3.5 s sweep above is unconditional), and two copies of one policy is how they drift apart */
    /* ---- (#R45) MODULE registry so Atlas is the OS over ALL of IntMap ("IntMapのすべてを統合するOS"): EVERY
       IntMap-prefixed window subsystem (current OR future) with a standard entrypoint is auto-discovered and
       callable by name via a "module" action — no per-feature wiring needed, so new modules are reachable the
       moment they exist. Bounded to IntMap-prefixed names plus RunwaySearch, and a safe method allow-list. ---- */
    const MOD_METHODS=['open','toggle','close','clear','exit','refresh','render'];
    const MOD_RE=/^(IntMap[A-Za-z0-9]*|RunwaySearch)$/;
    function moduleCatalog(){ try{ const out=[], seenMod=new Set(); for(const k of Object.keys(window)){ if(!MOD_RE.test(k)) continue;
      let v; try{ v=window[k]; }catch(_){ continue; } if(!v||typeof v!=='object') continue; const ms=MOD_METHODS.filter(m=>typeof v[m]==='function'); if(ms.length){ out.push(k+'('+ms.join(',')+')'); seenMod.add(k); } }
      /* ⚠⚠ (#R320) …AND THE ONES THAT HAVE NOT ARRIVED YET. The walk above is `Object.keys(window)`,
         so a module fetched on demand (#R209) is, to the planner, a module IntMap does not have —
         eight of them, measured. js/lazy-modules.js PUBLISHES the name each one will take, and that
         manifest exists from boot, so the catalogue can name them before their code arrives. What
         they can be asked to do is the same `MOD_METHODS` list; `doModule` fetches on demand. */
      try{ const LZ=window.IntMapLazy; if(LZ&&LZ.names&&LZ.publishes){ LZ.names().forEach(function(n){
        const g=LZ.publishes(n); if(!g||!MOD_RE.test(g)||seenMod.has(g)) return;
        seenMod.add(g); out.push(g+'('+MOD_METHODS.join(',')+') [loads on demand]'); }); } }catch(_){}
      return out.join('; '); }catch(_){ return ''; } }
    function doModule(a){ const nm0=String(a.name||'').trim(); const meth=String(a.method||'open').trim();
      if(!MOD_RE.test(nm0)) return R(false, warn(L('Unknown module','不明なモジュール','Unbekanntes Modul','Неизвестный модуль','Módulo desconocido')+': '+esc(nm0)));
      if(MOD_METHODS.indexOf(meth)<0) return R(false, warn(L('Unsupported method','非対応のメソッド','Methode nicht unterstützt','Метод не поддерживается','Método no admitido')+': '+esc(meth)));
      let m; try{ m=window[nm0]; }catch(_){ m=null; }
      /* ⚠ (#R320) A MODULE THAT HAS NOT LOADED IS NOT A MISSING MODULE. This answered
         「Module/method not found」 for eight on-demand subsystems that exist — the same defect one
         layer down from the catalogue above. Ask for it, then call. The promise is returned, so the
         kernel's completion wait covers the fetch as well as the call. */
      if(!m){ try{ const LZ=window.IntMapLazy; const want=LZ&&LZ.names&&LZ.names().find(function(n){ return LZ.publishes&&LZ.publishes(n)===nm0; });
        if(want) return LZ.need(want).then(function(){ const m2=window[nm0];
          if(m2&&typeof m2[meth]==='function'){ try{ m2[meth](); return R(true, note('✓ '+esc(nm0)+'.'+esc(meth)+'()')); }catch(e2){ return R(false, warn(esc(nm0)+': '+esc((e2&&e2.message)||'error'))); } }
          return R(false, warn(esc(nm0)+'.'+esc(meth)+'()')); }); }catch(_){} }
      if(m&&typeof m[meth]==='function'){ try{ m[meth](); return R(true, note('✓ '+esc(nm0)+'.'+esc(meth)+'()')); }catch(e){ return R(false, warn(esc(nm0)+': '+esc((e&&e.message)||'error'))); } }
      return R(false, warn(L('Module/method not found','モジュール/メソッドが見つかりません','Modul/Methode nicht gefunden','Модуль/метод не найден','Módulo/método no encontrado')+': '+esc(nm0+'.'+meth))); }
  /* ══ (#R395) THE VOLCANO ANSWERS ═══════════════════════════════════════════════════════════════
     Two capabilities, one door: `volcano` opens the record for a NAMED volcano and answers from it,
     and `volcanoFilter` / `volcanoMode` / `volcanoTime` change WHICH volcanoes are drawn and what
     their colour answers. `data.layerValues` cannot do the first — the GVP properties are one-letter
     keys, so its name extractor finds nothing and it can only say «volcanoes: 12».
     ⚠ IT LIVES HERE RATHER THAN IN THE DISPATCH because js/atlas-console.js has a line ceiling that
     only ever comes down (#R199 5,300, #R318 5,270) and it was full: a subject that needs thirty
     lines of answer belongs beside the other control-surface helpers, and the switch keeps the one
     `case` line the capability audit reads.
     ⚠ EVERY CHANGE GOES THROUGH THE KERNEL COMMAND the legend button also presses, so the sentence
     and the button cannot drift apart (#R82). */
  async function doVolcano(a){
    const OSk=window.IntMapOS;
    if(a.type==='volcano'||a.type==='volcanoCard'||a.type==='volcanoInfo'){
      const q=String(a.name||a.text||a.query||a.place||'').trim();
      if(!q) return R(false, warn(esc(L('Name a volcano.','火山名を指定してください。','Nennen Sie einen Vulkan.','Назовите вулкан.','Indique un volcán.'))));
      const okm=await window.IntMapLazy.need('volcanoIntel'), V=window.IntMapVolcano;
      if(!okm||!V) return R(false, warn(''));
      const hit=V.byName(q)[0];
      /* ⚠ (#R432) NOT «the Holocene catalog» ANY MORE — the bundled set is the GVP Holocene list
         plus the volcanoes an observatory publishes a current level for (Yellowstone among them),
         so naming the epoch here would tell the reader the wrong reason for the miss. */
      if(!hit) return R(false, warn(esc(L('No volcano called “{q}” is in the Smithsonian GVP catalog this map carries.','この地図が収録しているスミソニアンGVPカタログに「{q}」という火山はありません。','Kein Vulkan namens „{q}“ ist im Smithsonian-GVP-Katalog dieser Karte.','В каталоге Смитсоновского GVP, который содержит эта карта, нет вулкана «{q}».','No hay ningún volcán llamado «{q}» en el catálogo del Smithsonian GVP que incluye este mapa.').split('{q}').join(q))));
      try{ if(OSk&&OSk.has('volcano.open')) await OSk.exec('volcano.open',{source:'atlas',params:{v:hit.v}}); }catch(_){}
      const rec=await V.record(hit.v); if(!rec) return R(false, warn(''));
      const st=rec.status||{}, ln=[];
      ln.push('<b>'+esc(rec.name)+'</b> — '+esc([rec.countryL,rec.typeL,rec.elevation!=null?(rec.elevation+' m'):''].filter(Boolean).join(' · ')));
      ln.push(esc(st.tier?((st.label||'')+' — '+(st.source||'')):L('No observatory publishes a current level for it.','現在の警戒レベルを公表している観測機関はありません。','Kein Observatorium veröffentlicht eine aktuelle Stufe.','Ни одна обсерватория не публикует текущий уровень.','Ningún observatorio publica un nivel actual.')));
      if(rec.lastEruption!=null) ln.push(esc(L('Last eruption: {y}','最終噴火: {y}','Letzter Ausbruch: {y}','Последнее извержение: {y}','Última erupción: {y}').split('{y}').join(rec.lastEruption)));
      if(rec.maxVei!=null) ln.push(esc(L('Largest recorded VEI: {v}, from {n} eruptions on record','記録された最大VEI: {v}（噴火の記録 {n} 回）','Größter erfasster VEI: {v}, aus {n} erfassten Ausbrüchen','Наибольший зафиксированный VEI: {v}, из {n} извержений в записи','Mayor VEI registrado: {v}, de {n} erupciones registradas')
        .split('{v}').join(rec.maxVei).split('{n}').join(rec.eruptions||0)));
      const wo=WO.register(WO.fromVolcano(rec))[0];   /* (world-objects) the ref a follow-up (research.object / research.related) names this volcano by */
      return R(true, note(ln.join('<br>')), wo?{exec:{worldObjects:{subject:wo.ref,objects:[WO.brief(wo)]}}}:null);
    }
    if(!OSk||!OSk.has('volcano.filter')) return R(false, warn(''));
    const did=[]; let shown=null;
    if(a.mode){ await OSk.exec('volcano.mode',{source:'atlas',params:{mode:String(a.mode)}}); did.push(String(a.mode)); }
    if(a.time!=null||a.year!=null){ const r2=await OSk.exec('volcano.time',{source:'atlas',params:{on:a.time!==false,year:a.year}}); did.push(L('map year','地図の年','Kartenjahr','год карты','año del mapa')+' '+((r2&&r2.year)||'')); }
    const f={}; ['spoken','elevated','big','recent'].forEach(k=>{ if(a[k]!=null) f[k]=a[k]!==false; });
    if(a.clear) f.clear=true;
    if(Object.keys(f).length){ const r3=await OSk.exec('volcano.filter',{source:'atlas',params:f}); shown=r3&&r3.shown; did.push(Object.keys(f).join(', ')); }
    if(!did.length) return R(false, warn(esc(L('Say which volcano view: a colour mode, a filter, or the map’s year.','火山レイヤーの何を変えるか指定してください（色モード・絞り込み・地図の年）。','Sagen Sie, welche Vulkanansicht: Farbmodus, Filter oder Kartenjahr.','Укажите вид: цветовой режим, фильтр или год карты.','Indique qué vista: modo de color, filtro o año del mapa.'))));
    const tail=shown==null?'':(' — '+L('{n} volcanoes shown','{n} 座を表示','{n} Vulkane sichtbar','показано вулканов: {n}','{n} volcanes mostrados').split('{n}').join(shown));
    return R(true, note('✓ '+esc(did.join(' · ')+tail)));
  }


  /* ══ (#R567) THE WORLD HERITAGE ANSWERS ═══════════════════════════════════════════════════════
     Beside doVolcano, for the reason its note gives: js/atlas-console.js has one line of headroom
     against a ceiling that only ever comes down (#R199/#R318/#R491), and both of these need more
     than one line of answer.
     ⚠ EVERY CHANGE GOES THROUGH THE KERNEL COMMAND THE LEGEND BUTTON ALSO PRESSES (#R82), so the
     sentence Atlas writes and the panel the reader looks at cannot drift apart. */
  async function doHeritage(a){
    const OSk=window.IntMapOS, W=()=>window.__imWhsLayer;
    if(a.type==='heritageFilter'){
      if(!OSk||!OSk.has('heritage.filter')) return R(false, warn(''));
      const p={};
      if(a.clear) p.clear=true;
      if(a.danger!=null) p.danger=a.danger!==false;
      const cats=Array.isArray(a.categories)?a.categories:(a.category?[a.category]:null);
      if(cats&&cats.length) p.categories=cats.map(String);
      if(!Object.keys(p).length) return R(false, warn(esc(L('Say what to narrow the World Heritage layer to: a category, or the List in Danger.','世界遺産レイヤーを何で絞るか指定してください（区分、または危機遺産）。','Sagen Sie, worauf das Welterbe eingegrenzt werden soll: eine Kategorie oder die Rote Liste.','Укажите, по чему сузить слой: категория или список под угрозой.','Indique cómo acotar el Patrimonio Mundial: una categoría o la Lista en Peligro.'))));
      const r=await OSk.exec('heritage.filter',{source:'atlas',params:p});
      /* ⚠ A NAME THE VOCABULARY DOES NOT HOLD IS ANSWERED WITH THE VOCABULARY, not with silence —
         the categories come from the data file, so the reply can always say what the choices are. */
      if(!r||!r.ok) return R(false, warn(esc((r&&r.categories)?(L('Categories are: {c}','区分は {c} です','Kategorien: {c}','Категории: {c}','Las categorías son: {c}').split('{c}').join(r.categories.join(', '))):((r&&r.err)||'error'))));
      return R(true, note('✓ '+esc(L('{n} World Heritage points shown','世界遺産 {n} 地点を表示','{n} Welterbe-Punkte sichtbar','показано точек: {n}','{n} puntos del Patrimonio Mundial mostrados').split('{n}').join(r.shown==null?'':r.shown))));
    }
    const q=String(a.name||a.text||a.query||a.place||'').trim();
    if(!q&&a.id==null) return R(false, warn(esc(L('Name a World Heritage property.','世界遺産の名前を指定してください。','Nennen Sie eine Welterbestätte.','Назовите объект всемирного наследия.','Indique un bien del Patrimonio Mundial.'))));
    if(!OSk||!OSk.has('heritage.open')) return R(false, warn(''));
    const r=await OSk.exec('heritage.open',{source:'atlas',params:a.id!=null?{id:a.id}:{name:q}});
    const w=W();
    if(!r||!r.ok){
      /* ⚠ «NO COORDINATE» IS NOT «NOT FOUND», and saying so is the answer. Three inscribed
         properties publish none; scripts/build-whs.mjs names them. */
      if(r&&r.id!=null&&w){ const s2=w.site(r.id);
        if(s2) return R(false, warn(esc(L('UNESCO publishes no coordinate for “{q}”, so it is inscribed but cannot be put on the map.','「{q}」はユネスコが座標を公表していないため、登録されていますが地図には出せません。','Die UNESCO veröffentlicht für „{q}“ keine Koordinate — eingeschrieben, aber nicht kartierbar.','Для «{q}» ЮНЕСКО не публикует координат, поэтому объект нельзя показать на карте.','La UNESCO no publica coordenadas de «{q}», así que no puede situarse en el mapa.').split('{q}').join(s2.n[w.locale()]||s2.n.en))));
      }
      return R(false, warn(esc(L('No World Heritage property called “{q}” is on the List this map carries.','この地図が収録する世界遺産一覧に「{q}」はありません。','Keine Welterbestätte namens „{q}“ steht auf der Liste dieser Karte.','Объекта «{q}» нет в списке, который содержит эта карта.','Ningún bien llamado «{q}» está en la Lista que incluye este mapa.').split('{q}').join(q))));
    }
    const s=w&&w.site(r.id); if(!s) return R(true, note('✓'));
    const cats=w.categories(), cat=cats[s.c]||'';
    const ln=[];
    ln.push('<b>'+esc(s.n[w.locale()]||s.n.en)+'</b>'+(cat?(' — '+esc(cat)):''));
    if(s.y) ln.push(esc(L('Inscribed {y}','{y}年登録','Eingeschrieben {y}','Внесён в {y}','Inscrito en {y}').split('{y}').join(s.y))
      +(s.cr&&s.cr.length?(' · '+esc(s.cr.map(c=>'('+c+')').join(''))):''));
    if(s.d) ln.push(esc(s.d>0
      ?L('On the List of World Heritage in Danger since {y}','{y}年から危機遺産','Seit {y} auf der Roten Liste','В списке под угрозой с {y} года','En la Lista en Peligro desde {y}').split('{y}').join(s.d)
      :L('On the List of World Heritage in Danger','危機遺産','Auf der Roten Liste','В списке под угрозой','En la Lista en Peligro')));
    /* the number of component parts IS the property, for the 484 that have more than one */
    const parts=(function(){ const d=w.data(); if(!d) return 0; const i=d.sites.indexOf(s); let n=0;
      for(let k=0;k<d.points.length;k+=4) if(d.points[k]===i) n++; return n; })();
    if(parts>1) ln.push(esc(L('{n} component parts are drawn for it.','構成資産 {n} 地点を描画しています。','{n} Bestandteile sind dafür gezeichnet.','Для него показано составных частей: {n}.','Se dibujan {n} partes componentes.').split('{n}').join(parts)));
    return R(true, note(ln.join('<br>')));
  }
  /* ── (#R585) MEASURED RADIATION ────────────────────────────────────────────────────────────
     Two questions, one handler, because they share the module they must wait for.
       · switch the layer on/off — through the SAME kernel command the Layers checkbox presses
       · what are the instruments around a point reading — the join that makes
         「原発 → 実測線量 → 風 → 拡散シミュレーション」 one chain instead of four features
     ⚠ THIS NEVER ANSWERS WITH THE SIMULATION. `sim.radiation` models where material would go; a
     question about a real reading gets real readings or it gets a refusal. And the refusal names
     WHY: 「no station within N km」 is a fact about coverage, not about safety, and the two must
     not be allowed to sound alike — docs/RADIATION.md. */
  async function doRadiationObs(a){
    const OSk=window.IntMapOS;
    const t=String(a.type||'');
    if(t==='radiationNear'||t==='measuringStations'||t==='doseNear'){
      const lat=+a.lat, lon=+a.lon;
      if(!(lat>=-90&&lat<=90)||!(lon>=-180&&lon<=180)) return R(false, warn(esc(L('Give a coordinate to measure around.','中心となる座標を指定してください。','Geben Sie eine Koordinate an.','Укажите координату.','Indique una coordenada.'))));
      if(!OSk||!OSk.has('radiation.near')) return R(false, warn(''));
      const r=await OSk.exec('radiation.near',{source:'atlas',params:{lat,lon,km:(a.km!=null?+a.km:undefined)}});
      const st=(r&&r.stations)||[];
      const km=(a.km!=null?+a.km:150);
      if(!r||r.ok===false) return R(false, warn(''));
      if(!st.length) return R(true, note(esc(L('No monitoring station within {k} km publishes an open-licensed reading. That is a gap in coverage, not a statement about the radiation there.','{k} km 以内に、オープンライセンスで実測値を公開している観測局はありません。これは観測網の空白であって、そこの放射線量についての言明ではありません。','Keine Messstation innerhalb von {k} km veröffentlicht einen offen lizenzierten Messwert. Das ist eine Lücke in der Abdeckung, keine Aussage über die dortige Strahlung.','Ни одна станция в радиусе {k} км не публикует измерения под открытой лицензией. Это пробел в покрытии, а не утверждение об уровне радиации там.','Ninguna estación dentro de {k} km publica una lectura con licencia abierta. Es una laguna de cobertura, no una afirmación sobre la radiación allí.').split('{k}').join(km))));
      const rows=st.slice(0,12).map(s=>esc(s.name||s.code)+' — <b>'+esc(s.nsvh==null?'—':s.nsvh)+' nSv/h</b> <span style="color:var(--text-muted);">'+esc(s.km.toFixed(0)+' km · '+(s.src||''))+'</span>');
      const head=esc(L('{n} stations within {k} km','{k} km 以内に {n} 局','{n} Stationen innerhalb von {k} km','{n} станций в радиусе {k} км','{n} estaciones dentro de {k} km').split('{n}').join(st.length).split('{k}').join(km));
      return R(true, note('<b>'+head+'</b><br>'+rows.join('<br>')));
    }
    if(!OSk||!OSk.has('radiation.observed')) return R(false, warn(''));
    const on=a.on!==false;
    await OSk.exec('radiation.observed',{source:'atlas',params:{on}});
    const S=window.IntMapRadiationObs&&window.IntMapRadiationObs.state?window.IntMapRadiationObs.state():null;
    if(!on) return R(true, note('✓ '+esc(L('Measured radiation layer off.','実測放射線レイヤーをオフにしました。','Messschicht aus.','Слой измерений выключен.','Capa de mediciones desactivada.'))));
    /* ⚠ WHICH NETWORKS ANSWERED IS PART OF THE ANSWER. A count with no roster behind it is how a
       reader concludes that a country with no dot has no radiation (#R536's shape). */
    const live=S?(S.sources||[]).filter(s=>s.read):[];
    const dead=S?(S.sources||[]).filter(s=>!s.read):[];
    const tail=dead.length?(' · '+esc(L('unavailable: ','取得できず: ','nicht verfügbar: ','недоступно: ','no disponible: '))+esc(dead.map(s=>s.id).join(', '))):'';
    return R(true, note('✓ '+esc(L('Measured radiation on — {n} stations from {m} networks','実測放射線をオンにしました — {m} の観測網から {n} 局','Gemessene Strahlung an — {n} Stationen aus {m} Netzen','Измерения включены — {n} станций из {m} сетей','Radiación medida activada — {n} estaciones de {m} redes')
      .split('{n}').join((S&&S.stations)||0).split('{m}').join(live.length))+tail));
  }

  /* ── (#R585) THE CHAIN, SAID IN ONE ANSWER ───────────────────────────────────────────────────
     Appended to the dispersion model's own reply. The model says where material WOULD go; this says
     what is actually known — which site the name resolved to when more than one matched, and what
     the instruments around it are reading RIGHT NOW.
     ⚠ THE TWO ARE LABELLED AND KEPT APART. A measurement and a hypothesis in one paragraph is the
     single thing docs/RADIATION.md forbids, so the observations arrive under their own heading with
     their own caveat, never folded into the model's numbers.
     ⚠ IT LIVES HERE, NOT IN THE DISPATCH, because js/atlas-console.js is shrink-only at 4,910 lines
     (tests/atlas-turn-checks.test.mjs #R419 ⑨d, tests/atlas-agent-loop-checks.test.mjs #R511 ⑨) and #R199's rule is that the kernel shrinks by
     MOVING. Returns markup or an empty string and touches no DOM, so the caller stays one line. */
  async function radiationChain(ll){
    let out='';
    try{
      if(!ll) return '';
      if(ll.ambiguous&&ll.alt&&ll.alt[0]) out = IntMapSafe.markup`${out}<div style="font-size:11px;color:var(--text-muted);margin-top:3px;">${icon('warning')} ${L('That name also matches {o}; this run uses {u}.','この名前は「{o}」にも一致します。この実行では「{u}」を使いました。','Der Name passt auch auf {o}; dieser Lauf nutzt {u}.','Это название подходит также к {o}; здесь использовано {u}.','Ese nombre también coincide con {o}; esta ejecución usa {u}.').split('{o}').join(ll.alt[0].name).split('{u}').join(ll.name)}</div>`;
      const obs=await window.IntMapRadiation.observedAround(+ll.lat,+ll.lng,200);
      if(obs.length){
        const top=obs.slice(0,3).map(s=>((s.name||s.code)+' '+(s.nsvh==null?'—':s.nsvh)+' nSv/h ('+s.km.toFixed(0)+' km)')).join(' · ');
        out = IntMapSafe.markup`${out}<div style="font-size:11.5px;margin-top:4px;">${icon('gauge')} ${L('Measured right now near the source','いま放出源の近くで実測されている値','Aktuell nahe der Quelle gemessen','Измерено сейчас рядом с источником','Medido ahora cerca de la fuente')}: ${top}</div><div style="font-size:10.5px;color:var(--text-muted);">${L('These are observations, not part of the model above. 50–200 nSv/h is ordinary natural background, and rain alone can treble a station for a few hours.','これは観測値であって、上のモデルの一部ではありません。50〜200 nSv/h は通常の自然放射線量で、降雨だけでも数時間は3倍になりえます。','Das sind Messwerte, nicht Teil des Modells oben. 50–200 nSv/h ist normaler Untergrund, und Regen allein kann eine Station für Stunden verdreifachen.','Это измерения, а не часть модели выше. 50–200 нЗв/ч — обычный фон, и один только дождь может утроить показания на несколько часов.','Son observaciones, no parte del modelo anterior. 50–200 nSv/h es fondo natural normal, y la lluvia sola puede triplicar una estación durante horas.')}</div>`;
      }
    }catch(_){ /* the measured half is an addition to the answer, never a reason to lose it */ }
    return out;
  }

    /* ── the Default / Clean / Custom preset of the base map rows (js/data-layers.js IntMapBaseDisplay owns the state; this only asks it).
       It was a control the reader had and Atlas did not: 「基本表示をデフォルトに戻して」 sent Atlas through nine find_capability calls
       and out of steps with nothing done (measured on production, 2026-09-15). ── */
    function doBaseDisplay(a){
      const B=window.IntMapBaseDisplay; if(!B) return R(false, warn(L('The base display presets are unavailable.','基本表示の切り替えが利用できません。','Basisanzeige-Voreinstellungen nicht verfügbar.','Пресеты базового отображения недоступны.','Los ajustes de visualización base no están disponibles.')));
      const lblOf=m=>({default:L('Default','デフォルト','Standard','По умолчанию','Predeterminado'),clean:L('Clean','クリーン','Klar','Чисто','Limpio'),custom:L('Custom','カスタム','Benutzerdefiniert','Свой','Personalizado')})[m]||m; const rowsOn=()=>{ try{ return (window.IntMapBasicLayers||[]).filter(id=>{ const cb=document.getElementById(id); return cb&&cb.checked; }).map(id=>{ const lb=document.querySelector('label[for="'+id+'"]'); return (lb&&lb.textContent.trim())||id; }); }catch(_){ return []; } };
      const want=String(a.mode||'').toLowerCase().trim(); if(!want){ return R(true, note(L('Base display','基本表示','Basisanzeige','Базовое отображение','Visualización base')+': '+esc(lblOf(B.get()))+' — '+esc(rowsOn().join(', ')))); }
      if(['default','clean','custom'].indexOf(want)<0) return R(false, warn(L('Unknown base display preset','不明な基本表示','Unbekannte Voreinstellung','Неизвестный пресет','Ajuste desconocido')+': '+esc(want)));
      try{ B.set(want); }catch(_){ return R(false, warn('')); } const now=B.get(); const ok=(now===want);
      return R(ok, ok?note('✓ '+L('Base display','基本表示','Basisanzeige','Базовое отображение','Visualización base')+': '+esc(lblOf(now))+(want==='custom'?'':(' — '+esc(rowsOn().join(', '))))):warn(L('The preset did not apply','基本表示を切り替えられませんでした','Voreinstellung nicht übernommen','Пресет не применился','El ajuste no se aplicó')));
    }
  return { clickId, controlCatalog, controlEffect, doBaseDisplay, doControl, doHeritage, doModule, doRadiationObs, doVolcano, findControl, kexec, moduleCatalog, radiationChain, setSel };
}
