/* Pixel-centre tracing for raster originals. Geometry is observed within
 * each selected colour mask. A gap is a separate, explicitly sourced line. */
export const KERNEL_VERSION = 'map-raster-linework-1';
const STEPS = [[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1]];

export async function rasterMapLines(mask, { minLengthPx = 4, maxWidthPx, bridges = [] } = {}, signal) {
  if (!Number.isFinite(minLengthPx) || minLengthPx < 1 || !Number.isInteger(maxWidthPx) || maxWidthPx < 1 ||
    !Array.isArray(bridges)) return { ok: false, why: 'map-linework-selector-required' };
  const { width, height, values, offset: [left, top], legend } = mask;
  if (signal?.aborted) return { ok: false, why: 'cancelled' };
  let sliceStart = performance.now();
  const due = i => (i & 4095) === 0 && performance.now() - sliceStart > 12;
  async function breathe() {
    await new Promise(resolve => setTimeout(resolve));
    sliceStart = performance.now();
    return !signal?.aborted;
  }
  const marks = new Uint8Array(values.length);
  const queue = new Int32Array(values.length);
  const neighbor = (i, k) => {
    const [dx, dy] = STEPS[k];
    const x = i % width + dx, y = Math.floor(i / width) + dy;
    return x >= 0 && y >= 0 && x < width && y < height ? y * width + x : -1;
  };
  const at = i => [left + i % width + 0.5, top + Math.floor(i / width) + 0.5];
  const foreground = (i, k) => {
    const next = neighbor(i, k);
    return next >= 0 && values[i] === values[next] ? next : -1;
  };
  let wide = 0;
  const half = Math.ceil(maxWidthPx / 2);
  function runExceeds(i, k) {
    let size = 1;
    for (let direction = k; direction < 8; direction += 4) {
      let next = i;
      for (let j = 0; j < half; j++) {
        next = foreground(next, direction);
        if (next < 0) break;
        size++;
      }
    }
    return size > maxWidthPx;
  }
  // Remove an entire connected component if it contains an interior wider
  // than the stated stroke in both raster axes. It may be a fill or symbol.
  for (let i = 0; i < values.length; i++) {
    if (due(i) && !await breathe()) return { ok: false, why: 'cancelled' };
    if (!values[i] || marks[i]) continue;
    marks[i] = 1;
    queue[0] = i;
    let tail = 1, tooWide = false;
    for (let head = 0; head < tail; head++) {
      if (due(head) && !await breathe()) return { ok: false, why: 'cancelled' };
      const j = queue[head];
      if (!tooWide && runExceeds(j,0) && runExceeds(j,2)) tooWide = true;
      for (let k = 0; k < 8; k++) {
        const next = foreground(j, k);
        if (next < 0 || marks[next]) continue;
        marks[next] = 1;
        queue[tail++] = next;
      }
    }
    if (tooWide) {
      wide += tail;
      for (let j = 0; j < tail; j++) values[queue[j]] = 0;
    }
  }

  // Zhang–Suen parallel thinning (doi:10.1145/357994.358023).
  // Each pass decides against the same mask.
  let removed;
  const around = new Uint8Array(8);
  do {
    removed = 0;
    for (let pass = 0; pass < 2; pass++) {
      let count = 0;
      for (let i = 0; i < values.length; i++) {
        if (due(i) && !await breathe()) return { ok: false, why: 'cancelled' };
        if (!values[i]) continue;
        let neighbors = 0, starts = 0;
        for (let k = 0; k < 8; k++) {
          around[k] = foreground(i,k) >= 0 ? 1 : 0;
          neighbors += around[k];
        }
        if (neighbors < 2 || neighbors > 6) continue;
        for (let k = 0; k < 8; k++) starts += !around[k] && around[(k+1)%8];
        if (starts !== 1) continue;
        const [n,,e,,s,,w] = around;
        if (pass ? n*e*w || n*s*w : n*e*s || e*s*w) continue;
        queue[count++] = i;
      }
      for (let i = 0; i < count; i++) values[queue[i]] = 0;
      removed += count;
    }
  } while (removed);

  marks.fill(0);
  const degree = new Uint8Array(values.length);
  function linked(i,k) {
    const next = foreground(i,k);
    // Where an orthogonal route exists, the diagonal is a redundant shortcut.
    if (k % 2 && (foreground(i,k-1) >= 0 || foreground(i,(k+1)%8) >= 0)) return -1;
    return next;
  }
  let isolated = 0, short = 0;
  for (let i = 0; i < values.length; i++) {
    if (due(i) && !await breathe()) return { ok: false, why: 'cancelled' };
    if (!values[i]) continue;
    for (let k = 0; k < 8; k++) if (linked(i,k) >= 0) degree[i]++;
    if (!degree[i]) isolated++;
  }
  const shapes = [], endpoints = new Map();
  const idOf = i => legend[i].id ?? legend[i].label;
  const key = (id, p) => JSON.stringify([id, p]);
  function trace(start, dir) {
    const coordinates = [at(start)];
    let i = start, length = 0;
    while (dir >= 0) {
      const next = linked(i,dir);
      marks[i] |= 1 << dir;
      marks[next] |= 1 << ((dir+4)%8);
      length += dir % 2 ? Math.SQRT2 : 1;
      coordinates.push(at(next));
      i = next;
      if (i === start || degree[i] !== 2) break;
      dir = STEPS.findIndex((_,k) => !(marks[i] & (1 << k)) && linked(i,k) >= 0);
    }
    if (length < minLengthPx) { short++; return; }
    const classIndex = values[start] - 1;
    shapes.push({ classIndex, type: 'LineString', coordinates, sourceTrace: { kind: 'observed', lengthPx: length } });
    if (degree[start] === 1) endpoints.set(key(idOf(classIndex), coordinates[0]), classIndex);
    if (degree[i] === 1) endpoints.set(key(idOf(classIndex), coordinates.at(-1)), classIndex);
  }
  // Keep branches separate, then trace any closed loops with no endpoint.
  for (const loop of [false, true]) {
    for (let i = 0; i < values.length; i++) {
      if (due(i) && !await breathe()) return { ok: false, why: 'cancelled' };
      if (!degree[i] || (degree[i] === 2) !== loop) continue;
      for (let k = 0; k < 8; k++) if (!(marks[i] & (1 << k)) && linked(i,k) >= 0) trace(i,k);
    }
  }
  let interpolated = 0;
  const rejectedBridges = [];
  for (const [index, bridge] of bridges.entries()) {
    const { classId, from, to, reason } = bridge || {};
    const start = key(classId, from), end = key(classId, to);
    const classIndex = endpoints.get(start);
    if (start === end || classIndex == null || endpoints.get(end) !== classIndex || typeof reason !== 'string' || !reason.trim()) {
      rejectedBridges.push({ index, classId, from, to, reason: 'map-linework-bridge-unverified' });
      continue;
    }
    endpoints.delete(start);
    endpoints.delete(end);
    shapes.push({ classIndex, type: 'LineString', coordinates: [from, to],
      sourceTrace: { kind: 'interpolated', reason: reason.trim() } });
    interpolated++;
  }
  return { ok: true, shapes, interpolated, rejectedBridges, isolated, wide, short };
}
