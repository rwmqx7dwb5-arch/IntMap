import { readFileSync } from 'node:fs';
import path from 'node:path';
import { codeOnly } from '../code-only.mjs';

// Locate code tokens on the masked view, then read their literal specifiers from the original.
const IMPORT = /\b(?:import|export)\b\s*(?:\(\s*)?|\bfrom\b\s*/gu;
const RELATIVE = /^\s*(['"])(\.\.?\/[^'"\r\n]+)\1/u;

export function edgeLocalDependencies(root, roster) {
  const owners = new Map(), links = new Map();
  function importPaths(rel) {
    if (links.has(rel)) return links.get(rel);
    let source;
    try { source = readFileSync(path.join(root, rel), 'utf8'); }
    catch (error) { if (error.code !== 'ENOENT') throw error; return []; }
    const paths = [];
    const visible = codeOnly(source, { offsets: true });
    for (const token of codeOnly(source, { literals: 'blank' }).matchAll(IMPORT)) {
      const specifier = RELATIVE.exec(visible.slice(token.index + token[0].trimEnd().length))?.[2];
      if (specifier) paths.push(path.posix.normalize(path.posix.join(path.posix.dirname(rel), specifier)));
    }
    links.set(rel, paths);
    return paths;
  }
  for (const slug of roster) {
    const open = ['supabase/functions/' + slug + '/index.ts'];
    const seen = new Set();
    while (open.length) {
      const file = open.pop();
      if (seen.has(file) || file.startsWith('../')) continue;
      seen.add(file);
      if (!file.startsWith('supabase/functions/' + slug + '/') && !file.startsWith('supabase/functions/_shared/')) {
        if (!owners.has(file)) owners.set(file, new Set());
        owners.get(file).add(slug);
      }
      if (/\.[cm]?[jt]sx?$/u.test(file)) open.push(...importPaths(file));
    }
  }
  return owners;
}
