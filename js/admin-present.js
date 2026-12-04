/* ============================================================================
 *  admin-present.js — WHERE A PAST DATE'S SUBDIVISIONS ARE TODAY'S SUBDIVISIONS
 * ----------------------------------------------------------------------------
 *  「1950年みたいな、今と同じにもかかわらず都道府県境界がオリジナルのものかつ変な感じになってる」
 *  「絶対ほかの国もこうなってる」 (2026-11-16)
 *
 *  MEASURED 2026-11-16 at 1950-06-15 over 関西 (z7.5): the prefecture line on screen was TWO records
 *  at once — OpenHistoricalMap's tile lines (start 1872, NO end: still in force today) and
 *  data/hist-admin-fill.js (Natural Earth 10 m admin-1, simplified at 0.01°: today's prefectures,
 *  carried back). Neither is the line the map draws at Now (OpenFreeMap's `boundary`, i.e. OSM).
 *  Against that line the fill's edges were off by 1.08 km at the median, 2.81 km at p90, 4.29 km
 *  at p99 and 6.53 km at the worst of 1,301 sampled vertices. Same units, same boundaries — drawn
 *  as a different, coarser, doubled line purely because the clock had moved.
 *
 *  ⚠ THE RULE, AND IT IS NOT JAPAN'S. A unit in force at the reader's date whose record is still
 *  in force TODAY (its span is open — `f[5] >= 9999` in every bundle row) is a statement by that
 *  record that its boundary has not changed since. Where every unit in force is such a unit, the
 *  boundaries on the ground at that date ARE today's boundaries, so they are drawn by the same
 *  supply and at the same precision as at Now. Where a unit that has since ended is in force (a
 *  boundary that is no longer today's), the era record still draws it. Where no unit is in force,
 *  nothing is claimed and nothing modern is drawn either (#R530: today's provinces must never be
 *  painted over a date no record speaks for).
 *
 *  ⚠ THE SEAM BETWEEN THE TWO IS A ZONE, NOT A LINE, AND ITS WIDTH IS MEASURED. The era outlines are
 *  coarser than the present line by up to `PRESENT_EPS_KM`, so a test «is this point inside an
 *  unchanged unit» is wrong within that distance of the outline: a modern line along the coast lands
 *  in the record's sea, a modern line meeting a changed neighbour pokes into it. So:
 *    · within EPS of an unchanged unit, and not within EPS of a changed one → today's line;
 *    · within EPS of a changed unit → the era record's line (it states that boundary; the present
 *      supply does not know which of its lines are which).
 *  The era line is clipped by the SAME predicate, negated, so every piece of ground has exactly one
 *  supply — never both (a doubled boundary is what the reader complained of), never neither.
 *
 *  ⚠ PURE. No map, no window: everything here is evaluated by tests/hist-modern-admin-checks.test.mjs
 *  (.agents/rules/no-ad-hoc-hardcoding.md §5, #R505 — a check that reads source cannot see behaviour).
 * ==========================================================================*/

/* ⚠ THE CONSTANT, WITH ITS THREE FACTS (.agents/rules/no-ad-hoc-hardcoding.md §4)
   OBSERVATION: 2026-11-16, 1950-06-15, view 135.8°E 35.0°N z7.5 — every third vertex of the OpenFreeMap
     admin_level 3-4 lines in view (1,301) against the nearest edge of the first-tier units in force
     (17 from data/hist-admin-fill.js, 1 from data/hist-admin1.js): max 6.53 km. Natural Earth's 10 m
     admin-1 is the coarsest outline the first tier ships, so its worst case bounds the seam.
   EXPIRES: if a coarser outline is spliced into a tier (a new HIST_ADMIN_GAPS record), or the fill is
     rebuilt from a finer source — re-measure with the same query and move the number either way.
   OWNER: this file; nothing else carries a copy. ⚠ (hist-admin-continuity, 2026-12-02) The SUBDIVISIONS no longer read
     `makeRegion` or this number: a past date draws today's subdivisions where a tracking source covers the ground and no
     record says it changed, and that rule and its own tolerance are js/admin-continuity.js. `makeRegion` and the seam
     here serve the country border (js/time-borders.js). */
export const PRESENT_EPS_KM = 7;

const KM_LAT = 110.574;              /* km per degree of latitude (WGS84 mean) */
const KM_LNG0 = 111.320;             /* km per degree of longitude at the equator */

/** the span of a bundle row reaches today: the builders write an open end as year 9999 */
export function rowIsOpen(row) { return !!row && +row[5] >= 9999; }
/** the row draws a unit as it is today — its own span reaches today, or its record (an entry of HIST_ADMIN_GAPS,
    js/border-coast.js) states that every row it holds is a present-day outline (`todayOutline`) */
export function rowIsToday(row, record) { return rowIsOpen(row) || !!(record && record.todayOutline); }

function polysOf(g) {
  if (!g) return [];
  if (g.type === 'Polygon') return [g.coordinates];
  if (g.type === 'MultiPolygon') return g.coordinates || [];
  return [];
}
function bboxOfPoly(poly) {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const p of (poly[0] || [])) { if (p[0] < w) w = p[0]; if (p[0] > e) e = p[0]; if (p[1] < s) s = p[1]; if (p[1] > n) n = p[1]; }
  return [w, s, e, n];
}
/* even-odd over every ring of one polygon: a hole flips the answer back, as it should */
function inPoly(poly, x, y) {
  let inside = false;
  for (const r of poly) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const xi = r[i][0], yi = r[i][1], xj = r[j][0], yj = r[j][1];
      if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
    }
  }
  return inside;
}

/* a 1° bucket index over polygon boxes — the question is asked thousands of times per view */
function makeIndex(polys) {
  const cells = new Map();
  const items = polys.map(p => ({ p, b: bboxOfPoly(p) }));
  items.forEach((it, k) => {
    const [w, s, e, n] = it.b; if (!isFinite(w)) return;
    for (let cx = Math.floor(w); cx <= Math.floor(e); cx++) for (let cy = Math.floor(s); cy <= Math.floor(n); cy++) {
      const key = cx + ':' + cy; let a = cells.get(key); if (!a) cells.set(key, a = []); a.push(k);
    }
  });
  return function has(x, y) {
    const a = cells.get(Math.floor(x) + ':' + Math.floor(y)); if (!a) return false;
    for (const k of a) { const it = items[k], b = it.b; if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue; if (inPoly(it.p, x, y)) return true; }
    return false;
  };
}

/* the points a disc of radius r is sampled at: two rings of eight, so a changed unit narrower than the gap
   between eight samples on the outer ring is still seen by the inner one */
function discOffsets(r) {
  const out = [[0, 0]];
  for (const f of [0.5, 1]) for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; out.push([Math.cos(a) * r * f, Math.sin(a) * r * f]); }
  return out;
}

/**
 * makeRegion(features, { epsKm }) — the ground on which a date's subdivisions are today's.
 * `features`: the units in force at the date, each a GeoJSON Feature whose `properties._open` says
 * whether its record is still in force today.
 * Returns { empty, changed, modernAt(lng,lat), inPresent(lng,lat) }.
 */
export function makeRegion(features, opts) {
  const eps = (opts && opts.epsKm != null) ? +opts.epsKm : PRESENT_EPS_KM;
  const M = [], N = [];
  for (const f of (features || [])) {
    const ps = polysOf(f && f.geometry); if (!ps.length) continue;
    ((f.properties && f.properties._open) ? M : N).push(...ps);
  }
  const inM = makeIndex(M), inN = makeIndex(N);
  const disc = discOffsets(eps);
  function near(has, x, y) {
    const kx = KM_LNG0 * Math.max(Math.cos(y * Math.PI / 180), 0.05);
    for (const [dx, dy] of disc) if (has(x + dx / kx, y + dy / KM_LAT)) return true;
    return false;
  }
  /* the answer is a property of the GROUND, not of the segment asking, so it is memoised on a lattice a
     quarter of the seam wide: the seam is already that fuzzy, and a world view asks it for every vertex */
  const step = (eps / 4) / KM_LAT, memo = new Map();
  function modernAt(x, y) {
    if (!M.length) return false;
    const i = Math.round(x / step), j = Math.round(y / step), key = i + ':' + j;
    let v = memo.get(key); if (v !== undefined) return v;
    const cx = i * step, cy = j * step;
    v = near(inM, cx, cy) && !near(inN, cx, cy);
    if (memo.size > 400000) memo.clear();
    memo.set(key, v); return v;
  }
  return { empty: !M.length, changed: N.length, modernAt, inPresent: (x, y) => M.length > 0 && inM(x, y) };
}

/* the output owns its properties: a copy, never the source's object (a vector feature's properties are the tile's) */
const plain = (p) => Object.assign({}, p || {});

/**
 * clipLines(features, keep) — the runs of each line whose segments' midpoints satisfy keep(lng,lat).
 * Optional breaks(a,b) returns fractions along a segment where the evidence or tile supply changes.
 * Classify each interval separately, retaining runs and their source properties.
 */
export function clipLines(features, keep, breaks) {
  const out = [];
  for (const f of (features || [])) {
    const g = f && f.geometry; if (!g) continue;
    const lines = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : [];
    for (const l of lines) {
      let run = null, grade = null;
      const flush = () => {
        if (run) out.push({type:'Feature',geometry:{type:'LineString',coordinates:run},
          properties:grade==='approximate'?Object.assign(plain(f.properties),{BORDERPRECISION:1}):plain(f.properties)});
        run=null;
      };
      function receive(a,b) {
        const next=keep((a[0]+b[0])/2,(a[1]+b[1])/2,f.properties,a,b);
        if (grade!==next) flush();
        grade=next;
        if (next) { if (!run) run=[a]; run.push(b); }
      }
      for (let i=1;i<l.length;i++){
        const a=l[i-1],b=l[i],cuts=breaks?.(a,b);
        let prev=a;
        if(cuts?.length){
          for(const t of [...new Set(cuts)].sort((x,y)=>x-y)){
            if(!(t>0&&t<1)) continue;
            const point=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
            receive(prev,point);
            prev=point;
          }
        }
        receive(prev,b);
      }
      flush();
    }
  }
  return out;
}

/* the lng/lat box of slippy tile z/x/y */
export function tileBox(z, x, y) {
  const n = Math.pow(2, z);
  const lat = t => Math.atan(Math.sinh(Math.PI * (1 - 2 * t / n))) * 180 / Math.PI;
  return [x / n * 360 - 180, lat(y + 1), (x + 1) / n * 360 - 180, lat(y)];
}

/**
 * ownPieces(features) — features read back out of a vector source come once per tile that holds them,
 * each with the tile's buffer, and a parent tile may still be on screen beside its children. Drawn as
 * they come, a dashed line would be struck twice wherever two pieces overlap. Each segment is kept by
 * exactly one tile: the deepest one whose box holds its midpoint, and only from that tile's own piece.
 * `features[i]._z/_x/_y` are the tile MapLibre read the piece from (absent → kept as is).
 */
export function ownPieces(features, { exactTileEdges = false } = {}) {
  const tiles = new Map();
  for (const f of (features || [])) {
    if (f == null || f._z == null) continue;
    const k = f._z + '/' + f._x + '/' + f._y; if (!tiles.has(k)) tiles.set(k, { z: f._z, b: tileBox(f._z, f._x, f._y) });
  }
  const list = Array.from(tiles.values()).sort((a, b) => b.z - a.z);
  const inB = (b, x, y) => x >= b[0] && x < b[2] && y > b[1] && y <= b[3];
  const owner = (x, y) => { for (const t of list) if (inB(t.b, x, y)) return t; return null; };
  // A consumer reusing the visible course must stop at the true tile seam,
  // even when no source vertex lands at the exact crossing.
  const breaks = exactTileEdges ? (a, b) => {
    const cuts = [];
    for (const { b: bounds } of list) {
      for (let axis = 0; axis < 2; axis++) {
        const delta = b[axis] - a[axis];
        if (!delta) continue;
        const other = 1 - axis;
        for (const edge of [bounds[axis], bounds[axis + 2]]) {
          const t = (edge - a[axis]) / delta;
          if (t <= 0 || t >= 1) continue;
          const at = a[other] + t * (b[other] - a[other]);
          if (at >= bounds[other] && at <= bounds[other + 2]) cuts.push(t);
        }
      }
    }
    return cuts;
  } : undefined;
  const out = [];
  for (const f of (features || [])) {
    if (f == null) continue;
    if (f._z == null) { out.push({ type: 'Feature', geometry: f.geometry, properties: plain(f.properties) }); continue; }
    const mine = tiles.get(f._z + '/' + f._x + '/' + f._y);
    for (const g of clipLines([f], (x, y) => owner(x, y) === mine, breaks)) out.push(g);
  }
  return out;
}
/** Index the boundary actually in force, including competing historical edges. A nearby
 * parallel border or a junction must not inherit a better-documented neighbour's precision.
 * Consecutive edges in the same degree cell share one reference into the loaded ring. */
function edgeIndex(trimEnds=false, identify=false) {
  const cells = new Map();
  function add(ring, j, run, owner) {
    const a = ring[j-1], b = ring[j];
    // A segment across the world seam cannot be projected as a 360-degree chord.
    if (Math.abs(a[0] - b[0]) > 180) return;
    const w = Math.floor(Math.min(a[0],b[0])), e = Math.floor(Math.max(a[0],b[0]));
    const s = Math.floor(Math.min(a[1],b[1])), n = Math.floor(Math.max(a[1],b[1]));
    for (let x = w; x <= e; x++) for (let y = s; y <= n; y++) {
      const key = x + ':' + y;
      let spans = cells.get(key);
      if (!spans) cells.set(key, spans = []);
      const last = spans.at(-1);
      if (last && last.ring === ring && last.run === run && last.end === j-1 && last.owner === owner) last.end = j;
      else spans.push({ring, start:j, end:j, run, owner});
    }
  }
  function nearest(x, y, accepts) {
    const kx = KM_LNG0 * Math.max(0.05, Math.cos(y * Math.PI / 180));
    const dx = PRESENT_EPS_KM / kx, dy = PRESENT_EPS_KM / KM_LAT;
    let closest = PRESENT_EPS_KM ** 2, winner, edge;
    for (let cx = Math.floor(x-dx); cx <= Math.floor(x+dx); cx++) {
      for (let cy = Math.floor(y-dy); cy <= Math.floor(y+dy); cy++) {
        for (const span of cells.get(cx + ':' + cy) || []) {
          for (let j = span.start; j <= span.end; j++) {
            const a = span.ring[j-1], b = span.ring[j];
            const ax = (a[0]-x)*kx, ay = (a[1]-y)*KM_LAT;
            const vx = (b[0]-a[0])*kx, vy = (b[1]-a[1])*KM_LAT;
            const norm = vx*vx + vy*vy;
            if (!norm) continue;
            const projected=-(ax*vx+ay*vy)/norm;
            if(trimEnds && ((projected<0 && j===1)||(projected>1 && j===span.ring.length-1))) continue;
            const t = Math.max(0,Math.min(1,projected));
            const distance = (ax+t*vx)**2 + (ay+t*vy)**2;
            // At a shared endpoint the same distance can differ by a few ulps
            // when projected from opposite ends. Keep the stricter dated claim.
            const tolerance=1e-12*Math.max(1,closest);
            if (distance > closest+tolerance || (accepts && !accepts(a[0]+t*(b[0]-a[0]), a[1]+t*(b[1]-a[1])))) continue;
            if (Math.abs(distance-closest)<=tolerance && winner !== undefined) {
              closest=Math.min(closest,distance);
              if (!span.run || !winner || winner[3] !== span.run[3] || winner[4] !== span.run[4]) winner = null;
              else if (span.run[2]>winner[2] || (span.run[2]===winner[2] && span.run[5]!=null && winner[5]==null)) {
                winner=span.run;
                if (identify) edge={a,b,ring:span.ring,j,owner:span.owner};
              } else if (identify && span.run[2]===winner[2] && span.run[5]===winner[5] && span.owner.id<edge.owner.id) {
                edge={a,b,ring:span.ring,j,owner:span.owner};
              }
              continue;
            }
            closest = distance;
            winner = span.run;
            if (identify && span.run) edge={a,b,ring:span.ring,j,owner:span.owner};
          }
        }
      }
    }
    return identify && winner ? {...edge,run:winner} : winner;
  }
  return {add,nearest};
}

// Project local transitions onto the line being classified. A change on a nearby
// unrelated frontier may add a cut but cannot certify an interval: every new midpoint
// is still judged by the same bilateral and tile-supply predicates.
function cutPointIndex() {
  const cells=new Map();
  function add(p){
    const key=Math.floor(p[0])+':'+Math.floor(p[1]);
    let points=cells.get(key);
    if(!points) cells.set(key,points=new Map());
    points.set(p[0]+','+p[1],p);
  }
  function breaks(a,b,classify){
    if(!cells.size || Math.abs(a[0]-b[0])>180) return [];
    const kx=KM_LNG0*Math.max(0.05,Math.cos((a[1]+b[1])*Math.PI/360));
    const vx=(b[0]-a[0])*kx,vy=(b[1]-a[1])*KM_LAT, norm=vx*vx+vy*vy;
    if(!norm) return [];
    const padx=PRESENT_EPS_KM/kx,pady=PRESENT_EPS_KM/KM_LAT;
    const west=Math.floor(Math.min(a[0],b[0])-padx),east=Math.floor(Math.max(a[0],b[0])+padx);
    const south=Math.floor(Math.min(a[1],b[1])-pady),north=Math.floor(Math.max(a[1],b[1])+pady);
    const ts=[];
    let local=false;
    for(let x=west;x<=east;x++) for(let y=south;y<=north;y++){
      const points=cells.get(x+':'+y);
      if(!points) continue;
      for(const p of points.values()){
        const px=(p[0]-a[0])*kx,py=(p[1]-a[1])*KM_LAT, t=(px*vx+py*vy)/norm;
        const nearest=Math.max(0,Math.min(1,t));
        if((px-nearest*vx)**2+(py-nearest*vy)**2>PRESENT_EPS_KM**2) continue;
        local=true;
        if(t>0&&t<1) ts.push(t);
      }
    }
    const sorted=[...new Set(ts)].sort((a,b)=>a-b);
    if(!local || !classify) return sorted;
    // A curved detailed line can cross the nearest-course divide beside the
    // source endpoint. Locate the actual change between neighbouring samples.
    const grade=t=>classify(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t);
    const found=[];
    let last=0;
    for(const end of [...sorted,1]){
      const inset=(end-last)*1e-7;
      let left=last+inset, leftGrade=grade(left);
      for(const right of [(last+end)/2,end-inset]){
        const rightGrade=grade(right);
        if(rightGrade!==leftGrade){
          let lo=left, hi=right;
          for(let i=0;i<24;i++){
            const mid=(lo+hi)/2;
            if(grade(mid)===leftGrade) lo=mid;
            else hi=mid;
          }
          found.push((lo+hi)/2);
        }
        left=right;
        leftGrade=rightGrade;
      }
      last=end;
    }
    return [...sorted,...found].sort((a,b)=>a-b);
  }
  return {add,breaks};
}

function coverageExtent(){
  let west=Infinity,east=-Infinity,south=Infinity,north=-Infinity;
  function add([x,y]){
    west=Math.min(west,x); east=Math.max(east,x);
    south=Math.min(south,y); north=Math.max(north,y);
  }
  function predicate(){
    const dy=PRESENT_EPS_KM/KM_LAT;
    const latitude=Math.min(90,Math.max(Math.abs(south),Math.abs(north))+dy);
    const dx=PRESENT_EPS_KM/(KM_LNG0*Math.max(0.05,Math.cos(latitude*Math.PI/180)));
    return (a,b)=>Math.max(a[0],b[0])>=west-dx && Math.min(a[0],b[0])<=east+dx &&
      Math.max(a[1],b[1])>=south-dy && Math.min(a[1],b[1])<=north+dy;
  }
  return {add,predicate};
}
/** Search the accepted detailed tile lines. An unloaded tile or a location with only an
 * unrelated line cannot erase the historical stroke. */
export function detailedLineCoverage(features) {
  const index=edgeIndex(true), cuts=cutPointIndex(), extent=coverageExtent();
  for (const f of features) {
    const ring=f.geometry.coordinates;
    for(const p of ring) extent.add(p);
    if(ring.length){ cuts.add(ring[0]); cuts.add(ring[ring.length-1]); }
    for (let j=1; j<ring.length; j++) index.add(ring,j,true);
  }
  const near=(x,y,accepts)=>index.nearest(x,y,accepts)===true;
  near.mayCover=extent.predicate();
  near.breaks=cuts.breaks;
  return near;
}

export function segmentEvidence(features, ledger, day, ringIds) {
  if (!ledger || !day) return null;
  const index = edgeIndex(false,true), approximate = edgeIndex(), cuts=cutPointIndex();
  let approximateExtent;
  for (const f of features) {
    const polys = polysOf(f.geometry), ids = ringIds(f);
    for (let p = 0; p < polys.length; p++) for (let h = 0; h < polys[p].length; h++) {
      const ring = polys[p][h], ri=ids?.[p]?.[h], runs=ledger.rings[ri]||[], pieces=ledger.parts?.[ri];
      let first,previous,owner;
      if (runs.length || pieces) {
        let twiceArea=0;
        for(let j=1;j<ring.length;j++) twiceArea+=ring[j-1][0]*ring[j][1]-ring[j][0]*ring[j-1][1];
        owner={id:ri,gw:f.properties?._gw,left:(twiceArea>0)===(h===0)};
      }
      function add(path,j,run) {
        const supported=run && (day>=run[2]||run[5]!=null) &&
          (run[3]===f.properties?._gw||run[4]===f.properties?._gw) ? run : null;
        if(previous===undefined) first=supported;
        else if(supported!==previous) cuts.add(path[j-1]);
        previous=supported;
        index.add(path,j,supported,owner);
        if (supported?.[5]!=null && day < ledger.reviews[supported[5]].effective) {
          approximateExtent??=coverageExtent();
          approximateExtent.add(path[j-1]);
          approximateExtent.add(path[j]);
          approximate.add(path,j,true);
        }
      }
      let k = 0;
      for (let j = 1; j < ring.length; j++) {
        while (k < runs.length && j > runs[k][1]) k++;
        const partial=pieces?.[j];
        if (!partial) { const run=runs[k]; add(ring,j,run&&j>=run[0]?run:null); continue; }
        // The endpoints of a partial claim are vertices of the source on the same
        // integer lattice. Keep unproven extensions in the spatial index too.
        const a=ring[j-1], b=ring[j], axis=a[0]===b[0]?1:0;
        const length=Math.abs(Math.round(a[axis]*ledger.scale)-Math.round(b[axis]*ledger.scale));
        let last=0, point=a;
        function append(offset,run) {
          const next=offset===length?b:a.map((v,c)=>Math.round((v+(b[c]-v)*offset/length)*ledger.scale)/ledger.scale);
          add([point,next],1,run);
          point=next;
          last=offset;
        }
        for(const span of partial){
          if(span[0]>last) append(span[0],null);
          append(span[1],span);
        }
        if(last<length) append(length,null);
      }
      if(first!==previous && ring.length) cuts.add(ring[0]);
    }
  }
  function at(x,y) {
    const edge=index.nearest(x,y);
    const winner=edge?.run;
    if (!winner) return edge === null ? {kind:'era'} : null;
    const review=ledger.reviews?.[winner[5]];
    if (review && day < review.effective) return {kind:'era', precision:'approximate', review, source:ledger.source};
    if (day < winner[2]) return {kind:'era'};
    return {kind:'continuous', source:ledger.source, sides:winner.slice(3,5), since:winner[2], through:ledger.through,
      ...(ledger.scope?{scope:ledger.scope}:{}), ...(review?{review}:{})};
  }
  at.courseAt=(x,y)=>{
    const edge=index.nearest(x,y);
    const run=edge?.run;
    if (!run || day<run[2]) return null;
    const {a,b,ring,j,owner}=edge;
    const other=run[3]===owner.gw?run[4]:run[3];
    return {a,b,ring,j,left:owner.left?owner.gw:other,right:owner.left?other:owner.gw};
  };
  at.approximateAt = approximateExtent ? (x,y)=>approximate.nearest(x,y) && at(x,y)?.precision==='approximate' : null;
  if(approximateExtent) at.approximateAt.mayCover=approximateExtent.predicate();
  at.breaks=(a,b)=>cuts.breaks(a,b,(x,y)=>{
    const proof=at(x,y);
    return proof?.sides?.join(':') || proof?.precision || proof?.kind;
  });
  return at;
}
