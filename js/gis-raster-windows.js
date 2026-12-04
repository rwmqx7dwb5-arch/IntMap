/**
 * Immutable raster strips from a derived operation. The backing store is the
 * same browser spill storage used for packed geometry.
 */
export async function makeRasterWindows(candidate, width, height, bandCount) {
  const owner = 'raster-' + crypto.randomUUID();
  const backend = candidate.openOwner ? await candidate.openOwner(owner) : candidate;
  const strips = new Map(), owned = new Set(), loaded = new Map(), pending = new Map();
  let ordered = [], released = false;
  const hash = async bytes => [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))]
    .map(byte => byte.toString(16).padStart(2, '0')).join('');

  async function write({ row0, rows, bands }) {
    if (released || !Number.isInteger(row0) || !Number.isInteger(rows) || row0 < 0 || rows < 1 || row0 + rows > height ||
        bands.length !== bandCount || bands.some(v => !(v instanceof Float64Array) || v.length !== width * rows)) {
      throw new Error('raster-window-shape');
    }
    const keys = [], digests = [];
    for (const [band, values] of bands.entries()) {
      const key = owner + '-' + row0 + '-' + band;
      const bytes = values.byteOffset === 0 && values.byteLength === values.buffer.byteLength
        ? values.buffer : values.slice().buffer;
      owned.add(key);
      const digest = await hash(bytes);
      await backend.put(key, bytes);
      keys.push(key);
      digests.push(digest);
    }
    strips.set(row0, { row0, rows, keys, digests });
  }

  async function clear() {
    for (const key of owned) await backend.del(key);
    owned.clear();
    strips.clear();
    loaded.clear();
    ordered = [];
  }

  async function release() {
    if (released) return;
    released = true;
    if (backend.closeOwner) await backend.closeOwner();
    else await clear();
    loaded.clear();
  }

  async function readStrip(part, band) {
    const bytes = await backend.get(part.keys[band]);
    if (!(bytes instanceof ArrayBuffer) || bytes.byteLength !== width * part.rows * Float64Array.BYTES_PER_ELEMENT) {
      throw new Error('raster-window-missing-or-corrupt');
    }
    return new Float64Array(bytes);
  }

  function firstStrip(y) {
    let lo = 0, hi = ordered.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1, p = ordered[mid];
      if (p.row0 + p.rows <= y) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  async function readRegion({ band = 0, x = 0, y = 0, width: w = width, height: h = height, signal } = {}) {
    if (![band, x, y, w, h].every(Number.isInteger) || band < 0 || band >= bandCount ||
        x < 0 || y < 0 || w < 1 || h < 1 || x + w > width || y + h > height) return { ok: false, why: 'region-out-of-range' };
    try {
      signal?.throwIfAborted();
      if (released) throw new Error('raster-window-released');
      const values = new Float64Array(w * h), end = y + h;
      for (let i = firstStrip(y); i < ordered.length && ordered[i].row0 < end; i++) {
        const p = ordered[i], data = await readStrip(p, band);
        signal?.throwIfAborted();
        for (let row = Math.max(y, p.row0); row < Math.min(end, p.row0 + p.rows); row++) {
          const at = (row - p.row0) * width + x;
          values.set(data.subarray(at, at + w), (row - y) * w);
        }
      }
      return { ok: true, region: { x, y, width: w, height: h, values } };
    } catch (error) {
      return signal?.aborted ? { ok: false, why: 'cancelled' } : { ok: false, why: 'read-failed', detail: { error: String(error.message || error) } };
    }
  }

  async function finish(source) {
    ordered = [...strips.values()].sort((a, b) => a.row0 - b.row0);
    let expected = 0;
    for (const p of ordered) {
      if (p.row0 !== expected) throw new Error('raster-window-incomplete');
      expected += p.rows;
    }
    if (expected !== height) throw new Error('raster-window-incomplete');
    const statement = new TextEncoder().encode(JSON.stringify([
      width, height, source.grid, source.bands.map(band => band.name), ordered.map(({ rows, digests }) => [rows, digests]),
    ]));
    const recoveryFingerprint = { algorithm: 'sha256/raster-windows-v1', sha256: await hash(statement) };
    return {
      ...source, recoveryFingerprint, release, readRegion, read: (band = 0) => loaded.get(band) ?? null,
      loadBand(band = 0) {
        if (loaded.has(band)) return Promise.resolve(loaded.get(band));
        if (!pending.has(band)) pending.set(band, readRegion({ band }).then(result => {
          if (!result.ok || released) throw new Error(result.why ?? 'raster-window-released');
          loaded.set(band, result.region.values);
          return result.region.values;
        }).finally(() => pending.delete(band)));
        return pending.get(band);
      },
      async readPreview(band, maxWidth, maxHeight, signal) {
        const w = Math.min(width, maxWidth), h = Math.min(height, maxHeight);
        const values = new Float64Array(w * h), columns = Array.from({ length: w }, (_, i) => Math.floor((i + 0.5) * width / w));
        let y = 0, min = Infinity, max = -Infinity, valid = 0;
        const { name, unit, nodata } = source.bands[band];
        try {
          for (const p of ordered) {
            if (released) throw new Error('raster-window-released');
            signal?.throwIfAborted();
            const data = await readStrip(p, band);
            for (const value of data) if (Number.isFinite(value) && value !== nodata) {
              valid++;
              min = Math.min(min, value);
              max = Math.max(max, value);
            }
            while (y < h) {
              const row = Math.floor((y + 0.5) * height / h) - p.row0;
              if (row >= p.rows) break;
              columns.forEach((col, x) => { values[y * w + x] = data[row * width + col]; });
              y++;
            }
          }
          signal?.throwIfAborted();
          if (y !== h) throw new Error('raster-window-incomplete');
        } catch (error) {
          return signal?.aborted ? { ok: false, why: 'cancelled' } : { ok: false, why: 'read-failed', detail: { error: String(error.message || error) } };
        }
        const stats = [];
        stats[band] = { name, unit, min: valid ? min : null, max: valid ? max : null, count: valid, nodataCount: width * height - valid };
        return { ok: true, width: w, height: h, values, stats };
      },
    };
  }

  return { write, clear, finish, release, storage: backend.name ?? (candidate.openOwner ? 'opfs' : 'spill') };
}
