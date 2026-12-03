// Supabase returns the source as multipart/form-data when requested explicitly.
// Keep its Supabase-Path header and the original bytes of every part.
export function repositorySource(contentType, bytes, slug) {
  const boundary = /;\s*boundary=(?:"([^"]+)"|([^;\s]+))/iu.exec(contentType);
  if (!/^multipart\/form-data\b/iu.test(contentType) || !boundary) throw new Error('invalid_source_multipart');
  const marker = '--' + (boundary[1] || boundary[2]);
  const prefix = '\r\n' + marker;
  const parts = new Map();
  if (bytes.indexOf(marker + '\r\n') !== 0) throw new Error('invalid_source_multipart');
  let offset = marker.length;
  while (bytes.subarray(offset, offset + 2).toString() !== '--') {
    if (bytes.subarray(offset, offset + 2).toString() !== '\r\n') throw new Error('invalid_source_multipart');
    const from = offset + 2;
    const headerEnd = bytes.indexOf('\r\n\r\n', from);
    if (headerEnd < 0) throw new Error('invalid_source_multipart');
    const bodyStart = headerEnd + 4;
    let next = bytes.indexOf(prefix, bodyStart);
    while (next >= 0 && !['--', '\r\n'].includes(bytes.subarray(next + prefix.length, next + prefix.length + 2).toString())) {
      next = bytes.indexOf(prefix, next + prefix.length);
    }
    if (next < 0) throw new Error('invalid_source_multipart');
    const headers = bytes.subarray(from, headerEnd).toString('utf8');
    const disposition = /^content-disposition:\s*([^\r\n]+)/imu.exec(headers)?.[1] || '';
    const name = /^supabase-path:\s*([^\r\n]+)/imu.exec(headers)?.[1]?.trim()
      || /(?:^|;)\s*filename="([^"]+)"/iu.exec(disposition)?.[1];
    if (name) {
      if (!/^[\p{L}\p{N}_@.+/-]+$/u.test(name)
          || name.split('/').some(part => !part || part === '.' || part === '..' || part.endsWith('.'))
          || parts.has(name)) throw new Error('invalid_source_path');
      parts.set(name, bytes.subarray(bodyStart, next));
    } else if (!/(?:^|;)\s*name="metadata"/iu.test(disposition)) {
      throw new Error('unnamed_source_part');
    }
    offset = next + prefix.length;
  }

  // Anchor the archive at its own function entry and retain imports beside supabase/.
  const entry = '/supabase/functions/' + slug + '/index.ts';
  const roots = [...parts.keys()].filter(name => ('/' + name).endsWith(entry))
    .map(name => ('/' + name).slice(1, -entry.length + 1));
  if (roots.length !== 1) throw new Error('missing_source_entrypoint');
  const root = roots[0];
  const entries = new Map();
  const windowsPaths = new Set();
  for (const [name, body] of parts) {
    if (!name.startsWith(root)) throw new Error('source_path_outside_bundle_root');
    const repoPath = name.slice(root.length);
    const windowsPath = repoPath.toUpperCase();
    if (windowsPaths.has(windowsPath)) throw new Error('ambiguous_source_path');
    windowsPaths.add(windowsPath);
    entries.set(repoPath, body);
  }
  return entries;
}
