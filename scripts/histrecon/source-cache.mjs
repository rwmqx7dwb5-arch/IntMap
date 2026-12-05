import { createHash, randomUUID } from 'node:crypto';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { gunzipSync } from 'node:zlib';
import { fetchChecked } from '../lib/upstream.mjs';
import { zipEntries } from '../lib/elections-geo.mjs';

const ARCHIVE = 'https://github.com/rwmqx7dwb5-arch/IntMap/releases/download/histrecon-source-cache/';

export function checkedRows(document, expected) {
  if (!Array.isArray(document?.rows) || document.sha256 !== expected ||
      createHash('sha256').update(JSON.stringify(document.rows)).digest('hex') !== expected) {
    throw new Error('Historical source cache does not match pinned SHA-256 ' + expected);
  }
  return document;
}

/** Read a verified normalized snapshot from the archival mirror. Missing snapshots may still be fetched from their publisher. */
export async function readPinnedRows(sha256, fetcher = fetch) {
  if (!/^[0-9a-f]{64}$/u.test(sha256)) throw new Error('Expected a pinned SHA-256 for the historical source');
  const response = await fetcher(ARCHIVE + sha256 + '.json.gz', { signal: AbortSignal.timeout(120_000) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Historical source cache returned HTTP ' + response.status);
  const compressed = Buffer.from(await response.arrayBuffer());
  return checkedRows(JSON.parse(gunzipSync(compressed, { maxOutputLength: 256 * 1024 * 1024 })), sha256);
}

const byteDigest = bytes => createHash('sha256').update(bytes).digest('hex');

/** e-Stat repacks ZIPs and stamps the dBase write date when serving them. */
export function repackedShapefileDigest(bytes) {
  const entries = [...zipEntries(bytes)].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  return byteDigest(JSON.stringify(entries.map(([name, member]) => {
    if (!name.toLowerCase().endsWith('.dbf')) return [name, byteDigest(member)];
    return [name, createHash('sha256').update(member.subarray(0, 1)).update(Buffer.alloc(3))
      .update(member.subarray(4)).digest('hex')];
  })));
}

/** A local cache hit and a fresh download must match the reviewed content. */
export async function readPinnedArchive(file, url, sha256, { fetchImpl, backoffMs, log, fingerprint = byteDigest } = {}) {
  const matches = bytes => {
    try { return fingerprint(bytes) === sha256; }
    catch { return false; }
  };
  try {
    const cached = await readFile(file);
    if (matches(cached)) return cached;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const bytes = await fetchChecked(url, {}, {
    as: 'buffer', attempts: 3, timeoutMs: 90_000, fetchImpl, backoffMs, log,
    validate: body => matches(body) || 'archive does not match pinned SHA-256 ' + sha256,
  });
  const temporary = file + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temporary, bytes);
    await rename(temporary, file);
  } finally {
    await rm(temporary, { force: true });
  }
  return bytes;
}
