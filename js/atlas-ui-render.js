import { SWITCH, switchCallProblem, tableMarkdown, metricsHtml, placesHtml, sourceHtml } from './atlas-ui-spec.js';
import { icon } from './icons.js';
import { IntMapLang } from './lang-registry.js';
import './safe-html.js';   /* publishes globalThis.IntMapSafe — controlRows hands its rows back as a markup object */

export function datasetRefs(value, registry = globalThis.window?.IntMapData) {
  const refs = new Map();
  function visit(item) {
    if (typeof item === 'string') {
      const version = registry?.versionOf?.(item);
      if (version && !registry.get?.(item)?.stale && !refs.has(item)) refs.set(item, { id: item, version });
    } else if (item && typeof item === 'object') Object.values(item).forEach(visit);
  }
  visit(value);
  return [...refs.values()];
}

export function viewBlockHtml(b, K) {
  const { esc, L, mdMini } = K;
  const locale = IntMapLang.locale(K.HOST?.lang, 'en-GB');
  const precision = { maximumSignificantDigits: 17 };
  const decimal = new Intl.NumberFormat(locale, precision);
  const scientific = new Intl.NumberFormat(locale, { ...precision, notation: 'scientific' });
  const num = (v) => (v !== 0 && Math.abs(v) < 0.001 ? scientific : decimal).format(Object.is(v, -0) ? 0 : v);
  const X = { esc, L, num, icon: (n) => icon(n, { size: 14 }) };
  let html = '';
  if (b.kind === 'text') html = '<div class="atl-md">' + mdMini(b.md) + '</div>';
  else if (b.kind === 'table') html = '<div class="atl-md">' + mdMini(tableMarkdown(b, X.num)) + '</div>' + (b.caption ? '<div class="atl-ui-cap">' + esc(b.caption) + '</div>' : '') + sourceHtml(b, X);
  else if (b.kind === 'metrics') html = metricsHtml(b, X) + sourceHtml(b, X);
  else if (b.kind === 'places') html = placesHtml(b, X);
  else return '';
  return '<div data-atl-view-block="' + esc(JSON.stringify(b)) + '">' + html + '</div>';
}

/* ══ (declarative-workspace) THE ONE CONTROL RENDERER ════════════════════════════════════════════════════
   ui.inlineControls drew its rows in its run, and a view's "controls" block draws the same rows — so the rows are
   drawn HERE, once, and each item that cannot be drawn says why instead of vanishing. ui.inlineControls keeps what
   it always did with such an item (it leaves it out and draws the rest); ui.compose refuses the view and hands the
   reasons back (js/atlas-ui-spec.js — nothing in a view is dropped silently). */
/* ⚠ (atlas-controls-receipts) WHAT WAS DRAWN IS RETURNED, NOT WHAT WAS ASKED. The rows used to be reported by the arguments, so a call with one good button and
   one broken tab group was recorded as having drawn tabs (the evaluation read `interactive` off the input). Each control that IS drawn gets an id that stands
   on its markup (`data-ctl-id`) and is listed in `drawn` — [{id, kind, at, options?, selected?}] — so a reader of the result (the model, the evaluation, a
   spec) can find exactly that control on the page and press it. An item that was not drawn has no id and is in `problems` instead. */
export function controlRows(items, K, prior = {}, doc = globalThis.document) {
  const { esc, L, resolveLayer, readLayerOpacity } = K;
  let h = ''; const problems = [], drawn = [], saved = []; const run = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  (items || []).forEach((it, i) => {
    const kind = String((it && it.kind) || '').toLowerCase();
    const old = prior.rows?.[i];
    const cid = old?.id || 'ctl' + run + '-' + i; const did = ' data-ctl-id="' + esc(cid) + '"';
    const drew = (k, extra, state) => {
      drawn.push(Object.assign({ id: cid, kind: k, at: '[' + i + ']' }, extra || {}));
      saved.push({ id: cid, spec: it, ...state });
    };
    const layer = () => {
      if (old?.layerId) {
        const cb = doc?.getElementById(old.layerId);
        return { cb: cb || { id: old.layerId, checked: false }, label: old.layerLabel, missing: !cb };
      }
      return resolveLayer(String(it.layer || it.name || ''));
    };
    const no = (code, why) => { problems.push({ at: '[' + i + ']', code, why }); };
    const noAt = (path, why) => { problems.push({ at: '[' + i + '].' + path, code: 'invalid_option', why }); };
    if (kind === 'layertoggle' || kind === 'layer') {
      const rl = layer(); if (!rl) return no('unknown_layer', L('names no layer this map has', 'この地図にあるレイヤーを指していません'));
      drew('layerToggle', { layer: rl.label }, { layerId: rl.cb.id, layerLabel: rl.label });
      h += '<div class="atl-ctl-row"' + did + '><span class="atl-ctl-lbl">' + esc(rl.label) + '</span><button class="atl-ctl-toggle' + (rl.cb.checked ? ' on' : '') + '"' + (rl.missing ? ' disabled' : '') + ' data-layer="' + esc(rl.label) + '" data-cb="' + esc(rl.cb.id || '') + '" aria-label="' + esc(rl.label) + '" role="switch" aria-checked="' + (rl.cb.checked ? 'true' : 'false') + '"><span class="atl-ctl-knob"></span></button></div>';
    } else if (kind === 'opacity' || kind === 'slider') {
      const rl = layer(); if (!rl) return no('unknown_layer', L('names no layer this map has', 'この地図にあるレイヤーを指していません'));
      const value = readLayerOpacity(rl.cb.id);
      if (value == null && !old) return no('no_opacity', L('this layer has no opacity control', 'このレイヤーには不透明度の調整がありません'));
      const shown = value ?? old?.opacity;
      drew('opacity', { layer: rl.label }, { layerId: rl.cb.id, layerLabel: rl.label, opacity: shown });
      h += '<div class="atl-ctl-row"' + did + '><span class="atl-ctl-lbl">' + esc(rl.label) + ' · ' + esc(L('opacity', '不透明度', 'Deckkraft', 'непрозрачность', 'opacidad')) + '</span><input type="range" class="atl-ctl-op"' + (value == null ? ' disabled' : '') + ' data-layer="' + esc(rl.label) + '" data-cb="' + esc(rl.cb.id || '') + '" aria-label="' + esc(rl.label + ' · ') + esc(L('opacity', '不透明度', 'Deckkraft', 'непрозрачность', 'opacidad')) + '" min="0" max="1" step="any" value="' + esc(shown ?? '') + '"></div>';
    } else if (kind === 'button') {
      const lbl = String(it.label || '').slice(0, 40); const cmd = String(it.run || it.command || '');
      if (!lbl || !cmd) return no('missing', L('a button needs "label" and "run"', 'ボタンには "label" と "run" が必要です'));
      drew('button', null, { command: cmd });
      h += '<button type="button" class="atl-ctl-btn"' + did + '>' + esc(lbl) + '</button>';
    } else if (kind === 'tabs' || kind === 'steps') {
      /* (atlas-ui-parts) A SWITCH THE ANSWER INVENTS: a row of segments (tabs) or a slider over named stops (steps), each option bound to
         capability calls that run on the press with no model call. What an option does is the CAPABILITIES' vocabulary
         (switchCallProblem names what is allowed), not a list of subjects. */
      const opts = Array.isArray(it.options) ? it.options : [];
      if (opts.length < 2 || opts.length > SWITCH.options) return noAt('options', L('needs 2 to ' + SWITCH.options + ' "options"', '"options" は 2〜' + SWITCH.options + ' 個必要です'));
      const seg = []; let bad = false;
      opts.forEach((o, j) => {
        const lbl = String((o && o.label) || '').slice(0, SWITCH.label), calls = o && Array.isArray(o.calls) ? o.calls : [];
        if (!lbl) { bad = true; return noAt('options[' + j + '].label', L('an option needs a "label"', 'オプションには "label" が必要です')); }
        if (!calls.length || calls.length > SWITCH.calls) { bad = true; return noAt('options[' + j + '].calls', L('needs 1 to ' + SWITCH.calls + ' calls', 'calls は 1〜' + SWITCH.calls + ' 個必要です')); }
        for (let c = 0; c < calls.length; c++) { const why = switchCallProblem(calls[c], K.CAPS, L); if (why) { bad = true; return noAt('options[' + j + '].calls[' + c + ']', why); } }
        seg.push({ lbl, calls });
      });
      if (bad) return;
      const selected = old?.selected === null ? null : old?.selected ?? it.selected;
      const sel = selected === null ? null : Number.isInteger(selected) && selected >= 0 && selected < seg.length ? Number(selected) : 0;
      const confirmed = ' data-confirmed="' + (sel ?? '') + '"';
      const title = String(it.label || '').slice(0, SWITCH.label);
      const enc = (j) => esc(encodeURIComponent(JSON.stringify(seg[j].calls)));
      drew(kind, { options: seg.length, selected: sel }, { selected: sel, refs: old?.refs ?? datasetRefs(seg.flatMap((o) => o.calls)) });
      if (kind === 'tabs') {
        h += '<div class="atl-ctl-row atl-ctl-tabrow"' + did + confirmed + '>' + (title ? '<span class="atl-ctl-lbl">' + esc(title) + '</span>' : '') + '<div class="atl-ctl-tabs" role="tablist">'
          + seg.map((o, j) => '<button type="button" class="atl-ctl-tab' + (j === sel ? ' on' : '') + '" role="tab" aria-selected="' + (j === sel ? 'true' : 'false') + '" data-i="' + j + '" data-calls="' + enc(j) + '">' + esc(o.lbl) + '</button>').join('') + '</div></div>';
      } else {
        h += '<div class="atl-ctl-row atl-ctl-steprow"' + did + confirmed + '>' + (title ? '<span class="atl-ctl-lbl">' + esc(title) + '</span>' : '')
          + '<div class="atl-ctl-steps"><input type="range" class="atl-ctl-step" min="0" max="' + (seg.length - 1) + '" step="1" value="' + (sel ?? 0) + '" aria-label="' + esc(title || seg[sel ?? 0].lbl) + '"'
          + seg.map((o, j) => ' data-c' + j + '="' + enc(j) + '"').join('') + '>'
          + '<div class="atl-ctl-stops">' + seg.map((o, j) => '<span' + (j === sel ? ' class="on"' : '') + '>' + esc(o.lbl) + '</span>').join('') + '</div></div></div>';
      }
    } else no('unknown_control', L('is not a control kind (layerToggle, opacity, button)', 'はコントロールの種類ではありません（layerToggle, opacity, button）'));
  });
  /* a markup object (every value above went through esc), or '' when nothing was drawn */
  return { html: h ? globalThis.IntMapSafe.trusted('<div data-atl-controls="' + esc(JSON.stringify(saved)) + '" style="display:flex;flex-direction:column;gap:7px;margin:4px 0 2px;">' + h + '</div>') : '', problems, drawn };
}
