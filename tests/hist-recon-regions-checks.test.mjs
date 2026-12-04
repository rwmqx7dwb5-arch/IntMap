/* (hist-recon-regions) The reconstruction is one record in one file per region (docs/HIST-RECONSTRUCTION.md §5).
   What must hold for several sessions to work on different regions at once without the readers changing:
   ① every region in RECON_REGIONS is a reconstructed gap entry of its own file and global, and only the entry without a
     region carries `withheld` (the merged withheld file is opened once);
   ② the layout rules — a region directory without a file, a file without a directory, one record key in two dossiers —
     are refused by the builder and the gate (regionProblems), evaluated on made-up layouts;
   ③ the committed layout passes them, and every reconstruction file has a provenance declaration (GOVERNANCE). */
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { HIST_ADMIN_GAPS, RECON_REGIONS } from '../js/border-coast.js';
import { regionProblems, regionOf, gapOfRegion, dossierFiles, regionDirs, sameLandClaims, GOVERNANCE } from '../scripts/build-hist-admin-recon.mjs';
import { checkDossier, norm } from '../scripts/histrecon/dossier-check.mjs';
import { KEY as meiji, REGION as meijiRegion } from '../scripts/histrecon/assembled/meiji.mjs';
import { KEY as fuken, REGION as fukenRegion } from '../scripts/histrecon/assembled/fuken-1891.mjs';

test('① one reconstructed gap entry per region, own file and global; withheld only on the entry without a region', () => {
  const recon = HIST_ADMIN_GAPS.filter((g) => g.reconstructed);
  assert.equal(recon.filter((g) => !g.region).length, 1, 'exactly one reconstruction file without a region');
  for (const r of RECON_REGIONS) {
    const g = recon.find((x) => x.region === r);
    assert.ok(g, r + ' has a gap entry');
    assert.equal(g.file, 'data/hist-admin-recon-' + r + '.js');
    assert.ok(g.derived && !g.withheld, r + ': derived, and the withheld ground stays on the entry without a region');
    assert.equal(gapOfRegion(r), g);
  }
  assert.equal(new Set(HIST_ADMIN_GAPS.map((g) => g.file)).size, HIST_ADMIN_GAPS.length, 'files are unique');
  assert.equal(new Set(HIST_ADMIN_GAPS.map((g) => g.global)).size, HIST_ADMIN_GAPS.length, 'globals are unique');
  assert.equal(new Set(HIST_ADMIN_GAPS.map((g) => g.set)).size, HIST_ADMIN_GAPS.length, 'coast-mark keys are unique');
  assert.equal(gapOfRegion(null), recon.find((g) => !g.region));
  assert.equal(gapOfRegion('top-level'), recon.find((g) => !g.region));
});

test('② the layout rules refuse a directory without a file, a file without a directory, and a duplicated record key', () => {
  const D = path.join('scripts', 'histrecon', 'dossiers');
  assert.deepEqual(regionProblems([path.join(D, 'CHN.json')], RECON_REGIONS, RECON_REGIONS), []);
  assert.match(regionProblems([], [], ['europe']).join(), /europe\/ has no file/);
  assert.match(regionProblems([], ['europe'], []).join(), /names 'europe' but .* does not exist/);
  assert.match(regionProblems([path.join(D, 'FRA.json'), path.join(D, 'europe', 'FRA.json')], ['europe'], ['europe']).join(), /record key FRA is used by two dossiers/);
});

test('③ the committed layout passes, each dossier knows its region, and every file is declared', () => {
  assert.deepEqual(regionProblems(), []);
  assert.deepEqual(regionDirs(), RECON_REGIONS.slice().sort());
  for (const f of dossierFiles()) {
    const r = regionOf(f);
    assert.ok(r === null || RECON_REGIONS.includes(r), f + ' sits in a declared region');
  }
  assert.ok(dossierFiles().some((f) => regionOf(f) === 'east-asia'), 'east-asia carries dossiers');
  for (const g of HIST_ADMIN_GAPS.filter((x) => x.reconstructed)) assert.ok(GOVERNANCE[g.file], g.file + ' has a GOVERNANCE declaration');
});

test('disjoint atomIds in one country and group may share dates, overlapping ones may not', () => {
  const atoms = [{ id: 'island-a', group: 'islands' }, { id: 'island-b', group: 'islands' }];
  const entry = (id) => ({
    file: id + '.json', atoms,
    D: {
      country: 'JPN', atomSet: 'fixture', atomGroups: ['islands'], atomIds: [id],
      scope: { from: '1901-01-01', to: '1901-12-31' },
      atomsOutside: [{ atom: id, why: 'outside this administration' }],
    },
  });
  const left = entry('island-a'), right = entry('island-b');
  assert.deepEqual(checkDossier(left.D, { JPN: atoms }).err, []);
  assert.deepEqual(checkDossier(right.D, { JPN: atoms }).err, []);
  assert.deepEqual(sameLandClaims([left, right]), []);
  assert.match(sameLandClaims([left, { ...left, file: 'overlap.json' }]).join(), /island-a is also covered/);
});

test('both Japanese assemblers belong to the East Asia regional build', () => {
  for (const [key, region] of [[meiji, meijiRegion], [fuken, fukenRegion]]) {
    assert.equal(region, 'east-asia', key);
    assert.equal(gapOfRegion(region).global, '__HISTADMRECON_EAST_ASIA');
  }
});

test("Guangdong's unsplit Paracel atom is withheld while the island groups' control is unresolved", () => {
  const file = new URL('../scripts/histrecon/dossiers/east-asia/CHN-provinces-1958.json', import.meta.url);
  const dossier = JSON.parse(readFileSync(file, 'utf8'));
  const hold = dossier.unresolved.find((entry) => entry.what === 'Paracel Islands before 21 January 1974');
  assert.ok(hold);
  assert.equal(hold.from, dossier.scope.from);
  assert.equal(hold.to, '1974-01-21');
  assert.equal(hold.atoms.length, 1);
  const units = dossier.units.flatMap((u) => u.spans).filter((s) => hold.atoms.some((id) => s.atoms.includes(id)));
  assert.equal(units.length, 1);
  assert.equal(norm(units[0].from), hold.to);
});
