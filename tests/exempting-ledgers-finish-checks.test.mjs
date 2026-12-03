/* exempting-ledgers-finish — the two defects production verification found after the ledgers were cleared:
   ① a tool row whose icon is handed to the list as a STRING is escaped by the markup tag the list renders with
      (#1632 made the list escape strings) — the SVG then shows as text. Every row's `ic` must be the markup the
      icon builders return, never that markup turned back into a string.
   ② js/proxy-fetch.js clockFor gives the DWD geoserver (German warnings) a clock longer than its observed first
      byte (12–16 s), so the 6 s default no longer cuts a healthy read (#1630). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

test('① no tool row turns its icon markup back into a string before the escaping list renders it', () => {
  const src = read('js/map-ui.js');
  /* the list renders `ic` through the markup tag, which escapes anything that is not a markup object */
  assert.match(src, /lst-toolic[^\n]*IntMapSafe\.markup`\$\{t\.ic\}`/, 'the tools list renders ic through the markup tag');
  const rows = src.match(/\bic\s*[:(][^,\n]{0,120}/g) || [];
  const stringified = rows.filter((r) => /String\s*\(\s*(?:icon|_svg|iconNode)\s*\(/.test(r) || /\bic\s*\(\)\s*\{\s*return\s+String\(/.test(r));
  assert.deepEqual(stringified, [], 'a row hands the list a string where the markup object belongs: ' + stringified.join(' | '));
});

test('② the DWD warnings read is given a clock longer than its observed first byte', async () => {
  const { clockFor } = await import('../js/proxy-fetch.js');
  const dwd = 'https://maps.dwd.de/geoserver/dwd/ows?service=WFS&version=2.0.0&request=GetFeature';
  assert.ok(clockFor(dwd) >= 16000, 'observed 12–16 s to the first byte on 2026-12-04; got ' + clockFor(dwd));
  assert.equal(clockFor('https://example.org/x'), 6000, 'every other direct host keeps the default');
  assert.match(read('js/world-packs.js'), /readWithin\(DWD_WFS,clockFor\(DWD_WFS\)/, 'the DWD read asks clockFor for its clock');
});
