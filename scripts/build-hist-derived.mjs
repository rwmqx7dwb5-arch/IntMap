import { execFileSync } from 'node:child_process';
import { heavyEntry } from './heavy-lock.mjs';

await heavyEntry(import.meta.url);

// Derive the published instruments from the pinned bundles in this checkout.
const steps = [
  ['build-hist-admin-recon.mjs', '--refresh-governance'],
  ['build-hist-admin-districts.mjs'],
  ['build-border-coast.mjs'],
  ['build-hist-courses.mjs', '--rebasis'],
  ['build-border-provenance.mjs', '--gaps'],
  ['hist-fidelity.mjs', '--update'],
  ['hist-not-drawn.mjs', '--tighten'],
  ['hist-not-drawn.mjs', '--check'],
  ['hist-continuity.mjs', '--update'],
  ['hist-region-cover.mjs', '--update'],
  ['data-governance.mjs', '--update'],
];

for (const [script, ...args] of steps) {
  console.log('Deriving from the shipped historical data: ' + [script, ...args].join(' '));
  execFileSync(process.execPath, ['scripts/' + script, ...args], { stdio: 'inherit' });
}
