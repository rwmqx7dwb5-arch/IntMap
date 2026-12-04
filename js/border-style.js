/*  IntMap · The one border line  (#R212)
 *
 *  「国境線は少しだけ灰色に。地方区分は少しだけ明るい色に。両者とも少しだけ細く。
 *    また、歴史的国境線も同じものに統一して。」
 *
 *  THREE LAYERS IN TWO FILES USED TO DECIDE THIS INDEPENDENTLY:
 *    · js/app-body.js  `borders-only-line`   — today's national borders (OpenMapTiles `boundary`)
 *    · js/app-body.js  `ref-admin1`          — provinces / states / prefectures
 *    · js/time-borders.js `imtb-line`        — the borders of whatever year the clock is on (CShapes)
 *
 *  The third was a different grey at a different width, so time-travelling changed how a border
 *  LOOKED as well as where it ran — two variables moving at once, which is exactly the thing a map
 *  should not do. The colour and the zoom→width ladder now live here and all three read them.
 *
 *  ⚠ A NAMED EXPORT, for the reason js/grid-style.js records: js/app-body.js's style literal runs at
 *  instantiate time, and anything it reaches for must already be initialised. An ES import is.
 *  `window.IntMapBorderStyle` is set from the same constants (not a second copy) for js/time-borders.js,
 *  which adds its layer long after boot and is not an ES module.
 */

/* one step off pure white: on a pale basemap #ffffff IS the basemap (#R212) */
export const BORDER_COLOR = '#d9dbe0';
/* zoom → width. ~15 % thinner than #R210's, which is what 「少しだけ細く」 asked for. */
export const BORDER_WIDTH = ['interpolate', ['linear'], ['zoom'], 1, 0.95, 4, 1.55, 8, 2.2, 12, 2.9];
export const BORDER_CASING = ['interpolate', ['linear'], ['zoom'], 1, 2.0, 4, 2.8, 8, 3.8, 12, 4.9];
// Display level is supplied by each source, independently of its admin_level.
export const ADMIN1_COLOR = '#f2cc83';
const ADMIN_STYLE = [
  { color: ADMIN1_COLOR, dash: [4, 2], width: [3, 0.8, 4, 0.9, 6, 1.25, 8, 1.55, 12, 2.15],
    opacity: ['interpolate', ['linear'], ['zoom'], 3, 0.3, 6, 0.82] },
  { color: '#cba6f7', dash: [2, 2], width: [6, 0.55, 8, 0.8, 12, 1.2], opacity: 0.72 },
  { color: '#9fb5c8', dash: [1, 2], width: [8, 0.5, 12, 0.75], opacity: 0.65 },
];
export function ADMIN_PAINT(displayLevel) {
  const { color, dash, width, opacity } = ADMIN_STYLE[Math.min(displayLevel, 3) - 1];
  return {
    'line-color': color,
    'line-dasharray': [...dash],
    'line-width': ['interpolate', ['linear'], ['zoom'], ...width],
    'line-opacity': Array.isArray(opacity) ? structuredClone(opacity) : opacity,
  };
}
const ADMIN_MIN_ZOOM = [0, 6, 8];

function valueAt(stops, zoom) {
  if (!Array.isArray(stops)) return stops;
  if (zoom <= stops[0]) return stops[1];
  for (let i = 2; i < stops.length; i += 2) {
    if (zoom <= stops[i]) {
      const fraction = (zoom - stops[i - 2]) / (stops[i] - stops[i - 2]);
      return stops[i - 1] + fraction * (stops[i + 1] - stops[i - 1]);
    }
  }
  return stops.at(-1);
}

const matchDisplay = (display, values) => ['match', display, 1, values[0], 2, values[1], values[2]];

/** A source layer can contain units belonging to more than one visual hierarchy. */
export function ADMIN_CLASSIFIED_PAINT(display) {
  if (Number.isInteger(display)) return ADMIN_PAINT(display);
  const widthStops = [...new Set(ADMIN_STYLE.flatMap(s => s.width.filter((_, i) => i % 2 === 0)))];
  widthStops.sort((a, b) => a - b);
  // A sub-pixel transition at the tier's minimum keeps zoom as the outer style expression.
  const opacityStops = [3, 5.999, 6, 7.999, 8];
  return {
    'line-color': matchDisplay(display, ADMIN_STYLE.map(style => style.color)),
    'line-dasharray': matchDisplay(display, ADMIN_STYLE.map(style => ['literal', style.dash])),
    'line-width': ['interpolate', ['linear'], ['zoom'],
      ...widthStops.flatMap(z => [z, matchDisplay(display, ADMIN_STYLE.map(style => valueAt(style.width, z)))])],
    'line-opacity': ['interpolate', ['linear'], ['zoom'], ...opacityStops.flatMap(z =>
      [z, matchDisplay(display, ADMIN_STYLE.map((style, i) => z < ADMIN_MIN_ZOOM[i] ? 0 :
        valueAt(Array.isArray(style.opacity) ? style.opacity.slice(3) : style.opacity, z)))])],
  };
}
/* (hist-border-same-look) THE WHOLE LINE, NOT ONLY ITS COLOUR AND WIDTH.
   「歴史地図は、現在の地図の国境や地方区分境界線と、ちょっと違う…見た目を同じにしろ」(2026-10-06).
   #R212 shared the colour and the ladder, but the rest of the stroke stayed written per layer, and it
   drifted: today's border had the dark casing (#R210) and the era border never got it; the era border
   rounded its caps; and #R705 repainted the era border dark grey on the pale historical base while
   today's border on the pale CARTO base kept the pale line on its casing. The casing is what makes the
   pale line read on a pale base — on both. So the paint and layout of «a national border» and of its
   casing live here, and every layer that draws one (today's border, the coastline, the era border)
   spreads these objects instead of re-typing them. Each reader gets its own copy (a style layer must
   not share a mutable object with another). */
/* WHICH LINES ARE «A NATIONAL BORDER» on the ofm `boundary` tiles: admin level 2, not at sea. `borders-only-line` and its
   casing (js/app-body.js) draw it, and js/frontier-fit.js fits a country's shape to it — one expression, so the shape
   is fitted to exactly the line that is drawn. A fresh array per reader (a style layer must not share a mutable value). */
export const NATIONAL_BORDER_FILTER = () => ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]];
export const BORDER_LAYOUT = () => ({ 'line-join': 'round' });
export const BORDER_PAINT = () => ({ 'line-color': BORDER_COLOR, 'line-opacity': 0.95, 'line-width': BORDER_WIDTH });
export const BORDER_CASING_PAINT = () => ({ 'line-color': '#000000', 'line-opacity': 0.35, 'line-width': BORDER_CASING });

try {
  window.IntMapBorderStyle = {
    color: BORDER_COLOR,
    width: BORDER_WIDTH, casing: BORDER_CASING,
    layout: BORDER_LAYOUT, paint: BORDER_PAINT, casingPaint: BORDER_CASING_PAINT,
  };
} catch (_) { /* no window (a node test importing the constants) — the exports are the contract */ }
