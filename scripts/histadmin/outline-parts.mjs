/* ============================================================================
 *  outline-parts.mjs — a present-day first-level outline, split into the pieces whose history differs
 * ----------------------------------------------------------------------------
 *  Natural Earth's admin-1 set (data/admin1-world.json.gz) gives one outline per unit as it stands today.
 *  History it cannot carry is recorded with its sources in scripts/histadmin/outline-parts.json:
 *    · a piece filed under the WRONG unit (the Amami Islands sit under JP-47 Okinawa; they are Kagoshima's), and
 *    · a piece of a unit that was not part of it for a stated span (the Tokara and Amami Islands, under United
 *      States administration from SCAPIN-677 until their return in 1952 and 1953), and
 *    · the date when an existing unit began its role as a subdivision of its present country, and
 *    · continuation and expiry dates tied to exact old footprints when a legal reform changes a set.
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
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const OUTLINE_PARTS = 'scripts/histadmin/outline-parts.json';
const CODE = /^[A-Z]{2}-[A-Z0-9]{1,3}~?$/;
const HASC = /^[A-Z]{2}\.[A-Z0-9]{2,3}$/;

const stamp = (s) => { const m = /^(-?\d{1,6})-(\d\d)-(\d\d)$/.exec(String(s)); if (!m) throw new Error(OUTLINE_PARTS + ': «' + s + '» is not YYYY-MM-DD'); return (+m[1]) * 10000 + (+m[2]) * 100 + (+m[3]); };
export const codeOfName = (n) => String(n || '').split('|').find((p) => CODE.test(p)) || null;
const polysOf = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);
const hascOf = (n) => String(n || '').split('|').find((p) => HASC.test(p)) || '';
function ringBox(r) { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const p of r) { if (p[0] < a) a = p[0]; if (p[0] > c) c = p[0]; if (p[1] < b) b = p[1]; if (p[1] > d) d = p[1]; } return [a, b, c, d]; }

function readOutlineHistory(root) {
  const f = path.join(root, OUTLINE_PARTS);
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : {};
}

/** Exact coordinates, independent of polygon order, ring start, and winding. */
export function outlineShapeKey(polys) {
  const ringKey = (ring) => {
    const length = ring.length - 1;
    let start = 0;
    for (let i = 1; i < length; i++) {
      if (ring[i][0] < ring[start][0] || (ring[i][0] === ring[start][0] && ring[i][1] < ring[start][1])) start = i;
    }
    const forward = JSON.stringify(Array.from({ length }, (_, i) => ring[(start + i) % length]));
    const backward = JSON.stringify(Array.from({ length }, (_, i) => ring[(start - i + length) % length]));
    return forward < backward ? forward : backward;
  };
  const keys = polys.map(([outer, ...holes]) => JSON.stringify([ringKey(outer), holes.map(ringKey).sort()])).sort();
  return createHash('sha256').update(JSON.stringify(keys)).digest('hex');
}

/** A repeated ISO identifier with disagreeing identifiers names more than one mapped unit. */
export function outlineIdentityConflicts(ne) {
  const first = new Map(), conflicts = new Set();
  for (const f of ne.f) {
    const code = codeOfName(f.n), hasc = hascOf(f.n);
    if (!code || !hasc) continue;
    const key = f.i + '/' + code;
    if (first.has(key) && first.get(key) !== hasc) conflicts.add(key);
    else first.set(key, hasc);
  }
  return conflicts;
}

function readOutlineShapeDates(root, field, dateName) {
  const byUnit = new Map();
  for (const limit of readOutlineHistory(root)[field] || []) {
    if (!/^[A-Z]{3}$/.test(limit.parent || '') || !limit.why || !limit.shapes
        || !limit.sources?.some((s) => s?.url)) throw new Error(OUTLINE_PARTS + ': an outline date needs a parent, exact shape hashes, date and source');
    const at = stamp(limit[dateName]);
    for (const [code, hashes] of Object.entries(limit.shapes)) {
      if (!CODE.test(code) || !Array.isArray(hashes) || !hashes.length) throw new Error(OUTLINE_PARTS + ': invalid outline expiry unit ' + code);
      const key = limit.parent + '/' + code;
      if (!byUnit.has(key)) byUnit.set(key, new Map());
      const spans = byUnit.get(key);
      for (const hash of hashes) {
        if (!/^[0-9a-f]{64}$/.test(hash) || spans.has(hash)) throw new Error(OUTLINE_PARTS + ': invalid or repeated outline expiry shape ' + key);
        spans.set(hash, at);
      }
    }
  }
  return byUnit;
}
/** A documented end applies to the identified old shape, including when its code is reused. */
export const readOutlineExpiries = (root = ROOT) => readOutlineShapeDates(root, 'outlineExpiries', 'until');
export const readOutlineContinuations = (root = ROOT) => readOutlineShapeDates(root, 'outlineContinuations', 'from');

export function outlineShapeDate(f, dates) {
  const limits = dates.get(f.i + '/' + codeOfName(f.n));
  return limits?.get(outlineShapeKey(polysOf(f.g)));
}

/** the record, with its dates as stamps — [{code, part, moveFrom, bbox, absent: [[from, to)], sources}] */
export function readOutlineParts(root = ROOT) {
  const doc = readOutlineHistory(root);
  return (doc.parts || []).map((p) => {
    if (!CODE.test(p.code || '') || !p.part || !p.select || !Array.isArray(p.select.bbox) || p.select.bbox.length !== 4) throw new Error(OUTLINE_PARTS + ': an entry needs code, part and select.bbox — ' + JSON.stringify(p).slice(0, 120));
    if (!Array.isArray(p.sources) || !p.sources.some((s) => s && s.url)) throw new Error(OUTLINE_PARTS + ': ' + p.code + ' ' + p.part + ' cites no source with a url');
    const absent = (p.absent || []).map(([a, b]) => [stamp(a), stamp(b)]);
    for (const [a, b] of absent) if (!(a < b)) throw new Error(OUTLINE_PARTS + ': ' + p.code + ' ' + p.part + ' has an absent span that does not run forward');
    return { code: p.code, part: p.part, moveFrom: p.moveFrom || null, bbox: p.select.bbox, absent, sources: p.sources };
  });
}

function mergeAbsences(windows) {
  const out = [];
  for (const [from, to] of [...windows].sort(([a], [b]) => a - b)) {
    const prev = out.at(-1);
    if (prev && prev[1] >= from) prev[1] = Math.max(prev[1], to);
    else out.push([from, to]);
  }
  return out;
}

/** Sourced windows when an entire outline was absent, keyed by its Natural Earth parent and unit code. */
export function readOutlineAbsences(root = ROOT) {
  const byUnit = new Map();
  for (const entry of readOutlineHistory(root).outlineAbsences || []) {
    if (!/^[A-Z]{3}$/.test(entry.parent || '') || !entry.why || !Array.isArray(entry.codes) || !entry.codes.length ||
        new Set(entry.codes).size !== entry.codes.length || !entry.codes.every((code) => CODE.test(code)) ||
        !Array.isArray(entry.absent) || !entry.absent.length || !Array.isArray(entry.sources) || !entry.sources.some((s) => s?.url)) {
      throw new Error(OUTLINE_PARTS + ': a whole-outline absence needs a parent, unit codes, windows, a reason and sources');
    }
    const absent = entry.absent.map((span) => {
      if (!Array.isArray(span) || span.length !== 2) throw new Error(OUTLINE_PARTS + ': an absence needs two dates');
      const [from, to] = span.map(stamp);
      if (from >= to) throw new Error(OUTLINE_PARTS + ': an absent span does not run forward');
      return [from, to];
    });
    for (const code of entry.codes) {
      const key = entry.parent + '/' + code;
      byUnit.set(key, mergeAbsences([...(byUnit.get(key) || []), ...absent]));
    }
  }
  return byUnit;
}

/** One sourced start of the current subdivision role per ISO unit. */
export function readOutlineRoles(root = ROOT) {
  const byCode = new Map();
  for (const role of readOutlineHistory(root).roles || []) {
    if (!/^[A-Z]{3}$/.test(role.parent || '') || !role.role
        || !Array.isArray(role.codes) || !role.codes.length
        || !Array.isArray(role.sources) || !role.sources.some((s) => s?.url)) {
      throw new Error(OUTLINE_PARTS + ': a subdivision role needs a parent, a role, ISO unit codes and a cited source');
    }
    if ((role.from == null) === (role.notBefore == null)) throw new Error(OUTLINE_PARTS + ': a role needs exactly one of from or notBefore');
    const from = stamp(role.from ?? role.notBefore);
    const outlineFrom = role.outlineFrom == null ? null : stamp(role.outlineFrom);
    if (outlineFrom != null && (role.from == null || outlineFrom < from)) throw new Error(OUTLINE_PARTS + ': outlineFrom must follow an established role');
    for (const code of role.codes) {
      if (!CODE.test(code) || byCode.has(code)) throw new Error(OUTLINE_PARTS + ': invalid or repeated subdivision role code ' + code);
      byCode.set(code, { parent: role.parent, from,
        ...(role.notBefore != null ? { limitOnly: true } : {}),
        ...(outlineFrom != null ? { outlineFrom } : {}) });
    }
  }
  return byCode;
}

export function outlineRoleStart(roles, code, parent) {
  const role = roles.get(code);
  if (role && role.parent !== parent) throw new Error(OUTLINE_PARTS + ': the cited role of ' + code + ' is in ' + role.parent + ', but its outline is in ' + parent);
  return role?.from;
}

/** The previously published draw windows, keyed by both parent and unit. Dates are half-open. */
export function readPublishedFillLives(root = ROOT) {
  const filename = path.join(root, 'scripts', 'histadmin', 'published-fill-lives.json');
  return fs.existsSync(filename) ? JSON.parse(fs.readFileSync(filename, 'utf8')).units : {};
}

export function readPublishedFillShapes(root = ROOT) {
  const filename = path.join(root, 'scripts', 'histadmin', 'published-fill-lives.json');
  return fs.existsSync(filename) ? JSON.parse(fs.readFileSync(filename, 'utf8')).shapes || {} : {};
}

/**
 * The outline set as pieces: one entry per Natural Earth feature, `pieces` = [{ polys, part, absent, moved }].
 * `polys` are the feature's own polygons (rings as published), less any polygon an entry moves away or splits off;
 * a moved or split polygon is a piece of the TARGET unit's first feature. A feature left with no polygon keeps an
 * empty piece list. Returns [{ f, code, iso3, pieces }] in the order of `ne.f`.
 */
export function unitPieces(ne, parts = readOutlineParts(), absences = readOutlineAbsences()) {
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
  for (const u of out) {
    const absent = absences.get(u.iso3 + '/' + u.code) || [];
    if (absent.length) for (const piece of u.pieces) piece.absent = mergeAbsences([...piece.absent, ...absent]);
    if (u.rest.length) u.pieces.unshift({ polys: u.rest, part: null, absent, moved: null });
    delete u.rest;
  }
  return out;
}
/* a polygon whose box overlaps the selector's is «partly inside» only if one of its own vertices is inside it — a
   large polygon whose box merely reaches over the selector (Kyushu's box against the Tokara box) is not selected */
function ringInBox(r, [w, s, e, n]) { return r.some((p) => p[0] >= w && p[0] <= e && p[1] >= s && p[1] <= n); }
