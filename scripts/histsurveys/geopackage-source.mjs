import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export async function pinnedFile(file, { url, sha256, timeoutMs = 180_000 }) {
  let payload, downloaded = false;
  try {
    payload = readFileSync(file);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) throw new Error(url + ': HTTP ' + response.status);
    payload = Buffer.from(await response.arrayBuffer());
    downloaded = true;
  }
  if (createHash('sha256').update(payload).digest('hex') !== sha256) throw new Error('Survey file does not match the pinned SHA-256: ' + url);
  if (!downloaded) return;
  mkdirSync(dirname(file), { recursive: true });
  const temporary = file + '.' + process.pid + '.tmp';
  writeFileSync(temporary, payload);
  renameSync(temporary, file);
}

export function extractGeoPackage(file, ...args) {
  const converter = fileURLToPath(new URL('./geopackage_polygons.py', import.meta.url));
  return execFileSync(process.env.PYTHON || 'python', [converter, file, ...args], { maxBuffer: 48 * 1024 * 1024 });
}
