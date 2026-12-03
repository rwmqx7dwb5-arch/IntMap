/* ==========================================================================
 * scripts/histrecon/atoms/mullercrepon-units.mjs   (hist-region-africa · atom set «mc-col-units@V1.0»)
 *
 * ATOMS = the colonial administrative units of Sub-Saharan Africa as Carl Müller-Crepon publishes them
 * (Harvard Dataverse doi:10.7910/DVN/9JI06R, replication/data/col_units_full.geojson, V1.0): 1,858 polygons in
 * 95 snapshots (a present-day country `iso3c` and a map `year`), each a `district` with an optional `region`.
 *
 * WHY A SNAPSHOT IS AN ATOM SET AND NOT ONLY A RECORD. scripts/histsurveys/mullercrepon.mjs already draws the
 * snapshots as a dated record — but only for the year of the map, because the file says nothing about how long a
 * layout was in force, and only where the snapshot's units are the first level. Two kinds of ground were therefore
 * left empty although the publisher had traced the lines:
 *   · the years before and after a snapshot during which the same layout was in force — a dossier now states that
 *     span with its sources and draws the snapshot's own polygons over it;
 *   · snapshots whose units are BELOW the first level (Madagascar 1937: 81 districts and no region; the Gold Coast
 *     1927/1946 districts under the Colony, Ashanti and the Northern Territories; Southern Rhodesia's districts under
 *     Mashonaland and Matabeleland) — a dossier now states which districts each first-level unit held, and the unit
 *     is the union of those district polygons, exactly as a province is the union of its counties elsewhere.
 * The lines are the publisher's, unchanged; a dossier only says when a layout was in force and what belonged to what.
 *
 * IDS AND GROUPS. An atom is one feature of the file: id «MC-<feature index in col_units_full.geojson V1.0>». The
 * index is stable because the set is pinned to the file's version (`SET`); a new upstream version is a new set.
 * The catalogue key is the feature's present-day country (`iso3c`); every atom's `group` is its snapshot
 * («MDG 1937»), so a dossier names the one snapshot it draws with `atomGroups` (snapshots of one country overlap —
 * each is a complete map of the colony — and the partition test must see only one of them at a time).
 *
 * THE SEA IS NOT A DISTRICT. The publisher's polygons are traced from colonial maps; along coasts they spill into
 * the sea or fall short of today's shore by a few km. Every atom is intersected with the LAND of Natural Earth 10m
 * admin-0 (public domain, the same pinned commit as ne-admin1) — every country's land, so a colonial line that ran
 * through what is now another country is kept and only sea is removed. Nothing is added where the traced shore
 * falls short. Rings are cleaned (consecutive duplicates dropped, closed) and snapped to 1e-9°, as in the other sets.
 *
 * LICENCE. Dataverse labels V1.0 CC0 1.0. In 12 of the 95 snapshots the outer frame coincides with CShapes 2.0
 * (CC BY-NC-SA 4.0) to the km² (scripts/histsurveys/mullercrepon.mjs --frames), i.e. it was taken from CShapes, and a
 * CC0 label downstream does not lift those terms. This set never ships such a frame: the atoms of those snapshots are
 * clipped to today's Natural Earth country outlines instead of to land (THE FRAMES THAT ARE CSHAPES', below), so
 * only the publisher's own inner lines and public-domain outer lines reach the bundle.
 * ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import pc from 'polygon-clipping';
import { area as turfArea } from '@turf/turf';
import { cacheDir, SHA as NE_SHA } from './ne-admin1.mjs';

export const VERSION = '1.0';
export const SET = 'mc-col-units@V1.0';   // = 'V' + VERSION (a literal: the catalogue lock and the gates read it as data)
export const SOURCE = {
  publisher: 'Carl Müller-Crepon (London School of Economics), via Harvard Dataverse',
  title: 'Colonial administrative units of Sub-Saharan Africa, 1895–1964 (col_units_full V1.0) — as parts of reconstructed first-level units',
  url: 'https://doi.org/10.7910/DVN/9JI06R',
  licence: 'CC0 1.0',
  licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
  citation: 'Müller-Crepon, Carl. Replication Data for: Ethnic Geography and the Colonial Design of Administrative Units in Sub-Saharan Africa. Harvard Dataverse, doi:10.7910/DVN/9JI06R (CC0 1.0). Comparative Political Studies.',
  attribution: false, creditRequired: false,
  /* the js/reference-data.js row that names the publisher (CC0 asks for no credit; IntMap names its sources anyway) */
  creditRow: 'Carl Müller-Crepon (LSE) — colonial administrative units of Sub-Saharan Africa (CC0 1.0), parts of the reconstructed colonial divisions',
};
const SOURCE_SHA256 = '770fa2a9035451af0fa3f35a6b36aea9fa5f05774e473812097e153601111493';
const SNAP = 1e9;
const HERE = path.dirname(fileURLToPath(import.meta.url));

let _fc = null;
async function collection() {
  if (_fc) return _fc;
  /* the harvester owns the download (licence re-read, Range read of one archive member) and its cache. It is RUN, not
     imported: it imports scripts/build-hist-admin-recon.mjs, which loads this module while it is itself loading, and an
     import here deadlocks the two top-level awaits (measured 2026-12-02: «unsettled top-level await» in dossier-check). */
  const dir = path.join(os.tmpdir(), 'intmap-histsurveys-cache', 'mullercrepon');
  if (!fs.existsSync(path.join(dir, 'licence.json')) || !fs.existsSync(path.join(dir, 'col_units_full.geojson')))
    execFileSync(process.execPath, [path.join(HERE, '..', '..', 'histsurveys', 'mullercrepon.mjs'), '--fetch'], { stdio: 'inherit' });
  const stamp = JSON.parse(fs.readFileSync(path.join(dir, 'licence.json'), 'utf8'));
  if (stamp.version !== VERSION) throw new Error('mc-col-units: the cached file is version ' + stamp.version + ', this set is ' + VERSION + ' — a new version is a new set (feature indices are its ids)');
  const bytes = fs.readFileSync(path.join(dir, 'col_units_full.geojson'));
  if (createHash('sha256').update(bytes).digest('hex') !== SOURCE_SHA256) {
    throw new Error('mc-col-units: V1.0 geometry hash differs; review the feature and component IDs before rebuilding');
  }
  _fc = JSON.parse(bytes.toString('utf8'));
  return _fc;
}

const want = (countries, iso) => !countries || !countries.length || countries.includes(iso);

/** the group of every feature: its snapshot «<iso3c> <year>», or «<iso3c> <year> (copy N)» for a SECOND DIGITISATION of the
    same map. The file holds one snapshot twice: a contiguous run of features whose district names mostly repeat names an
    earlier run of the same snapshot already has is another tracing of that map, not more districts — and the partition test
    must see one tracing at a time. MEASURED 2026-12-02 on V1.0: of the 95 snapshots only «ZMB 1948» qualifies (features
    1823–1844 repeat 15 of their 22 names from 1259–1279); every other later run repeats at most one name (a district drawn
    in two parts). Expires with the file version (`SET`). */
export function snapshotGroups(features) {
  const runs = new Map();
  features.forEach((f, i) => {
    const p = f.properties, k = p.iso3c + ' ' + p.year, rs = runs.get(k) || [];
    const last = rs[rs.length - 1];
    if (last && last.end === i - 1) { last.end = i; last.names.push(p.district); } else rs.push({ start: i, end: i, names: [p.district] });
    runs.set(k, rs);
  });
  const group = new Array(features.length);
  for (const [k, rs] of runs) {
    const seen = new Set(); let copy = 1;
    for (const r of rs) {
      const repeated = r.names.filter((n) => n && seen.has(n)).length;
      if (r.names.length >= 3 && repeated * 2 > r.names.length) copy++;   /* a run of one or two features repeating a name is one district drawn in parts (CAF and TCD 1946, CIV 1906) */
      for (let i = r.start; i <= r.end; i++) group[i] = copy > 1 ? k + ' (copy ' + copy + ')' : k;
      for (const n of r.names) seen.add(n);
    }
  }
  return group;
}

/* Some snapshots group separate islands under a single name. Keep their source outlines
   and distinguish their historical memberships in the dossiers. Names are in the order
   of the zero-based polygon indices in the pinned V1.0 file. */
const REVIEWED_COMPONENTS = new Map([
  [551, ['Mafia', 'Unguja', 'Pemba']],
  [912, ['Sainte-Marie', 'Nosy-Be', 'Moheli', 'Anjouan', 'Grande-Comore']],
  [1575, ['Mafia', 'Unguja', 'Pemba']],
]);

export function featureAtoms(feature, index) {
  const geom = feature.geometry;
  if (!geom) return [];
  const id = 'MC-' + index;
  const names = REVIEWED_COMPONENTS.get(index);
  if (!names) return [{ id, name: feature.properties.district || feature.properties.region || null,
    polygons: geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates }];
  if (geom.type !== 'MultiPolygon' || geom.coordinates.length !== names.length) {
    throw new Error(id + ': expected one component per reviewed island');
  }
  return names.map((name, k) => ({ id: id + '-' + name.toLowerCase(), name, polygons: [geom.coordinates[k]] }));
}

/** { <iso3c>: [{ id, name, group: '<iso3c> <year>' (see snapshotGroups), region }] } */
export async function catalogue(countries) {
  const out = {};
  const feats = (await collection()).features, group = snapshotGroups(feats);
  feats.forEach((f, i) => {
    const p = f.properties;
    if (!f.geometry || !want(countries, p.iso3c)) return;
    for (const { id, name } of featureAtoms(f, i)) {
      (out[p.iso3c] ||= []).push({ id, name, group: group[i], region: p.region || null });
    }
  });
  return out;
}

function clean(ring) {
  const out = [];
  for (const p of ring) {
    const q = [Math.round(p[0] * SNAP) / SNAP, Math.round(p[1] * SNAP) / SNAP];
    const l = out[out.length - 1];
    if (!l || l[0] !== q[0] || l[1] !== q[1]) out.push(q);
  }
  if (out.length && (out[0][0] !== out[out.length - 1][0] || out[0][1] !== out[out.length - 1][1])) out.push(out[0].slice());
  return out.length >= 4 ? out : null;
}
function boxOf(polys) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const p of polys) for (const [x, y] of p[0]) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; }
  return [a, b, c, d];
}

/* every country's land (Natural Earth 10m admin-0) — only sea is removed (see THE SEA IS NOT A DISTRICT) */
let _land = null;
async function land() {
  if (_land) return _land;
  const file = path.join(cacheDir(), 'ne_10m_admin0-' + NE_SHA.slice(0, 7) + '.geojson');
  if (!fs.existsSync(file)) {
    const u = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/' + NE_SHA + '/geojson/ne_10m_admin_0_countries.geojson';
    const r = await fetch(u);
    if (!r.ok) throw new Error('Natural Earth admin-0 ' + r.status + ' ' + u);
    fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  }
  _land = [];
  for (const f of JSON.parse(fs.readFileSync(file, 'utf8')).features) {
    const g = f.geometry;
    if (!g) continue;
    for (const poly of g.type === 'Polygon' ? [g.coordinates] : g.coordinates) _land.push({ poly, box: boxOf([poly]) });
  }
  return _land;
}
async function onLand(polys) {
  const [a, b, c, d] = boxOf(polys);
  const near = (await land()).filter(({ box: q }) => q[0] <= c && q[2] >= a && q[1] <= d && q[3] >= b).map((l) => l.poly);
  if (!near.length) return [];
  return pc.intersection(polys, near.length === 1 ? near[0] : pc.union(...near.map((p) => [p])));
}

/* ── THE FRAMES THAT ARE CSHAPES' (see LICENCE). The harvester measures every snapshot's union against CShapes 2.0
   (`mullercrepon.mjs --frames-json`, the one measure; cached per source and CShapes bundle). For a snapshot whose
   frame is CShapes', the outer line is not taken from the file: its atoms are clipped to the Natural Earth admin-0
   outline (public domain) of the present-day countries most of whose land lay inside the colony, instead of to all
   land. The publisher's own inner lines stay; the colony's outer line becomes today's border, and ground that lay
   in the colony but is today in another country is dropped from these atoms (that country's records answer for it).
   «Most of its land» is a majority (> 1/2 of the country's area), the rule that assigns a present-day atom to the
   unit holding most of it elsewhere in the reconstruction. */
let _frames = null;
function cshapesFramed() {
  if (_frames) return _frames;
  const cs = path.join(HERE, '..', '..', '..', 'data', 'cshapes.js');
  const key = createHash('sha256').update(SOURCE_SHA256).update(fs.readFileSync(cs)).digest('hex').slice(0, 12);
  const file = path.join(cacheDir(), 'mc-frames-' + key + '.json');
  if (!fs.existsSync(file)) {
    const out = execFileSync(process.execPath, [path.join(HERE, '..', '..', 'histsurveys', 'mullercrepon.mjs'), '--frames-json'], { maxBuffer: 1 << 26 });
    fs.writeFileSync(file, out);
  }
  _frames = new Set(JSON.parse(fs.readFileSync(file, 'utf8')).filter((r) => r.frameIsCShapes).map((r) => r.key));
  return _frames;
}
const _todayFrame = new Map();
async function todayFrame(key, feats) {
  if (_todayFrame.has(key)) return _todayFrame.get(key);
  const file = path.join(cacheDir(), 'ne_10m_admin0-' + NE_SHA.slice(0, 7) + '.geojson');
  await land();   // fetches the file
  const polysOf = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);
  const area = (mp) => (mp.length ? turfArea({ type: 'MultiPolygon', coordinates: mp }) : 0);
  const snap = feats.map((f) => polysOf(f.geometry));
  const sbox = boxOf(snap.flat());
  const keep = [];
  for (const c of JSON.parse(fs.readFileSync(file, 'utf8')).features) {
    if (!c.geometry) continue;
    const cp = polysOf(c.geometry), q = boxOf(cp);
    if (q[0] > sbox[2] || q[2] < sbox[0] || q[1] > sbox[3] || q[3] < sbox[1]) continue;
    let inside = 0;
    for (const s of snap) inside += area(pc.intersection(s, cp));
    if (inside > area(cp) / 2) keep.push(cp);
  }
  const frame = keep.length ? pc.union(...keep) : [];
  _todayFrame.set(key, frame);
  return frame;
}

/** Map id → MultiPolygon at the publisher's precision (snapped to 1e-9°), less the sea */
export async function geometries(countries) {
  const out = new Map();
  const feats = (await collection()).features;
  const framed = cshapesFramed();
  const snapKey = (f) => f.properties.iso3c + ' ' + f.properties.year;
  for (let i = 0; i < feats.length; i++) {
    const f = feats[i];
    if (!f.geometry || !want(countries, f.properties.iso3c)) continue;
    const frame = framed.has(snapKey(f)) ? await todayFrame(snapKey(f), feats.filter((g) => g.geometry && snapKey(g) === snapKey(f))) : null;
    for (const { id, polygons } of featureAtoms(f, i)) {
      const polys = [];
      for (const poly of polygons) {
        const rings = poly.map(clean);
        if (rings[0]) polys.push(rings.filter(Boolean));
      }
      let kept;
      try {
        kept = polys.length ? (frame ? (frame.length ? pc.intersection(polys, frame) : []) : await onLand(polys)).map((p) => p.map(clean).filter(Boolean)).filter((p) => p.length) : [];
      } catch (e) {
        throw new Error('mc-col-units: ' + id + ' (' + f.properties.iso3c + ' ' + f.properties.year + ') did not clip to land: ' + e.message);
      }
      if (kept.length) out.set(id, kept);
    }
  }
  return out;
}
