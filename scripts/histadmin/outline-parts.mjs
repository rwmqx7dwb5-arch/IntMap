/* ============================================================================
 *  outline-parts.mjs — a present-day first-level outline, split into the pieces whose history differs
 * ----------------------------------------------------------------------------
 *  Natural Earth's admin-1 set (data/admin1-world.json.gz) gives one outline per unit as it stands today.
 *  Two kinds of fact it cannot carry are recorded, with their sources, in scripts/histadmin/outline-parts.json:
 *    · a piece filed under the WRONG unit (the Amami Islands sit under JP-47 Okinawa; they are Kagoshima's), and
 *    · a piece of a unit that was not part of it for a stated span (the Tokara and Amami Islands, under United
 *      States administration from SCAPIN-677 until their return in 1952 and 1953).
 *  `unitPieces` applies the record to the outline set generically: every listed piece is taken out of its source
 *  unit and becomes its own piece of the target unit, with its `absent` spans. A unit with no entry is one piece.
 *  Shared by scripts/build-hist-admin-fill.mjs (the unit is tested on its whole ground; each piece is emitted as its own set of rows) and
 *  scripts/hist-fidelity.mjs (the ground of a piece is counted under the unit it belongs to), so the two cannot
 *  disagree about which unit a polygon is.
 *  ⚠ A SELECTOR IS A SELECTOR, NOT A KNIFE: a polygon only partly inside the box fails, and so does a box that
 *  selects nothing — either means the outline set no longer looks like the one the entry was checked against.
 * ==========================================================================*/
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const OUTLINE_PARTS = 'scripts/histadmin/outline-parts.json';
const CODE = /^[A-Z]{2}-[A-Z0-9]{1,3}~?$/;

const stamp = (s) => { const m = /^(-?\d{1,6})-(\d\d)-(\d\d)$/.exec(String(s)); if (!m) throw new Error(OUTLINE_PARTS + ': «' + s + '» is not YYYY-MM-DD'); return (+m[1]) * 10000 + (+m[2]) * 100 + (+m[3]); };
export const codeOfName = (n) => String(n || '').split('|').find((p) => CODE.test(p)) || null;
const polysOf = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);
function ringBox(r) { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const p of r) { if (p[0] < a) a = p[0]; if (p[0] > c) c = p[0]; if (p[1] < b) b = p[1]; if (p[1] > d) d = p[1]; } return [a, b, c, d]; }

/** the record, with its dates as stamps — [{code, part, moveFrom, bbox, absent: [[from, to)], sources}] */
export function readOutlineParts(root = ROOT) {
  const f = path.join(root, OUTLINE_PARTS);
  if (!fs.existsSync(f)) return [];
  const doc = JSON.parse(fs.readFileSync(f, 'utf8'));
  return (doc.parts || []).map((p) => {
    if (!CODE.test(p.code || '') || !p.part || !p.select || !Array.isArray(p.select.bbox) || p.select.bbox.length !== 4) throw new Error(OUTLINE_PARTS + ': an entry needs code, part and select.bbox — ' + JSON.stringify(p).slice(0, 120));
    if (!Array.isArray(p.sources) || !p.sources.some((s) => s && s.url)) throw new Error(OUTLINE_PARTS + ': ' + p.code + ' ' + p.part + ' cites no source with a url');
    const absent = (p.absent || []).map(([a, b]) => [stamp(a), stamp(b)]);
    for (const [a, b] of absent) if (!(a < b)) throw new Error(OUTLINE_PARTS + ': ' + p.code + ' ' + p.part + ' has an absent span that does not run forward');
    return { code: p.code, part: p.part, moveFrom: p.moveFrom || null, bbox: p.select.bbox, absent, sources: p.sources };
  });
}

/**
 * The outline set as pieces: one entry per Natural Earth feature, `pieces` = [{ polys, part, absent, moved }].
 * `polys` are the feature's own polygons (rings as published), less any polygon an entry moves away or splits off;
 * a moved or split polygon is a piece of the TARGET unit's first feature. A feature left with no polygon keeps an
 * empty piece list. Returns [{ f, code, iso3, pieces }] in the order of `ne.f`.
 */
export function unitPieces(ne, parts = readOutlineParts()) {
  const out = ne.f.map((f) => ({ f, code: codeOfName(f.n), iso3: f.i, rest: polysOf(f.g).map((p) => p), pieces: [] }));
  const byCode = new Map();
  for (const u of out) if (u.code) { if (!byCode.has(u.code)) byCode.set(u.code, []); byCode.get(u.code).push(u); }
  for (const e of parts) {
    const target = (byCode.get(e.code) || [])[0];
    if (!target) throw new Error(OUTLINE_PARTS + ': ' + e.code + ' (' + e.part + ') is not a unit of the outline set');
    const sources = byCode.get(e.moveFrom || e.code) || [];
    if (!sources.length) throw new Error(OUTLINE_PARTS + ': ' + e.moveFrom + ' (moveFrom of ' + e.part + ') is not a unit of the outline set');
    const [w, s, ea, n] = e.bbox, got = [];
    for (const u of sources) {
      const keep = [];
      for (const poly of u.rest) {
        const b = ringBox(poly[0]);
        const inside = b[0] >= w && b[2] <= ea && b[1] >= s && b[3] <= n;
        const meets = !(b[2] < w || b[0] > ea || b[3] < s || b[1] > n);
        if (inside) got.push(poly);
        else if (meets && (b[0] < w || b[2] > ea || b[1] < s || b[3] > n) && ringInBox(poly[0], e.bbox)) throw new Error(OUTLINE_PARTS + ': a polygon of ' + u.code + ' lies partly inside the box of ' + e.part + ' ' + JSON.stringify(b.map((x) => +x.toFixed(3))));
        else keep.push(poly);
      }
      u.rest = keep;
    }
    if (!got.length) throw new Error(OUTLINE_PARTS + ': the box of ' + e.code + ' ' + e.part + ' selects no polygon of ' + (e.moveFrom || e.code) + ' — re-check it against data/admin1-world.json.gz');
    target.pieces.push({ polys: got, part: e.part, absent: e.absent, moved: e.moveFrom || null });
  }
  for (const u of out) { if (u.rest.length) u.pieces.unshift({ polys: u.rest, part: null, absent: [], moved: null }); delete u.rest; }
  return out;
}
/* a polygon whose box overlaps the selector's is «partly inside» only if one of its own vertices is inside it — a
   large polygon whose box merely reaches over the selector (Kyushu's box against the Tokara box) is not selected */
function ringInBox(r, [w, s, e, n]) { return r.some((p) => p[0] >= w && p[0] <= e && p[1] >= s && p[1] <= n); }
